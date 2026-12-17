/**
 * wfail-1: a Worker's failure fields of kind `site` (ADR-0031) reach `work report` through a real Host as the Outside
 * cause `site`, not `unrecorded` or `unknown`.
 */
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import { fakeAgent, repo, systemCli } from '../support/cli.ts'
import { withFakes } from '../support/fakes.ts'
import { stringify } from 'yaml'
import { git, gitIn } from '../support/repo.ts'
import { storeHostConfig } from '../support/host-config.ts'

const cli = systemCli('system-failure-kinds', { SYSTEM_OPERATOR_ID: 'tester' })
const home = cli.home
const patch = join(home, 'profiles', 'system', 'cordis.patch.yml')

before(async () => {
  assert.equal(cli.run(['init']).status, 0)
  writeFileSync(
    patch,
    withFakes({ workers: ['repo.write', 'develop.implement', 'tier.standard'], verifiers: ['code.required-checks'], effects: ['git.publish'] }),
  )
  await cli.start({ env: { SYSTEM_FAKE_FAIL: 'implement', SYSTEM_FAKE_FAIL_KIND: 'site' } })
})

after(async () => {
  await cli.stop()
  rmSync(home, { recursive: true, force: true })
})

test('wfail-1: two Works whose Worker fails with kind site are counted under the Outside cause site', () => {
  const repo = mkdtempSync(join(home, 'repo-'))
  const git = (...args: string[]) => gitIn(repo, args)
  git('init', '--quiet', '-b', 'dev')
  writeFileSync(join(repo, 'README.md'), 'smoke test\n')
  mkdirSync(join(repo, '.system', 'items'), { recursive: true })
  writeFileSync(
    join(repo, '.system', 'items', 'f-1.yaml'),
    stringify({
      id: 'f-1',
      title: 'Fails on the Site',
      goal: 'Smoke fixture',
      anchors: [{ path: 'README.md', excerpt: 'smoke test' }],
      files: [{ path: 'README.md', why: 'already there' }],
      tests: [],
      entryNone: 'smoke fixture',
      doneWhen: [{ text: 'it runs' }],
    }),
  )
  git('add', '.')
  git('commit', '--quiet', '-m', 'init')
  cli.migrate(repo)
  for (let i = 0; i < 2; i += 1) cli.run(['items', 'carry', 'f-1', '--repo', repo])
  const report = cli.run(['work', 'report', '--since', '2000-01-01'])
  assert.equal(report.status, 0, report.stderr)
  const parsed = JSON.parse(report.stdout)
  assert.equal(parsed.unrecordedFailures, 0)
  assert.equal(parsed.unknownFailures, 0)
  assert.deepEqual(
    parsed.recurringClasses.map((c: { class: string; count: number }) => [c.class, c.count]),
    [['site', 2]],
  )
})

test('lockkind-1: two Works whose Worker fails with kind locked are counted under the Outside cause locked', async () => {
  const lockedCli = systemCli('system-failure-kinds-locked', { SYSTEM_OPERATOR_ID: 'tester' })
  const lockedHome = lockedCli.home
  try {
    assert.equal(lockedCli.run(['init']).status, 0)
    writeFileSync(
      join(lockedHome, 'profiles', 'system', 'cordis.patch.yml'),
      withFakes({ workers: ['repo.write', 'develop.implement', 'tier.standard'], verifiers: ['code.required-checks'], effects: ['git.publish'] }),
    )
    await lockedCli.start({ env: { SYSTEM_FAKE_FAIL: 'implement', SYSTEM_FAKE_FAIL_KIND: 'locked' } })
    const repo = mkdtempSync(join(lockedHome, 'repo-'))
    const git = (...args: string[]) => gitIn(repo, args)
    git('init', '--quiet', '-b', 'dev')
    writeFileSync(join(repo, 'README.md'), 'smoke test\n')
    mkdirSync(join(repo, '.system', 'items'), { recursive: true })
    writeFileSync(
      join(repo, '.system', 'items', 'f-1.yaml'),
      stringify({
        id: 'f-1',
        title: 'Account locked',
        goal: 'Smoke fixture',
        anchors: [{ path: 'README.md', excerpt: 'smoke test' }],
        files: [{ path: 'README.md', why: 'already there' }],
        tests: [],
        entryNone: 'smoke fixture',
        doneWhen: [{ text: 'it runs' }],
      }),
    )
    git('add', '.')
    git('commit', '--quiet', '-m', 'init')
    lockedCli.migrate(repo)
    for (let i = 0; i < 2; i += 1) lockedCli.run(['items', 'carry', 'f-1', '--repo', repo])
    const report = lockedCli.run(['work', 'report', '--since', '2000-01-01'])
    assert.equal(report.status, 0, report.stderr)
    const parsed = JSON.parse(report.stdout)
    assert.equal(parsed.unrecordedFailures, 0)
    assert.equal(parsed.unknownFailures, 0)
    assert.deepEqual(
      parsed.recurringClasses.map((c: { class: string; count: number }) => [c.class, c.count]),
      [['locked', 2]],
    )
  } finally {
    await lockedCli.stop()
    rmSync(lockedHome, { recursive: true, force: true })
  }
})

