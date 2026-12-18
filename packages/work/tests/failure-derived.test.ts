/** i-44: a failure whose event carries no `failure@1` fields is placed at read time from the event's other typed fields. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { WorkEvent, WorkRecord } from '../src/record.ts'
import { classify } from '../src/failures.ts'
import { summarize } from '../src/summary.ts'

const id = (c: string) => `sha256:${c.repeat(64)}`
type Unnumbered = WorkEvent extends infer E ? (E extends WorkEvent ? Omit<E, 'seq'> : never) : never
const at = '2026-12-05T00:00:00.000Z'
const build = (events: Unnumbered[]): WorkRecord =>
  ({
    id: 'work:1',
    events: events.map((e, seq) => ({ ...e, seq }) as WorkEvent),
    state: { status: 'failed', specId: id('a'), criteria: {}, steps: {}, effects: {}, results: {} },
  }) as unknown as WorkRecord
const admitted: Unnumbered = { type: 'admitted', at, caller: { type: 'agent', operatorId: 't' }, specId: id('a'), source: { kind: 'direct-task' } }
const attempt = (extra: object): Unnumbered =>
  ({ type: 'observed', at, stepId: 'task', attemptId: 'a', status: 'failed', outputs: {}, reason: 'x', usage: {}, ...extra }) as unknown as Unnumbered
const verdict = (verdict: string, extra: object = {}): Unnumbered =>
  ({
    type: 'verified',
    at,
    stepId: 'checks',
    attemptId: 'v',
    subject: id('c'),
    criteria: 'c',
    verdict,
    reason: 'r',
    verdictId: id('1'),
    ...extra,
  }) as unknown as Unnumbered
const classes = (events: Unnumbered[]) => classify(build([admitted, ...events])).map((f) => [f.cause, f.class])

test('an attempt without fields is placed by noChange, a blocked finalResult or empty outputs; any other stays unrecorded', () => {
  assert.deepEqual(classes([attempt({ noChange: true, outputs: { o: id('b') } })]), [['change', 'change-attempt:no-change']])
  assert.deepEqual(classes([attempt({ finalResult: { status: 'blocked', reason: 'b' }, outputs: { o: id('b') } })]), [
    ['change', 'change-attempt:worker-blocked'],
  ])
  assert.deepEqual(classes([attempt({})]), [['change', 'change-attempt:no-output']])
  assert.deepEqual(classes([attempt({ outputs: { o: id('b') } })]), [['unrecorded', 'unrecorded']])
  // An event with fields classes as before.
  assert.deepEqual(classes([attempt({ failure: { kind: 'quota' } })]), [['quota', 'quota']])
})

test('a verdict without fields takes its pinned verifier ref, the hold on it inherits it; a typed rejected places a failed publish; an Approval wait is no failure', () => {
  const ref = { ref: 'code.required-checks', version: '1' }
  const held = { type: 'terminal', at, outcome: 'held', reason: 'h', hold: 'inconclusive' } as unknown as Unnumbered
  assert.deepEqual(classes([verdict('fail', { verifier: ref })]), [['change', 'change-verdict:code.required-checks']])
  assert.deepEqual(classes([verdict('inconclusive', { verifier: ref }), held]), [
    ['change', 'change-verdict:code.required-checks'],
    ['change', 'change-verdict:code.required-checks'],
  ])
  assert.deepEqual(classes([verdict('fail')]), [['unrecorded', 'unrecorded']])
  const publish = (rejected?: string) =>
    ({ type: 'effect-observed', at, state: 'failed', reason: 'p', ...(rejected ? { rejected } : {}) }) as unknown as Unnumbered
  assert.deepEqual(classes([publish('merge-check')]), [['change', 'change-publish:merge-check']])
  assert.deepEqual(classes([publish('conflict')]), [['conflict', 'conflict']])
  assert.deepEqual(classes([publish()]), [['unrecorded', 'unrecorded']])
  const wait = (extra: object) => ({ type: 'terminal', at, outcome: 'held', reason: 'w', awaiting: 'gate', ...extra }) as unknown as Unnumbered
  assert.deepEqual(classes([verdict('pass'), wait({})]), [])
  assert.equal(summarize(build([admitted, verdict('pass'), wait({})])).approvalHolds, 1)
  assert.equal(summarize(build([admitted, verdict('fail'), wait({})])).approvalHolds, undefined)
  assert.deepEqual(classes([verdict('fail'), wait({})]), [
    ['unrecorded', 'unrecorded'],
    ['unrecorded', 'unrecorded'],
  ])
  assert.deepEqual(classes([wait({ failure: { kind: 'restart' } })]), [['restart', 'restart']])
})
