/**
 * Artifact store invariants. Several scenarios adapt System 1's artifact
 * conformance suite (tsuuanmi/system f199a27,
 * packages/ledger-core/conformance/artifacts.ts) to this envelope.
 */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { z } from 'zod'
import { memoryBlobStore, memoryRecordTable } from '../../testing/support/memory.ts'
import { Artifacts, ArtifactError, type PutContent } from '../src/artifacts.ts'
import { artifactId, recordSchema, type ArtifactRecord } from '../src/envelope.ts'
import { readStored } from '../src/tolerant.ts'

let clock = 0
const now = () => new Date(Date.UTC(2026, 10, 5, 0, 0, clock++)).toISOString()

function store() {
  const records = memoryRecordTable()
  const blobs = memoryBlobStore()
  const artifacts = new Artifacts(records, blobs, now)
  artifacts.registerKind({ kind: 'note', schemaVersion: 1, content: z.object({ text: z.string() }).strict() })
  return { artifacts, records, blobs }
}

const worker = { type: 'worker', ref: 'claude-code' } as const
const note = (text: string, extra: Partial<PutContent> = {}): PutContent => ({
  kind: 'note',
  schemaVersion: 1,
  content: { text },
  classification: 'public',
  producer: worker,
  ...extra,
})

async function refusedWith(code: ArtifactError['code'], run: () => Promise<unknown>) {
  await assert.rejects(run, (error: unknown) => error instanceof ArtifactError && error.code === code)
}

test('the ID comes from canonical content alone, never the producer or the time', async () => {
  const { artifacts } = store()
  const first = await artifacts.put(note('one'))
  const second = await artifacts.put(note('one', { producer: { type: 'worker', ref: 'codex' }, workId: 'work:2', attemptId: 'attempt:9' }))
  assert.equal(second.id, first.id)
  assert.match(first.id, /^sha256:[0-9a-f]{64}$/)
  assert.equal(first.id, artifactId(first))
  // A forged id or time in the input is not a field of the envelope.
  const forged = await artifacts.put({ ...note('one'), id: `sha256:${'f'.repeat(64)}`, createdAt: '2000-01-01T00:00:00.000Z' } as PutContent)
  assert.equal(forged.id, first.id)
  assert.equal(artifacts.get(`sha256:${'f'.repeat(64)}`).state, 'missing')
})

test('each content field changes the ID', async () => {
  const { artifacts } = store()
  artifacts.registerKind({ kind: 'note', schemaVersion: 2, content: z.object({ text: z.string() }).strict() })
  const base = await artifacts.put(note('one'))
  const others = await Promise.all([
    artifacts.put(note('two')),
    artifacts.put(note('one', { schemaVersion: 2 })),
    artifacts.put(note('one', { subject: { type: 'git-tree', ref: 'abc' } })),
    artifacts.put(note('one', { inputs: [base.id] })),
    artifacts.put(note('one', { supersedes: [base.id] })),
  ])
  assert.equal(new Set([base.id, ...others.map((other) => other.id)]).size, 6)
})

test('producer occurrences stay distinct for equal content', async () => {
  const { artifacts } = store()
  const first = await artifacts.put(note('same', { workId: 'work:1', attemptId: 'attempt:1' }))
  await artifacts.put(note('same', { producer: { type: 'worker', ref: 'codex' }, workId: 'work:2', attemptId: 'attempt:2' }))
  const read = artifacts.get(first.id)
  assert.equal(read.state, 'stored')
  if (read.state !== 'stored') return
  assert.deepEqual(
    read.occurrences.map((o) => [o.producer.ref, o.workId, o.attemptId]),
    [
      ['claude-code', 'work:1', 'attempt:1'],
      ['codex', 'work:2', 'attempt:2'],
    ],
  )
  assert.notEqual(read.occurrences[0]!.at, read.occurrences[1]!.at)
})

test('invalid provenance cannot make an existing Artifact unreadable on reopen', async () => {
  const { artifacts, records } = store()
  const first = await artifacts.put(note('same'))
  const invalid = { producer: { type: worker.type, ref: '' } }
  await refusedWith('invalid-content', () => artifacts.put(note('same', invalid)))
  await refusedWith('invalid-content', () => artifacts.put(note('new', invalid)))
  assert.equal(records.rows.size, 1)
  assert.equal(recordSchema.parse(records.rows.get(first.id)).occurrences.length, 1)
})

