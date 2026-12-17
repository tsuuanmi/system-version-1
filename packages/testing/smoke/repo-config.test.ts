/**
 * repoconfig-store (ADR-0052, Item i-230) through a real Host: `system repo import` stores a repository's `.system/repository.yaml` and
 * `.system/checks.yaml` as a `repo-config@1` Artifact and a row; a version that changes the checks waits for `system approve --config`,
 * a branch setting takes effect at once, and `system repo add` stores a draft from the repository's CI workflows.
 */
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import { stringify } from 'yaml'
import { hostClient, openCurrent } from '@system/host-protocol/client'
import { systemCli } from '../support/cli.ts'
import { gitIn } from '../support/repo.ts'

const cli = systemCli('system-repo-config', { SYSTEM_OPERATOR_ID: 'tester' })
const home = cli.home
const host = hostClient({ open: (who, opts) => openCurrent(home, who, opts), err: () => undefined })

const repository = (name: string, files: Record<string, string>): string => {
  const dir = realpathSync(mkdtempSync(join(home, `${name}-`)))
  gitIn(dir, ['init', '--quiet', '-b', 'dev'])
  files['README.md'] = 'smoke test\n'
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(join(dir, path, '..'), { recursive: true })
    writeFileSync(join(dir, path), text)
  }
  gitIn(dir, ['add', '.'])
  gitIn(dir, ['commit', '--quiet', '-m', 'init'])
  return dir
}

before(async () => {
  assert.equal(cli.run(['init']).status, 0)
  await cli.start()
})

after(async () => {
  await cli.stop()
  rmSync(home, { recursive: true, force: true })
})

const shown = (repo: string) => host.call('repo.config.show', { repository: repo })

