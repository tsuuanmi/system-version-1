/** The required checks reuse an earlier pass, and the setup checks (`setup: true`, `reads:`) that keep one from being reused. */
import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import type { Artifacts } from '@system/artifacts/contract'
import { memoryArtifacts } from '../../testing/support/memory.ts'
import { checkOutput } from '../../testing/support/check-run.ts'
import { storeConfig } from '../../testing/support/repo-config.ts'
import { processSpawner } from '../../testing/support/process.ts'
import { git } from '../../testing/support/repo.ts'
import { TASK_KIND, VERDICT_KIND, putVerdict, verdictSchema, taskSchema } from '@system/work'
import { reuseIndex } from '../src/check-reuse.ts'
import type { Check } from '../src/checks.ts'
import { CHECK_RUN_KIND, CHECK_RUN_V2_KIND, DEFAULT_NAMED_TEST_TIMEOUT_SECONDS, checkRunSchema, checkRunV2Schema, requiredChecks } from '../src/checks.ts'
import { inDependencyOrder } from '../src/check-run.ts'
import { parseChecksFile } from '@system/work/contract'
import { root, RUN, store, producer, repo, taskOn, change, verifyChange, ranOf, waitFor } from './support.ts'

// Item chk-reuse-1: a pass is reused when the inputs of the check are byte-identical.
const REUSE =
  'checks:\n  - name: install\n    run: "true"\n  - name: unit\n    run: test -f ok.txt\n    paths: ["**", "!**/*.md"]\n  - name: smoke\n    run: test -f ok.txt\n    paths: ["**", "!**/*.md"]\n'

const reuseRepo = () => repo(REUSE, { 'ok.txt': 'ok\n', 'pnpm-lock.yaml': 'lock: 1\n', 'package.json': '{"packageManager":"pnpm@1.0.0"}\n' })

/** A failed earlier check-run of `name`, so the check runs again whatever `paths` selects (as a reopened step's retry). */
const failedEarlier = async (artifacts: Artifacts, names: string[]): Promise<string[]> =>
  Promise.all(
    names.map(
      async (name) =>
        (
          await artifacts.put({
            ...CHECK_RUN_KIND,
            content: { name, run: 'x', commit: 'a'.repeat(40), exitCode: 1, signal: null, timedOut: false, durationMs: 1, stdoutTail: '', stderrTail: '' },
            classification: 'local-private',
            producer,
          })
        ).id,
    ),
  )

async function verified(
  artifacts: Artifacts,
  verifier: ReturnType<typeof requiredChecks>,
  criteria: string,
  subject: string,
  attempt: string,
  extra: { earlier?: string[]; event?: 'release' } = {},
) {
  const result = await verifier.verify({
    workId: 'w',
    attemptId: `${RUN}-${attempt}`,
    stepId: 'checks',
    capability: 'code.required-checks',
    subject,
    criteria,
    ...extra,
  })
  const verdictId = await putVerdict(artifacts, {
    subject,
    criteria,
    capability: 'code.required-checks',
    verifier: { ref: verifier.ref, version: verifier.version },
    verdict: result.verdict,
    reason: result.reason,
    evidence: result.evidence,
  })
  return { ...result, verdictId }
}

test("a docs-only change reuses unit and smoke from its base's pass, naming the earlier verdict", async () => {
  const artifacts = store()
  const repository = reuseRepo()
  const { task, tree, treeId } = await taskOn(artifacts, repository)
  const verifier = requiredChecks({ artifacts, spawner: processSpawner })
  const criteria = await verifier.criteria({ capability: 'code.required-checks', name: 'repo-checks-v1', input: task, operatorId: 't' })
  const first = await verified(artifacts, verifier, criteria, treeId, 'r1')
  assert.equal(first.verdict, 'pass', first.reason)
  assert.doesNotMatch(first.reason, /reused/)
  const docsOnly = await change(artifacts, repository, tree.commit, { 'docs/n.md': 'n\n' })
  const second = await verified(artifacts, verifier, criteria, docsOnly, 'r2', { earlier: await failedEarlier(artifacts, ['unit', 'smoke']) })
  assert.equal(second.verdict, 'pass', second.reason)
  assert.match(second.reason, new RegExp(`unit pass \\(reused ${first.verdictId}\\)`))
  assert.match(second.reason, new RegExp(`smoke pass \\(reused ${first.verdictId}\\)`))
  assert.deepEqual(second.evidence.slice().sort(), first.evidence.slice(1).sort(), 'the reused runs are the earlier evidence; install did not run again')
})

