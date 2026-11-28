/**
 * Pure fold behind the `statShowFloat` session projection.
 *
 * One durable settlement (`assistant/message` or `assistant/attempt`) carries
 * the provider-reported token usage and the logged event time. Every attempt is
 * bucketed by (Turn, provider, model, peak/off-peak) so the browser can price
 * each settlement at the exact instant it was recorded, and so a Turn that used
 * more than one model keeps a separate token-and-cost line per model.
 *
 * The peak/off-peak clock follows DeepSeek's published rule: Beijing time,
 * Monday through Friday, excluding Chinese statutory holidays, 09:00-12:00 and
 * 14:00-18:00 are peak; every other instant is off-peak. The built-in holiday
 * table covers 2026; a year without an entry falls back to weekends only.
 */

/** Peak-rate CNY prices per million tokens, from the official 2026-10 table. */
export const BUILTIN_PRICES = {
  'deepseek-flash': { cacheHit: 0.04, cacheMiss: 2, output: 8 },
  'deepseek-v4-pro': { cacheHit: 0.3, cacheMiss: 9, output: 27 },
}

/** Retired model names the official page still bills as Flash. */
export const MODEL_ALIASES = {
  'deepseek-v4-flash': 'deepseek-flash',
  'deepseek-v4-flash-vision-exp': 'deepseek-flash',
}

/** Statutory holidays (YYYY-MM-DD, Beijing) that make a weekday off-peak. */
const HOLIDAYS_2026 = [
  '2026-01-01', '2026-01-02', '2026-01-03',
  '2026-02-15', '2026-02-16', '2026-02-17', '2026-02-18', '2026-02-19',
  '2026-02-20', '2026-02-21', '2026-02-22', '2026-02-23',
  '2026-04-04', '2026-04-05', '2026-04-06',
  '2026-05-01', '2026-05-02', '2026-05-03', '2026-05-04', '2026-05-05',
  '2026-06-19', '2026-06-20', '2026-06-21',
  '2026-09-25', '2026-09-26', '2026-09-27',
  '2026-10-01', '2026-10-02', '2026-10-03', '2026-10-04', '2026-10-05',
  '2026-10-06', '2026-10-07',
]

/** Peak-clock definition used by the fold. */
export const SCHEDULE = {
  timeZone: 'Asia/Shanghai',
  peakDays: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'],
  peakWindows: [[9 * 60, 12 * 60], [14 * 60, 18 * 60]],
  holidays: new Set(HOLIDAYS_2026),
}

const formatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: SCHEDULE.timeZone,
  weekday: 'short',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
})

/**
 * Whether one instant falls in a peak window.
 * @param atMs - epoch milliseconds.
 * @returns true for a peak instant.
 */
export function isPeak(atMs) {
  if (typeof atMs !== 'number' || !Number.isFinite(atMs)) return false
  let parts
  try {
    parts = formatter.formatToParts(new Date(atMs))
  } catch {
    return false
  }
  const field = (type) => parts.find((part) => part.type === type)?.value ?? ''
  const weekday = field('weekday')
  if (!SCHEDULE.peakDays.includes(weekday)) return false
  const date = `${field('year')}-${field('month')}-${field('day')}`
  if (SCHEDULE.holidays.has(date)) return false
  const minutes = Number(field('hour')) * 60 + Number(field('minute'))
  return SCHEDULE.peakWindows.some(([start, end]) => minutes >= start && minutes < end)
}

/** The provider/model named by a `request/header` event, when complete. */
export function headerRoute(event) {
  const config = event?.data?.header?.config
  const provider = typeof config?.provider === 'string' ? config.provider : ''
  const model = typeof config?.model === 'string' ? config.model : ''
  return provider !== '' && model !== '' ? { provider, model } : undefined
}

