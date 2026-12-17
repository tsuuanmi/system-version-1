/**
 * `repo-config@1` (ADR-0052 decisions 1, 2 and 5, Item i-230): a repository's checks and settings as one Artifact kind in the Host's store.
 * One strict schema holds the keys of `.system/repository.yaml` (`repositorySchema`) and of `.system/checks.yaml` (`checksFileSchema`), each
 * keeping its own parser. A table `repo_config` of the `system_work` domain, keyed by `repositoryKey`, holds a row `{ artifact, versions, approved? }`
 * the way `items` does (item-store.ts): the current version, every version oldest first, and the newest version whose `checks`, `gates` and
 * `afterInstall` the operator approved. A version that changes those keys stays unapproved until `approve`; every other key takes effect at once.
 * The Artifact is stored before the row, and a caller holds the commit lane while it writes. The readers of the row are in `repo-config-source.ts` (Item repoconfig-read).
 */
import { isDeepStrictEqual } from 'node:util'
import { parse } from 'yaml'
import { z } from 'zod'
import type { Artifacts } from '@system/artifacts/contract'
import { describeIssues } from '@system/artifacts/contract'
import { CHECKS_FILE, checksFileSchema, parseChecksFile } from './checks-file.ts'
import { WorkError } from './errors.ts'
import { REPOSITORY_FILE, repositorySchema } from './repository.ts'
import type { StoredConfig } from './repo-config-source.ts'

export const REPO_CONFIG_KIND = { kind: 'repo-config', schemaVersion: 1 } as const

/** What `repo-config@1` holds: the keys of both files (they share none), strict, so a key a release does not know refuses the version. */
export const repoConfigSchema = z.strictObject({ ...repositorySchema.shape, ...checksFileSchema.shape })
export type RepoConfigFile = z.infer<typeof repoConfigSchema>
/** The parameter of `repo.config.set`: the same keys with the settings' defaults left out. */
export const repoConfigInputSchema = repoConfigSchema
export type RepoConfigInput = z.input<typeof repoConfigSchema>

/** The keys whose change waits for the operator's Approval (ADR-0052 decision 5). */
export const APPROVED_KEYS = ['checks', 'gates', 'afterInstall'] as const

/** Whether `next` changes what the operator approved in `approved`. */
export const changesApproved = (approved: RepoConfigFile, next: RepoConfigFile): boolean =>
  APPROVED_KEYS.some((key) => !isDeepStrictEqual(approved[key], next[key]))

const artifactId = z.string().min(1)
/** A row of the `repo_config` table. */
export const repoConfigRowSchema = z.object({ artifact: artifactId, versions: z.array(artifactId).min(1), approved: artifactId.optional() }).strict()
export type RepoConfigRow = z.infer<typeof repoConfigRowSchema>

/** The `repo_config` table as the store uses it (`readable` of the row's table: a newer release's row is held, never replaced). */
export interface RepoConfigTable {
  get(key: string): RepoConfigRow | undefined
  put(key: string, value: RepoConfigRow): Promise<void>
  unreadable(key: string): boolean
}

/** What `repo.config.show` reports of a repository. */
export interface RepoConfigView {
  artifact: string
  approved?: string
  /** The current version waits for `system approve --config`. */
  pending: boolean
  versions: number
  config: RepoConfigFile
  /** The config of `approved`: what the pinned checks, gates and `afterInstall` are read from (the Worker's Preflight, ADR-0052 decision 6). */
  approvedConfig?: RepoConfigFile
}

type Producer = { type: 'operator'; ref: string }

/** The config of a repository's two files (their texts, `undefined` for a missing file): the first version `repo.import` stores. */
export function configOfFiles(repositoryText: string | undefined, checksText: string | undefined): RepoConfigFile {
  if (checksText === undefined)
    throw new WorkError(`${CHECKS_FILE} is missing at the integration tip: repo import stores the checks of a repository that has them; repo add drafts them`)
  const checks = parseChecksFile(checksText)
  if ('problem' in checks) throw new WorkError(`${CHECKS_FILE}: ${checks.problem}`)
  const settings = repositorySchema.safeParse(parse(repositoryText ?? '') ?? {})
  if (!settings.success) throw new WorkError(`${REPOSITORY_FILE}: ${describeIssues(settings.error, 'file')}`)
  return { ...settings.data, ...checks }
}