test('deduplication refuses mismatched content; byte counts must also agree on read', async () => {
  const { artifacts, records } = store()
  const first = await artifacts.put(note('original'))
  const row = records.rows.get(first.id)!
  await records.put(first.id, { ...row, envelope: { ...row.envelope, content: { text: 'different' } } })

  await refusedWith('invalid-content', () => artifacts.put(note('original', { workId: 'work:2' })))
  assert.equal(records.rows.get(first.id)?.occurrences.length, 1)

  const file = {
    kind: 'file',
    schemaVersion: 1,
    data: new Uint8Array([7]),
    mediaType: 'application/octet-stream',
    classification: 'public',
    producer: worker,
  } as const
  const stored = await artifacts.putBytes(file)
  const bytesRow = records.rows.get(stored.id)!
  await records.put(stored.id, { ...bytesRow, envelope: { ...stored, blob: { ...stored.blob!, bytes: 0 } } })
  await refusedWith('invalid-content', () => artifacts.readBytes(stored.id))
  await refusedWith('invalid-content', () => artifacts.putBytes(file))
  assert.equal(records.rows.get(stored.id)?.occurrences.length, 1)
})

test('inputs are a sorted set: order and duplicates never change the ID', async () => {
  const { artifacts } = store()
  const a = (await artifacts.put(note('a'))).id
  const b = (await artifacts.put(note('b'))).id
  const ab = await artifacts.put(note('derived', { inputs: [a, b] }))
  const ba = await artifacts.put(note('derived', { inputs: [b, a, b] }))
  assert.equal(ba.id, ab.id)
  assert.deepEqual(ab.inputs, [a, b].sort())
})

test('invalid content, unknown kinds and the wrong body form are refused, storing nothing', async () => {
  const { artifacts, records, blobs } = store()
  await refusedWith('invalid-content', () => artifacts.put(note('x', { content: { text: 42 } })))
  await refusedWith('invalid-content', () => artifacts.put(note('x', { content: { text: 'x', extra: true } })))
  await refusedWith('unknown-kind', () => artifacts.put(note('x', { kind: 'no-such-kind' })))
  await refusedWith('unknown-kind', () => artifacts.put(note('x', { schemaVersion: 7 })))
  await refusedWith('invalid-content', () => artifacts.put({ ...note('x'), kind: 'file', content: 'bytes' }))
  await refusedWith('invalid-content', () => artifacts.putBytes({ ...note('x'), data: new Uint8Array([1]), mediaType: 'text/plain' }))
  const file = { kind: 'file', schemaVersion: 1, data: new Uint8Array([7]), mediaType: 'text/plain', classification: 'public', producer: worker } as const
  await refusedWith('invalid-content', () => artifacts.putBytes({ ...file, producer: { ...worker, ref: '' } }))
  await refusedWith('invalid-content', () => artifacts.putBytes({ ...file, mediaType: '' }))
  await refusedWith('too-large', () => artifacts.put(note('x'.repeat(300 * 1024))))
  assert.equal(records.rows.size, 0)
  assert.equal(blobs.objects.size, 0)
})

test('an unknown or mismatched input or superseded ID is refused, with no orphan blob', async () => {
  const { artifacts, records, blobs } = store()
  const source = await artifacts.put(note('original'))
  const row = records.rows.get(source.id)!
  await records.put(source.id, { ...row, envelope: { ...source, content: { text: 'different' } } })
  const ghost = `sha256:${'a'.repeat(64)}`
  await refusedWith('unknown-input', () => artifacts.put(note('x', { inputs: ['not-an-id'] })))
  for (const [ref, code] of [
    [ghost, 'unknown-input'],
    [source.id, 'invalid-content'],
  ] as const) {
    await refusedWith(code, () => artifacts.put(note('x', { inputs: [ref] })))
    await refusedWith(code, () => artifacts.put(note('x', { supersedes: [ref] })))
    await refusedWith(code, () =>
      artifacts.putBytes({
        kind: 'file',
        schemaVersion: 1,
        data: new Uint8Array([1]),
        mediaType: 'text/plain',
        inputs: [ref],
        classification: 'public',
        producer: worker,
      }),
    )
  }
  assert.equal(records.rows.size, 1)
  assert.equal(blobs.objects.size, 0)
})

