/**
 * itemstore (ADR-0049, Item i-223) through a real Host: `system items migrate` stores the Item files of the tip as `item@1` Artifacts, and from then on
 * `item.new` makes an Item Ready at once with no commit, `status` reads the store and names a repository file that differs from it.
 */
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import { parse, stringify } from 'yaml'
import { hostClient, openCurrent } from '@system/host-protocol/client'
import { systemCli } from '../support/cli.ts'
import { gitIn } from '../support/repo.ts'

const cli = systemCli('system-items-store', { SYSTEM_OPERATOR_ID: 'tester' })
const home = cli.home
const host = hostClient({ open: (who, opts) => openCurrent(home, who, opts), err: () => undefined })
let project = ''

const itemOf = (id: string, title: string) => ({
  id,
  title,
  goal: `Carry out ${id}`,
  anchors: [{ path: 'README.md', excerpt: 'smoke test' }],
  files: [{ path: 'README.md', why: 'smoke test' }],
  tests: [],
  entryNone: 'smoke test',
  doneWhen: [{ text: 'it passes' }],
})

before(async () => {
  assert.equal(cli.run(['init']).status, 0)
  await cli.start()
  project = realpathSync(mkdtempSync(join(home, 'repo-')))
  gitIn(project, ['init', '--quiet', '-b', 'dev'])
  writeFileSync(join(project, 'README.md'), 'smoke test\n')
  mkdirSync(join(project, '.system', 'items'), { recursive: true })
  writeFileSync(join(project, '.system', 'items', 'a-1.yaml'), stringify(itemOf('a-1', 'From the file')))
  gitIn(project, ['add', '.'])
  gitIn(project, ['commit', '--quiet', '-m', 'init'])
})

after(async () => {
  await cli.stop()
  rmSync(home, { recursive: true, force: true })
})

const commits = () => gitIn(project, ['rev-list', '--count', '--all']).trim()
/** `items migrate` is an operator operation: a human at a terminal (ADR-0011). */
const migrate = (repo: string) => cli.run(['items', 'migrate', '--repo', repo], { terminal: true })
const status = () => cli.run(['status', '--repo', project])

test('itemstore: through a real Host, item.new makes an Item Ready in system status with no commit in the repository, and a Task for it carries the item@1 Artifact of its current version', async () => {
  const migrated = migrate(project)
  assert.equal(migrated.status, 0, migrated.stdout + migrated.stderr)
  const before = commits()
  const made = (await host.call('item.new', { repository: project, item: { ...itemOf('x', 'Stored at once'), id: undefined } })) as unknown as {
    id: string
    artifact: string
  }
  assert.match(made.id, /^i-[0-9]+$/)
  assert.equal(commits(), before, 'nothing is committed')
  assert.equal(gitIn(project, ['status', '--porcelain']).trim(), '', 'nothing is written into the checkout')
  const shown = status()
  assert.equal(shown.status, 0, shown.stderr)
  assert.match(shown.stdout, new RegExp(`\\[ \\] ${made.id} Stored at once - todo`))
  const task = await host.call('task.new', { instructions: 'x', repository: project, item: made.id })
  const stored = (await host.call('artifact.show', { id: task.task })) as { envelope: { content: { context?: string[] } } }
  assert.ok(stored.envelope.content.context?.includes(made.artifact), 'the Task carries the Artifact the row points at')
  const yaml = cli.run(['items', 'show', made.id, '--repo', project])
  assert.equal(yaml.status, 0, yaml.stderr)
  assert.match(yaml.stdout, /title: Stored at once/)
})

test("afterInstall status: the check of .system/checks.yaml passes on a migrated repository, whose second note says its Items are in the Host's store", () => {
  // The JavaScript the `status` check of `afterInstall` runs on `system status --json`, taken from the file as it is (no copy).
  const checks = parse(readFileSync(new URL('../../../.system/checks.yaml', import.meta.url), 'utf8')) as { afterInstall: { name: string; run: string }[] }
  const run = checks.afterInstall.find((c) => c.name === 'status')!.run
  const script = /node -e '([^']+)'/.exec(run)![1]!
  const json = cli.run(['status', '--repo', project, '--json'])
  assert.equal(json.status, 0, json.stderr)
  assert.equal((JSON.parse(json.stdout) as { source?: string }).source, 'store')
  const checked = spawnSync(process.execPath, ['-e', script], { input: json.stdout, encoding: 'utf8' })
  assert.equal(checked.status, 0, checked.stderr)
})

