/** repoconfig-read (ADR-0052, Item i-231; the file path is gone, Item repoconfig-dropfiles): a repository is read from its row in the store, never from `.system/`; one without a row has the defaults. */
import assert from 'node:assert/strict'
import { afterEach, test } from 'node:test'
import { makeRepo } from '../../testing/support/repo.ts'
import { installRepoConfigSource, approvedOf, type StoredConfig } from '../src/repo-config-source.ts'
import { repositoryConfig } from '../src/repository.ts'
import { anchorProblemsOfFiles } from '../src/tip-anchors.ts'
import { repositoryKey } from '../src/repo-identity.ts'

afterEach(() => installRepoConfigSource(undefined))

const config = (extra: Record<string, unknown>): StoredConfig['config'] =>
  ({ integrationBranch: 'dev', releaseBranch: 'main', batchPrefix: 'm/', remote: 'origin', entryTests: [], claimIdleDays: 7, checks: [], ...extra }) as never

test('repositoryConfig reads the current version of a row and never the file; a repository without a row has the defaults', async () => {
  const withRow = makeRepo({ files: { '.system/repository.yaml': 'integrationBranch: from-file\n' } })
  const without = makeRepo({ files: { '.system/repository.yaml': 'integrationBranch: from-file\n' } })
  try {
    installRepoConfigSource((key) =>
      key === repositoryKey(withRow.dir) ? { artifact: 'sha256:a', config: config({ integrationBranch: 'from-store', claimIdleDays: 3 }) } : undefined,
    )
    const stored = await repositoryConfig(withRow.dir)
    assert.equal(stored.integrationBranch, 'from-store')
    assert.equal(stored.claimIdleDays, 3)
    assert.equal((await repositoryConfig(without.dir)).integrationBranch, 'dev')
  } finally {
    withRow.cleanup()
    without.cleanup()
  }
})

test('entryTests of a row decide the anchor rule and the repository file is not read', async () => {
  const repo = makeRepo({ files: { '.system/repository.yaml': 'entryTests: [from-file]\n', 'README.md': 'x\n' } })
  try {
    installRepoConfigSource(() => ({ artifact: 'sha256:a', config: config({ entryTests: ['from-store'] }) }))
    const read: string[] = []
    await anchorProblemsOfFiles(repo.dir, 'HEAD', [], {
      listTree: async () => [],
      readManyAt: async (_r, _v, paths) => {
        read.push(...paths)
        return paths.map(() => undefined)
      },
    })
    assert.ok(!read.includes('.system/repository.yaml'), read.join(','))
  } finally {
    repo.cleanup()
  }
})

test('entryTests of a repository with no row are none: the anchor rule is off and the file is not read', async () => {
  const repo = makeRepo({ files: { '.system/repository.yaml': 'entryTests: [from-file]\n', 'README.md': 'x\n' } })
  try {
    const read: string[] = []
    const problems = await anchorProblemsOfFiles(repo.dir, 'HEAD', [], {
      listTree: async () => [],
      readManyAt: async (_r, _v, paths) => {
        read.push(...paths)
        return paths.map(() => undefined)
      },
    })
    assert.deepEqual(problems, [])
    assert.ok(!read.includes('.system/repository.yaml'), read.join(','))
  } finally {
    repo.cleanup()
  }
})

test('approvedOf refuses a row whose first version waits for approval, naming the command', () => {
  assert.throws(() => approvedOf({ artifact: 'sha256:a', config: config({}) }, '/r'), /system approve --config \/r/)
})
