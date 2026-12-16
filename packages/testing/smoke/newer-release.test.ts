/** i-39: a real Host starts on a home whose Work row holds a key and an event type this release does not know. */
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { after, before, test } from 'node:test'
import { stringify } from 'yaml'
import { fakeAgent, systemCli } from '../support/cli.ts'
import { withFakes } from '../support/fakes.ts'
import { mergedWork } from '../support/records.ts'
import { connectMcp } from '../support/mcp.ts'
import { entryOf, repo } from '../support/cli.ts'
import { gitIn } from '../support/repo.ts'
import { confirmItems } from '../support/smoke-items.ts'

const cli = systemCli('system-newer-release')
const home = cli.home
const hold = join(home, 'hold')
const held = { SYSTEM_FAKE_HOLD_AT: 'task', SYSTEM_FAKE_HOLD_FILE: hold }
const until = async (what: string, ok: () => boolean) => {
  for (const end = Date.now() + 120_000; Date.now() < end; await new Promise((r) => setTimeout(r, 100))) if (ok()) return
  assert.fail(`timed out waiting for ${what}`)
}

before(async () => {
  assert.equal(cli.run(['init']).status, 0)
  // One real-runtime Account that can start (a stub command and a stored token), so a Pass can carry a Ready Item.
  const accounts = `- id: runtime-cli
  config:
    $patch: replace
    accounts:
      - ref: claude-code/1
        runtime: claude-code
        capabilities: [develop.implement]
        command: ${fakeAgent}
        tokenRef: CLAUDE_CODE_OAUTH_TOKEN
`
  writeFileSync(
    join(home, 'profiles', 'system', 'cordis.patch.yml'),
    accounts +
      withFakes({
        workers: ['repo.write', 'develop.implement', 'tier.standard'],
        verifiers: ['code.required-checks'],
        effects: ['git.publish'],
      }),
  )
  // the Host has not run yet, so the table does not exist: start once to create the unit, then stop
  await cli.start({ env: held })
  await cli.stop()
  const open = new DatabaseSync(join(home, 'system', 'state.sqlite'))
  const key = { ...JSON.parse(JSON.stringify(mergedWork('work:newkey'))), futureKey: 1 }
  const event = JSON.parse(JSON.stringify(mergedWork('work:newevent')))
  event.events.push({ type: 'from-the-future', seq: 99, at: '2027-01-01T00:00:00Z' })
  const put = open.prepare('INSERT OR REPLACE INTO u_system_work_work (key, value) VALUES (?, ?)')
  put.run('work:newkey', JSON.stringify(key))
  put.run('work:newevent', JSON.stringify(event))
  open.close()
  await cli.start({ env: held })
  assert.equal(cli.run(['credentials', 'set', 'CLAUDE_CODE_OAUTH_TOKEN'], { input: 'fake-token\n', terminal: true }).status, 0)
})

after(async () => {
  await cli.stop()
  rmSync(home, { recursive: true, force: true })
})

test('a Host starts on a home whose Work row holds a key and an event type it does not know, and doctor --store names both Works', () => {
  const ran = cli.run(['doctor', '--store'])
  assert.equal(ran.status, 1, ran.stdout + ran.stderr)
  assert.match(ran.stdout, /work:newkey/)
  assert.match(ran.stdout, /work:newevent/)
  const json = JSON.parse(cli.run(['doctor', '--store', '--json']).stdout) as { ok: boolean; unreadable: string[] }
  assert.equal(json.ok, false)
  assert.deepEqual([...json.unreadable].sort(), ['work:newevent', 'work:newkey'])
})

const row = (id: string): string => {
  const open = new DatabaseSync(join(home, 'system', 'state.sqlite'))
  try {
    return (open.prepare('SELECT value FROM u_system_work_work WHERE key = ?').get(id) as { value: string }).value
  } finally {
    open.close()
  }
}
const writeRow = (id: string, value: string) => {
  const open = new DatabaseSync(join(home, 'system', 'state.sqlite'))
  open.prepare('UPDATE u_system_work_work SET value = ? WHERE key = ?').run(value, id)
  open.close()
}

