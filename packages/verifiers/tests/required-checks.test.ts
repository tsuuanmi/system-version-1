/** The required checks (code.required-checks) against real git repositories: pinning, the base run, failure reasons, timeouts, checkEnv and `parallel`. */
import { storeConfig } from '../../testing/support/repo-config.ts'
import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import type { Spawner } from '@system/attempt'
import { checkOutput } from '../../testing/support/check-run.ts'
import { processSpawner } from '../../testing/support/process.ts'
import { git, makeRepo } from '../../testing/support/repo.ts'
import { GIT_TREE_KIND, type GitTreeContent } from '@system/work'
import { failureLine } from '../src/reasons.ts'
import { CHECK_RUN_KIND, checkEnvSchema, checkRunSchema, requiredChecks, type CheckRun } from '../src/checks.ts'
import { inDependencyOrder, runCheck, stopLeftovers } from '../src/check-run.ts'
import { parseChecksFile } from '@system/work/contract'
import { root, RUN, store, repo, taskOn, change, CHECKS, verifyChange, ranOf, waitFor } from './support.ts'

test("criteria are pinned from the repository's approved config in the store, refused with no row (naming system repo add)", async () => {
  const artifacts = store()
  const verifier = requiredChecks({ artifacts, spawner: processSpawner })
  const pinned = await verifier.criteria({
    capability: 'code.required-checks',
    name: 'repo-checks-v1',
    input: (await taskOn(artifacts, repo(CHECKS))).task,
    operatorId: 't',
  })
  const read = artifacts.get(pinned)
  assert.equal(read.state === 'stored' && read.envelope.kind, 'checks')
  assert.deepEqual(read.state === 'stored' && (read.envelope.content as { checks: { name: string }[] }).checks.map((c) => c.name), ['value-is-good', 'prints'])
  await assert.rejects(
    () => verifier.criteria({ capability: 'code.required-checks', name: 'repo-checks-v1', input: undefined, operatorId: 't' }),
    /no input task/,
  )
  await assert.rejects(
    async () =>
      verifier.criteria({ capability: 'code.required-checks', name: 'repo-checks-v1', input: (await taskOn(artifacts, repo())).task, operatorId: 't' }),
    /system repo add/,
  )
})

test('an unknown criteria name refuses admission, naming the known ones: a typo never means "every check passes"', async () => {
  const artifacts = store()
  const verifier = requiredChecks({ artifacts, spawner: processSpawner })
  const { task } = await taskOn(artifacts, repo(CHECKS))
  for (const name of ['v1', 'red-vl', 'repo-checks-v3', 'red-v1', 'tests-frozen-v1']) {
    await assert.rejects(
      verifier.criteria({ capability: 'code.required-checks', name, input: task, operatorId: 't' }),
      /unknown criteria .*known: repo-checks-v1, repo-checks-v2, repo-checks-release-v1, satisfied-tests-v1$/,
      name,
    )
  }
  await verifier.criteria({ capability: 'code.required-checks', name: 'repo-checks-v1', input: task, operatorId: 't' })
})

test('a change given as the input pins the checks from its parent commit, not from its own tree; a tree with no parent is refused', async () => {
  const artifacts = store()
  const verifier = requiredChecks({ artifacts, spawner: processSpawner })
  const repository = repo(CHECKS)
  const { tree, treeId } = await taskOn(artifacts, repository)
  await assert.rejects(verifier.criteria({ capability: 'code.required-checks', name: 'repo-checks-v1', input: treeId, operatorId: 't' }), /no parent commit/)
  // The change rewrites the checks file to nothing; the criteria still come from the base it was made on.
  const subject = await change(artifacts, repository, tree.commit, { '.system/checks.yaml': 'checks:\n  - name: weak\n    run: "true"\n' })
  const pinned = artifacts.get(await verifier.criteria({ capability: 'code.required-checks', name: 'repo-checks-v1', input: subject, operatorId: 't' }))
  assert.deepEqual(pinned.state === 'stored' && (pinned.envelope.content as { checks: { name: string }[] }).checks.map((c) => c.name), [
    'value-is-good',
    'prints',
  ])
})

test('checks run on the exact subject commit: a good change passes with one evidence Artifact per check', async () => {
  const artifacts = store()
  const repository = repo(CHECKS)
  const { task, tree } = await taskOn(artifacts, repository)
  const verifier = requiredChecks({ artifacts, spawner: processSpawner })
  const criteria = await verifier.criteria({ capability: 'code.required-checks', name: 'repo-checks-v1', input: task, operatorId: 't' })
  const subject = await change(artifacts, repository, tree.commit, { 'NOTES.md': 'added\n' })
  const result = await verifier.verify({ workId: 'w', attemptId: `${RUN}-a`, stepId: 'checks', capability: 'code.required-checks', subject, criteria })
  assert.equal(result.verdict, 'pass', result.reason)
  assert.deepEqual([result.subject, result.criteria, result.evidence.length], [subject, criteria, 2])
  const run = artifacts.get(result.evidence[1]!)
  assert.ok(run.state === 'stored' && run.envelope.schemaVersion === 2 && !('stdoutTail' in (run.envelope.content as object)))
  assert.equal(await checkOutput(artifacts, result.evidence[1]!, 'stdout'), 'checked\n')
  assert.equal(await checkOutput(artifacts, result.evidence[1]!, 'stderr'), '')
  assert.equal('stderr' in (run.envelope.content as object), false, 'an empty tail has no blob and no key')
  assert.equal(git(repository, 'worktree', 'list').trim().split('\n').length, 1, 'the check worktree is removed')
})

test('a change that breaks a check fails; a Worker editing a checks file cannot weaken the pinned criteria', async () => {
  const artifacts = store()
  const repository = repo(CHECKS)
  const { task, tree } = await taskOn(artifacts, repository)
  const verifier = requiredChecks({ artifacts, spawner: processSpawner })
  const criteria = await verifier.criteria({ capability: 'code.required-checks', name: 'repo-checks-v1', input: task, operatorId: 't' })
  const subject = await change(artifacts, repository, tree.commit, {
    'value.txt': 'bad\n',
    '.system/checks.yaml': 'checks:\n  - name: nothing\n    run: "true"\n',
  })
  const result = await verifier.verify({ workId: 'w', attemptId: `${RUN}-a`, stepId: 'checks', capability: 'code.required-checks', subject, criteria })
  assert.equal(result.verdict, 'fail')
  assert.match(result.reason, /value-is-good \(exit 1\)/)
})

