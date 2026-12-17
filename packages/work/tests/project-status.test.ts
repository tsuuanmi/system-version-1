/** ProjectStatus: one read of `.system/items/`; cyclic once per read, release holds only for `released:` dependencies of this repository. */
import assert from 'node:assert/strict'
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { test } from 'node:test'
import { makeRepo } from '../../testing/support/repo.ts'
import type { WorkRecord } from '../src/record.ts'
import { mergedWork } from '../../testing/support/records.ts'
import { itemsQuery } from '../src/items-query.ts'
import { projectStatus } from '../src/project-status.ts'
import { anchorProblemsOfFiles } from '../src/tip-anchors.ts'
import { cyclic, type Item } from '../src/item.ts'
import { storedItems } from './stored-items.ts'

const REPO = '/repo/a'
const OTHER = '/repo/b'
const merged = (workId: string, item: string, repository: string, mergeCommit: string): WorkRecord =>
  mergedWork(workId, { item: { id: item, repository }, at: '2026-11-30T00:00:00.000Z', mergeCommit })
/** A read of the tip as `.system/items/` gives it: typed Items (`done` is derived from Works, never stored). */
const status = (items: Array<Pick<Item, 'id' | 'title'> & Partial<Pick<Item, 'after' | 'released'>>>) => async () => ({
  repository: REPO,
  commit: 'c0ffee'.repeat(2),
  ref: 'dev',
  note: 'read dev',
  aim: [],
  problems: [],
  items: items.map((i) => ({ ...i, done: false })),
})

test('items.query counts Works from the inclusive instant even when since uses a different offset', async () => {
  const read = status([{ id: 'a-1', title: 'First' }])
  const records = [merged('work:1', 'a-1', REPO, '1'.repeat(40))]
  const at = await itemsQuery(REPO, { records, read, since: '2026-11-30T07:00:00+07:00' })
  assert.equal(at.totals.works.accepted, 1)
  const after = await itemsQuery(REPO, { records, read, since: '2026-11-29T17:00:00.001-07:00' })
  assert.deepEqual(after.items[0]!.works, [])
})

test('a released dependency checks the latest Work by admission instant, not timestamp text', async () => {
  const read = status([
    { id: 'a-1', title: 'First' },
    { id: 'a-2', title: 'Second', released: ['a-1'] },
  ])
  const released = '1'.repeat(40)
  const first = merged('work:old', 'a-1', REPO, released)
  first.events[0]!.at = '2026-11-30T07:00:00+07:00' // midnight UTC, the same instant in another offset
  const latest = mergedWork('work:new', { item: { id: 'a-1', repository: REPO }, at: '2026-11-30T01:00:00Z', mergeCommit: '2'.repeat(40) })
  const result = await projectStatus(REPO, { records: [latest, first], read, releaseHolds: async (_, commit) => commit === released })
  assert.equal(result.readyCount, 0)
  assert.match(result.items[0]!.line, /not yet released; last work:new/)
})

test('a read with many blocked Items computes cyclic once', async () => {
  const items = [{ id: 'a-0', title: 'First' }]
  for (let i = 0; i < 30; i++) items.push({ id: `b-${i}`, title: `Blocked ${i}`, after: ['a-0'] } as never)
  let calls = 0
  const result = await projectStatus(REPO, {
    records: [],
    read: status(items),
    cyclic: (items) => {
      calls += 1
      return cyclic(items)
    },
  })
  assert.equal(result.items.filter((i) => i.blocked).length, 30)
  assert.equal(calls, 1)
  assert.equal(result.readyCount, 1)
  assert.deepEqual(result.notes, ['read dev'])
})

test('release holds are asked only for the released: dependencies of this repository, once per read, and a true is remembered', async () => {
  const text = [
    { id: 'a-1', title: 'First' },
    { id: 'a-2', title: 'Second', released: ['a-1'] },
    { id: 'a-3', title: 'Third' },
    { id: 'a-4', title: 'Fourth' },
  ]
  const records = [merged('work:1', 'a-1', REPO, '1'.repeat(40)), merged('work:2', 'a-3', REPO, '3'.repeat(40)), merged('work:3', 'a-1', OTHER, '4'.repeat(40))]
  const asked: string[] = []
  const releaseHolds = async (repository: string, commit: string) => {
    asked.push(`${repository}:${commit[0]}`)
    return true
  }
  const first = await projectStatus(REPO, { records, read: status(text), releaseHolds })
  assert.deepEqual(asked, [`${REPO}:1`], 'not a-3, not the other repository, not a Work no Item waits for')
  assert.equal(first.items.find((i) => i.id === 'a-2')!.blocked, undefined)
  await projectStatus(REPO, { records, read: status(text), releaseHolds })
  assert.equal(asked.length, 1, 'a true answer is remembered by the process')
  const unknown = async (repository: string, commit: string) => {
    asked.push(`u:${repository}:${commit[0]}`)
    return undefined
  }
  await projectStatus(REPO, { records, read: status(text), releaseHolds: unknown })
  await projectStatus(REPO, { records, read: status(text), releaseHolds: unknown })
  assert.equal(asked.filter((a) => a.startsWith('u:')).length, 2, 'an unknown answer is never remembered')
})

