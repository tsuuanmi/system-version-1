/** i-11: a change to be merged is checked on the merge_group tier as well, whether or not the base's tip moved. */
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { captureTree } from '@system/git'
import { REPO_CONFIG_KIND, repoConfigSchema } from '@system/work/contract'
import { putConfig, storeConfig } from '../../testing/support/repo-config.ts'
import { GIT_TREE_KIND, TASK_KIND, VERDICT_KIND, gitTreeSchema, snapshot, taskSchema, verdictSchema } from '@system/work'
import { memoryArtifacts } from '../../testing/support/memory.ts'
import { processSpawner } from '../../testing/support/process.ts'
import { git, makeRepo } from '../../testing/support/repo.ts'
import {
  CHECKS_KIND,
  CHECKS_V2_KIND,
  CHECK_OUTPUT_KIND,
  CHECK_RUN_KIND,
  CHECK_RUN_V2_KIND,
  checkRunSchema,
  checkRunV2Schema,
  checksSchema,
  checksV2Schema,
  requiredChecks,
  type CheckRun,
} from '../src/checks.ts'

// i-11: a change to be merged is checked on the merge_group tier whether or not the base's tip moved.
test('i-11: with merge: true a change that contains the tip runs the merge_group checks that select its files; without merge: true it does not', async () => {
  const root = mkdtempSync(join(tmpdir(), 'system-i11-'))
  try {
    const text = [
      'checks:',
      '  - name: pr-only',
      '    run: "true"',
      '    on: [pull_request]',
      '  - name: merge-only',
      '    run: "true"',
      '    on: [merge_group]',
      '',
    ].join('\n')
    const { artifacts } = memoryArtifacts(
      { ...TASK_KIND, content: taskSchema },
      { ...GIT_TREE_KIND, content: gitTreeSchema },
      { ...CHECKS_KIND, content: checksSchema },
      { ...CHECKS_V2_KIND, content: checksV2Schema },
      { ...REPO_CONFIG_KIND, content: repoConfigSchema },
      { ...CHECK_RUN_KIND, content: checkRunSchema },
      { ...CHECK_RUN_V2_KIND, content: checkRunV2Schema },
      { ...CHECK_OUTPUT_KIND },
      { ...VERDICT_KIND, content: verdictSchema },
    )
    const producer = { type: 'operator' as const, ref: 'tester' }
    const origin = makeRepo({ tmp: root, branch: 'dev', remote: true, files: { 'a.txt': 'a\n' } })
    storeConfig(origin.dir, text)
    await putConfig(artifacts, origin.dir)
    const tree = await snapshot(origin.dir)
    const treeId = (await artifacts.put({ ...GIT_TREE_KIND, content: tree, classification: 'local-private', producer })).id
    const task = (
      await artifacts.put({ ...TASK_KIND, content: { instructions: 'x', base: treeId }, inputs: [treeId], classification: 'local-private', producer })
    ).id
    const verifier = requiredChecks({ artifacts, spawner: processSpawner })
    const criteria = await verifier.criteria({ capability: 'code.required-checks', name: 'repo-checks-v2', input: task, operatorId: 't' })
    const work = join(root, 'wt')
    git(origin.dir, 'worktree', 'add', '--detach', '--quiet', work, tree.commit)
    writeFileSync(join(work, 'mine.txt'), 'mine\n')
    const captured = await captureTree(origin.dir, work, tree.commit, 'change')
    const subject = (await artifacts.put({ ...GIT_TREE_KIND, content: captured, classification: 'local-private', producer })).id
    let n = 0
    const ran = async (merge: boolean) => {
      const result = await verifier.verify({
        workId: 'w',
        attemptId: `i11-${process.pid}-${n++}`,
        stepId: 'checks',
        capability: 'code.required-checks',
        subject,
        criteria,
        event: 'pull_request',
        ...(merge ? { merge: true } : {}),
      })
      assert.equal(result.verdict, 'pass', result.reason)
      return result.evidence.flatMap((id) => artifacts.content<CheckRun>(id, CHECK_RUN_KIND.kind)?.name ?? []).sort()
    }
    assert.deepEqual(await ran(true), ['merge-only', 'pr-only'])
    assert.deepEqual(await ran(false), ['pr-only'])
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})
