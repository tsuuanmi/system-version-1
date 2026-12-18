/**
 * The attempt lifecycle written once (the time limit, cancel, the whole log and prompt, the declared outputs, the result's shape),
 * with a stand-in turn in place of a Runtime.
 */
import assert from 'node:assert/strict'
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, test } from 'node:test'
import type { WorkerRequest } from '@system/work'
import { memoryArtifacts } from '../../testing/support/memory.ts'
import { minutesToMs, runAttempt, type Turn, type TurnContext } from '../src/index.ts'

const root = mkdtempSync(join(tmpdir(), 'system-lifecycle-'))
after(() => rmSync(root, { recursive: true, force: true }))

const executor = { ref: 'x/y', account: 'y', command: 'x', version: '1' }
function request(outputs: string[], signal = new AbortController().signal): WorkerRequest {
  return { workId: 'work:test', attemptId: `attempt:${Math.random().toString(16).slice(2)}`, stepId: 's', capabilities: [], inputs: {}, outputs, signal }
}
const aborted = (ctx: TurnContext) =>
  new Promise<void>((resolve) => {
    if (ctx.signal.aborted) resolve()
    else ctx.signal.addEventListener('abort', () => resolve(), { once: true })
  })

function run(req: WorkerRequest, turn: Turn, extra: Partial<Parameters<typeof runAttempt>[0]> = {}) {
  const { artifacts } = memoryArtifacts()
  return runAttempt({
    artifacts,
    ref: 'x/y',
    executor,
    request: req,
    dir: join(root, req.attemptId.replace(/[^a-z0-9-]/gi, '_')),
    timeoutMs: 5 * 60_000,
    cancelReason: 'cancelled; stopped',
    log: () => 'log\n',
    turn,
    ...extra,
  }).then((result) => ({ result, artifacts }))
}

test('the time limit stops the turn through its signal and fails with the limit named, keeping the partial outputs', async () => {
  const { result } = await run(
    request(['report']),
    async (ctx) => {
      writeFileSync(join(ctx.ws.outputs, 'report'), 'half')
      await aborted(ctx)
      return {}
    },
    { timeoutMs: 30 },
  )
  assert.equal(result.status, 'failed')
  assert.equal(result.reason, 'attempt exceeded its time limit of 0.0005 minutes')
  assert.deepEqual(result.failure, { kind: 'timeout' }, 'the limit is a field, not only words')
  assert.deepEqual(result.outputs, {})
  assert.ok(result.partial?.report)
})

test('attempt profile clocks refuse out-of-range delays instead of becoming a 1 ms timer', () => {
  assert.equal(minutesToMs(undefined), undefined)
  assert.equal(minutesToMs(0.05), 3000)
  assert.equal(minutesToMs(35_791), 35_791 * 60_000)
  for (const minutes of [35_792, Infinity, NaN, -1, 0]) assert.throws(() => minutesToMs(minutes), RangeError)
})

test('with no limit configured the lifecycle sets no wall-clock timer', async () => {
  const { artifacts } = memoryArtifacts()
  const seen: number[] = []
  const real = global.setTimeout
  global.setTimeout = ((fn: () => void, ms?: number, ...rest: unknown[]) => {
    if (ms !== undefined && ms >= 60_000) seen.push(ms)
    return real(fn, ms, ...rest)
  }) as typeof setTimeout
  try {
    await runAttempt({
      artifacts,
      ref: 'x/y',
      executor,
      request: request([]),
      dir: join(root, 'default-limit'),
      cancelReason: 'c',
      log: () => '',
      turn: async () => ({}),
    })
  } finally {
    global.setTimeout = real
  }
  assert.deepEqual(seen, [])
})

test('a stall limit stops a turn that reports no activity for that long, and names it', async () => {
  const { result } = await run(
    request([]),
    async (ctx) => {
      ctx.activity()
      await aborted(ctx)
      return {}
    },
    { timeoutMs: undefined, stallMs: 30 },
  )
  assert.equal(result.status, 'failed')
  assert.equal(result.reason, 'attempt stalled: no output for 0.0005 minutes')
  assert.deepEqual(result.failure, { kind: 'timeout' })
})

test('activity restarts the stall clock, so a turn that keeps reporting is never cut', async () => {
  const { result } = await run(
    request([]),
    async (ctx) => {
      for (let i = 0; i < 8; i++) {
        ctx.activity()
        await new Promise((resolve) => setTimeout(resolve, 10))
      }
      return {}
    },
    { timeoutMs: undefined, stallMs: 90 },
  )
  assert.equal(result.status, 'succeeded', result.reason)
})

