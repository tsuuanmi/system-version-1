/** The shared fixtures of the verifier tests: a scratch directory, the Artifact store over in-memory tables, git repositories and a check run. */
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after } from 'node:test'
import type { Artifacts } from '@system/artifacts/contract'
import { memoryArtifacts } from '../../testing/support/memory.ts'
import { processSpawner } from '../../testing/support/process.ts'
import { git, makeRepo } from '../../testing/support/repo.ts'
import { putConfig, storeConfig } from '../../testing/support/repo-config.ts'
import { captureTree } from '@system/git'
import { REPO_CONFIG_KIND, repoConfigSchema, storedConfig } from '@system/work/contract'
import { GIT_TREE_KIND, TASK_KIND, VERDICT_KIND, verdictSchema, gitTreeSchema, snapshot, taskSchema, type GitTreeContent } from '@system/work'
import {
  CHECKS_KIND,
  CHECKS_V2_KIND,
  CHECK_RUN_KIND,
  CHECK_OUTPUT_KIND,
  CHECK_RUN_V2_KIND,
  checkRunSchema,
  checkRunV2Schema,
  checksSchema,
  checksV2Schema,
  requiredChecks,
} from '../src/checks.ts'
import { CITATION_CHECK_KIND, CITATION_CRITERIA_KIND, citationCheckSchema, citationCriteriaSchema } from '../src/citations.ts'

export const root = mkdtempSync(join(tmpdir(), 'system-verifiers-'))

export /** The verifier's scratch directory is named by the attempt ID in the shared tmp: an ID of its own per test process, or a parallel run (or another user) removes the directory a check runs in and `spawn timeout` fails with ENOENT. */
const RUN = `t${process.pid}-${Date.now().toString(36)}`

after(() => {
  rmSync(root, { recursive: true, force: true })
})

export const store = () =>
  memoryArtifacts(
    { ...TASK_KIND, content: taskSchema },
    { ...GIT_TREE_KIND, content: gitTreeSchema },
    { ...CHECKS_KIND, content: checksSchema },
    { ...CHECKS_V2_KIND, content: checksV2Schema },
    { ...REPO_CONFIG_KIND, content: repoConfigSchema },
    { ...CHECK_RUN_KIND, content: checkRunSchema },
    { ...CHECK_RUN_V2_KIND, content: checkRunV2Schema },
    { ...CHECK_OUTPUT_KIND },
    { ...VERDICT_KIND, content: verdictSchema },
    { ...CITATION_CRITERIA_KIND, content: citationCriteriaSchema },
    { ...CITATION_CHECK_KIND, content: citationCheckSchema },
  ).artifacts

export const producer = { type: 'operator' as const, ref: 'tester' }

/** A scratch repository; `checksYaml` is stored as its approved config, as a Host's store would hold it (ADR-0052), never committed into it. */
export function repo(checksYaml?: string, extra: Record<string, string> = {}): string {
  const dir = makeRepo({ tmp: root, branch: 'work', files: { 'value.txt': 'good\n', ...extra } }).dir
  if (checksYaml) storeConfig(dir, checksYaml)
  return dir
}

// Mirror WorkService.newTask: pin the approved config as context and as an input, never the pending one.
export async function taskOn(
  artifacts: Artifacts,
  repository: string,
  ref?: string,
  parent?: string,
): Promise<{ task: string; tree: GitTreeContent; treeId: string }> {
  await putConfig(artifacts, repository)
  const config = (await storedConfig(repository))?.approved?.artifact
  const context = config ? [config] : []
  const tree = { ...(await snapshot(repository, ref)), ...(parent ? { parent } : {}) }
  const treeId = (await artifacts.put({ ...GIT_TREE_KIND, content: tree, classification: 'local-private', producer })).id
  const task = (
    await artifacts.put({
      ...TASK_KIND,
      content: { instructions: 'x', base: treeId, ...(config ? { context } : {}) },
      inputs: [treeId, ...context],
      classification: 'local-private',
      producer,
    })
  ).id
  return { task, tree, treeId }
}

export /** Commit a change on top of `base` in a scratch worktree, as an attempt would. */
async function change(artifacts: Artifacts, repository: string, baseCommit: string, files: Record<string, string | null>): Promise<string> {
  const work = mkdtempSync(join(root, 'wt-'))
  rmSync(work, { recursive: true })
  git(repository, 'worktree', 'add', '--detach', '--quiet', work, baseCommit)
  for (const [path, text] of Object.entries(files)) {
    if (text === null) {
      rmSync(join(work, path), { force: true })
      continue
    }
    mkdirSync(join(work, path, '..'), { recursive: true })
    writeFileSync(join(work, path), text)
  }
  const captured = await captureTree(repository, work, baseCommit, 'change')
  git(repository, 'worktree', 'remove', '--force', work)
  return (await artifacts.put({ ...GIT_TREE_KIND, content: captured, classification: 'local-private', producer })).id
}

export const CHECKS = 'checks:\n  - name: value-is-good\n    run: grep -qx good value.txt\n  - name: prints\n    run: echo checked\n'

export async function verifyChange(yaml: string, files: Record<string, string>, subjectIsBase = false) {
  const artifacts = store()
  const repository = repo(yaml)
  const { task, tree, treeId } = await taskOn(artifacts, repository)
  const verifier = requiredChecks({ artifacts, spawner: processSpawner })
  const criteria = await verifier.criteria({ capability: 'code.required-checks', name: 'repo-checks-v1', input: task, operatorId: 't' })
  const subject = subjectIsBase ? treeId : await change(artifacts, repository, tree.commit, files)
  const result = await verifier.verify({ workId: 'w', attemptId: `${RUN}-a`, stepId: 'checks', capability: 'code.required-checks', subject, criteria })
  const runs = result.evidence.map((id) => {
    const read = artifacts.get(id)
    assert.equal(read.state, 'stored')
    assert.ok(read.state === 'stored' && read.envelope.kind === CHECK_RUN_KIND.kind)
    return checkRunV2Schema.parse(read.envelope.content)
  })
  return { result, runs, commits: runs.map((run) => run.commit), base: tree.commit, repository }
}

export const ranOf = (reason: string) =>
  /run: (.*?)(?:; skipped|$)/
    .exec(reason)![1]!
    .split(', ')
    .map((x) => x.split(' ')[0])

/** A stub check's wait (bounded, 20 s) for a marker file another check touches in the shared HOME. */
export const waitFor = (file: string) =>
  `i=0; until [ -f "$HOME/${file}" ]; do i=$((i+1)); [ $i -gt 400 ] && { echo "no ${file}" >&2; exit 1; }; sleep 0.05; done`
