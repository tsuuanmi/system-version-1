/**
 * The `work` row: provides `ctx.capabilities` (the Worker and verifier
 * registry) and `ctx.work` (what the Host core is built over) over the DSH
 * storage domain `system_work`, one key per Work (ADR-0004 decision 9).
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { mkdir, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { z } from 'zod'
import type { Context } from '@deepseek-ai/cordis'
import { parse as parseYaml, stringify as stringifyYaml } from 'yaml'
import Schema from '@deepseek-ai/schemastery'
import { defineDomain, domainTable } from '@deepseek-ai/dsh-storage-domain'
import { isUnreadable, readStored, type Artifacts, type Envelope } from '@system/artifacts/contract'
import { guardedWorkTable, type GuardedWorkTable, type NewerWork, type RawWorkTable } from './tolerant.ts'
import { SPEC_KIND, SPEC_SCHEMA_VERSION, resolvedSpecSchema, type SpecStore, type WorkTable } from './controller.ts'
import { putVerdict } from './verification.ts'
import { CONVERSATION_KIND, conversationSchema } from './conversation.ts'
import { changedTests } from './changed-tests.ts'
import { exists, remoteRef } from './refs.ts'
import { identityOf, repositoryKey, sameRepository } from './repo-identity.ts'
import { git, listTree, readAt, readManyAt, resolve, toplevel } from '@system/git'
import { ensureOriginBranch, fetchOrigin, freshBranch, milestoneItems, snapshot } from './git.ts'
import { batchPattern, parseRepositoryConfig } from './repository.ts'
import { repoRef } from './refs.ts'
import { OperatorRecords, recordKind, registerRecordKinds } from './operator-records.ts'
import { hasItemsDirAt, readStatus, readTipItemFiles, type ClaimTable, type GateOptions, type StatusFile } from './gate.ts'
import { REPOSITORY_FILE } from './repository.ts'
import { installRepoConfigSource, storedConfig } from './repo-config-source.ts'
import { CHECKS_FILE } from './checks-file.ts'
import { draftChecks } from './draft-checks.ts'
import {
  REPO_CONFIG_KIND,
  RepoConfigStore,
  configOfFiles,
  repoConfigRowSchema,
  repoConfigSchema,
  type RepoConfigFile,
  type RepoConfigInput,
  type RepoConfigTable,
  type RepoConfigView,
} from './repo-config.ts'
import { isDeepStrictEqual } from 'node:util'
import { ItemStore, itemsRowSchema, type ItemVersion, type ItemsTable } from './item-store.ts'
import { AnchorError, WorkError } from './errors.ts'
import { doneWhenFileTests, itemFileAnchorProblems } from './anchors.ts'
import { noLane, type Lane } from './lane.ts'
import { Host, type CommandsTable, type HostOptions } from './host.ts'
import { ITEM_KIND, itemSchema, type Item, type ItemFile } from './item.ts'
import { DEFAULT_STALL_MINUTES } from './live.ts'
import { DEFAULT_MAX_CPU_PRESSURE, type PressureReader } from './pressure.ts'
import { GIT_TREE_KIND, TASK_KIND, VERDICT_KIND, gitTreeSchema, taskSchema, verdictSchema, type GitTreeContent, type Task, type Verdict } from './kinds.ts'
import type { Caller, WorkRecord } from './record.ts'
import { factsOf } from './facts.ts'
import { isDone, statusContext, worksIndex } from './status.ts'
import { claimSchema, workRecordSchema } from './record.ts'
import { Capabilities } from './registry.ts'
import type { ResolvedSpec } from './workflow.ts'
import { anchorProblemsOfFiles } from './tip-anchors.ts'

/** The Anchor rule over an `item@1` file at `commit` of the repository at `top`. */
async function anchorProblemsAt(top: string, commit: string, file: ItemFile): Promise<string[]> {
  return (await anchorProblemsOfFiles(top, commit, [file]))[0]!
}

/** What other packages import from `@system/work` (everything else is reached through `@system/work/contract` or stays inside the row). */
export { type Admission, type SpecStore, type WorkChange, WorkController, type WorkTable, resolvedSpecSchema } from './controller.ts'
export { CONVERSATION_KIND, type Conversation, NOTICE, addConversation, conversationSchema } from './conversation.ts'
export { type FailureFields } from './failure.ts'
export { NewerReleaseError, type NewerWork } from './tolerant.ts'
export { pin, snapshot } from './git.ts'
export { type QuotaReading } from './headroom.ts'
export { Host, type CommandsTable, type HostOptions } from './host.ts'
export { type LiveAttempt } from './live.ts'
export { type RangeReport } from './measures.ts'
export { type OutsideRun } from './outside.ts'
export { type Failure } from './summary.ts'
export { GIT_TREE_KIND, type GitTreeContent, TASK_KIND, type Task, VERDICT_KIND, type Verdict, gitTreeSchema, taskSchema, verdictSchema } from './kinds.ts'
export {
  type AttemptSummary,
  type Caller,
  type ExecutorRecord,
  type FinalResult,
  type PortCause,
  TERMINAL,
  type UsageObserved,
  type WorkEvent,
  type WorkRecord,
  type WorkState,
} from './record.ts'
export {
  Capabilities,
  type EffectIntent,
  type EffectOutcome,
  type Progress,
  type Reconciled,
  type Tier,
  type VerifierPort,
  type VerifyRequest,
  type VerifyResult,
  type WorkerPort,
  type WorkerRequest,
  type WorkerResult,
} from './registry.ts'
export { usageRecord } from './usage.ts'
export { type VerificationStore, putVerdict } from './verification.ts'
export { type ResolvedSpec, directTask, parseWorkflow, resolve } from './workflow.ts'

export const name = 'system-work'
export const inject = ['storageDomain', 'artifacts']

