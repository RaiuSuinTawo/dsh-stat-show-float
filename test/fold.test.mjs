import test from 'node:test'
import assert from 'node:assert/strict'
import {
  applyEvent,
  initialState,
  isPeak,
  viewOf,
} from '../lib/fold.js'

/** Build one synthetic session event. */
function ev(type, data, time) {
  return { type, seq: 0, time, data }
}

/** Build a settled assistant message with one usage record. */
function message(turn, step, provider, model, usage, time) {
  return ev('assistant/message', {
    turn,
    step,
    message: { source: { provider, model } },
    usage,
  }, time)
}

/** Peak windows in Beijing time. */
test('peak clock follows the Beijing weekday windows and 2026 holidays', () => {
  assert.equal(isPeak(Date.parse('2026-11-06T10:00:00+08:00')), true)
  assert.equal(isPeak(Date.parse('2026-11-06T12:00:00+08:00')), false)
  assert.equal(isPeak(Date.parse('2026-11-06T13:59:00+08:00')), false)
  assert.equal(isPeak(Date.parse('2026-11-06T14:00:00+08:00')), true)
  assert.equal(isPeak(Date.parse('2026-11-06T18:00:00+08:00')), false)
  assert.equal(isPeak(Date.parse('2026-11-07T10:00:00+08:00')), false)
  assert.equal(isPeak(Date.parse('2026-10-05T10:00:00+08:00')), false)
  assert.equal(isPeak(Date.parse('2026-10-08T10:00:00+08:00')), true)
})

test('one turn keeps one bucket per model and peak bucket', () => {
  const peakTime = Date.parse('2026-11-06T10:00:00+08:00')
  const offTime = Date.parse('2026-11-06T13:00:00+08:00')
  let state = initialState()
  state = applyEvent(state, ev('request/header', { header: { config: { provider: 'deepseek', model: 'deepseek-flash' } }, reason: 'start' }, peakTime))
  state = applyEvent(state, message(1, 1, 'deepseek', 'deepseek-flash', {
    inputTokens: 100, cacheReadTokens: 900, cacheWriteTokens: 0, outputTokens: 50,
  }, peakTime))
  state = applyEvent(state, ev('request/header', { header: { config: { provider: 'deepseek', model: 'deepseek-v4-pro' } }, reason: 'route' }, offTime))
  state = applyEvent(state, message(1, 2, 'deepseek', 'deepseek-v4-pro', {
    inputTokens: 200, cacheReadTokens: 0, cacheWriteTokens: 1000, outputTokens: 20,
  }, offTime))
  state = applyEvent(state, ev('turn/end', { turn: 1, reason: { kind: 'done' } }, offTime))

  assert.equal(state.turns.length, 1)
  assert.equal(state.turns[0].turn, 1)
  assert.equal(state.turns[0].endTime, offTime)
  assert.equal(state.turns[0].buckets.length, 2)
  const flash = state.turns[0].buckets.find((bucket) => bucket.model === 'deepseek-flash')
  const pro = state.turns[0].buckets.find((bucket) => bucket.model === 'deepseek-v4-pro')
  assert.equal(flash.peak, true)
  assert.equal(flash.input, 100)
  assert.equal(flash.cacheRead, 900)
  assert.equal(flash.output, 50)
  assert.equal(pro.peak, false)
  assert.equal(pro.input, 200)
  assert.equal(pro.cacheWrite, 1000)
  assert.equal(pro.output, 20)

  const totals = state.totals
  assert.equal(totals.length, 2)
  assert.equal(totals.reduce((sum, bucket) => sum + bucket.output, 0), 70)
})

test('a streaming sample is replaced by the settled message for the same attempt', () => {
  const time = Date.parse('2026-11-06T10:00:00+08:00')
  let state = initialState()
  state = applyEvent(state, ev('assistant/attempt', {
    turn: 1, step: 1, stream: [{ type: 'chunk', chunk: { type: 'usage', usage: { inputTokens: 10, outputTokens: 5 } } }],
  }, time))
  assert.equal(state.totals[0].input, 10)
  state = applyEvent(state, message(1, 1, 'deepseek', 'deepseek-flash', {
    inputTokens: 100, cacheReadTokens: 0, cacheWriteTokens: 0, outputTokens: 50,
  }, time))
  assert.equal(state.totals.length, 1)
  assert.equal(state.totals[0].input, 100)
  assert.equal(state.totals[0].output, 50)
})

test('a retried attempt keeps both billed settlements', () => {
  const time = Date.parse('2026-11-06T10:00:00+08:00')
  let state = initialState()
  state = applyEvent(state, ev('assistant/attempt', {
    turn: 1, step: 1, stream: [{ type: 'chunk', chunk: { type: 'usage', usage: { inputTokens: 10, outputTokens: 5 } } }],
  }, time))
  state = applyEvent(state, ev('llm/retry-started', { turn: 1, step: 1 }, time))
  state = applyEvent(state, ev('assistant/attempt', {
    turn: 1, step: 1, stream: [{ type: 'chunk', chunk: { type: 'usage', usage: { inputTokens: 20, outputTokens: 6 } } }],
  }, time))
  assert.equal(state.totals.length, 1)
  assert.equal(state.totals[0].input, 30)
  assert.equal(state.totals[0].output, 11)
})

test('route-only header changes do not publish a new wire view', () => {
  const time = Date.parse('2026-11-06T10:00:00+08:00')
  let state = initialState()
  state = applyEvent(state, message(1, 1, 'deepseek', 'deepseek-flash', {
    inputTokens: 1, outputTokens: 1,
  }, time))
  const before = viewOf(state)
  state = applyEvent(state, ev('request/header', {
    header: { config: { provider: 'deepseek', model: 'deepseek-v4-pro' } }, reason: 'route',
  }, time))
  const after = viewOf(state)
  assert.equal(before, after)
})

test('per-turn decode timing and wall boundaries come from the logged events', () => {
  const start = Date.parse('2026-11-06T10:00:00+08:00')
  const first = start + 1200
  const settled = start + 5200
  const ended = start + 6000
  let state = initialState()
  state = applyEvent(state, ev('turn/start', { turn: 1 }, start))
  state = applyEvent(state, ev('assistant/message', {
    turn: 1,
    step: 1,
    message: { source: { provider: 'deepseek', model: 'deepseek-flash' } },
    usage: { inputTokens: 10, outputTokens: 100 },
    stream: [{ type: 'text-chunks', time0: first, index: 0, dt: [], texts: ['a'] }],
  }, settled))
  state = applyEvent(state, ev('turn/end', { turn: 1, reason: { kind: 'done' } }, ended))
  const turn = state.turns[0]
  assert.equal(turn.startTime, start)
  assert.equal(turn.endTime, ended)
  assert.equal(turn.decodeMs, settled - first)
  assert.equal(turn.decodeTokens, 100)
})
