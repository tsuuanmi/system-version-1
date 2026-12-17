/** The adapters' failure fields: from the CLI's machine-readable output; the vendor's words only at the vendor-text boundary. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { adapterFor } from '../src/adapters/index.ts'

const claude = adapterFor('claude-code')!
const codex = adapterFor('codex')!

const result = (fields: object) => JSON.stringify({ type: 'result', is_error: true, result: 'It failed', subtype: 'success', ...fields })

test("claude-code: the result event's api_error_status is the field: 429 quota, 401 signed out; the message is not read for them", () => {
  assert.deepEqual(claude.parse(result({ api_error_status: 429 })).failure, { kind: 'quota', cause: 'http-429' })
  assert.deepEqual(claude.parse(result({ api_error_status: 401, result: 'reworded entirely' })).failure, { kind: 'signed-out', cause: 'http-401' })
  assert.equal(claude.parse(result({ api_error_status: 500 })).failure, undefined)
})

test('claude-code: a quota failure carries the reset of the rate_limit_event window that is full; none without one', () => {
  const at = Math.floor(Date.now() / 1000) + 7200
  const event = (info: object) => JSON.stringify({ type: 'rate_limit_event', rate_limit_info: info })
  const rejected = event({ status: 'rejected', rateLimitType: 'five_hour', resetsAt: at })
  assert.deepEqual(claude.parse(`${rejected}\n${result({ api_error_status: 429 })}`).failure, {
    kind: 'quota',
    cause: 'http-429',
    resetsAt: new Date(at * 1000).toISOString(),
  })
  assert.deepEqual(
    claude.parse(`${event({ status: 'allowed', rateLimitType: 'five_hour', utilization: 0.4, resetsAt: at })}\n${result({ api_error_status: 429 })}`).failure,
    { kind: 'quota', cause: 'http-429' },
  )
  assert.deepEqual(claude.parse(result({ api_error_status: 429 })).failure, { kind: 'quota', cause: 'http-429' })
  // The English "resets 3pm" is not read any more.
  assert.deepEqual(claude.parse(result({ result: "You've hit your limit · resets 3pm (UTC)" })).failure, { kind: 'quota', cause: 'vendor-text' })
})

test('claude-code: without a status only the vendor text names the cause, and a success has no failure', () => {
  assert.equal(claude.parse(result({ result: "You've hit your 5-hour limit · resets 6pm (UTC)" })).failure?.kind, 'quota')
  assert.equal(claude.parse(result({ result: 'Invalid API key · Please run /login' })).failure?.kind, 'signed-out')
  assert.equal(claude.parse(result({ result: 'the tests failed' })).failure, undefined)
  assert.equal(claude.parse(JSON.stringify({ type: 'result', is_error: false, result: 'ok' }), { structured: false }).failure, undefined)
})

const codexEvents = (...events: object[]) => `${[{ type: 'turn.started' }, ...events].map((e) => JSON.stringify(e)).join('\n')}\n`

// Codex's own words (openai/codex main, 2026-12-15): `protocol/src/error.rs` for the usage limit (a typographic apostrophe), `login/src/auth/manager.rs`
// for a refresh token. `codex exec --json` carries only `message` on `error` and `turn.failed` (`ThreadErrorEvent`), so the message is all there is.
const USAGE_LIMIT = 'You\u2019ve hit your usage limit. Visit https://chatgpt.com/settings/usage to purchase more credits or try again at 3:04 PM.'
const REFRESH_EXPIRED = 'Your access token could not be refreshed because your refresh token has expired. Please log out and sign in again.'

test('codex: an error has only its message, read at the vendor-text boundary; a plain failure has no fields', () => {
  assert.deepEqual(codex.parse(codexEvents({ type: 'error', message: USAGE_LIMIT }), { structured: false }).failure, { kind: 'quota', cause: 'vendor-text' })
  assert.deepEqual(codex.parse(codexEvents({ type: 'turn.failed', error: { message: REFRESH_EXPIRED } }), { structured: false }).failure, {
    kind: 'signed-out',
    cause: 'vendor-text',
  })
  assert.equal(
    codex.parse(codexEvents({ type: 'turn.failed', error: { message: 'Your workspace is out of credits' } }), { structured: false }).failure?.kind,
    'quota',
  )
  assert.equal(codex.parse(codexEvents({ type: 'turn.failed', error: { message: 'the model refused' } }), { structured: false }).failure, undefined)
})

test('a codex error after the last turn.completed still fails with its kind', () => {
  const done = { type: 'turn.completed', usage: { input_tokens: 1, output_tokens: 1 } }
  const error = { type: 'error', message: USAGE_LIMIT }
  const after = codex.parse(codexEvents(done, error), { structured: false })
  assert.equal(after.ok, false)
  assert.equal(after.message, USAGE_LIMIT)
  assert.deepEqual(after.failure, { kind: 'quota', cause: 'vendor-text' })
  const before = codex.parse(codexEvents(error, done), { structured: false })
  assert.equal(before.ok, true)
  assert.equal(before.failure, undefined)
  assert.ok(before.usage)
  const failed = codex.parse(codexEvents(error, { type: 'turn.failed', error: { message: 'boom' } }, done), { structured: false })
  assert.equal(failed.ok, false)
  assert.equal(failed.message, 'boom')
})

test("an invalid structured final result is the adapter's failure; a missing one is not", () => {
  const done = (text: string) =>
    codexEvents({ type: 'item.completed', item: { type: 'agent_message', text } }, { type: 'turn.completed', usage: { input_tokens: 1, output_tokens: 1 } })
  assert.equal(codex.parse(done('not json')).failure?.kind, 'adapter')
  assert.equal(codex.parse(done('{"status":"maybe"}')).failure?.kind, 'adapter')
  const extra = codex.parse(done('{"status":"done","reason":"ok","detail":"unexpected"}'))
  assert.equal(extra.ok, false)
  assert.deepEqual(extra.failure, { kind: 'adapter', cause: 'invalid-final-result' })
  assert.equal(extra.finalResult, undefined)
  assert.equal(extra.usage?.outputTokens, 1)
  assert.equal(codex.parse(done('')).failure, undefined)
})
