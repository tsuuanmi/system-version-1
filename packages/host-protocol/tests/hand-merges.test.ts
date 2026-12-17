/** meas-2: merges on `dev` and `m/*` that no Work recorded are read from git and assist their Item. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { makeRepo } from '../../testing/support/repo.ts'
import { handMerges } from '../src/hand-merges.ts'

test('handMerges lists first-parent merges of dev and m/* in the range that no Work recorded, with the Item their commits name', async () => {
  const r = makeRepo({ branch: 'dev' })
  const dir = r.dir
  const g = r.gitAt
  const commit = (at: string, file: string, message: string) => {
    r.write(file, message)
    g(at, 'add', '-A')
    g(at, 'commit', '-q', '-m', message)
  }
  try {
    commit('2026-11-01T00:00:00Z', 'a', 'base')
    const merge = (at: string, branch: string, file: string, message: string, into: string) => {
      g(at, 'checkout', '-q', '-b', branch, into)
      commit(at, file, message)
      g(at, 'checkout', '-q', into)
      g(at, 'merge', '--no-ff', '-q', '-m', `Merge ${branch} into ${into}`, branch)
      return g(at, 'rev-parse', 'HEAD')
    }
    const recorded = merge('2026-11-20T01:00:00Z', 'system/w1', 'b', 'wf-1: by a Work', 'dev')
    const byHand = merge('2026-11-20T02:00:00Z', 'fix/x', 'c', 'wf-2: pushed by hand', 'dev')
    merge('2026-11-01T01:00:00Z', 'old/y', 'd', 'wf-3: before the range', 'dev')
    g('2026-11-20T03:00:00Z', 'checkout', '-q', '-b', 'm/plugins', 'dev')
    const onMilestone = merge('2026-11-20T04:00:00Z', 'fix/z', 'e', 'rm-2: on a milestone branch', 'm/plugins')
    const got = await handMerges([dir], '2026-11-15T00:00:00Z', undefined, new Set([recorded]))
    assert.deepEqual(
      got.map((h) => [h.repository, h.item, h.commit]).sort(),
      [
        [dir, 'rm-2', onMilestone],
        [dir, 'wf-2', byHand],
      ].sort(),
    )
  } finally {
    r.cleanup()
  }
})

test('handMerges excludes synced Work commits and counts each Item once across all branches of an octopus merge', async () => {
  const r = makeRepo({ branch: 'dev' })
  const g = r.gitAt
  const commit = (at: string, file: string, message: string) => {
    r.write(file, message)
    g(at, 'add', '-A')
    g(at, 'commit', '-q', '-m', message)
  }
  try {
    commit('2026-11-01T00:00:00Z', 'a', 'base')
    // origin-dev gets a Work's recorded merge; local dev diverges, then syncs by merging origin-dev.
    g('2026-11-20T01:00:00Z', 'checkout', '-q', '-b', 'origin-dev', 'dev')
    g('2026-11-20T01:00:00Z', 'checkout', '-q', '-b', 'system/w1', 'dev')
    commit('2026-11-20T01:00:00Z', 'b', 'i-1: by a Work')
    g('2026-11-20T01:00:00Z', 'checkout', '-q', 'origin-dev')
    g('2026-11-20T01:00:00Z', 'merge', '--no-ff', '-q', '-m', 'Merge system/w1', 'system/w1')
    const recorded = g('2026-11-20T01:00:00Z', 'rev-parse', 'HEAD')
    g('2026-11-20T02:00:00Z', 'checkout', '-q', 'dev')
    commit('2026-11-20T02:00:00Z', 'c', 'notes: local')
    g('2026-11-20T03:00:00Z', 'merge', '--no-ff', '-q', '-m', 'Merge branch dev', 'origin-dev')
    assert.deepEqual(await handMerges([r.dir], '2026-11-15T00:00:00Z', undefined, new Set([recorded])), [])
    g('2026-11-20T04:00:00Z', 'checkout', '-q', '-b', 'fix/h', 'dev')
    commit('2026-11-20T04:00:00Z', 'd', 'i-2: by hand')
    g('2026-11-20T04:05:00Z', 'checkout', '-q', '-b', 'fix/other', 'dev')
    commit('2026-11-20T04:10:00Z', 'e', 'i-3: by hand')
    commit('2026-11-20T04:20:00Z', 'f', 'i-2: follow-up')
    g('2026-11-20T04:30:00Z', 'checkout', '-q', 'dev')
    g('2026-11-20T05:00:00Z', 'merge', '--no-ff', '-q', '-m', 'Merge both fixes', 'fix/h', 'fix/other')
    const got = await handMerges([r.dir], '2026-11-15T00:00:00Z', undefined, new Set([recorded]))
    assert.deepEqual(got.map((h) => h.item).sort(), ['i-2', 'i-3'])
  } finally {
    r.cleanup()
  }
})

test('handMerges is empty for a path that is not a repository', async () => {
  assert.deepEqual(await handMerges(['/nonexistent-repository'], '2026-11-15T00:00:00Z', undefined, new Set()), [])
})