test('verification reports a missing input or superseded Artifact, not a stored but unreadable one', async () => {
  const { artifacts, records } = store()
  const source = await artifacts.put(note('source'))
  const derived = await artifacts.put(note('derived', { inputs: [source.id] }))
  const revision = await artifacts.put(note('revision', { supersedes: [source.id] }))
  const unreadable = readStored(recordSchema).parse({ envelope: source }) as ArtifactRecord
  records.rows.set(source.id, unreadable)
  assert.deepEqual(await artifacts.verify(derived.id), { bytes: 0, blob: false })

  records.rows.delete(source.id)
  for (const { id } of [derived, revision]) {
    assert.deepEqual(await artifacts.verify(id), { problem: `referenced Artifact ${source.id} is not stored` })
  }
})

test('a derived Artifact inherits the strictest classification and verification detects a stale label', async () => {
  const { artifacts, records } = store()
  const source = await artifacts.put(note('source', { classification: 'local-private' }))
  for (const refs of [{ inputs: [source.id] }, { supersedes: [source.id] }]) {
    const derived = await artifacts.put(note('summary', refs))
    assert.equal(derived.classification, 'local-private')
    assert.deepEqual(await artifacts.verify(derived.id), { bytes: 0, blob: false })

    // A restored classification can disagree with the source without changing the content ID.
    const row = records.rows.get(derived.id)!
    await records.put(derived.id, { ...row, envelope: { ...derived, classification: 'operator-shared' } })
    assert.deepEqual(await artifacts.verify(derived.id), { problem: `classification is less strict than referenced Artifact ${source.id}` })
  }
})

test('deduplication never relabels: a stricter request is refused, a laxer one keeps the stored label', async () => {
  const { artifacts } = store()
  const shared = await artifacts.put(note('shared', { classification: 'operator-shared' }))
  await refusedWith('stricter-on-dedup', () => artifacts.put(note('shared', { classification: 'local-private' })))
  const laxer = await artifacts.put(note('shared', { classification: 'public' }))
  assert.equal(laxer.classification, 'operator-shared')
  assert.equal(laxer.id, shared.id)
})

test('stored Artifacts are immutable through write inputs and what readers get back', async () => {
  const { artifacts } = store()
  const subject = { type: 'git-tree', ref: 'original' }
  const producer = { type: worker.type, ref: 'claude-code' }
  const pending = artifacts.put(note('keep', { subject, producer }))
  subject.ref = 'later'
  producer.ref = 'another'
  const stored = await pending
  assert.equal(artifactId(stored), stored.id)
  assert.equal(stored.subject?.ref, 'original')
  stored.inputs.push('tampered')
  ;(stored.content as { text: string }).text = 'changed'
  const read = artifacts.get(stored.id)
  assert.equal(read.state, 'stored')
  if (read.state !== 'stored') return
  assert.deepEqual(read.occurrences[0]!.producer, worker)
  assert.deepEqual(read.envelope.content, { text: 'keep' })
  assert.deepEqual(read.envelope.inputs, [])
  ;(read.envelope.content as { text: string }).text = 'changed again'
  const again = artifacts.get(stored.id)
  assert.deepEqual(again.state === 'stored' && again.envelope.content, { text: 'keep' })
})

test('bytes are stored before their record; a crash between them is repaired by the next put', async () => {
  const { artifacts, records, blobs } = store()
  const file = {
    kind: 'file',
    schemaVersion: 1,
    data: new TextEncoder().encode('patch'),
    mediaType: 'text/x-diff',
    classification: 'public',
    producer: worker,
  } as const
  records.failNextPut = true
  await assert.rejects(() => artifacts.putBytes(file), /simulated crash/)
  assert.equal(records.rows.size, 0, 'no record without committed bytes')
  assert.equal(blobs.objects.size, 1, 'the orphan blob is content-addressed and harmless')
  const retry = { ...file, mediaType: 'text/x-diff' }
  const pending = artifacts.putBytes(retry)
  retry.mediaType = 'text/plain'
  const stored = await pending
  assert.equal(stored.blob?.mediaType, file.mediaType)
  assert.equal(blobs.objects.size, 1, 'the retry reuses the same bytes object')
  assert.deepEqual(Buffer.from(await artifacts.readBytes(stored.id)).toString(), 'patch')
  assert.equal(stored.blob?.bytes, 5)
})

test('a wrong saved byte count cannot strand an unreadable record or prevent a correct retry', async () => {
  const { artifacts, records, blobs } = store()
  const file = { kind: 'file', schemaVersion: 1, data: new Uint8Array([7]), mediaType: 'text/plain', classification: 'public', producer: worker } as const
  const save = blobs.save
  blobs.save = async (data) => ({ ...(await save(data)), bytes: 0 })
  await refusedWith('invalid-content', () => artifacts.putBytes(file))
  assert.equal(records.rows.size, 0)
  blobs.save = save
  const stored = await artifacts.putBytes(file)
  assert.deepEqual(await artifacts.readBytes(stored.id), file.data)
  assert.equal(blobs.objects.size, 1)
})

