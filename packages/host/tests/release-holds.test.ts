import assert from 'node:assert/strict'
import { test } from 'node:test'
import { makeRepo } from '../../testing/support/repo.ts'
import { releaseHolds } from '../src/index.ts'

test('a failed release lookup is retried against the original checkout; a known HEAD stays pinned', async (t) => {
  const repo = makeRepo({ files: { code: 'v1' } })
  t.after(repo.cleanup)
  const running = repo.git('rev-parse', 'HEAD')
  const installed = repo.clone()
  const branch = installed.git('symbolic-ref', 'HEAD')
  const next = repo.commit('next release')
  const before = process.env.SYSTEM_CODE
  t.after(() => {
    if (before === undefined) delete process.env.SYSTEM_CODE
    else process.env.SYSTEM_CODE = before
  })
  process.env.SYSTEM_CODE = installed.dir
  // Simulate a transient failure to read HEAD, followed by current switching to the next release.
  installed.git('symbolic-ref', 'HEAD', 'refs/heads/unborn')
  assert.equal(await releaseHolds(repo.dir, running), undefined)
  installed.git('symbolic-ref', 'HEAD', branch)
  process.env.SYSTEM_CODE = repo.dir
  assert.equal(await releaseHolds(repo.dir, running), true)
  assert.equal(await releaseHolds(repo.dir, next), false)
  installed.git('fetch', '-q', 'origin')
  installed.git('checkout', '-q', '--detach', next)
  assert.equal(await releaseHolds(repo.dir, next), false)
})