/** One shared counter outside the verifier's HOMEs (the base has a HOME of its own, vf-1): fail the first N runs, then pass. */
const failFirst = (count: number) => {
  const counter = join(mkdtempSync(join(root, 'counter-')), 'n')
  return `n=$(cat "${counter}" 2>/dev/null || echo 0); echo $((n+1)) > "${counter}"; [ "$n" -ge ${count} ]`
}

const flakyChecks = (count: number) => `checks:
  - name: transient
    run: '${failFirst(count)}'
`

test('an inconclusive verdict follows the change when it passes on re-run', async () => {
  const { result, runs, commits, base, repository } = await verifyChange(flakyChecks(2), { 'NOTES.md': 'x\n' })
  assert.equal(result.verdict, 'pass', result.reason)
  assert.match(result.reason, /re-run/)
  assert.deepEqual(result.flaky, { checks: ['transient'] })
  assert.equal(result.evidence.length, 3, 'a recovered change does not run the base twice')
  assert.notEqual(commits[0], base)
  assert.deepEqual(commits, [commits[0], base, commits[0]])
  assert.deepEqual(
    runs.map((run) => run.exitCode),
    [1, 1, 0],
  )
  assert.equal(git(repository, 'worktree', 'list').trim().split('\n').length, 1, 'all worktrees are removed')
})

test("a base that passes on re-run makes the change's failure count", async () => {
  const { result, runs, commits, base } = await verifyChange(flakyChecks(3), { 'NOTES.md': 'x\n' })
  assert.equal(result.verdict, 'fail', result.reason)
  assert.match(result.reason, /failed:/)
  assert.match(result.reason, /re-run/)
  assert.notEqual(commits[0], base)
  assert.deepEqual(commits, [commits[0], base, commits[0], base])
  assert.deepEqual(
    runs.map((run) => run.exitCode),
    [1, 1, 1, 0],
  )
})

test('still inconclusive after the re-run is held with all four runs as evidence', async () => {
  const { result, runs, commits, base, repository } = await verifyChange('checks:\n  - name: ok\n    run: "true"\n  - name: broken\n    run: "false"\n', {
    'NOTES.md': 'x\n',
  })
  assert.equal(result.verdict, 'inconclusive', result.reason)
  assert.match(result.reason, /broken/)
  assert.match(result.reason, /the base fails it too/)
  // i-38: all four failing runs agree, so this is base-broken, not load.
  assert.equal(result.cause, undefined)
  assert.deepEqual(result.failure, { kind: 'check', check: 'broken', cause: 'base-broken' })
  assert.match(result.reason, /also on a re-run/)
  assert.equal(result.evidence.length, 7)
  assert.notEqual(commits[0], base)
  assert.deepEqual(commits, [commits[0], commits[0], base, base, commits[0], base, base])
  assert.deepEqual(
    runs.map((run) => run.name),
    ['ok', 'broken', 'ok', 'broken', 'broken', 'ok', 'broken'],
  )
  assert.deepEqual(
    runs.map((run) => run.exitCode),
    [0, 1, 0, 1, 1, 0, 1],
  )
  assert.equal(git(repository, 'worktree', 'list').trim().split('\n').length, 1, 'both worktrees are removed')
})

test('the re-run is bounded to one', async () => {
  const { result, runs, commits, base } = await verifyChange('checks:\n  - name: broken\n    run: "false"\n', { 'NOTES.md': 'x\n' })
  assert.equal(result.verdict, 'inconclusive', result.reason)
  assert.equal(runs.filter((run) => run.name === 'broken').length, 4, 'exactly two runs on the change and two on the base')
  assert.deepEqual(commits, [commits[0], base, commits[0], base])
})

test("a red: key of DNA's checks.yaml still parses and changes nothing, in a pass or a fail", async () => {
  const { result } = await verifyChange('checks:\n  - name: ok\n    run: "true"\n    red: pass\n', { 'NOTES.md': 'x\n' })
  assert.equal(result.verdict, 'pass', result.reason)
  assert.doesNotMatch(result.reason, /red/)
  const failing = await verifyChange('checks:\n  - name: bad\n    run: "false"\n    red: fail\n', { 'NOTES.md': 'x\n' }, true)
  assert.equal(failing.result.verdict, 'fail', failing.result.reason)
  assert.equal(failing.result.cause, undefined, 'a plain failure is not Outside')
  assert.doesNotMatch(failing.result.reason, /red:/)
})

test('i-43: a recovered change passes with flaky; on partial recovery only the check still failing is blamed', async () => {
  const { result, runs, commits, base } = await verifyChange(flakyChecks(1), { 'NOTES.md': 'x\n' })
  assert.equal(result.verdict, 'pass', result.reason)
  assert.match(result.reason, /re-run/)
  assert.deepEqual(result.flaky, { checks: ['transient'] })
  assert.deepEqual(commits, [commits[0], base, commits[0]])
  assert.deepEqual(
    runs.map((run) => run.exitCode),
    [1, 0, 0],
  )
  const again = await verifyChange(`${flakyChecks(1)}  - name: value-is-good\n    run: grep -qx good value.txt\n`, { 'value.txt': 'bad\n' })
  assert.equal(again.result.verdict, 'fail')
  assert.match(again.result.reason, /value-is-good \(exit 1\)/)
  assert.deepEqual(again.result.failure, { kind: 'check', check: 'value-is-good' }, again.result.reason)
  assert.doesNotMatch(again.result.reason, /transient: the change broke it/)
  assert.equal(again.result.flaky, undefined)
  assert.deepEqual(
    again.runs.map((run) => run.exitCode),
    [1, 1, 0, 0, 0, 1],
    'change, base, change: only the second check still fails on the re-run',
  )
})

test('a failing check that is not a test run puts the last lines of its stderr (else stdout) into the reason', async () => {
  const doc = 'DOC-IMP-001 docs/operations/runbook.md: covered path changed; update it or waive it'
  const { result } = await verifyChange(
    `checks:\n  - name: docs\n    run: 'grep -qx good value.txt && exit 0; echo noise >&2; echo "${doc}" >&2; exit 1'\n  - name: lint\n    run: 'grep -qx good value.txt && exit 0; echo "only stdout says it"; exit 2'\n`,
    { 'value.txt': 'bad\n' },
  )
  assert.equal(result.verdict, 'fail')
  assert.ok(result.reason.includes(`docs: noise | ${doc}`), result.reason)
  assert.ok(result.reason.includes('lint: only stdout says it'), result.reason)
  assert.deepEqual(result.failure, { kind: 'check', check: 'docs' }, 'a check names itself and no test')
})