test('a turn that never reports activity is not stall-limited', async () => {
  const { result } = await run(
    request([]),
    async () => {
      await new Promise((resolve) => setTimeout(resolve, 150))
      return {}
    },
    { timeoutMs: undefined, stallMs: 30 },
  )
  assert.equal(result.status, 'succeeded', result.reason)
})

test("a cancel is cancelled, not failed, with the partial outputs and the Runtime's reason", async () => {
  const abort = new AbortController()
  const { result } = await run(request(['report'], abort.signal), async (ctx) => {
    writeFileSync(join(ctx.ws.outputs, 'report'), 'half')
    abort.abort()
    await aborted(ctx)
    return { failure: 'would be a failure otherwise', usage: { inputTokens: 1, outputTokens: 1, source: 'incomplete' } }
  })
  assert.equal(result.status, 'cancelled')
  assert.equal(result.reason, 'cancelled; stopped')
  assert.equal(result.usage, undefined, 'the interrupted turn reported only an incomplete count')
  assert.deepEqual(result.outputs, {})
  assert.ok(result.partial?.report)
  assert.ok(result.log)
})

test('a cancel during log storage or teardown keeps the captured files and settled evidence for retry', async () => {
  for (const phase of ['log', 'teardown']) {
    const abort = new AbortController()
    const usage = { inputTokens: 5, outputTokens: 2, source: 'test' }
    const { result, artifacts } = await run(
      request(['report'], abort.signal),
      async ({ ws }) => {
        writeFileSync(join(ws.outputs, 'report'), 'done')
        return { usage }
      },
      {
        settle: async () => ({ evidence: 'artifact:e' }),
        log: () => {
          if (phase === 'log') abort.abort()
          return 'log'
        },
        teardown: async () => {
          if (phase === 'teardown') abort.abort()
        },
      },
    )
    assert.equal(result.status, 'cancelled', phase)
    assert.equal(result.reason, 'cancelled; stopped')
    assert.deepEqual(result.outputs, {})
    assert.equal(Buffer.from(await artifacts.readBytes(result.partial!.report!)).toString(), 'done')
    assert.equal(result.partial?.evidence, 'artifact:e')
    assert.deepEqual(result.usage, usage)
    assert.ok(result.log)
  }
})

test('a cancel before the turn starts still reaches it as an aborted signal', async () => {
  const abort = new AbortController()
  abort.abort()
  let was: boolean | undefined
  const { result } = await run(request([], abort.signal), async (ctx) => {
    was = ctx.signal.aborted
    return {}
  })
  assert.equal(was, true)
  assert.equal(result.status, 'cancelled')
})

test('a stop the turn asks for fails with its reason, after a cancel and before the limit', async () => {
  const { result } = await run(request([]), async (ctx) => {
    ctx.stop('over budget: 1 minutes')
    await aborted(ctx)
    return {}
  })
  assert.equal(result.status, 'failed')
  assert.equal(result.reason, 'over budget: 1 minutes')
})

test('a declared output the turn did not write fails the attempt, naming it; one written is captured', async () => {
  const written = await run(request(['report']), async (ctx) => {
    writeFileSync(join(ctx.ws.outputs, 'report'), 'done')
    return { message: 'hi' }
  })
  assert.equal(written.result.status, 'succeeded')
  assert.ok(written.result.outputs.report)
  assert.equal(written.result.message, 'hi')
  const missing = await run(request(['report', 'extra']), async (ctx) => {
    writeFileSync(join(ctx.ws.outputs, 'report'), 'done')
    return {}
  })
  assert.equal(missing.result.status, 'failed')
  assert.equal(missing.result.reason, 'x/y wrote no output file for extra')
  assert.equal(missing.result.retryable, true)
  assert.deepEqual(missing.result.outputs, {})
  assert.ok(missing.result.partial?.report)
  const block = await run(request(['a']), async () => ({ captured: { outputs: {}, missing: ['a'] } }), { outputNoun: 'block', files: false })
  assert.equal(block.result.reason, 'x/y wrote no output block for a')
  assert.equal(block.result.retryable, true)
  const web = await run(request(['sources']), async () => ({ captured: { outputs: {}, missing: ['sources'] } }), {
    outputNoun: 'block',
    files: false,
    ref: 'web/chatgpt/1',
  })
  assert.equal(web.result.reason, 'web/chatgpt/1 wrote no output block for sources')
  assert.equal(web.result.retryable, true)
})