/** The highest `i-<n>` the Host allocated for a repository (ADR-0041), by repository identity (`identityOf`, repo-identity.ts). */
const itemIdsSchema = z.object({ n: z.number().int().nonnegative() }).strict()
export interface ItemIdsTable {
  get(key: string): { n: number } | undefined
  put(key: string, value: { n: number }): Promise<void>
  /** True when the row is there but this release cannot read it: a newer release's, never replaced (i-132). */
  unreadable(key: string): boolean
}
/** i-52: the first successful result of a command by its `commandId`; one row per `item.new`, `defect.add`, `defect.withdraw`, `artifact.confirm` and `release.approve` with a `commandId`, never pruned. */
const commandSchema = z.object({ args: z.string(), result: z.unknown() }).strict()
export const workDomain = defineDomain({
  name: 'system_work',
  version: 1,
  // Every table reads through `readStored` (Item i-39): a key this release does not know is dropped, anything else is an `UnreadableRecord`, so no stored row stops the open.
  tables: {
    work: domainTable(readStored(workRecordSchema)),
    claims: domainTable(readStored(claimSchema)),
    item_ids: domainTable(readStored(itemIdsSchema)),
    commands: domainTable(readStored(commandSchema)),
    // ADR-0049: the Items of the Host's store, and one migration marker per repository (item-store.ts)
    items: domainTable(readStored(itemsRowSchema)),
    // ADR-0052: a repository's checks and settings, one `repo-config@1` row per repository (repo-config.ts)
    repo_config: domainTable(readStored(repoConfigRowSchema)),
  },
})

/**
 * A table whose unreadable rows (a newer release's) count as held (i-132): `get` and `keys` skip them, `unreadable` and `unreadableKeys` name them,
 * `put` refuses to replace one and `delete` leaves it, so its stored bytes never change.
 */
export function readable(table: {
  get(key: string): unknown
  put(key: string, value: never): Promise<void>
  delete(key: string): Promise<boolean>
  keys(): IterableIterator<string>
}) {
  const unreadable = (key: string) => isUnreadable(table.get(key))
  return {
    get: (key: string) => {
      const value = table.get(key)
      return isUnreadable(value) ? undefined : value
    },
    put: async (key: string, value: never) => {
      if (unreadable(key)) throw new WorkError(`row ${JSON.stringify(key)} needs a newer release; it is not replaced`)
      await table.put(key, value)
    },
    delete: async (key: string) => (unreadable(key) ? false : table.delete(key)),
    keys: () => [...table.keys()].filter((key) => !unreadable(key))[Symbol.iterator](),
    unreadable,
    unreadableKeys: () => [...table.keys()].filter(unreadable),
  }
}

const AUTO_ID = /^i-([0-9]+)$/

/** The row's configuration. */
export interface Config {
  /** How long a running attempt may be quiet before the Host reports it stalled; default `DEFAULT_STALL_MINUTES` (10). */
  stallMinutes: number
  /** Admission of attempts (psi-1). */
  admission: {
    /** The Host opens no new attempt while `/proc/pressure/cpu` "some avg60" is above this percent; default `DEFAULT_MAX_CPU_PRESSURE` (30). Off without that file. */
    maxCpuPressure: number
  }
  /** Approvals through `system mcp` (ADR-0036): a switch for each kind (default on) and the clients that may give them (default `['claude-code']`). */
  approval: ApprovalPolicy
}

/** What the profile says of an Approval given through `system mcp`; the Host refuses one the policy does not allow. */
export interface ApprovalPolicy {
  /** The decision on held Works (`approval.decide`). */
  heldWork: boolean
  /** A verify step asked again (`work.verifyAgain`). */
  verifyAgain: boolean
  /** A release approved at a commit (`release.approve`). */
  releaseApprove: boolean
  /** An Account rechecked or signed in remotely (`workers.recheck`, `workers.loginRemote`, ADR-0038). A profile without it reads as on. */
  accounts: boolean
  /** The names (`clientInfo`) of the MCP clients that see the tools. */
  clients: string[]
  /** Whether the client asks the person at every call of `approval.decide`, `work.verifyAgain` and `release.approve` (ADR-0045, temporary). */
  confirm: boolean
}
export const DEFAULT_APPROVAL: ApprovalPolicy = {
  heldWork: true,
  verifyAgain: true,
  releaseApprove: true,
  accounts: true,
  clients: ['claude-code'],
  confirm: true,
}
export const Config: Schema<Config> = Schema.object({
  stallMinutes: Schema.number()
    .min(0)
    .default(DEFAULT_STALL_MINUTES)
    .description('Minutes a running attempt may produce no activity before the Host emits a stall notice.'),
  admission: Schema.object({
    maxCpuPressure: Schema.number()
      .min(0)
      .default(DEFAULT_MAX_CPU_PRESSURE)
      .description('Maximum /proc/pressure/cpu some avg60 percentage above which the Host holds new attempts.'),
  })
    .default({ maxCpuPressure: DEFAULT_MAX_CPU_PRESSURE })
    .description('Admission controls that decide whether the Host may start a new attempt.'),
  approval: Schema.object({
    heldWork: Schema.boolean().default(true).description('Whether a held Work may be approved or denied through `system mcp`.'),
    verifyAgain: Schema.boolean().default(true).description('Whether a verify step may be asked again through `system mcp`.'),
    releaseApprove: Schema.boolean().default(true).description('Whether a release may be approved through `system mcp`.'),
    accounts: Schema.boolean()
      .default(true)
      .description('Whether an Account may be rechecked or signed in remotely through `system mcp` (`workers.recheck`, `workers.loginRemote`).'),
    clients: Schema.array(Schema.string()).default(['claude-code']).description('Names of the MCP clients (their `clientInfo`) that see the approval tools.'),
    confirm: Schema.boolean()
      .default(true)
      .description('Whether the client asks the person at every call of `approval.decide`, `work.verifyAgain` and `release.approve` (ADR-0045; temporary).'),
  })
    .default(DEFAULT_APPROVAL)
    .description('Approvals through `system mcp` (ADR-0036).'),
})

/** What `item.new` and `item.update` take beside the Item: the caller (the producer of the Artifact), the commit lane and, for an update, the Artifact the caller read. */
export interface ItemWriteOptions {
  caller?: Caller
  lane?: Lane
  base?: string
}

/** What the Host core is built over: the row's own table and specs. */
interface HostStorage {
  table: GuardedWorkTable
  claims: ClaimTable
  itemIds: ItemIdsTable
  commands: CommandsTable
  items: ItemsTable
  repoConfig?: RepoConfigTable
  specs: SpecStore
}

