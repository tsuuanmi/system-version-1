/**
 * Item upd-1: `system update` killed while it waits for the Host to drain leaves a pending install check, and the Host that starts
 * on the new release completes it: submits the install-check Work, and on a failed Verdict switches `current` back (the Host then
 * upgrades to the release before). Real Hosts and the real `update()` (packages/testing/support/update-driver.mjs answers only the steps that
 * need the network or a build). The old Host is not held by a running attempt here: the kill comes right after the switch.
 */
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readlinkSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, test } from 'node:test'
import { copyRelease, entryOf, repo, systemCli } from '../support/cli.ts'
import { git } from '../support/repo.ts'
import { storeHostConfig } from '../support/host-config.ts'

/** A checkout whose `origin` is the install's repo, as `<install>/source` is: the row of the install's repository is keyed by that URL (ADR-0052). */
const asInstall = (base: string): string => {
  git(base, 'clone', '-q', '--no-checkout', join(base, 'repo'), join(base, 'as-install'))
  return join(base, 'as-install')
}

/** Where a watched process has exited: its description, or undefined while it lives. */
type Watch = () => string | undefined

/**
 * Wait until `ok` holds. A wait goes on while the processes it `watch`es live; when one exits first the wait fails at once, naming it.
 * Only a wait with nothing to watch has a backstop (SYSTEM_SMOKE_WAIT_MS, default one hour): no process can be watched there.
 */
const until = async (what: string, ok: () => boolean, ...watch: Watch[]) => {
  const backstop = Number(process.env.SYSTEM_SMOKE_WAIT_MS ?? 3_600_000)
  const end = Date.now() + backstop
  while (!ok()) {
    for (const w of watch) {
      const gone = w()
      if (gone !== undefined && !ok()) assert.fail(`${gone} while waiting for ${what}`)
    }
    if (watch.length === 0 && Date.now() > end) assert.fail(`no progress backstop reached waiting for ${what}`)
    await new Promise((resolve) => setTimeout(resolve, 200))
  }
}

async function scenario(
  afterInstall: string,
  check: (s: {
    base: string
    stderr: () => string
    c1: string
    c2: string
    link: () => string | undefined
    rerun: () => Promise<number | null>
    running: Promise<number | null> | undefined
    hostGone: () => string | undefined
    works: () => string[]
  }) => Promise<void>,
  { hostFirst = false, rerunFirst = false }: { hostFirst?: boolean; rerunFirst?: boolean } = {},
) {
  const base = mkdtempSync('/tmp/sm-pic-')
  const home = join(base, 'home')
  const current = join(base, 'current')
  const cli = systemCli(
    'pic',
    { HOME: home, SYSTEM_OPERATOR_ID: 'tester', SYSTEM_NO_SERVICE: '1', SYSTEM_INSTALL: base, SYSTEM_UPGRADE_POLL_MS: '100' },
    join(home, '.dsh'),
    entryOf(current),
  )
  delete cli.env.SYSTEM_CODE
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
    const c1 = commit(1)
    const c2 = commit(2)
    mkdirSync(join(base, 'releases'), { recursive: true })
    for (const sha of [c1, c2]) {
      copyRelease(join(base, 'releases', sha))
    }
    // A different code version for the new release; each release is its own copy.
    const file = join(base, 'releases', c2, 'packages', 'cli', 'lib', 'client.js')
    const original = readFileSync(file, 'utf8')
    rmSync(file)
    writeFileSync(file, `${original}\n// c2\n`)
    // The install's repo (what the install-check worktree reads); its config is in the Host's store (ADR-0052), stored once the Host runs.
    git(base, 'clone', '-q', '--no-checkout', source, join(base, 'repo'))
    symlinkSync(`releases/${c1}`, join(base, 'current.tmp'))
    renameSync(join(base, 'current.tmp'), current)
    assert.equal(cli.run(['init']).status, 0)
    const oldHost = await cli.start()
    storeHostConfig(cli, asInstall(base), `checks:\n  - name: x\n    run: "true"\nafterInstall:\n  - name: answers\n    run: "${afterInstall}"\n`)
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
    let logged = ''
    driver.stderr.on('data', (d) => {
      logged += d
    })
    let driverGone: string | undefined
    driver.on('exit', (code, signal) => {
      driverGone = `the update driver exited (code ${code}, signal ${signal}): ${logged}`
    })
    await until(
      'the update to wait for the Host',
      () => /waiting for the Host to drain/.test(logged),
      () => driverGone,
    )
    assert.ok(existsSync(join(base, 'pending-install-check.json')), `no pending record: ${logged}`)
    driver.kill('SIGKILL')
    assert.deepEqual(await oldHost.exited, { code: 75, signal: null }, oldHost.stderr())
    const recordFile = join(base, 'pending-install-check.json')
    const setPid = (updatePid: number) => {
      const record = JSON.parse(readFileSync(recordFile, 'utf8'))
      writeFileSync(recordFile, JSON.stringify({ ...record, updatePid }))
    }
    // With hostFirst the Host starts while an updater is alive (this test), so it leaves the check; the updater then dies.
    if (hostFirst) setPid(process.pid)
    let rerunPid: number | undefined
    let rerunGone: string | undefined
    const rerun = () =>
      new Promise<number | null>((resolve) => {
        const again = spawn(
          process.execPath,
          [
            join(repo, 'packages', 'testing', 'support', 'update-driver.mjs'),
            base,
            join(base, 'repo'),
            c2,
            join(base, 'releases', c1, 'packages', 'cli', 'lib', 'bin.js'),
            '3000000',
          ],
          { env: cli.env, stdio: 'ignore' },
        )
        rerunPid = again.pid
        again.on('exit', (code, signal) => {
          rerunGone = `the rerun exited (code ${code}, signal ${signal})`
          resolve(code)
        })
      })
    // Nobody is left to verify: the unit (here, the test) just starts the Host on `current`.
    // With rerunFirst the rerun finishes the check of the dead updater before the Host starts, so it must name itself in the record.
    const running = rerunFirst ? rerun() : undefined
    if (running)
      await until(
        'the rerun to name itself in the Install record',
        () => rerunPid !== undefined && JSON.parse(readFileSync(recordFile, 'utf8')).updatePid === rerunPid,
        () => rerunGone,
      )
    const host = await cli.start()
    let hostGone: string | undefined
    void host.exited.then((e) => {
      hostGone = `the Host exited (${JSON.stringify(e)}): ${host.stderr()}`
    })
    if (hostFirst) {
      // The Host's first answer: it serves, so its start (and the check it would run) is past while the updater lives.
      await until(
        'the Host to answer',
        () => cli.run(['work', 'list']).status === 0,
        () => hostGone,
      )
      assert.ok(existsSync(recordFile), 'the Host ran the check of a live updater')
      const dead = spawn(process.execPath, ['-e', '0'])
      await new Promise((resolve) => dead.on('exit', resolve))
      setPid(dead.pid!)
    }
    await check({
      rerun,
      running,
      hostGone: () => hostGone,
      // `work list` names the pinned spec, not the Workflow, so the install-check Works are the ones whose step is `install` (the release check Work of the killed update is another).
      works: () =>
        cli
          .run(['work', 'list'])
          .stdout.split('\n')
          .filter(Boolean)
          .map((line) => line.split(' ')[0]!)
          .filter((id) => cli.run(['work', 'show', id]).stdout.includes('"stepId": "install"')),
      base,
      stderr: () => host.stderr(),
      c1,
      c2,
      link: () => {
        try {
          return readlinkSync(current)
        } catch {
          return undefined
        }
      },
    })
  } finally {
    await cli.stop()
    rmSync(base, { recursive: true, force: true })
  }
}

