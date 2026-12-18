/**
 * The `artifacts` row: provides `ctx.artifacts` over the DSH storage domain
 * `system_artifacts` (one key per Artifact ID) and the DSH attachment store.
 */
import type { Context } from '@deepseek-ai/cordis'
import Schema from '@deepseek-ai/schemastery'
import { isAttachmentError, type AttachmentStore, type FileAttachmentRef } from '@deepseek-ai/dsh-attachment'
import { defineDomain, domainTable } from '@deepseek-ai/dsh-storage-domain'
import { Artifacts, type BlobStore, type RecordTable } from './artifacts.ts'
import { recordSchema } from './envelope.ts'
import { readStored } from './tolerant.ts'

// What the row's importers use (the Artifacts class and the records and stores it is built from); everything else is `./contract`.
export { Artifacts, type BlobStore, type KindSpec, type RecordTable } from './artifacts.ts'
export type { ArtifactRecord } from './envelope.ts'

export const name = 'system-artifacts'
export const inject = ['storageDomain', 'attachments']

const artifactsDomain = defineDomain({
  name: 'system_artifacts',
  version: 1,
  tables: { artifacts: domainTable(readStored(recordSchema)) },
})

/** Every Artifact blob is stored under this display name, so one bytes object has one alias. */
const BLOB_NAME = 'artifact'

function blobStore(attachments: AttachmentStore): BlobStore {
  const ref = (attachmentId: string, bytes: number) => ({ attachmentId, name: BLOB_NAME, bytes }) as unknown as FileAttachmentRef
  return {
    async save(data) {
      const saved = await attachments.saveFile({ data, name: BLOB_NAME })
      return { attachmentId: saved.attachmentId as string, bytes: saved.bytes }
    },
    async read({ attachmentId, bytes }) {
      const chunks: Uint8Array[] = []
      // A provider need not expose a host path. Only a missing object is unavailable, not a failed integrity check.
      try {
        for await (const chunk of attachments.readFileStream(ref(attachmentId, bytes))) chunks.push(chunk)
      } catch (error) {
        if (isAttachmentError(error) && error.code === 'ATTACHMENT_NOT_FOUND') return undefined
        throw error
      }
      return Buffer.concat(chunks)
    },
  }
}

/** The row's configuration: none today; the Loader refuses a row whose config is not an object. */
export interface Config {}
export const Config: Schema<Config> = Schema.object({})

export async function apply(ctx: Context, _config: Config): Promise<void> {
  const domains = ctx.get('storageDomain')!
  const logger = ctx.logger(name)
  const domain = await domains.open(artifactsDomain)
  // Cordis waits for the returned promise; DSH reserves the name until close completes.
  const close = () =>
    domain.close().catch((error: unknown) => {
      logger.warn('closing the system_artifacts domain failed: %s', error instanceof Error ? error.message : String(error))
    })
  // A dispose requested during open has already disabled new effects on this fiber.
  if (ctx.fiber.uid === null) return close()
  ctx.effect(() => close, 'system_artifacts domain')
  const records = domain.table('artifacts') as unknown as RecordTable
  ctx.provide('artifacts', new Artifacts(records, blobStore(ctx.get('attachments')!)))
}
