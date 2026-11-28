import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, writeFile, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const home = await mkdtemp(join(tmpdir(), 'stat-show-float-test-'))
process.env.DSH_HOME = home
const mod = await import('../index.js')

/** Build one synthetic session event. */
function ev(type, data, time) {
  return { type, seq: 0, time, data }
}

/** Capture one JSON response. */
function fakeRes() {
  return {
    statusCode: 0,
    headers: {},
    body: '',
    setHeader(name, value) {
      this.headers[name] = value
    },
    end(body) {
      this.body = body === undefined ? '' : String(body)
    },
  }
}

/** Minimal host context that records what the plugin registers. */
async function mount() {
  let definition = null
  const routes = new Map()
  const ctx = {
    sessionProjections: {
      register: async (value) => {
        definition = value
        return { dispose: async () => {} }
      },
    },
    webServer: {
      register: (route) => {
        routes.set(route.path, route)
        return () => {}
      },
    },
    effect: (fn) => fn(),
    get: () => undefined,
  }
  await mod.apply(ctx)
  return { definition, routes }
}

test('the projection folds settlements and validates its wire view', async () => {
  const { definition } = await mount()
  assert.equal(definition.key, 'statShowFloat')
  assert.equal(definition.wire.summary, false)
  assert.equal(definition.stateVersion, 3)
  let state = definition.init()
  state = definition.apply(state, ev('request/header', {
    header: { config: { provider: 'deepseek', model: 'deepseek-flash' } }, reason: 'start',
  }, Date.parse('2026-11-06T10:00:00+08:00')))
  state = definition.apply(state, ev('assistant/message', {
    turn: 1,
    step: 1,
    message: { source: { provider: 'deepseek', model: 'deepseek-flash' } },
    usage: { inputTokens: 100, cacheReadTokens: 50, outputTokens: 7 },
  }, Date.parse('2026-11-06T10:00:01+08:00')))
  state = definition.apply(state, ev('turn/end', { turn: 1, reason: { kind: 'done' } }, Date.parse('2026-11-06T10:00:02+08:00')))
  const view = definition.wire.view(state)
  definition.wire.viewSchema.parse(view)
  assert.equal(view.version, 3)
  assert.equal(view.turns.length, 1)
  assert.equal(view.turns[0].buckets[0].input, 100)
  assert.equal(view.turns[0].buckets[0].peak, true)
  assert.equal(view.totals[0].output, 7)
})

test('the subagent route aggregates child turns for a live parent', async () => {
  let definition = null
  const routes = new Map()
  const parent = { id: 'parent' }
  const child = { id: 'child' }
  const childTurn = {
    turn: 1,
    startTime: 1000,
    endTime: 2000,
    decodeMs: 500,
    decodeTokens: 1000,
    buckets: [{
      provider: 'deepseek',
      model: 'deepseek-flash',
      peak: false,
      input: 10,
      cacheRead: 20,
      cacheWrite: 0,
      output: 30,
      reasoning: 0,
    }],
  }
  const ctx = {
    sessionProjections: {
      register: async (value) => {
        definition = value
        return { dispose: async () => {} }
      },
      snapshot: (session) => {
        if (session === parent) return { values: { subagentCatalog: [{ id: 'child', label: 'Child' }] } }
        if (session === child) {
          return { values: { statShowFloat: { version: 3, sessionId: 'child', turns: [childTurn], totals: [] }, subagentCatalog: [] } }
        }
        return { values: {} }
      },
    },
    sessions: {
      get: (id) => (id === 'parent' ? parent : id === 'child' ? child : undefined),
    },
    sessionPersistence: {
      stat: async () => undefined,
      open: async () => { throw new Error('not stored') },
    },
    webServer: {
      register: (route) => {
        routes.set(route.path, route)
        return () => {}
      },
    },
    effect: (fn) => fn(),
    get: () => undefined,
  }
  await mod.apply(ctx)
  assert.ok(definition)
  const route = routes.get('/plugin/stat-show-float/subagents')
  assert.ok(route)
  const res = fakeRes()
  await route.handler({ method: 'GET', url: '/plugin/stat-show-float/subagents?session=parent' }, res)
  assert.equal(res.statusCode, 200)
  const body = JSON.parse(res.body)
  assert.equal(body.turns.length, 1)
  assert.equal(body.turns[0].childSessionId, 'child')
  assert.equal(body.sessions[0].id, 'child')
})