test("itemstore: system items migrate stores the tip's Item files once, a second run changes nothing, and status then ignores and names a changed repository file", () => {
  const fresh = realpathSync(mkdtempSync(join(home, 'fresh-')))
  gitIn(fresh, ['init', '--quiet', '-b', 'dev'])
  writeFileSync(join(fresh, 'README.md'), 'smoke test\n')
  mkdirSync(join(fresh, '.system', 'items'), { recursive: true })
  writeFileSync(join(fresh, '.system', 'items', 'b-1.yaml'), stringify(itemOf('b-1', 'File one')))
  writeFileSync(join(fresh, '.system', 'items', 'b-2.yaml'), stringify(itemOf('b-2', 'File two')))
  gitIn(fresh, ['add', '.'])
  gitIn(fresh, ['commit', '--quiet', '-m', 'init'])
  const first = migrate(fresh)
  assert.equal(first.status, 0, first.stdout + first.stderr)
  assert.match(first.stdout, /migrated 2 Items/)
  const history = (id: string) => cli.run(['items', 'history', id, '--repo', fresh]).stdout
  const was = history('b-1')
  const second = migrate(fresh)
  assert.equal(second.status, 0, second.stdout + second.stderr)
  assert.match(second.stdout, /already migrated/)
  assert.equal(history('b-1'), was, 'a second run adds no version')
  assert.equal(was.trim().split('\n').length, 1)
  // a changed file at the tip is ignored (the store's title shows) and named
  writeFileSync(join(fresh, '.system', 'items', 'b-1.yaml'), stringify(itemOf('b-1', 'Edited in the repository')))
  gitIn(fresh, ['commit', '--quiet', '-am', 'edit'])
  const shown = cli.run(['status', '--repo', fresh])
  assert.equal(shown.status, 0, shown.stderr)
  assert.match(shown.stdout, /b-1 File one - todo/)
  assert.doesNotMatch(shown.stdout, /Edited in the repository/)
  assert.match(shown.stdout, /note: .*store.*marker/)
  assert.match(shown.stdout, /note: \.system\/items\/b-1\.yaml: .*differs/)
  assert.doesNotMatch(shown.stdout, /b-2\.yaml: .*differs/)
})

test('itemstore-dropfiles: through a real Host, a migrated repository whose tip then deletes .system/items/ keeps its Items from the store, status shows no drift note and no missing directory, and task.new --item still works', async () => {
  const dropped = realpathSync(mkdtempSync(join(home, 'dropped-')))
  gitIn(dropped, ['init', '--quiet', '-b', 'dev'])
  writeFileSync(join(dropped, 'README.md'), 'smoke test\n')
  mkdirSync(join(dropped, '.system', 'items'), { recursive: true })
  writeFileSync(join(dropped, '.system', 'items', 'd-1.yaml'), stringify(itemOf('d-1', 'Kept in the store')))
  gitIn(dropped, ['add', '.'])
  gitIn(dropped, ['commit', '--quiet', '-m', 'init'])
  const done = migrate(dropped)
  assert.equal(done.status, 0, done.stdout + done.stderr)
  gitIn(dropped, ['rm', '-rq', '.system/items'])
  gitIn(dropped, ['commit', '--quiet', '-m', 'drop the Item files'])
  assert.equal(gitIn(dropped, ['ls-tree', '-r', '--name-only', 'HEAD', '.system/items']).trim(), '')
  const shown = cli.run(['status', '--repo', dropped])
  assert.equal(shown.status, 0, shown.stderr)
  assert.match(shown.stdout, /d-1 Kept in the store - todo/)
  assert.match(shown.stdout, /note: .*store.*marker/)
  assert.doesNotMatch(shown.stdout, /differs|missing|no \.system\/items/)
  const json = JSON.parse(cli.run(['status', '--repo', dropped, '--json']).stdout) as { source?: string }
  assert.equal(json.source, 'store')
  const task = await host.call('task.new', { instructions: 'x', repository: dropped, item: 'd-1' })
  assert.match(task.task, /^sha256:/)
})

