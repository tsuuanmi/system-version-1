/**
 * The Artifact store: immutable, typed, content-addressed records over a
 * key-value table and a blob store. Blob bytes are written first, then the
 * record, with every occurrence under one key, so a put is one atomic write
 * and a crash leaves at most an unreferenced blob.
 */
import { CONTENT_ID_RE, canonicalJson } from './canonical.ts'
import {
  MAX_INLINE_BYTES,
  artifactId,
  blobMetadataSchema,
  idSet,
  recordSchema,
  stricter,
  type ArtifactRecord,
  type BlobRef,
  type Classification,
  type Envelope,
  type Occurrence,
  type Producer,
  type Subject,
} from './envelope.ts'
import type { ZodType } from 'zod'
import { describeIssues } from './issues.ts'
import { droppedKeys, isUnreadable, type UnreadableRecord } from './tolerant.ts'

/** The subset of a DSH `KvTable` the store uses. */
export interface RecordTable {
  /** A record read with `readStored` (i-50): an `UnreadableRecord` when a newer release wrote what this one cannot read. */
  get(key: string): ArtifactRecord | UnreadableRecord | undefined
  keys(): IterableIterator<string>
  put(key: string, value: ArtifactRecord): Promise<void>
  update(key: string, fn: (current: ArtifactRecord) => ArtifactRecord): Promise<ArtifactRecord>
}

/** Content-addressed bytes: the DSH attachment store behind an adapter. */
export interface BlobStore {
  save(data: Uint8Array): Promise<{ attachmentId: string; bytes: number }>
  /** The exact bytes, or `undefined` when they are no longer stored. */
  read(blob: { attachmentId: string; bytes: number }): Promise<Uint8Array | undefined>
}

/** A registered kind: inline content validated by `content`, or bytes when `blob`. */
export type KindSpec = { kind: string; schemaVersion: number; content: ZodType } | { kind: string; schemaVersion: number; blob: true }

/** Every Artifact of kind `file` is operator- or Worker-supplied bytes. */
const FILE_KIND: KindSpec = { kind: 'file', schemaVersion: 1, blob: true }

interface CommonInput {
  kind: string
  schemaVersion: number
  inputs?: string[]
  subject?: Subject
  supersedes?: string[]
  classification: Classification
  producer: Producer
  workId?: string
  attemptId?: string
}

export interface PutContent extends CommonInput {
  content: unknown
}

interface PutBytes extends CommonInput {
  data: Uint8Array
  mediaType: string
}

export type ReadResult =
  | { state: 'stored'; envelope: Envelope; occurrences: Occurrence[] }
  | { state: 'missing' }
  /** A newer release wrote this envelope and this one cannot read it (i-50): it fails that one use, never the Host. */
  | { state: 'unreadable'; id: string; message: string }

/** An Artifact a newer release wrote: `dropped-keys` reads without the keys (and is frozen), `unreadable` does not read at all. */
export interface NewerArtifact {
  id: string
  kind: 'dropped-keys' | 'unreadable'
  details: string
}

const needsNewer = (id: string, paths: string[]): string => `Artifact ${id} needs a newer release (does not read at ${paths.join(', ')})`

const matchesId = (envelope: Envelope, id: string): boolean => envelope.id === id && artifactId(envelope) === id

export class ArtifactError extends Error {
  readonly code: 'unknown-kind' | 'invalid-content' | 'unknown-input' | 'too-large' | 'stricter-on-dedup' | 'invalid-id' | 'unavailable' | 'newer-release'

  constructor(code: ArtifactError['code'], message: string) {
    super(message)
    this.name = 'ArtifactError'
    this.code = code
  }
}

export class Artifacts {
  private readonly kinds = new Map<string, KindSpec>()
  /** Serializes writes per Artifact ID: the existence check and the write are one step. */
  private readonly locks = new Map<string, Promise<unknown>>()

  private readonly records: RecordTable
  private readonly blobs: BlobStore
  private readonly now: () => string

  constructor(records: RecordTable, blobs: BlobStore, now: () => string = () => new Date().toISOString()) {
    this.records = records
    this.blobs = blobs
    this.now = now
    this.registerKind(FILE_KIND)
  }

