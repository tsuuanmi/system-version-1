/**
 * A repository's config in a test, without a Host (ADR-0052): `storeConfig` gives the repository the row a Host's store would hold, from the text of a checks file
 * (and optionally a settings text), approved, and installs the reader of the rows (`installRepoConfigSource`), so the verifiers, gates and readers under test
 * see what they see in a Host. A test that goes through a real Host stores the config with `repo import` or `repo add` instead.
 */
import { parse } from 'yaml'
import type { Artifacts } from '@system/artifacts/contract'
import { REPO_CONFIG_KIND, installRepoConfigSource, repoConfigSchema, repositoryKey, type RepoConfigFile, type StoredConfig } from '@system/work/contract'

const rows = new Map<string, StoredConfig>()
let serial = 0

/** The config a checks-file text (and a settings text) says, as the store holds it. */
export const configOf = (checks: string, settings = ''): RepoConfigFile => repoConfigSchema.parse({ ...(parse(settings) ?? {}), ...(parse(checks) ?? {}) })

/** Store `checks` (and `settings`) as the approved config of the repository at `dir`; `approved: false` leaves the version waiting for approval. */
export function storeConfig(dir: string, checks: string, { settings = '', approved = true }: { settings?: string; approved?: boolean } = {}): void {
  const config = configOf(checks, settings)
  const artifact = `sha256:${(++serial).toString(16).padStart(64, '0')}`
  rows.set(repositoryKey(dir), { artifact, config, ...(approved ? { approved: { artifact, config } } : {}) })
  installRepoConfigSource((key) => rows.get(key))
}

/** Forget every stored config (a test file that stores some calls this once it is done). */
export function clearConfigs(): void {
  rows.clear()
  installRepoConfigSource(undefined)
}

/** Put the stored config of the repository at `dir` into `artifacts` as its `repo-config@1` (the store's kind is `{ ...REPO_CONFIG_KIND, content: repoConfigSchema }`), so a pin that names it as an input finds it; the row then names that Artifact. */
export async function putConfig(artifacts: Artifacts, dir: string): Promise<void> {
  const key = repositoryKey(dir)
  const row = rows.get(key)
  if (!row) return
  const id = (
    await artifacts.put({ ...REPO_CONFIG_KIND, content: row.config, classification: 'operator-shared', producer: { type: 'operator', ref: 'tester' } })
  ).id
  rows.set(key, { artifact: id, config: row.config, ...(row.approved ? { approved: { artifact: id, config: row.config } } : {}) })
}
