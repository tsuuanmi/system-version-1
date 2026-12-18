import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Host, WorkRecord } from '@system/work'
import { CHECKS_FILE, fold, type OperatorRecords, REPO_CHECKS_RELEASE, REPO_CHECKS_V2, type WorkEvent, z } from '@system/work/contract'
import { memoryArtifacts } from '../../testing/support/memory.ts'
import { isLateCheck } from '../src/late-checks.ts'
import { workReport } from '../src/work-report.ts'

test('ct-2: work.report counts the failed check against its own release pin, even without an Item or current repository config', async () => {
  const { artifacts } = memoryArtifacts(...[1, 2].map((schemaVersion) => ({ kind: 'checks', schemaVersion, content: z.unknown() })))
  const at = '2026-11-18T00:00:00Z'
  const subject = `sha256:${'a'.repeat(64)}`
  const pin = async (schemaVersion: number, name: string, on: string[], repository = '/one') => {
    const source = schemaVersion === 1 ? { repository, commit: 'base', path: CHECKS_FILE } : { repository, config: subject }
    const { id } = await artifacts.put({
      kind: 'checks',
      schemaVersion,
      content: { name, source, ...(schemaVersion === 2 ? { base: 'base' } : {}), checks: [{ name: 'upgrade', run: 'true', on }] },
      classification: 'operator-shared',
      producer: { type: 'verifier', ref: 'code.required-checks' },
    })
    return id
  }
  const release = await pin(2, REPO_CHECKS_RELEASE, ['merge_group', 'release'])
  const old = await pin(1, REPO_CHECKS_RELEASE, ['release'])
  const other = await pin(2, REPO_CHECKS_RELEASE, ['pull_request', 'release'], '/two')
  const ordinary = await pin(2, REPO_CHECKS_V2, ['release'])
  const records = [release, old, other, ordinary, subject, 'not-an-id'].map((criteria, i): WorkRecord => {
    const events: WorkEvent[] = [
      { type: 'admitted', seq: 0, at, caller: { type: 'human', operatorId: 'test' }, specId: subject, source: { kind: 'workflow-file' } },
      {
        type: 'verified',
        seq: 1,
        at,
        stepId: 'checks',
        attemptId: 'a',
        subject,
        criteria,
        verdict: 'fail',
        reason: 'failed',
        failure: { kind: 'check', check: 'upgrade' },
      },
      { type: 'terminal', seq: 2, at, outcome: 'failed', reason: 'failed', results: {} },
    ]
    return { id: `work:${i}`, events, state: fold(['checks'], events) }
  })
  const host = { view: { list: () => records } } as unknown as Host
  const artifact = (id: string) => artifacts.get(id)
  assert.equal(isLateCheck({ artifact }, release, 'upgrade', '/two'), false)
  const report = await workReport(
    host,
    {
      artifact,
      readBytes: (id) => artifacts.readBytes(id),
      operatorRecords: { all: () => [] } as unknown as OperatorRecords,
    },
    { since: '2026-11-15' },
  )
  assert.ok('lateCaughtDefects' in report)
  assert.deepEqual(report.lateCaughtDefects, { count: 2, checks: ['upgrade'] })
})
