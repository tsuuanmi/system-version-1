/**
 * The Item gate: the one place that answers "may this Item get a Task, a Claim or a Work?" (ADR-0012: an Item's
 * state is derived from STATUS.md and the Works, never stored; the Host never picks an Item). It reads STATUS.md
 * (git, behind `readStatus`, which a test replaces), derives Ready, Blocked, busy and claimed, owns the Claim
 * table, and words every refusal. Reading is async and happens before the commit lane; deciding is synchronous
 * and runs in the lane, so "busy" cannot race.
 */
import { isDeepStrictEqual } from 'node:util'
import { identityOf, sameRepository } from './repo-identity.ts'
import type { ItemSource } from './item-store.ts'
import { parse as parseYaml } from 'yaml'
import { CLOCKS } from './clocks.ts'
import { ItemFinishedError, WorkError } from './errors.ts'
import { git, readManyAt, resolve, toplevel } from '@system/git'
import { batchPattern } from './branch-names.ts'
import { fetchOrigin, snapshot } from './git.ts'
import { repositoryConfig } from './repository.ts'
import { dependencyProblems, itemSchema, type Item, type ItemFile, type ParsedStatus } from './item.ts'
import type { Caller, Claim, WorkRecord } from './record.ts'
import { releaseMap } from './release-map.ts'
import { factsOf, type ItemRef } from './facts.ts'
import { activeWork, blockedText, itemBlockedBy, itemNote } from './status.ts'
import type { NewerWork } from './tolerant.ts'

const ITEMS_DIR = '.system/items/'

/** The claims on Items: one key per Item of a repository (see `claimKey`). */
export interface ClaimTable {
  get(key: string): Claim | undefined
  put(key: string, value: Claim): Promise<void>
  delete(key: string): Promise<boolean>
  keys(): IterableIterator<string>
  /** Rows a newer release wrote that this one cannot read (i-132): held, never replaced or deleted. */
  unreadable?(key: string): boolean
  unreadableKeys?(): string[]
}

export interface StatusFile extends ParsedStatus {
  /** The current versions of the Host's store for a migrated repository, by ID. */
  itemFiles?: ReadonlyMap<string, ItemFile>
  /** Where the Items were read from: `store` for a migrated repository (ADR-0049 decision 6b); absent for a repository without its marker, which has no Items. */
  source?: 'store'
  /** For a repository read from the store: the current `item@1` Artifact of each Item, by ID. */
  itemArtifacts?: ReadonlyMap<string, string>
  /** Internal identity for a synchronous re-read in the lane, without running git there. */
  itemStoreKey?: string
  /** Notes between `note` and `problems`: for a repository read from the store, the source and each file at the tip that differs from it. */
  notes?: string[]
  /** The repository's top level, as a Work's Task records it. */
  repository: string
  /** The tip it was read at. */
  commit: string
  /** The ref it was read from: `<remote>/<integration branch>` (`origin/dev` by default) when the repository has it, else the local branch. */
  ref: string
  /** One line saying which ref was read, whether `origin dev` was fetched for it and, if git can tell, how old the ref is. */
  note: string
}

/** When the remote-tracking ref was last updated (its newest reflog entry), if git has that. */
async function refAge(repository: string, ref: string): Promise<string | undefined> {
  try {
    const at = (await git(repository, ['log', '-g', '-1', '--format=%cI', `refs/remotes/${ref}`])).trim()
    const ms = Date.now() - Date.parse(at)
    if (!at || Number.isNaN(ms)) return undefined
    const hours = Math.max(0, Math.floor(ms / 3_600_000))
    return `updated ${hours < 48 ? `${hours} h` : `${Math.floor(hours / 24)} days`} ago, ${at}`
  } catch {
    return undefined
  }
}

/** `status` fetches `origin dev` when the last fetch of the repository (by this process) is older than `CLOCKS.statusFetchMaxAgeMs`, remembering failures too. */
const lastFetch = new Map<string, { at: number; error?: string }>()
const inFlight = new Map<string, Promise<Awaited<ReturnType<typeof fetchOrigin>>>>()