test('a restored record pointing to another valid attachment cannot return those bytes for the requested ID', async () => {
  const { artifacts, records } = store()
  const file = { kind: 'file', schemaVersion: 1, mediaType: 'application/octet-stream', classification: 'public', producer: worker } as const
  const first = await artifacts.putBytes({ ...file, data: new Uint8Array([7]) })
  const second = await artifacts.putBytes({ ...file, data: new Uint8Array([8]) })
  const row = records.rows.get(first.id)!
  await records.put(first.id, { ...row, envelope: { ...row.envelope, blob: second.blob } })
  await refusedWith('invalid-content', () => artifacts.readBytes(first.id))
  assert.deepEqual(await artifacts.readBytes(second.id), new Uint8Array([8]))
})

test('a record whose bytes are gone reads as unavailable, never as content', async () => {
  const { artifacts, blobs, records } = store()
  const stored = await artifacts.putBytes({
    kind: 'file',
    schemaVersion: 1,
    data: new Uint8Array([7]),
    mediaType: 'application/octet-stream',
    classification: 'public',
    producer: worker,
  })
  blobs.objects.clear()
  assert.equal(artifacts.get(stored.id).state, 'stored')
  await refusedWith('unavailable', () => artifacts.readBytes(stored.id))

  // A DSH provider without a host path can report the missing object only while streaming.
  const { AttachmentError } = await import('@deepseek-ai/dsh-attachment')
  const { apply } = await import('../src/index.ts')
  let failure = new AttachmentError('missing', 'ATTACHMENT_NOT_FOUND')
  const attachments = {
    fileHostPath: () => undefined,
    async *readFileStream() {
      throw failure
    },
  }
  let mounted!: Artifacts
  const ctx = {
    fiber: { uid: 1 },
    get: (name: string) => (name === 'storageDomain' ? { open: async () => ({ table: () => records }) } : attachments),
    effect: () => {},
    provide: (_name: string, service: Artifacts) => {
      mounted = service
    },
    logger: () => ({}),
  }
  await apply(ctx as never, {})
  await refusedWith('unavailable', () => mounted.readBytes(stored.id))
  failure = new AttachmentError('corrupt', 'ATTACHMENT_CORRUPT')
  await assert.rejects(
    () => mounted.readBytes(stored.id),
    (error: unknown) => error === failure,
  )
})

test('concurrent puts of equal new content write one record with both occurrences', async () => {
  const { artifacts, records } = store()
  const [a, b] = await Promise.all([artifacts.put(note('race')), artifacts.put(note('race', { attemptId: 'attempt:2' }))])
  assert.equal(a.id, b.id)
  assert.equal(records.rows.size, 1)
  assert.equal(records.rows.get(a.id)?.occurrences.length, 2)
})

test('reads by malformed IDs are refused', () => {
  const { artifacts } = store()
  assert.throws(() => artifacts.get('../../etc/passwd'), ArtifactError)
})

test('registerKind returns a disposer that removes the kind so it can be registered again', async () => {
  const { artifacts } = store()
  const spec = { kind: 'ephemeral', schemaVersion: 1, content: z.object({ n: z.number() }).strict() }
  const dispose = artifacts.registerKind(spec) as unknown as (() => void) | undefined
  assert.equal(typeof dispose, 'function')
  assert.throws(() => artifacts.registerKind(spec), /kind ephemeral@1 is already registered/)
  dispose!()
  const disposeAgain = artifacts.registerKind(spec) as unknown as (() => void) | undefined
  assert.equal(typeof disposeAgain, 'function')
  dispose!() // A stale disposer must not remove a later registration of the same spec.
  await artifacts.put({ kind: 'ephemeral', schemaVersion: 1, content: { n: 1 }, classification: 'public', producer: worker })
  disposeAgain!()
  await refusedWith('unknown-kind', () => artifacts.put({ kind: 'ephemeral', schemaVersion: 1, content: { n: 2 }, classification: 'public', producer: worker }))
})