test("a failed check's reason is the tail of its output, unfiltered, bounded and masked; no test is read from reporter glyphs", () => {
  const spec = '✖ failing tests:\n\ntest at file:///a/b.test.ts:3:1\n✖ does x (1.2ms)\n  AssertionError: boom\n'
  assert.equal(failureLine('unit', 1, null, spec).reason, 'unit: test at file:///a/b.test.ts:3:1 | ✖ does x (1.2ms) | AssertionError: boom')
  assert.equal(failureLine('unit', 1, null, 'plain stderr').reason, 'unit: plain stderr')
  const long = failureLine('docs', 1, null, `${'x'.repeat(1000)}\n`).reason
  assert.ok(long.length <= 'docs: '.length + 300 + 1, String(long.length))
  // The tail must not start with the second half of a character at the truncation boundary.
  for (const n of [298, 299]) {
    const suffix = 'x'.repeat(n)
    assert.equal(failureLine('docs', 1, null, `prefix𝛼${suffix}`).reason, `docs: ${n === 298 ? '𝛼' : ''}${suffix}`)
  }
  assert.equal(failureLine('docs', 1, null, '').reason, 'docs (exit 1)')
  assert.equal(failureLine('docs', 1, null, 'token=abc123\n', ['abc123']).reason, 'docs: token=[redacted]')
})

const JUNIT = (file: string, test: string, message: string, extra = '') =>
  `<?xml version="1.0" encoding="utf-8"?><testsuites><testsuite name="${test}" file="${file}"><testcase name="${test}" file="${file}"><failure message="${message}" type="Error"/></testcase>${extra}</testsuite></testsuites>`

test('i-42: a check that writes a JUnit report to SYSTEM_CHECK_REPORT fails with its file, test and first message line, and failure.test is set', async () => {
  const xml = JUNIT('$PWD/t.test.ts', 'adds up', 'boom&#10;second', '<testcase name="two" file="$PWD/t.test.ts"><failure message="x"/></testcase>')
  const { result } = await verifyChange(
    `checks:\n  - name: unit\n    run: ${JSON.stringify(`[ -e NOTES.md ] || exit 0\ncat > "$SYSTEM_CHECK_REPORT" <<EOF\n${xml}\nEOF\nexit 1`)}\n`,
    { 'NOTES.md': 'x\n' },
  )
  assert.equal(result.verdict, 'fail')
  assert.ok(result.reason.includes('unit: t.test.ts "adds up": boom (and 1 more)'), result.reason)
  assert.deepEqual(result.failure, { kind: 'check', check: 'unit', test: 't.test.ts "adds up"' })
})

test('i-42: a missing, empty or malformed report keeps the output tail and no test; a stale report from an earlier run is never read', async () => {
  const cases: Record<string, string> = {
    missing: 'echo tail-text; exit 1',
    empty: ': > "$SYSTEM_CHECK_REPORT"; echo tail-text; exit 1',
    malformed: 'echo "<testsuites><oops" > "$SYSTEM_CHECK_REPORT"; echo tail-text; exit 1',
    emptyFile: `echo '${JUNIT('', 'adds up', 'boom')}' > "$SYSTEM_CHECK_REPORT"; echo tail-text; exit 1`,
  }
  for (const [name, run] of Object.entries(cases)) {
    const { result } = await verifyChange(`checks:\n  - name: unit\n    run: ${JSON.stringify(`[ -e NOTES.md ] || exit 0; ${run}`)}\n`, { 'NOTES.md': 'x\n' })
    assert.equal(result.verdict, 'fail', name)
    assert.ok(result.reason.includes('unit: tail-text'), `${name}: ${result.reason}`)
    assert.doesNotMatch(result.reason, /old failure/, name)
    assert.deepEqual(result.failure, { kind: 'check', check: 'unit' }, name)
  }
  // A file an earlier run left at the report path: removed before the run, so a check that writes nothing never has it read.
  const home = mkdtempSync(join(root, 'stale-home-'))
  mkdirSync(join(home, '.system-check-reports'))
  writeFileSync(join(home, '.system-check-reports', 'unit.xml'), JUNIT('/w/t.test.ts', 'old', 'old failure'))
  const deps = {
    spawner: processSpawner,
    now: () => Date.now(),
    givenEnv: {},
    extra: [],
    checkBase: 'base',
    path: process.env.PATH ?? '/usr/bin:/bin',
    scratch: home,
    node: undefined,
    pnpmVersion: undefined,
    stopped: new Set<number>(),
    keyOf: async () => 'k',
  }
  const ran = await runCheck(deps, { name: 'unit', run: 'echo tail-text; exit 1', timeoutSeconds: 60 } as never, home, 'c', home, false)
  assert.equal(ran.failed, 'unit: tail-text')
  assert.deepEqual(ran.fields, { kind: 'check', check: 'unit' })
})

test('a failing check that prints to both stdout and stderr quotes both in the reason', async () => {
  const { result } = await verifyChange(
    `checks:\n  - name: repository-policy\n    run: 'grep -qx good value.txt && exit 0; echo "F401 unused import"; echo "Audited 8 packages in 0.20ms" >&2; exit 1'\n`,
    { 'value.txt': 'bad\n' },
  )
  assert.equal(result.verdict, 'fail')
  assert.ok(result.reason.includes('repository-policy: stdout: F401 unused import | stderr: Audited 8 packages in 0.20ms'), result.reason)
})