test('a changed lockfile or a changed selected file does not reuse', async () => {
  const artifacts = store()
  const repository = reuseRepo()
  const { task, tree, treeId } = await taskOn(artifacts, repository)
  const verifier = requiredChecks({ artifacts, spawner: processSpawner })
  const criteria = await verifier.criteria({ capability: 'code.required-checks', name: 'repo-checks-v1', input: task, operatorId: 't' })
  await verified(artifacts, verifier, criteria, treeId, 'l1')
  for (const [n, files] of [
    ['l2', { 'pnpm-lock.yaml': 'lock: 2\n' }],
    ['l3', { 'src/a.ts': 'x\n' }],
  ] as const) {
    const changed = await change(artifacts, repository, tree.commit, files)
    const result = await verified(artifacts, verifier, criteria, changed, n, { earlier: await failedEarlier(artifacts, ['unit', 'smoke']) })
    assert.equal(result.verdict, 'pass', result.reason)
    assert.doesNotMatch(result.reason, /reused/, n)
  }
})

test('a pass is not reused when a checkEnv value, the Sandbox flag or a Sandbox bind changes, and is when none does', async () => {
  const artifacts = store()
  const repository = reuseRepo()
  const { task, tree, treeId } = await taskOn(artifacts, repository)
  const jdk17 = mkdtempSync(join(root, 'jdk17-'))
  const jdk21 = mkdtempSync(join(root, 'jdk21-'))
  const passthrough = () => ({ confine: async (argv: string[]) => ({ argv: [...argv], enforcement: 'full' as const }) })
  type Options = { checkEnv?: Record<string, string>; checkWritable?: string[]; sandbox?: typeof passthrough }
  const run = async (options: Options, attempt: string) => {
    const verifier = requiredChecks({ artifacts, spawner: processSpawner, ...options })
    const criteria = await verifier.criteria({ capability: 'code.required-checks', name: 'repo-checks-v1', input: task, operatorId: 't' })
    // A docs-only change of the same tree selects the same files, so only the key decides whether the pass is reused.
    const subject = attempt === 'k1' ? treeId : await change(artifacts, repository, tree.commit, { [`docs/${attempt}.md`]: `${attempt}\n` })
    return verified(artifacts, verifier, criteria, subject, attempt, attempt === 'k1' ? {} : { earlier: await failedEarlier(artifacts, ['unit']) })
  }
  const base: Options = { checkEnv: { JAVA_HOME: jdk17, SECRET_TOKEN: 'hunter2-secret' } }
  const first = await run(base, 'k1')
  assert.equal(first.verdict, 'pass', first.reason)
  assert.doesNotMatch(first.reason, /reused/)
  // Nothing changed, the variables in another order: reused.
  const same = await run({ checkEnv: { SECRET_TOKEN: 'hunter2-secret', JAVA_HOME: jdk17 } }, 'k2')
  assert.match(same.reason, new RegExp(`unit pass \\(reused ${first.verdictId}\\)`))
  // A value changed (same names): runs again.
  const value = await run({ checkEnv: { JAVA_HOME: jdk17, SECRET_TOKEN: 'another-secret' } }, 'k3')
  assert.doesNotMatch(value.reason, /reused/, 'another checkEnv value')
  // A Sandbox mounted when the first had none.
  const sandboxed = await run({ ...base, sandbox: passthrough }, 'k4')
  assert.doesNotMatch(sandboxed.reason, /reused/, 'a Sandbox mounted')
  assert.match((await run({ ...base, sandbox: passthrough }, 'k5')).reason, new RegExp(`unit pass \\(reused ${sandboxed.verdictId}\\)`))
  // Another bind (a path), and a bind made writable.
  const bind = await run({ checkEnv: { JAVA_HOME: jdk21, SECRET_TOKEN: 'hunter2-secret' }, sandbox: passthrough }, 'k6')
  assert.doesNotMatch(bind.reason, /reused/, 'another bind path')
  const writable = await run({ ...base, sandbox: passthrough, checkWritable: ['JAVA_HOME'] }, 'k7')
  assert.doesNotMatch(writable.reason, /reused/, 'a writable bind')
  // No record or key holds a value in clear.
  for (const id of artifacts.idsByKind('check-run')) assert.doesNotMatch(JSON.stringify(artifacts.content(id, 'check-run')), /hunter2-secret|another-secret/)
})