/** The provider/model embedded in a settled `assistant/message`, when complete. */
export function messageRoute(event) {
  const source = event?.data?.message?.source
  const provider = typeof source?.provider === 'string' ? source.provider : ''
  const model = typeof source?.model === 'string' ? source.model : ''
  return provider !== '' && model !== '' ? { provider, model } : undefined
}

/** Provider usage carried directly or by the last stream usage chunk. */
export function usageOf(event) {
  if (event?.type !== 'assistant/message' && event?.type !== 'assistant/attempt') return undefined
  const direct = event.data?.usage
  if (direct !== undefined && direct !== null && typeof direct === 'object') return direct
  const stream = event.data?.stream
  if (!Array.isArray(stream)) return undefined
  for (let index = stream.length - 1; index >= 0; index -= 1) {
    const record = stream[index]
    if (record?.type === 'chunk' && record.chunk?.type === 'usage' && record.chunk.usage !== undefined) {
      return record.chunk.usage
    }
  }
  return undefined
}

/**
 * Normalize one provider usage sample to non-negative integer counts.
 * @param usage - raw provider usage record.
 * @returns counts, or undefined when input/output are unusable.
 */
export function normalizeUsage(usage) {
  const count = (value) => typeof value === 'number' && Number.isFinite(value) && value >= 0
    ? Math.floor(value)
    : undefined
  const input = count(usage?.inputTokens)
  const output = count(usage?.outputTokens)
  if (input === undefined || output === undefined) return undefined
  const cacheRead = count(usage?.cacheReadTokens) ?? 0
  const cacheWrite = count(usage?.cacheWriteTokens) ?? 0
  let reasoning = count(usage?.reasoningTokens) ?? 0
  if (reasoning > output) reasoning = 0
  return { input, cacheRead, cacheWrite, output, reasoning }
}

/** Whether one raw stream chunk carries the model's first output token. */
function isTokenDelta(chunk) {
  switch (chunk?.type) {
    case 'text-delta':
    case 'reasoning-delta':
      return chunk.text !== ''
    case 'tool-call-delta':
      return chunk.argumentsDelta !== '' || chunk.name !== undefined
    default:
      return false
  }
}

/** Reconstructed time of one packed run's first token member, or undefined. */
function runFirstTokenTime(run) {
  if (run.type === 'tool-call-chunks' && run.name !== undefined) return run.time0
  const fragments = run.type === 'tool-call-chunks' ? run.args : run.texts
  if (!Array.isArray(fragments) || typeof run.time0 !== 'number') return undefined
  let time = run.time0
  for (let index = 0; index < fragments.length; index += 1) {
    if (index > 0) time += run.dt?.[index - 1] ?? 0
    if (typeof fragments[index] === 'string' && fragments[index] !== '') return time
  }
  return undefined
}

/**
 * Time of the first output token in one compact durable stream.
 * @param stream - compact records from one Assistant settlement.
 * @returns the first token's time, or undefined when the stream carries none.
 */
export function firstTokenTime(stream) {
  if (!Array.isArray(stream)) return undefined
  for (const record of stream) {
    if (record?.type === 'chunk') {
      if (isTokenDelta(record.chunk) && typeof record.time === 'number') return record.time
      continue
    }
    const time = runFirstTokenTime(record)
    if (time !== undefined) return time
  }
  return undefined
}

/** Stable identity of one bucket (provider/model/peak). */
function bucketKey(bucket) {
  return `${bucket.provider}\u0000${bucket.model}\u0000${bucket.peak ? 1 : 0}`
}

/**
 * Add or subtract one bucket inside an immutable bucket list.
 * @param list - current bucket list.
 * @param delta - bucket counts and identity.
 * @param sign - +1 to add, -1 to subtract.
 * @returns the next list (same reference when nothing changed).
 */