test('failureLine labels both streams within OWN_ERROR_MAX when both have text, and keeps one stream unlabelled', () => {
  assert.equal(
    failureLine('lint', 1, null, { stdout: 'err on stdout\n', stderr: 'progress on stderr\n' }).reason,
    'lint: stdout: err on stdout | stderr: progress on stderr',
  )
  // Whitespace-only other stream counts as one stream (unlabelled).
  assert.equal(failureLine('lint', 1, null, { stdout: 'only stdout\n', stderr: '   \n' }).reason, 'lint: only stdout')
  assert.equal(failureLine('lint', 1, null, { stdout: ' \t\n', stderr: 'only stderr\n' }).reason, 'lint: only stderr')
  // Both long: shared 300-char bound after "lint: ".
  const bothLong = failureLine('lint', 1, null, { stdout: 'a'.repeat(500), stderr: 'b'.repeat(500) }).reason
  assert.ok(bothLong.length <= 'lint: '.length + 300, String(bothLong.length))
  assert.ok(bothLong.includes('stdout: '), bothLong)
  assert.ok(bothLong.includes('stderr: '), bothLong)
  // One short, one long: the long stream uses the leftover budget.
  const oneLong = failureLine('lint', 1, null, { stdout: 'b'.repeat(250), stderr: 'ok' }).reason
  assert.ok(oneLong.includes(`stdout: ${'b'.repeat(250)}`), oneLong)
  assert.ok(oneLong.includes('stderr: ok'), oneLong)
  // Secrets masked in both streams.
  assert.equal(
    failureLine('lint', 1, null, { stdout: 'key=sec1', stderr: 'tok=sec2' }, ['sec1', 'sec2']).reason,
    'lint: stdout: key=[redacted] | stderr: tok=[redacted]',
  )
})

test('when only some failed checks fail on the base too, the verdict is fail', async () => {
  const { result } = await verifyChange('checks:\n  - name: broken\n    run: "false"\n  - name: value-is-good\n    run: grep -qx good value.txt\n', {
    'value.txt': 'bad\n',
  })
  assert.equal(result.verdict, 'fail')
})

test('nothing runs on the base when the subject is the base itself', async () => {
  const { result } = await verifyChange('checks:\n  - name: broken\n    run: "false"\n', {}, true)
  assert.equal(result.verdict, 'fail')
  assert.equal(result.evidence.length, 1)
})

test('the base run runs the checks before the failed one first', async () => {
  const { result } = await verifyChange(
    'checks:\n  - name: setup\n    run: touch ready\n  - name: needs-ready\n    run: test -f ready && exit 1\n  - name: after\n    run: "true"\n',
    { 'NOTES.md': 'x\n' },
  )
  assert.equal(result.verdict, 'inconclusive')
  assert.equal(
    result.evidence.length,
    8,
    'three on the change, two on the base, then one on the change and two on the base: nothing after the last failed check',
  )
})

test('a check over its timeout fails', async () => {
  const artifacts = store()
  const repository = repo('checks:\n  - name: slow\n    run: sleep 30\n    timeoutSeconds: 1\n')
  const { task, treeId } = await taskOn(artifacts, repository)
  const verifier = requiredChecks({ artifacts, spawner: processSpawner })
  const criteria = await verifier.criteria({ capability: 'code.required-checks', name: 'repo-checks-v1', input: task, operatorId: 't' })
  const result = await verifier.verify({ workId: 'w', attemptId: `${RUN}-a`, stepId: 'checks', capability: 'code.required-checks', subject: treeId, criteria })
  assert.equal(result.verdict, 'fail')
  assert.match(result.reason, /slow \(timed out after 1 s\)/)
})

// 2026-11-07: Xvfb processes leaked by a Worker's own tests held a finished attempt "running" for 33 min.
test('a check that leaves an Xvfb or Chrome behind fails, naming it; the leftover is stopped', async () => {
  const artifacts = store()
  const repository = repo(
    'checks:\n  - name: leaky\n    run: ln -s "$(command -v sleep)" Xvfb && setsid ./Xvfb 120 >/dev/null 2>&1 & until [ "$(cat /proc/$!/comm 2>/dev/null)" = Xvfb ]; do sleep 0.05; done\n  - name: clean\n    run: echo fine\n',
  )
  const { task, treeId } = await taskOn(artifacts, repository)
  const verifier = requiredChecks({ artifacts, spawner: processSpawner })
  const criteria = await verifier.criteria({ capability: 'code.required-checks', name: 'repo-checks-v1', input: task, operatorId: 't' })
  // The leftover is known by the pid the verifier names, never by its name: this machine is shared.
  let leftover = 0
  try {
    const result = await verifier.verify({
      workId: 'w',
      attemptId: `${RUN}-a`,
      stepId: 'checks',
      capability: 'code.required-checks',
      subject: treeId,
      criteria,
    })
    assert.equal(result.verdict, 'fail')
    assert.match(result.reason, /leaky \(left running: Xvfb pid \d+\)/)
    leftover = Number(/Xvfb pid (\d+)/.exec(result.reason)![1])
    assert.doesNotMatch(result.reason, /clean/)
    const run = artifacts.get(result.evidence[0]!)
    assert.match(JSON.stringify(run.state === 'stored' && (run.envelope.content as { leftovers: string[] }).leftovers), /Xvfb pid \d+/)
    // SIGKILL is sent; the process is gone once init has reaped it, which a loaded machine takes a while to do.
    for (const end = Date.now() + 30_000; Date.now() < end; ) {
      try {
        process.kill(leftover, 0)
      } catch {
        break
      }
      await new Promise((resolve) => setTimeout(resolve, 20))
    }
    assert.throws(() => process.kill(leftover, 0), 'the leftover is stopped')
  } finally {
    if (leftover)
      try {
        process.kill(leftover, 'SIGKILL')
      } catch {
        /* stopped */
      }
  }
})

/** A repository whose checks are `checks`, with `files` beside them (package.json, test files), and a change on it; returns the verdict. */
/** `added` goes into the change itself, not the base: a check on it that fails the change passes the base. */
async function verdictOf(checks: string, files: Record<string, string>, added: Record<string, string> = {}, spawner: Spawner = processSpawner) {
  const artifacts = store()
  const repository = repo(checks)
  for (const [path, text] of Object.entries(files)) writeFileSync(join(repository, path), text)
  git(repository, 'add', '.')
  if (Object.keys(files).length) git(repository, 'commit', '--quiet', '-m', 'files')
  const { task, tree } = await taskOn(artifacts, repository)
  const verifier = requiredChecks({ artifacts, spawner })
  const criteria = await verifier.criteria({ capability: 'code.required-checks', name: 'repo-checks-v1', input: task, operatorId: 't' })
  const subject = await change(artifacts, repository, tree.commit, { 'NOTES.md': 'added\n', ...added })
  return verifier.verify({ workId: 'w', attemptId: `${RUN}-a`, stepId: 'checks', capability: 'code.required-checks', subject, criteria })
}

