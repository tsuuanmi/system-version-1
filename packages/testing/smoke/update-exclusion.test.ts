/**
 * Item i-91: a second `system update` of the same install while one lives refuses and changes nothing; a lock left by a killed update
 * does not block. Two real `update()` runs (packages/testing/support/update-driver.mjs) against a real Host, as pending-install-check.test.ts.
 */
import assert from 'node:assert/strict'
import { type ChildProcess, spawn } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { copyRelease, entryOf, repo, systemCli } from '../support/cli.ts'
import { git } from '../support/repo.ts'
import { storeHostConfig } from '../support/host-config.ts'

/** A checkout whose `origin` is the install's repo, as `<install>/source` is: the row of the install's repository is keyed by that URL (ADR-0052). */
const asInstall = (base: string): string => {
  git(base, 'clone', '-q', '--no-checkout', join(base, 'repo'), join(base, 'as-install'))
  return join(base, 'as-install')
}

const until = async (what: string, ok: () => boolean, ms = 90_000) => {
  const end = Date.now() + ms
  while (!ok()) {
    if (Date.now() > end) assert.fail(`timed out waiting for ${what}`)
    await new Promise((resolve) => setTimeout(resolve, 200))
  }
}

type Run = { logged: string; code: number | null | undefined; driver: ChildProcess }

async function scenario(check: (s: { base: string; start: () => Run; cli: ReturnType<typeof systemCli> }) => Promise<void>) {
  const base = mkdtempSync('/tmp/sm-ux-')
  const home = join(base, 'home')
  const current = join(base, 'current')
  const cli = systemCli(
    'ux',
    { HOME: home, SYSTEM_OPERATOR_ID: 'tester', SYSTEM_NO_SERVICE: '1', SYSTEM_INSTALL: base, SYSTEM_UPGRADE_POLL_MS: '100' },
    join(home, '.dsh'),
    entryOf(current),
  )
  delete cli.env.SYSTEM_CODE
  let c1 = ''
  let c2 = ''
  const run = (): Run => {
    const driver = spawn(
      process.execPath,
      [
        join(repo, 'packages', 'testing', 'support', 'update-driver.mjs'),
        base,
        join(base, 'repo'),
        c2,
        join(base, 'releases', c1, 'packages', 'cli', 'lib', 'bin.js'),
        '3000000',
      ],
      { env: cli.env, stdio: ['ignore', 'ignore', 'pipe'] },
    )
    const state: Run = { logged: '', code: undefined, driver }
    driver.stderr.on('data', (d) => {
      state.logged += d
    })
    driver.on('exit', (code) => {
      state.code = code
    })
    return state
  }
  try {
    const source = join(base, 'src')
    mkdirSync(source)
    git(source, 'init', '-q')
    const commit = (n: number) => {
      writeFileSync(join(source, 'n'), String(n))
      git(source, 'add', '-A')
      git(source, 'commit', '-qm', `c${n}`)
      return git(source, 'rev-parse', 'HEAD')
    }
    c1 = commit(1)
    c2 = commit(2)
    mkdirSync(join(base, 'releases'), { recursive: true })
    for (const sha of [c1, c2]) copyRelease(join(base, 'releases', sha))
    git(base, 'clone', '-q', '--no-checkout', source, join(base, 'repo'))
    symlinkSync(`releases/${c1}`, join(base, 'current.tmp'))
    renameSync(join(base, 'current.tmp'), current)
    assert.equal(cli.run(['init']).status, 0)
    await cli.start()
    storeHostConfig(cli, asInstall(base), `checks:\n  - name: x\n    run: "true"\nafterInstall:\n  - name: answers\n    run: "true"\n`)
    await check({ base, start: run, cli })
  } finally {
    await cli.stop()
    rmSync(base, { recursive: true, force: true })
  }
}

const bytes = (path: string) => (existsSync(path) ? readFileSync(path, 'utf8') : undefined)

test('a second update while the first waits for the Host refuses and leaves the first’s hold and record in place', { timeout: 300_000 }, async () => {
  await scenario(async ({ base, start }) => {
    const first = start()
    try {
      await until('the first update to wait for the Host', () => /waiting for the Host to drain/.test(first.logged))
      const hold = bytes(join(base, 'upgrade-hold.json'))
      const record = bytes(join(base, 'pending-install-check.json'))
      assert.ok(hold && record, first.logged)
      const second = start()
      await until('the second update to end', () => second.code !== undefined)
      assert.equal(second.code, 1, second.logged)
      assert.match(second.logged, new RegExp(`pid ${first.driver.pid}\\b`))
      assert.equal(bytes(join(base, 'upgrade-hold.json')), hold)
      assert.equal(bytes(join(base, 'pending-install-check.json')), record)
      assert.equal(first.code, undefined, 'the first update still runs')
    } finally {
      first.driver.kill('SIGKILL')
    }
  })
})

test('an update left by a killed one does not block the next update', { timeout: 300_000 }, async () => {
  await scenario(async ({ base, start }) => {
    const first = start()
    await until('the first update to wait for the Host', () => /waiting for the Host to drain/.test(first.logged))
    first.driver.kill('SIGKILL')
    await until('the first update to end', () => first.code !== undefined || first.driver.signalCode !== null)
    assert.ok(existsSync(join(base, 'update.lock')), 'a killed update leaves its lock')
    const next = start()
    await until('the next update to end', () => next.code !== undefined)
    assert.equal(next.code, 0, next.logged)
    assert.equal(existsSync(join(base, 'update.lock')), false, 'the lock ends with the update')
  })
})