let project = ''
let workId = ''
let task = ''
let frozenText = ''

test('through a real Host, an Item whose Work a newer release wrote is doing, a second Work for it is refused, status prints a note, and cancel refuses', {
  timeout: 180_000,
}, async () => {
  project = realpathSync(mkdtempSync(join(home, 'project-')))
  const git = (...args: string[]) => gitIn(project, args)
  git('init', '-q', '-b', 'dev')
  writeFileSync(join(project, 'README.md'), 'a project\n')
  mkdirSync(join(project, '.system', 'items'), { recursive: true })
  writeFileSync(
    join(project, '.system', 'items', 'p-2.yaml'),
    stringify({
      id: 'p-2',
      title: 'Second',
      goal: 'Carry out p-2',
      anchors: [{ path: 'README.md', excerpt: 'a project' }],
      files: [{ path: 'README.md', why: 'already there' }],
      tests: [],
      entryNone: 'smoke fixture',
      doneWhen: [{ text: 'it runs' }],
    }),
  )
  git('add', '.')
  git('commit', '-qm', 'items')
  cli.migrate(project)
  const made = cli.run(['task', 'new', '--text', 'do p-2', '--repo', project, '--ref', 'dev', '--item', 'p-2'])
  assert.equal(made.status, 0, made.stderr)
  task = made.stdout.trim()
  rmSync(hold, { force: true })
  const run = cli.runAsync(['work', 'submit', '--capability', 'repo.write', '--input', task])
  await until('the Work ID', () => run.stdout().includes('\n'))
  workId = run.stdout().split('\n')[0]!
  await until('the Worker to hold', () =>
    (JSON.parse(cli.run(['work', 'show', workId]).stdout) as { events: { type: string }[] }).events.some((e) => e.type === 'dispatched'),
  )
  const before = JSON.parse(cli.run(['status', '--repo', project, '--item', 'p-2', '--json']).stdout) as { items: Record<string, unknown>[]; notes: string[] }
  run.child.kill('SIGINT')
  await run.done
  // a newer release wrote the Work with a key this one does not know
  await cli.stop()
  frozenText = JSON.stringify({ ...JSON.parse(row(workId)), futureKey: 1 })
  writeRow(workId, frozenText)
  await cli.start({ env: held })

  const data = JSON.parse(cli.run(['status', '--repo', project, '--item', 'p-2', '--json']).stdout) as { items: Record<string, unknown>[]; notes: string[] }
  const item = data.items[0]!
  assert.equal(item.state, 'doing')
  assert.equal(item.workId, workId)
  assert.match(item.line as string, new RegExp(`doing: ${workId} needs a newer release$`))
  assert.deepEqual(
    Object.keys(item).filter((k) => k !== 'since' && k !== 'idleSince'),
    Object.keys(before.items[0]!).filter((k) => k !== 'since' && k !== 'idleSince'),
  )
  assert.deepEqual(Object.keys(data).sort(), Object.keys(before).sort())
  assert.ok(data.notes.includes(`${workId} needs a newer release`), data.notes.join('\n'))
  assert.ok(cli.run(['status', '--repo', project, '--item', 'p-2']).stdout.includes(`note: ${workId} needs a newer release`))

  const second = cli.run(['work', 'submit', '--capability', 'repo.write', '--input', task, '--no-run'])
  assert.equal(second.status, 1)
  assert.match(second.stderr, new RegExp(`Item p-2 already has Work ${workId} \\(needs a newer release\\)`))
  for (const args of [
    ['work', 'cancel', workId],
    ['work', 'run', workId],
    ['work', 'show', workId],
  ]) {
    const refused = cli.run(args)
    assert.equal(refused.status, 1, args.join(' '))
    assert.match(refused.stderr, new RegExp(`Work ${workId} was written by a newer release`))
    assert.doesNotMatch(refused.stderr, /\n\s+at /)
  }
  assert.equal(row(workId), frozenText, 'the stored record is unchanged')
  assert.ok(!cli.run(['work', 'list']).stdout.includes(workId), 'a frozen Work has no work list row')
})