test('reportcause-1: through a real Host, work report gives a recurring class its parts and when it was first and last seen', () => {
  const report = cli.run(['work', 'report', '--since', '2000-01-01'])
  assert.equal(report.status, 0, report.stderr)
  const site = JSON.parse(report.stdout).recurringClasses.find((c: { class: string }) => c.class === 'site')
  assert.ok(site, report.stdout)
  assert.ok(Date.parse(site.first) <= Date.parse(site.last), report.stdout)
  assert.ok(Array.isArray(site.parts) && site.parts.length >= 1, report.stdout)
  assert.equal(
    site.parts.reduce((n: number, p: { count: number }) => n + p.count, 0),
    site.count,
  )
})

test("i-38: through a real Host, a Work whose check fails the same way on its base is reported as base-broken and does not count toward the Item's failed Works", async () => {
  const brokenCli = systemCli('system-failure-kinds-broken')
  const brokenHome = brokenCli.home
  const system = (args: string[]) => brokenCli.runAsync(args).done
  try {
    assert.equal((await system(['init'])).status, 0)
    writeFileSync(
      join(brokenHome, 'profiles', 'system', 'cordis.patch.yml'),
      `- id: runtime-cli
  config:
    $patch: replace
    accounts:
      - ref: claude-code/1
        runtime: claude-code
        capabilities: [repo.write, develop.implement, tier.standard, research, web.search]
        command: ${fakeAgent}
        tokenRef: CLAUDE_CODE_OAUTH_TOKEN
        models: { standard: sonnet }
        maxConcurrentAttempts: 6
`,
    )
    await brokenCli.start()
    const set = brokenCli.run(['credentials', 'set', 'CLAUDE_CODE_OAUTH_TOKEN'], { input: 'fake\n', terminal: true })
    assert.equal(set.status, 0, set.stderr)
    await brokenCli.start()
    const dir = mkdtempSync(join(brokenHome, 'repo-'))
    git(dir, 'init', '--quiet')
    writeFileSync(join(dir, 'README.md'), 'base\n')
    mkdirSync(join(dir, '.system'))
    // Fails the same way on every commit, with digits and the run's own directories in its output: only the base can be to blame.
    storeHostConfig(brokenCli, dir, 'checks:\n  - name: unit\n    run: \'echo "No module named encodings at $PWD $HOME" >&2; exit 3\'\n')
    git(dir, 'add', '.')
    git(dir, 'commit', '--quiet', '-m', 'base')
    const workflow = join(brokenHome, 'software-engineering-checks.yaml')
    writeFileSync(
      workflow,
      readFileSync(join(repo, 'packages', 'workflows', 'develop.yaml'), 'utf8')
        .replace('uses: integrate.yaml', 'uses: verify.yaml')
        .replace('    with: { event: pull_request }\n', '')
        .replace('integrate.checks, integrate.publish', 'integrate.checks'),
    )
    for (let i = 0; i < 2; i += 1) {
      const task = (await system(['task', 'new', '--text', 'FAKE:edit', '--repo', dir])).stdout.trim().split('\n').at(-1)!
      const ran = await system(['work', 'submit', '--workflow', workflow, '--input', task])
      assert.equal(ran.status, 3, `${ran.stdout}\n${ran.stderr}`)
      const log = (
        JSON.parse((await system(['work', 'show', ran.stdout.trim()])).stdout) as { events: { type: string; verdict?: string; failure?: unknown }[] }
      ).events
      const verdict = log.find((e) => e.type === 'verified' && e.verdict === 'inconclusive')
      assert.deepEqual(verdict?.failure, { kind: 'check', check: 'unit', cause: 'base-broken' })
    }
    const report = await system(['work', 'report', '--since', '2000-01-01'])
    assert.equal(report.status, 0, report.stderr)
    const parsed = JSON.parse(report.stdout)
    assert.equal(parsed.unknownFailures, 0)
    assert.deepEqual(
      parsed.recurringClasses.map((c: { class: string; count: number }) => [c.class, c.count]),
      [['base-broken', 2]],
    )
  } finally {
    await brokenCli.stop()
    rmSync(brokenHome, { recursive: true, force: true })
  }
})