  registerKind(spec: KindSpec): () => void {
    const key = `${spec.kind}@${spec.schemaVersion}`
    if (this.kinds.has(key)) throw new TypeError(`kind ${key} is already registered`)
    // Each mount owns a distinct registration, even if a plugin reuses its spec.
    const registration = { ...spec }
    this.kinds.set(key, registration)
    return () => {
      if (this.kinds.get(key) === registration) this.kinds.delete(key)
    }
  }

  /** Store inline content; returns the stored envelope (the existing one on deduplication). */
  async put(input: PutContent): Promise<Envelope> {
    const spec = this.spec(input)
    if (!('content' in spec)) throw new ArtifactError('invalid-content', `kind ${input.kind}@${input.schemaVersion} stores bytes: use putBytes`)
    const parsed = spec.content.safeParse(input.content)
    if (!parsed.success) throw new ArtifactError('invalid-content', `content of ${input.kind}@${input.schemaVersion} is invalid: ${parsed.error.message}`)
    const canonical = canonicalJson(parsed.data)
    if (Buffer.byteLength(canonical) > MAX_INLINE_BYTES) {
      throw new ArtifactError('too-large', `inline content is ${Buffer.byteLength(canonical)} bytes; above ${MAX_INLINE_BYTES} store it with putBytes`)
    }
    return this.store(input, { content: JSON.parse(canonical) as unknown })
  }

  /** Store bytes in the blob store, then their record. */
  async putBytes(input: PutBytes): Promise<Envelope> {
    const spec = this.spec(input)
    if (!('blob' in spec)) throw new ArtifactError('invalid-content', `kind ${input.kind}@${input.schemaVersion} stores inline content: use put`)
    this.checkRefs(input)
    // Invalid metadata must not leave an orphan attachment: there is no blob garbage collection.
    const metadata = blobMetadataSchema.safeParse(input)
    if (!metadata.success) throw new ArtifactError('invalid-content', describeIssues(metadata.error))
    const bytes = input.data.byteLength
    const saved = await this.blobs.save(input.data)
    // A bad length would make the immutable record unreadable and block a correct retry of this same ID.
    if (saved.bytes !== bytes) throw new ArtifactError('invalid-content', `saved attachment reports ${saved.bytes} bytes, expected ${bytes}`)
    return this.store(metadata.data, { blob: { ...saved, mediaType: metadata.data.mediaType } })
  }

  /** The record for an ID, read by ID only. */
  get(id: string): ReadResult {
    if (!CONTENT_ID_RE.test(id)) throw new ArtifactError('invalid-id', `not an Artifact ID: ${id}`)
    const record = this.records.get(id)
    if (isUnreadable(record)) return { state: 'unreadable', id, message: needsNewer(id, record.paths) }
    // Copies: a caller can never change the stored record through what it reads.
    return record ? { state: 'stored', ...structuredClone(record) } : { state: 'missing' }
  }

  /**
   * The inline content of the Artifact `id`, parsed with the schema registered for its kind and schema version, when it is stored and of `kind`;
   * `undefined` when it is missing, of another kind, or holds bytes. A kind that is not registered, or content that no longer fits its schema, throws.
   */
  content<T = unknown>(id: string, kind: string): T | undefined {
    const read = this.get(id)
    if (read.state === 'unreadable') throw new ArtifactError('newer-release', read.message)
    if (read.state === 'missing') return undefined
    let content: unknown
    if (read.envelope.kind === kind && !read.envelope.blob) {
      const { schemaVersion } = read.envelope
      const spec = this.kinds.get(`${kind}@${schemaVersion}`)
      if (!spec || !('content' in spec)) throw new ArtifactError('unknown-kind', `unknown kind ${kind}@${schemaVersion}`)
      const parsed = spec.content.safeParse(read.envelope.content)
      if (!parsed.success) throw new ArtifactError('invalid-content', `content of ${id} (${kind}@${schemaVersion}) is invalid: ${describeIssues(parsed.error)}`)
      content = parsed.data
    }
    // A different kind is a normal miss only when the envelope still belongs to this ID.
    if (!matchesId(read.envelope, id)) throw new ArtifactError('invalid-content', `stored Artifact does not match its ID: ${id}`)
    return content as T | undefined
  }

  /** `content`, but an Artifact that is missing or not a `kind` throws one error. */
  requireContent<T = unknown>(id: string, kind: string): T {
    const content = this.content<T>(id, kind)
    if (content === undefined) throw new ArtifactError('unknown-input', `${id} is not a stored ${kind} Artifact with inline content`)
    return content
  }