test('a Pass skips an Item whose Work a newer release wrote and carries the next Ready Item', { timeout: 180_000 }, async () => {
  const ready = realpathSync(mkdtempSync(join(home, 'ready-')))
  const git = (...args: string[]) => gitIn(ready, args)
  git('init', '-q', '-b', 'dev')
  writeFileSync(join(ready, 'README.md'), 'Aim: smoke test\n')
  mkdirSync(join(ready, '.system', 'items'), { recursive: true })
  mkdirSync(join(ready, 'workflows'), { recursive: true })
  writeFileSync(
    join(ready, '.system', 'items', 'r-1.yaml'),
    stringify({
      id: 'r-1',
      title: 'Ready',
      goal: 'Carry out r-1',
      anchors: [{ path: 'README.md', excerpt: 'Aim:' }],
      files: [{ path: 'README.md', why: 'smoke test' }],
      tests: [{ path: 'tests/r-1.test.ts', name: 'r-1' }],
      entryNone: 'smoke test',
      doneWhen: [{ text: 'it passes' }],
    }),
  )
  git('add', '.')
  git('commit', '-qm', 'init')
  cli.migrate(ready)
  await confirmItems(cli, ready)
  const file = join(home, 'newer.yaml')
  writeFileSync(file, `kind: items\nrepositories: [${project}, ${ready}]\nat: daily\n`)
  const ran = cli.run(['items', 'carry', '--schedule', file], { env: { SYSTEM_SCHEDULE_NOTIFY_COMMAND: 'true' } })
  const reportText = cli.run(['artifact', 'cat', ran.stdout.trim()]).stdout
  // The stub Worker changes nothing, so r-1 ends `succeeded` (not merged), which the Pass counts as not carried to a merge: only the
  // newer-release skip must not add an error, and the Pass must reach r-1 at all.
  assert.doesNotMatch(ran.stderr, /failed|cannot|no Work/, ran.stderr)
  assert.match(reportText, /\| r-1 \|.*\| succeeded \|/, reportText)
  assert.match(ran.stderr, new RegExp(`skipping p-2: ${workId} needs a newer release`))
  const works = JSON.parse(cli.run(['work', 'list', '--json']).stdout) as { item?: string }[]
  assert.ok(
    works.some((w) => w.item === 'r-1'),
    'the Ready Item was carried',
  )
  assert.equal(row(workId), frozenText, 'the stored record is unchanged')
})

test('through a real Host, force lifts the freeze of an Item whose Work a newer release wrote for a Work submit and for an item claim', {
  timeout: 180_000,
}, async () => {
  const claim = async (force?: boolean) => {
    const { client } = await connectMcp({ args: [entryOf(repo), 'mcp'], env: cli.env as Record<string, string>, name: 'newer' })
    try {
      const result = (await client.callTool({ name: 'item.claim', arguments: { repository: project, item: 'p-2', ...(force ? { force } : {}) } })) as {
        isError?: boolean
        content: { text: string }[]
      }
      return { isError: result.isError === true, text: result.content[0]!.text }
    } finally {
      await client.close()
    }
  }
  const refused = await claim()
  assert.equal(refused.isError, true, refused.text)
  assert.match(refused.text, new RegExp(`Work ${workId}.*needs a newer release.*\\(--force\\)`))
  const made = await claim(true)
  assert.equal(made.isError, false, made.text)
  assert.equal((JSON.parse(made.text) as { item: string }).item, 'p-2')
  const submitted = cli.run(['work', 'submit', '--capability', 'repo.write', '--input', task, '--no-run', '--force'])
  assert.equal(submitted.status, 0, submitted.stderr)
  assert.equal(row(workId), frozenText, 'the stored record is unchanged')
  cli.run(['work', 'cancel', submitted.stdout.trim().split('\n')[0]!])
})

