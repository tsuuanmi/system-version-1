/**
 * ADR-0049 N+1: the Host reads Items only from its store, so a unit test that builds a scratch repository with `.system/items/<id>.yaml` files
 * migrates it, as the operator's `system items migrate` does: `migrate(dir)` stores the files of the repository's tip and writes its marker.
 * `readStatus` and `status` read that store (the same `ItemStore` the Host uses, over memory tables).
 */
import { Artifacts } from '@system/artifacts'
import { ITEM_KIND, itemSchema, type ItemFile } from '../src/item.ts'
import { WorkService } from '../src/index.ts'
import { GIT_TREE_KIND, TASK_KIND, gitTreeSchema, taskSchema } from '../src/kinds.ts'
import { ItemStore, type ItemsTable } from '../src/item-store.ts'
import { readStatus, readTipItemFiles, type StatusFile } from '../src/gate.ts'
import { repositoryConfig } from '../src/repository.ts'
import { identityOf } from '../src/repo-identity.ts'
import { memoryBlobStore, memoryRecordTable } from '../../testing/support/memory.ts'

export function storedItems() {
  const rows = new Map<string, never>()
  const table: ItemsTable = {
    get: (key) => rows.get(key),
    put: async (key, value) => void rows.set(key, value as never),
    delete: async (key) => rows.delete(key),
    keys: () => rows.keys(),
    unreadable: () => false,
    unreadableKeys: () => [],
  }
  const artifacts = new Artifacts(memoryRecordTable(), memoryBlobStore())
  artifacts.registerKind({ ...ITEM_KIND, content: itemSchema })
  const store = new ItemStore(table, artifacts)
  /** `status` of `path` from the store: `fetchAfterMs` defaults to the unfetched read the tests always used. */
  const read = (path: string, options: { fetchAfterMs?: number } = {}): Promise<StatusFile> => readStatus(path, { ...options, items: store })
  /** Stores the Item files at the tip `dir` is read at, then the marker. Returns the files. */
  async function migrate(dir: string): Promise<ReadonlyMap<string, ItemFile>> {
    const status = await readStatus(dir)
    const files = await readTipItemFiles(status.repository, status.commit)
    if (files.fileProblems.length) throw new Error(files.fileProblems.join('; '))
    const { remote } = await repositoryConfig(status.repository)
    await store.migrate(identityOf(status.repository, remote), files.itemFiles, status.commit, { type: 'operator', ref: 'tan' })
    return files.itemFiles
  }
  /** The current `item@1` Artifact of each Item of the repository at `dir`: what an operator's `artifact.confirm` names. */
  async function artifactsOf(dir: string): Promise<string[]> {
    const status = await readStatus(dir, { items: store })
    return [...(status.itemArtifacts?.values() ?? [])]
  }
  return { store, rows, read, migrate, artifactsOf }
}

/**
 * A `WorkService` over memory tables with the Host's Item store (what `Host` wires): `migrate(dir)` is `system items migrate`, and `writeItem` is item.new.
 * A test that built Items as files in a scratch repository commits them, then migrates the repository.
 */
export function itemService(
  artifacts?: Artifacts,
  works: { keys(): IterableIterator<string>; get(key: string): unknown } = { keys: () => [][Symbol.iterator](), get: () => undefined },
) {
  // given `artifacts` already hold the kinds of a Task and an Item
  const kinds = artifacts ?? new Artifacts(memoryRecordTable(), memoryBlobStore())
  if (!artifacts) for (const spec of [TASK_KIND, GIT_TREE_KIND, ITEM_KIND]) kinds.registerKind({ ...spec, content: contentOf(spec.kind) } as never)
  const rows = new Map<string, never>()
  const counter = new Map<string, { n: number }>()
  const items: ItemsTable = {
    get: (key) => rows.get(key),
    put: async (key, value) => void rows.set(key, value as never),
    delete: async (key) => rows.delete(key),
    keys: () => rows.keys(),
    unreadable: () => false,
    unreadableKeys: () => [],
  }
  const storage = {
    table: { keys: () => works.keys(), get: (k: string) => works.get(k), newer: () => [] },
    itemIds: { get: (k: string) => counter.get(k), put: async (k: string, v: { n: number }) => void counter.set(k, v), unreadable: () => false },
    items,
  }
  const service = new WorkService(undefined as never, kinds, storage as never)
  const caller = { type: 'human', operatorId: 'tan' } as const
  return {
    artifacts: kinds,
    service,
    migrate: (dir: string) => service.migrateItems(dir, caller),
    /** item.new: stores the Item (the repository is migrated, with no Items, when its tip has no `.system/items/`). */
    newItem: (dir: string, file: Omit<ItemFile, 'id'> & { id?: string }) => service.writeItem(dir, file, 'new', { caller }),
  }
}

const contentOf = (kind: string) => (kind === ITEM_KIND.kind ? itemSchema : kind === TASK_KIND.kind ? taskSchema : gitTreeSchema)
