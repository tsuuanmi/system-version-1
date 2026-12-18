/**
 * i-33: a preparation that fails after the worktree was added removes the worktree's registration, lock and the attempt directory,
 * propagates the original error, and never enters the turn; the Attempt's signal reaches the dependency install.
 */
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, test } from 'node:test'
import { git } from '@system/git'
import { memoryArtifacts } from '../../testing/support/memory.ts'
import { makeRepo } from '../../testing/support/repo.ts'
import { GIT_TREE_KIND, TASK_KIND, gitTreeSchema, snapshot, taskSchema, type WorkerRequest } from '@system/work'
import { runAttempt, type Dependencies, type Reopen } from '../src/index.ts'

const root = mkdtempSync(join(tmpdir(), 'system-prepfail-'))
after(() => rmSync(root, { recursive: true, force: true }))
const executor = { ref: 'x/y', account: 'y', command: 'x', version: '1' }
const repository = makeRepo({ tmp: root, branch: 'dev', remote: true, files: { 'pnpm-lock.yaml': 'lock: 1\n', 'a.txt': 'a' } }).dir

async function setup(name: string, signal: AbortSignal, previous = false) {
  const { artifacts } = memoryArtifacts({ ...TASK_KIND, content: taskSchema }, { ...GIT_TREE_KIND, content: gitTreeSchema })
  const producer = { type: 'operator' as const, ref: 'tester' }
  const base = (await artifacts.put({ ...GIT_TREE_KIND, content: await snapshot(repository), classification: 'local-private', producer })).id
  const task = (await artifacts.put({ ...TASK_KIND, content: { instructions: 'x', base }, inputs: [base], classification: 'local-private', producer })).id
  const request: WorkerRequest = {
    workId: 'work:t',
    attemptId: `attempt:${name}`,
    stepId: 'implement',
    capabilities: ['repo.write'],
    inputs: previous ? { base, previous: base, task } : { task },
    outputs: ['change'],
    signal,
  }
  return { artifacts, request, dir: join(root, name) }
}

const registered = async () => (await git(repository, ['worktree', 'list', '--porcelain', '-z'])).split('\0').filter((l) => l.startsWith('worktree '))

async function attempt(name: string, signal: AbortSignal, extra: { dependencies?: Dependencies; reopen?: Reopen; previous?: boolean }) {
  const s = await setup(name, signal, extra.previous)
  let turned = false
  const outcome = await runAttempt({
    artifacts: s.artifacts,
    ref: 'x/y',
    executor,
    request: s.request,
    dir: s.dir,
    cancelReason: 'cancelled',
    log: () => '',
    dependencies: extra.dependencies,
    reopen: extra.reopen,
    turn: async () => {
      turned = true
      return {}
    },
  }).then(
    () => undefined,
    (error: Error) => error,
  )
  return { outcome, turned, dir: s.dir }
}

async function assertClean(dir: string, cache: string) {
  assert.equal(existsSync(dir), false, 'the attempt directory is gone')
  assert.deepEqual(await registered(), [`worktree ${repository}`], 'no worktree stays registered')
  assert.deepEqual(
    readdirSync(cache).filter((f) => !f.includes('.')),
    [],
    'no completed cache entry',
  )
  assert.deepEqual(readdirSync(cache), [], 'no temporary cache directory')
}