test('a passing check stores a check-run@2 whose stdout blob holds the tail and whose empty stderr has no blob', async () => {
  // The reuse index finding such a record is pinned by the chk-reuse-1 tests below, whose runs are all `check-run@2` now.
  const artifacts = store()
  const repository = repo('checks:\n  - name: say\n    run: echo hello\n')
  const { task, treeId } = await taskOn(artifacts, repository)
  const verifier = requiredChecks({ artifacts, spawner: processSpawner })
  const criteria = await verifier.criteria({ capability: 'code.required-checks', name: 'repo-checks-v1', input: task, operatorId: 't' })
  const request = { workId: 'w', attemptId: `${RUN}-a`, stepId: 'checks', capability: 'code.required-checks', subject: treeId, criteria }
  const first = await verifier.verify(request)
  assert.equal(first.verdict, 'pass', first.reason)
  const run = artifacts.get(first.evidence[0]!)
  assert.ok(run.state === 'stored' && run.envelope.kind === 'check-run' && run.envelope.schemaVersion === 2)
  const content = run.envelope.content as Record<string, unknown>
  assert.equal('stdoutTail' in content || 'stderrTail' in content || 'stderr' in content, false)
  const blob = artifacts.get(content.stdout as string)
  assert.ok(blob.state === 'stored' && blob.envelope.kind === 'check-output' && blob.envelope.classification === 'local-private')
  assert.deepEqual([...blob.envelope.inputs].sort(), [treeId, criteria].sort())
  assert.equal(await checkOutput(artifacts, first.evidence[0]!, 'stdout'), 'hello\n')
})

test('a stored check-run@2 pass is found by the reuse index like the check-run@1 of the same key', async () => {
  const artifacts = memoryArtifacts(
    { ...TASK_KIND, content: taskSchema },
    { ...CHECK_RUN_KIND, content: checkRunSchema },
    { ...CHECK_RUN_V2_KIND, content: checkRunV2Schema },
    { ...VERDICT_KIND, content: verdictSchema },
  ).artifacts
  const subject = (await artifacts.put({ ...TASK_KIND, content: { instructions: 's' }, classification: 'local-private', producer })).id
  const body = { name: 'unit', run: 'x', commit: 'a'.repeat(40), exitCode: 0, signal: null, timedOut: false, durationMs: 1, key: 'k1' }
  const v1 = (
    await artifacts.put({
      ...CHECK_RUN_KIND,
      content: { ...body, key: 'k0', stdoutTail: '', stderrTail: '' },
      inputs: [subject],
      classification: 'local-private',
      producer,
    })
  ).id
  const v2 = (await artifacts.put({ ...CHECK_RUN_V2_KIND, content: body, inputs: [subject], classification: 'local-private', producer })).id
  await putVerdict(artifacts, {
    subject,
    criteria: subject,
    capability: 'code.required-checks',
    verifier: { ref: 'code.required-checks', version: '1' },
    verdict: 'pass',
    reason: 'ok',
    evidence: [v1, v2],
  })
  const index = reuseIndex(artifacts, '/nowhere', {
    checks: { name: 'c', source: { repository: 'r', commit: 'c', path: '.system/checks.yaml' }, checks: [], parallel: 1 } as never,
    extraNames: [],
    nodeVersion: 'v',
  })
  assert.equal((await index.find('k0', 'unit'))?.run, v1)
  assert.equal((await index.find('k1', 'unit'))?.run, v2)
})