test("the checks run on the Node the repository asks for, whatever Node is first on the Host's PATH", async () => {
  // A Node 22 first on PATH, as the Host had twice.
  const old = mkdtempSync(join(root, 'node22-'))
  writeFileSync(join(old, 'node'), '#!/bin/sh\necho v22.0.0\nexit 0\n', { mode: 0o755 })
  const path = process.env.PATH
  process.env.PATH = `${old}:${path}`
  try {
    const result = await verdictOf('checks:\n  - name: node\n    run: test "$(node -p process.versions.node | cut -d. -f1)" = 24\n', {
      'package.json': '{ "engines": { "node": ">=24.9.0" } }\n',
    })
    assert.equal(result.verdict, 'pass', result.reason)
  } finally {
    process.env.PATH = path
  }
})

test('a failed check says in one line which check and the tail of its output', async () => {
  const failing =
    "import { test } from 'node:test'\nimport assert from 'node:assert/strict'\ntest('adds', () => { assert.equal(1 + 1, 3) })\ntest('fine', () => {})\n"
  const result = await verdictOf('checks:\n  - name: unit\n    run: test ! -f adds.test.mjs || node --test adds.test.mjs\n', {}, { 'adds.test.mjs': failing })
  assert.equal(result.verdict, 'fail')
  assert.match(result.reason, /^failed: unit: .*diff: 'simple'/, 'the reason is the tail of the output, unparsed')
  assert.deepEqual(result.failure, { kind: 'check', check: 'unit' }, 'the Verdict carries the failed check as fields')
})

test('a failing verdict says per check whether the base fails it too or the change broke it (reopen-1)', async () => {
  const { result } = await verifyChange('checks:\n  - name: broken\n    run: "false"\n  - name: value\n    run: test ! -f bad.txt\n', { 'bad.txt': 'x\n' })
  assert.equal(result.verdict, 'fail', result.reason)
  assert.match(result.reason, /\(broken: the base fails it too; value: the change broke it, the base passes\)$/)
  assert.deepEqual(result.failure, { kind: 'check', check: 'broken' })
})

test('a change whose own helper breaks a check is failed, not held, though the base passes it (vf-1)', async () => {
  // The change adds helper.flag, which makes the check leave state in HOME and fail; the base passes unless that state is there, so a base run sharing the change's HOME would look broken too.
  const run = `if [ -f helper.flag ]; then touch "$HOME/left-behind"; exit 1; fi; test ! -e "$HOME/left-behind"`
  const { result } = await verifyChange(`checks:\n  - name: smoke\n    run: '${run}'\n`, { 'helper.flag': 'x\n' })
  assert.equal(result.verdict, 'fail', result.reason)
  assert.match(result.reason, /smoke: the change broke it, the base passes/)
})

test('a check that is not a test run quotes the tail of its output, unfiltered (no package-manager noise list)', () => {
  const noisy = 'Progress: resolved 120, reused 120, downloaded 0, added 0\nsrc/a.ts:3 lint: no-unused-vars\nDone in 2.1s\n'
  assert.equal(
    failureLine('lint', 1, null, noisy).reason,
    'lint: Progress: resolved 120, reused 120, downloaded 0, added 0 | src/a.ts:3 lint: no-unused-vars | Done in 2.1s',
  )
})

test('a timed-out check is a check failure with the timeout as its cause', { timeout: 180_000 }, async () => {
  const hanging =
    "import { writeFileSync } from 'node:fs'\nimport { test } from 'node:test'\ntest('first', () => {})\ntest('waits forever', () => {\n  writeFileSync('started', '')\n  return new Promise(() => { setInterval(() => {}, 1000) })\n})\n"
  // Interrupt only after the hanging test writes `started`, so a slow runner never times out before `node --test` enters it.
  const runner = [
    "const { spawn } = require('node:child_process');",
    "const { existsSync } = require('node:fs');",
    "const child = spawn('/bin/sh', ['-c', process.argv[1]], { detached: true, stdio: 'inherit' });",
    'let timedOut = false;',
    'const poll = setInterval(() => {',
    "  if (!timedOut && existsSync('started')) {",
    '    timedOut = true;',
    '    clearInterval(poll);',
    "    try { process.kill(-child.pid, 'SIGINT') } catch {}",
    '  }',
    '}, 20);',
    "process.on('SIGTERM', () => { try { process.kill(-child.pid, 'SIGTERM') } catch {} });",
    "child.on('exit', (code) => { clearInterval(poll); process.exit(timedOut ? 124 : (code ?? 1)) });",
  ].join(' ')
  const waitForStart: Spawner = {
    spawn(spec) {
      if (spec.argv[0] !== 'timeout' || spec.argv[6] !== '/bin/sh' || spec.argv[7] !== '-c') return processSpawner.spawn(spec)
      return processSpawner.spawn({ ...spec, argv: ['node', '-e', runner, spec.argv[8]!] })
    },
  }
  const result = await verdictOf(
    'checks:\n  - name: unit\n    run: test ! -f hangs.test.mjs || node --test hangs.test.mjs\n    timeoutSeconds: 3\n',
    {},
    { 'hangs.test.mjs': hanging },
    waitForStart,
  )
  assert.equal(result.verdict, 'fail')
  assert.match(result.reason, /^failed: unit \(timed out after 3 s\)/)
  assert.deepEqual(result.failure, { kind: 'check', check: 'unit', cause: 'timeout' })
})

test('engines.node ranges: the comparators package.json uses', async () => {
  const { satisfies } = await import('../src/reasons.ts')
  assert.deepEqual(
    ['>=24.9.0', '^24.1.0', '24', '>=22 <24', '24.21.0'].map((range) => satisfies('v24.21.0', range)),
    [true, true, true, false, true],
  )
  assert.equal(satisfies('22.12.0', '>=24.9.0'), false)
})

