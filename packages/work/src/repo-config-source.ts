/**
 * The repository configs of the Host's store, for the readers (ADR-0052 decisions 3, 4, 7 and 9; Item repoconfig-read): `repositoryConfig`, `pinChecks`, the
 * gates, the late checks, the setup checks and `system bootstrap check`. The Host's `WorkService` installs the one function that reads its `repo_config` table; a
 * process without a Host (the CLI) has none, so its readers see no row.
 *
 * For a repository with a row the readers read only the store and never `.system/` again: the settings of the current version, the `checks`, `gates` and
 * `afterInstall` of the approved one. Without a row they read the files as before. N-1 compatibility, release N+1 removes the file path (ADR-0052 decision 9).
 */
import { toplevel } from '@system/git'
import { WorkError } from './errors.ts'
import type { RepoConfigFile } from './repo-config.ts'
import { repositoryKey } from './repo-identity.ts'

/** What the store holds of one repository. */
export interface StoredConfig {
  /** The current version (settings take effect at once). */
  artifact: string
  config: RepoConfigFile
  /** The newest version whose `checks`, `gates` and `afterInstall` the operator approved; absent while the first version waits. */
  approved?: { artifact: string; config: RepoConfigFile }
}

type Source = (key: string) => StoredConfig | undefined
let source: Source | undefined

/** The Host installs the reader of its store (the last one installed is used). */
export function installRepoConfigSource(read: Source | undefined): void {
  source = read
}

/** The stored config of the repository that contains `path`; undefined when it has no row, `path` is no repository, or this process has no store. */
export async function storedConfig(path: string): Promise<StoredConfig | undefined> {
  if (!source) return undefined
  let top: string
  try {
    top = await toplevel(path)
  } catch {
    return undefined
  }
  return source(repositoryKey(top))
}

/** The approved `checks`, `gates` and `afterInstall` of a stored config, or why there are none: a typed error the Host answers an admission with. */
export function approvedOf(stored: StoredConfig, repository: string): { artifact: string; config: RepoConfigFile } {
  if (!stored.approved) throw new WorkError(`the config of ${repository} in the Host's store waits for approval: system approve --config ${repository}`)
  return stored.approved
}

/** Admission found neither a row nor a file for the repository (ADR-0052 decision 7); `system repo add` stores a config. */
export class RepoConfigRequired extends WorkError {
  readonly repository: string
  constructor(repository: string, commit: string) {
    super(`no .system/checks.yaml at commit ${commit} of ${repository} and no config in the Host's store: add one with \`system repo add ${repository}\``)
    this.name = 'RepoConfigRequired'
    this.repository = repository
  }
}
