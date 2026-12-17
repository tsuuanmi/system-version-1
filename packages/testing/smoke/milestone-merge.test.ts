/**
 * ckt-8 through a real Host with a fake Worker: `system milestone merge m/<name>` submits the bundled `merge` Workflow. A milestone
 * branch whose change passes lands on `dev`; one whose checks fail leaves `dev` unchanged and names its Items. Remote: a real bare git
 * repository (file://) and the fake GitHub API.
 */
import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { fakeAgent } from '../support/cli.ts'
import { publishHarness } from '../support/publish.ts'
import { gitIn, makeRepo } from '../support/repo.ts'
import { storeHostConfig } from '../support/host-config.ts'

const { cli, system, restart, github, home, show } = publishHarness('system-milestone-merge')

test('a milestone branch whose commit quotes an Item line in its body names only the trailer Items', async () => {
  const bare = makeRepo({ tmp: home, bare: true, branch: 'dev' }).dir
  const made = makeRepo({ tmp: home, branch: 'dev', files: { 'README.md': 'scratch\n' } })
  const work = made.dir
  const git = made.git
  const ref = (branch: string) => gitIn(bare, ['rev-parse', '--verify', `refs/heads/${branch}`])
  const tracked = (branch: string) => gitIn(bare, ['ls-tree', '-r', '--name-only', branch]).split('\n').filter(Boolean)
  git('remote', 'add', 'origin', `file://${bare}`)
  storeHostConfig(cli, work, 'checks:\n  - name: no-bad\n    run: test ! -f BAD.md\n')
  git('push', '--quiet', 'origin', 'dev')
  /** A milestone branch cut from dev with one commit adding `file`, carrying the Items as trailers, pushed to the origin. */
  const milestone = (branch: string, file: string, items: string[], body = '') => {
    git('checkout', '--quiet', '-b', branch, 'dev')
    writeFileSync(join(work, file), `${file}\n`)
    git('add', '.')
    git('commit', '--quiet', '-m', `${file}\n\n${body}${items.map((i) => `Item: ${i}`).join('\n')}\nWork: work:x`)
    git('push', '--quiet', 'origin', branch)
    git('checkout', '--quiet', 'dev')
  }
  milestone('m/bad', 'BAD.md', ['b-1', 'b-2'], 'A quoted line follows.\nItem: quoted-9\n\n')
  milestone('m/ok', 'NOTE.md', ['a-1'])

  const gh = await github('--bare', bare)
  writeFileSync(
    join(home, 'profiles', 'system', 'cordis.patch.yml'),
    `- id: runtime-cli
  config:
    $patch: replace
    accounts:
      - ref: claude-code/1
        runtime: claude-code
        capabilities: [repo.write, develop.implement, tier.standard]
        command: ${fakeAgent}
        tokenRef: CLAUDE_CODE_OAUTH_TOKEN
- id: effects
  config:
    remote: origin
    base: dev
    mergeInto: [dev]
    apiUrl: ${gh.url}
    repository: tester/scratch
    tokenRef: GITHUB_TOKEN
`,
  )
  await restart()
  const dev = ref('dev')

  // Its checks fail: dev does not move, and the Items of the branch are named.
  const failing = system(['milestone', 'merge', 'm/bad', '--repo', work])
  assert.equal(failing.status, 1, failing.stdout + failing.stderr)
  assert.match(failing.stderr, /m\/bad was not merged into dev\. Items merged into m\/bad since it was cut: b-1, b-2/)
  const failed = show(failing.stdout.trim().split('\n')[0]!)
  assert.equal(failed.state.status, 'failed')
  const verdict = failed.events.find((e) => e.type === 'verified')!
  assert.match(String((verdict as { reason?: string }).reason), /no-bad/)
  assert.equal(ref('dev'), dev, 'dev did not move')

  // Its checks pass: dev takes the change, and the pull request merged.
  const passing = system(['milestone', 'merge', 'm/ok', '--repo', work])
  assert.equal(passing.status, 0, passing.stdout + passing.stderr)
  assert.equal(passing.stderr, '')
  const record = show(passing.stdout.trim().split('\n')[0]!)
  const published = record.events.find((e) => e.type === 'effect-observed')!
  assert.equal(published.state, 'applied', published.reason)
  assert.equal(published.detail!.merged, 'true')
  assert.notEqual(ref('dev'), dev)
  assert.ok(tracked('dev').includes('NOTE.md'), "dev has the milestone's change")
  assert.ok(!tracked('dev').includes('BAD.md'), "and not the other milestone's")

  // Not a milestone branch, or not on the origin: refused, nothing admitted.
  const wrong = system(['milestone', 'merge', 'main', '--repo', work])
  assert.notEqual(wrong.status, 0)
  assert.match(wrong.stdout + wrong.stderr, /m\/<name>/)
  const absent = system(['milestone', 'merge', 'm/none', '--repo', work])
  assert.notEqual(absent.status, 0)
  assert.match(absent.stdout + absent.stderr, /m\/none does not exist on origin/)
})