interface ReadStatusOptions {
  /** Fetch again when the last fetch is older than this (default `CLOCKS.statusFetchMaxAgeMs`); 0 always fetches. */
  fetchAfterMs?: number
  /** The Host's Item store: a repository that has its marker is read from it (ADR-0049); without it every repository is read at the tip. */
  items?: ItemSource
}

/** An Item as the status lists it: neutral of the file schema. */
function lineOf(data: ItemFile): Item {
  return {
    id: data.id,
    title: data.title,
    done: false,
    ...(data.after?.length ? { after: data.after } : {}),
    ...(data.released?.length ? { released: data.released } : {}),
    ...(data.intent ? { intent: data.intent } : {}),
    ...(data.workflow ? { workflow: data.workflow } : {}),
    ...(data.branch ? { branch: data.branch } : {}),
  }
}

/** The `.system/items/*.yaml` blobs at `commit`, by name, with their text. */
async function tipItemTexts(repository: string, commit: string): Promise<{ name: string; text: string | undefined }[]> {
  const out = await git(repository, ['ls-tree', '-z', `${commit}:.system/items`])
  const names = out
    .split('\0')
    .filter(Boolean)
    .map((entry) => {
      const tab = entry.indexOf('\t')
      const [, type] = entry.slice(0, tab).split(' ')
      return { type, name: entry.slice(tab + 1) }
    })
    .filter((e) => e.type === 'blob' && e.name.endsWith('.yaml'))
    .map((e) => e.name)
    .sort()
  const texts = await readManyAt(
    repository,
    commit,
    names.map((name) => `.system/items/${name}`),
  )
  return names.map((name, index) => ({ name, text: texts[index] }))
}

/** For a repository read from the store: each file of `.system/items/` at the tip that differs from the Item's current version (or has none). It is ignored. */
async function driftNotes(repository: string, commit: string, files: ReadonlyMap<string, ItemFile>): Promise<string[]> {
  const notes: string[] = []
  for (const { name, text } of await tipItemTexts(repository, commit)) {
    let raw: unknown
    try {
      raw = parseYaml(text ?? '')
    } catch {
      notes.push(`.system/items/${name}: differs from the store (not readable as YAML; ignored)`)
      continue
    }
    const id = name.slice(0, -'.yaml'.length)
    if (!files.has(id)) notes.push(`.system/items/${name}: differs from the store (Item ${id} has no version there; ignored)`)
    else if (!isDeepStrictEqual(raw, files.get(id))) notes.push(`.system/items/${name}: differs from the current version of Item ${id} in the store (ignored)`)
  }
  return notes
}

/** For `system items migrate`: the Item files of `.system/items/` at `commit` (none when the tip has no such directory), and the problems of single files. */
export async function readTipItemFiles(
  path: string,
  commit: string,
): Promise<ParsedStatus & { itemFiles: ReadonlyMap<string, ItemFile>; fileProblems: string[] }> {
  const repository = await toplevel(path)
  const { batchPrefix } = await repositoryConfig(repository)
  if (!(await hasItemsDirAt(repository, commit))) return { aim: [], items: [], problems: [], itemFiles: new Map(), fileProblems: [] }
  const batch = batchPattern(batchPrefix)
  const items: Item[] = []
  const problems: string[] = []
  const fileProblems: string[] = []
  // `problems` keeps every problem in file order, as it always has; `fileProblems` is the part that means a file holds no Item
  const bad = (problem: string) => {
    problems.push(problem)
    fileProblems.push(problem)
  }
  const itemFiles = new Map<string, ItemFile>()
  for (const { name, text } of await tipItemTexts(repository, commit)) {
    const path = `.system/items/${name}`
    let raw: unknown
    try {
      raw = parseYaml(text ?? '')
    } catch (error) {
      bad(`${path}: ${(error as Error).message}`)
      continue
    }
    const parsed = itemSchema.safeParse(raw)
    if (!parsed.success) {
      const why = parsed.error.issues.map((i) => `${i.path.join('.') || 'item'}: ${i.message}`).join('; ')
      bad(`${path}: ${why}`)
      continue
    }
    const data = parsed.data
    if (name !== `${data.id}.yaml`) {
      bad(`${path}: file name does not match id ${data.id}`)
      continue
    }
    if (itemFiles.has(data.id)) {
      bad(`${path}: Item ${data.id} is listed already`)
      continue
    }
    if (data.branch !== undefined && !batch.test(data.branch)) {
      problems.push(`${path}: Item ${data.id} has branch ${data.branch}: expected ${batchPrefix}<name>`)
    }
    itemFiles.set(data.id, data)
    items.push(lineOf(data))
  }
  problems.push(...dependencyProblems(items, (id) => `.system/items/${id}.yaml`))
  return { aim: [], items, problems, itemFiles, fileProblems }
}