test('i-40: through a real Host with loadPressureMax set, a failure with pressure over it is reported as load and one without as unstable', async () => {
  const loadCli = systemCli('system-failure-kinds-load')
  const loadHome = loadCli.home
  const system = (args: string[]) => loadCli.runAsync(args).done
  try {
    assert.equal((await system(['init'])).status, 0)
    // A fake /proc: the bound is 10 and the reading is changed between the Works.
    const proc = join(loadHome, 'proc')
    mkdirSync(join(proc, 'pressure'), { recursive: true })
    const pressure = (avg10: string) => {
      for (const resource of ['cpu', 'io', 'memory'])
        writeFileSync(join(proc, 'pressure', resource), `some avg10=${resource === 'io' ? avg10 : '0.00'} avg60=0.00 avg300=0.00 total=1\n`)
    }
    writeFileSync(
      join(loadHome, 'profiles', 'system', 'cordis.patch.yml'),
      `- id: verifiers
  config:
    loadPressureMax: 10
    procRoot: ${proc}
- id: runtime-cli
  config:
    $patch: replace
    accounts:
      - ref: claude-code/1
        runtime: claude-code
        capabilities: [repo.write, develop.implement, tier.standard, research, web.search]
        command: ${fakeAgent}
        tokenRef: CLAUDE_CODE_OAUTH_TOKEN
        models: { standard: sonnet }
        maxConcurrentAttempts: 6
`,
    )
    await loadCli.start()
    const set = loadCli.run(['credentials', 'set', 'CLAUDE_CODE_OAUTH_TOKEN'], { input: 'fake\n', terminal: true })
    assert.equal(set.status, 0, set.stderr)
    await loadCli.start()
    const dir = mkdtempSync(join(loadHome, 'repo-'))
    git(dir, 'init', '--quiet')
    writeFileSync(join(dir, 'README.md'), 'base\n')
    mkdirSync(join(dir, '.system'))
    // Fails with a different output each run, so the four runs differ.
    storeHostConfig(loadCli, dir, 'checks:\n  - name: unit\n    run: \'echo "$(date +%N | tr 0-9 a-j)" >&2; exit 3\'\n')
    git(dir, 'add', '.')
    git(dir, 'commit', '--quiet', '-m', 'base')
    const workflow = join(loadHome, 'software-engineering-checks.yaml')
    writeFileSync(
      workflow,
      readFileSync(join(repo, 'packages', 'workflows', 'develop.yaml'), 'utf8')
        .replace('uses: integrate.yaml', 'uses: verify.yaml')
        .replace('    with: { event: pull_request }\n', '')
        .replace('integrate.checks, integrate.publish', 'integrate.checks'),
    )
    for (const [i, over] of [true, true, false, false].entries()) {
      pressure(over ? '50.00' : '0.00')
      const task = (await system(['task', 'new', '--text', 'FAKE:edit', '--repo', dir])).stdout.trim().split('\n').at(-1)!
      const ran = await system(['work', 'submit', '--workflow', workflow, '--input', task])
      assert.equal(ran.status, 3, `${ran.stdout}\n${ran.stderr}`)
      const log = (
        JSON.parse((await system(['work', 'show', ran.stdout.trim()])).stdout) as { events: { type: string; verdict?: string; failure?: unknown }[] }
      ).events
      const verdict = log.find((e) => e.type === 'verified' && e.verdict === 'inconclusive')
      assert.deepEqual(verdict?.failure, over ? { kind: 'load', check: 'unit' } : { kind: 'check', check: 'unit', cause: 'unstable' }, `work ${i}`)
    }
    const report = await system(['work', 'report', '--since', '2000-01-01'])
    assert.equal(report.status, 0, report.stderr)
    const parsed = JSON.parse(report.stdout)
    assert.equal(parsed.unknownFailures, 0)
    assert.deepEqual(parsed.recurringClasses.map((c: { class: string; count: number }) => [c.class, c.count]).sort(), [
      ['load', 2],
      ['unstable', 2],
    ])
  } finally {
    await loadCli.stop()
    rmSync(loadHome, { recursive: true, force: true })
  }
})