/** What the Host serves besides Works: inputs for Tasks, and the Host core itself. */

export class WorkService {
  private readonly capabilities: Capabilities
  private readonly artifacts: Artifacts
  private readonly storage: HostStorage
  private readonly config: Config
  /** The Items of the Host's store (ADR-0049); absent in a service built without storage. */
  private readonly items: ItemStore | undefined
  /** The repositories' configs of the Host's store (ADR-0052); absent in a service built without storage. */
  private readonly repoConfigs: RepoConfigStore | undefined
  /** The operator's records (Intents, Escaped defects, confirmations, release approvals). */
  readonly operatorRecords: OperatorRecords

  constructor(
    capabilities: Capabilities,
    artifacts: Artifacts,
    storage: HostStorage,
    config: Config = { stallMinutes: DEFAULT_STALL_MINUTES, admission: { maxCpuPressure: DEFAULT_MAX_CPU_PRESSURE }, approval: DEFAULT_APPROVAL },
  ) {
    this.capabilities = capabilities
    this.artifacts = artifacts
    this.storage = storage
    this.config = config
    this.items = storage?.items ? new ItemStore(storage.items, artifacts) : undefined
    this.repoConfigs = storage?.repoConfig ? new RepoConfigStore(storage.repoConfig, artifacts) : undefined
    // the readers of a repository's config (verifiers, effects, the report) in this process read the row through the store (ADR-0052)
    if (this.repoConfigs) {
      const store = this.repoConfigs
      installRepoConfigSource((key) => store.stored(key))
    }
    this.operatorRecords = new OperatorRecords(artifacts)
  }

  /** The profile's policy for Approvals through `system mcp`. */
  approvalPolicy(): ApprovalPolicy {
    return { ...DEFAULT_APPROVAL, ...this.config.approval }
  }

  /** The Host core over this row's table, specs and capabilities (PROP-0004 C1): takes the lock for `home`, then recovers. */
  startHost(
    home: string,
    options: { releaseHolds?: GateOptions['releaseHolds']; cpuPressure?: PressureReader; logger?: HostOptions['logger'] } = {},
  ): Promise<Host> {
    // the Host reads Items through the store, not through its table
    const { items: _table, repoConfig: _config, ...storage } = this.storage
    return Host.start({
      home,
      capabilities: this.capabilities,
      ...storage,
      checkSelection: this.checkSelection.bind(this),
      ...(this.items ? { items: this.items } : {}),
      stallMinutes: this.config.stallMinutes,
      maxCpuPressure: this.config.admission.maxCpuPressure,
      ...(options.cpuPressure ? { cpuPressure: options.cpuPressure } : {}),
      ...(options.releaseHolds ? { releaseHolds: options.releaseHolds } : {}),
      ...(options.logger ? { logger: options.logger } : {}),
    })
  }

  /** The Work table's keys and records, read-only, for the operator's store walk (`system doctor --store`). */
  records(): Pick<WorkTable, 'keys' | 'get'> {
    return this.storage.table
  }

  /** The Works a newer release wrote: frozen (read without keys this release does not know) or unreadable. */
  newer(): NewerWork[] {
    return this.storage.table.newer()
  }

  /**
   * ckt-8: the Task of the integration Work of Batch branch `branch`: its base is the tip of the remote's integration branch (fetched now), so the Work's
   * checks are pinned from it, and its instructions name the branch and the Items merged into it since it was cut.
   */
  async milestoneTask(repository: string, branch: string, caller: Caller): Promise<{ task: string; base?: string; items: string[] }> {
    const repo = await repoRef(repository)
    const { integrationBranch, batchPrefix, remote } = repo.config
    if (!batchPattern(batchPrefix).test(branch)) throw new WorkError(`${branch}: a Batch branch is ${batchPrefix}<name> (lower case letters, digits and -)`)
    const items = await milestoneItems(repo, branch)
    const instructions = [
      `Integrate Batch ${branch} into ${integrationBranch}.`,
      `Merge \`${remote}/${branch}\` into this tree: the working directory is the tip of ${remote}/${integrationBranch}. Run \`git merge --no-commit --no-ff ${remote}/${branch}\` (not --squash: the branch's commits must become ancestors of the result), resolve every conflict so that the result keeps what both sides mean, and leave the result in the working tree (do not commit; System captures it).`,
      `Change nothing else. System then runs the checks of the merge_group event on the result and merges it into ${integrationBranch} only when they pass.`,
      `Items merged into ${branch} since it was cut: ${items.length ? items.join(', ') : 'none found'}.`,
    ].join('\n\n')
    const made = await this.newTask(instructions, repository, `${remote}/${integrationBranch}`, caller)
    return { task: made.task, base: made.base, items }
  }

  /** Writes of new Items go one at a time: two `item.new` calls never read the same count. */
  private writing: Promise<unknown> = Promise.resolve()

  /**
   * `item.new` and `item.update` (ADR-0033 decision 5, ADR-0049): check `file` against `itemSchema` (the caller did) and its Anchors at the tip of the
   * integration branch. For a migrated repository (its marker row exists) store it as an `item@1` Artifact and point the Item's row at it, in the commit lane
   * (`options.lane`), the Artifact first (decision 6a); `options.base`, the Artifact the caller read, must still be the row's. Nothing is written into the checkout.
   * A repository without its marker is migrated by its first `item.new` (0 Items, the tip) when its tip has no `.system/items/`; when it has, both calls are
   * refused naming `system items migrate` (ADR-0049 settled 5). Nothing is written into a checkout.
   * ADR-0041: `item.new` given an Item without `id` gives it `i-<n>`, one more than the highest the repository has had (see `highestItemNumber`).
   */
  async writeItem(
    repository: string,
    file: Omit<ItemFile, 'id'> & { id?: string },
    mode: 'new' | 'update',
    options: ItemWriteOptions = {},
  ): Promise<{ path: string; yaml: string; id: string; warnings: string[]; artifact?: string }> {
    if (mode === 'update') {
      if (file.id === undefined) throw new WorkError('item.update needs the id of the Item to replace')
      return this.write(repository, file as ItemFile, mode, options)
    }
    const run = this.writing.then(() => this.write(repository, file, mode, options))
    this.writing = run.catch(() => undefined)
    return run
  }

