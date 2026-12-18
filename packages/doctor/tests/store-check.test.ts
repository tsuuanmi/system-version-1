import assert from 'node:assert/strict'
import { test } from 'node:test'
import { z } from 'zod'
import { Context } from '@deepseek-ai/cordis'
import { DomainFacility } from '@deepseek-ai/dsh-storage-domain'
import * as artifactsRow from '@system/artifacts'
import type { WorkRecord } from '@system/work'
import { fold } from '@system/work/contract'
import { memoryArtifacts, memoryWorkTable } from '../../testing/support/memory.ts'
import { checkStore, formatStoreReport } from '../src/store-check.ts'
import * as doctorRow from '../src/index.ts'

const operator = { type: 'operator', ref: 'tester' } as const
const NOTE = { kind: 'note', schemaVersion: 1, content: z.object({ text: z.string() }).strict() }
const GONE = `sha256:${'0'.repeat(64)}`

const record = (id: string, extra: object[] = []): WorkRecord => ({
  id,
  events: [
    { type: 'admitted', seq: 0, at: 'now', caller: { type: 'human', operatorId: 'tester' }, specId: GONE, source: { kind: 'direct-task' } },
    ...extra,
  ] as WorkRecord['events'],
  state: {} as WorkRecord['state'],
})

test('an event naming an Artifact that is not stored is reported with its Work ID', async () => {
  const { artifacts } = memoryArtifacts(NOTE)
  const spec = await artifacts.put({ kind: 'note', schemaVersion: 1, content: { text: 'spec' }, classification: 'public', producer: operator })
  const works = memoryWorkTable()
  const first = record('work:one')
  first.events[0] = { ...first.events[0]!, specId: spec.id } as never
  works.rows.set('work:one', first)
  works.rows.set('work:two', record('work:two', [{ type: 'terminal', seq: 1, at: 'now', outcome: 'succeeded', reason: 'ok', results: { change: GONE } }]))
  const report = await checkStore({ works, artifacts })
  assert.equal(report.ok, false)
  assert.equal(report.works, 2)
  assert.deepEqual(
    report.problems.filter((p) => p.includes('work:one')),
    [],
  )
  assert.ok(
    report.problems.some((p) => p.includes('work:two') && p.includes(GONE) && /not stored/.test(p)),
    report.problems.join('\n'),
  )
  assert.match(formatStoreReport(report), /problem: Work work:two: .*not stored/)
})

test('the store walk checks Artifact IDs named only by a caller, a prompt or a verifier', async () => {
  const { artifacts } = memoryArtifacts(NOTE)
  const { id } = await artifacts.put({ kind: 'note', schemaVersion: 1, content: { text: 'stored' }, classification: 'public', producer: operator })
  const base = `sha256:${'1'.repeat(64)}`
  const goal = `sha256:${'2'.repeat(64)}`
  const criteria = `sha256:${'3'.repeat(64)}`
  const works = memoryWorkTable()
  const events: WorkRecord['events'] = [
    { type: 'admitted', seq: 0, at: 'now', caller: { type: 'orchestrator', operatorId: 'tester', goal }, specId: id, source: { kind: 'direct-task' } },
    {
      type: 'observed',
      seq: 1,
      at: 'now',
      stepId: 'write',
      attemptId: 'a',
      status: 'succeeded',
      outputs: { change: id },
      usage: { state: 'unknown' },
      prompt: GONE,
    },
    { type: 'verified', seq: 2, at: 'now', stepId: 'verify', attemptId: 'b', subject: id, criteria, verdict: 'fail', reason: 'conflict', base },
    { type: 'verified', seq: 3, at: 'now', stepId: 'verify', attemptId: 'c', subject: id, criteria: 'named', verdict: 'pass', reason: 'ok' },
  ]
  works.rows.set('work:audit', { id: 'work:audit', events, state: fold(['write', 'verify'], events) })
  const report = await checkStore({ works, artifacts })
  assert.deepEqual(report.problems, [
    `Work work:audit: Artifact ${goal} (event 0 (admitted) caller goal) is not stored`,
    `Work work:audit: Artifact ${GONE} (event 1 (observed) prompt) is not stored`,
    `Work work:audit: Artifact ${criteria} (event 2 (verified) criteria) is not stored`,
    `Work work:audit: Artifact ${base} (event 2 (verified) base) is not stored`,
  ])
  assert.equal(report.ok, false)
})