/** Runs a one-check repository with `checkEnv`; returns the verdict and the check-run content. */
async function withCheckEnv(run: string, checkEnv: Record<string, string>) {
  const artifacts = store()
  const repository = repo(`checks:\n  - name: env\n    run: ${run}\n`)
  const { task, treeId } = await taskOn(artifacts, repository)
  const verifier = requiredChecks({ artifacts, spawner: processSpawner, checkEnv })
  const criteria = await verifier.criteria({ capability: 'code.required-checks', name: 'repo-checks-v1', input: task, operatorId: 't' })
  const result = await verifier.verify({ workId: 'w', attemptId: `${RUN}-a`, stepId: 'checks', capability: 'code.required-checks', subject: treeId, criteria })
  const read = result.evidence[0] ? artifacts.get(result.evidence[0]) : undefined
  const stdoutTail = result.evidence[0] ? await checkOutput(artifacts, result.evidence[0], 'stdout') : ''
  return {
    result,
    run: { ...((read?.state === 'stored' ? read.envelope.content : {}) as object), stdoutTail } as {
      stdoutTail: string
      checkEnv?: string[]
      nodeVersion?: string
      nodePath?: string
      pnpmVersion?: string
    },
  }
}

test('checkEnv: a check sees a configured variable; HOME is still a fresh directory', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'rustup-test-'))
  const { result, run } = await withCheckEnv('echo "$RUSTUP_HOME $HOME"', { RUSTUP_HOME: dir })
  assert.equal(result.verdict, 'pass', result.reason)
  const [rustup, home] = run.stdoutTail.trim().split(' ')
  assert.equal(rustup, dir)
  assert.match(home!, /system-checks-/)
  assert.notEqual(home, process.env.HOME)
})

test('checkEnv: the evidence lists the names and never the values', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'secret-value-'))
  const { run } = await withCheckEnv('echo ok', { CARGO_HOME: dir, CARGO_TARGET_DIR: tmpdir(), OTHER: '/secret/value/three' })
  assert.deepEqual(run.checkEnv, ['CARGO_HOME', 'CARGO_TARGET_DIR', 'OTHER'])
  assert.doesNotMatch(JSON.stringify(run), /secret-value|secret\/value/)
})

test('nodever-1: a check run records the Node version, the Node path and the pnpm version it used', async () => {
  const { result, run } = await withCheckEnv('echo ok', {})
  assert.equal(result.verdict, 'pass', result.reason)
  assert.equal(run.nodeVersion, process.version)
  assert.equal(run.nodePath, process.execPath)
  assert.ok(run.pnpmVersion === undefined || /^\d+\.\d+/.test(run.pnpmVersion), String(run.pnpmVersion))
  assert.ok(
    checkRunSchema.safeParse({ name: 'x', run: 'x', commit: 'c', exitCode: 0, signal: null, timedOut: false, durationMs: 0, stdoutTail: '', stderrTail: '' })
      .success,
    'older records still parse',
  )
})

test('nodever-1: a *_HOME or *_DIR checkEnv path that does not exist fails at once naming it, running nothing', async () => {
  const missing = join(tmpdir(), 'no-such-dir-nodever-1')
  for (const name of ['RUSTUP_HOME', 'CARGO_TARGET_DIR']) {
    const { result } = await withCheckEnv('echo ran', { [name]: missing })
    assert.notEqual(result.verdict, 'pass')
    assert.match(result.reason, new RegExp(`${name}.*${missing}`))
    assert.deepEqual(result.evidence, [], 'no check ran')
  }
  const { result } = await withCheckEnv('echo ran', { MODE: 'x', SOME_PATH: missing, HOME_X: missing })
  assert.equal(result.verdict, 'pass', 'other names are not checked')
})

test('checkEnv: HOME, PATH, CI and malformed names are refused', () => {
  for (const bad of ['HOME', 'PATH', 'CI', 'lower', '1X', 'A-B']) {
    assert.equal(checkEnvSchema.safeParse({ [bad]: 'x' }).success, false, bad)
    assert.throws(() => requiredChecks({ artifacts: store(), spawner: processSpawner, checkEnv: { [bad]: 'x' } }), /checkEnv/, bad)
  }
  assert.equal(checkEnvSchema.safeParse({ RUSTUP_HOME: '/x', _A1: 'y' }).success, true)
})

test("a check run is gone when no process has its throwaway HOME; the limit is the verifier's maxConcurrentChecks", async () => {
  const limited = requiredChecks({ artifacts: store(), spawner: processSpawner, maxConcurrentChecks: 2 })
  assert.equal(limited.maxConcurrentChecks, 2)
  assert.equal(requiredChecks({ artifacts: store(), spawner: processSpawner }).maxConcurrentChecks, undefined)
  assert.equal(await limited.gone!('attempt:never-ran'), true)
})

// Item chk-par-2: `parallel: <n>` runs independent checks at the same time (make -j n). Each stub check shows the overlap itself:
// it touches its own start marker in the shared HOME and waits (bounded, 20 s) for its siblings' markers, so it passes only when they run at once.
const PARALLEL = `parallel: 3
checks:
  - name: a
    run: 'touch "$HOME/a.start"; ${waitFor('b.start')}'
  - name: b
    run: 'touch "$HOME/b.start"; ${waitFor('a.start')}'
  - name: install
    run: '${waitFor('a.start')}; touch "$HOME/install.done"'
  - name: build
    run: 'test -f "$HOME/install.done" && touch "$HOME/build.done"'
  - name: x
    run: 'test -f "$HOME/build.done" || exit 1; touch "$HOME/x.start"; ${waitFor('y.start')}; ${waitFor('z.start')}'
  - name: y
    run: 'test -f "$HOME/build.done" || exit 1; touch "$HOME/y.start"; ${waitFor('x.start')}; ${waitFor('z.start')}'
  - name: z
    run: 'test -f "$HOME/build.done" || exit 1; touch "$HOME/z.start"; ${waitFor('x.start')}; ${waitFor('y.start')}'
`

test('parallel: checks before the first setup check run alongside each other and install; the checks after build run at once; results come in file order', async () => {
  const { result, runs } = await verifyChange(PARALLEL, { 'NOTES.md': 'x\n' })
  assert.equal(result.verdict, 'pass', result.reason)
  assert.deepEqual(
    runs.map((run) => run.name),
    ['a', 'b', 'install', 'build', 'x', 'y', 'z'],
  )
  assert.deepEqual(ranOf(result.reason), ['a', 'b', 'install', 'build', 'x', 'y', 'z'])
})