  private async write(
    repository: string,
    given: Omit<ItemFile, 'id'> & { id?: string },
    mode: 'new' | 'update',
    options: ItemWriteOptions,
  ): Promise<{ path: string; yaml: string; id: string; warnings: string[]; artifact?: string }> {
    if (!this.items) throw new WorkError('this Host has no Item store')
    if (!options.caller) throw new WorkError('item.new and item.update need the caller (the producer of the Artifact)')
    const caller = options.caller
    const lane = options.lane ?? noLane
    let status = await readStatus(repository, { fetchAfterMs: 0, items: this.items })
    const key = identityOf(status.repository, (await repoRef(status.repository)).config.remote)
    if (status.source !== 'store') {
      // ADR-0049 decision 7 (settled 5): the Items of a repository whose tip has `.system/items/` are imported only by `system items migrate`; a new
      // repository is migrated, with no Items, by its first item.new.
      const migrate = `${status.repository} is not migrated and its tip has .system/items/ (system items migrate imports those files)`
      if (mode === 'update') throw new WorkError(`${migrate}; item.update needs its Items in the store`)
      if (await hasItemsDirAt(status.repository, status.commit)) throw new WorkError(`${migrate}; item.new needs its Items in the store`)
      if (options.base !== undefined) throw new WorkError('base is the Artifact of an Item in the store; this repository has none yet')
      await lane(`items.migrate ${key}`, () => this.items!.migrate(key, new Map(), status.commit, { type: 'operator', ref: caller.operatorId }))
      status = await readStatus(repository, { fetchAfterMs: 0, items: this.items })
    }
    const id = given.id ?? `i-${(await this.highestItemNumber(status, key)) + 1}`
    const file = { ...given, id } as ItemFile
    const n = Number(AUTO_ID.exec(id)?.[1] ?? 0)
    const listed = status.items.some((i) => i.id === id)
    if (mode === 'new' && listed) throw new WorkError(`Item ${id} exists already in the store; item.update replaces it`)
    if (mode === 'update' && !listed) throw new WorkError(`Item ${id} has no version in the store; item.new makes one`)
    const problems = await anchorProblemsAt(status.repository, status.commit, file)
    if (problems.length) throw new AnchorError(id, problems)
    const section = async () => {
      const done = await this.items!.store(key, file, { type: 'operator', ref: caller.operatorId }, mode, options.base)
      if (mode === 'new' && !this.storage.itemIds.unreadable(key) && n > (this.storage.itemIds.get(key)?.n ?? 0)) await this.storage.itemIds.put(key, { n })
      return done
    }
    const done = await lane(`item.${mode} ${id}`, section)
    return { path: `store:${id}`, yaml: stringifyYaml(file), id, warnings: this.overlapWarnings(status, file), artifact: done.artifact }
  }

  /**
   * `items.migrate` (ADR-0049 decision 7): store each Item file at the fetched tip as an `item@1` Artifact and a row, then the repository's marker, in the
   * commit lane. A repository that has its marker is left as it is; a rerun after an interruption makes the rows match the tip (R9 B2).
   */
  async migrateItems(
    repository: string,
    caller: Caller,
    lane: Lane = noLane,
  ): Promise<{ repository: string; commit: string; items: number; stored: number; already: boolean }> {
    if (!this.items) throw new WorkError('this Host has no Item store')
    const status = await readStatus(repository, { fetchAfterMs: 0 })
    const read = await readTipItemFiles(status.repository, status.commit)
    if (read.fileProblems.length) throw new WorkError(`${read.fileProblems.join('; ')}; fix or remove the files first, nothing is migrated`)
    const key = identityOf(status.repository, (await repoRef(status.repository)).config.remote)
    const done = await lane(`items.migrate ${key}`, () => this.items!.migrate(key, read.itemFiles, status.commit, { type: 'operator', ref: caller.operatorId }))
    return { repository: status.repository, ...done }
  }

  /** The store of repository configs, or why this Host has none. */
  private configStore(): RepoConfigStore {
    if (!this.repoConfigs) throw new WorkError('this Host has no repository config store')
    return this.repoConfigs
  }

  /** The row key of the repository that contains `repository` (`repositoryKey`: its `origin` URL, else its git common directory). */
  private async configKey(repository: string): Promise<{ top: string; key: string }> {
    const top = await toplevel(repository)
    return { top, key: repositoryKey(top) }
  }

  /**
   * `repo.import` (ADR-0052 decision 9): store the repository's `.system/repository.yaml` and `.system/checks.yaml` at the fetched integration tip as the
   * first `repo-config@1` version, approved by the importing human, and write the row last. A repository that has a row is left as it is when its files
   * say what the store says, and refused when they differ: the files are ignored from the first import on.
   */
  async repoImport(
    repository: string,
    caller: Caller,
    lane: Lane = noLane,
  ): Promise<{ repository: string; artifact: string; commit: string; already: boolean }> {
    const store = this.configStore()
    const status = await readStatus(repository, { fetchAfterMs: 0 })
    const [repositoryText, checksText] = await readManyAt(status.repository, status.commit, [REPOSITORY_FILE, CHECKS_FILE])
    const config = configOfFiles(repositoryText, checksText)
    const { key } = await this.configKey(status.repository)
    return lane(`repo.import ${key}`, async () => {
      const row = store.row(key)
      if (row) {
        if (!isDeepStrictEqual(store.read(key)?.config, config))
          throw new WorkError(
            `${status.repository} has a config in the store (${row.artifact}) that its files at ${status.commit.slice(0, 12)} differ from; the files are ignored, repo.config.set changes the store`,
          )
        return { repository: status.repository, artifact: row.artifact, commit: status.commit, already: true }
      }
      const done = await store.store(key, config, { type: 'operator', ref: caller.operatorId }, { approve: true })
      return { repository: status.repository, artifact: done.artifact, commit: status.commit, already: false }
    })
  }

