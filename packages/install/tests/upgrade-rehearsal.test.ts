/**
 * Item rb-1: the `upgrade` check. The rehearsal (packages/install/bin/upgrade-rehearsal.mjs) builds the last release in a temporary
 * install, starts its Host, and runs THAT install's `system update` to the commit under check. Not in `unit` (scripts/test-sets.json tags it `upgrade`):
 * it builds two releases. The scratch Host approves the test's own `--config`.
 */
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, test } from 'node:test'
import { repo } from '../../testing/support/cli.ts'
import { GIT_ENV, git, makeRepo } from '../../testing/support/repo.ts'

// On a push to the release branch, origin/main already names the candidate, not the previous release.
// A missing object must fail --release, never silently fall back to the candidate.
const release = process.env.SYSTEM_TEST_RELEASE
if (release !== undefined) {
  assert.match(release, /^[a-f0-9]{40}$/, 'SYSTEM_TEST_RELEASE must name the previous release by full commit SHA')
  assert.notEqual(release, git(repo, 'rev-parse', 'HEAD'), 'the previous release must differ from the candidate')
}
const releaseArgs = release ? ['--release', release] : []

// Item ckt-5: both cases share one release cache and run at the same time: one builds the last release, the other reuses it.
const cache = mkdtempSync(join(tmpdir(), 'upg-cache-'))
after(() => rmSync(cache, { recursive: true, force: true }))

// The config of the repository under rehearsal (ADR-0052: no file in the commit): the checks of a small project and the afterInstall checks of an install that answers.
const configFile = join(cache, 'config.yaml')
writeFileSync(configFile, 'checks:\n  - name: unit\n    run: "true"\nafterInstall:\n  - name: doctor\n    run: system doctor --json\n')

// The first build runs before the rehearsal creates its own install HOME. Keep it off the operator's home too.
const env = { ...process.env, ...GIT_ENV, HOME: cache, SYSTEM_NO_SERVICE: '1' }
const rehearse = (...args: string[]) =>
  new Promise<{ status: number | null; output: string }>((done) => {
    const child = spawn(
      process.execPath,
      [join(repo, 'packages', 'install', 'bin', 'upgrade-rehearsal.mjs'), '--release-cache', cache, '--config', configFile, ...releaseArgs, ...args],
      {
        cwd: repo,
        env,
        stdio: ['ignore', 'pipe', 'pipe'],
      },
    )
    let output = ''
    for (const stream of [child.stdout, child.stderr])
      stream.on('data', (data) => {
        output += data
      })
    const timer = setTimeout(() => child.kill('SIGKILL'), 800_000)
    child.on('close', (status) => {
      clearTimeout(timer)
      done({ status, output })
    })
  })
const good = rehearse()
const bad = rehearse('--add-check-key', 'keyThatMainDoesNotKnow')

test('an update from the last release keeps this commit as the release, with its afterInstall Verdict passed', { timeout: 850_000 }, async () => {
  const ran = await good
  assert.equal(ran.status, 0, ran.output)
  assert.match(ran.output, /upgrade rehearsal passed/)
})

test("the rehearsal migrates the install's repository on the last release's Host when it serves items.migrate, and the update's afterInstall status check passes on it", {
  timeout: 850_000,
}, async () => {
  const ran = await good
  assert.equal(ran.status, 0, ran.output)
  assert.match(
    ran.output,
    /the last release's Host migrated the install's repository to its store \(\d+ Items\)|skipped: the last release's (Host does not serve items\.migrate|afterInstall status check does not read the Host's store)/,
  )
  assert.match(ran.output, /afterInstall checks passed/)
})

test('revertstore-1: after the revert the previous release shows the Work the new release wrote', { timeout: 850_000 }, async () => {
  const ran = await good
  assert.equal(ran.status, 0, ran.output)
  assert.match(ran.output, /the previous release read work:\S+ after the revert, with its terminal event/)
  assert.match(ran.output, /the new release wrote a `commands` row with defect.add/)
  // Item i-51: refused while a Work has a future key, when the last release can answer; else the step says it is skipped.
  if (!ran.output.includes('skipped: the last release cannot read a newer store yet')) {
    const line = ran.output.split('\n').find((line) => line.startsWith('system update: {"code":"REVERT_STORE_UNREADABLE"'))
    assert.ok(line, ran.output)
    const evidence = JSON.parse(line.slice('system update: '.length)) as { target: string; unreadable: string[] }
    if (release) assert.equal(evidence.target, release)
    assert.equal(evidence.unreadable.length, 1)
    assert.ok(ran.output.includes(`the previous release read ${evidence.unreadable[0]} after the revert`))
    assert.ok(ran.output.includes(`ok: reverted to ${evidence.target.slice(0, 12)}`))
  }
})