test('i-44: through a real Host, work report gives a class to a failed attempt that wrote no failure fields', async () => {
  const plainCli = systemCli('system-failure-kinds-derived', { SYSTEM_OPERATOR_ID: 'tester' })
  try {
    assert.equal(plainCli.run(['init']).status, 0)
    writeFileSync(
      join(plainCli.home, 'profiles', 'system', 'cordis.patch.yml'),
      withFakes({ workers: ['repo.write', 'develop.implement', 'tier.standard'], verifiers: ['code.required-checks'], effects: ['git.publish'] }),
    )
    // No SYSTEM_FAKE_FAIL_KIND: the fake Worker fails with empty outputs and no `failure` fields.
    await plainCli.start({ env: { SYSTEM_FAKE_FAIL: 'implement' } })
    const repo = mkdtempSync(join(plainCli.home, 'repo-'))
    const git = (...args: string[]) => gitIn(repo, args)
    git('init', '--quiet', '-b', 'dev')
    writeFileSync(join(repo, 'README.md'), 'smoke test\n')
    mkdirSync(join(repo, '.system', 'items'), { recursive: true })
    writeFileSync(
      join(repo, '.system', 'items', 'f-1.yaml'),
      stringify({
        id: 'f-1',
        title: 'Fails without fields',
        goal: 'Smoke fixture',
        anchors: [{ path: 'README.md', excerpt: 'smoke test' }],
        files: [{ path: 'README.md', why: 'already there' }],
        tests: [],
        entryNone: 'smoke fixture',
        doneWhen: [{ text: 'it runs' }],
      }),
    )
    git('add', '.')
    git('commit', '--quiet', '-m', 'init')
    plainCli.migrate(repo)
    plainCli.run(['items', 'carry', 'f-1', '--repo', repo])
    const report = plainCli.run(['work', 'report', '--since', '2000-01-01'])
    assert.equal(report.status, 0, report.stderr)
    const parsed = JSON.parse(report.stdout)
    assert.equal(parsed.unrecordedFailures, 0, report.stdout)
    assert.ok(JSON.stringify(parsed).includes('change-attempt:no-output'), report.stdout)
  } finally {
    await plainCli.stop()
    rmSync(plainCli.home, { recursive: true, force: true })
  }
})