  /** `repo.add` (ADR-0052 decision 7): the config drafted from the repository's CI workflows at its integration tip, as `bootstrap plan` drafts a checks file; stores nothing. */
  async repoDraft(repository: string): Promise<{ repository: string; exists: boolean; draft?: string; config?: RepoConfigFile; notes: string[] }> {
    const status = await readStatus(repository, { fetchAfterMs: 0 })
    const { key } = await this.configKey(status.repository)
    const paths = (await listTree(status.repository, status.commit))
      .filter((f) => f.type === 'blob' && /^\.github\/workflows\/[^/]+\.ya?ml$/.test(f.path))
      .map((f) => f.path)
    const texts = await readManyAt(status.repository, status.commit, paths)
    const drafted = draftChecks(paths.map((path, i) => ({ name: path.slice('.github/workflows/'.length), text: texts[i] ?? '' })))
    const notes = [...(drafted.note ? [drafted.note] : []), ...drafted.setup, ...drafted.notTranslated]
    const exists = this.configStore().row(key) !== undefined
    if (drafted.draft === undefined) return { repository: status.repository, exists, notes }
    const config = repoConfigSchema.parse(parseYaml(drafted.draft))
    return { repository: status.repository, exists, draft: stringifyYaml(config), config, notes }
  }

  /** `repo.config.show`: the current version of a repository's config, whether it waits for Approval, and how many versions there are. */
  async repoShow(repository: string): Promise<RepoConfigView & { repository: string }> {
    const { top, key } = await this.configKey(repository)
    const view = this.configStore().read(key)
    if (!view) throw new WorkError(`${top} has no config in the store (system repo import, system repo add)`)
    return { repository: top, ...view }
  }

  /** `repo.config.set`: a new version (compare-and-set on `base`, as `item.update`); one that changes `checks`, `gates` or `afterInstall` waits for `repo.config.approve`. */
  async repoSet(
    repository: string,
    input: RepoConfigInput,
    caller: Caller,
    options: { lane?: Lane; base?: string } = {},
  ): Promise<{ repository: string; artifact: string; approved: boolean; changed: boolean }> {
    const store = this.configStore()
    const config = repoConfigSchema.parse(input)
    const { top, key } = await this.configKey(repository)
    const lane = options.lane ?? noLane
    return lane(`repo.config ${key}`, async () => ({
      repository: top,
      ...(await store.store(key, config, { type: 'operator', ref: caller.operatorId }, { base: options.base })),
    }))
  }

  /** `repo.config.approve`: the operator approves the current version `artifact`. */
  async repoApprove(repository: string, artifact: string, lane: Lane = noLane): Promise<{ repository: string; artifact: string; already: boolean }> {
    const { top, key } = await this.configKey(repository)
    return lane(`repo.config ${key}`, async () => ({ repository: top, ...(await this.configStore().approve(key, artifact)) }))
  }

  /** The note `status` shows for a config version that waits for Approval; absent when none does (or the Host has no config store). */
  async repoConfigNote(repository: string): Promise<string | undefined> {
    if (!this.repoConfigs) return undefined
    const { key } = await this.configKey(repository)
    const waiting = this.repoConfigs.pending(key)
    return (
      waiting &&
      `the config version ${waiting} is waiting for approval (system approve --config ${repository}); its checks, gates and afterInstall take effect then`
    )
  }

  /** `items.show`: an Item's current YAML, from the store for a migrated repository, else from the tip. */
  async showItem(repository: string, id: string): Promise<{ id: string; source: 'store' | 'tip'; artifact?: string; yaml: string }> {
    const status = await readStatus(repository, { ...(this.items ? { items: this.items } : {}) })
    const file = status.itemFiles?.get(id)
    if (!file) throw new WorkError(`Item ${id} has no version in ${status.source === 'store' ? "the Host's store" : `${status.ref} of ${status.repository}`}`)
    const artifact = status.itemArtifacts?.get(id)
    return { id, source: status.source ?? 'tip', ...(artifact ? { artifact } : {}), yaml: stringifyYaml(file) }
  }

  /** `items.history`: the versions of an Item of a migrated repository, oldest first, with producer and time. */
  async itemHistory(repository: string, id: string): Promise<{ id: string; versions: ItemVersion[] }> {
    const status = await readStatus(repository, { ...(this.items ? { items: this.items } : {}) })
    if (status.source !== 'store' || !this.items)
      throw new WorkError(`${status.repository} is not migrated: the history of ${id} is in its git history (system items migrate)`)
    const key = identityOf(status.repository, (await repoRef(status.repository)).config.remote)
    return { id, versions: this.items.history(key, id) }
  }

  /**
   * i-2: one warning for each other not-done Item whose `files` share a path with `file` (after normalising `./`) and that neither comes
   * before nor after it through `after`. Items are the store's current versions.
   */
  private overlapWarnings(status: Awaited<ReturnType<typeof readStatus>>, file: ItemFile): string[] {
    const known = new Map<string, ItemFile>(status.itemFiles ?? [])
    // done as `status` derives it (a merged Work, Satisfied, no change, or the hand mark), from the same function
    const records = [...this.storage.table.keys()].flatMap((key) => this.storage.table.get(key) ?? [])
    const works = statusContext(status, records).works
    const doneIds = new Set(status.items.filter((i) => isDone(i, works({ id: i.id, repository: status.repository }))).map((i) => i.id))
    for (const id of doneIds) known.delete(id)
    known.set(file.id, file)
    const afters = (id: string) => known.get(id)?.after ?? status.items.find((i) => i.id === id)?.after ?? []
    const reaches = (from: string, to: string): boolean => {
      const seen = new Set<string>()
      const stack = [from]
      while (stack.length) {
        const at = stack.pop()!
        if (at === to) return true
        if (seen.has(at)) continue
        seen.add(at)
        stack.push(...afters(at))
      }
      return false
    }
    const norm = (path: string) => (path.startsWith('./') ? path.slice(2) : path)
    const mine = new Set((file.files ?? []).map((f) => norm(f.path)))
    const warnings: string[] = []
    for (const [id, other] of [...known].sort(([a], [b]) => a.localeCompare(b))) {
      if (id === file.id) continue
      const shared = [...new Set((other.files ?? []).map((f) => norm(f.path)).filter((p) => mine.has(p)))]
      if (!shared.length || reaches(file.id, id) || reaches(id, file.id)) continue
      warnings.push(
        `Item ${id} is not done and names the same ${shared.length === 1 ? 'file' : 'files'}: ${shared.join(', ')}; the two are not Independent (add \`after\` if one must come first)`,
      )
    }
    return warnings
  }