test('a failed verdict is not reused; a pass is, on the release event too', async () => {
  const artifacts = store()
  const repository = repo(REUSE, { 'package.json': '{}\n' })
  const { task, tree, treeId } = await taskOn(artifacts, repository)
  const verifier = requiredChecks({ artifacts, spawner: processSpawner })
  const criteria = await verifier.criteria({ capability: 'code.required-checks', name: 'repo-checks-v1', input: task, operatorId: 't' })
  const failed = await verified(artifacts, verifier, criteria, treeId, 'f1')
  assert.equal(failed.verdict, 'fail')
  const again = await verified(artifacts, verifier, criteria, treeId, 'f2')
  assert.equal(again.verdict, 'fail')
  assert.doesNotMatch(again.reason, /reused/)
  // A pass, then the release event over the same inputs: nothing runs again (Item inst-1; chk-reuse-1 ran every check on release).
  const good = repo(REUSE, { 'ok.txt': 'ok\n', 'package.json': '{}\n' })
  const goodTask = await taskOn(artifacts, good)
  const goodCriteria = await verifier.criteria({ capability: 'code.required-checks', name: 'repo-checks-v1', input: goodTask.task, operatorId: 't' })
  const pass = await verified(artifacts, verifier, goodCriteria, goodTask.treeId, 'f3')
  assert.equal(pass.verdict, 'pass', pass.reason)
  const release = await verified(artifacts, verifier, goodCriteria, goodTask.treeId, 'f4', { event: 'release' })
  assert.equal(release.verdict, 'pass', release.reason)
  assert.match(release.reason, new RegExp(`run: unit pass \\(reused ${pass.verdictId}\\), smoke pass \\(reused ${pass.verdictId}\\); skipped: install$`))
  void tree
})

// Item inst-1: a check's key is its definition, the toolchain and the tree of what its `paths` select, never the commit ID or the event
// (the release check of c5dac2a5 ran all 14 checks while the integration Work had passed 9 of them on the same content).
/** A repository whose first commit is the running release, then `a` (the candidate merge) and `b`, which adds only Markdown. */
function releaseWorld(yaml: string, extra: Record<string, string> = {}) {
  const repository = repo(yaml, { 'ok.txt': 'ok\n', 'package.json': '{"packageManager":"pnpm@1.0.0"}\n', ...extra })
  const sh = (...args: string[]) => git(repository, ...args)
  const running = sh('rev-parse', 'HEAD')
  const commit = (path: string) => {
    mkdirSync(join(repository, path, '..'), { recursive: true })
    writeFileSync(join(repository, path), `${path}\n`)
    sh('add', '.')
    sh('commit', '--quiet', '-m', path)
    return sh('rev-parse', 'HEAD')
  }
  const a = commit('src/a.ts')
  const b = commit('NOTES.md')
  return { repository, running, a, b }
}

