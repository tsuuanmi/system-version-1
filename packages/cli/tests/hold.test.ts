import assert from 'node:assert/strict'
import { test } from 'node:test'
import { holdDecision } from '../src/hold.ts'

const rec = (state: object) => ({ id: 'work:w1', state: { status: 'held', steps: {}, effects: {}, results: {}, ...state } }) as any
const X = `sha256:${'a'.repeat(64)}`

test('a Work that is not held has no decision', () => {
  assert.equal(holdDecision(rec({ status: 'running' })), undefined)
})

test('a held merge commit states the step, reason, commit and the three commands', () => {
  const text = holdDecision(
    rec({
      awaiting: 'ship',
      reason: 'ship: merge commit x awaits operator approval: gate',
      steps: { ship: { outputs: {} } },
      effects: { op: { stepId: 'ship', state: 'absent', held: X } },
    }),
  )!
  assert.match(text, /step:   ship/)
  assert.match(text, /reason: ship: merge commit x awaits/)
  assert.ok(text.includes(`commit: ${X}`))
  assert.match(text, /system approve work:w1\n/)
  assert.match(text, /system deny work:w1 --reason <why>/)
  assert.match(text, /system work retry work:w1 --step ship/)
})

test('an inconclusive verdict names its subject', () => {
  const text = holdDecision(rec({ awaiting: 'verify', reason: 'inconclusive', steps: { verify: { outputs: {}, verdict: 'inconclusive', subject: X } } }))!
  assert.ok(text.includes(`subject: ${X} (verdict inconclusive)`))
  assert.match(text, /system approve work:w1/)
})

test('an Outside-failure hold offers only a retry', () => {
  const text = holdDecision(
    rec({ awaiting: 'implement', reason: 'held after 3', steps: { implement: { outputs: {}, outside: { count: 3, cause: 'load', reason: 'x' } } } }),
  )!
  assert.doesNotMatch(text, /system approve|system deny/)
  assert.match(text, /system work retry work:w1 --step implement/)
})

test('an unknown effect outcome with no awaiting step offers a retry of its step', () => {
  const text = holdDecision(rec({ reason: 'the outcome of ship is unknown', effects: { op: { stepId: 'ship', state: 'unknown' } } }))!
  assert.doesNotMatch(text, /system approve/)
  assert.match(text, /system work retry work:w1 --step ship/)
})

test('approve of several Works rethrows a Host that does not answer and keeps going after a refusal', async () => {
  const { buildProgram } = await import('../src/cli.ts')
  const { NotRunning } = await import('@system/host-protocol')
  const { fakeHost } = await import('./fake-host.ts')
  const held = (id: string) => ({ id, events: [], state: { status: 'held', awaiting: 'ship', reason: 'r', steps: {}, effects: {} } }) as any
  const attempt = async (fail: (workId: string) => Error | undefined) => {
    const decided: string[] = []
    let err = ''
    let run: (() => Promise<number>) | undefined
    const host = fakeHost(
      { 'work.show': ({ workId }: any) => held(workId) },
      {
        decide: async ({ workId }: any, _who: any, hooks: any) => {
          decided.push(workId)
          const error = fail(workId)
          if (error) throw error
          hooks?.recorded?.()
          return { state: { status: 'succeeded' } } as any
        },
      },
    )
    const io = { out() {}, err: (t: string) => (err += t), confirmHuman: async () => 'tan' } as any
    const program = buildProgram(host, io, (r: any) => (run = r))
    program.exitOverride()
    await program.parseAsync(['node', 'system', 'approve', 'w1', 'w2', 'w3', '--reason', 'r'])
    return {
      decided,
      err: () => err,
      result: run!().then(
        (code) => ({ code }),
        (error) => ({ error }),
      ),
    }
  }
  // A Host that stops answering at w2: the command ends there, w3 gets no decision, and the line names w2 and w3.
  const gone = await attempt((id) => (id === 'w2' ? new NotRunning('the System Host is not running') : undefined))
  const ended = (await gone.result) as { error?: unknown }
  assert.ok(ended.error instanceof NotRunning)
  assert.deepEqual(gone.decided, ['w1', 'w2'])
  assert.match(gone.err(), /not decided: w2 w3/)
  // A refusal: the line, the code 1, and w3 is still decided.
  const refused = await attempt((id) => (id === 'w2' ? new Error('no longer held') : undefined))
  assert.deepEqual(await refused.result, { code: 1 })
  assert.deepEqual(refused.decided, ['w1', 'w2', 'w3'])
  assert.match(refused.err(), /system: w2: no longer held/)
})
