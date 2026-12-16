import assert from 'node:assert/strict'
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { test } from 'node:test'
import { itemFileAnchorProblems } from '../src/anchors.ts'
import { ItemFinishedError, WorkError } from '../src/errors.ts'
import { ItemGate, readStatus, readTipItemFiles, type ClaimTable } from '../src/gate.ts'
import type { Item, ItemFile } from '../src/item.ts'
import type { Claim, WorkRecord } from '../src/record.ts'
import { addWorktree, captureTree, isAncestor } from '@system/git'
import { git as sh, makeRepo } from '../../testing/support/repo.ts'
import { mergedWork, workRecord } from '../../testing/support/records.ts'

/** The gate over a fake reader of `.system/items/` and a fake record list: no git repository anywhere. */
const REPO = '/repo'
const caller = (operatorId: string) => ({ type: 'agent', operatorId }) as const
type Spec = Pick<Item, 'id' | 'title'> & Partial<Pick<Item, 'after' | 'released'>>
/** A read of the tip: what `readStatus` gives for a repository with `.system/items/`, built from typed Items. */
const reading = (specs: Spec[]) => {
  const itemFiles = new Map<string, ItemFile>()
  const items: Item[] = specs.map((s) => {
    itemFiles.set(s.id, { ...s, goal: `Do ${s.id}`, anchors: [], files: [], tests: [], entryNone: 'unit only', doneWhen: [] })
    return { ...s, done: false }
  })
  return { repository: REPO, commit: 'c0ffee'.repeat(2), ref: 'dev', note: 'read dev', aim: [], items, problems: [], itemFiles }
}
const SPECS: Spec[] = [
  { id: 'a-1', title: 'Done' },
  { id: 'a-2', title: 'Ready', after: ['a-1'] },
  { id: 'a-3', title: 'Blocked', after: ['a-2'] },
  { id: 'a-4', title: 'Loop', after: ['a-5'] },
  { id: 'a-5', title: 'Loop', after: ['a-4'] },
]
const MERGED_AT = '2026-11-30T00:00:00.000Z'

function memoryClaims(): ClaimTable {
  const rows = new Map<string, Claim>()
  return {
    get: (key) => rows.get(key),
    put: async (key, value) => {
      rows.set(key, value)
    },
    delete: async (key) => rows.delete(key),
    keys: () => rows.keys(),
  }
}

function setup(specs: Spec[] | Error = SPECS, done: string[] = ['a-1']) {
  const records: WorkRecord[] = done.map((id) => mergedWork(`work:done-${id}`, { item: { id, repository: REPO }, at: MERGED_AT }))
  const reads: string[] = []
  const gate = new ItemGate({
    records: () => records,
    claims: memoryClaims(),
    readStatus: async (path) => {
      reads.push(path)
      if (specs instanceof Error) throw specs
      return reading(specs)
    },
  })
  /** A running Work for an Item, as its record is after one dispatch. */
  const running = (
    item: string,
    id = `work:${records.length + 1}`,
    build = (b: ReturnType<typeof workRecord>) => b.dispatch('task', { account: 'fake/claude' }),
  ): WorkRecord => {
    const record = build(workRecord(id, { at: '2026-11-09T00:00:00.000Z', item: { id: item, repository: REPO } })).build()
    records.push(record)
    return record
  }
  const decide = async (item: string, force?: boolean) => (await gate.deciding({ id: item, repository: REPO }, force))?.({ id: item, repository: REPO })
  return { gate, records, reads, running, decide }
}

test('gate: a Ready Item is decided with its note; the note opens with its line', async () => {
  const { decide } = setup()
  const decision = await decide('a-2')
  assert.match(decision!.note, /^\[ \] a-2 Ready - todo: nobody\n/)
})

