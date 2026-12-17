/**
 * `items.query` through a real Host (ADR-0033 decisions 3 and 5, Item itemf-6): Items as files, their Works, the totals, and the `stale`
 * flag of a todo Item whose Anchor no longer holds at the integration tip. Called as the MCP tool of the operation, through a real `system mcp`.
 */
import assert from 'node:assert/strict'
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { after, before, test } from 'node:test'
import { stringify } from 'yaml'
import { connectMcp } from '../support/mcp.ts'
import { entryOf, repo, systemCli } from '../support/cli.ts'
import { mergedWork } from '../support/records.ts'
import { gitIn } from '../support/repo.ts'

const cli = systemCli('system-items-query', { SYSTEM_OPERATOR_ID: 'tester' })
const home = cli.home
let project = ''

interface Queried {
  items: { id: string; state: string; stale?: boolean; staleReason?: string[]; works: { id: string; status: string }[]; idleClaim?: boolean }[]
  totals: {
    items: { done: number; doing: number; todo: number; stale: number }
    works: { ended: number; accepted: number; successRate: number | string; costUsd: number | string }
  }
}

async function query(args: Record<string, unknown>): Promise<Queried> {
  const { client } = await connectMcp({ args: [entryOf(repo), 'mcp'], env: cli.env as Record<string, string>, name: 'items-query' })
  try {
    const result = (await client.callTool({ name: 'items.query', arguments: { repository: project, ...args } })) as {
      isError?: boolean
      content: { text: string }[]
    }
    assert.equal(result.isError === true, false, result.content[0]!.text)
    return JSON.parse(result.content[0]!.text) as Queried
  } finally {
    await client.close()
  }
}

const file = (id: string, excerpt: string) =>
  stringify({
    id,
    title: `Item ${id}`,
    goal: `Carry out ${id}.`,
    anchors: [{ path: 'README.md', excerpt }],
    files: [{ path: 'README.md', why: 'the greeting' }],
    tests: [{ path: 'greet.test.ts', name: 'greets' }],
    entryNone: 'a data file',
    doneWhen: [{ text: 'it greets' }],
  })

before(async () => {
  assert.equal(cli.run(['init']).status, 0)
  project = realpathSync(mkdtempSync(join(home, 'repo-')))
  const git = (...args: string[]) => gitIn(project, args)
  git('init', '--quiet', '-b', 'dev')
  writeFileSync(join(project, 'README.md'), 'hello world\nsecond line\n')
  mkdirSync(join(project, '.system', 'items'), { recursive: true })
  writeFileSync(join(project, '.system', 'items', 'q-1.yaml'), file('q-1', 'hello world'))
  writeFileSync(join(project, '.system', 'items', 'q-2.yaml'), file('q-2', 'second line'))
  git('add', '.')
  git('commit', '--quiet', '-m', 'items')
  // The operator migrates the repository (ADR-0049); q-1 has a Work that succeeded (merged); q-2's Anchor is changed on dev afterwards.
  await cli.start()
  cli.migrate(project)
  await cli.stop()
  const db = new DatabaseSync(join(home, 'system', 'state.sqlite'))
  const work = mergedWork('work:q1', { item: { id: 'q-1', repository: project } })
  db.prepare('INSERT OR REPLACE INTO u_system_work_work (key, value) VALUES (?, ?)').run(work.id, JSON.stringify(work))
  db.close()
  writeFileSync(join(project, 'README.md'), 'hello world\nchanged line\n')
  git('commit', '--quiet', '-am', 'change the anchor')
  await cli.start()
})

after(async () => {
  await cli.stop()
  rmSync(home, { recursive: true, force: true })
})