test("repoconfig-store: through a real Host, repo import stores a repository's checks and settings as repo-config@1, repo.config.set of new checks waits for approve, and a branch setting takes effect at once", async () => {
  const project = repository('imported', {
    '.system/checks.yaml': stringify({ checks: [{ name: 'unit', run: 'true' }], gates: ['docs/**'] }),
    '.system/repository.yaml': stringify({ claimIdleDays: 3 }),
  })
  // an operator operation: a human at a terminal
  const imported = cli.run(['repo', 'import', project], { terminal: true })
  assert.equal(imported.status, 0, imported.stdout + imported.stderr)
  assert.match(imported.stdout, /imported/)
  const first = await shown(project)
  assert.match(first.artifact, /^sha256:/)
  assert.equal(first.approved, first.artifact, 'the importing human approved the first version')
  assert.equal(first.pending, false)
  const text = cli.run(['repo', 'config', 'show', project])
  assert.equal(text.status, 0, text.stderr)
  assert.match(text.stdout, /name: unit/)
  assert.match(text.stdout, /claimIdleDays: 3/)
  assert.match(text.stderr, new RegExp(`artifact ${first.artifact}`))
  // a second import changes nothing
  const again = cli.run(['repo', 'import', project], { terminal: true })
  assert.equal(again.status, 0, again.stdout + again.stderr)
  assert.match(again.stdout, /already/)
  assert.equal((await shown(project)).artifact, first.artifact)
  // an agent can neither import nor approve: both are a human's, at a terminal
  await assert.rejects(host.call('repo.import', { repository: project }))
  await assert.rejects(host.call('repo.config.approve', { repository: project, artifact: first.artifact }))
  // nothing was written into the checkout
  assert.equal(gitIn(project, ['status', '--porcelain']), '')

  // new checks: a version that waits for approval
  const config = first.config as Record<string, unknown>
  const changed = await host.call('repo.config.set', {
    repository: project,
    config: {
      ...config,
      checks: [
        { name: 'unit', run: 'true' },
        { name: 'lint', run: 'true' },
      ],
    } as never,
    base: first.artifact,
  })
  assert.equal(changed.approved, false)
  assert.notEqual(changed.artifact, first.artifact)
  const waiting = await shown(project)
  assert.equal(waiting.pending, true)
  assert.equal(waiting.approved, first.artifact)
  const status = cli.run(['status', '--repo', project])
  assert.equal(status.status, 0, status.stderr)
  assert.match(status.stdout, /note: .*waiting for approval.*system approve --config/)
  // a stale base is refused
  await assert.rejects(host.call('repo.config.set', { repository: project, config: config as never, base: first.artifact }), /read it again|not at/)
  // approval is a human's, at a terminal, typing the version's short code
  const refused = cli.run(['approve', '--config', project], { input: 'nope\n' })
  assert.notEqual(refused.status, 0)
  assert.equal((await shown(project)).pending, true)
  const code = changed.artifact.slice('sha256:'.length, 'sha256:'.length + 7)
  const approved = cli.run(['approve', '--config', project], { terminal: true, input: `${code}\n` })
  assert.equal(approved.status, 0, approved.stdout + approved.stderr)
  const done = await shown(project)
  assert.equal(done.pending, false)
  assert.equal(done.approved, changed.artifact)
  assert.doesNotMatch(cli.run(['status', '--repo', project]).stdout, /waiting for approval/)

  // `repo config set` from a file: the same compare-and-set, the same wait
  const file = join(home, 'next.yaml')
  writeFileSync(file, stringify({ ...(done.config as Record<string, unknown>), gates: ['docs/**', 'ci/**'] }))
  const viaFile = cli.run(['repo', 'config', 'set', project, file, '--base', done.artifact])
  assert.equal(viaFile.status, 0, viaFile.stderr)
  assert.match(viaFile.stdout, /waits for approval/)
  const back = await host.call('repo.config.set', { repository: project, config: done.config as never, base: (await shown(project)).artifact })
  assert.equal(back.approved, true, 'a version that leaves the approved checks and gates as they are needs no approval')

  // a branch setting and claimIdleDays take effect at once
  const setting = await host.call('repo.config.set', {
    repository: project,
    config: { ...(done.config as Record<string, unknown>), batchPrefix: 'b/', claimIdleDays: 9 } as never,
    base: done.artifact,
  })
  assert.equal(setting.approved, true)
  const after = await shown(project)
  assert.equal(after.approved, after.artifact)
  assert.equal(after.pending, false)
  const history = after.versions
  assert.equal(history, 5)

  // ADR-0052 decision 6: a Task of the repository pins the approved version (not a waiting one) into its context, for the Worker to read.
  const waitingSet = await host.call('repo.config.set', {
    repository: project,
    config: { ...(after.config as Record<string, unknown>), checks: [{ name: 'later', run: 'true' }] } as never,
    base: after.artifact,
  })
  assert.equal(waitingSet.approved, false)
  const task = await host.call('task.new', { instructions: 'x', repository: project })
  const content = JSON.parse(cli.run(['artifact', 'show', task.task]).stdout) as { envelope: { content: { context?: string[] } } }
  assert.deepEqual(content.envelope.content.context, [after.artifact])
})

test('repoconfig-store: repo import refuses a repository with no checks file, and repo add drafts from the CI workflows and stores it on a typed confirmation', async () => {
  const bare = repository('nochecks', {})
  const refused = cli.run(['repo', 'import', bare], { terminal: true })
  assert.notEqual(refused.status, 0)
  assert.match(refused.stdout + refused.stderr, /checks\.yaml/)

  const project = repository('added', {
    '.github/workflows/ci.yml': stringify({ name: 'ci', on: ['push'], jobs: { test: { 'runs-on': 'ubuntu-latest', steps: [{ run: 'echo hello' }] } } }),
  })
  const drafted = await host.call('repo.add', { repository: project })
  assert.match(drafted.draft ?? '', /echo hello/)
  assert.equal(drafted.exists, false)
  const added = cli.run(['repo', 'add', project], { terminal: true, input: 'add\n' })
  assert.equal(added.status, 0, added.stdout + added.stderr)
  assert.match(added.stdout, /echo hello/)
  const stored = await shown(project)
  assert.equal(stored.pending, false)
  assert.equal((stored.config as { checks: { run: string }[] }).checks[0]!.run, 'echo hello')
  assert.equal(gitIn(project, ['status', '--porcelain']), '')
})
