import assert from 'node:assert/strict'
import { test } from 'node:test'
import { memoryArtifacts } from '../../testing/support/memory.ts'
import { gatedFiles, pinnedGates } from '../src/gates.ts'

test('gatedFiles: a glob selects, `!` excludes, the last pattern matching a file decides', () => {
  const gates = ['.github/workflows/**', 'scripts/tests/package-layers.test.ts', 'docs/**', '!docs/notes/**']
  assert.deepEqual(gatedFiles(['.github/workflows/build.yml'], gates), ['.github/workflows/build.yml'])
  assert.deepEqual(gatedFiles(['scripts/tests/package-layers.test.ts'], gates), ['scripts/tests/package-layers.test.ts'])
  assert.deepEqual(gatedFiles(['docs/a.md', 'docs/notes/b.md', 'packages/work/src/status.ts'], gates), ['docs/a.md'])
})

const loose = (kind: string, schemaVersion: number) =>
  ({ kind, schemaVersion, content: { safeParse: (v: unknown) => ({ success: true, data: v }) } }) as unknown as Parameters<typeof memoryArtifacts>[0]

test('pinnedGates: the gates of the config version a checks@2 names; a checks@1 (a file at a commit) is unreadable, fail closed; no criteria has none', async () => {
  const artifacts = memoryArtifacts(loose('checks', 1), loose('checks', 2), loose('repo-config', 1)).artifacts
  const producer = { type: 'system' as const, ref: 't' }
  const put = async (kind: string, schemaVersion: number, content: object) =>
    (await artifacts.put({ kind, schemaVersion, content, classification: 'local-private', producer })).id
  const config = await put('repo-config', 1, { gates: ['a/**'], checks: [] })
  const v2 = await put('checks', 2, { name: 'c', source: { repository: '/r', config }, base: 'b', checks: [] })
  const v1 = await put('checks', 1, { name: 'c', source: { repository: '/r', commit: 'b', path: '.system/checks.yaml' }, checks: [] })
  assert.deepEqual(pinnedGates(artifacts, [v2]), ['a/**'])
  assert.equal(pinnedGates(artifacts, [v1]), 'unreadable')
  assert.equal(pinnedGates(artifacts, []), undefined)
})