test('the store walk checks merge evidence named only in effect details', async () => {
  const { artifacts } = memoryArtifacts(NOTE)
  const { id } = await artifacts.put({ kind: 'note', schemaVersion: 1, content: { text: 'stored' }, classification: 'public', producer: operator })
  const works = memoryWorkTable()
  const base = `sha256:${'1'.repeat(64)}`
  const work = record('work:publish', [
    { type: 'effect-observed', seq: 1, state: 'failed', rejected: 'conflict', detail: { base } },
    { type: 'effect-observed', seq: 2, state: 'applied', detail: { verdicts: `${id},${GONE}`, checkedOn: 'abc123' } },
  ])
  work.events[0] = { ...work.events[0]!, specId: id } as never
  works.rows.set(work.id, work)
  const report = await checkStore({ works, artifacts })
  assert.deepEqual(report.problems, [
    `Work work:publish: Artifact ${base} (event 1 (effect-observed) base) is not stored`,
    `Work work:publish: Artifact ${GONE} (event 2 (effect-observed) verdict 1) is not stored`,
  ])
})

test('a blob whose bytes are gone, and an inline Artifact whose ID is not its hash, are reported', async () => {
  const { artifacts, records, blobs } = memoryArtifacts(NOTE)
  const file = await artifacts.putBytes({
    kind: 'file',
    schemaVersion: 1,
    data: Buffer.from('bytes'),
    mediaType: 'text/plain',
    classification: 'public',
    producer: operator,
  })
  const note = await artifacts.put({ kind: 'note', schemaVersion: 1, content: { text: 'hello' }, classification: 'public', producer: operator })
  const clean = await checkStore({ works: memoryWorkTable(), artifacts })
  assert.deepEqual([clean.ok, clean.artifacts, clean.blobs, clean.bytes], [true, 2, 1, 5])
  blobs.objects.clear()
  const stored = records.rows.get(note.id)!
  records.rows.set(note.id, { ...stored, envelope: { ...stored.envelope, content: { text: 'changed' } } })
  const report = await checkStore({ works: memoryWorkTable(), artifacts })
  assert.equal(report.problems.length, 2, report.problems.join('\n'))
  assert.ok(report.problems.some((p) => p.includes(file.id)))
  assert.ok(report.problems.some((p) => p.includes(note.id) && /hash/.test(p)))
})

test('a failed Artifact lookup is not evidence that a Work’s Artifact is missing', async (t) => {
  const { artifacts } = memoryArtifacts(NOTE)
  const { id } = await artifacts.put({ kind: 'note', schemaVersion: 1, content: { text: 'stored' }, classification: 'public', producer: operator })
  const work = record('work:lookup')
  work.events[0] = { ...work.events[0]!, specId: id } as never
  const works = memoryWorkTable(new Map([[work.id, work]]))
  t.mock.method(artifacts, 'get', () => {
    throw new Error('read failed')
  })
  const report = await checkStore({ works, artifacts })
  assert.equal(report.ok, false)
  assert.equal(report.artifacts, 1)
  assert.deepEqual(report.problems, [`Work work:lookup: Artifact ${id} (event 0 (admitted) spec) could not be read: read failed`])
})

test('a Work record that does not read is reported and the walk goes on', async () => {
  const { artifacts } = memoryArtifacts(NOTE)
  const works = memoryWorkTable()
  works.rows.set('work:ok', record('work:ok'))
  const bad = {
    keys: () => ['work:bad', 'work:ok'][Symbol.iterator](),
    get: (key: string) => {
      if (key === 'work:bad') throw new Error('invalid record')
      return works.get(key)
    },
  }
  const report = await checkStore({ works: bad, artifacts })
  assert.equal(report.works, 2)
  assert.ok(report.problems.some((p) => p.includes('work:bad') && p.includes('invalid record')))
})

test('a Work a newer release wrote is named by ID in `unreadable`, and the rest is still walked', async () => {
  const { artifacts } = memoryArtifacts(NOTE)
  const works = memoryWorkTable()
  works.rows.set('work:ok', record('work:ok'))
  const report = await checkStore({ works, artifacts, newer: [{ id: 'work:new', kind: 'unreadable', details: 'events.1.type' }] })
  assert.equal(report.ok, false)
  assert.equal(report.works, 2)
  assert.deepEqual(report.unreadable, ['work:new'])
  assert.ok(report.problems.some((p) => p.includes('work:new') && p.includes('newer release')))
  const clean = await checkStore({ works: memoryWorkTable(), artifacts })
  assert.deepEqual([clean.ok, clean.unreadable], [true, []])
})