export class RepoConfigStore {
  private readonly table: RepoConfigTable
  private readonly artifacts: Artifacts

  constructor(table: RepoConfigTable, artifacts: Artifacts) {
    this.table = table
    this.artifacts = artifacts
  }

  row(key: string): RepoConfigRow | undefined {
    return this.table.get(key)
  }

  private content(artifact: string): RepoConfigFile {
    const config = this.artifacts.content<RepoConfigFile>(artifact, REPO_CONFIG_KIND.kind)
    if (!config) throw new WorkError(`${artifact} is not a stored repo-config@1 Artifact`)
    return config
  }

  /** The current version, or undefined when the repository has no row. */
  read(key: string): RepoConfigView | undefined {
    const row = this.row(key)
    if (!row) return undefined
    return {
      artifact: row.artifact,
      ...(row.approved ? { approved: row.approved } : {}),
      pending: row.approved !== row.artifact,
      versions: row.versions.length,
      config: this.content(row.artifact),
      ...(row.approved ? { approvedConfig: this.content(row.approved) } : {}),
    }
  }

  /** What the readers see of `key`: the current version, and the approved one's config (undefined without a row). */
  stored(key: string): StoredConfig | undefined {
    const row = this.row(key)
    if (!row) return undefined
    return {
      artifact: row.artifact,
      config: this.content(row.artifact),
      ...(row.approved ? { approved: { artifact: row.approved, config: this.content(row.approved) } } : {}),
    }
  }

  /** The current version when it waits for Approval. */
  pending(key: string): string | undefined {
    const row = this.row(key)
    return row && row.approved !== row.artifact ? row.artifact : undefined
  }

  /**
   * Store `config` as the new current version: the Artifact first, then the row. `base` is the version the caller read; it is refused when the row names
   * another. `approve` is a human's approval of exactly this version (`import`, `add`); otherwise it is approved when it leaves `checks`, `gates` and
   * `afterInstall` as the approved version has them, and waits when it does not (or when nothing was approved yet). Equal content adds no version.
   */
  async store(
    key: string,
    config: RepoConfigFile,
    producer: Producer,
    options: { base?: string; approve?: boolean } = {},
  ): Promise<{ artifact: string; changed: boolean; approved: boolean }> {
    if (this.table.unreadable(key)) throw new WorkError('the config row of this repository needs a newer release; it is not replaced')
    const row = this.row(key)
    if (options.base !== undefined && row?.artifact !== options.base)
      throw new WorkError(`the config is at ${row?.artifact ?? 'no version'} now, not at ${options.base}; read it again (system repo config show) and set that`)
    const envelope = await this.artifacts.put({ ...REPO_CONFIG_KIND, content: config, classification: 'local-private', producer })
    const was = row?.approved ? this.content(row.approved) : undefined
    const approved = options.approve || (was !== undefined && !changesApproved(was, config)) ? envelope.id : row?.approved
    if (row?.artifact === envelope.id && row.approved === approved) return { artifact: envelope.id, changed: false, approved: approved === envelope.id }
    const versions = row?.artifact === envelope.id ? row.versions : [...(row?.versions ?? []), envelope.id]
    await this.table.put(key, { artifact: envelope.id, versions, ...(approved ? { approved } : {}) })
    return { artifact: envelope.id, changed: row?.artifact !== envelope.id, approved: approved === envelope.id }
  }

  /** The operator approves the current version, which must be `artifact` (what they were shown). */
  async approve(key: string, artifact: string): Promise<{ artifact: string; already: boolean }> {
    if (this.table.unreadable(key)) throw new WorkError('the config row of this repository needs a newer release; it is not replaced')
    const row = this.row(key)
    if (!row) throw new WorkError('this repository has no config in the store (system repo import, system repo add)')
    if (row.artifact !== artifact) throw new WorkError(`the config is at ${row.artifact} now, not at ${artifact}; read it again (system repo config show)`)
    if (row.approved === row.artifact) return { artifact, already: true }
    await this.table.put(key, { ...row, approved: row.artifact })
    return { artifact, already: false }
  }
}
