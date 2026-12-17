/** `storeConfig` for the tests of this package, which import `../src`: the reader is installed in the same module instance as the code under test (the shared support imports `@system/work`, the built one). */
import { parse } from 'yaml'
import { repoConfigSchema } from '../src/repo-config.ts'
import { installRepoConfigSource, type StoredConfig } from '../src/repo-config-source.ts'
import { repositoryKey } from '../src/repo-identity.ts'

const rows = new Map<string, StoredConfig>()

/** Store `checks` (and the `settings` keys) as the approved config of the repository at `dir`, as a Host's store would hold it. */
export function storeConfig(dir: string, checks: string, { settings = '' }: { settings?: string } = {}): void {
  const config = repoConfigSchema.parse({ ...(parse(settings) ?? {}), ...(parse(checks) ?? {}) })
  rows.set(repositoryKey(dir), { artifact: 'sha256:a', config, approved: { artifact: 'sha256:a', config } })
  installRepoConfigSource((key) => rows.get(key))
}