test('after the store is readable again the Host resumes the Work that was frozen', { timeout: 180_000 }, async () => {
  await cli.stop()
  const whole = JSON.parse(frozenText) as Record<string, unknown>
  delete whole.futureKey
  writeRow(workId, JSON.stringify(whole))
  writeFileSync(hold, '')
  await cli.start({ env: held })
  await until('the Work to finish', () => (JSON.parse(cli.run(['work', 'show', workId]).stdout) as { state: { status: string } }).state.status === 'succeeded')
  assert.ok(cli.run(['work', 'list']).stdout.includes(workId))
})

test('through a real Host, an unreadable claim row holds its Item and an unreadable item_ids row stops auto-numbering, both rows unchanged', {
  timeout: 180_000,
}, async () => {
  const repo3 = realpathSync(mkdtempSync(join(home, 'project3-')))
  const git = (...args: string[]) => gitIn(repo3, args)
  git('init', '-q', '-b', 'dev')
  writeFileSync(join(repo3, 'README.md'), 'a project\n')
  mkdirSync(join(repo3, '.system', 'items'), { recursive: true })
  const file = (id: string) => ({
    id,
    title: id,
    goal: `Carry out ${id}`,
    anchors: [{ path: 'README.md', excerpt: 'a project' }],
    files: [{ path: 'README.md', why: 'already there' }],
    tests: [],
    entryNone: 'smoke fixture',
    doneWhen: [{ text: 'it runs' }],
  })
  writeFileSync(join(repo3, '.system', 'items', 'p-3.yaml'), stringify(file('p-3')))
  git('add', '.')
  git('commit', '-qm', 'items')
  cli.migrate(repo3)
  const itemIds = () => (JSON.parse(cli.run(['status', '--repo', repo3, '--json']).stdout) as { items: { id: string }[] }).items.map((i) => i.id).sort()
  const call = async (name: string, args: Record<string, unknown>) => {
    const { client } = await connectMcp({ args: [entryOf(repo), 'mcp'], env: cli.env as Record<string, string>, name: 'newer' })
    try {
      const r = (await client.callTool({ name, arguments: args })) as { isError?: boolean; content: { text: string }[] }
      return { isError: r.isError === true, text: r.content[0]!.text }
    } finally {
      await client.close()
    }
  }
  const first = await call('item.new', { repository: repo3, item: { ...file('x'), id: undefined } })
  assert.equal(first.isError, false, first.text) // creates the counter row for this repository
  const firstId = JSON.parse(first.text).id as string
  await cli.stop()
  const open = new DatabaseSync(join(home, 'system', 'state.sqlite'))
  const ids = open.prepare('SELECT key FROM u_system_work_item_ids').all() as { key: string }[]
  assert.equal(ids.length, 1)
  const idsText = JSON.stringify({ n: 'from the future' })
  open.prepare('UPDATE u_system_work_item_ids SET value = ? WHERE key = ?').run(idsText, ids[0]!.key)
  const claimText = JSON.stringify({ repository: 7, item: 'p-3', who: 'newer', at: 'later' })
  open.prepare('INSERT OR REPLACE INTO u_system_work_claims (key, value) VALUES (?, ?)').run(`${repo3}\np-3`, claimText)
  open.close()
  await cli.start({ env: held })
  for (const force of [false, true]) {
    for (const tool of ['item.claim', 'item.release']) {
      const r = await call(tool, { repository: repo3, item: 'p-3', ...(force ? { force } : {}) })
      assert.equal(r.isError, true, r.text)
      assert.match(r.text, /needs a newer release/)
    }
  }
  const status = cli.run(['status', '--repo', repo3, '--item', 'p-3', '--json'])
  assert.equal(status.status, 0, status.stderr)
  assert.match((JSON.parse(status.stdout) as { items: { line: string }[] }).items[0]!.line, /claimed by a newer release/)
  const refused = await call('item.new', { repository: repo3, item: { ...file('x'), id: undefined } })
  assert.equal(refused.isError, true, refused.text)
  assert.match(refused.text, /needs a newer release/)
  assert.deepEqual(itemIds(), ['p-3', firstId].sort(), 'the refused item.new stored nothing')
  const explicit = await call('item.new', { repository: repo3, item: file('p-9') })
  assert.equal(explicit.isError, false, explicit.text)
  assert.ok(itemIds().includes('p-9'))
  await cli.stop()
  const check = new DatabaseSync(join(home, 'system', 'state.sqlite'))
  assert.equal((check.prepare('SELECT value FROM u_system_work_item_ids').get() as { value: string }).value, idsText)
  assert.equal((check.prepare('SELECT value FROM u_system_work_claims WHERE key = ?').get(`${repo3}\np-3`) as { value: string }).value, claimText)
  check.close()
})