/** A fresh origin and project whose `dev` has `checks`, a milestone branch m/x adding `file`, and a Host on the profile for them. */
async function milestoneProject(checks: string, file: string) {
  const bare = makeRepo({ tmp: home, bare: true, branch: 'dev' }).dir
  const made = makeRepo({ tmp: home, branch: 'dev', files: { 'README.md': 'scratch\n' } })
  const git = made.git
  git('remote', 'add', 'origin', `file://${bare}`)
  storeHostConfig(cli, made.dir, checks)
  git('push', '--quiet', 'origin', 'dev')
  git('checkout', '--quiet', '-b', 'm/x', 'dev')
  writeFileSync(join(made.dir, file), `${file}\n`)
  git('add', '.')
  git('commit', '--quiet', '-m', `${file}\n\nItem: x-1\nWork: work:x`)
  git('push', '--quiet', 'origin', 'm/x')
  git('checkout', '--quiet', 'dev')
  const gh = await github('--bare', bare)
  writeFileSync(
    join(home, 'profiles', 'system', 'cordis.patch.yml'),
    `- id: runtime-cli
  config:
    $patch: replace
    accounts:
      - ref: claude-code/1
        runtime: claude-code
        capabilities: [repo.write, develop.implement, tier.standard]
        command: ${fakeAgent}
        tokenRef: CLAUDE_CODE_OAUTH_TOKEN
- id: effects
  config:
    remote: origin
    base: dev
    mergeInto: [dev]
    apiUrl: ${gh.url}
    repository: tester/scratch
    tokenRef: GITHUB_TOKEN
`,
  )
  await restart()
  return made.dir
}

test('a milestone merge killed after it printed the Work ID leaves a Work the Host runs to its end', { timeout: 180_000 }, async () => {
  const work = await milestoneProject('checks:\n  - name: ok\n    run: "true"\n', 'NOTE.md')
  const run = cli.runAsync(['milestone', 'merge', 'm/x', '--repo', work])
  for (let i = 0; !run.stdout().includes('\n'); i++) {
    assert.ok(i < 6000, 'the Work ID')
    await new Promise((resolve) => setTimeout(resolve, 20))
  }
  run.child.kill('SIGKILL')
  await run.done
  const workId = run.stdout().split('\n')[0]!
  let status = ''
  for (let i = 0; i < 1800; i++) {
    status = show(workId).state.status
    if (['succeeded', 'failed', 'cancelled', 'held'].includes(status)) break
    await new Promise((resolve) => setTimeout(resolve, 100))
  }
  assert.equal(status, 'succeeded')
  assert.ok(show(workId).events.some((e) => e.type === 'dispatched'))
})

test('a milestone merge whose Work is held exits 3 and does not say the branch was not merged', { timeout: 180_000 }, async () => {
  const work = await milestoneProject('gates:\n  - GATED.md\nchecks:\n  - name: ok\n    run: "true"\n', 'GATED.md')
  const held = system(['milestone', 'merge', 'm/x', '--repo', work])
  assert.equal(held.status, 3, held.stdout + held.stderr)
  assert.doesNotMatch(held.stderr, /was not merged/)
  assert.equal(show(held.stdout.trim().split('\n')[0]!).state.status, 'held')
})