test('gate: a Blocked Item is refused naming what blocks it, a cycle says so; force goes on', async () => {
  const { decide } = setup()
  await assert.rejects(
    decide('a-3'),
    (error: Error) => error instanceof WorkError && /Item a-3 is blocked by a-2; to run it on purpose, give force \(--force\)$/.test(error.message),
  )
  await assert.rejects(decide('a-4'), /blocked: cycle/)
  assert.ok(await decide('a-3', true))
})

test('gate: a busy Work whose last dispatch is a verifier names its Worker Account, not the verifier', async () => {
  const { decide, running } = setup()
  const work = running('a-2', 'work:v', (b) =>
    b.dispatch('task', { account: 'fake/claude' }).observe('task').dispatch('check', { account: 'verifier/checks', executor: 'verifier' }),
  )
  await assert.rejects(
    decide('a-2'),
    (error: Error) => error.message === `Item a-2 already has Work ${work.id} (running, fake/claude); to run another on purpose, give force (--force)`,
  )
})

test('gate: an Item with a running or held Work is busy: refused naming the Work and its Account, unless force', async () => {
  const { decide, running } = setup()
  const work = running('a-2')
  await assert.rejects(
    decide('a-2'),
    (error: Error) => error.message === `Item a-2 already has Work ${work.id} (running, fake/claude); to run another on purpose, give force (--force)`,
  )
  assert.ok(await decide('a-2', true))
  assert.ok(await decide('a-1'), 'another Item is not affected')
})

test('gate: unreadable Items refuse an Item, naming the repository; force goes on, without a line in the note', async () => {
  const { decide } = setup(new Error('not a git repository'))
  await assert.rejects(
    decide('a-2'),
    (error: Error) => error.message === `Items of ${REPO} could not be read: not a git repository; to go on without it, give force`,
  )
  assert.match((await decide('a-2', true))!.note, /not in STATUS\.md/)
})

test('gate: an Item with no version in the store is refused, unless force', async () => {
  const { decide } = setup()
  await assert.rejects(
    decide('a-9'),
    (error: Error) => error.message === `Item a-9 has no version in the Host's store for ${REPO}; to go on without it, give force`,
  )
  assert.ok(await decide('a-9', true))
})

test('gate: a Task that names no Item, or an Item without a repository, is not read or checked', async () => {
  const { gate, reads } = setup()
  assert.equal(await gate.deciding(undefined), undefined)
  assert.ok(await gate.deciding({ id: 'a-3' }))
  assert.deepEqual(reads, [])
})

test('gate: with force the STATUS.md is still read once for the note; the read happens before, not while, the decision', async () => {
  const { gate, reads } = setup()
  const decide = await gate.deciding({ id: 'a-2', repository: REPO }, true)
  assert.deepEqual(reads, [REPO])
  decide!({ id: 'a-2', repository: REPO })
  decide!({ id: 'a-3', repository: REPO })
  assert.deepEqual(reads, [REPO], 'deciding reads nothing')
})

test('gate: a claim is refused for another session unless force, for a busy Item always; a Work takes it over', async () => {
  const { gate, running, decide } = setup()
  const first = await gate.claim(REPO, 'a-2', caller('session-a'))
  assert.equal(first.who, 'session-a')
  assert.deepEqual(gate.claims(), [first])
  const again = await gate.claim(REPO, 'a-2', caller('session-a'))
  await assert.rejects(
    gate.claim(REPO, 'a-2', caller('session-b')),
    (error: Error) => error.message === `Item a-2 is claimed by session-a since ${again.at}; to take it over on purpose, give force (--force)`,
  )
  assert.equal((await gate.claim(REPO, 'a-2', caller('session-b'), true)).who, 'session-b')
  const decision = await decide('a-2')
  await decision!.taken()
  assert.deepEqual(gate.claims(), [])
  const work = running('a-2')
  await assert.rejects(
    gate.claim(REPO, 'a-2', caller('session-a'), true),
    (error: Error) => error.message === `Item a-2 already has Work ${work.id} (running, fake/claude)`,
  )
})

