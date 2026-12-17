/**
 * `system checks preflight` (ADR-0027 decision 4) through the real `system`, against a temporary git repository and a Host that holds its config (ADR-0052).
 */
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import { hostClient, openCurrent } from '@system/host-protocol/client'
import { systemCli } from '../support/cli.ts'
import { storeHostConfig } from '../support/host-config.ts'
import { gitIn } from '../support/repo.ts'

const cli = systemCli('system-preflight', { SYSTEM_OPERATOR_ID: 'tester', SYSTEM_CHECKS: '' })
const host = hostClient({ open: (who, opts) => openCurrent(cli.home, who, opts), err: () => undefined })
const dir = mkdtempSync(join(tmpdir(), 'preflight-smoke-'))
before(async () => {
  assert.equal(cli.run(['init']).status, 0)
  await cli.start()
})
after(async () => {
  await cli.stop()
  rmSync(cli.home, { recursive: true, force: true })
  rmSync(dir, { recursive: true, force: true })
})
const git = (...args: string[]) => gitIn(dir, args)
/** The command runs in the current working directory, so the fixture is the child's cwd. */
const run = (...args: string[]) => cli.run(['checks', 'preflight', ...args], { cwd: dir })
const runIn = (cwd: string, env: Record<string, string>, ...args: string[]) => cli.run(['checks', 'preflight', ...args], { cwd, env })

test('checks preflight runs the Preflight checks that the changed files select, in the working directory', () => {
  git('init', '-q', '-b', 'dev')
  mkdirSync(join(dir, 'src'))
  const checks = [
    [
      'checks:',
      '  - name: lintish',
      '    preflight: true',
      '    run: "! grep -q BAD src/a.txt"',
      '    paths: [src/**]',
      '  - name: other',
      '    preflight: true',
      '    run: "false"',
      '    paths: [docs/**]',
      '  - name: heavy',
      '    run: "false"',
      '',
    ].join('\n'),
  ].join('\n')
  writeFileSync(join(dir, 'src', 'a.txt'), 'fine\n')
  git('add', '-A')
  git('commit', '-q', '-m', 'base')

  // A repository with no config in the Host's store is told so, naming `system repo add`.
  const unconfigured = run('--base', 'dev')
  assert.notEqual(unconfigured.status, 0, unconfigured.stdout)
  assert.match(unconfigured.stderr, /system repo add/)
  storeHostConfig(cli, dir, checks)

  // Nothing changed: no Preflight check is selected.
  const none = run('--base', 'dev')
  assert.equal(none.status, 0, none.stdout + none.stderr)
  assert.match(none.stdout, /no Preflight check/)

  // An uncommitted change to a covered path that breaks the check: exit 1 naming it; the check outside the change and the non-Preflight check do not run.
  writeFileSync(join(dir, 'src', 'a.txt'), 'BAD\n')
  const failed = run('--base', 'dev')
  assert.equal(failed.status, 1, failed.stdout + failed.stderr)
  assert.match(failed.stdout, /lintish: fail/)
  assert.doesNotMatch(failed.stdout, /other|heavy/)

  // Fixed: passes. An untracked covered file counts as changed too.
  writeFileSync(join(dir, 'src', 'a.txt'), 'fine\n')
  writeFileSync(join(dir, 'src', 'new.txt'), 'x\n')
  const fixed = run('--base', 'dev')
  assert.equal(fixed.status, 0, fixed.stdout + fixed.stderr)
  assert.match(fixed.stdout, /lintish: ok/)

  // A staged change counts as well, and the default base is the integration branch of the repository.
  writeFileSync(join(dir, 'src', 'a.txt'), 'BAD\n')
  git('add', '-A')
  assert.equal(run().status, 1)
  // A committed change against the base counts: on a branch, with the working tree clean.
  git('checkout', '-q', '-b', 'work')
  git('commit', '-q', '-m', 'bad')
  const committed = run()
  assert.equal(committed.status, 1, committed.stdout + committed.stderr)
  assert.match(committed.stdout, /lintish: fail/)
})

test("repoconfig-worker: preflight in a checkout with no .system/ runs the Preflight checks of the repository's approved config", async () => {
  const project = realpathSync(mkdtempSync(join(cli.home, 'nosystem-')))
  const g = (...args: string[]) => gitIn(project, args)
  g('init', '-q', '-b', 'dev')
  mkdirSync(join(project, 'src'))
  writeFileSync(join(project, 'src', 'a.txt'), 'fine\n')
  g('add', '-A')
  g('commit', '-q', '-m', 'base')
  assert.equal(existsSync(join(project, '.system')), false)
  const config = {
    checks: [
      { name: 'lintish', preflight: true, run: '! grep -q BAD src/a.txt', paths: ['src/**'] },
      { name: 'heavy', run: 'false' },
    ],
  }
  const set = await host.call('repo.config.set', { repository: project, config: config as never })
  assert.equal(set.approved, false)
  const code = set.artifact.slice('sha256:'.length, 'sha256:'.length + 7)
  const approved = cli.run(['approve', '--config', project], { terminal: true, input: `${code}\n` })
  assert.equal(approved.status, 0, approved.stdout + approved.stderr)
  writeFileSync(join(project, 'src', 'a.txt'), 'BAD\n')

  // Asked of the Host: the approved config of the repository, no file in the checkout.
  const viaHost = runIn(project, {}, '--base', 'dev')
  assert.equal(viaHost.status, 1, viaHost.stdout + viaHost.stderr)
  assert.match(viaHost.stdout, /lintish: fail/)
  assert.doesNotMatch(viaHost.stdout, /heavy/)

  // A Worker's SYSTEM_CHECKS names the file of its Task's pinned config, and wins over the Host (the Host would fail it; the file has no check).
  const pinned = join(cli.home, 'pinned.json')
  writeFileSync(pinned, JSON.stringify({ checks: [{ name: 'pinned', preflight: true, run: 'true' }] }))
  const viaFile = runIn(project, { SYSTEM_CHECKS: pinned }, '--base', 'dev')
  assert.equal(viaFile.status, 0, viaFile.stdout + viaFile.stderr)
  assert.match(viaFile.stdout, /pinned: ok/)
})

test('repoconfig-worker: system items schema prints the generated item@1 schema that packages/work/schema holds', () => {
  const printed = cli.run(['items', 'schema'])
  assert.equal(printed.status, 0, printed.stderr)
  assert.equal(printed.stdout, readFileSync(join(import.meta.dirname, '..', '..', 'work', 'schema', 'item.schema.json'), 'utf8'))
})
