/**
 * Host half of the stat-show-float bundle.
 *
 * Registers the `statShowFloat` session projection: per-Turn, per-model,
 * per-peak-bucket token accounting folded from the complete durable log, so
 * the browser can price every settlement at the instant it was recorded. Also
 * serves the editable CNY price table and the user's effect directory.
 */
import { mkdir, readFile, rename, stat, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { z } from 'zod'
import {
  BUILTIN_PRICES,
  MODEL_ALIASES,
  applyEvent,
  initialState,
  viewOf,
} from './lib/fold.js'

/** Projection key the client reads through `useProjection`. */
export const KEY = 'statShowFloat'

/** Services this bundle needs; without them the routes and unit stay unregistered. */
export const inject = ['sessionProjections', 'webServer', 'connection', 'sessions', 'sessionPersistence']

const countSchema = z.number().int().nonnegative()
const bucketSchema = z.object({
  provider: z.string(),
  model: z.string(),
  peak: z.boolean(),
  input: countSchema,
  cacheRead: countSchema,
  cacheWrite: countSchema,
  output: countSchema,
  reasoning: countSchema,
}).strict()
const turnSchema = z.object({
  turn: z.number().int().nonnegative(),
  startTime: z.number().nullable(),
  endTime: z.number().nullable(),
  decodeMs: z.number().nonnegative(),
  decodeTokens: countSchema,
  buckets: z.array(bucketSchema),
}).strict()
const lastSchema = z.object({
  turn: z.number().int().nonnegative(),
  step: z.number().int().nonnegative(),
  provider: z.string(),
  model: z.string(),
  peak: z.boolean(),
  input: countSchema,
  cacheRead: countSchema,
  cacheWrite: countSchema,
  output: countSchema,
  reasoning: countSchema,
  decodeMs: z.number().nonnegative(),
  decodeTokens: countSchema,
}).strict()
const stateSchema = z.object({
  sessionId: z.string(),
  turns: z.array(turnSchema),
  totals: z.array(bucketSchema),
  last: lastSchema.nullable(),
  route: z.object({ provider: z.string(), model: z.string() }).strict().nullable(),
}).strict()
const viewSchema = z.object({
  version: z.literal(3),
  sessionId: z.string(),
  turns: z.array(turnSchema),
  totals: z.array(bucketSchema),
}).strict()

/** The projection unit registered on `ctx.sessionProjections`. */
export const statShowFloatProjectionDefinition = {
  key: KEY,
  stateVersion: 3,
  stateSchema,
  init: (header) => initialState(typeof header?.id === 'string' ? header.id : ''),
  apply: (state, event) => applyEvent(state, event),
  wire: {
    viewSchema,
    view: (state) => viewOf(state),
    summary: false,
  },
}

/** Resolve the Harness home the same way the rest of the harness does. */
function resolveHome() {
  const explicit = typeof process.env.DSH_HOME === 'string' ? process.env.DSH_HOME.trim() : ''
  return explicit === '' ? join(homedir(), '.dsh') : explicit
}

const HOME = resolveHome()
const DATA_DIR = join(HOME, 'stat-show-float')
const PRICES_FILE = join(DATA_DIR, 'prices.json')
const EFFECTS_DIR = join(DATA_DIR, 'effects')
const EFFECTS_MANIFEST = join(EFFECTS_DIR, 'manifest.json')

const PRICES_PATH = '/plugin/stat-show-float/prices'
const EFFECTS_PATH = '/plugin/stat-show-float/effects'
const EFFECT_FILE_BASE = '/plugin/stat-show-float/effects/file'
const SUBAGENT_PATH = '/plugin/stat-show-float/subagents'
const EFFECT_FILE_PREFIX = `${EFFECT_FILE_BASE}/`

const BODY_LIMIT_BYTES = 64 * 1024
const EFFECT_FILE_LIMIT_BYTES = 1024 * 1024
const MAX_CUSTOM_MODELS = 200
const MAX_EFFECTS = 50

/** Write one JSON response. */
function sendJson(res, status, value) {
  res.statusCode = status
  res.setHeader('content-type', 'application/json; charset=utf-8')
  res.setHeader('cache-control', 'no-store')
  res.end(JSON.stringify(value))
}

/** Read a bounded UTF-8 request body; null past the ceiling. */
async function readBody(req, limit = BODY_LIMIT_BYTES) {
  const chunks = []
  let size = 0
  for await (const chunk of req) {
    size += chunk.length
    if (size > limit) {
      req.resume()
      return null
    }
    chunks.push(chunk)
  }
  return Buffer.concat(chunks, size).toString('utf8')
}

/** Reject a cross-origin request through the connection service. */
function rejectConnection(ctx, req, res) {
  const connection = ctx.get('connection')
  const rejection = connection?.requestRejection?.(req)
  if (rejection === undefined) return false
  res.statusCode = rejection
  res.end()
  return true
}

/** Non-negative finite rate, or null. */
function rate(value) {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null
}

/** Keep only well-formed custom model rows. */
function normalizeCustomModels(input) {
  const models = {}
  if (input === null || typeof input !== 'object' || Array.isArray(input)) return models
  for (const [rawId, row] of Object.entries(input)) {
    const id = typeof rawId === 'string' ? rawId.trim() : ''
    if (id === '' || id.length > 200 || row === null || typeof row !== 'object') continue
    const cacheHit = rate(row.cacheHit)
    const cacheMiss = rate(row.cacheMiss)
    const output = rate(row.output)
    if (cacheHit === null || cacheMiss === null || output === null) continue
    models[id] = { cacheHit, cacheMiss, output }
    if (Object.keys(models).length >= MAX_CUSTOM_MODELS) break
  }
  return models
}

/** Read the user price file; an absent or unreadable file means no overrides. */
async function readCustomPrices() {
  let text
  try {
    text = await readFile(PRICES_FILE, 'utf8')
  } catch (error) {
    if (error?.code === 'ENOENT') return { models: {}, offPeakFactor: 0.5, warning: null }
    return { models: {}, offPeakFactor: 0.5, warning: 'prices-unreadable' }
  }
  try {
    const parsed = JSON.parse(text)
    const factor = rate(parsed?.offPeakFactor)
    return {
      models: normalizeCustomModels(parsed?.models),
      offPeakFactor: factor !== null && factor > 0 && factor <= 1 ? factor : 0.5,
      warning: null,
    }
  } catch {
    return { models: {}, offPeakFactor: 0.5, warning: 'prices-invalid' }
  }
}

/** The effective price document sent to the browser. */
function priceDocument(custom) {
  return {
    currency: 'CNY',
    models: { ...BUILTIN_PRICES, ...custom.models },
    builtinModels: Object.keys(BUILTIN_PRICES),
    customModels: Object.keys(custom.models),
    aliases: MODEL_ALIASES,
    offPeakFactor: custom.offPeakFactor,
    path: PRICES_FILE,
    warning: custom.warning,
  }
}

/** Persist the custom price table atomically. */
async function writeCustomPrices(models, offPeakFactor) {
  await mkdir(DATA_DIR, { recursive: true })
  const temporary = `${PRICES_FILE}.tmp`
  const payload = { version: 1, models, offPeakFactor }
  await writeFile(temporary, `${JSON.stringify(payload, null, 2)}\n`, 'utf8')
  await rename(temporary, PRICES_FILE)
}

/** One effect file name the manifest may reference. */
function effectFileName(value, extension) {
  if (typeof value !== 'string' || value.length === 0 || value.length > 128) return null
  if (!/^[a-z0-9][a-z0-9._-]*$/i.test(value)) return null
  if (!value.toLowerCase().endsWith(extension)) return null
  return value
}

/** Normalize one manifest entry into a served effect descriptor. */
function effectEntry(raw) {
  if (raw === null || typeof raw !== 'object') return null
  const id = typeof raw.id === 'string' ? raw.id.trim() : ''
  if (!/^[a-z0-9][a-z0-9._-]{0,63}$/i.test(id)) return null
  const label = raw.label
  const zh = typeof label === 'object' && label !== null && typeof label.zh === 'string' ? label.zh : id
  const en = typeof label === 'object' && label !== null && typeof label.en === 'string' ? label.en : zh
  const css = effectFileName(raw.css, '.css')
  const js = effectFileName(raw.js, '.js')
  if (css === null && js === null) return null
  return {
    id,
    label: { zh, en },
    ...(css === null ? {} : { css: `${EFFECT_FILE_PREFIX}${encodeURIComponent(css)}` }),
    ...(js === null ? {} : { js: `${EFFECT_FILE_PREFIX}${encodeURIComponent(js)}` }),
  }
}

/** Read the user effect manifest and its served descriptors. */
async function readUserEffects() {
  let text
  try {
    text = await readFile(EFFECTS_MANIFEST, 'utf8')
  } catch (error) {
    if (error?.code === 'ENOENT') return { effects: [], warnings: [] }
    return { effects: [], warnings: ['effects-unreadable'] }
  }
  try {
    const parsed = JSON.parse(text)
    const list = Array.isArray(parsed?.effects) ? parsed.effects : []
    const effects = []
    const seen = new Set()
    for (const raw of list) {
      const entry = effectEntry(raw)
      if (entry === null || seen.has(entry.id)) continue
      seen.add(entry.id)
      effects.push(entry)
      if (effects.length >= MAX_EFFECTS) break
    }
    return { effects, warnings: [] }
  } catch {
    return { effects: [], warnings: ['effects-invalid'] }
  }
}

/** Serve one user effect file. */
async function serveEffectFile(req, res) {
  const url = new URL(req.url ?? '/', 'http://localhost')
  let name
  try {
    name = decodeURIComponent(url.pathname.slice(EFFECT_FILE_PREFIX.length))
  } catch {
    sendJson(res, 400, { ok: false })
    return
  }
  if (name === '' || name.includes('/') || name.includes('\\') || name.includes('..')) {
    sendJson(res, 400, { ok: false })
    return
  }
  const lower = name.toLowerCase()
  const type = lower.endsWith('.css') ? 'text/css; charset=utf-8' : lower.endsWith('.js') ? 'text/javascript; charset=utf-8' : null
  if (type === null) {
    sendJson(res, 404, { ok: false })
    return
  }
  const file = join(EFFECTS_DIR, name)
  let info
  try {
    info = await stat(file)
  } catch {
    sendJson(res, 404, { ok: false })
    return
  }
  if (!info.isFile() || info.size > EFFECT_FILE_LIMIT_BYTES) {
    sendJson(res, 413, { ok: false })
    return
  }
  const body = await readFile(file)
  res.statusCode = 200
  res.setHeader('content-type', type)
  res.setHeader('cache-control', 'no-store')
  res.end(body)
}

/** Normalize a `subagentCatalog` wire value into direct-child entries. */
function catalogEntries(value) {
  if (!Array.isArray(value)) return []
  const entries = []
  for (const entry of value) {
    const id = typeof entry?.id === 'string'
      ? entry.id
      : (typeof entry?.childId === 'string' ? entry.childId : '')
    if (id === '') continue
    entries.push({ id, label: typeof entry?.label === 'string' ? entry.label : '' })
  }
  return entries
}

/** Stored-child cache keyed by id; invalidated by the persistence revision. */
const SUBAGENT_CACHE = new Map()
const SUBAGENT_CACHE_LIMIT = 200

/** Fold one stored child's `statShowFloat` state and collect its nested catalog. */
async function readStoredSubagent(ctx, id) {
  const info = await ctx.sessionPersistence.stat(id)
  const revision = info?.revision
  const cached = SUBAGENT_CACHE.get(id)
  if (cached !== undefined && revision !== undefined && cached.revision === revision) return cached
  const handle = await ctx.sessionPersistence.open(id, 'read')
  try {
    const read = await handle.read()
    let state = initialState(id)
    const children = []
    for (const event of read.events) {
      state = applyEvent(state, event)
      if (event?.type === 'subagent/catalog' && typeof event.data?.childId === 'string') {
        children.push({
          id: event.data.childId,
          label: typeof event.data.label === 'string' ? event.data.label : '',
        })
      }
    }
    const entry = { revision, usage: viewOf(state), children }
    SUBAGENT_CACHE.set(id, entry)
    if (SUBAGENT_CACHE.size > SUBAGENT_CACHE_LIMIT) {
      const oldest = SUBAGENT_CACHE.keys().next().value
      if (oldest !== undefined) SUBAGENT_CACHE.delete(oldest)
    }
    return entry
  } finally {
    await handle.close()
  }
}

/** Aggregate direct and nested subagent child Turns for one live parent Session. */
async function collectSubagentUsage(ctx, parentId) {
  const parent = ctx.sessions.get(parentId)
  if (parent === undefined) return { turns: [], sessions: [] }
  let catalog
  try {
    const snapshot = ctx.sessionProjections.snapshot(parent, ['subagentCatalog'])
    catalog = catalogEntries(snapshot?.values?.subagentCatalog)
  } catch {
    return { turns: [], sessions: [] }
  }
  const seen = new Set()
  const queue = catalog.slice()
  const turns = []
  const sessions = []
  while (queue.length > 0) {
    const entry = queue.shift()
    if (seen.has(entry.id)) continue
    seen.add(entry.id)
    let usage = null
    let children = []
    const live = ctx.sessions.get(entry.id)
    if (live !== undefined) {
      try {
        const snapshot = ctx.sessionProjections.snapshot(live, ['statShowFloat', 'subagentCatalog'])
        usage = snapshot?.values?.statShowFloat ?? null
        children = catalogEntries(snapshot?.values?.subagentCatalog)
      } catch {
        usage = null
      }
    } else {
      try {
        const stored = await readStoredSubagent(ctx, entry.id)
        usage = stored.usage
        children = stored.children
      } catch {
        usage = null
      }
    }
    if (usage !== null && Array.isArray(usage.turns)) {
      for (const turn of usage.turns) turns.push({ ...turn, childSessionId: entry.id })
      sessions.push({ id: entry.id, label: entry.label })
    }
    for (const child of children) queue.push(child)
  }
  return { turns, sessions }
}

/** Register the projection unit and the HTTP surface. */
export async function apply(ctx) {
  await ctx.sessionProjections.register(statShowFloatProjectionDefinition)

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: SUBAGENT_PATH,
    handler: async (req, res) => {
      if (rejectConnection(ctx, req, res)) return
      if (req.method !== 'GET') {
        res.statusCode = 405
        res.setHeader('allow', 'GET')
        res.end()
        return
      }
      let sessionId = ''
      try {
        sessionId = new URL(req.url ?? '', 'http://localhost').searchParams.get('session') ?? ''
      } catch {
        sessionId = ''
      }
      if (sessionId === '') {
        sendJson(res, 400, { ok: false, code: 'missing-session' })
        return
      }
      try {
        sendJson(res, 200, await collectSubagentUsage(ctx, sessionId))
      } catch {
        sendJson(res, 500, { ok: false, code: 'subagent-failed' })
      }
    },
  }), 'stat-show-float: subagent usage route')

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: PRICES_PATH,
    handler: async (req, res) => {
      if (rejectConnection(ctx, req, res)) return
      if (req.method === 'GET') {
        sendJson(res, 200, priceDocument(await readCustomPrices()))
        return
      }
      if (req.method === 'PUT') {
        const raw = await readBody(req)
        if (raw === null) {
          sendJson(res, 413, { ok: false, code: 'too-large' })
          return
        }
        let body
        try {
          body = JSON.parse(raw)
        } catch {
          sendJson(res, 400, { ok: false, code: 'bad-json' })
          return
        }
        const models = normalizeCustomModels(body?.models)
        const factor = rate(body?.offPeakFactor)
        if (factor === null || factor <= 0 || factor > 1) {
          sendJson(res, 400, { ok: false, code: 'bad-factor' })
          return
        }
        try {
          await writeCustomPrices(models, factor)
        } catch {
          sendJson(res, 500, { ok: false, code: 'write-failed' })
          return
        }
        sendJson(res, 200, priceDocument(await readCustomPrices()))
        return
      }
      res.statusCode = 405
      res.setHeader('allow', 'GET, PUT')
      res.end()
    },
  }), 'stat-show-float: prices route')

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: EFFECTS_PATH,
    handler: async (req, res) => {
      if (rejectConnection(ctx, req, res)) return
      if (req.method !== 'GET') {
        res.statusCode = 405
        res.setHeader('allow', 'GET')
        res.end()
        return
      }
      const { effects, warnings } = await readUserEffects()
      sendJson(res, 200, { effects, warnings, directory: EFFECTS_DIR })
    },
  }), 'stat-show-float: effects manifest route')

  ctx.effect(() => ctx.webServer.register({
    kind: 'prefix',
    path: EFFECT_FILE_BASE,
    handler: async (req, res) => {
      if (rejectConnection(ctx, req, res)) return
      if (req.method !== 'GET') {
        res.statusCode = 405
        res.setHeader('allow', 'GET')
        res.end()
        return
      }
      await serveEffectFile(req, res)
    },
  }), 'stat-show-float: effect files route')
}