  /** The IDs of the stored Artifacts of `kind` whose hex digest starts with `prefix`, found by reading every record. */
  idsByPrefix(kind: string, prefix: string): string[] {
    const found: string[] = []
    for (const key of this.records.keys()) {
      if (key.startsWith(`sha256:${prefix}`) && this.kindOf(key) === kind) found.push(key)
    }
    return found
  }

  /** The IDs of the stored Artifacts of `kind`, found by reading every record (no copies). */
  idsByKind(kind: string): string[] {
    const found: string[] = []
    for (const key of this.records.keys()) if (this.kindOf(key) === kind) found.push(key)
    return found
  }

  /** Every stored Artifact ID, for the operator's store walk (`system doctor --store`); not for hot paths. */
  ids(): string[] {
    return [...this.records.keys()].filter((key) => !isUnreadable(this.records.get(key)))
  }

  /** The Artifacts a newer release wrote (an envelope key this release does not know, or one it cannot read), by ID; for `system doctor --store`. */
  newer(): NewerArtifact[] {
    const found: NewerArtifact[] = []
    for (const id of this.records.keys()) {
      const value = this.records.get(id)
      if (isUnreadable(value)) found.push({ id, kind: 'unreadable', details: `does not read at ${value.paths.join(', ')}` })
      else {
        const dropped = droppedKeys(value)
        if (dropped) found.push({ id, kind: 'dropped-keys', details: `keys this release does not know: ${dropped.join(', ')}` })
      }
    }
    return found
  }

  private kindOf(id: string): string | undefined {
    const record = this.records.get(id)
    return isUnreadable(record) ? undefined : record?.envelope.kind
  }

  /**
   * Read-only integrity check of one stored Artifact, for `system doctor --store`: a blob's bytes are read in full (the
   * attachment store verifies the digest while reading) and must be as long as recorded; inline content must hash to its ID.
   * Returns what is wrong, or the bytes read (0 for inline content).
   */
  async verify(id: string): Promise<{ problem: string } | { bytes: number; blob: boolean }> {
    const record = this.records.get(id)
    if (!record) return { problem: 'not stored' }
    if (isUnreadable(record)) return { problem: needsNewer(id, record.paths) }
    const { envelope } = record
    if (!matchesId(envelope, id)) return { problem: 'its ID is not the hash of its content' }
    // The walk checks each row separately: an unreadable reference is still stored.
    for (const ref of [...envelope.inputs, ...(envelope.lineage.supersedes ?? [])]) {
      const source = this.records.get(ref)
      if (!source) return { problem: `referenced Artifact ${ref} is not stored` }
      // The classification floor, unlike the references, is not covered by the content hash.
      if (!isUnreadable(source) && stricter(envelope.classification, source.envelope.classification) !== envelope.classification) {
        return { problem: `classification is less strict than referenced Artifact ${ref}` }
      }
    }
    if (!envelope.blob) return { bytes: 0, blob: false }
    try {
      const data = await this.blobs.read(envelope.blob)
      if (data === undefined) return { problem: `the bytes (${envelope.blob.attachmentId}) are no longer stored` }
      if (data.byteLength !== envelope.blob.bytes) return { problem: `the bytes are ${data.byteLength} long, the record says ${envelope.blob.bytes}` }
      return { bytes: data.byteLength, blob: true }
    } catch (error) {
      return { problem: `the bytes (${envelope.blob.attachmentId}) cannot be read: ${(error as Error).message}` }
    }
  }

  /** The bytes of a blob Artifact; `unavailable` when the record outlived them. */
  async readBytes(id: string): Promise<Uint8Array> {
    const read = this.get(id)
    if (read.state === 'unreadable') throw new ArtifactError('newer-release', read.message)
    if (read.state === 'missing') throw new ArtifactError('unknown-input', `no Artifact ${id}`)
    const blob = read.envelope.blob
    if (!blob) throw new ArtifactError('invalid-content', `Artifact ${id} has inline content, not bytes`)
    // The attachment store verifies its own digest, not that this is the attachment the requested Artifact names.
    if (!matchesId(read.envelope, id)) throw new ArtifactError('invalid-content', `stored Artifact does not match its ID: ${id}`)
    const data = await this.blobs.read(blob)
    if (data === undefined) throw new ArtifactError('unavailable', `the bytes of Artifact ${id} (${blob.attachmentId}) are no longer stored`)
    // The length is not hashed, and a provider may look up the bytes by attachment ID alone.
    if (data.byteLength !== blob.bytes) throw new ArtifactError('invalid-content', `stored byte count does not match the attachment: ${id}`)
    return data
  }