test('itemstore: items.show and items.history answer through a real Host, items update adds a version, and items.migrate is refused to an agent caller', async () => {
  const shown = await host.call('items.show', { repository: project, item: 'a-1' })
  assert.equal(shown.source, 'store')
  const file = join(home, 'a-1-update.yaml')
  writeFileSync(file, stringify(itemOf('a-1', 'Updated through the CLI')))
  const updated = cli.run(['items', 'update', 'a-1', file, '--repo', project])
  assert.equal(updated.status, 0, updated.stdout + updated.stderr)
  const history = await host.call('items.history', { repository: project, item: 'a-1' })
  assert.equal(history.versions.length, 2)
  await assert.rejects(() => host.call('items.migrate', { repository: project }), /operator authority is served only on the operator socket/)
})

test("itemstore-nofallback: through a real Host, an unmigrated repository's .system/items/ is not read and status says to migrate, item.new on a repository with neither marker nor directory writes the marker and makes the Item Ready, and item.new on one with the directory is refused naming system items migrate", async () => {
  // (1) the tip has Item files and the repository has no marker: no Items, one note naming the command, no problem
  const files = realpathSync(mkdtempSync(join(home, 'files-')))
  gitIn(files, ['init', '--quiet', '-b', 'dev'])
  writeFileSync(join(files, 'README.md'), 'smoke test\n')
  mkdirSync(join(files, '.system', 'items'), { recursive: true })
  writeFileSync(join(files, '.system', 'items', 'f-1.yaml'), stringify(itemOf('f-1', 'Only a file')))
  gitIn(files, ['add', '.'])
  gitIn(files, ['commit', '--quiet', '-m', 'init'])
  const unread = cli.run(['status', '--repo', files])
  assert.equal(unread.status, 0, unread.stderr)
  assert.doesNotMatch(unread.stdout, /f-1/)
  assert.match(unread.stdout, /note: .*items migrate/)
  const unreadJson = JSON.parse(cli.run(['status', '--repo', files, '--json']).stdout) as { items: unknown[]; source?: string }
  assert.deepEqual([unreadJson.items, unreadJson.source], [[], 'tip'], 'not read from the store: the wire value `tip` means no marker')
  // item.new and item.update are refused, naming the operator's command, and nothing is written
  const before = gitIn(files, ['rev-list', '--count', '--all']).trim()
  await assert.rejects(() => host.call('item.new', { repository: files, item: itemOf('f-2', 'Refused') as never }), /system items migrate/)
  await assert.rejects(() => host.call('item.update', { repository: files, item: itemOf('f-1', 'Refused') as never }), /system items migrate/)
  assert.equal(gitIn(files, ['status', '--porcelain']).trim(), '', 'nothing is written into the checkout')
  assert.equal(gitIn(files, ['rev-list', '--count', '--all']).trim(), before)
  assert.match(cli.run(['status', '--repo', files]).stdout, /note: .*items migrate/, 'the refusal migrated nothing')

  // (2) neither a marker nor .system/items/: a new repository is no error, and its first item.new writes the marker and stores the Item
  const fresh = realpathSync(mkdtempSync(join(home, 'new-')))
  gitIn(fresh, ['init', '--quiet', '-b', 'dev'])
  writeFileSync(join(fresh, 'README.md'), 'smoke test\n')
  gitIn(fresh, ['add', '.'])
  gitIn(fresh, ['commit', '--quiet', '-m', 'init'])
  const empty = cli.run(['status', '--repo', fresh])
  assert.equal(empty.status, 0, empty.stderr)
  assert.doesNotMatch(empty.stdout + empty.stderr, /no \.system\/items|items migrate/)
  const made = (await host.call('item.new', { repository: fresh, item: { ...itemOf('x', 'First of a new repository'), id: undefined } })) as unknown as {
    id: string
  }
  assert.equal(gitIn(fresh, ['status', '--porcelain']).trim(), '', 'nothing is written into the checkout')
  const readyJson = JSON.parse(cli.run(['status', '--repo', fresh, '--json']).stdout) as { source?: string }
  assert.equal(readyJson.source, 'store', 'the marker is written')
  assert.match(cli.run(['status', '--repo', fresh]).stdout, new RegExp(`\\[ \\] ${made.id} First of a new repository - todo`))
  assert.match(cli.run(['items', 'show', made.id, '--repo', fresh]).stdout, /title: First of a new repository/)
  assert.match(migrate(fresh).stdout, /already migrated/, 'the marker is there: migrate has nothing to do')
})