/** Pins the checks from `commit` and verifies it for `event`, as a change from `parent` when given (a release from the running one). */
async function verifiedAt(
  artifacts: Artifacts,
  verifier: ReturnType<typeof requiredChecks>,
  repository: string,
  commit: string,
  attempt: string,
  event: 'merge_group' | 'release',
  parent?: string,
) {
  const { task } = await taskOn(artifacts, repository, commit, parent)
  const criteria = await verifier.criteria({ capability: 'code.required-checks', name: 'repo-checks-v1', input: task, operatorId: 't' })
  const result = await verifier.verify({
    workId: 'w',
    attemptId: `${RUN}-${attempt}`,
    stepId: 'checks',
    capability: 'code.required-checks',
    subject: task,
    criteria,
    event,
  })
  const verdictId = await putVerdict(artifacts, {
    subject: task,
    criteria,
    capability: 'code.required-checks',
    verifier: { ref: verifier.ref, version: verifier.version },
    verdict: result.verdict,
    reason: result.reason,
    evidence: result.evidence,
  })
  return { ...result, verdictId }
}

test('a pass recorded for merge_group on one commit is reused by a release run on another commit with the same selected tree; a check of the release event alone still runs', async () => {
  const yaml = `${REUSE}  - name: smoke-full\n    run: test -f ok.txt\n    paths: ["**", "!**/*.md"]\n    on: [merge_group, release]\n  - name: upgrade\n    run: test -f ok.txt\n    paths: ["**", "!**/*.md"]\n    on: [release]\n`
  const { repository, running, a, b } = releaseWorld(yaml, { 'pnpm-lock.yaml': 'lock: 1\n' })
  const artifacts = store()
  const verifier = requiredChecks({ artifacts, spawner: processSpawner })
  const merged = await verifiedAt(artifacts, verifier, repository, a, 'i1', 'merge_group')
  assert.equal(merged.verdict, 'pass', merged.reason)
  assert.deepEqual(ranOf(merged.reason), ['install', 'unit', 'smoke', 'smoke-full'])
  const release = await verifiedAt(artifacts, verifier, repository, b, 'i2', 'release', running)
  assert.equal(release.verdict, 'pass', release.reason)
  for (const name of ['unit', 'smoke', 'smoke-full']) assert.match(release.reason, new RegExp(`${name} pass \\(reused ${merged.verdictId}\\)`), name)
  assert.match(
    release.reason,
    /run: install [\d.]+ s, unit pass \(reused [^)]+\), smoke pass \(reused [^)]+\), smoke-full pass \(reused [^)]+\), upgrade [\d.]+ s$/,
  )
})

test('a check that reads SYSTEM_CHECK_BASE (in its run, or in a file its run names) is reused only for the same base and commit', async () => {
  const yaml =
    'checks:\n  - name: impact\n    run: echo "$SYSTEM_CHECK_BASE"\n  - name: affected\n    run: sh tools/affected.sh\n  - name: plain\n    run: test -f ok.txt\n    paths: ["**", "!**/*.md"]\n'
  const { repository, running, a, b } = releaseWorld(yaml, { 'tools/affected.sh': 'git diff --name-only "${SYSTEM_CHECK_BASE}" HEAD\n' })
  const artifacts = store()
  const verifier = requiredChecks({ artifacts, spawner: processSpawner })
  const merged = await verifiedAt(artifacts, verifier, repository, a, 'b1', 'merge_group')
  assert.equal(merged.verdict, 'pass', merged.reason)
  // Another base (the running release) and another commit: only `plain` is reused.
  const release = await verifiedAt(artifacts, verifier, repository, b, 'b2', 'release', running)
  assert.equal(release.verdict, 'pass', release.reason)
  assert.match(release.reason, /run: impact [\d.]+ s, affected [\d.]+ s, plain pass \(reused [^)]+\)$/)
  // The same commit against the same base again: all three are reused.
  const again = await verifiedAt(artifacts, verifier, repository, b, 'b3', 'release', running)
  assert.match(again.reason, /run: impact pass \(reused [^)]+\), affected pass \(reused [^)]+\), plain pass \(reused [^)]+\)$/)
})