function addBuckets(list, delta, sign) {
  const key = bucketKey(delta)
  let index = -1
  for (let cursor = 0; cursor < list.length; cursor += 1) {
    if (bucketKey(list[cursor]) === key) {
      index = cursor
      break
    }
  }
  if (index === -1) {
    if (sign < 0) return list
    return list.concat([{
      provider: delta.provider,
      model: delta.model,
      peak: delta.peak,
      input: delta.input,
      cacheRead: delta.cacheRead,
      cacheWrite: delta.cacheWrite,
      output: delta.output,
      reasoning: delta.reasoning,
    }])
  }
  const current = list[index]
  const next = {
    provider: current.provider,
    model: current.model,
    peak: current.peak,
    input: Math.max(0, current.input + sign * delta.input),
    cacheRead: Math.max(0, current.cacheRead + sign * delta.cacheRead),
    cacheWrite: Math.max(0, current.cacheWrite + sign * delta.cacheWrite),
    output: Math.max(0, current.output + sign * delta.output),
    reasoning: Math.max(0, current.reasoning + sign * delta.reasoning),
  }
  const empty = next.input === 0 && next.cacheRead === 0 && next.cacheWrite === 0
    && next.output === 0 && next.reasoning === 0
  const copy = list.slice()
  if (empty) copy.splice(index, 1)
  else copy[index] = next
  return copy
}

/**
 * Add one bucket and its decode timing to a Turn, creating the Turn when needed.
 * @param turns - immutable Turn list.
 * @param turn - Turn number.
 * @param delta - bucket counts, identity, and decode timing.
 * @param sign - +1 to add, -1 to subtract.
 * @returns the next Turn list (same reference when nothing changed).
 */
function addToTurn(turns, turn, delta, sign) {
  let index = -1
  for (let cursor = 0; cursor < turns.length; cursor += 1) {
    if (turns[cursor].turn === turn) {
      index = cursor
      break
    }
  }
  const decodeMs = delta.decodeMs ?? 0
  const decodeTokens = delta.decodeTokens ?? 0
  if (index === -1) {
    if (sign < 0) return turns
    const buckets = addBuckets([], delta, sign)
    return turns.concat([{
      turn,
      startTime: null,
      endTime: null,
      decodeMs,
      decodeTokens,
      buckets,
    }])
  }
  const current = turns[index]
  const buckets = addBuckets(current.buckets, delta, sign)
  const nextDecodeMs = Math.max(0, (current.decodeMs ?? 0) + sign * decodeMs)
  const nextDecodeTokens = Math.max(0, (current.decodeTokens ?? 0) + sign * decodeTokens)
  if (buckets === current.buckets && nextDecodeMs === current.decodeMs && nextDecodeTokens === current.decodeTokens) {
    return turns
  }
  const copy = turns.slice()
  copy[index] = {
    ...current,
    buckets,
    decodeMs: nextDecodeMs,
    decodeTokens: nextDecodeTokens,
  }
  return copy
}

/** The empty projection state. */
export function initialState(sessionId = '') {
  return { sessionId, turns: [], totals: [], last: null, route: null }
}

/**
 * Pure transition over one committed session event.
 * @param state - state covering all prior events.
 * @param event - the next committed event.
 * @returns the next state (same reference for unrelated events).
 */
