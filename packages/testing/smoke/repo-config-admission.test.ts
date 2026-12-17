/**
 * repoconfig-read (ADR-0052 decisions 3, 4, 7 and 9, Item i-231) through a real Host: a repository with no `.system/` directory and a config in the
 * Host's store admits a Task, pins `checks@2` from the approved `repo-config@1` Artifact, runs those checks and holds a path that config gates;
 * a repository with neither a row nor a file is refused with an error that names `system repo add`.
 */
import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { stringify } from 'yaml'
import { fakeAgent } from '../support/cli.ts'
import { publishHarness } from '../support/publish.ts'
import { makeRepo } from '../support/repo.ts'

const { cli, system, restart, github, home, show } = publishHarness('system-repo-config-admission')

/** A project with no `.system/` and a bare origin that has milestone branches m/<name> each adding one file. */
async function project(branches: Record<string, string>, files: Record<string, string> = {}) {
  const bare = makeRepo({ tmp: home, bare: true, branch: 'dev' }).dir
  const made = makeRepo({ tmp: home, branch: 'dev', files: { 'README.md': 'no .system here\n', ...files } })
  const git = made.git
  git('remote', 'add', 'origin', `file://${bare}`)
  git('push', '--quiet', 'origin', 'dev')
  for (const [branch, file] of Object.entries(branches)) {
    git('checkout', '--quiet', '-b', branch, 'dev')
    writeFileSync(join(made.dir, file), `${file}\n`)
    git('add', '.')
    git('commit', '--quiet', '-m', `${file}\n\nItem: x-1\nWork: work:x`)
    git('push', '--quiet', 'origin', branch)
    git('checkout', '--quiet', 'dev')
  }
  return { work: made.dir, bare }
}

test('repoconfig-read: through a real Host, a repository with no .system/ and an imported config admits a Task, pins checks@2 from the store, runs those checks and holds a gated path', {
  timeout: 300_000,
}, async () => {
  const { work, bare } = await project({ 'm/bad': 'BAD.md', 'm/gated': 'GATED.md' })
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

  // Neither a row nor a file: refused, naming `system repo add`.
  const refused = system(['milestone', 'merge', 'm/bad', '--repo', work])
  assert.notEqual(refused.status, 0)
  assert.match(refused.stdout + refused.stderr, /system repo add/)

  // The config goes into the store: a new version waits for the operator's approval, which a human types at a terminal.
  const file = join(home, 'config.yaml')
  writeFileSync(file, stringify({ checks: [{ name: 'no-bad', run: 'test ! -f BAD.md' }], gates: ['GATED.md'] }))
  const set = system(['repo', 'config', 'set', work, file])
  assert.equal(set.status, 0, set.stdout + set.stderr)
  const id = /artifact (sha256:[0-9a-f]+)/.exec(system(['repo', 'config', 'show', work]).stderr)![1]!
  const approved = cli.run(['approve', '--config', work], { terminal: true, input: `${id.slice('sha256:'.length, 'sha256:'.length + 7)}\n` })
  assert.equal(approved.status, 0, approved.stdout + approved.stderr)

  // Its checks run: the one that fails names itself, and the criteria are a checks@2 Artifact naming the config version.
  const failing = system(['milestone', 'merge', 'm/bad', '--repo', work])
  assert.equal(failing.status, 1, failing.stdout + failing.stderr)
  const record = show(failing.stdout.trim().split('\n')[0]!)
  const verdict = record.events.find((e) => e.type === 'verified') as { reason?: string; criteria?: string }
  assert.match(String(verdict.reason), /no-bad/)
  const criteria = JSON.parse(system(['artifact', 'show', verdict.criteria!]).stdout) as {
    envelope: { kind: string; schemaVersion: number; content: { source: Record<string, string> } }
  }
  assert.equal(criteria.envelope.kind, 'checks')
  assert.equal(criteria.envelope.schemaVersion, 2)
  assert.equal(criteria.envelope.content.source.config, id)

  // Its gates hold a path: the Work waits for an approval.
  const held = system(['milestone', 'merge', 'm/gated', '--repo', work])
  assert.equal(held.status, 3, held.stdout + held.stderr)
  const heldRecord = show(held.stdout.trim().split('\n')[0]!)
  assert.equal(heldRecord.state.status, 'held')
  assert.match(String(heldRecord.events.find((e) => e.type === 'effect-observed')?.reason), /gate paths GATED\.md \(gates of the pinned config\)/)

  // `bootstrap check` reads the store for its checks and guard items: the repository has no .system/checks.yaml.
  const boot = system(['bootstrap', 'check', '--repo', work])
  assert.equal(boot.status, 0, boot.stdout + boot.stderr)
  assert.match(boot.stdout, /^checks: ok$/m)
  assert.match(boot.stdout, /^guard: ok$/m)
})

test('repoconfig-dropfiles: through a real Host, a repository with a .system/checks.yaml but no row is refused at admission with RepoConfigRequired naming system repo add', {
  timeout: 300_000,
}, async () => {
  const { work, bare } = await project({ 'm/file': 'FILE.md' }, { '.system/checks.yaml': stringify({ checks: [{ name: 'ok', run: 'true' }] }) })
  const gh = await github('--bare', bare)
  // A Worker for the workflow's implement step, so the refusal is the missing config and not a workflow no Worker can run.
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
  const refused = system(['milestone', 'merge', 'm/file', '--repo', work])
  assert.notEqual(refused.status, 0, refused.stdout + refused.stderr)
  assert.match(refused.stdout + refused.stderr, /RepoConfigRequired|system repo add/)
  assert.match(refused.stdout + refused.stderr, /system repo add/)
})