export async function hasItemsDirAt(repository: string, commit: string): Promise<boolean> {
  const out = await git(repository, ['ls-tree', '-z', commit, '--', '.system/items'])
  return out
    .split('\0')
    .filter(Boolean)
    .some((entry) => entry.slice(0, entry.indexOf('\t')).split(' ')[1] === 'tree')
}

/**
 * `.system/items/` at the tip of the remote's integration branch (`origin/dev` by default, `.system/repository.yaml`) when the repository that contains
 * `path` has that remote-tracking ref, else of the local branch; read from git
 * and never from the working tree. Before reading it fetches `origin dev`
 * unless that was done within `fetchAfterMs`; a failed fetch is no refusal: the
 * ref it has is read and the note says the fetch failed and how old the ref is.
 */
export async function readStatus(path: string, options: ReadStatusOptions = {}): Promise<StatusFile> {
  const top = await toplevel(path)
  const { integrationBranch, remote: origin, batchPrefix } = await repositoryConfig(top)
  const was = lastFetch.get(top)
  const maxAge = options.fetchAfterMs ?? CLOCKS.statusFetchMaxAgeMs
  let fetched: string | undefined
  let failed: string | undefined
  if (maxAge > 0 && was !== undefined && Date.now() - was.at < maxAge) {
    if (was.error !== undefined) failed = was.error
    else fetched = `fetched ${Math.round((Date.now() - was.at) / 1000)} s ago`
  } else {
    let pending = inFlight.get(top)
    if (!pending) {
      pending = fetchOrigin(top, integrationBranch)
        .then((result) => {
          if (result.state === 'fetched') lastFetch.set(top, { at: Date.now() })
          else if (result.state === 'failed') lastFetch.set(top, { at: Date.now(), error: result.error })
          return result
        })
        .finally(() => {
          inFlight.delete(top)
        })
      inFlight.set(top, pending)
    }
    const result = await pending
    if (result.state === 'fetched') fetched = 'fetched just now'
    else if (result.state === 'failed') failed = result.error
  }
  const remote = (await resolve(top, `refs/remotes/${origin}/${integrationBranch}`)) !== undefined
  const ref = remote ? `${origin}/${integrationBranch}` : integrationBranch
  const { repository, commit } = await snapshot(top, remote ? `refs/remotes/${ref}` : integrationBranch)
  const age = remote && !fetched ? await refAge(repository, ref) : undefined
  const how = fetched ?? (failed ? `fetch failed (${failed}), not fetched: ${age ?? 'age unknown'}` : `not fetched: ${age ?? 'age unknown'}`)
  const note = `read ${ref} (${commit.slice(0, 12)})${remote ? `, ${how}` : `, no ${origin}/${integrationBranch} here`}`
  const identity = options.items ? identityOf(repository, origin) : undefined
  const marker = identity === undefined ? undefined : options.items!.marker(identity)
  if (marker) {
    // ADR-0049 decision 6b: a repository with its marker is read from the Host's store, and never from `.system/items/` again.
    const stored = options.items!.read(identity!)
    const batch = batchPattern(batchPrefix)
    const items = [...stored.files.values()].map(lineOf)
    const problems = [...stored.problems]
    for (const data of stored.files.values())
      if (data.branch !== undefined && !batch.test(data.branch)) problems.push(`item ${data.id}: has branch ${data.branch}: expected ${batchPrefix}<name>`)
    problems.push(...dependencyProblems(items, (id) => `item ${id}`))
    const hasDir = await hasItemsDirAt(repository, commit)
    return {
      repository,
      commit,
      ref,
      note,
      source: 'store' as const,
      notes: [
        `Items are read from the Host's store, not from ${ITEMS_DIR}: migrated at ${marker.commit.slice(0, 12)}, ${marker.items} Items (marker ${marker.at})`,
        ...(hasDir ? await driftNotes(repository, commit, stored.files) : []),
      ],
      aim: [],
      items,
      problems,
      itemFiles: stored.files,
      itemArtifacts: stored.artifacts,
      itemStoreKey: identity,
    }
  }
  // ADR-0049 decision 7 (N+1): a repository without its marker has no Items; its `.system/items/` is read only by `system items migrate`.
  const hasDir = await hasItemsDirAt(repository, commit)
  return {
    repository,
    commit,
    ref,
    note,
    notes: hasDir
      ? [`${ITEMS_DIR} on ${ref} holds Item files; they are not read until \`system items migrate\` (this repository has no Items in the Host's store)`]
      : [],
    aim: [],
    items: [],
    problems: [],
  }
}

