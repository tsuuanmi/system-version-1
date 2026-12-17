/** `lateChecks` (ct-2, ADR-0014) reads the approved config of the repository's row in the Host's store (ADR-0052) and no file. */
import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { clearConfigs, storeConfig } from '../../testing/support/repo-config.ts'
import { makeRepo } from '../../testing/support/repo.ts'
import { lateChecks } from '../src/late-checks.ts'

after(() => clearConfigs())

const CHECKS =
  'checks:\n  - name: unit\n    run: "true"\n  - name: smoke-full\n    run: "true"\n    on: [merge_group, release]\n  - name: lint\n    run: "true"\n    on: [pull_request]\n'

test('lateChecks names the checks of the approved config whose on: lacks pull_request; a repository with no row, or whose first version waits, adds none and its file is not read', async () => {
  const withRow = makeRepo({ files: { 'a.txt': 'a\n' } })
  const withoutRow = makeRepo({ files: { '.system/checks.yaml': CHECKS } })
  const waiting = makeRepo({ files: { 'a.txt': 'a\n' } })
  try {
    storeConfig(withRow.dir, CHECKS)
    storeConfig(waiting.dir, CHECKS, { approved: false })
    assert.deepEqual([...(await lateChecks([withRow.dir]))], ['smoke-full'])
    assert.deepEqual([...(await lateChecks([withoutRow.dir, waiting.dir]))], [])
  } finally {
    for (const r of [withRow, withoutRow, waiting]) r.cleanup()
  }
})