test('the store walk counts mixed-release hydrated Artifacts and reads only the available blobs', async (t) => {
  const { artifacts, records, blobs } = memoryArtifacts()
  const file = { kind: 'file', schemaVersion: 1, mediaType: 'text/plain', classification: 'public', producer: operator } as const
  const frozen = await artifacts.putBytes({ ...file, data: Buffer.from('old') })
  const unreadable = await artifacts.putBytes({ ...file, data: Buffer.from('not readable') })
  const healthy = await artifacts.putBytes({ ...file, data: Buffer.from('good') })
  const raw = {
    ...Object.fromEntries(records.rows),
    [frozen.id]: { ...records.rows.get(frozen.id)!, future: true },
    [unreadable.id]: { ...records.rows.get(unreadable.id)!, envelope: { ...unreadable, kind: 7 } },
  }
  // Real DSH hydration and Artifacts row; the KV snapshot and attachment bytes are in memory.
  const kv = {
    open: async () => ({
      loadAll: async () => ({ tables: { artifacts: raw }, global: null }),
      close: async () => undefined,
    }),
  }
  const read = t.mock.fn(async function* ({ attachmentId }: { attachmentId: string }) {
    const data = blobs.objects.get(attachmentId)
    assert.ok(data)
    yield data
  })
  const root = new Context()
  t.after(() => root.fiber.dispose())
  root.provide('storageDomain', new DomainFacility({ storage: { backend: { get: () => ({ kv }) } } } as never, { backend: 'memory' }))
  root.provide('attachments', { readFileStream: read } as never)
  root.provide('work', { records: memoryWorkTable, newer: () => [] } as never)
  await root.plugin(artifactsRow, {})
  await root.plugin(doctorRow, {})

  const report = await root.get('doctor')!.checkStore()
  assert.deepEqual([report.ok, report.artifacts, report.blobs, report.bytes], [false, 3, 2, 7])
  assert.deepEqual(report.unreadable, [frozen.id, unreadable.id])
  assert.deepEqual(report.problems, [
    `Artifact ${frozen.id}: written by a newer release (frozen: keys this release does not know: future)`,
    `Artifact ${unreadable.id}: written by a newer release (unreadable: does not read at envelope.kind)`,
  ])
  assert.deepEqual(read.mock.calls.map((call) => call.arguments[0].attachmentId).sort(), [frozen.blob!.attachmentId, healthy.blob!.attachmentId].sort())
})

test('a Work naming an Artifact a newer release wrote is not told its Artifact is not stored', async () => {
  const { artifacts } = memoryArtifacts(NOTE)
  const newerId = `sha256:${'b'.repeat(64)}`
  const wrapped = Object.assign(Object.create(artifacts), {
    get: (id: string) => (id === newerId ? { state: 'unreadable', id, message: 'newer' } : artifacts.get(id)),
  }) as typeof artifacts
  const works = memoryWorkTable()
  works.rows.set('work:new', record('work:new', [{ type: 'terminal', seq: 1, at: 'now', outcome: 'succeeded', reason: 'ok', results: { change: newerId } }]))
  const report = await checkStore({
    works,
    artifacts: wrapped,
    newerArtifacts: [{ id: newerId, kind: 'unreadable', details: 'does not read at envelope.kind' }],
  })
  assert.equal(report.ok, false)
  assert.deepEqual(report.unreadable, [newerId])
  assert.ok(report.problems.some((p) => p.includes(`Artifact ${newerId}`) && p.includes('newer release')))
  assert.deepEqual(
    report.problems.filter((p) => p.includes('work:new') && p.includes(newerId)),
    [],
  )
  works.rows.set('work:gone', record('work:gone', [{ type: 'terminal', seq: 1, at: 'now', outcome: 'succeeded', reason: 'ok', results: { change: GONE } }]))
  const again = await checkStore({ works, artifacts: wrapped })
  assert.ok(again.problems.some((p) => p.includes('work:gone') && p.includes('is not stored')))
})