/** The `who` a Pass claims as: `scheduled/<schedule name>`. */
const SCHEDULED_WHO = /^scheduled\/[A-Za-z0-9._-]+$/

const claimKey = (repository: string, item: string): string => `${repository}\n${item}`

/** A claim table in memory, for a gate built without one. */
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

/** A STATUS.md read for an Item's repository: the file, or why there is none (never thrown, so the decision can word it). */
interface Reading {
  repository?: string
  status?: StatusFile
  error?: unknown
  released?: (mergeCommit: string) => boolean | undefined
}

/** What deciding an Item for a Work gives the controller: the note for its Task, and what to do once the Work's record is written. */
export interface Decision {
  note: string
  /** A Work for the Item takes over a session's Claim on it. */
  taken(): Promise<void>
}

/** The decision for one Item, made in the commit lane from a STATUS.md read before it; throws a `WorkError` to refuse. */
export type Decide = (item: ItemRef, expectedItemArtifact?: string, context?: string[]) => Decision

export interface GateOptions {
  /** The Works, as they are now. */
  records: () => WorkRecord[]
  /** The Works a newer release wrote (i-49): an Item one names is busy, whatever its record says. */
  newer?: () => NewerWork[]
  claims?: ClaimTable
  /** Reads a repository's STATUS.md; default `readStatus` (git). */
  readStatus?: (path: string) => Promise<StatusFile>
  /** In the lane: verify a caller's selection against the current Item and the Task carrying it. */
  checkSelection?: (status: StatusFile, item: string, expected: string, context: string[]) => void
  /** The commit of a stored change, for the note's earlier Works. */
  commitOf?: (id: string) => string | undefined
  /** Whether `commit` is in the running release of `repository`: false when not, undefined when unknown. */
  releaseHolds?: (repository: string, commit: string) => Promise<boolean | undefined>
}

const unreadable = (repository: string, error: unknown): string =>
  `Items of ${repository} could not be read: ${(error as Error).message.replace(/\s+/g, ' ').trim()}; to go on without it, give force`
const noLine = (item: string, status: Pick<StatusFile, 'repository'>): string =>
  `Item ${item} has no version in the Host's store for ${status.repository}; to go on without it, give force`

export class ItemGate {
  private readonly claimed: ClaimTable
  private readonly read: (path: string) => Promise<StatusFile>
  private readonly options: GateOptions

