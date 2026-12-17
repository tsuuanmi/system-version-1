/** attemptSetup runs the setup checks of the base commit's stored config before an attempt. */
import assert from 'node:assert/strict'
import { existsSync, readdirSync, mkdtempSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { test } from 'node:test'
import { storeConfig } from '../../testing/support/repo-config.ts'
import { processSpawner } from '../../testing/support/process.ts'
import { attemptSetup } from '../src/attempt-setup.ts'
import { failureLine } from '../src/reasons.ts'
import { root, repo } from './support.ts'

const SETUP_CHECKS = `checks:
  - name: prepare
    run: echo one >> "$PWD/order.txt"
    setup: true
  - name: lint
    run: echo lint >> "$PWD/order.txt"
  - name: fetch
    run: echo two >> "$PWD/order.txt"
    setup: true
  - name: unit
    run: echo unit >> "$PWD/order.txt"
`

// The worktree is its own repository here, so its HEAD is the base.
const at = (worktree: string) => ({ base: { repository: worktree, commit: 'HEAD' } })

const setupIn = (setup: ReturnType<typeof attemptSetup>, worktree: string) => setup(worktree, at(worktree))

test("attemptSetup runs the setup checks of the repository's approved config in order, skips the others, and stops at the first failing one with its output tail", async () => {
  const worktree = repo(SETUP_CHECKS)
  const setup = attemptSetup({ spawner: processSpawner })
  assert.deepEqual(await setup(worktree, at(worktree)), { ran: ['prepare', 'fetch'] })
  assert.equal(readFileSync(join(worktree, 'order.txt'), 'utf8'), 'one\ntwo\n')

  const failing = repo(
    'checks:\n  - name: a\n    run: echo a > a.txt\n    setup: true\n  - name: b\n    run: echo boom-output >&2; exit 3\n    setup: true\n  - name: c\n    run: echo c > c.txt\n    setup: true\n',
  )
  const got = await setup(failing, at(failing))
  assert.ok('failed' in got)
  assert.equal(got.failed.check, 'b')
  assert.equal(got.failed.reason, failureLine('b', 3, null, { stderr: 'boom-output\n', stdout: '' }).reason)
  assert.match(got.failed.reason, /boom-output/)
  assert.ok(existsSync(join(failing, 'a.txt')))
  assert.ok(!existsSync(join(failing, 'c.txt')), 'no later setup check ran')

  // A file with no `setup` key keeps install and build as setup.
  const named = repo('checks:\n  - name: install\n    run: echo i > i.txt\n  - name: build\n    run: echo b > b.txt\n  - name: unit\n    run: echo u > u.txt\n')
  assert.deepEqual(await setup(named, at(named)), { ran: ['install', 'build'] })
  assert.ok(!existsSync(join(named, 'u.txt')))

  // A repository with no row has no setup checks (admission refuses it before an Attempt starts); one whose first version waits for approval fails, naming the command.
  assert.deepEqual(await setupIn(setup, repo()), { ran: [] })
  const waiting = repo()
  storeConfig(waiting, SETUP_CHECKS, { approved: false })
  const bad = await setupIn(setup, waiting)
  assert.ok('failed' in bad)
  assert.match(bad.failed.reason, /system approve --config/)
})

test('attemptSetup reports activity while a setup check prints and none while it is silent', async () => {
  const setup = attemptSetup({ spawner: processSpawner })
  let printing = 0
  const slow = repo('checks:\n  - name: sync\n    run: for i in 1 2 3 4 5 6; do echo line $i; sleep 0.2; done\n    setup: true\n')
  const got = await setup(slow, { ...at(slow), activity: () => printing++ })
  assert.deepEqual(got, { ran: ['sync'] })
  assert.ok(printing >= 2, `called ${printing} times while printing`)

  let silent = 0
  const quiet = repo('checks:\n  - name: sync\n    run: sleep 1.2\n    setup: true\n')
  assert.deepEqual(await setup(quiet, { ...at(quiet), activity: () => silent++ }), { ran: ['sync'] })
  assert.equal(silent, 0)
})

test('attemptSetup gives a setup check the checkEnv and the writable cache, and passes a file with no setup checks', async () => {
  const cache = mkdtempSync(join(root, 'setup-cache-'))
  const passthrough = () => ({ confine: async (argv: string[]) => ({ argv: [...argv], enforcement: 'full' as const }) })
  const setup = attemptSetup({ spawner: processSpawner, checkEnv: { UV_CACHE_DIR: cache }, checkWritable: ['UV_CACHE_DIR'], sandbox: passthrough })
  const worktree = repo('checks:\n  - name: sync\n    run: echo cached > "$UV_CACHE_DIR/marker" && echo "$HOME" > home.txt\n    setup: true\n')
  assert.deepEqual(await setup(worktree, at(worktree)), { ran: ['sync'] })
  assert.equal(readFileSync(join(cache, 'marker'), 'utf8'), 'cached\n')
  const home = readFileSync(join(worktree, 'home.txt'), 'utf8').trim()
  assert.ok(!existsSync(home), 'the throwaway HOME is removed')
  assert.notEqual(home, process.env.HOME)

  assert.deepEqual(await setupIn(setup, repo('checks:\n  - name: unit\n    run: "true"\n    setup: false\n')), { ran: [] })
  assert.deepEqual(await setupIn(setup, repo()), { ran: [] })
})

test('attemptSetup with no sandbox mounted returns failed with the refusal and does not reject', async () => {
  const setup = attemptSetup({ spawner: processSpawner, sandbox: () => undefined })
  const worktree = repo('checks:\n  - name: sync\n    run: echo hi > hi.txt\n    setup: true\n')
  const got = await setup(worktree, at(worktree))
  assert.ok('failed' in got)
  assert.equal(got.failed.check, 'sync')
  assert.match(got.failed.reason, /sandbox service/)
  assert.ok(!existsSync(join(worktree, 'hi.txt')))
  assert.deepEqual(
    readdirSync(dirname(worktree)).filter((name) => name.startsWith('system-setup-')),
    [],
    'the scratch is removed',
  )
})
