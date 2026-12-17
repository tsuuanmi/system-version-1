/** i-147: a running setup check is stopped by the Attempt's signal. */
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, test } from 'node:test'
import { makeRepo } from '../../testing/support/repo.ts'
import { storeConfig } from '../../testing/support/repo-config.ts'
import { processSpawner } from '../../testing/support/process.ts'
import { attemptSetup } from '../src/attempt-setup.ts'

const root = mkdtempSync(join(tmpdir(), 'system-attempt-setup-'))
after(() => rmSync(root, { recursive: true, force: true }))

test('attemptSetup stops a running setup check when the signal aborts', async () => {
  const worktree = makeRepo({
    tmp: root,
    branch: 'work',
    files: { 'README.md': 'x\n' },
  }).dir
  storeConfig(worktree, 'checks:\n  - name: slow\n    run: sleep 30\n    setup: true\n    timeoutSeconds: 300\n')
  const stop = new AbortController()
  setTimeout(() => stop.abort(), 200)
  const started = Date.now()
  const got = await attemptSetup({ spawner: processSpawner })(worktree, { base: { repository: worktree, commit: 'HEAD' }, signal: stop.signal })
  assert.ok(Date.now() - started < 5_000, 'ended long before the check would')
  assert.ok('failed' in got)
  assert.equal(got.failed.check, 'slow')
  assert.match(got.failed.reason, /stopped/)
})