test('Escaped defect 7: a config key that the last release does not know fails the rehearsal, naming the refusal', { timeout: 850_000 }, async () => {
  const ran = await bad
  assert.notEqual(ran.status, 0, ran.output)
  assert.match(ran.output, /upgrade rehearsal failed/)
  assert.match(ran.output, /keyThatMainDoesNotKnow/)
  assert.match(ran.output, /refused the config/)
})

test('a second rehearsal with the same cache reuses the built last release and runs no build for it', { timeout: 850_000 }, async () => {
  const outputs = [(await good).output, (await bad).output]
  const built = outputs.filter((output) => /building the last release in /.test(output))
  const reused = outputs.filter((output) => /reusing the built last release [0-9a-f]{12}/.test(output))
  assert.equal(built.length, 1, outputs.join('\n----\n'))
  assert.equal(reused.length, 1, outputs.join('\n----\n'))
  assert.doesNotMatch(reused[0] ?? '', /building the last release in /)
})

// Item i-136: the release branch, integration branch and remote come from the repository's config settings (read by
// `settingsOf` of @system/work, the one reader), not from literals. These cases start the script on a scratch repository
// (`--repository`) and need no build of any release: the first stops before it, the second is stopped once it names its last release.
function scratchRepository(config: string, branches: string[]) {
  const { root, dir, git } = makeRepo({ branch: 'trunk', files: { 'README.md': 'x\n' } })
  const configPath = join(root, 'config.yaml')
  writeFileSync(configPath, `${config}checks:\n  - name: unit\n    run: "true"\n`)
  for (const branch of branches) git('branch', branch)
  return { root, dir, configPath, sha: git('rev-parse', 'HEAD') }
}
const rehearseIn = (root: string, dir: string, configPath: string, stopAt?: RegExp) =>
  new Promise<{ status: number | null; output: string }>((done) => {
    const child = spawn(process.execPath, [join(repo, 'packages', 'install', 'bin', 'upgrade-rehearsal.mjs'), '--repository', dir, '--config', configPath], {
      cwd: repo,
      env: { ...env, TMPDIR: root },
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    let output = ''
    for (const stream of [child.stdout, child.stderr])
      stream.on('data', (data) => {
        output += data
        if (stopAt?.test(output)) child.kill('SIGKILL')
      })
    child.on('exit', (status) => done({ status, output }))
  })

test('a repository whose config names another release branch is rehearsed from that branch, and a missing one is refused naming it before any build', {
  timeout: 120_000,
}, async () => {
  const missing = scratchRepository('releaseBranch: stable\nremote: upstream\n', [])
  const refused = await rehearseIn(missing.root, missing.dir, missing.configPath)
  assert.notEqual(refused.status, 0, refused.output)
  assert.match(refused.output, /upgrade rehearsal failed/)
  assert.match(refused.output, /refs\/remotes\/upstream\/stable/)
  assert.match(refused.output, /refs\/heads\/stable/)
  assert.doesNotMatch(refused.output, /origin\/main|building the last release/)

  const invalid = scratchRepository('releaseBranch: "a b"\n', ['stable'])
  const schema = await rehearseIn(invalid.root, invalid.dir, invalid.configPath)
  assert.notEqual(schema.status, 0, schema.output)
  assert.match(schema.output, /the config's settings are invalid/)
  assert.match(schema.output, /releaseBranch/)
  assert.doesNotMatch(schema.output, /building the last release/)

  const present = scratchRepository('releaseBranch: stable\n', ['stable'])
  const started = await rehearseIn(present.root, present.dir, present.configPath, /the last release is /)
  assert.match(started.output, new RegExp(`the last release is refs/heads/stable ${present.sha.slice(0, 12)}`))
  for (const { root } of [missing, invalid, present]) rmSync(root, { recursive: true, force: true })
})