test('i-33: runAttempt cleans failed preparation and forwards an already-aborted or in-flight signal to install', async () => {
  // install rejects
  const cache = join(root, 'cache1')
  mkdirSync(cache)
  const failed = await attempt('fail', new AbortController().signal, {
    dependencies: { cache, install: async () => Promise.reject(new Error('install broke')) },
  })
  assert.equal(failed.outcome?.message, 'install broke')
  assert.equal(failed.turned, false)
  await assertClean(failed.dir, cache)

  // an already-aborted signal reaches install
  const cache2 = join(root, 'cache2')
  mkdirSync(cache2)
  const done = new AbortController()
  done.abort()
  let seen: boolean | undefined
  const pre = await attempt('pre', done.signal, {
    dependencies: {
      cache: cache2,
      install: async (_dir, signal) => {
        seen = signal?.aborted
        if (signal?.aborted) throw new Error('aborted install')
      },
    },
  })
  assert.equal(seen, true)
  assert.equal(pre.turned, false)
  await assertClean(pre.dir, cache2)

  // an in-flight abort reaches a started install
  const cache3 = join(root, 'cache3')
  mkdirSync(cache3)
  const live = new AbortController()
  let started!: () => void
  const barrier = new Promise<void>((r) => (started = r))
  const running = attempt('live', live.signal, {
    dependencies: {
      cache: cache3,
      install: (dir, signal) =>
        new Promise<void>((_, reject) => {
          writeFileSync(join(dir, 'partial'), 'x')
          signal?.addEventListener('abort', () => reject(new Error('install aborted')), { once: true })
          started()
        }),
    },
  })
  await barrier
  live.abort()
  const inflight = await running
  assert.equal(inflight.outcome?.message, 'install aborted')
  assert.equal(inflight.turned, false)
  await assertClean(inflight.dir, cache3)

  // An installer can finish normally as the Attempt is cancelled. Its staging tree must not be published.
  const cancelled = new AbortController()
  const late = await attempt('late', cancelled.signal, {
    dependencies: {
      cache: cache3,
      install: async (dir) => {
        writeFileSync(join(dir, 'partial'), 'x')
        cancelled.abort()
      },
    },
  })
  assert.equal(late.turned, false)
  assert.equal(late.outcome?.name, 'AbortError')
  await assertClean(late.dir, cache3)

  // a completed entry survives another attempt's abort
  const cache4 = join(root, 'cache4')
  mkdirSync(cache4)
  const ok = await attempt('ok', new AbortController().signal, {
    dependencies: { cache: cache4, install: async (dir) => mkdirSync(join(dir, 'node_modules')) },
  })
  assert.equal(ok.outcome, undefined)
  const before = readdirSync(cache4)
  assert.equal(before.length, 1)
  await attempt('ok2', done.signal, { dependencies: { cache: cache4, install: async () => assert.fail('cached') } })
  assert.deepEqual(readdirSync(cache4), before)

  // A restored tree without its completion marker is not a concurrent install's successful publication.
  rmdirSync(join(cache4, before[0]!, 'done'))
  const incomplete = await attempt('incomplete', new AbortController().signal, {
    dependencies: { cache: cache4, install: async () => undefined },
  })
  assert.equal(incomplete.turned, false, 'never start the Worker on an unfinished cache tree')
  assert.equal((incomplete.outcome as NodeJS.ErrnoException)?.syscall, 'rename')
  assert.deepEqual(readdirSync(cache4), before, 'remove only our staging directory')
  assert.equal(existsSync(incomplete.dir), false)

  // carried-change rejection after the worktree exists
  const carried = await attempt('carry', new AbortController().signal, {
    previous: true,
    reopen: { failure: () => undefined, carried: async () => Promise.reject(new Error('carry broke')) },
  })
  assert.equal(carried.outcome?.message, 'carry broke')
  assert.equal(carried.turned, false)
  assert.equal(existsSync(carried.dir), false)
  assert.deepEqual(await registered(), [`worktree ${repository}`])
})

test('i-182: a prepare that fails before the worktree exists removes the attempt directory and rethrows the original error', async () => {
  const { artifacts, records } = memoryArtifacts({ ...TASK_KIND, content: taskSchema }, { ...GIT_TREE_KIND, content: gitTreeSchema })
  const producer = { type: 'operator' as const, ref: 'tester' }
  const run = async (name: string, inputs: Record<string, string>) => {
    const dir = join(root, name)
    const error = await runAttempt({
      artifacts,
      ref: 'x/y',
      executor,
      request: {
        workId: 'work:t',
        attemptId: `attempt:${name}`,
        stepId: 'implement',
        capabilities: [],
        inputs,
        outputs: ['out'],
        signal: new AbortController().signal,
      },
      dir,
      cancelReason: 'cancelled',
      log: () => '',
      turn: async () => assert.fail('the turn must not start'),
    }).then(
      () => undefined,
      (e: Error) => e,
    )
    return { error, dir }
  }
  // a small input is written first, then an oversized one fails the size check
  const small = (
    await artifacts.putBytes({
      kind: 'file',
      schemaVersion: 1,
      data: Buffer.from('private'),
      mediaType: 'text/plain',
      classification: 'local-private',
      producer,
      inputs: [],
    })
  ).id
  const big = (
    await artifacts.putBytes({
      kind: 'file',
      schemaVersion: 1,
      data: Buffer.alloc(16 * 1024 * 1024 + 1),
      mediaType: 'text/plain',
      classification: 'local-private',
      producer,
      inputs: [],
    })
  ).id
  const oversized = await run('big', { a: small, b: big })
  assert.match(oversized.error?.message ?? '', /input b is 16777217 bytes; at most 16777216/)
  assert.equal(existsSync(oversized.dir), false, 'the attempt directory is gone')

  // a git-tree input naming a commit the repository does not have: addWorktree throws
  const tree = (
    await artifacts.put({
      ...GIT_TREE_KIND,
      content: { ...(await snapshot(repository)), commit: '0123456789012345678901234567890123456789' },
      classification: 'local-private',
      producer,
    })
  ).id
  const absent = await run('absent', { a: small, base: tree })
  assert.ok(absent.error, 'the attempt rejects')
  assert.equal(existsSync(absent.dir), false, 'the attempt directory is gone')
  assert.deepEqual(await registered(), [`worktree ${repository}`], 'no worktree stays registered')

  // A stored input from a newer release needs an upgrade, not a replacement.
  records.get = (id) => (id === small ? { unreadable: true, raw: records.rows.get(id), paths: ['envelope.schemaVersion'] } : undefined)
  const newer = artifacts.get(small)
  assert.equal(newer.state, 'unreadable')
  const unreadable = await run('newer', { a: small })
  assert.equal(unreadable.error?.message, newer.message)
  assert.equal(existsSync(unreadable.dir), false)
  const missing = await run('missing', { a: big })
  assert.equal(missing.error?.message, `input ${big} is not stored`)
  assert.equal(existsSync(missing.dir), false)
})