test("gate: a claim may carry who scheduled/<name>; any other who is refused; a session's claim is not the Pass's", async () => {
  const { gate } = setup()
  assert.equal((await gate.claim(REPO, 'a-2', caller('session-a'), false, 'scheduled/daily')).who, 'scheduled/daily')
  await assert.rejects(gate.claim(REPO, 'a-2', caller('session-a'), false, 'session-b'), /who must be scheduled\/<name>, not session-b/)
  await assert.rejects(gate.claim(REPO, 'a-2', caller('session-a')), /claimed by scheduled\/daily/)
})

test('gate: item.claim needs readable Items with a version of the Item in the store; force goes on and names the repository as it is', async () => {
  const { gate } = setup()
  assert.equal(await gate.claimTarget(REPO, 'a-2'), REPO)
  await assert.rejects(gate.claimTarget(REPO, 'a-9'), /Item a-9 has no version in the Host.s store/)
  assert.equal(await gate.claimTarget('/elsewhere', 'a-9', true), REPO, 'force: the top level of a readable repository')
  const gone = setup(new Error('boom'))
  await assert.rejects(gone.gate.claimTarget('/x', 'a-2'), /Items of \/x could not be read: boom; to go on without it, give force/)
  assert.equal(await gone.gate.claimTarget('/x', 'a-2', true), '/x')
})

test('gate: a git error of several lines is one line in the refusal (git adds "Stopping at filesystem boundary" in the Sandbox)', async () => {
  const gone = setup(
    new Error(
      'git rev-parse in /x failed: fatal: not a git repository (or any parent up to mount point /)\nStopping at filesystem boundary (GIT_DISCOVERY_ACROSS_FILESYSTEM not set).\n',
    ),
  )
  await assert.rejects(
    gone.gate.claimTarget('/x', 'a-2'),
    (error: Error) => !error.message.includes('\n') && /could not be read: git rev-parse .* not set\)\.; to go on without it, give force$/.test(error.message),
  )
})

test('gate: task.new refuses a Blocked Item with its own wording, and does not mind busy; force goes on', async () => {
  const { gate, running } = setup()
  running('a-2')
  await gate.checkTask('a-2', REPO)
  await assert.rejects(gate.checkTask('a-3', REPO), (error: Error) => error.message === 'Item a-3 is blocked by a-2; to store its Task on purpose, give force')
  await gate.checkTask('a-3', REPO, true)
  await gate.checkTask(undefined, REPO)
})

test('relmark-1: gate refuses task.new and work.submit for an Item waiting on an unreleased Item, unless force, and allows it once released', async () => {
  const mergeCommit = 'b'.repeat(40)
  const specs: Spec[] = [
    { id: 'a-1', title: 'First' },
    { id: 'a-2', title: 'Second', released: ['a-1'] },
  ]
  const records: WorkRecord[] = [mergedWork('work:a1', { item: { id: 'a-1', repository: REPO }, at: '2026-11-30T00:00:00.000Z', mergeCommit })]
  // A Host runs one release for its whole life (a release restarts it), so each answer of releaseHolds is fixed per Host.
  const hostOn = (isReleased: boolean) =>
    new ItemGate({
      records: () => records,
      claims: memoryClaims(),
      readStatus: async () => reading(specs),
      releaseHolds: async (_repo, commit) => commit === mergeCommit && isReleased,
    })
  let gate = hostOn(false)
  const decide = async (item: string, force?: boolean) => (await gate.deciding({ id: item, repository: REPO }, force))?.({ id: item, repository: REPO })

  await assert.rejects(
    gate.checkTask('a-2', REPO),
    (error: Error) => error.message === 'Item a-2 is blocked until released: a-1; to store its Task on purpose, give force',
  )
  await assert.rejects(
    decide('a-2'),
    (error: Error) => error instanceof WorkError && error.message === 'Item a-2 is blocked until released: a-1; to run it on purpose, give force (--force)',
  )
  await gate.checkTask('a-2', REPO, true)
  assert.ok(await decide('a-2', true))

  gate = hostOn(true) // the Host that runs the release holding a-1
  await gate.checkTask('a-2', REPO)
  assert.match((await decide('a-2'))!.note, /^\[ \] a-2 Second - todo: nobody\n/)
})