  /** The highest `n` of an `i-<n>` among the tip's Item files, the checkout's files, this repository's Works and earlier allocations. */
  private async highestItemNumber(status: Awaited<ReturnType<typeof readStatus>>, key: string): Promise<number> {
    if (this.storage.itemIds.unreadable(key))
      throw new WorkError(
        'the Item counter of this repository was written by a newer release (needs a newer release); give item.new an id, or use that release',
      )
    const ids: string[] = [...status.items.map((i) => i.id), ...(status.itemFiles?.keys() ?? [])]
    const dir = join(status.repository, '.system', 'items')
    if (status.source !== 'store' && existsSync(dir))
      ids.push(
        ...readdirSync(dir)
          .filter((f) => f.endsWith('.yaml'))
          .map((f) => f.slice(0, -'.yaml'.length)),
      )
    for (const workId of this.storage.table.keys()) {
      const named = this.storage.table.get(workId)?.events[0]
      const item = named?.type === 'admitted' ? named.item : undefined
      if (item && (item.repository === undefined || sameRepository(item.repository, status.repository))) ids.push(item.id)
    }
    // a Work a newer release wrote still holds its Item's number, so an ID is never reused (i-49)
    for (const { item } of this.storage.table.newer())
      if (item && (item.repository === undefined || sameRepository(item.repository, status.repository))) ids.push(item.id)
    return Math.max(this.storage.itemIds.get(key)?.n ?? 0, ...ids.map((id) => Number(AUTO_ID.exec(id)?.[1] ?? 0)))
  }

  /** i-13: for each Item named in `after`, in order, done by a succeeded Work with no effect step (the last one), that Work's results in the order its record gives. */
  private afterResults(items: Item[], after: string[], repository: string): { id: string; title: string; results: [string, string][] }[] {
    const records: WorkRecord[] = []
    for (const key of this.storage.table.keys()) {
      const record = this.storage.table.get(key)
      if (record) records.push(record)
    }
    const works = worksIndex(records)
    const found: { id: string; title: string; results: [string, string][] }[] = []
    for (const id of after) {
      const line = items.find((i) => i.id === id)
      const work = works({ id, repository }).findLast((r) => factsOf(r).finishedItem)
      const results = work ? Object.entries(work.state.results) : []
      if (line && results.length) found.push({ id, title: line.title, results })
    }
    return found
  }

  /** ADR-0049 decision 6c: the selected version must still be current and confirmed. At admission, also check the Task's pin. */
  private checkSelection(status: StatusFile, item: string, expected: string, context?: string[]): void {
    const key = status.itemStoreKey
    if (!key || status.itemArtifacts?.get(item) !== expected || !this.items?.marker(key) || this.items.row(key, item)?.artifact !== expected)
      throw new WorkError(`Item ${item} changed since selection; read status again`)
    if (!this.operatorRecords.all('confirmation').some((c) => c.subject === expected))
      throw new WorkError(`Item ${item}: the selected version needs a confirmation`)
    if (context) {
      const pins = context.filter((id) => this.artifacts.content<ItemFile>(id, ITEM_KIND.kind)?.id === item)
      if (pins.length !== 1 || pins[0] !== expected) throw new WorkError(`Task does not pin the selected version of Item ${item}`)
    }
  }