test('i-46: through a real Host, a Worker that ends with no output is recorded with a failure and counted under the Outside cause adapter', async () => {
  const emptyCli = systemCli('system-failure-kinds-no-output')
  const system = (args: string[]) => emptyCli.run(args)
  try {
    assert.equal(system(['init']).status, 0)
    writeFileSync(
      join(emptyCli.home, 'profiles', 'system', 'cordis.patch.yml'),
      `- id: runtime-cli
  config:
    $patch: replace
    accounts:
      - ref: claude-code/1
        runtime: claude-code
        capabilities: [brainstorm.idea, brainstorm.synthesis]
        command: ${fakeAgent}
        tokenRef: CLAUDE_CODE_OAUTH_TOKEN
        maxConcurrentAttempts: 6
`,
    )
    await emptyCli.start()
    assert.equal(emptyCli.run(['credentials', 'set', 'CLAUDE_CODE_OAUTH_TOKEN'], { input: 'fake\n', terminal: true }).status, 0)
    await emptyCli.start()
    // No FAKE:outputs: the fake agent ends its turn and writes none of the declared output files.
    const task = system(['task', 'new', '--text', 'How should System schedule Work?']).stdout.trim().split('\n').at(-1)!
    const ran = system(['work', 'submit', '--workflow', join(repo, 'packages', 'workflows', 'brainstorm.yaml'), '--input', task])
    assert.notEqual(ran.status, 0, ran.stdout)
    const log = (
      JSON.parse(system(['work', 'show', ran.stdout.trim().split('\n')[0]!]).stdout) as { events: { type: string; status?: string; failure?: unknown }[] }
    ).events
    const failed = log.find((e) => e.type === 'observed' && e.status === 'failed')
    assert.deepEqual(failed?.failure, { kind: 'adapter', cause: 'no-output' })
    const report = system(['work', 'report', '--since', '2000-01-01'])
    assert.equal(report.status, 0, report.stderr)
    const parsed = JSON.parse(report.stdout)
    assert.equal(parsed.unrecordedFailures, 0, report.stdout)
    assert.ok(
      parsed.recurringClasses.some((c: { class: string }) => c.class === 'adapter'),
      report.stdout,
    )
  } finally {
    await emptyCli.stop()
    rmSync(emptyCli.home, { recursive: true, force: true })
  }
})

test('i-46: through a real Host, a Worker that ends with no output three times in a row holds the Work under the cause adapter', async () => {
  const emptyCli = systemCli('system-failure-kinds-adapter-hold')
  const system = (args: string[]) => emptyCli.run(args)
  try {
    assert.equal(system(['init']).status, 0)
    writeFileSync(
      join(emptyCli.home, 'profiles', 'system', 'cordis.patch.yml'),
      `- id: runtime-cli
  config:
    $patch: replace
    accounts:
${[1, 2, 3, 4]
  .map(
    (n) => `      - ref: claude-code/${n}
        runtime: claude-code
        capabilities: [brainstorm.idea, brainstorm.synthesis]
        command: ${fakeAgent}
        tokenRef: CLAUDE_CODE_OAUTH_TOKEN
        maxConcurrentAttempts: 6
`,
  )
  .join('')}`,
    )
    await emptyCli.start()
    assert.equal(emptyCli.run(['credentials', 'set', 'CLAUDE_CODE_OAUTH_TOKEN'], { input: 'fake\n', terminal: true }).status, 0)
    await emptyCli.start()
    // No FAKE:outputs: the fake agent ends its turn and writes none of the declared output files, on every Account.
    const task = system(['task', 'new', '--text', 'How should System schedule Work?']).stdout.trim().split('\n').at(-1)!
    const ran = system(['work', 'submit', '--workflow', join(repo, 'packages', 'workflows', 'brainstorm.yaml'), '--input', task])
    const log = JSON.parse(system(['work', 'show', ran.stdout.trim().split('\n')[0]!]).stdout) as {
      events: { type: string; stepId?: string; status?: string; outcome?: string; failure?: { kind?: string } }[]
    }
    // Two steps run at once and each keeps its own run: three adapter failures on each, then the hold.
    for (const stepId of ['idea-a', 'idea-b'])
      assert.equal(
        log.events.filter((e) => e.type === 'observed' && e.stepId === stepId && e.status === 'failed' && e.failure?.kind === 'adapter').length,
        3,
        stepId,
      )
    const end = log.events.findLast((e) => e.type === 'terminal')
    assert.equal(end?.outcome, 'held', ran.stdout)
    assert.deepEqual(end?.failure, { kind: 'adapter' })
  } finally {
    await emptyCli.stop()
    rmSync(emptyCli.home, { recursive: true, force: true })
  }
})
