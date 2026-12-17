/**
 * itemrepo: through a real Host, an Item's state is the same from every checkout of one repository. Remote: a real bare git
 * repository (file://) and the fake GitHub API.
 */
import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { fakeAgent } from '../support/cli.ts'
import { publishHarness } from '../support/publish.ts'
import { stringify } from 'yaml'
import { makeRepo } from '../support/repo.ts'
import { storeHostConfig } from '../support/host-config.ts'

const { SE_MERGE, system, restart, github, home, show, cli } = publishHarness('system-item-repo-identity')

test('itemrepo: through a real Host, an Item merged by a Work submitted from a git worktree is done in `system status` of the main checkout, and an Item after it is not blocked there', async () => {
  const bare = makeRepo({ tmp: home, bare: true, branch: 'dev' }).dir
  const made = makeRepo({
    tmp: home,
    branch: 'dev',
    files: {
      'README.md': 'smoke\n',
      '.system/items/a-2.yaml': stringify({
        id: 'a-2',
        title: 'Second',
        goal: 'FAKE:edit',
        after: ['a-1'],
        anchors: [{ path: 'README.md', excerpt: 'smoke' }],
        files: [{ path: 'README.md', why: 'already there' }],
        tests: [],
        entryNone: 'smoke fixture',
        doneWhen: [{ text: 'it merges' }],
      }),
      '.system/items/a-1.yaml': stringify({
        id: 'a-1',
        title: 'Once',
        // An Item's Task carries its YAML as the Worker's instructions, so the fake agent's marker is in the goal.
        goal: 'FAKE:edit',
        anchors: [{ path: 'README.md', excerpt: 'smoke' }],
        files: [{ path: 'README.md', why: 'already there' }],
        tests: [],
        entryNone: 'smoke fixture',
        doneWhen: [{ text: 'it merges' }],
      }),
    },
  })
  made.git('remote', 'add', 'origin', `file://${bare}`)
  storeHostConfig(cli, made.dir, 'checks:\n  - name: note-exists\n    run: test -f NOTE.md\n')
  made.git('push', '--quiet', 'origin', 'dev')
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
  cli.migrate(made.dir)
  const worktree = join(home, 'worktree-of-made')
  made.git('worktree', 'add', '--quiet', '-b', 'wt', worktree, 'dev')
  const first = system(['task', 'new', '--text', 'FAKE:edit', '--repo', worktree, '--item', 'a-1'])
  assert.equal(first.status, 0, first.stderr)
  const ran = system(['work', 'submit', '--workflow', SE_MERGE, '--input', first.stdout.trim().split('\n').at(-1)!])
  assert.equal(ran.status, 0, ran.stderr)
  assert.equal(show(ran.stdout.trim()).events.find((e) => e.type === 'effect-observed')!.detail!.merged, 'true')

  const status = system(['status', '--repo', made.dir, '--json'])
  assert.equal(status.status, 0, status.stderr)
  const items = (JSON.parse(status.stdout) as { items: { id: string; state: string; blocked?: string }[] }).items
  assert.equal(items.find((i) => i.id === 'a-1')?.state, 'done')
  const second = items.find((i) => i.id === 'a-2')!
  assert.equal(second.state, 'todo')
  assert.equal(second.blocked, undefined)
  // The dependant's Task is accepted without --force.
  const next = system(['task', 'new', '--text', 'FAKE:edit', '--repo', made.dir, '--item', 'a-2'])
  assert.equal(next.status, 0, next.stderr)
})