  /**
   * Store a `task@1` input; with a repository, first snapshot `ref` there as a
   * `git-tree@1` Artifact the task starts from.
   */
  async newTask(
    instructions: string,
    repository: string | undefined,
    ref: string | undefined,
    caller: Caller,
    context: string[] = [],
    item?: string,
    against?: string,
    expectedItemArtifact?: string,
  ): Promise<{ task: string; base?: string; note?: string }> {
    if (expectedItemArtifact !== undefined && !item) throw new WorkError('a selected version needs an Item')
    let checkSelection: (() => void) | undefined
    const producer = { type: 'operator' as const, ref: caller.operatorId }
    let base: string | undefined
    let intent: string | undefined
    let itemArtifact: string | undefined
    let branch: string | undefined
    let note: string | undefined
    let fromStatus = false
    // i-13: the results of the Items this Item comes after that were done by a Work that merges nothing.
    let carried: { id: string; title: string; results: [string, string][] }[] = []
    // The repository is resolved once for this request: its root and `.system/repository.yaml`.
    const repo = repository ? await repoRef(repository) : undefined
    if (item) {
      // Every Worker is told the Item's line, so an Item without one is refused here.
      if (!repository) throw new WorkError(`Item ${item} needs a repository: its Items are in the Host's store`)
      // carrybase-3: a fresh read (the Gate's reuse of a fetch would start the Item without another Item's merge); line and base stay one commit.
      const status = await readStatus(repository, { fetchAfterMs: 0, ...(this.items ? { items: this.items } : {}) })
      const line = status.items.find((i) => i.id === item)
      const itemFile = status.itemFiles?.get(item)
      const storedArtifact = status.itemArtifacts?.get(item)
      if (!line || !itemFile || !storedArtifact)
        throw new WorkError(`Item ${item} has no version in the Host's store for ${status.repository}; item.new makes one`)
      if (expectedItemArtifact !== undefined) {
        checkSelection = () => this.checkSelection(status, item, expectedItemArtifact)
        checkSelection()
      }
      if (line.branch !== undefined) {
        const { batchPrefix } = repo!.config
        // ckt-7: the Item's Work takes its base from, and merges into, a Batch branch of the remote, made from its integration branch when missing.
        if (!batchPattern(batchPrefix).test(line.branch))
          throw new WorkError(`Item ${item} has (branch: ${line.branch}); a branch other than ${batchPrefix}<name> is refused`)
        branch = line.branch
      }
      // anchor-2: the line must rest on Anchors that hold at the commit it was read at; `force` does not lift it. anchorfix-1: checked before ensureOriginBranch,
      // so a refused Item leaves no Batch branch on the remote; a line with a branch the remote does not hold yet is checked at the commit the line was read at.
      {
        const tracked = branch !== undefined ? await resolve(repo!.top, `refs/remotes/${repo!.config.remote}/${branch}`) : undefined
        const commit = tracked ?? status.commit
        if (commit === undefined) throw new WorkError(`Item ${item}: the commit its line is checked at cannot be resolved`)
        const problems = await anchorProblemsAt(repo!.top, commit, itemFile)
        if (problems.length) throw new AnchorError(item, problems)
      }
      if (branch !== undefined) {
        note = await ensureOriginBranch(repo!, branch, checkSelection)
        ref = `${repo!.config.remote}/${branch}`
      }
      // carrybase-2: with no ref of the caller and no Batch branch, the Task starts from the commit the line was read at (no second fetch); its note is that read's.
      if (ref === undefined && branch === undefined) {
        ref = status.commit
        note = status.note
        fromStatus = true
      }
      if (line.intent) {
        // The Item's Intent travels with its Task as context, so every Worker reads what was wanted.
        const found = this.artifacts.idsByPrefix(recordKind('intent').kind, line.intent)
        if (found.length !== 1)
          throw new WorkError(`Item ${item} names intent ${line.intent}, which matches ${found.length} stored intent@1 Artifacts (needs exactly one)`)
        intent = found[0]
      }
      if (line.after?.length) carried = this.afterResults(status.items, line.after, status.repository)
      // ADR-0033 decision 6, ADR-0049: the Task of an Item carries the Artifact the Item's row points at (its base is still the integration tip) and its YAML in instructions.
      itemArtifact = storedArtifact
      instructions = `Carry out Item ${item} (of the Host's store, ${storedArtifact}):\n\n${stringifyYaml(itemFile).trimEnd()}`
      if (carried.length) {
        // i-13: one line for each such Item, so the Worker knows which report belongs to which Item; the Artifacts join `context` below.
        const lines = carried.map((c) => `Item ${c.id} (${c.title}) results: ${c.results.map(([name, id]) => `${name}: ${id}`).join(', ')}`)
        instructions = `${instructions}\n\nResults of the Items this one comes after:\n${lines.join('\n')}`
      }
    }
    if (repository) {
      // taskbase-1: no ref of the caller, no Item: the remote's integration branch, fetched now (its note below); without that ref here, the checkout's HEAD.
      if (ref === undefined) {
        const { remote, integrationBranch } = repo!.config
        const tip = `${remote}/${integrationBranch}`
        const fetched = await fetchOrigin(repo!, integrationBranch)
        if (await exists(repo!, remoteRef(repo!.config, integrationBranch))) {
          ref = tip
          note =
            fetched.state === 'failed'
              ? `fetch of ${remote} ${integrationBranch} failed (${fetched.error}); ${tip} was taken as last fetched`
              : `started from ${tip}, fetched just now`
          fromStatus = true
        } else ref = 'HEAD'
      }
      // On a Batch branch ensureOriginBranch has just fetched it; from status.commit readStatus already read it.
      if (!branch && !fromStatus) note = await freshBranch(repo!, ref)
      const tree = await snapshot(repository, ref)
      // `against`: the commit this one is a change from; the verifier's touched files are the diff between the two.
      if (against) tree.parent = (await snapshot(repository, against)).commit
      base = (
        await this.artifacts.put({
          ...GIT_TREE_KIND,
          content: tree,
          subject: { type: 'git-commit', ref: tree.commit },
          classification: 'local-private',
          producer,
        })
      ).id
    }
    if (itemArtifact && !context.includes(itemArtifact)) context = [...context, itemArtifact]
    // ADR-0049 (Item i-224): a plan Task (a repository, an Intent in its context, no Item) carries the repository's current Items as one YAML stream, since
    // the Worker cannot see the Host's store and `.system/items/` may not exist.
    if (
      repository &&
      !item &&
      context.some((id) => {
        const read = this.artifacts.get(id)
        return read.state === 'stored' && read.envelope.kind === recordKind('intent').kind
      })
    ) {
      const status = await readStatus(repository, { ...(this.items ? { items: this.items } : {}) })
      const files = [...(status.itemFiles?.values() ?? [])]
      const text = files.length ? files.map((f) => stringifyYaml(f)).join('---\n') : '# no Items\n'
      const stored = await this.artifacts.putBytes({
        kind: 'file',
        schemaVersion: 1,
        data: Buffer.from(text),
        mediaType: 'application/yaml',
        classification: 'local-private',
        producer,
      })
      context = [...context, stored.id]
    }
    // ADR-0052 decision 6: the repository's approved `repo-config@1` travels with the Task, so the Worker reads its checks beside its worktree, not from the checkout.
    const approvedConfig = repository ? (await storedConfig(repository))?.approved?.artifact : undefined
    if (approvedConfig && !context.includes(approvedConfig)) context = [...context, approvedConfig]
    for (const c of carried) for (const [, id] of c.results) if (!context.includes(id)) context = [...context, id]
    if (intent && !context.includes(intent)) context = [...context, intent]
    checkSelection?.()
    const task = await this.artifacts.put({
      ...TASK_KIND,
      content: { instructions, ...(base ? { base } : {}), ...(context.length ? { context } : {}), ...(item ? { item } : {}), ...(branch ? { branch } : {}) },
      inputs: [...(base ? [base] : []), ...context],
      classification: 'local-private',
      producer,
    })
    return { task: task.id, base, ...(note ? { note } : {}) }
  }
}