test('itemf-6: a Claim with no Work for more than the idle days is flagged, a young one is not, and nothing is ended', async () => {
  const text = [
    { id: 'a-1', title: 'Old claim' },
    { id: 'a-2', title: 'Young claim' },
  ]
  const now = Date.now()
  const claim = (item: string, ageDays: number) => ({ repository: REPO, item, who: 'tan', at: new Date(now - ageDays * 86_400_000).toISOString() })
  const result = await projectStatus(REPO, { records: [], claims: [claim('a-1', 30), claim('a-2', 1)], read: status(text) })
  const [old, young] = result.items
  assert.equal(old!.idleClaim, true)
  assert.match(old!.line, /claim idle/)
  assert.equal(old!.state, 'doing')
  assert.equal(young!.idleClaim, undefined)
})

test('a frozen Work shows its Item as doing with the Work ID and one note, and no new key', async () => {
  const items = [
    { id: 'a-1', title: 'First' },
    { id: 'a-2', title: 'Second' },
  ]
  const newer = [
    { id: 'work:frozen', kind: 'dropped-keys' as const, details: 'x', item: { id: 'a-1', repository: REPO } },
    { id: 'work:blind', kind: 'unreadable' as const, details: 'y' },
  ]
  const before = await projectStatus(REPO, { records: [], read: status(items) })
  const result = await projectStatus(REPO, { records: [], read: status(items), newer })
  const first = result.items.find((i) => i.id === 'a-1')!
  assert.equal(first.state, 'doing')
  assert.equal(first.workId, 'work:frozen')
  assert.match(first.line, /doing: work:frozen needs a newer release$/)
  assert.equal(first.blocked, undefined)
  assert.deepEqual(Object.keys(first).sort(), Object.keys(before.items[0]!).concat('workId').sort())
  assert.equal(result.items.find((i) => i.id === 'a-2')!.state, 'todo')
  assert.deepEqual(result.notes, ['read dev', 'work:frozen needs a newer release', 'work:blind needs a newer release'])
  assert.equal(result.readyCount, 1)
  const doing = await projectStatus(REPO, { records: [], read: status(items), newer, filter: { state: 'doing' } })
  assert.deepEqual(
    doing.items.map((i) => i.id),
    ['a-1'],
  )
})

const anchored = (id: string, path: string, excerpt: string) =>
  [
    `id: ${id}`,
    `title: T ${id}`,
    `goal: Do ${id}`,
    'anchors:',
    `  - path: ${path}`,
    `    excerpt: ${excerpt}`,
    'files: []',
    'tests: []',
    'entryNone: none',
    'doneWhen: []',
    '',
  ].join('\n')

/** The git processes `projectStatus` starts for `count` todo Items with Anchors (one stale), from git's trace2 `start` events, and the stale ids. */
async function anchorProcesses(count: number): Promise<{ starts: number; stale: string[] }> {
  const files: Record<string, string> = { 'src/a.ts': 'export const a = 1\n' }
  for (let i = 1; i <= count; i++)
    files[`.system/items/i-${i}.yaml`] = anchored(`i-${i}`, i === 1 ? 'src/a.ts' : `src/f${i}.ts`, i === 1 ? 'export const a = 2' : `const f${i} = 1`)
  for (let i = 2; i <= count; i++) files[`src/f${i}.ts`] = `const f${i} = 1\n`
  const r = makeRepo({ branch: 'dev', files })
  const stored = storedItems()
  await stored.migrate(r.dir)
  const bin = mkdtempSync(join(tmpdir(), 'system-trace-'))
  const trace = join(bin, 'trace.json')
  const realPath = process.env.PATH
  writeFileSync(join(bin, 'git'), `#!/bin/sh\nPATH='${realPath}' GIT_TRACE2_EVENT='${trace}' exec git "$@"\n`)
  chmodSync(join(bin, 'git'), 0o755)
  writeFileSync(trace, '')
  process.env.PATH = `${bin}:${realPath}`
  try {
    const result = await projectStatus(r.dir, { records: [], read: stored.read })
    const starts = readFileSync(trace, 'utf8')
      .split('\n')
      .filter(Boolean)
      .map((line) => JSON.parse(line) as { event: string })
      .filter((e) => e.event === 'start').length
    return { starts, stale: result.items.filter((i) => i.stale).map((i) => i.id) }
  } finally {
    process.env.PATH = realPath
    rmSync(bin, { recursive: true, force: true })
    rmSync(dirname(r.dir), { recursive: true, force: true })
  }
}

