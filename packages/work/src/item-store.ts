/**
 * The Items of the Host's store (ADR-0049, Item i-223). One table `items` of the `system_work` domain, read through `readStored` like the others:
 *
 * - a row per Item, keyed `<repository identity>\n<Item ID>`, holds `{ artifact, versions }`: the current `item@1` Artifact ID, and every version
 *   (that one included), oldest first, newest last;
 * - one marker row per repository, keyed by the repository identity alone, holds `{ marker: { commit, items, at } }`. `migrate` writes it last: a
 *   repository with rows and no marker has no Items yet (ADR-0049 decision 6b); the files stay at its tip, so an interrupted migration loses nothing.
 *
 * The Artifact is stored before the row, and a caller holds the commit lane while it writes (6a). Nothing here reads git.
 */
import { z } from 'zod'
import type { Artifacts } from '@system/artifacts/contract'
import { WorkError } from './errors.ts'
import { ITEM_KIND, type ItemFile } from './item.ts'

const artifactId = z.string().min(1)
const itemRowSchema = z.object({ artifact: artifactId, versions: z.array(artifactId).min(1) }).strict()
const markerSchema = z
  .object({ marker: z.object({ commit: z.string().min(1), items: z.number().int().nonnegative(), at: z.string().min(1) }).strict() })
  .strict()
/** What a row of the `items` table holds: an Item's versions, or a repository's migration marker. */
export const itemsRowSchema = z.union([itemRowSchema, markerSchema])
export type ItemRow = z.infer<typeof itemRowSchema>
export type ItemsMarker = z.infer<typeof markerSchema>['marker']

/** The `items` table as the store uses it (`readable` of the row's table: a newer release's row is held, never replaced). */
export interface ItemsTable {
  get(key: string): ItemRow | ItemsMarkerRow | undefined
  put(key: string, value: ItemRow | ItemsMarkerRow): Promise<void>
  delete(key: string): Promise<boolean>
  keys(): IterableIterator<string>
  unreadable(key: string): boolean
  unreadableKeys(): string[]
}
export type ItemsMarkerRow = z.infer<typeof markerSchema>

/** What `readStatus` needs of the store: whether a repository is migrated, and its current Items. */
export interface ItemSource {
  marker(repository: string): ItemsMarker | undefined
  read(repository: string): StoredItems
}

export interface StoredItems {
  /** The current version of each Item, by ID. */
  files: Map<string, ItemFile>
  /** The current `item@1` Artifact of each Item, by ID. */
  artifacts: Map<string, string>
  /** Rows that could not be read (a newer release's row, a missing Artifact). */
  problems: string[]
}

export interface ItemVersion {
  artifact: string
  producer: { type: string; ref: string }
  at: string
  current: boolean
}

type Producer = { type: 'operator'; ref: string }

export class ItemStore implements ItemSource {
  private readonly table: ItemsTable
  private readonly artifacts: Artifacts

  constructor(table: ItemsTable, artifacts: Artifacts) {
    this.table = table
    this.artifacts = artifacts
  }

  private static rowKey = (repository: string, id: string): string => `${repository}\n${id}`

  marker(repository: string): ItemsMarker | undefined {
    const row = this.table.get(repository)
    return row && 'marker' in row ? row.marker : undefined
  }

  row(repository: string, id: string): ItemRow | undefined {
    const row = this.table.get(ItemStore.rowKey(repository, id))
    return row && 'artifact' in row ? row : undefined
  }

  /** The IDs that have a row (readable or not) for `repository`. */
  private ids(repository: string): string[] {
    const prefix = `${repository}\n`
    return [...this.table.keys(), ...this.table.unreadableKeys()].filter((key) => key.startsWith(prefix)).map((key) => key.slice(prefix.length))
  }