test('batch-1: an Item whose Work merged into a Batch branch is released once a released integration commit has that branch as an ancestor', async () => {
  const r = makeRepo({ files: { 'a.txt': 'one\n' } })
  const wt = join(r.root, 'wt')
  try {
    const dev = sh(r.dir, 'rev-parse', 'HEAD')
    sh(r.dir, 'switch', '-q', '-c', 'm/x')
    writeFileSync(join(r.dir, 'b.txt'), 'two\n')
    sh(r.dir, 'add', '.')
    sh(r.dir, 'commit', '-qm', 'a-1 work')
    const mergeCommit = sh(r.dir, 'rev-parse', 'HEAD')
    sh(r.dir, 'switch', '-q', '--detach', dev)
    await addWorktree(r.dir, wt, dev)
    sh(wt, 'merge', '--no-commit', '--no-ff', 'm/x')
    const integration = (await captureTree(r.dir, wt, dev, 'integrate m/x')).commit
    const specs: Spec[] = [
      { id: 'a-1', title: 'First' },
      { id: 'a-2', title: 'Second', released: ['a-1'] },
    ]
    const records: WorkRecord[] = [mergedWork('work:a1', { item: { id: 'a-1', repository: REPO }, at: '2026-11-30T00:00:00.000Z', mergeCommit })]
    const gate = new ItemGate({
      records: () => records,
      claims: memoryClaims(),
      readStatus: async () => reading(specs),
      releaseHolds: (_repo, commit) => isAncestor(r.dir, commit, integration),
    })
    await gate.checkTask('a-2', REPO)
  } finally {
    rmSync(r.root, { recursive: true, force: true })
  }
})

test('itemid-1: task.new refuses an Item whose earlier Work merged, naming the Work; force, another repository Work and an unmerged Work are not refused', async () => {
  const { gate, records } = setup()
  records.push(mergedWork('work:m1', { item: { id: 'a-2', repository: REPO }, at: '2026-11-30T00:00:00.000Z' }))
  records.push(mergedWork('work:o1', { item: { id: 'a-3', repository: '/other' }, at: '2026-11-30T00:00:00.000Z' }))
  await assert.rejects(
    gate.checkTask('a-2', REPO),
    (error: Error) =>
      error instanceof ItemFinishedError &&
      error.work === 'work:m1' &&
      error.item === 'a-2' &&
      /Item a-2 already finished in Work work:m1 \(merged\); to follow it up on purpose, give force/.test(error.message),
  )
  await gate.checkTask('a-2', REPO, true)
  await gate.checkTask('a-3', REPO)
})

const itemYaml = (id: string) =>
  [`id: ${id}`, `title: T ${id}`, `goal: Do ${id}`, 'anchors: []', 'files: []', 'tests: []', 'entryNone: none', 'doneWhen: []', ''].join('\n')

/** How many git processes the read of the Item files (`system items migrate`) starts for a repository of `count` Item files, counted from git's own trace2 events (`start`). */
async function gitProcessesFor(count: number): Promise<number> {
  const files: Record<string, string> = {}
  for (let i = 1; i <= count; i++) files[`.system/items/i-${i}.yaml`] = itemYaml(`i-${i}`)
  const r = makeRepo({ branch: 'dev', files })
  const bin = mkdtempSync(join(tmpdir(), 'system-trace-'))
  const trace = join(bin, 'trace.json')
  const realPath = process.env.PATH
  writeFileSync(join(bin, 'git'), `#!/bin/sh\nPATH='${realPath}' GIT_TRACE2_EVENT='${trace}' exec git "$@"\n`)
  chmodSync(join(bin, 'git'), 0o755)
  writeFileSync(trace, '')
  process.env.PATH = `${bin}:${realPath}`
  try {
    const st = await readTipItemFiles(r.dir, sh(r.dir, 'rev-parse', 'dev'))
    assert.equal(st.items.length, count)
    return readFileSync(trace, 'utf8')
      .split('\n')
      .filter(Boolean)
      .map((line) => JSON.parse(line) as { event: string })
      .filter((e) => e.event === 'start').length
  } finally {
    process.env.PATH = realPath
    rmSync(bin, { recursive: true, force: true })
    rmSync(dirname(r.dir), { recursive: true, force: true })
  }
}

