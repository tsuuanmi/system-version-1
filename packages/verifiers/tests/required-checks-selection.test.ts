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
  assert.equal(v2.reason, 'no check ran: every check in .system/checks.yaml is limited by paths the change does not touch')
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
  await assert.rejects(
    verifier.criteria({
      capability: 'code.required-checks',
      name: 'repo-checks-v1',
      input: (await taskOn(artifacts, repo('checks:\n  - name: a\n    run: "true"\n    paths: []\n'))).task,
      operatorId: 't',
    }),
    /is invalid/,
  )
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

test("System's own checks: a change to docs alone runs docs, its setup checks and tools; code, tests or the Charter run the main checks; the web Runtime adds web", async () => {
  const { readFileSync } = await import('node:fs')
  const { parse } = await import('yaml')
  const { checksFileSchema } = await import('../../work/src/checks-file.ts')
  const { checkSelected: selected } = await import('@system/work/contract')
  const own = checksFileSchema.parse(parse(readFileSync(new URL('../../../.system/checks.yaml', import.meta.url), 'utf8')))
  // The secrets check (Item rb-5) has no `paths`: a secret can be added anywhere, so it runs for every change and is left out of the lists below.
  const secrets = own.checks.find((c) => c.name === 'secrets')!
  for (const touched of [['docs/architecture/host.md'], ['packages/work/src/controller.ts'], ['.system/items/a-1.yaml']])
    assert.ok(selected(secrets, touched, 'release'), touched.join())
  // `paths` are checked on the `release` event here, which `on:` leaves every check (ADR-0014; the per-event selection is tests/repo-checks.test.ts).
  const run = (touched: string[]) => own.checks.filter((c) => c.name !== 'secrets' && selected(c, touched, 'release')).map((c) => c.name)
  // The tools check (Item i-36) has no `paths`: its tests list every tracked file or walk every package, so a docs-only change runs it beside `docs`.
  // The setup checks `install` and `build` run whenever any non-setup check runs (`wantedChecks`: `needsSetup` is true for `docs` too), so the chosen list of a docs-only change has them.
  const { planChecks } = await import('../src/check-plan.ts')
  const chosen = planChecks({
    checks: own.checks as never,
    event: 'pull_request',
    touched: ['docs/architecture/host.md', 'PLAN.md'],
    asItIs: false,
    failedBefore: new Set(),
    reusedNames: new Map(),
  }).chosen.map((c) => c.name)
  assert.deepEqual(
    chosen,
    own.checks.filter((c) => ['install', 'build', 'docs', 'tools'].includes(c.name) || c.name === 'secrets').map((c) => c.name),
  )
  assert.deepEqual(run(['docs/architecture/host.md', 'PLAN.md']), ['docs', 'tools'])
  // Markdown among code paths runs no code check (2026-11-17), unless the check names it (the runbook, the Charter).
  assert.deepEqual(run(['packages/runtime-web/README.md', 'packages/runtime-web/ui/README.md']), ['docs', 'tools'])
  const all = own.checks.map((c) => c.name).filter((name) => name !== 'secrets')
  // The upgrade rehearsal (Item rb-1) has its own `paths`: the release surface only, so it is not in `main` below.
  // The install guide check (Item install-1) has its own `paths` too: bin, the bundle, the runbook, the script.
  const main = all.filter((name) => name !== 'web' && name !== 'items' && name !== 'upgrade' && name !== 'install-guide' && name !== 'references')
  // The references check (Item refchk-1) has its own `paths`: a package's src, tsconfig.build.json or package.json (what build-references.test.ts reads).
  const ordered = (names: string[]) => all.filter((name) => names.includes(name))
  const withUpgrade = (names: string[]) => all.filter((name) => names.includes(name) || name === 'upgrade')
  assert.deepEqual(
    run(['.system/checks.yaml']),
    all.filter((name) => name !== 'web' && name !== 'references'),
  )
  assert.deepEqual(
    run(['packages/install/bin/service.mjs']),
    all.filter((name) => name !== 'web' && name !== 'items' && name !== 'references'),
  )
  assert.deepEqual(run(['packages/bundle/src/index.ts']), ordered([...main, 'references', 'install-guide']))
  for (const file of ['docs/operations/install-and-update.md', 'scripts/install.sh']) assert.deepEqual(run([file]), ['docs', 'tools', 'install-guide'], file)
  // The format and typecheck checks (Biome, tsconfig.json) also cover the scripts' TypeScript, so a scripts test runs them beside `tools` (Item i-35); a change to biome.json runs it.
  assert.deepEqual(run(['scripts/tests/docs.test.ts', 'docs/research/review-evalset/st-1.json']), ['docs', 'typecheck', 'format', 'tools'])
  assert.ok(run(['biome.json']).includes('format') && run(['scripts/lint-affected.ts']).includes('format') && !run(['scripts/install.sh']).includes('format'))
  // Item speed-3: `upgrade` selects the install, Host and update-path files only (the Host and its protocol, the install, the bundle's profile), no longer all of work, verifiers, cli and workflows.
  assert.deepEqual(run(['packages/host-protocol/src/host.ts']), withUpgrade([...main, 'references', 'install-guide']))
  assert.deepEqual(run(['packages/work/src/controller.ts']), ordered([...main, 'references']))
  // Item i-35: a file that defines a stored schema selects `upgrade` (packages/testing/tests/checks-paths-guard.test.ts).
  assert.deepEqual(run(['packages/verifiers/src/checks.ts']), withUpgrade([...main, 'references']))
  assert.deepEqual(run(['packages/workflows/verify.yaml']), main)
  // Item refchk-1: a change to an import or a build reference runs the test that reads them (att-1's import of @system/git without its reference broke `build` on dev).
  for (const file of ['packages/runtime-cli/src/reopen.ts', 'packages/runtime-cli/tsconfig.build.json', 'packages/runtime-cli/package.json'])
    assert.ok(run([file]).includes('references'), file)
  assert.ok(!run(['packages/runtime-cli/README.md']).includes('references') && !run(['packages/runtime-cli/tests/reopen.test.ts']).includes('references'))
  for (const file of ['packages/testing/smoke/work.test.ts', 'docs/requirements/purpose.md']) assert.deepEqual(run([file]), main, file)
  // The Website Worker's headed-browser tests run only when the web Runtime, its driver, its test or the headed helper change (PLAN WW).
  for (const file of ['packages/runtime-web/src/driver/procedures.ts', 'packages/runtime-web/src/ask.ts'])
    assert.deepEqual(run([file]), ordered([...main, 'references', 'web']), file)
  for (const file of ['packages/testing/smoke/chatgpt-web.test.ts', 'packages/testing/support/headed.ts']) assert.deepEqual(run([file]), [...main, 'web'], file)
  // The lint check (Item fl-10) runs for a change to the ESLint config as for any code.
  for (const file of ['packages/testing/support/fixture.ts', 'pnpm-lock.yaml', 'eslint.config.js']) assert.deepEqual(run([file]), main, file)
  assert.deepEqual(run(['package.json']), main)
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

test('items check is selected by YAML/schema/tool changes and not by STATUS.md', async () => {
  const { readFileSync } = await import('node:fs')
  const { parse } = await import('yaml')
  const { checksFileSchema } = await import('../../work/src/checks-file.ts')
  const { checkSelected: selected } = await import('@system/work/contract')
  const own = checksFileSchema.parse(parse(readFileSync(new URL('../../../.system/checks.yaml', import.meta.url), 'utf8')))
  assert.ok(!own.checks.some((c) => c.name === 'statusmd'))
  const items = own.checks.find((c) => c.name === 'items')!
  assert.equal(items.run, 'node packages/work/bin/check-items.ts')
  assert.deepEqual(items.reads, ['base'])
  assert.equal(items.preflight, true)
  for (const touched of [
    '.system/items/i-1.yaml',
    '.system/item.schema.json',
    'packages/work/bin/check-items.ts',
    'packages/work/src/anchors.ts',
    'packages/work/src/item.ts',
    '.system/checks.yaml',
  ])
    assert.ok(selected(items, [touched], 'release'), touched)
  assert.ok(!selected(items, ['STATUS.md'], 'release'))
})
