/** itemstore (ADR-0049): the `items` table of `system_work`, its versions, the migration marker, and a repository without its marker (no Items; `.system/items/` is read only by `items migrate`). */
import assert from 'node:assert/strict'
import { rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { DomainFacility, defineDomain, domainTable } from '@deepseek-ai/dsh-storage-domain'
import { readStored } from '@system/artifacts/contract'
import { z } from 'zod'
import { claimSchema, workRecordSchema } from '../src/record.ts'
import { Artifacts } from '@system/artifacts'
import { memoryBlobStore, memoryRecordTable, memoryWorkTable } from '../../testing/support/memory.ts'
import { git, makeRepo } from '../../testing/support/repo.ts'
import { readStatus } from '../src/gate.ts'
import { Capabilities } from '../src/registry.ts'
import { directTask } from '../src/workflow.ts'
import { WorkService, specStore } from '../src/index.ts'
import { registerRecordKinds } from '../src/operator-records.ts'
import { projectStatus } from '../src/project-status.ts'
import { ItemStore, type ItemsTable } from '../src/item-store.ts'
import { ITEM_KIND, itemSchema } from '../src/item.ts'
import { GIT_TREE_KIND, TASK_KIND, gitTreeSchema, taskSchema } from '../src/kinds.ts'
import { identityOf, repositoryKey } from '../src/repo-identity.ts'

/** A DSH domain facility over an in-memory unit holding `tables` as raw documents. */
async function openOver(domain: Parameters<DomainFacility['open']>[0], tables: Record<string, Record<string, unknown>>) {
  const unit = {
    loadAll: async () => ({ tables, global: null }),
    putRecord: async () => {},
    deleteRecord: async () => {},
    deleteRecords: async () => {},
    close: async () => {},
  }
  const ctx = {
    storage: { backend: { get: () => ({ kv: { open: async () => unit } }) } },
    emit: () => {},
    logger: { warn() {}, error() {} },
  }
  return new DomainFacility(ctx as never, { backend: 'memory' }).open(domain)
}

test('itemstore: the previous release opens a store that has the items table (a revert)', async () => {
  // `system_work` at the previous release: the same version, with no `items` table.
  const previous = defineDomain({
    name: 'system_work',
    version: 1,
    tables: {
      work: domainTable(readStored(workRecordSchema)),
      claims: domainTable(readStored(claimSchema)),
      item_ids: domainTable(readStored(z.object({ n: z.number() }).strict())),
      commands: domainTable(readStored(z.object({ args: z.string(), result: z.unknown() }).strict())),
    },
  })
  const domain = await openOver(previous, {
    item_ids: { r: { n: 3 } },
    items: { 'r\ni-1': { artifact: 'sha256:aa', versions: ['sha256:aa'] }, r: { marker: { commit: 'abc', items: 1 } } },
  })
  assert.equal((domain.table('item_ids') as never as { get(k: string): { n: number } }).get('r').n, 3)
})

// ---- the store over a real repository (temporary, with a bare origin) ----
const caller = { type: 'human', operatorId: 'tan' } as const
const yamlOf = (id: string, title: string): string =>
  [
    `id: ${id}`,
    `title: ${title}`,
    `goal: Carry out ${id}`,
    'anchors:',
    '  - path: src/a.ts',
    '    excerpt: export const a = 1',
    'files: []',
    'tests: []',
    'entryNone: unit only',
    'doneWhen: []',
    '',
  ].join('\n')
const fileOf = (id: string, title: string) => ({
  id,
  title,
  goal: `Carry out ${id}`,
  anchors: [{ path: 'src/a.ts', excerpt: 'export const a = 1' }],
  files: [],
  tests: [],
  entryNone: 'unit only',
  doneWhen: [],
})

/** An in-memory `items` table; `failMarker` makes the write of a marker row fail, as a crash before it would. */
function memoryItems() {
  const rows = new Map<string, never>()
  const state = { failMarker: false }
  const table: ItemsTable = {
    get: (key) => rows.get(key),
    put: async (key, value) => {
      if (state.failMarker && 'marker' in value) throw new Error('stopped before the marker')
      rows.set(key, value as never)
    },
    delete: async (key) => rows.delete(key),
    keys: () => rows.keys(),
    unreadable: () => false,
    unreadableKeys: () => [],
  }
  return { table, rows, state }
}

function setup(files: Record<string, string> = { 'src/a.ts': 'export const a = 1\n', '.system/items/a-1.yaml': yamlOf('a-1', 'First') }) {
  const seed = makeRepo({ branch: 'dev', remote: true, files })
  const dir = seed.clone('local').dir
  const artifacts = new Artifacts(memoryRecordTable(), memoryBlobStore())
  artifacts.registerKind({ ...TASK_KIND, content: taskSchema })
  artifacts.registerKind({ ...GIT_TREE_KIND, content: gitTreeSchema })
  artifacts.registerKind({ ...ITEM_KIND, content: itemSchema })
  registerRecordKinds(artifacts)
  const items = memoryItems()
  const counter = new Map<string, { n: number }>()
  const storage = {
    table: { ...memoryWorkTable(), newer: () => [] },
    specs: specStore(artifacts, []),
    itemIds: { get: (k: string) => counter.get(k), put: async (k: string, v: { n: number }) => void counter.set(k, v), unreadable: () => false },
    items: items.table,
  }
  const capabilities = new Capabilities()
  const service = new WorkService(capabilities, artifacts, storage as never)
  const store = new ItemStore(items.table, artifacts)
  return { dir, service, capabilities, store, artifacts, items, cleanup: seed.cleanup }
}

test('itemstore: item.update appends a version and keeps the earlier Artifact readable', async () => {
  const s = setup()
  try {
    await s.service.migrateItems(s.dir, caller)
    const made = await s.service.writeItem(s.dir, fileOf('a-2', 'Second'), 'new', { caller })
    const updated = await s.service.writeItem(s.dir, fileOf('a-2', 'Second, renamed'), 'update', { caller, base: made.artifact })
    assert.notEqual(updated.artifact, made.artifact)
    const history = await s.service.itemHistory(s.dir, 'a-2')
    assert.deepEqual(
      history.versions.map((v) => [v.artifact, v.current, v.producer.ref]),
      [
        [made.artifact, false, 'tan'],
        [updated.artifact, true, 'tan'],
      ],
    )
    assert.equal(s.artifacts.content<{ title: string }>(made.artifact!, 'item')?.title, 'Second', 'the earlier version is still readable')
    assert.match((await s.service.showItem(s.dir, 'a-2')).yaml, /title: Second, renamed/)
    // equal content adds no version
    await s.service.writeItem(s.dir, fileOf('a-2', 'Second, renamed'), 'update', { caller })
    assert.equal((await s.service.itemHistory(s.dir, 'a-2')).versions.length, 2)
    // nothing was written into the checkout
    assert.equal(git(s.dir, 'status', '--porcelain').trim(), '')
  } finally {
    s.cleanup()
  }
})

test('itemstore: item.update with a stale base is refused and the row keeps the newer version', async () => {
  const s = setup()
  try {
    await s.service.migrateItems(s.dir, caller)
    const first = await s.service.writeItem(s.dir, fileOf('a-2', 'Second'), 'new', { caller })
    const newer = await s.service.writeItem(s.dir, fileOf('a-2', 'Second, by someone else'), 'update', { caller, base: first.artifact })
    await assert.rejects(
      s.service.writeItem(s.dir, fileOf('a-2', 'Second, mine'), 'update', { caller, base: first.artifact }),
      (e: Error) => e.message.includes(newer.artifact!) && e.message.includes(first.artifact!),
    )
    const history = await s.service.itemHistory(s.dir, 'a-2')
    assert.equal(history.versions.at(-1)!.artifact, newer.artifact, 'the row keeps the newer version')
    assert.equal(history.versions.length, 2)
    // a repository that is not migrated cannot check a base
    const plain = setup()
    try {
      await assert.rejects(plain.service.writeItem(plain.dir, fileOf('a-1', 'First'), 'update', { caller, base: first.artifact }), /not migrated/)
    } finally {
      plain.cleanup()
    }
  } finally {
    s.cleanup()
  }
})

test('itemstore: a migration stopped before its marker leaves the repository with no Items, and a rerun completes it', async () => {
  const s = setup({ 'src/a.ts': 'export const a = 1\n', '.system/items/a-1.yaml': yamlOf('a-1', 'First'), '.system/items/a-2.yaml': yamlOf('a-2', 'Second') })
  try {
    s.items.state.failMarker = true
    await assert.rejects(s.service.migrateItems(s.dir, caller), /stopped before the marker/)
    assert.equal(s.items.rows.size, 2, 'the rows are there, the marker is not')
    // no marker: no Items, whatever rows an interrupted run left, and the note says to migrate
    const before = await readStatus(s.dir, { items: s.store })
    assert.equal(before.source, undefined)
    assert.deepEqual(before.items, [])
    assert.match(before.notes![0]!, /system items migrate/)
    s.items.state.failMarker = false
    const done = await s.service.migrateItems(s.dir, caller)
    assert.deepEqual([done.items, done.stored, done.already], [2, 0, false], 'the rows were stored; the rerun only adds the marker')
    const after = await readStatus(s.dir, { items: s.store })
    assert.equal(after.source, 'store')
    assert.deepEqual(
      after.items.map((i) => i.id),
      ['a-1', 'a-2'],
    )
    assert.equal((await s.service.migrateItems(s.dir, caller)).already, true)
  } finally {
    s.cleanup()
  }
})

test('itemstore: a migration interrupted at tip A and rerun at tip B, where one Item changed and one was removed, matches tip B and leaves no ghost Item', async () => {
  const s = setup({
    'src/a.ts': 'export const a = 1\n',
    '.system/items/a-1.yaml': yamlOf('a-1', 'First'),
    '.system/items/a-2.yaml': yamlOf('a-2', 'Second'),
    '.system/items/a-3.yaml': yamlOf('a-3', 'Third'),
  })
  try {
    s.items.state.failMarker = true
    await assert.rejects(s.service.migrateItems(s.dir, caller), /stopped before the marker/)
    s.items.state.failMarker = false
    const first = new Map([...s.items.rows].map(([k, v]) => [k, (v as { artifact?: string }).artifact]))
    // the tip moves to B: a-2 changed, a-3 removed
    writeFileSync(join(s.dir, '.system/items/a-2.yaml'), yamlOf('a-2', 'Second, changed'))
    rmSync(join(s.dir, '.system/items/a-3.yaml'))
    git(s.dir, 'add', '-A')
    git(s.dir, 'commit', '-q', '-m', 'tip B')
    git(s.dir, 'push', '-q', 'origin', 'HEAD:dev')
    const done = await s.service.migrateItems(s.dir, caller)
    assert.equal(done.items, 2)
    const after = await readStatus(s.dir, { items: s.store })
    assert.equal(after.source, 'store')
    assert.deepEqual(
      after.items.map((i) => i.id),
      ['a-1', 'a-2'],
      'no ghost a-3',
    )
    assert.equal(after.itemFiles?.get('a-2')?.title, 'Second, changed')
    // the Artifacts written at tip A stay readable
    for (const artifact of first.values()) if (artifact) assert.ok(s.artifacts.content(artifact, 'item'), `${artifact} is still readable`)
  } finally {
    s.cleanup()
  }
})

test('itemstore: item.new on a repository with neither marker nor .system/items/ writes the marker (0 Items, the tip) and stores the Item', async () => {
  const s = setup({ 'src/a.ts': 'export const a = 1\n' })
  try {
    const tip = git(s.dir, 'rev-parse', 'dev')
    assert.deepEqual((await readStatus(s.dir, { items: s.store })).items, [])
    const made = await s.service.writeItem(s.dir, fileOf('a-1', 'First'), 'new', { caller })
    assert.ok(made.artifact)
    assert.deepEqual([s.store.marker(identityOf(s.dir, 'origin'))?.commit, s.store.marker(identityOf(s.dir, 'origin'))?.items], [tip, 0])
    const status = await readStatus(s.dir, { items: s.store })
    assert.equal(status.source, 'store')
    assert.deepEqual(
      status.items.map((i) => i.id),
      ['a-1'],
    )
    assert.equal(git(s.dir, 'status', '--porcelain').trim(), '', 'nothing is written into the checkout')
  } finally {
    s.cleanup()
  }
})

test('itemstore: item.new and item.update on a repository whose tip has .system/items/ are refused naming system items migrate, and write nothing', async () => {
  const s = setup()
  try {
    for (const mode of ['new', 'update'] as const)
      await assert.rejects(s.service.writeItem(s.dir, fileOf('a-2', 'Second'), mode, { caller }), /system items migrate/)
    assert.equal(s.items.rows.size, 0, 'no marker and no row')
    assert.equal(git(s.dir, 'status', '--porcelain').trim(), '')
  } finally {
    s.cleanup()
  }
})

test('itemstore: items migrate of a repository whose tip has no .system/items/ writes the marker with 0 Items', async () => {
  const s = setup({ 'src/a.ts': 'export const a = 1\n' })
  try {
    const done = await s.service.migrateItems(s.dir, caller)
    assert.deepEqual([done.items, done.stored, done.already], [0, 0, false])
    assert.equal((await readStatus(s.dir, { items: s.store })).source, 'store')
    assert.equal((await s.service.migrateItems(s.dir, caller)).already, true)
  } finally {
    s.cleanup()
  }
})

test('repositoryKey is the origin URL without reading .system/repository.yaml', () => {
  // the file names another remote; the key no longer reads it (ADR-0052 decision 2)
  const seed = makeRepo({ branch: 'dev', remote: true, files: { 'a.txt': 'a\n', '.system/repository.yaml': 'remote: upstream\n' } })
  try {
    const dir = seed.clone('local').dir
    git(dir, 'remote', 'add', 'upstream', 'file:///elsewhere/upstream.git')
    assert.equal(repositoryKey(dir), `id:${git(dir, 'config', '--get', 'remote.origin.url')}`)
  } finally {
    seed.cleanup()
  }
})

test('unattended selection: status reads structured fields, not markers in titles, and a stale or unconfirmed Task creates no Batch branch', async (t) => {
  const s = setup({ 'src/a.ts': 'export const a = 1\n' })
  t.after(s.cleanup)
  const file = { ...fileOf('a-1', 'A (workflow: misleading) - title'), files: [{ path: 'src/a.ts', why: 'edit' }] }
  const a = (await s.service.writeItem(s.dir, file, 'new', { caller })).artifact!
  await s.service.operatorRecords.add('confirmation', { subject: a, note: 'checked A' }, caller)
  const status = () =>
    projectStatus(s.dir, {
      records: [],
      read: (path) => readStatus(path, { items: s.store }),
      confirmed: (id) => s.service.operatorRecords.all('confirmation').some((c) => c.subject === id),
    })
  const selected = (await status()).items[0]!
  assert.deepEqual(selected.selection, { artifact: a, workflow: 'develop', paths: ['src/a.ts'] })
  assert.equal(selected.awaitsConfirmation, undefined)
  const b = (await s.service.writeItem(s.dir, { ...file, branch: 'm/changed', workflow: 'brainstorm' }, 'update', { caller, base: a })).artifact!
  const changed = (await status()).items[0]!
  assert.deepEqual(changed.selection, { artifact: b, workflow: 'brainstorm', paths: ['src/a.ts'] })
  assert.equal(changed.awaitsConfirmation, true)
  const task = (expected: string) => s.service.newTask('', s.dir, undefined, caller, [], file.id, undefined, expected)
  await assert.rejects(task(a), /changed/)
  await assert.rejects(task(b), /confirmation/)
  assert.equal(git(s.dir, 'ls-remote', '--heads', 'origin', 'refs/heads/m/changed'), '')
})

test('unattended selection: submit rechecks the Task pin, current row and confirmation in the lane; a receipt survives later edits', async (t) => {
  const s = setup({ 'src/a.ts': 'export const a = 1\n' })
  t.after(s.cleanup)
  const { service, capabilities } = s
  capabilities.registerWorker({ ref: 'test', capabilities: ['implement'], run: async () => assert.fail('admission must not run a Worker') })
  const spec = directTask(['implement'], true, capabilities.available())
  const host = await service.startHost(s.dir)
  t.after(() => host.close())
  const lane = host.exclusive.bind(host)
  const a = (await s.service.writeItem(s.dir, fileOf('a-1', 'A'), 'new', { caller, lane })).artifact!
  const confirm = (subject: string) => service.operatorRecords.add('confirmation', { subject, note: 'checked' }, caller)
  await confirm(a)
  const task = (expected?: string) => service.newTask('', s.dir, undefined, caller, [], 'a-1', undefined, expected)
  const first = { spec, caller, source: { kind: 'direct-task' as const }, input: (await task(a)).task, expectedItemArtifact: a }
  // Deterministically edit after the Gate reads A, before submit enters the commit lane.
  const deciding = host.gate.deciding.bind(host.gate)
  let b!: string
  host.gate.deciding = async (...args) => {
    const decide = await deciding(...args)
    host.gate.deciding = deciding
    b = (await s.service.writeItem(s.dir, fileOf('a-1', 'B'), 'update', { caller, lane, base: a })).artifact!
    return decide
  }
  await assert.rejects(host.submit(first), /changed/)
  const second = { ...first, input: (await task()).task, expectedItemArtifact: b }
  await assert.rejects(host.submit({ ...second, force: true }), /confirmation/)
  await confirm(b)
  await assert.rejects(host.submit({ ...first, expectedItemArtifact: b }), /Task/)
  assert.deepEqual(host.view.list(), [])
  const options = { commandId: 'selected-b' }
  const work = await host.submit(second, options)
  await s.service.writeItem(s.dir, fileOf('a-1', 'C'), 'update', { caller, lane, base: b })
  assert.equal((await host.submit(second, options)).id, work.id)
  assert.equal(host.view.list().length, 1)
})