test('itemf-6: items.query counts one Item done and one stale, and gives the success rate of the Works', async () => {
  const result = await query({})
  assert.deepEqual(result.totals.items, { done: 1, doing: 0, todo: 1, stale: 1 })
  assert.equal(result.totals.works.ended, 1)
  assert.equal(result.totals.works.accepted, 1)
  assert.equal(result.totals.works.successRate, 1)
  const q1 = result.items.find((i) => i.id === 'q-1')!
  const q2 = result.items.find((i) => i.id === 'q-2')!
  assert.equal(q1.state, 'done')
  assert.deepEqual(
    q1.works.map((w) => w.id),
    ['work:q1'],
  )
  assert.equal(q2.state, 'todo')
  assert.equal(q2.stale, true)
  assert.match(q2.staleReason!.join(' '), /second line/)
  assert.equal(q1.stale, undefined, 'a done Item is not stale')
})

test('itemf-6: items.query filters by state, and `status` shows the stale flag', async () => {
  const todo = await query({ state: 'todo' })
  assert.deepEqual(
    todo.items.map((i) => i.id),
    ['q-2'],
  )
  const status = cli.run(['status', '--repo', project])
  assert.match(status.stdout, /q-2.*todo.*stale/)
  assert.doesNotMatch(status.stdout, /q-1.*stale/)
})

test('through a real Host, status flags the todo Item whose Anchor no longer holds and no other', () => {
  const other = realpathSync(mkdtempSync(join(home, 'repo-')))
  const git = (...args: string[]) => gitIn(other, args)
  git('init', '--quiet', '-b', 'dev')
  writeFileSync(join(other, 'README.md'), 'hello world\nsecond line\n')
  mkdirSync(join(other, '.system', 'items'), { recursive: true })
  writeFileSync(join(other, '.system', 'items', 'h-1.yaml'), file('h-1', 'hello world'))
  writeFileSync(join(other, '.system', 'items', 'h-2.yaml'), file('h-2', 'gone line'))
  git('add', '.')
  git('commit', '--quiet', '-m', 'items')
  cli.migrate(other)
  const status = cli.run(['status', '--repo', other])
  assert.match(status.stdout, /h-2.*todo.*stale.*gone line/)
  assert.doesNotMatch(status.stdout, /h-1.*stale/)
})

test('through a real Host, status lists every Item of the store and names a file at the tip that is not YAML', () => {
  const other = realpathSync(mkdtempSync(join(home, 'repo-')))
  const git = (...args: string[]) => gitIn(other, args)
  git('init', '--quiet', '-b', 'dev')
  writeFileSync(join(other, 'README.md'), 'hello world\nsecond line\n')
  mkdirSync(join(other, '.system', 'items'), { recursive: true })
  for (const id of ['b-1', 'b-2', 'b-3']) writeFileSync(join(other, '.system', 'items', `${id}.yaml`), file(id, 'hello world'))
  git('add', '.')
  git('commit', '--quiet', '-m', 'items')
  cli.migrate(other)
  writeFileSync(join(other, '.system', 'items', 'bad-1.yaml'), 'id: bad-1\ntitle: [unclosed\n')
  git('add', '.')
  git('commit', '--quiet', '-m', 'a file that is not YAML')
  const status = cli.run(['status', '--repo', other])
  for (const id of ['b-1', 'b-2', 'b-3']) assert.match(status.stdout + status.stderr, new RegExp(id))
  assert.match(status.stdout + status.stderr, /\.system\/items\/bad-1\.yaml/)
})