  read(repository: string): StoredItems {
    const files = new Map<string, ItemFile>()
    const artifacts = new Map<string, string>()
    const problems: string[] = []
    for (const id of this.ids(repository).sort()) {
      const row = this.row(repository, id)
      if (!row) {
        problems.push(`item ${id}: its row needs a newer release; it is not read`)
        continue
      }
      try {
        const file = this.artifacts.content<ItemFile>(row.artifact, ITEM_KIND.kind)
        if (!file) problems.push(`item ${id}: ${row.artifact} is not a stored item@1 Artifact`)
        else if (file.id !== id) problems.push(`item ${id}: ${row.artifact} holds Item ${file.id}`)
        else {
          files.set(id, file)
          artifacts.set(id, row.artifact)
        }
      } catch (error) {
        problems.push(`item ${id}: ${(error as Error).message}`)
      }
    }
    return { files, artifacts, problems }
  }

  /**
   * Store `file` as the new current version of its Item: the Artifact first, then the row. `base` is the Artifact the caller read; it is refused when the row names
   * another. Equal content gives the same Artifact and adds no version. Call it in the commit lane.
   */
  async store(repository: string, file: ItemFile, producer: Producer, mode: 'new' | 'update', base?: string): Promise<{ artifact: string; changed: boolean }> {
    const row = this.row(repository, file.id)
    if (mode === 'new' && row) throw new WorkError(`Item ${file.id} exists already in the store; item.update replaces it`)
    if (mode === 'update' && !row) throw new WorkError(`Item ${file.id} has no version in the store; item.new makes one`)
    if (base !== undefined && row?.artifact !== base)
      throw new WorkError(`Item ${file.id} is at ${row?.artifact} now, not at ${base}; read it again (system items show ${file.id}) and update that`)
    const envelope = await this.artifacts.put({ ...ITEM_KIND, content: file, classification: 'local-private', producer })
    if (row?.artifact === envelope.id) return { artifact: envelope.id, changed: false }
    await this.table.put(ItemStore.rowKey(repository, file.id), { artifact: envelope.id, versions: [...(row?.versions ?? []), envelope.id] })
    return { artifact: envelope.id, changed: true }
  }

  /**
   * `system items migrate`: make the rows match `files` (the Item files of `commit`), then write the marker. Before the marker the rows are only an
   * interrupted run's (6b), so a rerun at a newer tip reconciles them (operator, 2026-12-16, R9 B2): an Item whose file changed gets a new version, and
   * the row of an ID the tip no longer has is dropped (its Artifacts stay readable). A row a newer release wrote refuses the run, writing nothing. A
   * repository that has its marker is left as it is. Call it in the commit lane.
   */
  async migrate(
    repository: string,
    files: ReadonlyMap<string, ItemFile>,
    commit: string,
    producer: Producer,
  ): Promise<{ commit: string; items: number; stored: number; already: boolean }> {
    const marker = this.marker(repository)
    if (marker) return { commit: marker.commit, items: marker.items, stored: 0, already: true }
    if (this.table.unreadable(repository)) throw new WorkError('the marker row of this repository needs a newer release; nothing is migrated')
    const ids = this.ids(repository)
    for (const id of ids)
      if (this.table.unreadable(ItemStore.rowKey(repository, id))) throw new WorkError(`Item ${id}: its row needs a newer release; nothing is migrated`)
    let stored = 0
    for (const file of files.values()) if ((await this.store(repository, file, producer, this.row(repository, file.id) ? 'update' : 'new')).changed) stored += 1
    for (const id of ids) if (!files.has(id)) await this.table.delete(ItemStore.rowKey(repository, id))
    await this.table.put(repository, { marker: { commit, items: files.size, at: new Date().toISOString() } })
    return { commit, items: files.size, stored, already: false }
  }

  /** The versions of an Item, oldest first, each with its producer and time. */
  history(repository: string, id: string): ItemVersion[] {
    const row = this.row(repository, id)
    if (!row) throw new WorkError(`Item ${id} has no version in the store`)
    return row.versions.map((artifact, index) => {
      const read = this.artifacts.get(artifact)
      const occurrence = read.state === 'stored' ? read.occurrences[0] : undefined
      return {
        artifact,
        producer: occurrence?.producer ?? { type: 'unknown', ref: 'unknown' },
        at: occurrence?.at ?? '',
        current: index === row.versions.length - 1,
      }
    })
  }
}