  private spec(input: CommonInput): KindSpec {
    const spec = this.kinds.get(`${input.kind}@${input.schemaVersion}`)
    if (!spec) throw new ArtifactError('unknown-kind', `unknown kind ${input.kind}@${input.schemaVersion}`)
    return spec
  }

  /** Every input and superseded ID must already be stored; returns their strictest classification. */
  private checkRefs(input: CommonInput): Classification {
    let floor: Classification = 'public'
    for (const ref of [...(input.inputs ?? []), ...(input.supersedes ?? [])]) {
      const record = CONTENT_ID_RE.test(ref) ? this.records.get(ref) : undefined
      if (!record) throw new ArtifactError('unknown-input', `input ${ref} is not a stored Artifact`)
      if (isUnreadable(record)) throw new ArtifactError('newer-release', needsNewer(ref, record.paths))
      if (!matchesId(record.envelope, ref)) throw new ArtifactError('invalid-content', `stored Artifact does not match its ID: ${ref}`)
      floor = stricter(floor, record.envelope.classification)
    }
    return floor
  }

  private async store(input: CommonInput, body: { content?: unknown; blob?: BlobRef }): Promise<Envelope> {
    const floor = this.checkRefs(input)
    const fields = {
      kind: input.kind,
      schemaVersion: input.schemaVersion,
      ...body,
      inputs: idSet(input.inputs),
      subject: input.subject && { ...input.subject },
      lineage: input.supersedes?.length ? { supersedes: idSet(input.supersedes) } : {},
    }
    const id = artifactId(fields)
    const classification = stricter(input.classification, floor)
    const at = this.now()
    const occurrence: Occurrence = { producer: { ...input.producer }, workId: input.workId, attemptId: input.attemptId, at }
    const envelope: Envelope = { id, ...fields, classification, createdAt: at }
    // DSH validates on open, not on write. One bad occurrence would hide even an existing Artifact on restart.
    const candidate = recordSchema.safeParse({ envelope, occurrences: [occurrence] })
    if (!candidate.success) throw new ArtifactError('invalid-content', describeIssues(candidate.error))
    return this.locked(id, async () => {
      const existing = this.records.get(id)
      if (existing) {
        if (isUnreadable(existing)) throw new ArtifactError('newer-release', needsNewer(id, existing.paths))
        // A record read with a key this release dropped is never rewritten: adding an occurrence would write it back without that key.
        const dropped = droppedKeys(existing)
        if (dropped)
          throw new ArtifactError(
            'newer-release',
            `Artifact ${id} was written by a newer release (keys this release does not know: ${dropped.join(', ')}); an occurrence is not added`,
          )
        // A stale or corrupt row must not acquire provenance for content it does not hold.
        if (!matchesId(existing.envelope, id)) throw new ArtifactError('invalid-content', `stored Artifact does not match its ID: ${id}`)
        // The byte count is outside artifact-id/v1, but DSH needs the exact length to read the attachment.
        if (existing.envelope.blob?.bytes !== body.blob?.bytes)
          throw new ArtifactError('invalid-content', `stored byte count does not match the attachment: ${id}`)
        // Deduplication never relabels stored content: a stricter request is refused, a laxer one keeps the stored label.
        if (stricter(classification, existing.envelope.classification) !== existing.envelope.classification) {
          throw new ArtifactError(
            'stricter-on-dedup',
            `Artifact ${id} is stored as ${existing.envelope.classification}; refusing ${classification} on deduplication`,
          )
        }
        await this.records.update(id, (current) => ({ ...current, occurrences: [...current.occurrences, occurrence] }))
        return structuredClone(existing.envelope)
      }
      await this.records.put(id, candidate.data)
      return structuredClone(envelope)
    })
  }

  private async locked<T>(id: string, run: () => Promise<T>): Promise<T> {
    const previous = this.locks.get(id) ?? Promise.resolve()
    const next = previous.then(run, run)
    this.locks.set(id, next)
    try {
      return await next
    } finally {
      if (this.locks.get(id) === next) this.locks.delete(id)
    }
  }
}