describe('pending install check', { concurrency: true }, () => {
  test('an update killed while it waits for the drain: the Host that starts on the new release runs the install check, and keeps it when it passes', {
    timeout: 300_000,
  }, async () => {
    await scenario('true', async ({ base, stderr, c2, link, hostGone }) => {
      await until(
        'the pending check to be done and its result logged',
        () => !existsSync(join(base, 'pending-install-check.json')) && /install checks of [0-9a-f]{12} passed: work:/.test(stderr()),
        hostGone,
      )
      assert.match(stderr(), /install checks of [0-9a-f]{12} passed: work:/)
      assert.equal(link(), `releases/${c2}`)
    })
  })

  test('an update killed while it waits for the drain: a failed install check on the new Host switches current back to the previous release', {
    timeout: 300_000,
  }, async () => {
    await scenario('false', async ({ base, stderr, c1, link }) => {
      // The Install record stays (inst-3), with the failed verdict and no install check left to run.
      const record = (): { previous?: string; installCheck?: { verdict: string } } => {
        try {
          return JSON.parse(readFileSync(join(base, 'pending-install-check.json'), 'utf8'))
        } catch {
          return {}
        }
      }
      // The Host upgrades away after the switch back and exits, so it cannot be watched here: the backstop applies.
      await until(
        'current to be switched back and the failure logged',
        () =>
          link() === `releases/${c1}` &&
          record().installCheck?.verdict === 'failed' &&
          /install checks of [0-9a-f]{12} failed \(work:[0-9a-f-]+\)/.test(stderr()),
      )
      assert.match(stderr(), /install checks of [0-9a-f]{12} failed \(work:[0-9a-f-]+\)/)
      assert.equal(record().previous, undefined)
    })
  })

  test('a rerun of the update on the current commit finishes the install check that a killed update left pending', { timeout: 300_000 }, async () => {
    await scenario(
      'true',
      async ({ base, c2, link, rerun }) => {
        assert.equal(await rerun(), 0)
        assert.ok(!existsSync(join(base, 'pending-install-check.json')))
        assert.equal(link(), `releases/${c2}`)
      },
      { hostFirst: true },
    )
    await scenario(
      'false',
      async ({ base, c1, link, rerun }) => {
        assert.equal(await rerun(), 1)
        assert.equal(link(), `releases/${c1}`)
        assert.equal(JSON.parse(readFileSync(join(base, 'pending-install-check.json'), 'utf8')).installCheck.verdict, 'failed')
      },
      { hostFirst: true },
    )
  })

  test('a Host that starts while a rerun of the update finishes the install check leaves the check to the rerun: one install-check Work', {
    timeout: 300_000,
  }, async () => {
    await scenario(
      'true',
      async ({ base, c2, link, running, works }) => {
        assert.equal(await running, 0)
        assert.equal(works().length, 1)
        assert.ok(!existsSync(join(base, 'pending-install-check.json')))
        assert.equal(link(), `releases/${c2}`)
      },
      { rerunFirst: true },
    )
    await scenario(
      'false',
      async ({ base, c1, link, running, stderr }) => {
        assert.equal(await running, 1)
        // A failed check switches back and the Host upgrades away (no Works to list); its log shows it ran no check of its own.
        assert.doesNotMatch(stderr(), /verifying the install of/)
        assert.equal(link(), `releases/${c1}`)
        assert.equal(JSON.parse(readFileSync(join(base, 'pending-install-check.json'), 'utf8')).installCheck.verdict, 'failed')
      },
      { rerunFirst: true },
    )
  })
})