test('through a real Host, status against an unreachable origin fetches once within the window and says the fetch failed each time', async () => {
  const bin = mkdtempSync(join(home, 'git-trace-'))
  const trace = join(bin, 'trace.json')
  const realPath = process.env.PATH
  writeFileSync(join(bin, 'git'), `#!/bin/sh\nPATH='${realPath}' GIT_TRACE2_EVENT='${trace}' exec git "$@"\n`)
  chmodSync(join(bin, 'git'), 0o755)
  writeFileSync(trace, '')

  const tracedCli = systemCli('system-items-query-fetch', { SYSTEM_OPERATOR_ID: 'tester', PATH: `${bin}:${realPath}` })
  const repoDir = realpathSync(mkdtempSync(join(tracedCli.home, 'repo-')))
  const bareDir = join(tracedCli.home, 'origin.git')
  try {
    assert.equal(tracedCli.run(['init']).status, 0)
    await tracedCli.start()

    const git = (...args: string[]) => gitIn(repoDir, args)
    git('init', '--quiet', '-b', 'dev')
    writeFileSync(join(repoDir, 'README.md'), 'hello world\n')
    mkdirSync(join(repoDir, '.system', 'items'), { recursive: true })
    writeFileSync(join(repoDir, '.system', 'items', 'u-1.yaml'), file('u-1', 'hello world'))
    git('add', '.')
    git('commit', '--quiet', '-m', 'items')

    gitIn(tracedCli.home, ['init', '--bare', '--quiet', '-b', 'dev', bareDir])
    git('remote', 'add', 'origin', bareDir)
    git('push', '--quiet', 'origin', 'dev')
    git('fetch', '--quiet', 'origin', 'dev')
    rmSync(bareDir, { recursive: true, force: true })

    writeFileSync(trace, '')
    const first = tracedCli.run(['status', '--repo', repoDir, '--json'])
    assert.equal(first.status, 0, first.stderr)
    const firstJson = JSON.parse(first.stdout) as { notes: string[] }
    assert.ok(firstJson.notes.some((n) => n.includes('fetch failed')))

    const second = tracedCli.run(['status', '--repo', repoDir, '--json'])
    assert.equal(second.status, 0, second.stderr)
    const secondJson = JSON.parse(second.stdout) as { notes: string[] }
    assert.ok(secondJson.notes.some((n) => n.includes('fetch failed')))

    const fetches = readFileSync(trace, 'utf8')
      .split('\n')
      .filter(Boolean)
      .map((line) => JSON.parse(line) as { event: string; name?: string })
      .filter((e) => e.event === 'cmd_name' && e.name === 'fetch')
    assert.equal(fetches.length, 1)
  } finally {
    await tracedCli.stop()
    rmSync(bin, { recursive: true, force: true })
    rmSync(tracedCli.home, { recursive: true, force: true })
  }
})

test('through a real Host, status flags stale the Item that task.new refuses for a deleted file, with the same problem text', async () => {
  const other = realpathSync(mkdtempSync(join(home, 'repo-')))
  const git = (...args: string[]) => gitIn(other, args)
  git('init', '--quiet', '-b', 'dev')
  writeFileSync(join(other, 'README.md'), 'hello world\n')
  writeFileSync(join(other, 'old.ts'), 'export {}\n')
  mkdirSync(join(other, '.system', 'items'), { recursive: true })
  const gone = stringify({
    id: 'g-1',
    title: 'Item g-1',
    goal: 'Carry out g-1.',
    anchors: [{ path: 'README.md', excerpt: 'hello world' }],
    files: [{ path: 'old.ts', why: 'it is edited' }],
    tests: [{ path: 'greet.test.ts', name: 'greets' }],
    entryNone: 'a data file',
    doneWhen: [{ text: 'it greets' }],
  })
  writeFileSync(join(other, '.system', 'items', 'g-1.yaml'), gone)
  git('add', '.')
  git('commit', '--quiet', '-m', 'items')
  git('rm', '--quiet', 'old.ts')
  git('commit', '--quiet', '-m', 'delete old.ts')
  cli.migrate(other)
  const status = cli.run(['status', '--repo', other])
  assert.match(status.stdout, /g-1.*todo.*stale.*path `old\.ts` is missing/)
  const queried = await (async () => {
    const saved = project
    project = other
    try {
      return await query({ state: 'todo' })
    } finally {
      project = saved
    }
  })()
  assert.equal(queried.items[0]!.stale, true)
  const refused = cli.run(['task', 'new', '--text', 'do g-1', '--repo', other, '--ref', 'dev', '--item', 'g-1'])
  assert.notEqual(refused.status, 0)
  for (const problem of queried.items[0]!.staleReason!) assert.ok(refused.stderr.includes(problem), `${problem} in ${refused.stderr}`)
})