test('an envelope with an extra key reads without it and is not rewritten; one with a wrong type is unreadable and does not stop the table', async () => {
  const { artifacts, records } = store()
  const first = await artifacts.put(note('one'))
  const second = await artifacts.put(note('two'))
  const stored = records.rows.get(first.id)!
  const bytes = JSON.stringify(stored)
  // what DSH's `open` does with a row: read it with `readStored`
  const read = (raw: unknown) => readStored(recordSchema).parse(raw) as ArtifactRecord
  records.rows.set(first.id, read({ ...JSON.parse(bytes), future: 1 }))
  records.rows.set(second.id, read({ ...JSON.parse(JSON.stringify(records.rows.get(second.id))), envelope: { ...second, kind: 7 } }))

  const got = artifacts.get(first.id)
  assert.equal(got.state, 'stored')
  assert.equal(got.state === 'stored' && got.envelope.id, first.id)
  const bad = artifacts.get(second.id)
  assert.equal(bad.state, 'unreadable')
  assert.match(bad.state === 'unreadable' ? bad.message : '', new RegExp(`${second.id}.*needs a newer release`))
  assert.deepEqual(artifacts.ids(), [first.id])
  assert.deepEqual(
    artifacts
      .newer()
      .map((n) => [n.id, n.kind])
      .sort(),
    [
      [first.id, 'dropped-keys'],
      [second.id, 'unreadable'],
    ].sort(),
  )
  assert.deepEqual(await artifacts.verify(first.id), { bytes: 0, blob: false })

  // an occurrence is never appended to a record read with a dropped key, and a stored envelope is never rewritten
  const before = records.rows.get(first.id)
  await refusedWith('newer-release', () => artifacts.put(note('one')))
  await refusedWith('newer-release', () => artifacts.put(note('two')))
  assert.equal(records.rows.get(first.id), before)
  assert.equal(artifacts.content(first.id, 'note') !== undefined, true)
  assert.throws(
    () => artifacts.content(second.id, 'note'),
    (e: unknown) => e instanceof ArtifactError && e.code === 'newer-release',
  )
})

test('disposing the artifacts row with a rejecting domain close raises no unhandled rejection and logs a warning', async () => {
  const { apply } = await import('../src/index.ts')
  const warnings: string[] = []
  const disposers: Array<() => void> = []
  const domain = { table: () => memoryRecordTable(), close: () => Promise.reject(new Error('disk full')) }
  const ctx = {
    fiber: { uid: 1 },
    get: (name: string) => (name === 'storageDomain' ? { open: async () => domain } : {}),
    effect: (setup: () => () => void) => void disposers.push(setup()),
    provide: () => {},
    logger: () => ({ warn: (format: string, ...args: unknown[]) => void warnings.push([format, ...args].join(' ')) }),
  }
  const unhandled: unknown[] = []
  const listener = (reason: unknown) => void unhandled.push(reason)
  process.on('unhandledRejection', listener)
  try {
    await apply(ctx as never, {})
    for (const dispose of disposers) dispose()
    await new Promise((resolve) => setImmediate(resolve))
    await new Promise((resolve) => setImmediate(resolve))
  } finally {
    process.off('unhandledRejection', listener)
  }
  assert.deepEqual(unhandled, [])
  assert.equal(warnings.length, 1)
  assert.match(warnings[0]!, /system_artifacts/)
  assert.match(warnings[0]!, /disk full/)
})

test('unload releases the artifacts domain before remount, even when disposed during open', async () => {
  const { Context } = await import('@deepseek-ai/cordis')
  const { DomainFacility } = await import('@deepseek-ai/dsh-storage-domain')
  const row = await import('../src/index.ts')
  const root = new Context()
  const opening = Promise.withResolvers<void>()
  const gate = Promise.withResolvers<void>()
  let closed = 0
  const kv = {
    async open() {
      opening.resolve()
      await gate.promise
      return {
        loadAll: async () => ({ tables: {}, global: null }),
        async close() {
          // Complete on the next turn so a fire-and-forget disposer cannot pass.
          await new Promise((resolve) => setImmediate(resolve))
          closed++
        },
      }
    },
  }
  const domains = new DomainFacility({ storage: { backend: { get: () => ({ kv }) } } } as never, { backend: 'memory' })
  root.provide('storageDomain', domains)
  root.provide('attachments', {} as never)
  try {
    const starting = root.plugin(row, {})
    await opening.promise
    const stopping = starting.dispose()
    gate.resolve()
    await stopping
    assert.equal(closed, 1)
    assert.equal(domains.get('system_artifacts'), undefined)

    const active = await root.plugin(row, {})
    assert.ok(root.get('artifacts'))
    await active.dispose()
    assert.equal(closed, 2)
    assert.equal(domains.get('system_artifacts'), undefined)
  } finally {
    gate.resolve()
    await root.fiber.dispose()
  }
})
