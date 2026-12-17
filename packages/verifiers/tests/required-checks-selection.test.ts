/** Which checks the required checks run: `paths`, `on:` events, releases and System's own checks file. */
import assert from 'node:assert/strict'
import { writeFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { checkOutput } from '../../testing/support/check-run.ts'
import { processSpawner } from '../../testing/support/process.ts'
import { git } from '../../testing/support/repo.ts'
import { GIT_TREE_KIND, TASK_KIND, snapshot, type GitTreeContent } from '@system/work'
import { requiredChecks } from '../src/checks.ts'
import { parseChecksFile } from '@system/work/contract'
import { putConfig } from '../../testing/support/repo-config.ts'
import { RUN, store, producer, repo, taskOn, change, CHECKS, ranOf } from './support.ts'

test('repo-checks-v2: no check ran because every one is limited by paths the change does not touch is inconclusive; v1 still passes; a touched path still runs its check', async () => {
  const artifacts = store()
  const repository = repo('checks:\n  - name: packages\n    run: "true"\n    paths: ["packages/**"]\n  - name: docs\n    run: "true"\n    paths: ["docs/**"]\n')
  const { task, tree } = await taskOn(artifacts, repository)
  const verifier = requiredChecks({ artifacts, spawner: processSpawner })
  const pin = (name: string) => verifier.criteria({ capability: 'code.required-checks', name, input: task, operatorId: 't' })
  const verify = (subject: string, criteria: string) =>
    verifier.verify({ workId: 'w', attemptId: `${RUN}-a`, stepId: 'checks', capability: 'code.required-checks', subject, criteria })
  const untouched = await change(artifacts, repository, tree.commit, { 'README.md': 'x\n' })
  const v2 = await verify(untouched, await pin('repo-checks-v2'))
  assert.equal(v2.verdict, 'inconclusive', v2.reason)
  assert.equal(v2.reason, 'no check ran: every check in the config is limited by paths the change does not touch')
  assert.equal(v2.evidence.length, 0)
  const v1 = await verify(untouched, await pin('repo-checks-v1'))
  assert.equal(v1.verdict, 'pass', v1.reason)
  const touched = await verify(await change(artifacts, repository, tree.commit, { 'docs/a.md': 'x\n' }), await pin('repo-checks-v2'))
  assert.equal(touched.verdict, 'pass', touched.reason)
  assert.match(touched.reason, /run: docs [\d.]+ s; skipped: packages$/)
})

test('a check with paths runs only when the change touches one of them, and the verdict lists what ran and what was skipped', async () => {
  const artifacts = store()
  const repository = repo('checks:\n  - name: always\n    run: "true"\n  - name: packages\n    run: "true"\n    paths: ["packages/**"]\n')
  const { task, tree } = await taskOn(artifacts, repository)
  const verifier = requiredChecks({ artifacts, spawner: processSpawner })
  const criteria = await verifier.criteria({ capability: 'code.required-checks', name: 'repo-checks-v1', input: task, operatorId: 't' })
  const verify = (subject: string) =>
    verifier.verify({ workId: 'w', attemptId: `${RUN}-a`, stepId: 'checks', capability: 'code.required-checks', subject, criteria })

  const docs = await verify(await change(artifacts, repository, tree.commit, { 'docs/note.md': 'a note\n' }))
  assert.equal(docs.verdict, 'pass', docs.reason)
  assert.match(docs.reason, /run: always [\d.]+ s; skipped: packages$/)
  assert.equal(docs.evidence.length, 1, 'a skipped check has no run')
  assert.deepEqual(docs.skipped, ['packages'], 'the verdict carries the skipped checks as data')
  const code = await verify(await change(artifacts, repository, tree.commit, { 'packages/a/index.ts': 'export {}\n' }))
  assert.match(code.reason, /run: always [\d.]+ s, packages [\d.]+ s$/)
  assert.deepEqual(code.skipped, [])
  assert.equal(code.evidence.length, 2)
  // The store refuses a config whose check has `paths: []` before any Work is admitted from it.
  assert.throws(() => repo('checks:\n  - name: a\n    run: "true"\n    paths: []\n'), /paths/)
})

test('a check with paths runs when the change touches only a file whose name git would quote', async () => {
  const artifacts = store()
  const repository = repo('checks:\n  - name: text\n    run: "true"\n    paths: ["*.txt"]\n')
  const { task, tree } = await taskOn(artifacts, repository)
  const verifier = requiredChecks({ artifacts, spawner: processSpawner })
  const criteria = await verifier.criteria({ capability: 'code.required-checks', name: 'repo-checks-v2', input: task, operatorId: 't' })
  const verify = (subject: string) =>
    verifier.verify({ workId: 'w', attemptId: `${RUN}-a`, stepId: 'checks', capability: 'code.required-checks', subject, criteria })
  for (const name of ['é.txt', 'a b.txt', 'q"uote.txt']) {
    const result = await verify(await change(artifacts, repository, tree.commit, { [name]: 'x\n' }))
    assert.equal(result.verdict, 'pass', `${name}: ${result.reason}`)
    assert.deepEqual(result.skipped, [], name)
    assert.equal(result.evidence.length, 1, name)
  }
})

test("a reopened step's change is checked by the files that differ from the Task's base, not from the previous attempt's change", async () => {
  const artifacts = store()
  const repository = repo('checks:\n  - name: always\n    run: "true"\n  - name: packages\n    run: "true"\n    paths: ["packages/**"]\n')
  const { task, tree } = await taskOn(artifacts, repository)
  const first = await change(artifacts, repository, tree.commit, { 'packages/a/index.ts': 'export {}\n' })
  const firstRead = artifacts.get(first)
  assert.ok(firstRead.state === 'stored')
  const firstCommit = (firstRead.envelope.content as GitTreeContent).commit
  const second = await change(artifacts, repository, firstCommit, { 'docs/note.md': 'n\n' })
  const verifier = requiredChecks({ artifacts, spawner: processSpawner })
  const criteria = await verifier.criteria({ capability: 'code.required-checks', name: 'repo-checks-v1', input: task, operatorId: 't' })
  const result = await verifier.verify({ workId: 'w', attemptId: `${RUN}-a`, stepId: 'checks', capability: 'code.required-checks', subject: second, criteria })
  assert.equal(result.verdict, 'pass', result.reason)
  assert.match(result.reason, /run: always [\d.]+ s, packages [\d.]+ s$/)
})

test('a check that failed earlier in the Work runs again whatever the diff selects', async () => {
  const artifacts = store()
  const repository = repo('checks:\n  - name: always\n    run: "true"\n  - name: gate\n    run: test -f ok.txt\n    paths: ["src/**"]\n')
  writeFileSync(join(repository, 'ok.txt'), 'ok\n')
  git(repository, 'add', 'ok.txt')
  git(repository, 'commit', '--quiet', '-m', 'add gate fixture')
  const { task, tree } = await taskOn(artifacts, repository)
  const verifier = requiredChecks({ artifacts, spawner: processSpawner })
  const criteria = await verifier.criteria({ capability: 'code.required-checks', name: 'repo-checks-v1', input: task, operatorId: 't' })
  const bad = await verifier.verify({
    workId: 'w',
    attemptId: `${RUN}-a`,
    stepId: 'checks',
    capability: 'code.required-checks',
    subject: await change(artifacts, repository, tree.commit, { 'src/a.ts': 'x\n', 'ok.txt': null }),
    criteria,
  })
  assert.equal(bad.verdict, 'fail')
  assert.match(bad.reason, /gate/)
  const docsOnly = await change(artifacts, repository, tree.commit, { 'docs/n.md': 'n\n', 'ok.txt': 'ok\n' })
  const withoutEarlier = await verifier.verify({
    workId: 'w',
    attemptId: `${RUN}-b`,
    stepId: 'checks',
    capability: 'code.required-checks',
    subject: docsOnly,
    criteria,
  })
  assert.equal(withoutEarlier.verdict, 'pass', withoutEarlier.reason)
  assert.match(withoutEarlier.reason, /run: always [\d.]+ s; skipped: gate$/)

  const retryRequest = {
    workId: 'w',
    attemptId: `${RUN}-c`,
    stepId: 'checks',
    capability: 'code.required-checks',
    subject: docsOnly,
    criteria,
    earlier: bad.evidence,
  }
  const withEarlier = await verifier.verify(retryRequest)
  assert.equal(withEarlier.verdict, 'pass', withEarlier.reason)
  assert.match(withEarlier.reason, /run: always [\d.]+ s, gate [\d.]+ s \(failed earlier\)$/)
  assert.equal(withEarlier.evidence.length, 2)

  const passingEvidence = await verifier.verify({
    workId: 'w',
    attemptId: `${RUN}-d`,
    stepId: 'checks',
    capability: 'code.required-checks',
    subject: docsOnly,
    criteria,
  })
  const passEarlierRequest = {
    workId: 'w',
    attemptId: `${RUN}-e`,
    stepId: 'checks',
    capability: 'code.required-checks',
    subject: docsOnly,
    criteria,
    earlier: passingEvidence.evidence,
  }
  const passEarlier = await verifier.verify(passEarlierRequest)
  assert.match(passEarlier.reason, /run: always [\d.]+ s; skipped: gate$/)
})

test('`paths` with `!` exclusions follow GitHub Actions: the last matching pattern decides, a check runs when a touched file is included', async () => {
  const { checkSelected: selected } = await import('@system/work/contract')
  const code = { paths: ['packages/**', '!**/*.md'] }
  assert.equal(selected(code, ['packages/x/README.md']), false)
  assert.equal(selected(code, ['packages/x/src/a.ts']), true)
  assert.equal(selected(code, ['packages/x/README.md', 'packages/x/src/a.ts']), true)
  assert.equal(selected(code, ['docs/a.md']), false)
  // Order matters: a later positive pattern includes the file again.
  assert.equal(selected({ paths: ['!**/*.md', 'packages/**'] }, ['packages/x/README.md']), true)
  assert.equal(selected({ paths: ['packages/**', '!**/*.md', 'docs/requirements/purpose.md'] }, ['docs/requirements/purpose.md']), true)
  // Without `!` as before; without `paths` always.
  assert.equal(selected({ paths: ['packages/**'] }, ['packages/x/README.md']), true)
  assert.equal(selected({ paths: ['packages/**'] }, ['docs/a.md']), false)
  assert.equal(selected({}, []), true)
  // A list of only `!` patterns includes nothing.
  assert.equal(selected({ paths: ['!**/*.md'] }, ['a.ts']), false)
})

test("release boundary: the previous release's verifier (a glob match, no `!` meaning) does not exclude: a `!` entry is a glob that matches no file", async () => {
  const { matchesGlob } = await import('node:path')
  // The old selection: any touched file matches any glob.
  const old = (paths: string[], touched: string[]) => touched.some((file) => paths.some((glob) => matchesGlob(file, glob)))
  assert.equal(old(['packages/**', '!**/*.md'], ['packages/x/README.md']), true, 'no exclusion, and the check still runs as before')
  assert.equal(old(['packages/**', '!**/*.md'], ['docs/a.md']), false)
  assert.equal(old(['!**/*.md'], ['README.md']), false)
})

test('a commit checked as it is (checks.yaml on its own) runs every check, paths or not', async () => {
  const artifacts = store()
  const repository = repo('checks:\n  - name: always\n    run: "true"\n  - name: packages\n    run: "true"\n    paths: ["packages/**"]\n')
  const { task } = await taskOn(artifacts, repository)
  const verifier = requiredChecks({ artifacts, spawner: processSpawner })
  const criteria = await verifier.criteria({ capability: 'code.required-checks', name: 'repo-checks-v1', input: task, operatorId: 't' })
  const result = await verifier.verify({ workId: 'w', attemptId: `${RUN}-a`, stepId: 'checks', capability: 'code.required-checks', subject: task, criteria })
  assert.equal(result.verdict, 'pass', result.reason)
  assert.match(result.reason, /run: always [\d.]+ s, packages [\d.]+ s$/)
})

test('a release is checked as a change from the running one: the web check runs only when the diff touches its paths; the first install runs every check', async () => {
  const checks = 'checks:\n  - name: always\n    run: "true"\n  - name: web\n    run: "true"\n    paths: ["packages/runtime-web/**"]\n'
  const artifacts = store()
  const repository = repo(checks)
  const sh = (...args: string[]) => git(repository, ...args)
  const running = sh('rev-parse', 'HEAD')
  const commit = (path: string) => {
    mkdirSync(join(repository, path, '..'), { recursive: true })
    writeFileSync(join(repository, path), `${path}\n`)
    sh('add', '.')
    sh('commit', '--quiet', '-m', path)
    return sh('rev-parse', 'HEAD')
  }
  const docs = commit('docs/note.md')
  const worker = commit('packages/runtime-web/a.ts')
  const verifier = requiredChecks({ artifacts, spawner: processSpawner })
  const reason = async (commitId: string, parent?: string) => {
    await putConfig(artifacts, repository)
    const tree = { ...(await snapshot(repository, commitId)), ...(parent ? { parent } : {}) }
    const treeId = (await artifacts.put({ ...GIT_TREE_KIND, content: tree, classification: 'local-private', producer })).id
    const task = (
      await artifacts.put({ ...TASK_KIND, content: { instructions: 'x', base: treeId }, inputs: [treeId], classification: 'local-private', producer })
    ).id
    const criteria = await verifier.criteria({ capability: 'code.required-checks', name: 'repo-checks-v1', input: task, operatorId: 't' })
    const result = await verifier.verify({ workId: 'w', attemptId: `${RUN}-a`, stepId: 'checks', capability: 'code.required-checks', subject: task, criteria })
    assert.equal(result.verdict, 'pass', result.reason)
    return result.reason
  }
  assert.match(await reason(docs, running), /run: always [\d.]+ s; skipped: web$/)
  assert.match(await reason(worker, running), /run: always [\d.]+ s, web [\d.]+ s$/)
  assert.match(await reason(worker, docs), /run: always [\d.]+ s, web [\d.]+ s$/)
  assert.match(await reason(docs), /run: always [\d.]+ s, web [\d.]+ s$/, 'no parent: the whole commit')
})

test('a release is checked against the running one: SYSTEM_CHECK_BASE is the parent, so unit-affected sees the release diff (2026-11-30: it saw none)', async () => {
  const artifacts = store()
  const repository = repo('checks:\n  - name: base\n    run: echo "base=$SYSTEM_CHECK_BASE"\n')
  const sh = (...args: string[]) => git(repository, ...args)
  const running = sh('rev-parse', 'HEAD')
  writeFileSync(join(repository, 'a.ts'), 'a\n')
  sh('add', '.')
  sh('commit', '--quiet', '-m', 'a')
  const release = sh('rev-parse', 'HEAD')
  const verifier = requiredChecks({ artifacts, spawner: processSpawner })
  const baseSeen = async (parent?: string) => {
    await putConfig(artifacts, repository)
    const tree = { ...(await snapshot(repository, release)), ...(parent ? { parent } : {}) }
    const treeId = (await artifacts.put({ ...GIT_TREE_KIND, content: tree, classification: 'local-private', producer })).id
    const task = (
      await artifacts.put({ ...TASK_KIND, content: { instructions: 'x', base: treeId }, inputs: [treeId], classification: 'local-private', producer })
    ).id
    const criteria = await verifier.criteria({ capability: 'code.required-checks', name: 'repo-checks-v1', input: task, operatorId: 't' })
    const result = await verifier.verify({ workId: 'w', attemptId: `${RUN}-a`, stepId: 'checks', capability: 'code.required-checks', subject: task, criteria })
    assert.equal(result.verdict, 'pass', result.reason)
    return /base=(\S*)/.exec(await checkOutput(artifacts, result.evidence[0]!, 'stdout'))?.[1]
  }
  assert.equal(await baseSeen(running), running, 'a release: the running one')
  assert.equal(await baseSeen(), release, 'no parent: the commit the checks were pinned from, as before')
})

/** ct-1: `on:` names the events a check runs on (GitHub Actions' `on:`); the event comes from the request or the criteria name, never from a check's name. */
const EVENT_CHECKS =
  'checks:\n  - name: always\n    run: "true"\n  - name: pr\n    run: "true"\n    on: [pull_request]\n  - name: merge\n    run: "true"\n    on: [merge_group]\n  - name: rel\n    run: "true"\n    on: [release]\n  - name: pr-and-merge\n    run: "true"\n    on: [pull_request, merge_group]\n'

async function eventWorld(yaml: string) {
  const artifacts = store()
  const repository = repo(yaml)
  const { task, tree } = await taskOn(artifacts, repository)
  const verifier = requiredChecks({ artifacts, spawner: processSpawner })
  const pin = (name: string) => verifier.criteria({ capability: 'code.required-checks', name, input: task, operatorId: 't' })
  let n = 0
  const verify = async (subject: string, criteria: string, extra: { event?: 'pull_request' | 'merge_group' | 'release'; earlier?: string[] } = {}) =>
    verifier.verify({ workId: 'w', attemptId: `${RUN}-ev${n++}`, stepId: 'checks', capability: 'code.required-checks', subject, criteria, ...extra })
  return { artifacts, repository, tree, pin, verify }
}

test('on: a file with and without it; a check without on runs on every event, and the default event is pull_request', async () => {
  const w = await eventWorld(EVENT_CHECKS)
  const subject = await change(w.artifacts, w.repository, w.tree.commit, { 'docs/a.md': 'x\n' })
  const v2 = await w.pin('repo-checks-v2')
  assert.deepEqual(ranOf((await w.verify(subject, v2)).reason), ['always', 'pr', 'pr-and-merge'])
  const plain = await eventWorld(CHECKS)
  const plainSubject = await change(plain.artifacts, plain.repository, plain.tree.commit, { 'docs/a.md': 'x\n' })
  const plainCriteria = await plain.pin('repo-checks-v2')
  const names = ['value-is-good', 'prints']
  for (const event of [undefined, 'pull_request', 'merge_group', 'release'] as const) {
    assert.deepEqual(ranOf((await plain.verify(plainSubject, plainCriteria, event ? { event } : {})).reason), names, String(event))
  }
})

test('on: each of the three events selects exactly its checks (request event, or the release criteria)', async () => {
  const w = await eventWorld(EVENT_CHECKS)
  const subject = await change(w.artifacts, w.repository, w.tree.commit, { 'docs/a.md': 'x\n' })
  const v2 = await w.pin('repo-checks-v2')
  assert.deepEqual(ranOf((await w.verify(subject, v2, { event: 'pull_request' })).reason), ['always', 'pr', 'pr-and-merge'])
  assert.deepEqual(ranOf((await w.verify(subject, v2, { event: 'merge_group' })).reason), ['always', 'merge', 'pr-and-merge'])
  assert.deepEqual(ranOf((await w.verify(subject, v2, { event: 'release' })).reason), ['always', 'rel'])
  const release = await w.pin('repo-checks-release-v1')
  assert.deepEqual(ranOf((await w.verify(subject, release)).reason), ['always', 'rel'])
  assert.deepEqual(
    ranOf((await w.verify(subject, release, { event: 'merge_group' })).reason),
    ['always', 'merge', 'pr-and-merge'],
    'a request event wins over the criteria',
  )
  const skipped = await w.verify(subject, release)
  assert.match(skipped.reason, /skipped: pr, merge, pr-and-merge$/)
})

test('on: combines with paths, and a check that failed earlier in the Work runs again on its event only', async () => {
  const yaml = 'checks:\n  - name: always\n    run: "true"\n  - name: gate\n    run: test -f ok.txt\n    paths: ["src/**"]\n    on: [release]\n'
  const artifacts = store()
  const repository = repo(yaml, { 'ok.txt': 'ok\n' })
  const { task, tree } = await taskOn(artifacts, repository)
  const verifier = requiredChecks({ artifacts, spawner: processSpawner })
  let n = 0
  const w = {
    artifacts,
    repository,
    tree,
    pin: (name: string) => verifier.criteria({ capability: 'code.required-checks', name, input: task, operatorId: 't' }),
    verify: (subject: string, criteria: string, extra: { event?: 'pull_request' | 'merge_group' | 'release'; earlier?: string[] } = {}) =>
      verifier.verify({ workId: 'w', attemptId: `${RUN}-pe${n++}`, stepId: 'checks', capability: 'code.required-checks', subject, criteria, ...extra }),
  }
  const v2 = await w.pin('repo-checks-v2')
  const bad = await w.verify(await change(w.artifacts, w.repository, w.tree.commit, { 'src/a.ts': 'x\n', 'ok.txt': null }), v2, { event: 'release' })
  assert.equal(bad.verdict, 'fail', bad.reason)
  assert.match(bad.reason, /gate/)
  const src = await change(w.artifacts, w.repository, w.tree.commit, { 'src/a.ts': 'x\n', 'ok.txt': 'ok\n' })
  const docs = await change(w.artifacts, w.repository, w.tree.commit, { 'docs/n.md': 'n\n', 'ok.txt': 'ok\n' })
  assert.deepEqual(ranOf((await w.verify(src, v2, { event: 'release' })).reason), ['always', 'gate'], 'event and path both match')
  assert.deepEqual(ranOf((await w.verify(src, v2, { event: 'pull_request' })).reason), ['always'], 'path matches, event does not')
  assert.deepEqual(ranOf((await w.verify(docs, v2, { event: 'release' })).reason), ['always'], 'event matches, path does not')
  const again = await w.verify(docs, v2, { event: 'release', earlier: bad.evidence })
  assert.match(again.reason, /run: always [\d.]+ s, gate [\d.]+ s \(failed earlier\)$/)
  const otherEvent = await w.verify(docs, v2, { event: 'pull_request', earlier: bad.evidence })
  assert.match(otherEvent.reason, /run: always [\d.]+ s, gate [\d.]+ s \(failed earlier\)$/, 'a failed check runs again as today, whatever the event')
})

test('on: a run where no check is chosen for the event stays inconclusive', async () => {
  const w = await eventWorld('checks:\n  - name: rel\n    run: "true"\n    on: [release]\n')
  const subject = await change(w.artifacts, w.repository, w.tree.commit, { 'docs/a.md': 'x\n' })
  const result = await w.verify(subject, await w.pin('repo-checks-v2'), { event: 'merge_group' })
  assert.equal(result.verdict, 'inconclusive', result.reason)
  assert.equal(result.evidence.length, 0)
})

test('on: setup checks (install, build) run whenever a later chosen check needs them', async () => {
  const w = await eventWorld('checks:\n  - name: install\n    run: "true"\n    on: [release]\n  - name: unit\n    run: "true"\n    on: [pull_request]\n')
  const subject = await change(w.artifacts, w.repository, w.tree.commit, { 'docs/a.md': 'x\n' })
  assert.deepEqual(ranOf((await w.verify(subject, await w.pin('repo-checks-v2'), { event: 'pull_request' })).reason), ['install', 'unit'])
})

test('on: the schema accepts the three events and refuses an unknown one, an empty list and a string', () => {
  for (const event of ['pull_request', 'merge_group', 'release'])
    assert.ok(!('problem' in parseChecksFile(`checks:\n  - name: a\n    run: x\n    on: [${event}]\n`)), event)
  for (const bad of ['[push]', '[]', 'release', '[pull_request, daily]']) {
    const parsed = parseChecksFile(`checks:\n  - name: a\n    run: x\n    on: ${bad}\n`)
    assert.ok('problem' in parsed, bad)
    assert.match((parsed as { problem: string }).problem, /on/, bad)
  }
})

test('a checks file holds up to 40 checks and refuses 41, naming the limit; afterInstall stays at 20', () => {
  const file = (n: number, key = 'checks') => `${key}:\n${Array.from({ length: n }, (_, i) => `  - name: c${i}\n    run: x\n`).join('')}`
  const ok = parseChecksFile(file(30))
  assert.ok(!('problem' in ok) && ok.checks.length === 30)
  assert.ok(!('problem' in parseChecksFile(file(40))))
  const bad = parseChecksFile(file(41))
  assert.ok('problem' in bad)
  assert.match((bad as { problem: string }).problem, /40/)
  const after = parseChecksFile(`${file(1)}${file(21, 'afterInstall')}`)
  assert.ok('problem' in after)
  assert.match((after as { problem: string }).problem, /20/)
})