test('reading the Item files to migrate starts the same number of git processes for 3 Item files as for 30', async () => {
  const few = await gitProcessesFor(3)
  const many = await gitProcessesFor(30)
  assert.ok(few > 0)
  assert.equal(many, few)
})

function countGitFetches(tracePath: string): number {
  return readFileSync(tracePath, 'utf8')
    .split('\n')
    .filter(Boolean)
    .map((line) => JSON.parse(line) as { event: string; name?: string })
    .filter((e) => e.event === 'cmd_name' && e.name === 'fetch').length
}

test('concurrent readStatus calls start one git fetch and a read after a failed fetch starts none', async () => {
  const bin = mkdtempSync(join(tmpdir(), 'system-fetch-trace-'))
  const trace = join(bin, 'trace.json')
  const realPath = process.env.PATH
  writeFileSync(join(bin, 'git'), `#!/bin/sh\nPATH='${realPath}' GIT_TRACE2_EVENT='${trace}' exec git "$@"\n`)
  chmodSync(join(bin, 'git'), 0o755)
  writeFileSync(trace, '')
  process.env.PATH = `${bin}:${realPath}`

  const r1 = makeRepo({ branch: 'dev', files: { '.system/items/i-1.yaml': itemYaml('i-1') } })
  const bare1 = join(r1.root, 'origin.git')
  const r2 = makeRepo({ branch: 'dev', files: { '.system/items/i-2.yaml': itemYaml('i-2') } })
  const bare2 = join(r2.root, 'origin.git')

  try {
    sh(r1.root, 'init', '--bare', '--quiet', '-b', 'dev', bare1)
    sh(r1.dir, 'remote', 'add', 'origin', bare1)
    sh(r1.dir, 'push', '--quiet', 'origin', 'dev')
    sh(r1.dir, 'fetch', '--quiet', 'origin', 'dev')

    writeFileSync(trace, '')
    const concurrent = await Promise.all([readStatus(r1.dir), readStatus(r1.dir), readStatus(r1.dir)])
    for (const st of concurrent) {
      assert.match(st.note, /^read origin\/dev /)
    }
    assert.equal(countGitFetches(trace), 1)

    sh(r2.root, 'init', '--bare', '--quiet', '-b', 'dev', bare2)
    sh(r2.dir, 'remote', 'add', 'origin', bare2)
    sh(r2.dir, 'push', '--quiet', 'origin', 'dev')
    sh(r2.dir, 'fetch', '--quiet', 'origin', 'dev')
    rmSync(bare2, { recursive: true, force: true })

    writeFileSync(trace, '')
    const first = await readStatus(r2.dir)
    assert.match(first.note, /fetch failed \(/)
    assert.equal(countGitFetches(trace), 1)

    const second = await readStatus(r2.dir)
    assert.match(second.note, /fetch failed \(/)
    assert.equal(second.note, first.note)
    assert.equal(countGitFetches(trace), 1)

    const forced = await readStatus(r2.dir, { fetchAfterMs: 0 })
    assert.match(forced.note, /fetch failed \(/)
    assert.equal(countGitFetches(trace), 2)
  } finally {
    process.env.PATH = realPath
    rmSync(bin, { recursive: true, force: true })
    rmSync(r1.root, { recursive: true, force: true })
    rmSync(r2.root, { recursive: true, force: true })
  }
})

test('itemf-2: the migration reads .system/items/ when present, names bad files by path, keeps markers, and checks itemFileAnchorProblems', async () => {
  const r = makeRepo({
    branch: 'dev',
    files: {
      'src/a.ts': 'export const a = 1\n',
      '.system/items/it-1.yaml': [
        'id: it-1',
        'title: First',
        'goal: Do it-1',
        'anchors:',
        '  - path: src/a.ts',
        '    excerpt: export const a = 1',
        'files:',
        '  - path: src/a.ts',
        '    why: edit',
        '  - path: src/new.ts',
        '    why: create',
        '    new: true',
        'tests:',
        '  - path: tests/a.test.ts',
        '    name: a',
        'entryNone: unit only',
        'doneWhen:',
        '  - text: passes',
        'after: [it-0]',
        'released: [it-0]',
        'intent: 0123456789ab',
        'workflow: develop',
        'branch: m/items',
        '',
      ].join('\n'),
      '.system/items/wrong-name.yaml': [
        'id: it-2',
        'title: Mismatched',
        'goal: Do it-2',
        'anchors:',
        '  - path: src/a.ts',
        '    excerpt: export const a = 1',
        'files: []',
        'tests: []',
        'entryNone: none',
        'doneWhen: []',
        '',
      ].join('\n'),
      '.system/items/bad-1.yaml': 'id: bad-1\ntitle: [unclosed\n',
    },
  })
  try {
    const st = await readTipItemFiles(r.dir, sh(r.dir, 'rev-parse', 'dev'))
    assert.equal(st.items.length, 1)
    assert.deepEqual(st.items[0], {
      id: 'it-1',
      title: 'First',
      done: false,
      after: ['it-0'],
      released: ['it-0'],
      intent: '0123456789ab',
      workflow: 'develop',
      branch: 'm/items',
    })
    assert.ok(st.problems.some((p) => p.startsWith('.system/items/bad-1.yaml:')))
    assert.ok(st.problems.some((p) => p.startsWith('.system/items/wrong-name.yaml: file name does not match id it-2')))
    assert.ok(st.problems.some((p) => p.startsWith('.system/items/it-1.yaml: Item it-1 comes after unknown id it-0')))

    const itemFile = st.itemFiles?.get('it-1')
    assert.ok(itemFile)
    const files = new Map<string, string | undefined>([
      ['src/a.ts', 'export const a = 1\n'],
      ['src/new.ts', undefined],
    ])
    assert.deepEqual(
      itemFileAnchorProblems(itemFile, (p) => files.get(p), ['tests/']),
      [],
    )
    assert.deepEqual(
      itemFileAnchorProblems({ ...itemFile, files: [{ path: 'src/missing.ts', new: false }] }, (p) => files.get(p), ['tests/']),
      ['path `src/missing.ts` is missing (mark it new: true for a file to create)'],
    )
  } finally {
    rmSync(r.root, { recursive: true, force: true })
  }
})

test('YAML-only reads: an absent .system/items/ is no Items and no problem, and STATUS.md is ignored', async () => {
  const absent = (statusMd?: string) => makeRepo({ branch: 'dev', files: statusMd === undefined ? { 'README.md': 'x\n' } : { 'STATUS.md': statusMd } }).dir
  for (const statusMd of [undefined, '# S\nAim: A.\n- [ ] s-1 Valid line\n', '- [ ] not a valid line ((\n']) {
    const read = await readStatus(absent(statusMd))
    assert.deepEqual([read.items, read.problems, read.notes], [[], [], []])
  }
  // Admission, claim and task refuse an Item the store has no version of; force goes on.
  const dir = absent('# S\n- [ ] s-1 Valid line\n')
  const gate = new ItemGate({ records: () => [] })
  const none = /Item s-1 has no version in the Host's store for .*; to go on without it, give force$/
  await assert.rejects(gate.claimTarget(dir, 's-1'), none)
  await assert.rejects(gate.checkTask('s-1', dir), none)
  const decide = await gate.deciding({ id: 's-1', repository: dir })
  assert.throws(() => decide!({ id: 's-1', repository: dir }), none)
  assert.equal(await gate.claimTarget(dir, 's-1', true), dir)
  // A tracked .gitkeep is a valid empty list; STATUS.md beside Item YAML is ignored.
  const kept = makeRepo({ branch: 'dev', files: { '.system/items/.gitkeep': '', 'STATUS.md': '- [ ] bad ((\n' } }).dir
  const tip = (dir: string) => sh(dir, 'rev-parse', 'dev')
  const empty = await readTipItemFiles(kept, tip(kept))
  assert.deepEqual([empty.items, empty.problems], [[], []])
  const withYaml = makeRepo({ branch: 'dev', files: { '.system/items/i-1.yaml': 'not: an item\n', 'STATUS.md': '- [ ] s-1 Valid line\n' } }).dir
  const parsed = await readTipItemFiles(withYaml, tip(withYaml))
  assert.deepEqual(parsed.items, [])
  assert.equal(parsed.problems.length, 1)
  assert.match(parsed.problems[0]!, /^\.system\/items\/i-1\.yaml:/)
  // and the status of that repository does not read the file: it says to migrate
  const status = await readStatus(withYaml)
  assert.deepEqual([status.items, status.problems], [[], []])
  assert.match(status.notes![0]!, /system items migrate/)
})

test('an Item with a Work a newer release wrote is busy', async () => {
  const newer = [{ id: 'work:frozen', kind: 'dropped-keys' as const, details: 'keys this release does not know: x', item: { id: 'a-2', repository: REPO } }]
  const done = [mergedWork('work:done-a-1', { item: { id: 'a-1', repository: REPO }, at: MERGED_AT })]
  const gate = new ItemGate({ records: () => done, claims: memoryClaims(), readStatus: async () => reading(SPECS), newer: () => newer })
  const decide = await gate.deciding({ id: 'a-2', repository: REPO })
  assert.throws(() => decide!({ id: 'a-2', repository: REPO }), /work:frozen.*needs a newer release/)
  assert.throws(() => decide!({ id: 'a-2', repository: REPO }), WorkError)
  // `claim` refuses too, and an Item the frozen Work does not name is free
  await assert.rejects(gate.claim(REPO, 'a-2', caller('s')), /work:frozen.*needs a newer release/)
  const other = await gate.deciding({ id: 'a-3', repository: REPO }, true)
  assert.ok(other!({ id: 'a-3', repository: REPO }))
  assert.ok(await gate.claim(REPO, 'a-3', caller('s')))
})

test('force lifts the newer-release freeze in deciding and in claim, and without force both refuse naming force', async () => {
  const newer = [{ id: 'work:frozen', kind: 'dropped-keys' as const, details: 'keys this release does not know: x', item: { id: 'a-2', repository: REPO } }]
  const gate = new ItemGate({ records: () => [], claims: memoryClaims(), readStatus: async () => reading(SPECS), newer: () => newer })
  const refused = await gate.deciding({ id: 'a-2', repository: REPO })
  assert.throws(() => refused!({ id: 'a-2', repository: REPO }), /work:frozen.*\(--force\)/)
  await assert.rejects(gate.claim(REPO, 'a-2', caller('s')), /work:frozen.*to claim it on purpose, give force \(--force\)/)
  const lifted = await gate.deciding({ id: 'a-2', repository: REPO }, true)
  assert.ok(lifted!({ id: 'a-2', repository: REPO }))
  const claim = await gate.claim(REPO, 'a-2', caller('s'), true)
  assert.equal(claim.item, 'a-2')
  // another caller's claim without force is still refused
  await assert.rejects(gate.claim(REPO, 'a-2', caller('t')), /to claim it on purpose/)
  // with force the other checks still run: another caller's claim needs its own force
  assert.ok(await gate.claim(REPO, 'a-3', caller('s')))
  await assert.rejects(gate.claim(REPO, 'a-3', caller('t')), /to take it over on purpose/)
})
