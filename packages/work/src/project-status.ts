/**
 * ProjectStatus: the one reader of a repository's the Item files for the Host. `status`, `status.items`, the Ready count of `workers.list`
 * and the Gate's decisions all read the Item files (`readStatus`), the Works and the running release the same way; this module builds the
 * release-holds map once per read and derives the Items and the Ready count from one shared context (`statusContext`). Per request:
 * nothing is kept between reads except the process's answers of `releaseHolds` (`releaseMap`).
 */
import { anchorProblemsOfFiles, type TipReaders } from './tip-anchors.ts'
import { readStatus, type StatusFile } from './gate.ts'
import { DEFAULT_CLAIM_IDLE_DAYS, repositoryConfig } from './repository.ts'
import type { LiveAttempt } from './live.ts'
import type { Claim, WorkRecord } from './record.ts'
import type { Item } from './item.ts'
import { releaseMap, type ReleaseHolds } from './release-map.ts'
import type { NewerWork } from './tolerant.ts'
import { itemStates, readyCount, statusContext, type ItemState } from './status.ts'

export interface ProjectStatusOptions {
  records: WorkRecord[]
  claims?: Claim[]
  releaseHolds?: ReleaseHolds
  filter?: { state?: 'todo' | 'doing' | 'done'; item?: string }
  /** The live attempts of a Work, for the progress of a `doing` Item. */
  live?: (workId: string) => LiveAttempt[]
  /** Reads the Item files; default `readStatus` at the tip. The Host passes its own (`Host.readItems`), which reads a migrated repository from the store. */
  read?: (path: string) => Promise<StatusFile>
  /** ADR-0049 decision 6c: whether a stored `item@1` Artifact has a `confirmation@1`. Without it no Item awaits one. */
  confirmed?: (artifact: string) => boolean
  /** The Works a newer release wrote (`WorkService.newer`): their Items are `doing` and each Work is one note. */
  newer?: NewerWork[]
  /** The Items that come after themselves; default `cyclic`. A test counts the calls. */
  cyclic?: (items: Item[]) => Set<string>
  /** The git reads of the stale check; default `@system/git`. A test counts the calls. */
  readers?: TipReaders
}

/**
 * Flag what `itemStates` cannot see: a `todo` Item whose Anchor no longer holds at the tip `status` was read at is `stale`, and a Claim
 * with no Work for `claimIdleDays` (`.system/repository.yaml`) is idle. Report only, nothing is ended or deleted. A repository that cannot be read here flags nothing.
 */
async function flagged(status: StatusFile, items: ItemState[], now: number, readers?: TipReaders): Promise<ItemState[]> {
  if (!items.some((i) => i.state === 'todo' || i.claimedBy)) return items
  let idleMs = DEFAULT_CLAIM_IDLE_DAYS * 86_400_000
  try {
    idleMs = (await repositoryConfig(status.repository)).claimIdleDays * 86_400_000
  } catch {
    // an unreadable config keeps the default
  }
  // the whole Anchor rule `task.new` applies, over every todo Item's file at the one tip; a tip git cannot read flags nothing
  const files = new Map(
    items.filter((i) => i.state === 'todo').flatMap((i) => (status.itemFiles?.get(i.id) ? [[i.id, status.itemFiles.get(i.id)!] as const] : [])),
  )
  const ids = [...files.keys()]
  let problemsById: Map<string, string[]> | undefined
  if (ids.length) {
    try {
      const found = await anchorProblemsOfFiles(
        status.repository,
        status.commit,
        ids.map((id) => files.get(id)!),
        readers,
      )
      problemsById = new Map(ids.map((id, i) => [id, found[i]!]))
    } catch {
      // a tip git cannot read: no Item is flagged
    }
  }
  const out: ItemState[] = []
  for (const item of items) {
    let next = item
    const problems = problemsById?.get(item.id)
    if (problems?.length) next = { ...item, line: `${item.line}; stale: ${problems.join('; ')}`, stale: true, staleReason: problems }
    if (item.claimedBy && item.since !== undefined && now - Date.parse(item.since) > idleMs)
      next = { ...next, line: `${next.line}; claim idle`, idleClaim: true }
    out.push(next)
  }
  return out
}

/** ADR-0049 decision 6c: derive the selection and whether it awaits confirmation from the same stored version. */
function storedSelection(status: StatusFile, items: ItemState[], confirmed: ((artifact: string) => boolean) | undefined): ItemState[] {
  if (status.source !== 'store') return items
  return items.map((item) => {
    const artifact = status.itemArtifacts?.get(item.id)
    const file = status.itemFiles?.get(item.id)
    if (artifact !== undefined && file) item = { ...item, selection: { artifact, workflow: file.workflow ?? 'develop', paths: file.files.map((f) => f.path) } }
    const open = item.state === 'todo' || (item.state === 'doing' && item.workId === undefined)
    if (!confirmed || artifact === undefined || !open || confirmed(artifact)) return item
    return { ...item, line: `${item.line}; waits for a confirmation`, awaitsConfirmation: true as const }
  })
}

export interface ProjectStatus {
  /** The repository's top level, as the Item files names it. */
  repository: string
  /** The Items that pass `filter`, as data. */
  items: ItemState[]
  /** How the Item files was read, then its problems. */
  notes: string[]
  /** The Items as the files lists them, with their markers (`itemList`), whatever `filter` kept. */
  itemList: Item[]
  /** `store` for a repository migrated to the Host's store (its second note says so, ADR-0049 decision 6b), else `tip`. */
  source: 'store' | 'tip'
  problems: string[]
  /** The Items Ready (todo, nobody on them, not Blocked, not awaiting a confirmation when `confirmed` is given, not skipped by the two-failed-Works rule); `filter` does not change it. */
  readyCount: number
}

/** Read the Item files of the repository containing `repository` and derive its Items and Ready count from the Works, claims and the running release. */
export async function projectStatus(repository: string, options: ProjectStatusOptions): Promise<ProjectStatus> {
  const { records, claims = [], releaseHolds, filter = {}, live, read = readStatus, cyclic, newer = [] } = options
  const status = await read(repository)
  const released = await releaseMap(status, records, releaseHolds)
  const context = statusContext(status, records, cyclic, newer)
  const items = storedSelection(
    status,
    await flagged(status, itemStates(status, status.repository, records, live, filter, claims, released, context), Date.now(), options.readers),
    options.confirmed,
  )
  return {
    repository: status.repository,
    items,
    itemList: status.items,
    notes: [status.note, ...(status.notes ?? []), ...newer.map((w) => `${w.id} needs a newer release`), ...status.problems],
    source: status.source === 'store' ? 'store' : 'tip',
    problems: status.problems,
    readyCount: readyCount(status, status.repository, records, claims, released, context, (id) => {
      const artifact = status.itemArtifacts?.get(id)
      return options.confirmed !== undefined && status.source === 'store' && artifact !== undefined && !options.confirmed(artifact)
    }),
  }
}