  constructor(options: GateOptions) {
    this.options = options
    this.claimed = options.claims ?? memoryClaims()
    this.read = options.readStatus ?? readStatus
  }

  private async reading(repository: string, item?: string): Promise<Reading> {
    try {
      const status = await this.read(repository)
      const released = await releaseMap(status, this.options.records(), this.options.releaseHolds, { of: item ? [item] : [] })
      return { repository, status, released }
    } catch (error) {
      return { repository, error }
    }
  }

  /** The line check for an Item of a repository: STATUS.md readable, a line for the Item, not Blocked. */
  private refuse(item: string, reading: Reading, blockedEnd: string): void {
    if (!reading.status) throw new WorkError(unreadable(reading.repository!, reading.error))
    const { status } = reading
    if (!status.items.some((i) => i.id === item)) throw new WorkError(noLine(item, status))
    const why = itemBlockedBy(status, status.repository, this.options.records(), item, reading.released)
    if (why) throw new WorkError(`Item ${item} is ${blockedText(why)}; ${blockedEnd}`)
  }

  /** A Work a newer release wrote that names `item` (read leniently from its `admitted` event): the Item is doing, never free. */
  private frozenFor(item: ItemRef): NewerWork | undefined {
    return this.options.newer?.().find((w) => w.item?.id === item.id && sameRepository(w.item.repository, item.repository))
  }

  private busy(item: ItemRef): WorkRecord | undefined {
    return activeWork(this.options.records(), item)
  }

  /**
   * Before the lane: read the STATUS.md for an Item a Work is to be admitted for (async, git). Returns the decision to
   * run in the lane, or undefined when the Task names no Item.
   */
  async deciding(item: ItemRef | undefined, force?: boolean): Promise<Decide | undefined> {
    if (!item) return undefined
    const reading: Reading = item.repository ? await this.reading(item.repository, item.id) : {}
    return (named, expectedItemArtifact, context) => {
      if (expectedItemArtifact !== undefined) {
        if (!reading.status || !this.options.checkSelection) throw new WorkError(`Item ${named.id}: cannot verify the selected version`)
        this.options.checkSelection(reading.status, named.id, expectedItemArtifact, context ?? [])
      }
      if (!force || expectedItemArtifact !== undefined) {
        const frozen = this.frozenFor(named)
        if (frozen)
          throw new WorkError(`Item ${named.id} already has Work ${frozen.id} (needs a newer release); to run another on purpose, give force (--force)`)
        const busy = this.busy(named)
        if (busy)
          throw new WorkError(
            `Item ${named.id} already has Work ${busy.id} (${busy.state.status}, ${factsOf(busy).account ?? 'no Worker yet'}); to run another on purpose, give force (--force)`,
          )
        if (named.repository) this.refuse(named.id, reading, 'to run it on purpose, give force (--force)')
      }
      return {
        note: itemNote(named, this.options.records(), this.options.commitOf, reading.status, reading.released),
        taken: async () => {
          if (named.repository) await this.claimed.delete(this.keyOf(named.repository, named.id))
        },
      }
    }
  }

  /** `task.new`: refuse an Item of a repository that is Blocked, has no line or has no readable STATUS.md, unless `force`. */
  async checkTask(item: string | undefined, repository: string | undefined, force?: boolean): Promise<void> {
    if (!item || !repository || force) return
    const reading = await this.reading(repository, item)
    this.refuse(item, reading, 'to store its Task on purpose, give force')
    // itemid-1: a new Item cannot take the ID of a finished one (a Work record keeps only the Item's ID and repository).
    const named = reading.status!.repository
    const finished = this.options.records().find((r) => {
      const facts = factsOf(r)
      return r.state.status === 'succeeded' && (facts.merged || facts.finishedItem) && facts.item?.id === item && sameRepository(facts.item.repository, named)
    })
    if (finished) throw new ItemFinishedError(item, finished.id)
  }