test('inst-1: a check that reads the last release (origin/main, else main) is not reused once that release moved', async () => {
  const yaml = 'checks:\n  - name: rehearse\n    run: sh tools/rehearse.sh\n    paths: ["**", "!**/*.md"]\n'
  const { repository, running, a, b } = releaseWorld(yaml, { 'tools/rehearse.sh': 'git rev-parse --verify -q origin/main || git rev-parse main\n' })
  git(repository, 'branch', '-f', 'main', running)
  const artifacts = store()
  const verifier = requiredChecks({ artifacts, spawner: processSpawner })
  assert.equal((await verifiedAt(artifacts, verifier, repository, a, 'r1', 'merge_group')).verdict, 'pass')
  // The same last release: the pass is reused by the release run.
  assert.match((await verifiedAt(artifacts, verifier, repository, b, 'r2', 'release', running)).reason, /rehearse pass \(reused [^)]+\)$/)
  // main moved: the rehearsal runs again.
  git(repository, 'branch', '-f', 'main', a)
  assert.match((await verifiedAt(artifacts, verifier, repository, b, 'r3', 'release', running)).reason, /run: rehearse [\d.]+ s$/)
})

test('w1: a check named deps with `setup: true` runs first and once, and is never reused; a later check is reused', async () => {
  const yaml =
    'checks:\n  - name: deps\n    setup: true\n    run: touch "$HOME/deps.done"\n  - name: later\n    run: test -f "$HOME/deps.done"\n    paths: ["**", "!**/*.md"]\n'
  const { repository, running, a, b } = releaseWorld(yaml)
  const artifacts = store()
  const verifier = requiredChecks({ artifacts, spawner: processSpawner })
  const merged = await verifiedAt(artifacts, verifier, repository, a, 's1', 'merge_group')
  assert.equal(merged.verdict, 'pass', merged.reason)
  assert.deepEqual(ranOf(merged.reason), ['deps', 'later'])
  // Only Markdown changed: `later` is reused, so the setup check has nothing to set up and is skipped, not run for nothing.
  const release = await verifiedAt(artifacts, verifier, repository, b, 's2', 'release', running)
  assert.equal(release.verdict, 'pass', release.reason)
  assert.deepEqual(ranOf(release.reason), ['later'])
  assert.match(release.reason, /skipped: deps/)
  // A newly approved setup changes what 'later' sees, even at the same commit.
  storeConfig(repository, yaml.replace('touch "$HOME/deps.done"', '"true"'))
  const changed = await verifiedAt(artifacts, verifier, repository, b, 's3', 'release', running)
  assert.equal(changed.verdict, 'fail', changed.reason)
  assert.deepEqual(changed.failure, { kind: 'check', check: 'later' })
})

test('w1: a file that declares `setup:` on one check does not read the names install and build as setup', async () => {
  const yaml =
    'parallel: 4\nchecks:\n  - name: install\n    run: "true"\n  - name: first\n    run: \'touch "$HOME/first.start"; ' +
    waitFor('second.start') +
    '\'\n  - name: second\n    run: \'touch "$HOME/second.start"; ' +
    waitFor('first.start') +
    '\'\n  - name: deps\n    setup: true\n    run: "true"\n'
  const { result } = await verifyChange(yaml, {}, true)
  // `first` and `second` need each other running: they start together only because `install` (declared nothing) is not a setup check.
  assert.equal(result.verdict, 'pass', result.reason)
})