test('status starts the same number of git processes for the Anchors of 3 todo Items as for 30', async () => {
  const few = await anchorProcesses(3)
  const many = await anchorProcesses(30)
  assert.deepEqual(few.stale, ['i-1'])
  assert.deepEqual(many.stale, ['i-1'])
  assert.equal(many.starts, few.starts)
})

const filed = (id: string, anchorPath: string, files: { path: string; new?: boolean }[]) =>
  [
    `id: ${id}`,
    `title: T ${id}`,
    `goal: Do ${id}`,
    'anchors:',
    `  - path: ${anchorPath}`,
    '    excerpt: const a = 1',
    'files:',
    ...files.flatMap((f) => [`  - path: ${f.path}`, '    why: w', ...(f.new ? ['    new: true'] : [])]),
    'tests: []',
    'entryNone: none',
    'doneWhen: []',
    '',
  ].join('\n')

test('a todo Item whose files[] names a path missing at the tip is stale, with the reason task.new gives', async () => {
  const r = makeRepo({
    branch: 'dev',
    files: {
      'src/a.ts': 'const a = 1\n',
      '.system/items/i-1.yaml': filed('i-1', 'src/a.ts', [{ path: 'src/gone.ts' }]),
      '.system/items/i-2.yaml': filed('i-2', 'src/a.ts', [{ path: 'src/a.ts' }, { path: 'src/created.ts', new: true }]),
    },
  })
  const stored = storedItems()
  await stored.migrate(r.dir)
  try {
    const result = await projectStatus(r.dir, { records: [], read: stored.read })
    assert.deepEqual(
      result.items.filter((i) => i.stale).map((i) => i.id),
      ['i-1'],
    )
    assert.deepEqual(result.items.find((i) => i.id === 'i-1')!.staleReason, ['path `src/gone.ts` is missing (mark it new: true for a file to create)'])
  } finally {
    rmSync(dirname(r.dir), { recursive: true, force: true })
  }
})

test('the stale check lists the tip once and reads a path two Items anchor once', async () => {
  const names = Array.from({ length: 10 }, (_, i) => ({ path: `src/f${i}.ts` }))
  const files: Record<string, string> = {
    'src/a.ts': 'const a = 1\n',
    '.system/items/i-1.yaml': filed('i-1', 'src/a.ts', names.slice(0, 5)),
    '.system/items/i-2.yaml': filed('i-2', 'src/a.ts', names.slice(5)),
  }
  for (const n of names) files[n.path] = 'x\n'
  const r = makeRepo({ branch: 'dev', files })
  const stored = storedItems()
  await stored.migrate(r.dir)
  try {
    const trees: string[] = []
    const reads: string[][] = []
    const readers = {
      listTree: async (repo: string, rev: string) => {
        trees.push(rev)
        return (await import('@system/git')).listTree(repo, rev)
      },
      readManyAt: async (repo: string, rev: string, paths: string[]) => {
        reads.push(paths)
        return (await import('@system/git')).readManyAt(repo, rev, paths)
      },
    }
    const result = await projectStatus(r.dir, { records: [], readers, read: stored.read })
    assert.equal(result.items.filter((i) => i.stale).length, 0)
    assert.equal(trees.length, 1)
    assert.equal(reads.length, 1)
    assert.equal(reads[0]!.filter((p) => p === 'src/a.ts').length, 1)
    assert.ok(!reads[0]!.includes('src/f0.ts'), 'a files[] path is known from the listing, not read')
    assert.deepEqual(await anchorProblemsOfFiles(r.dir, 'HEAD', [], readers), [])
  } finally {
    rmSync(dirname(r.dir), { recursive: true, force: true })
  }
})