  /** Before the lane, for `item.claim`: the repository as STATUS.md names it; refused without a line unless `force`. */
  async claimTarget(repository: string, item: string, force?: boolean): Promise<string> {
    const reading = await this.reading(repository)
    if (force) return reading.status?.repository ?? repository
    if (!reading.status) throw new WorkError(unreadable(repository, reading.error))
    if (!reading.status.items.some((i) => i.id === item)) throw new WorkError(noLine(item, reading.status))
    return reading.status.repository
  }

  /**
   * End the Claim on an Item: `caller`'s own (or a `scheduled/<name>` one they hold the same `who` of), or anyone's with `force`.
   * Refused when there is no Claim. Call it in the commit lane.
   */
  async release(repository: string, item: string, caller: Caller, force = false, who?: string): Promise<Claim> {
    const holder = who ?? caller.operatorId
    this.refuseUnreadable(repository, item)
    const held = this.claimed.get(this.keyOf(repository, item))
    if (!held) throw new WorkError(`Item ${item} has no Claim to release`)
    if (held.who !== holder && !force)
      throw new WorkError(`Item ${item} is claimed by ${held.who}, not ${holder}; to release it on purpose, give force (--force)`)
    await this.claimed.delete(this.keyOf(repository, item))
    return held
  }

  /** The key of the Claim on an Item: the stored row of the same repository (itemrepo: any checkout of it), else the key of this path. */
  private keyOf(repository: string, item: string): string {
    const rows = [...this.claimed.keys(), ...(this.claimed.unreadableKeys?.() ?? [])]
    const wanted = claimKey(repository, item)
    if (rows.includes(wanted)) return wanted
    return (
      rows.find((key) => {
        const at = key.lastIndexOf('\n')
        return key.slice(at + 1) === item && sameRepository(key.slice(0, at), repository)
      }) ?? wanted
    )
  }

  /** The claims on Items, by session. */
  claims(): Claim[] {
    const newer = (this.claimed.unreadableKeys?.() ?? []).map((key): Claim => {
      const at = key.lastIndexOf('\n')
      return { repository: key.slice(0, at), item: key.slice(at + 1), who: 'a newer release', at: '' }
    })
    return [...[...this.claimed.keys()].map((key) => this.claimed.get(key)!), ...newer]
  }

  /** i-132: a claim row this release cannot read counts as held, with or without force. */
  private refuseUnreadable(repository: string, item: string): void {
    if (this.claimed.unreadable?.(this.keyOf(repository, item)))
      throw new WorkError(`Item ${item} is claimed by a newer release (needs a newer release); its claim is not changed`)
  }

  /**
   * Claim an Item for `caller` before submitting a Work for it. Refused while a Work for the Item is running or held,
   * and while another caller holds the claim unless `force`; `force` also lifts the refusal for a Work a newer release wrote. Call it in the commit lane.
   */
  async claim(repository: string, item: string, caller: Caller, force = false, who?: string): Promise<Claim> {
    if (who !== undefined && !SCHEDULED_WHO.test(who)) throw new WorkError(`who must be scheduled/<name>, not ${who}`)
    const holder = who ?? caller.operatorId
    this.refuseUnreadable(repository, item)
    const frozen = force ? undefined : this.frozenFor({ id: item, repository })
    if (frozen) throw new WorkError(`Item ${item} already has Work ${frozen.id} (needs a newer release); to claim it on purpose, give force (--force)`)
    const busy = this.busy({ id: item, repository })
    if (busy) throw new WorkError(`Item ${item} already has Work ${busy.id} (${busy.state.status}, ${factsOf(busy).account ?? 'no Worker yet'})`)
    const held = this.claimed.get(this.keyOf(repository, item))
    if (held && held.who !== holder && !force)
      throw new WorkError(`Item ${item} is claimed by ${held.who} since ${held.at}; to take it over on purpose, give force (--force)`)
    const claim: Claim = { repository, item, who: holder, at: new Date().toISOString() }
    await this.claimed.put(this.keyOf(repository, item), claim)
    return claim
  }
}