test('through a real Host, a command whose commandId row a newer release wrote is refused and its act does not run, the row unchanged', {
  timeout: 180_000,
}, async () => {
  const call = async (name: string, args: Record<string, unknown>) => {
    const { client } = await connectMcp({ args: [entryOf(repo), 'mcp'], env: cli.env as Record<string, string>, name: 'newer' })
    try {
      const r = (await client.callTool({ name, arguments: args })) as { isError?: boolean; content: { text: string }[] }
      return { isError: r.isError === true, text: r.content[0]!.text }
    } finally {
      await client.close()
    }
  }
  await cli.stop()
  const open = new DatabaseSync(join(home, 'system', 'state.sqlite'))
  const rowText = JSON.stringify({ args: 7, result: 'from the future', futureKey: 1 })
  open.prepare('INSERT OR REPLACE INTO u_system_work_commands (key, value) VALUES (?, ?)').run('c-1', rowText)
  open.close()
  await cli.start({ env: held })
  const defect = { subject: 'ms-1', foundBy: 'operator', reason: 'r', guardrail: 'packages/testing/smoke/newer-release.test.ts', commandId: 'c-1' }
  const refused = await call('defect.add', defect)
  assert.equal(refused.isError, true, refused.text)
  assert.match(refused.text, /needs a newer release/)
  await cli.stop()
  const check = new DatabaseSync(join(home, 'system', 'state.sqlite'))
  assert.equal((check.prepare('SELECT value FROM u_system_work_commands WHERE key = ?').get('c-1') as { value: string }).value, rowText)
  check.close()
})

test('a Host starts on a home whose Artifact envelope holds a key it does not know, and doctor --store names the Artifact', { timeout: 180_000 }, async () => {
  await cli.start({ env: held })
  const file = join(home, 'annotated.txt')
  writeFileSync(file, 'a file the next release annotates\n')
  const put = cli.run(['artifact', 'put', file, '--classification', 'public'])
  assert.equal(put.status, 0, put.stdout + put.stderr)
  const id = put.stdout.match(/sha256:[0-9a-f]{64}/)![0]
  await cli.stop()
  const open = new DatabaseSync(join(home, 'system', 'state.sqlite'))
  const table = (open.prepare("SELECT name FROM sqlite_master WHERE name LIKE 'u_system_artifacts%'").get() as { name: string }).name
  const text = (open.prepare(`SELECT value FROM ${table} WHERE key = ?`).get(id) as { value: string }).value
  const future = JSON.parse(text) as { envelope: Record<string, unknown> }
  future.envelope.futureKey = 1
  const written = JSON.stringify(future)
  open.prepare(`UPDATE ${table} SET value = ? WHERE key = ?`).run(written, id)
  open.close()
  await cli.start({ env: held })
  const ran = cli.run(['doctor', '--store'])
  assert.equal(ran.status, 1, ran.stdout + ran.stderr)
  assert.ok(ran.stdout.includes(id), ran.stdout)
  const json = JSON.parse(cli.run(['doctor', '--store', '--json']).stdout) as { unreadable: string[] }
  assert.ok(json.unreadable.includes(id))
  assert.equal(cli.run(['artifact', 'show', id]).status, 0, 'the Artifact still reads')
  assert.equal(cli.run(['work', 'list']).status, 0, 'a Work that does not name it still runs')
  await cli.stop()
  const check = new DatabaseSync(join(home, 'system', 'state.sqlite'))
  assert.equal((check.prepare(`SELECT value FROM ${table} WHERE key = ?`).get(id) as { value: string }).value, written, 'the stored envelope is unchanged')
  check.close()
})