test('w1: `reads: [release]` keys on the release commit without the text being in the run, and `reads: [base]` on the base; undeclared checks do not read either', async () => {
  const yaml =
    'checks:\n  - name: rehearse\n    run: sh tools/rehearse.sh\n    reads: [release]\n    paths: ["**", "!**/*.md"]\n  - name: impact\n    run: echo "$SYSTEM_CHECK_BASE"\n    reads: [base]\n  - name: unaware\n    run: echo "$SYSTEM_CHECK_BASE" origin/main\n    paths: ["**", "!**/*.md"]\n'
  const { repository, running, a, b } = releaseWorld(yaml, { 'tools/rehearse.sh': 'git rev-parse HEAD\n' })
  git(repository, 'branch', '-f', 'main', running)
  const artifacts = store()
  const verifier = requiredChecks({ artifacts, spawner: processSpawner })
  assert.equal((await verifiedAt(artifacts, verifier, repository, a, 'x1', 'merge_group')).verdict, 'pass')
  // Another base and commit: `impact` runs again; `rehearse` (same last release) and `unaware` (declares nothing) are reused.
  assert.match(
    (await verifiedAt(artifacts, verifier, repository, b, 'x2', 'release', running)).reason,
    /run: rehearse pass \(reused [^)]+\), impact [\d.]+ s, unaware pass \(reused [^)]+\)$/,
  )
  // The last release moved: only `rehearse` runs again.
  git(repository, 'branch', '-f', 'main', a)
  assert.match(
    (await verifiedAt(artifacts, verifier, repository, b, 'x3', 'release', running)).reason,
    /run: rehearse [\d.]+ s, impact pass \(reused [^)]+\), unaware pass \(reused [^)]+\)$/,
  )
})

for (const mode of ['declared', 'scanned']) {
  test(`reuse keys inherit ${mode} base and release inputs from preceding setup checks only`, async () => {
    const { repository, running, a, b } = releaseWorld(REUSE, { 'tools/release.sh': 'echo origin/main\n' })
    const plain = { run: 'true', timeoutSeconds: 600 }
    const input = (read: 'release' | 'base', run: string) => (mode === 'declared' ? { reads: [read] } : { run })
    const checks: Check[] = [
      { ...plain, name: 'before' },
      { ...plain, name: 'prepare', setup: true, ...input('release', 'sh tools/release.sh') },
      { ...plain, name: 'between' },
      { ...plain, name: 'build', setup: true, ...input('base', 'echo "$SYSTEM_CHECK_BASE"') },
      { ...plain, name: 'after' },
    ]
    const index = reuseIndex(store(), repository, {
      checks: { name: 'c', source: { repository, commit: b, path: '.system/checks.yaml' }, checks },
      extraNames: [],
      nodeVersion: 'v',
    })
    const keys = (base: string) => Promise.all(checks.filter((check) => !check.setup).map((check) => index.keyOf(check, b, base)))
    git(repository, 'update-ref', 'refs/remotes/origin/main', running)
    const original = await keys(running)
    const changed = async (base: string) => (await keys(base)).map((key, i) => key !== original[i])
    assert.deepEqual(await changed(running), [false, false, false])
    const base = await changed(a)
    git(repository, 'update-ref', 'refs/remotes/origin/main', a)
    assert.deepEqual({ base, release: await changed(running) }, { base: [false, false, true], release: [false, true, true] })
  })
}

test('w1: timeoutSeconds has no ceiling, and the named-test bound is a documented default', () => {
  const parsed = parseChecksFile('checks:\n  - name: slow\n    run: x\n    timeoutSeconds: 7200\n')
  assert.ok('checks' in parsed && parsed.checks[0]!.timeoutSeconds === 7200, JSON.stringify(parsed))
  assert.ok(DEFAULT_NAMED_TEST_TIMEOUT_SECONDS > 300)
})

test('inDependencyOrder: a check declaring `setup: true` is a setup check whatever its name', async () => {
  const list = [{ name: 'a' }, { name: 'deps', setup: true }, { name: 'b' }]
  const order: string[] = []
  const gate = Promise.withResolvers<void>()
  const outcomes = inDependencyOrder(list, 8, async ({ name }) => {
    order.push(`start ${name}`)
    if (name === 'deps') await gate.promise
    order.push(`end ${name}`)
  })
  await new Promise((resolve) => setImmediate(resolve))
  assert.ok(!order.includes('start b'), order.join(', '))
  gate.resolve()
  await Promise.all(outcomes)
  assert.ok(order.indexOf('start b') > order.indexOf('end deps'))
})
