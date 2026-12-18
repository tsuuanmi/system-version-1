import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { test } from 'node:test'
import { setImmediate } from 'node:timers/promises'
import type { SubprocessRuntime } from '@deepseek-ai/dsh-subprocess'
import { exited, lazyVersion, parentOf, processAlive, readIdentity, startOf, subprocessSpawner } from '../src/index.ts'

test('a late abort preserves the command exit and only an unconfirmed drain requires explicit termination', async () => {
  for (const [drained, outcome] of [
    [true, { exitCode: 0, signal: null }],
    [false, { exitCode: 7, signal: null }],
    ['reject', { exitCode: null, signal: 'SIGTERM' }],
  ] as const) {
    const caller = new AbortController()
    const waiting = Promise.withResolvers<AbortSignal | undefined>()
    const drain = Promise.withResolvers<boolean>()
    let terminations = 0
    const subprocess = {
      spawn(spec) {
        assert.equal(spec.signal, caller.signal)
        return {
          stdin: undefined,
          stdout: undefined,
          stderr: undefined,
          control: undefined,
          collected: {},
          done: Promise.resolve(outcome),
          waitForExit(bound) {
            waiting.resolve(bound)
            return drain.promise
          },
          terminate() {
            terminations++
          },
        }
      },
    } as SubprocessRuntime
    const command = subprocessSpawner(subprocess).spawn({ argv: ['fake'], cwd: process.cwd(), env: {}, signal: caller.signal, graceMs: 123 })
    const bound = await waiting.promise
    caller.abort()
    assert.equal(bound?.aborted, false)
    assert.equal(await Promise.race([command.done, setImmediate('pending')]), 'pending')
    assert.equal(terminations, 0)
    if (drained === 'reject') drain.reject(new Error('range no longer observable'))
    else drain.resolve(drained)
    assert.deepEqual(await command.done, outcome)
    assert.equal(terminations, drained === true ? 0 : 1)
  }
})

test('stderr reports its capture limit only when DSH reports a lossy read', async () => {
  for (const [text, lossy, expected] of [
    ['complete diagnostic\n', false, 'complete diagnostic\n'],
    ['tail', true, 'tail\n[… truncated at 64 KiB spawner capture limit …]\n'],
    ['', false, ''],
  ] as const) {
    const subprocess = {
      spawn(spec: Parameters<SubprocessRuntime['spawn']>[0]) {
        assert.deepEqual(spec.stdio, { stdin: 'ignore', stdout: { maxBytes: 64 * 1024 * 1024 }, stderr: { maxBytes: 64 * 1024 } })
        return {
          done: Promise.resolve({ exitCode: 1, signal: null }),
          waitForExit: async () => true,
          collected: {
            stdout: { readFrom: () => ({ text: 'unchanged stdout', lossy: false }) },
            stderr: { readFrom: () => ({ text, lossy }) },
          },
        }
      },
    } as unknown as SubprocessRuntime
    const command = subprocessSpawner(subprocess).spawn({
      argv: ['fake'],
      cwd: process.cwd(),
      env: {},
      signal: new AbortController().signal,
      graceMs: 123,
    })
    await command.done
    assert.equal(command.stdout(), 'unchanged stdout')
    assert.equal(command.stderr(), expected)
  }
})

test('a failed or truncated version probe cannot become the cached executor version', async () => {
  const probes = [
    { exitCode: 1, text: 'not installed', lossy: false },
    { exitCode: 0, text: 'tail only', lossy: true },
    { exitCode: 0, text: '1.2.3', lossy: false },
  ]
  const version = lazyVersion(
    {
      spawn() {
        const { exitCode, ...read } = probes.shift()!
        return { done: Promise.resolve({ exitCode, signal: null }), collected: { stdout: { readFrom: () => read } } }
      },
    } as unknown as Parameters<typeof lazyVersion>[0],
    'fake',
  )
  assert.deepEqual([await version(), await version(), await version(), await version()], ['', '', '1.2.3', '1.2.3'])
})

test('this process is alive, its parent is read from /proc, and a recorded start time tells it from a reused ID', () => {
  assert.equal(processAlive(process.pid), true)
  assert.equal(parentOf(process.pid), process.ppid)
  const start = startOf(process.pid)
  assert.match(start, /^\d+$/)
  assert.equal(exited(process.pid, start), false)
  assert.equal(exited(process.pid, `${start}0`), true, 'a different start time is a different process')
})

test('a process that ended is gone, and has no parent to read', async () => {
  const child = spawn(process.execPath, ['-e', ''], { stdio: 'ignore' })
  const pid = child.pid!
  assert.equal(parentOf(pid), process.pid)
  await new Promise((resolve) => child.once('exit', resolve))
  assert.equal(processAlive(pid), false)
  assert.equal(exited(pid), true)
  assert.equal(parentOf(pid), undefined)
})

test('an identity needs a pid; pgid and start come only from a full stat line', () => {
  assert.equal(readIdentity('not a pid'), undefined)
  assert.deepEqual(readIdentity('42'), { pid: 42 })
  const stat = ['42', 'S', '1', '42', ...Array.from({ length: 16 }, () => '0'), '12345']
  assert.deepEqual(readIdentity(stat.join(' ')), { pid: 42, pgid: 42, start: '12345' })
})