test('the subagent route folds a completed child from persistence', async () => {
  const routes = new Map()
  const parent = { id: 'parent' }
  const childTurn = {
    turn: 1,
    startTime: 1000,
    endTime: 2000,
    decodeMs: 500,
    decodeTokens: 10,
    buckets: [{ provider: 'deepseek', model: 'deepseek-flash', peak: false, input: 1, cacheRead: 2, cacheWrite: 0, output: 3, reasoning: 0 }],
  }
  const ctx = {
    sessionProjections: {
      register: async () => ({ dispose: async () => {} }),
      snapshot: (session) => (session === parent
        ? { values: { subagentCatalog: [{ id: 'stored-child', label: 'Stored' }] } }
        : { values: {} }),
    },
    sessions: { get: (id) => (id === 'parent' ? parent : undefined) },
    sessionPersistence: {
      stat: async () => ({ revision: 'rev-1' }),
      open: async () => ({
        read: async () => ({
          events: [
            { type: 'turn/start', seq: 0, time: 1000, data: { turn: 1 } },
            { type: 'assistant/message', seq: 1, time: 2000, data: { turn: 1, step: 1, usage: { inputTokens: 1, cacheReadTokens: 2, outputTokens: 3 }, message: { source: { provider: 'deepseek', model: 'deepseek-flash' } } } },
          ],
        }),
        close: async () => {},
      }),
    },
    webServer: { register: (route) => { routes.set(route.path, route); return () => {} } },
    effect: (fn) => fn(),
    get: () => undefined,
  }
  await mod.apply(ctx)
  const route = routes.get('/plugin/stat-show-float/subagents')
  const res = fakeRes()
  await route.handler({ method: 'GET', url: '/plugin/stat-show-float/subagents?session=parent' }, res)
  assert.equal(res.statusCode, 200)
  const body = JSON.parse(res.body)
  assert.equal(body.turns.length, 1)
  assert.equal(body.turns[0].childSessionId, 'stored-child')
  assert.equal(body.turns[0].buckets[0].output, 3)
  assert.equal(childTurn.buckets[0].output, 3)
})

test('the price route reads and writes the custom table under DSH_HOME', async () => {
  const { routes } = await mount()
  const prices = routes.get('/plugin/stat-show-float/prices')
  assert.ok(prices)

  const read = fakeRes()
  await prices.handler({ method: 'GET', url: '/plugin/stat-show-float/prices' }, read)
  assert.equal(read.statusCode, 200)
  const initial = JSON.parse(read.body)
  assert.equal(initial.models['deepseek-flash'].cacheMiss, 2)

  const body = JSON.stringify({
    models: { 'my-model': { cacheHit: 1, cacheMiss: 2, output: 3 } },
    offPeakFactor: 0.5,
  })
  const write = fakeRes()
  await prices.handler({
    method: 'PUT',
    url: '/plugin/stat-show-float/prices',
    async *[Symbol.asyncIterator]() {
      yield Buffer.from(body)
    },
  }, write)
  assert.equal(write.statusCode, 200)
  const merged = JSON.parse(write.body)
  assert.equal(merged.models['my-model'].cacheHit, 1)
  assert.deepEqual(merged.customModels, ['my-model'])
  const stored = JSON.parse(await readFile(join(home, 'stat-show-float', 'prices.json'), 'utf8'))
  assert.equal(stored.models['my-model'].output, 3)
})

test('the effects route serves the user manifest and files', async () => {
  const { routes } = await mount()
  const effects = routes.get('/plugin/stat-show-float/effects')
  const file = routes.get('/plugin/stat-show-float/effects/file')
  assert.ok(effects)
  assert.ok(file)

  const empty = fakeRes()
  await effects.handler({ method: 'GET', url: '/plugin/stat-show-float/effects' }, empty)
  assert.deepEqual(JSON.parse(empty.body).effects, [])

  const dir = join(home, 'stat-show-float', 'effects')
  await mkdir(dir, { recursive: true })
  await writeFile(join(dir, 'manifest.json'), JSON.stringify({
    effects: [{ id: 'aurora', label: { zh: '极光', en: 'Aurora' }, css: 'aurora.css', js: 'aurora.js' }],
  }), 'utf8')
  await writeFile(join(dir, 'aurora.css'), '.ufw-effect::before{opacity:.4}', 'utf8')

  const listed = fakeRes()
  await effects.handler({ method: 'GET', url: '/plugin/stat-show-float/effects' }, listed)
  const payload = JSON.parse(listed.body)
  assert.equal(payload.effects.length, 1)
  assert.equal(payload.effects[0].id, 'aurora')
  assert.equal(payload.effects[0].label.zh, '极光')

  const css = fakeRes()
  await file.handler({ method: 'GET', url: '/plugin/stat-show-float/effects/file/aurora.css' }, css)
  assert.equal(css.statusCode, 200)
  assert.match(css.headers['content-type'], /text\/css/)
  assert.equal(css.body, '.ufw-effect::before{opacity:.4}')

  const traversal = fakeRes()
  await file.handler({ method: 'GET', url: '/plugin/stat-show-float/effects/file/../prices.json' }, traversal)
  assert.notEqual(traversal.statusCode, 200)
})