test('parallel: the width caps the checks at once', async () => {
  // With width 2, z starts only when x or y has finished; x and y need each other running.
  const yaml = `parallel: 2
checks:
  - name: x
    run: 'touch "$HOME/x.start"; ${waitFor('y.start')}; touch "$HOME/x.done"'
  - name: y
    run: 'touch "$HOME/y.start"; ${waitFor('x.start')}; touch "$HOME/y.done"'
  - name: z
    run: 'test -f "$HOME/x.done" || test -f "$HOME/y.done"'
`
  const { result } = await verifyChange(yaml, {}, true)
  assert.equal(result.verdict, 'pass', result.reason)
})

test('parallel: a failing check cancels nothing, and the base re-run keeps its order: change, base, change, base', async () => {
  const { result, runs, commits, base } = await verifyChange('parallel: 4\nchecks:\n  - name: ok\n    run: "true"\n  - name: broken\n    run: "false"\n', {
    'NOTES.md': 'x\n',
  })
  assert.equal(result.verdict, 'inconclusive', result.reason)
  assert.deepEqual(commits, [commits[0], commits[0], base, base, commits[0], base, base])
  assert.deepEqual(
    runs.map((run) => run.name),
    ['ok', 'broken', 'ok', 'broken', 'broken', 'ok', 'broken'],
  )
  const failing = await verifyChange(
    'parallel: 4\nchecks:\n  - name: first\n    run: "false"\n  - name: second\n    run: "exit 3"\n  - name: third\n    run: "true"\n',
    {},
    true,
  )
  assert.equal(failing.result.verdict, 'fail')
  assert.match(failing.result.reason, /^failed: first \(exit 1\); second \(exit 3\)/)
  assert.deepEqual(
    failing.runs.map((run) => run.name),
    ['first', 'second', 'third'],
  )
})

test('parallel: a leftover already stopped by its check is not named again by the last sweep (it may still be exiting)', async () => {
  const home = mkdtempSync(join(tmpdir(), 'leftover-'))
  const xvfb = join(home, 'Xvfb')
  symlinkSync(execFileSync('sh', ['-c', 'command -v sleep'], { encoding: 'utf8' }).trim(), xvfb)
  const child = spawn(xvfb, ['120'], { env: { ...process.env, HOME: home, SYSTEM_CHECK_NAME: 'leaky' }, stdio: 'ignore' })
  try {
    while (!existsSync(`/proc/${child.pid}/comm`) || readFileSync(`/proc/${child.pid}/comm`, 'utf8').trim() !== 'Xvfb')
      await new Promise((done) => setImmediate(done))
    const stopped = new Set<number>()
    // A kill that has not taken effect yet: the process is still there when the last sweep looks.
    const slowKill = () => {}
    assert.deepEqual(stopLeftovers(home, 'leaky', stopped, slowKill), [`Xvfb pid ${child.pid}`])
    assert.deepEqual(stopLeftovers(home, undefined, stopped, slowKill), [])
  } finally {
    child.kill('SIGKILL')
    rmSync(home, { recursive: true, force: true })
  }
})

test('parallel: a leftover is named for the check that started it, not for one that finished while it ran', async () => {
  const yaml = `parallel: 2
checks:
  - name: leaky
    run: 'ln -s "$(command -v sleep)" Xvfb && setsid ./Xvfb 120 >/dev/null 2>&1 & until [ "$(cat /proc/$!/comm 2>/dev/null)" = Xvfb ]; do sleep 0.05; done; touch "$HOME/leaked"; ${waitFor('clean.done')}'
  - name: clean
    run: '${waitFor('leaked')}; touch "$HOME/clean.done"'
`
  let leftover = 0
  try {
    const { result } = await verifyChange(yaml, {}, true)
    assert.equal(result.verdict, 'fail', result.reason)
    assert.match(result.reason, /^failed: leaky \(left running: Xvfb pid \d+\)$/)
    leftover = Number(/Xvfb pid (\d+)/.exec(result.reason)![1])
  } finally {
    if (leftover)
      try {
        process.kill(leftover, 'SIGKILL')
      } catch {
        /* stopped */
      }
  }
})

test('parallel: an integer from 1 to 16, pinned in checks@1 only when the file sets it', async () => {
  for (const bad of ['0', '17', '1.5', 'two']) assert.ok('problem' in parseChecksFile(`parallel: ${bad}\nchecks:\n  - name: a\n    run: x\n`), bad)
  const parsed = parseChecksFile('parallel: 4\nchecks:\n  - name: a\n    run: x\n')
  assert.ok(!('problem' in parsed) && parsed.parallel === 4)
  const artifacts = store()
  const verifier = requiredChecks({ artifacts, spawner: processSpawner })
  const pinnedOf = async (yaml: string) => {
    const read = artifacts.get(
      await verifier.criteria({
        capability: 'code.required-checks',
        name: 'repo-checks-v1',
        input: (await taskOn(artifacts, repo(yaml))).task,
        operatorId: 't',
      }),
    )
    return read.state === 'stored' ? (read.envelope.content as { parallel?: number }) : undefined
  }
  assert.equal((await pinnedOf('parallel: 3\nchecks:\n  - name: a\n    run: x\n'))?.parallel, 3)
  assert.ok(!('parallel' in (await pinnedOf(CHECKS))!))
})

test('inDependencyOrder: width 1 starts each check after the one before; a check waits for the setup checks before it; a throw starts nothing more', async () => {
  const list = ['docs', 'install', 'lint', 'build', 'unit', 'smoke'].map((name) => ({ name }))
  const trace = async (width: number, fail?: string) => {
    const events: string[] = []
    const gates = new Map(list.map(({ name }) => [name, Promise.withResolvers<void>()]))
    const outcomes = inDependencyOrder(list, width, async ({ name }) => {
      events.push(`start ${name}`)
      await gates.get(name)!.promise
      events.push(`end ${name}`)
      if (name === fail) throw new Error(`${name} threw`)
      return name
    })
    // Let every check that may start start, then end them one by one in list order.
    for (const { name } of list) {
      await new Promise((resolve) => setImmediate(resolve))
      gates.get(name)!.resolve()
    }
    const settled = await Promise.all(outcomes)
    return { events, settled: settled.map((s) => (s.status === 'fulfilled' ? s.value : (s.reason as Error).message)) }
  }
  const one = await trace(1)
  assert.deepEqual(
    one.events,
    list.flatMap(({ name }) => [`start ${name}`, `end ${name}`]),
  )
  assert.deepEqual(
    one.settled,
    list.map(({ name }) => name),
  )
  const wide = await trace(8)
  // docs and install start at once; lint waits for install, unit and smoke for build.
  assert.deepEqual(wide.events.slice(0, 2), ['start docs', 'start install'])
  assert.ok(wide.events.indexOf('start lint') > wide.events.indexOf('end install'))
  assert.ok(wide.events.indexOf('start build') > wide.events.indexOf('end install'))
  for (const name of ['unit', 'smoke']) assert.ok(wide.events.indexOf(`start ${name}`) > wide.events.indexOf('end build'), name)
  const thrown = await trace(8, 'install')
  assert.ok(!thrown.events.some((event) => /start (lint|build|unit|smoke)/.test(event)), thrown.events.join(', '))
  assert.deepEqual(thrown.settled, ['docs', 'install threw', 'install threw', 'install threw', 'install threw', 'install threw'])
})