export function specStore(artifacts: Artifacts, dispose?: (() => void)[]): SpecStore {
  dispose?.push(artifacts.registerKind({ kind: SPEC_KIND, schemaVersion: SPEC_SCHEMA_VERSION, content: resolvedSpecSchema }))
  /** The stored Artifact `id`, if it is stored and (when given) of `kind`. */
  const stored = (id: string, kind?: string): Envelope | undefined => {
    const read = artifacts.get(id)
    return read.state === 'stored' && (!kind || read.envelope.kind === kind) ? read.envelope : undefined
  }
  return {
    async putSpec(spec, caller) {
      const envelope = await artifacts.put({
        kind: SPEC_KIND,
        schemaVersion: SPEC_SCHEMA_VERSION,
        content: spec,
        classification: 'operator-shared',
        producer: { type: 'operator', ref: caller.operatorId },
      })
      return envelope.id
    },
    getSpec: (specId) => artifacts.content<ResolvedSpec>(specId, SPEC_KIND),
    exists: (id) => artifacts.get(id).state === 'stored',
    kindOf: (id) => stored(id)?.kind,
    unchangedBase(id) {
      const tree = artifacts.content<GitTreeContent>(id, GIT_TREE_KIND.kind)
      return tree && tree.commit === tree.parent ? tree.commit : undefined
    },
    async changedTests(id, taskId) {
      const tree = artifacts.content<GitTreeContent>(id, GIT_TREE_KIND.kind)
      if (!tree) return undefined
      // tr-1: against the Task's base, whatever attempt produced the change; without one, the attempt's start.
      const task = taskId ? artifacts.content<Task>(taskId, TASK_KIND.kind) : undefined
      const taskBase = task?.base ? artifacts.content<GitTreeContent>(task.base, GIT_TREE_KIND.kind) : undefined
      const from = taskBase?.repository === tree.repository ? taskBase.commit : tree.parent
      return from ? changedTests(tree.repository, from, tree.commit) : undefined
    },
    async unchangedEntryTests(id, taskId) {
      const tree = artifacts.content<GitTreeContent>(id, GIT_TREE_KIND.kind)
      const task = artifacts.content<Task>(taskId, TASK_KIND.kind)
      const taskBase = task?.base ? artifacts.content<GitTreeContent>(task.base, GIT_TREE_KIND.kind) : undefined
      if (!tree || !task?.item || !taskBase || taskBase.repository !== tree.repository) return []
      const { repository, commit: base } = taskBase
      const configText = await readAt(repository, base, '.system/repository.yaml')
      // A file this release cannot read turns the rule off, as in anchorProblemsAt; the Host's own config read has refused an invalid one.
      let config: ReturnType<typeof parseRepositoryConfig> | undefined
      try {
        config = configText === undefined ? undefined : parseRepositoryConfig(configText)
      } catch {
        return []
      }
      const entryTests = config?.entryTests ?? []
      if (!entryTests.length) return []
      // ADR-0049: the Item as the Task carries it, its item@1 Artifact. A Task stored before the move has none for its Item, and names no tests.
      const carried = (task.context ?? []).map((c) => artifacts.content<ItemFile>(c, ITEM_KIND.kind)).find((i) => i?.id === task.item)
      const named = carried ? doneWhenFileTests(carried, entryTests) : []
      if (!named.length) return []
      const touched = new Set((await git(repository, ['diff', '--name-only', '--no-renames', '-z', base, tree.commit])).split('\0'))
      return named.filter((path) => !touched.has(path))
    },
    commitOf: (id) => artifacts.content<GitTreeContent>(id, GIT_TREE_KIND.kind)?.commit,
    taskOf(id) {
      const task = artifacts.content<Task>(id, TASK_KIND.kind)
      if (!task) return undefined
      const base = task.base ? artifacts.content<GitTreeContent>(task.base, GIT_TREE_KIND.kind) : undefined
      return { task, ...(base ? { repository: base.repository } : {}) }
    },
    async withNote(id, note, caller) {
      const task = artifacts.requireContent<Task>(id, TASK_KIND.kind)
      const producer = { type: 'operator' as const, ref: caller.operatorId }
      const text = await artifacts.putBytes({
        kind: 'file',
        schemaVersion: 1,
        data: Buffer.from(note),
        mediaType: 'text/markdown',
        classification: 'local-private',
        producer,
      })
      const context = [...(task.context ?? []), text.id]
      return (
        await artifacts.put({
          ...TASK_KIND,
          content: { ...task, context },
          inputs: [...(task.base ? [task.base] : []), ...context],
          classification: 'local-private',
          producer,
        })
      ).id
    },
    putVerdict: (verdict) => putVerdict(artifacts, verdict),
  }
}

export async function apply(ctx: Context, config: Config): Promise<void> {
  const domains = ctx.get('storageDomain')!
  const logger = ctx.logger(name)
  const domain = await domains.open(workDomain)
  const dispose: (() => void)[] = []
  const close = () => {
    for (const unregister of dispose) unregister()
    // A failed close (an I/O error while draining) is logged, never left unhandled: that would end the Host.
    return domain.close().catch((error: unknown) => {
      logger.warn('closing the system_work domain failed: %s', error instanceof Error ? error.message : String(error))
    })
  }
  if (ctx.fiber?.uid === null) return close()
  // Collect each registration as it succeeds, even inside a batch that may fail halfway.
  ctx.effect(() => close, 'work kinds and system_work domain')
  const artifacts = ctx.get('artifacts') as Artifacts
  dispose.push(artifacts.registerKind({ ...TASK_KIND, content: taskSchema }))
  dispose.push(artifacts.registerKind({ ...ITEM_KIND, content: itemSchema }))
  dispose.push(artifacts.registerKind({ ...REPO_CONFIG_KIND, content: repoConfigSchema }))
  registerRecordKinds(artifacts, dispose)
  dispose.push(artifacts.registerKind({ ...GIT_TREE_KIND, content: gitTreeSchema }))
  dispose.push(artifacts.registerKind({ ...VERDICT_KIND, content: verdictSchema }))
  dispose.push(artifacts.registerKind({ ...CONVERSATION_KIND, content: conversationSchema }))
  const capabilities = new Capabilities()
  const table = guardedWorkTable(domain.table('work') as unknown as RawWorkTable)
  const claims = readable(domain.table('claims') as never) as unknown as ClaimTable
  const itemIds = readable(domain.table('item_ids') as never) as unknown as ItemIdsTable
  const commands = readable(domain.table('commands') as never) as unknown as CommandsTable
  const items = readable(domain.table('items') as never) as unknown as ItemsTable
  const repoConfig = readable(domain.table('repo_config') as never) as unknown as RepoConfigTable
  const specs = specStore(artifacts, dispose)
  ctx.provide('capabilities', capabilities)
  ctx.provide('work', new WorkService(capabilities, artifacts, { table, claims, itemIds, commands, items, repoConfig, specs }, config))
}