test('i-46: a missing or empty output result and a thrown Worker carry failure kind adapter with cause no-output or worker-threw', async () => {
  const missing = await run(request(['a']), async () => ({ captured: { outputs: {}, missing: ['a'] } }), { outputNoun: 'block', files: false })
  assert.deepEqual(missing.result.failure, { kind: 'adapter', cause: 'no-output' })
  const empty = await run(request(['a']), async () => ({ captured: { outputs: {}, missing: [], empty: ['a'] } }), { outputNoun: 'block', files: false })
  assert.equal(empty.result.status, 'failed')
  assert.deepEqual(empty.result.failure, { kind: 'adapter', cause: 'no-output' })
  const own = await run(request([]), async () => ({ failure: 'x', fields: { kind: 'site' } }))
  assert.deepEqual(own.result.failure, { kind: 'site' })
})

test("the turn's own failure fails the attempt with the usage and summary it reported", async () => {
  const { result } = await run(request([]), async () => ({ failure: 'x/y exit 1: boom', usage: { inputTokens: 1 } as never, summary: { tools: 0 } as never }))
  assert.equal(result.status, 'failed')
  assert.equal(result.reason, 'x/y exit 1: boom')
  assert.deepEqual(result.usage, { inputTokens: 1 })
  assert.deepEqual(result.executor, executor)
})

test('the log is stored whole as an Artifact', async () => {
  const big = `${'line of log\n'.repeat(60_000)}`
  assert.ok(big.length > 256 * 1024)
  const { result, artifacts } = await run(request([]), async () => ({}), { log: () => big })
  assert.equal(result.status, 'succeeded')
  const bytes = await artifacts.readBytes(result.log!)
  assert.equal(Buffer.from(bytes).toString(), big)
})

test('settle runs before the log is read, and what it returns joins the partial outputs; the teardown and the workspace cleanup always run', async () => {
  const order: string[] = []
  let dir = ''
  const req = request([])
  const { result } = await run(
    req,
    async (ctx) => {
      dir = ctx.ws.root
      return {}
    },
    {
      settle: async (r) => {
        order.push(`settle ${r.status}`)
        return { evidence: 'artifact:e' }
      },
      log: () => {
        order.push('log')
        return 'l'
      },
      teardown: async () => {
        order.push('teardown')
      },
    },
  )
  assert.deepEqual(order, ['settle succeeded', 'log', 'teardown'])
  assert.equal(result.partial?.evidence, 'artifact:e')
  assert.equal(existsSync(join(dir, 'work')), false)
})

test("a turn's cause is carried to a failed result and never to a successful one (cause-1)", async () => {
  const failed = await run(request([]), async () => ({ failure: 'the site did not take the paste', cause: 'attach' }), { files: false })
  assert.equal(failed.result.status, 'failed')
  assert.equal(failed.result.cause, 'attach')
  const ok = await run(request([]), async () => ({ cause: 'attach' }), { files: false })
  assert.equal(ok.result.status, 'succeeded')
  assert.equal('cause' in ok.result, false)
})

test('an empty or whitespace-only declared output fails the attempt, naming it; an optional one is not written', async () => {
  const empty = await run(request(['items']), async (ctx) => {
    writeFileSync(join(ctx.ws.outputs, 'items'), '')
    return {}
  })
  assert.equal(empty.result.status, 'failed')
  assert.equal(empty.result.reason, 'x/y wrote an empty output file: output items is empty')
  assert.equal(empty.result.retryable, true)
  assert.deepEqual(empty.result.outputs, {})
  const blank = await run(request(['items', 'report']), async (ctx) => {
    writeFileSync(join(ctx.ws.outputs, 'items'), ' \n\t\n')
    writeFileSync(join(ctx.ws.outputs, 'report'), 'done')
    return {}
  })
  assert.equal(blank.result.status, 'failed')
  assert.equal(blank.result.reason, 'x/y wrote an empty output file: output items is empty')
  assert.ok(blank.result.partial?.report)
  const optional = await run({ ...request(['report']), optionalOutputs: ['extra'] }, async (ctx) => {
    writeFileSync(join(ctx.ws.outputs, 'report'), 'done')
    writeFileSync(join(ctx.ws.outputs, 'extra'), '')
    return {}
  })
  assert.equal(optional.result.status, 'succeeded')
  assert.equal(optional.result.outputs.extra, undefined)
  const padded = await run(request(['report']), async (ctx) => {
    writeFileSync(join(ctx.ws.outputs, 'report'), '  x \n')
    return {}
  })
  assert.equal(padded.result.status, 'succeeded')
})