test('basetip-1: a merge that fails a check runs "the base fails it too" on the base tip, not the pinned commit', async () => {
  const artifacts = store()
  const verifier = requiredChecks({ artifacts, spawner: processSpawner })
  const yaml = 'checks:\n  - name: check\n    run: grep -qx good base.txt && grep -qx good mine.txt\n'
  let attempt = 0
  const runMerge = async (pinnedFiles: Record<string, string>, tipFiles: Record<string, string>, changeFiles: Record<string, string>, checks = yaml) => {
    const origin = makeRepo({ tmp: root, branch: 'dev', remote: true, files: { ...pinnedFiles } })
    storeConfig(origin.dir, checks)
    const { task, tree } = await taskOn(artifacts, origin.dir)
    const criteria = await verifier.criteria({ capability: 'code.required-checks', name: 'repo-checks-v2', input: task, operatorId: 't' })
    const subject = await change(artifacts, origin.dir, tree.commit, changeFiles)
    const other = origin.clone('other')
    other.commit('move tip', tipFiles)
    other.git('push', '-q', 'origin', 'dev')
    const tip = other.git('rev-parse', 'HEAD')
    const result = await verifier.verify({
      workId: 'w',
      attemptId: `${RUN}-basetip-${attempt++}`,
      stepId: 'checks',
      capability: 'code.required-checks',
      subject,
      criteria,
      event: 'pull_request',
      merge: true,
    })
    const runs = result.evidence.flatMap((id) => {
      const run = artifacts.content<CheckRun>(id, CHECK_RUN_KIND.kind)
      return run ? [run] : []
    })
    return { result, tip, pinned: tree.commit, runs }
  }

  // Pinned commit fails, tip passes, merge fails (change broke mine.txt): verdict must be fail, not inconclusive.
  const fixedOnTip = await runMerge({ 'base.txt': 'bad\n', 'mine.txt': 'good\n' }, { 'base.txt': 'good\n' }, { 'mine.txt': 'bad\n' })
  assert.equal(fixedOnTip.result.verdict, 'fail', fixedOnTip.result.reason)
  assert.ok(
    fixedOnTip.runs.some((r) => r.commit === fixedOnTip.tip),
    'base check ran on tip',
  )
  assert.ok(!fixedOnTip.runs.some((r) => r.commit === fixedOnTip.pinned), 'base check did not run on pinned commit')

  // The tip passes only on the re-run. The failed merge must reopen on that tip as well.
  const recovered = await runMerge({ 'base.txt': 'start\n' }, { 'base.txt': 'updated\n' }, { 'mine.txt': 'x\n' }, flakyChecks(3))
  assert.equal(recovered.result.verdict, 'fail', recovered.result.reason)
  assert.deepEqual(
    recovered.runs.map((r) => r.exitCode),
    [1, 1, 1, 0],
  )
  assert.ok(recovered.result.base, 'the failing merge names the tip even after the base re-run')
  assert.equal(artifacts.requireContent<GitTreeContent>(recovered.result.base, GIT_TREE_KIND.kind).commit, recovered.tip)

  // Tip fails too: verdict stays inconclusive, and reason names the tip commit.
  const brokenOnTip = await runMerge({ 'base.txt': 'good\n', 'mine.txt': 'good\n' }, { 'base.txt': 'bad\n' }, { 'notes.txt': 'x\n' })
  assert.equal(brokenOnTip.result.verdict, 'inconclusive', brokenOnTip.result.reason)
  assert.ok(brokenOnTip.result.reason.includes(`(base ${brokenOnTip.tip})`), brokenOnTip.result.reason)
  assert.ok(
    brokenOnTip.runs.some((r) => r.commit === brokenOnTip.tip),
    'base check ran on tip',
  )
  assert.ok(!brokenOnTip.runs.some((r) => r.commit === brokenOnTip.pinned), 'base check did not run on pinned commit')
})

test('reopentip-1: a failing merge verdict names the tip as its base; a failing change checked alone names none', async () => {
  const artifacts = store()
  const verifier = requiredChecks({ artifacts, spawner: processSpawner })
  const yaml = 'checks:\n  - name: check\n    run: grep -qx good mine.txt\n'
  const origin = makeRepo({ tmp: root, branch: 'dev', remote: true, files: { 'mine.txt': 'good\n' } })
  storeConfig(origin.dir, yaml)
  const { task, tree } = await taskOn(artifacts, origin.dir)
  const criteria = await verifier.criteria({ capability: 'code.required-checks', name: 'repo-checks-v2', input: task, operatorId: 't' })
  const subject = await change(artifacts, origin.dir, tree.commit, { 'mine.txt': 'bad\n' })
  const run = (merge: boolean, n: number) =>
    verifier.verify({
      workId: 'w',
      attemptId: `${RUN}-reopentip-${n}`,
      stepId: 'checks',
      capability: 'code.required-checks',
      subject,
      criteria,
      event: 'pull_request',
      merge,
    })
  const alone = await run(false, 0)
  assert.equal(alone.verdict, 'fail', alone.reason)
  assert.equal(alone.base, undefined)
  const other = origin.clone('other')
  other.commit('move tip', { 'other.txt': 'x\n' })
  other.git('push', '-q', 'origin', 'dev')
  const tip = other.git('rev-parse', 'HEAD')
  const merged = await run(true, 1)
  assert.equal(merged.verdict, 'fail', merged.reason)
  assert.ok(merged.base, 'the failing merge names its base')
  assert.equal(artifacts.requireContent<GitTreeContent>(merged.base!, GIT_TREE_KIND.kind).commit, tip)
})
