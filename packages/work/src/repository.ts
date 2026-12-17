/**
 * The branch names of one repository, from the settings of its `repo-config@1` in the Host's store (the keys of the retired `.system/repository.yaml`, which `repo import` still reads once, ADR-0052):
 * `integrationBranch` (default `dev`: where Works merge and `.system/items/` is read), `releaseBranch` (default `main`: where the
 * operator releases), `batchPrefix` (default `m/`: a Batch branch is `<prefix><name>`) and `remote` (default `origin`) `entryTests` (directories of entry tests; default none) and `claimIdleDays` (default 7).
 * The one place that knows these names; absent row, absent key: the defaults, which are what System used before the file.
 *
 * Standards considered: git's `init.defaultBranch` and `refs/remotes/origin/HEAD`, and GitHub's default branch. Each names
 * one branch of one clone, not the integration/release/batch roles System needs, and `origin/HEAD` is only set by a clone and
 * is not reviewed with the code. A committed file is.
 */
import { parse } from 'yaml'
import { z } from 'zod'
import { describeIssues } from '@system/artifacts/contract'
import { resolve } from '@system/git'
import { BRANCH_NAME, DEFAULTS, localRef, remoteRef } from './branch-names.ts'
import { storedConfig } from './repo-config-source.ts'

export { BATCH_SHAPE, BRANCH_NAME, DEFAULTS, batchPattern } from './branch-names.ts'

export const REPOSITORY_FILE = '.system/repository.yaml'

/** The default of `claimIdleDays`. */
export const DEFAULT_CLAIM_IDLE_DAYS = 7

const name = z.string().regex(BRANCH_NAME, 'a git branch name (letters, digits, . _ / -)')

export const repositorySchema = z.strictObject({
  integrationBranch: name.default(DEFAULTS.integrationBranch),
  releaseBranch: name.default(DEFAULTS.releaseBranch),
  batchPrefix: z
    .string()
    .regex(/^[A-Za-z0-9][A-Za-z0-9._/-]*\/$/, 'ends in "/", like m/')
    .default(DEFAULTS.batchPrefix),
  remote: name.default(DEFAULTS.remote),
  /** Directories of the repository's entry tests (ADR-0029 rule 4, `anchors.ts`); default none, which turns that rule off.
   * N-1: a release before ADR-0029 refuses this key (strictObject), so a stored config sets it only once the installed release reads it (Item entrycfg-1). */
  entryTests: z.array(z.string().min(1)).default([]),
  /** A Claim with no Work for this many days is idle (`status` flags it; nothing ends it). Item itemf-6; N-1: a release before it refuses this key, so a stored config sets it only once the installed release reads it. */
  claimIdleDays: z.number().positive().default(DEFAULT_CLAIM_IDLE_DAYS),
})
export type RepositoryConfig = z.infer<typeof repositorySchema>

/** The configuration in `text` (the file's contents); throws, naming every problem, when it is not valid. */
export function parseRepositoryConfig(text: string): RepositoryConfig {
  const result = repositorySchema.safeParse(parse(text) ?? {})
  if (!result.success) throw new Error(`${REPOSITORY_FILE}: ${describeIssues(result.error, 'file')}`)
  return result.data
}

/** The settings of a stored config: the keys of `repositorySchema`, with its defaults for any the version leaves out. */
export const settingsOf = (config: object): RepositoryConfig =>
  repositorySchema.parse(Object.fromEntries(Object.entries(config).filter(([key]) => key in repositorySchema.shape)))

/**
 * The configuration of the repository that contains `path`: the current version in the Host's store (ADR-0052), the defaults when the repository has no
 * row or this process has no store. No file is read.
 */
export async function repositoryConfig(path: string): Promise<RepositoryConfig> {
  const stored = await storedConfig(path)
  return stored ? settingsOf(stored.config) : { ...DEFAULTS, entryTests: [], claimIdleDays: DEFAULT_CLAIM_IDLE_DAYS }
}

/** The first of the remote-tracking ref and the local ref of `branch` that names a commit. */
export async function branchRef(repository: string, branch: string, remote: string = DEFAULTS.remote): Promise<string | undefined> {
  for (const ref of [remoteRef({ remote }, branch), localRef(branch)]) {
    if (await resolve(repository, ref)) return ref
  }
  return undefined
}