export function applyEvent(state, event) {
  const type = event?.type
  if (type === 'request/header') {
    const route = headerRoute(event)
    if (route === undefined) return state
    if (state.route !== null && state.route.provider === route.provider && state.route.model === route.model) return state
    return { ...state, route }
  }
  if (type === 'turn/start') {
    const turn = event.data?.turn
    if (!Number.isSafeInteger(turn)) return state
    const time = typeof event.time === 'number' && Number.isFinite(event.time) ? event.time : null
    let index = -1
    for (let cursor = 0; cursor < state.turns.length; cursor += 1) {
      if (state.turns[cursor].turn === turn) {
        index = cursor
        break
      }
    }
    if (index === -1) {
      return {
        ...state,
        turns: state.turns.concat([{
          turn,
          startTime: time,
          endTime: null,
          decodeMs: 0,
          decodeTokens: 0,
          buckets: [],
        }]),
      }
    }
    if (state.turns[index].startTime === time) return state
    const copy = state.turns.slice()
    copy[index] = { ...state.turns[index], startTime: time }
    return { ...state, turns: copy }
  }
  if (type === 'assistant/message' || type === 'assistant/attempt') {
    const usage = usageOf(event)
    const named = messageRoute(event)
    if (usage === undefined) {
      if (named === undefined) return state
      if (state.route !== null && state.route.provider === named.provider && state.route.model === named.model) return state
      return { ...state, route: named }
    }
    const turn = event.data?.turn
    const step = event.data?.step
    if (!Number.isSafeInteger(turn) || !Number.isSafeInteger(step)) return state
    const time = event.time
    if (typeof time !== 'number' || !Number.isFinite(time)) return state
    const counts = normalizeUsage(usage)
    if (counts === undefined) return state
    const route = named ?? state.route
    const provider = route?.provider ?? ''
    const model = route?.model ?? ''
    const firstToken = firstTokenTime(event.data?.stream)
    const decodeMs = firstToken === undefined ? 0 : Math.max(0, time - firstToken)
    const decodeTokens = firstToken === undefined ? 0 : counts.output
    const delta = { provider, model, peak: isPeak(time), ...counts, decodeMs, decodeTokens }
    let turns = state.turns
    let totals = state.totals
    if (state.last !== null && state.last.turn === turn && state.last.step === step) {
      turns = addToTurn(turns, state.last.turn, state.last, -1)
      totals = addBuckets(totals, state.last, -1)
    }
    turns = addToTurn(turns, turn, delta, +1)
    totals = addBuckets(totals, delta, +1)
    const last = {
      turn,
      step,
      provider,
      model,
      peak: delta.peak,
      ...counts,
      decodeMs,
      decodeTokens,
    }
    return { ...state, turns, totals, last, route: route ?? state.route }
  }
  if (type === 'llm/retry-started') {
    const turn = event.data?.turn
    const step = event.data?.step
    if (state.last !== null && state.last.turn === turn && state.last.step === step) {
      return { ...state, last: null }
    }
    return state
  }
  if (type === 'turn/end') {
    const turn = event.data?.turn
    if (!Number.isSafeInteger(turn)) return state
    const time = typeof event.time === 'number' && Number.isFinite(event.time) ? event.time : null
    let turns = state.turns
    let index = -1
    for (let cursor = 0; cursor < turns.length; cursor += 1) {
      if (turns[cursor].turn === turn) {
        index = cursor
        break
      }
    }
    if (index === -1) {
      turns = turns.concat([{
        turn,
        startTime: null,
        endTime: time,
        decodeMs: 0,
        decodeTokens: 0,
        buckets: [],
      }])
    } else if (turns[index].endTime !== time) {
      const copy = turns.slice()
      copy[index] = { ...turns[index], endTime: time }
      turns = copy
    }
    const last = state.last !== null && state.last.turn === turn ? null : state.last
    if (turns === state.turns && last === state.last) return state
    return { ...state, turns, last }
  }
  return state
}

/** Cache one wire view per (turns, totals) pair so unrelated state changes stay silent. */
const viewCache = new WeakMap()

/**
 * Build the client-visible value. Stable across state changes that only move
 * the internal route cursor, because the registry compares views by identity.
 * @param state - current projection state.
 * @returns the wire value `{ version, turns, totals }`.
 */
export function viewOf(state) {
  let inner = viewCache.get(state.turns)
  if (inner === undefined) {
    inner = new WeakMap()
    viewCache.set(state.turns, inner)
  }
  let cached = inner.get(state.totals)
  if (cached === undefined || cached.sessionId !== state.sessionId) {
    cached = {
      sessionId: state.sessionId,
      view: { version: 3, sessionId: state.sessionId, turns: state.turns, totals: state.totals },
    }
    inner.set(state.totals, cached)
  }
  return cached.view
}