// Item redact-1 (RES-0016): no secret reaches a stored Artifact from an attempt.
const TOKEN = 'sk-ant-oat01-' + 'A1b2C3d4E5f6G7h8I9j0'.repeat(3)
const stored = async (r: Awaited<ReturnType<typeof run>>) => Buffer.from(await r.artifacts.readBytes(r.result.log!)).toString()
const envEvent = (content: string) => JSON.stringify({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', content }] } })

test('a stream-json log whose tool output prints an environment with a token is stored without it', async () => {
  const log = `${envEvent(`HOME=/home/a\nCLAUDE_CODE_OAUTH_TOKEN=${TOKEN}\nPATH=/usr/bin`)}\n${JSON.stringify({ type: 'result', result: `leaked ${TOKEN}` })}\n`
  const r = await run(request([]), async () => ({}), { log: () => log })
  const text = await stored(r)
  assert.ok(!text.includes(TOKEN), text)
  assert.ok(!text.includes('A1b2C3d4E5f6'), text)
  for (const line of text.trim().split('\n')) JSON.parse(line)
})

test('the Account token is masked by value, in the log, the failure reason and the summary', async () => {
  const secret = 'plain-account-secret-value'
  const r = await run(
    request([]),
    async () => ({
      failure: `exit 1: bad ${secret}`,
      summary: {
        runtime: 'claude-code',
        toolCalls: {},
        filesRead: [`/x/${secret}`],
        filesEdited: [],
        longest: [],
        toolSeconds: 0,
        toolShare: 0,
        durationMs: 1,
        numTurns: 1,
      } as never,
    }),
    { log: () => `echo ${secret}\n`, secrets: [secret] },
  )
  assert.ok(!(await stored(r)).includes(secret))
  assert.ok(!r.result.reason!.includes(secret), r.result.reason)
  assert.ok(!JSON.stringify(r.result.summary).includes(secret))
  assert.match(r.result.reason!, /^exit 1: bad /)
})

test('the final message and finalResult carry no secret and unchanged text stays byte for byte', async () => {
  const secret = 'plain-account-secret-value'
  const finalResult = { status: 'blocked', reason: `saw ${secret}`, nested: { list: [`key ${TOKEN}`] } } as never
  const r = await run(request([]), async () => ({ message: `I echo ${secret} and ${TOKEN}`, finalResult }), { secrets: [secret] })
  assert.ok(!r.result.message!.includes(secret), r.result.message)
  assert.ok(!r.result.message!.includes('A1b2C3d4E5f6'), r.result.message)
  const text = JSON.stringify(r.result.finalResult)
  assert.ok(!text.includes(secret) && !text.includes('A1b2C3d4E5f6'), text)
  assert.match(r.result.message!, /^I echo /)

  const plain = { status: 'done', reason: 'all good  ' } as never
  const same = await run(request([]), async () => ({ message: 'fine\n  text ', finalResult: plain }), { secrets: [secret] })
  assert.equal(same.result.message, 'fine\n  text ')
  assert.deepEqual(same.result.finalResult, plain)
  const none = await run(request([]), async () => ({}), { secrets: [secret] })
  assert.equal('message' in none.result, false)
  assert.equal('finalResult' in none.result, false)

  const failed = await run(request([]), async () => ({ failure: 'x', message: `m ${secret}`, finalResult }), { secrets: [secret] })
  assert.ok(!JSON.stringify(failed.result).includes(secret))
})

test('a token in a large log is still masked', async () => {
  const filler = 'x'.repeat(100)
  const line = (n: number) => `${filler} ${n}\n`
  let text = ''
  for (let i = 0; text.length < 512 * 1024; i++) text += line(i)
  const at = text.length - 128 * 1024
  const log = `${text.slice(0, at)}ANTHROPIC_API_KEY=${TOKEN} trailing${text.slice(at)}`
  const r = await run(request([]), async () => ({}), { log: () => log })
  const out = await stored(r)
  assert.equal(out.includes('bytes cut by System'), false)
  assert.ok(!out.includes('A1b2C3d4E5f6'))
  const plain = 'ACCOUNT-SECRET-123'
  const cut = await run(request([]), async () => ({}), { log: () => `${plain}\n${text}${plain}`, secrets: [plain] })
  assert.ok(!(await stored(cut)).includes(plain))
})

test('the prompt is stored redacted as an Artifact when provided, and omitted otherwise', async () => {
  const secret = 'prompt-secret-token'
  const withPrompt = await run(request([]), async () => ({}), { prompt: () => `run with ${secret}`, secrets: [secret] })
  assert.ok(withPrompt.result.prompt)
  const storedPrompt = Buffer.from(await withPrompt.artifacts.readBytes(withPrompt.result.prompt!)).toString()
  assert.ok(!storedPrompt.includes(secret), storedPrompt)
  assert.ok(storedPrompt.startsWith('run with '))
  const withoutPrompt = await run(request([]), async () => ({}))
  assert.equal(withoutPrompt.result.prompt, undefined)
})

test('a non-secret line is unchanged', async () => {
  const log = `${JSON.stringify({ type: 'assistant', message: { content: [{ type: 'text', text: 'I read packages/a.ts and ran the tests; tokens used: 12' }] }, usage: { input_tokens: 5 } })}\nplain text line, see https://example.com/a/b\n`
  const r = await run(request([]), async () => ({ failure: 'exit 1: boom' }), { log: () => log })
  assert.equal(await stored(r), log)
  assert.equal(r.result.reason, 'exit 1: boom')
})

async function setupAttempt() {
  const { makeRepo } = await import('../../testing/support/repo.ts')
  const { GIT_TREE_KIND, TASK_KIND, gitTreeSchema, snapshot, taskSchema } = await import('@system/work')
  const { memoryArtifacts: memory } = await import('../../testing/support/memory.ts')
  const repository = makeRepo({ tmp: root, branch: 'dev', remote: true, files: { 'pnpm-lock.yaml': 'lock: 1\n', 'a.txt': 'a' } }).dir
  const attempt = async (
    setup: NonNullable<Parameters<typeof runAttempt>[0]['setup']> | undefined,
    extra: Partial<Parameters<typeof runAttempt>[0]> = {},
    signal = new AbortController().signal,
  ) => {
    const { artifacts } = memory({ ...TASK_KIND, content: taskSchema }, { ...GIT_TREE_KIND, content: gitTreeSchema })
    const producer = { type: 'operator' as const, ref: 'tester' }
    const base = (await artifacts.put({ ...GIT_TREE_KIND, content: await snapshot(repository), classification: 'local-private', producer })).id
    const task = (await artifacts.put({ ...TASK_KIND, content: { instructions: 'x', base }, inputs: [base], classification: 'local-private', producer })).id
    const req: WorkerRequest = { ...request(['change']), capabilities: ['repo.write'], inputs: { task }, signal }
    const order: string[] = []
    const result = await runAttempt({
      artifacts,
      ref: 'x/y',
      executor,
      request: req,
      dir: join(root, req.attemptId.replace(/[^a-z0-9-]/gi, '_')),
      cancelReason: 'cancelled; stopped',
      log: () => 'log\n',
      ...(setup ? { setup: async (dir, o) => (order.push('setup'), existsSync(join(dir, 'a.txt')) || assert.fail('no worktree'), setup(dir, o)) } : {}),
      ...extra,
      turn: async () => (order.push('turn'), {}),
    })
    return { result, order }
  }
  return attempt
}

test('setup runs after prepare and before the turn, is skipped for a linked workspace, and a failure never starts the turn', async () => {
  const attempt = await setupAttempt()
  const passed = await attempt(async () => ({ ran: ['install'] }))
  assert.deepEqual(passed.order, ['setup', 'turn'])
  assert.ok(passed.result.outputs.change)

  const none = await attempt(undefined)
  assert.deepEqual(none.order, ['turn'], 'no service: nothing runs')

  const cache = join(root, 'cache-setup')
  mkdirSync(cache)
  const linked = await attempt(async () => ({ ran: [] }), { dependencies: { cache, install: async () => {} } })
  assert.deepEqual(linked.order, ['turn'], 'a linked pnpm workspace is already prepared')

  const failed = await attempt(async (dir) => {
    writeFileSync(join(dir, 'a.txt'), 'unfinished setup')
    return { failed: { check: 'install', reason: 'install failed: boom' } }
  })
  assert.deepEqual(failed.order, ['setup'], 'the Worker is never started')
  assert.equal(failed.result.status, 'failed')
  assert.equal(failed.result.reason, 'setup check install failed before the Worker started: install failed: boom')
  assert.deepEqual(failed.result.failure, { kind: 'toolchain', check: 'install', cause: 'setup' })
  assert.equal(failed.result.usage, undefined)
  assert.equal(failed.result.partial?.change, undefined, 'setup edits are not a Worker change for the next attempt')

  const cancel = new AbortController()
  const stopped = await attempt(
    (_dir, o) =>
      new Promise((resolve) => {
        o.signal?.addEventListener('abort', () => resolve({ failed: { check: 'install', reason: 'install (stopped)' } }), { once: true })
        cancel.abort()
      }),
    {},
    cancel.signal,
  )
  assert.equal(stopped.result.status, 'cancelled')
  assert.deepEqual(stopped.order, ['setup'])
  assert.equal(stopped.result.partial?.change, undefined, 'no Worker output when cancelled during setup')
})

test('a checked Attempt gets preflight from the same pin as setup, even on a linked tree, never from the last Task context', async () => {
  const { makeRepo } = await import('../../testing/support/repo.ts')
  const { GIT_TREE_KIND, TASK_KIND, gitTreeSchema, snapshot, taskSchema } = await import('@system/work')
  const { REPO_CONFIG_KIND, repoConfigSchema, checksFileSchema } = await import('@system/work/contract')
  const file = { kind: 'checks', schemaVersion: 1 }
  const { artifacts } = memoryArtifacts(
    { ...TASK_KIND, content: taskSchema },
    { ...GIT_TREE_KIND, content: gitTreeSchema },
    { ...REPO_CONFIG_KIND, content: repoConfigSchema },
    { ...file, content: checksFileSchema },
  )
  const repository = makeRepo({ tmp: root, branch: 'dev', remote: true, files: { 'pnpm-lock.yaml': 'lock: 1\n' } }).dir
  const by = { classification: 'local-private' as const, producer: { type: 'operator' as const, ref: 'tester' } }
  const base = (await artifacts.put({ ...by, ...GIT_TREE_KIND, content: await snapshot(repository) })).id
  const config = (name: string, kind: { kind: string; schemaVersion: number } = REPO_CONFIG_KIND) =>
    artifacts.put({ ...by, ...kind, content: { checks: [{ name, run: 'true' }] } })
  const pinned = await config('pinned')
  const other = await config('other')
  const legacy = await config('file', file)
  const context = [pinned.id, other.id]
  const task = (await artifacts.put({ ...by, ...TASK_KIND, content: { instructions: 'x', base, context }, inputs: [base, ...context] })).id
  const cache = join(root, 'cache-pin')
  const attempt = async (id: string | null | undefined, linked: boolean, capability = 'code.required-checks') => {
    const verificationCriteria = [
      { capability: 'other', criteria: other.id },
      { capability, criteria: id ?? pinned.id },
    ]
    let seen: string | undefined
    const { result } = await run(
      { ...request([]), inputs: { task }, verificationCriteria },
      async ({ ws }) => {
        seen = JSON.parse(readFileSync(ws.checks!, 'utf8')).checks[0].name
        assert.deepEqual(
          ws.context.map((c) => c.artifact),
          context,
        )
        return {}
      },
      {
        artifacts,
        ...(linked ? { dependencies: { cache, install: async () => {} } } : {}),
        setup:
          id === undefined
            ? undefined
            : async (_dir, o) => {
                assert.equal(o.verificationCriteria, verificationCriteria)
                assert.equal(!!o.linked, linked)
                return { ran: [], config: id ?? undefined }
              },
      },
    )
    return { status: result.status, seen }
  }
  assert.deepEqual(await attempt(pinned.id, false), { status: 'succeeded', seen: 'pinned' })
  assert.deepEqual(await attempt(legacy.id, true), { status: 'succeeded', seen: 'file' })
  assert.deepEqual(await attempt(undefined, false), { status: 'failed', seen: undefined })
  assert.deepEqual(await attempt(null, true), { status: 'failed', seen: undefined })
  assert.deepEqual(await attempt(base, false), { status: 'failed', seen: undefined })
  assert.deepEqual(await attempt(undefined, false, 'another'), { status: 'succeeded', seen: 'other' })
})

test('a setup longer than the stall limit that keeps reporting output is not a stall, a silent one is', async (t) => {
  const attempt = await setupAttempt()
  // The stall clock runs on mocked timers, ticked by the setup: a loaded machine cannot stretch a gap between two reports past the limit.
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const printing = await attempt(
    async (_dir, o) => {
      for (let i = 0; i < 12; i++) o.activity?.(), t.mock.timers.tick(20)
      return { ran: ['install'] }
    },
    { stallMs: 100 },
  )
  assert.deepEqual(printing.order, ['setup', 'turn'])
  assert.notEqual(printing.result.failure?.kind, 'timeout')

  const silent = await attempt(
    (_dir, o) =>
      new Promise((resolve) => {
        o.signal?.addEventListener('abort', () => resolve({ failed: { check: 'install', reason: 'install (stopped)' } }), { once: true })
        t.mock.timers.tick(100)
      }),
    { stallMs: 100 },
  )
  assert.deepEqual(silent.order, ['setup'])
  assert.equal(silent.result.status, 'failed')
  assert.deepEqual(silent.result.failure, { kind: 'timeout' })
})

test('stallflake: the cause of the setup-stall flake reproduced deterministically (no load, no sleep) fails before the fix and passes after', async () => {
  // The cause: after the turn the stall clock goes on over capture and the puts (i-195), so on a real clock a store that answers later than the limit
  // (a loaded machine) reads as a stall, whatever the setup printed. The store here answers only when released: no sleep, no load.
  // The setup-stall test keeps its clock mocked, so what the machine takes after the setup cannot reach the limit.
  const { artifacts } = memoryArtifacts()
  let release: () => void = () => {}
  const held = new Promise<void>((resolve) => (release = resolve))
  const slow = new Proxy(artifacts, {
    get(target, key) {
      const value = Reflect.get(target, key, target)
      return typeof value === 'function' && String(key).startsWith('put')
        ? async (...args: unknown[]) => (await held, value.apply(target, args))
        : typeof value === 'function'
          ? value.bind(target)
          : value
    },
  })
  const req = request([])
  const usage = { inputTokens: 8, outputTokens: 4, costUsd: 0.02, source: 'test' }
  const result = await runAttempt({
    artifacts: slow,
    ref: 'x/y',
    executor,
    request: req,
    dir: join(root, req.attemptId.replace(/[^a-z0-9-]/gi, '_')),
    stallMs: 20,
    cancelReason: 'cancelled; stopped',
    log: () => 'log\n',
    secrets: ['synthetic-account-value'],
    turn: async () => ({ usage, summary: { filesRead: ['synthetic-account-value'] } as never }),
    settle: async () => ({ evidence: 'artifact:kept' }),
  }).finally(release)
  assert.deepEqual(result.failure, { kind: 'timeout' }, 'on a real clock a store slower than the limit is a stall')
  assert.deepEqual(result.usage, usage, 'the turn reported its usage before the log stalled')
  assert.equal(result.usageGap, undefined)
  assert.deepEqual(
    { redacted: !!result.summary && !JSON.stringify(result.summary).includes('synthetic-account-value'), evidence: result.partial?.evidence },
    { redacted: true, evidence: 'artifact:kept' },
    'a stalled log write keeps the masked summary and already settled evidence',
  )
})

test('a stop during a setup that does not itself react to the signal starts no turn', async () => {
  const attempt = await setupAttempt()
  const late = new AbortController()
  const ignored = await attempt(async () => (late.abort(), { ran: [] }), {}, late.signal)
  assert.equal(ignored.result.status, 'cancelled')
  assert.deepEqual(ignored.order, ['setup'], 'no turn after a stop in setup')
})

test('a read-only tree left under the attempt home does not turn a succeeded attempt into a rejection and is removed', async () => {
  const req = request(['report'])
  const dir = join(root, req.attemptId.replace(/[^a-z0-9-]/gi, '_'))
  const mod = join(dir, 'home', 'go', 'pkg', 'mod')
  try {
    const { result } = await run(req, async (ctx) => {
      writeFileSync(join(ctx.ws.outputs, 'report'), 'done')
      mkdirSync(mod, { recursive: true })
      writeFileSync(join(mod, 'f'), 'x')
      chmodSync(mod, 0o555)
      return {}
    })
    assert.equal(result.status, 'succeeded', result.reason)
    assert.ok(result.outputs.report)
    assert.equal(existsSync(dir), false, 'the attempt directory is gone')
  } finally {
    // The fixture removes itself whatever the code under test did.
    if (existsSync(mod)) chmodSync(mod, 0o755)
    rmSync(dir, { recursive: true, force: true })
  }
})

test('a capture that outlasts the time limit and the stall clock after the turn ended does not turn a finished attempt into a timeout', async () => {
  const { artifacts } = memoryArtifacts()
  const slow = new Proxy(artifacts, {
    get(target, key) {
      const value = Reflect.get(target, key, target)
      return typeof value === 'function' && String(key).startsWith('put')
        ? async (...args: unknown[]) => (await new Promise((r) => setTimeout(r, 150)), value.apply(target, args))
        : typeof value === 'function'
          ? value.bind(target)
          : value
    },
  })
  const req = request(['report'])
  const result = await runAttempt({
    artifacts: slow,
    ref: 'x/y',
    executor,
    request: req,
    dir: join(root, req.attemptId.replace(/[^a-z0-9-]/gi, '_')),
    timeoutMs: 50,
    stallMs: 400,
    cancelReason: 'cancelled; stopped',
    log: () => 'log\n',
    turn: async (ctx) => {
      writeFileSync(join(ctx.ws.outputs, 'report'), 'done')
      ctx.activity()
      return { usage: { input: 1, output: 1 } } as never
    },
  })
  assert.equal(result.status, 'succeeded', result.reason)
  assert.ok(result.outputs.report)
})

test('a capture that makes no progress for the stall limit ends the attempt as a stall, and one that keeps storing outputs is not cut', async () => {
  const slowPuts = (ms: number | 'never') => {
    const { artifacts } = memoryArtifacts()
    return new Proxy(artifacts, {
      get(target, key) {
        const value = Reflect.get(target, key, target)
        return typeof value === 'function' && String(key).startsWith('put')
          ? (...args: unknown[]) => (ms === 'never' ? new Promise(() => {}) : new Promise((r) => setTimeout(r, ms)).then(() => value.apply(target, args)))
          : typeof value === 'function'
            ? value.bind(target)
            : value
      },
    })
  }
  const go = (artifacts: ReturnType<typeof slowPuts>, outputs: string[], stallMs: number) => {
    const req = request(outputs)
    return runAttempt({
      artifacts,
      ref: 'x/y',
      executor,
      request: req,
      dir: join(root, req.attemptId.replace(/[^a-z0-9-]/gi, '_')),
      stallMs,
      cancelReason: 'cancelled; stopped',
      log: () => 'log\n',
      turn: async (ctx) => {
        for (const slot of outputs) writeFileSync(join(ctx.ws.outputs, slot), 'done')
        ctx.activity()
        return { usage: { input: 1, output: 1 } } as never
      },
    })
  }
  const hung = await go(slowPuts('never'), ['report'], 100)
  assert.equal(hung.status, 'failed')
  assert.match(hung.reason!, /^attempt stalled: no output for /)
  assert.equal(hung.failure?.kind, 'timeout')
  // Each put is well inside the stall limit and all of them together well past it. With puts of 60 ms against a limit of
  // 100 ms, a loaded machine's event-loop lag past 40 ms cut the steady capture (3 of 40 runs at once on 4 cores).
  const steady = await go(slowPuts(200), ['a', 'b', 'c', 'd'], 500)
  assert.equal(steady.status, 'succeeded', steady.reason)
})

test('a capture given up by the stall clock keeps its workspace until it settles, and the stall result does not wait for it', async () => {
  const { artifacts } = memoryArtifacts()
  let release: () => void = () => {}
  const held = new Promise<void>((r) => (release = r))
  const heldPuts = new Proxy(artifacts, {
    get(target, key) {
      const value = Reflect.get(target, key, target)
      return typeof value === 'function' && String(key).startsWith('put')
        ? (...args: unknown[]) => held.then(() => value.apply(target, args))
        : typeof value === 'function'
          ? value.bind(target)
          : value
    },
  })
  const req = request(['report'])
  const dir = join(root, req.attemptId.replace(/[^a-z0-9-]/gi, '_'))
  const result = await runAttempt({
    artifacts: heldPuts,
    ref: 'x/y',
    executor,
    request: req,
    dir,
    stallMs: 100,
    cancelReason: 'cancelled; stopped',
    log: () => 'log\n',
    turn: async (ctx) => {
      writeFileSync(join(ctx.ws.outputs, 'report'), 'done')
      ctx.activity()
      return { usage: { input: 1, output: 1 } } as never
    },
  })
  assert.equal(result.status, 'failed')
  assert.match(result.reason!, /^attempt stalled: no output for /)
  assert.equal(result.failure?.kind, 'timeout')
  assert.equal(existsSync(dir), true, 'the directory stays while the given-up put runs')
  release()
  for (let i = 0; i < 500 && existsSync(dir); i++) await new Promise((r) => setTimeout(r, 20))
  assert.equal(existsSync(dir), false, 'the directory is removed once the put settled')
})

test('a throwing teardown and a cleanup that cannot remove the directory each log one warning naming the attempt, and the result stands', async () => {
  const secret = 'sk-secret-token-value'
  const parent = join(root, 'warn-parent')
  mkdirSync(parent)
  const req = request([])
  const lines: string[] = []
  const dir = join(parent, 'attempt')
  try {
    const { result } = await run(req, async () => ({ message: 'done' }), {
      dir,
      files: false,
      secrets: [secret],
      warn: (line: string) => {
        lines.push(line)
        throw new Error('a throwing hook changes nothing')
      },
      teardown: async () => {
        chmodSync(parent, 0o555)
        throw new Error(`teardown broke with ${secret}`)
      },
    } as Partial<Parameters<typeof runAttempt>[0]>)
    assert.equal(result.status, 'succeeded')
    assert.equal(result.message, 'done')
  } finally {
    chmodSync(parent, 0o755)
  }
  assert.equal(lines.length, 2, lines.join('\n'))
  assert.ok(lines[0]!.includes(req.attemptId) && lines[0]!.includes('teardown broke with'))
  assert.ok(lines[1]!.includes(req.attemptId))
  assert.ok(lines.every((l) => !l.includes(secret)))

  const ok: string[] = []
  await run(request([]), async () => ({}), { files: false, warn: (l: string) => ok.push(l), teardown: async () => {} } as Partial<
    Parameters<typeof runAttempt>[0]
  >)
  assert.deepEqual(ok, [])
})
