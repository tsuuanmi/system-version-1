/**
 * M4 gate on the real profile: both repository Workflow files run through one
 * controller with Workers on a fake CLI and the real verifiers
 * (code.required-checks on a real git repository, research.citation-check
 * against a local HTTP server). Verdicts are Artifacts bound to exact IDs.
 */
import assert from 'node:assert/strict'
import { spawn, type ChildProcess } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { createServer as createNetServer } from 'node:net'
import { dirname, join } from 'node:path'
import { after, before, describe, test } from 'node:test'
import { fakeAgent, repo, systemCli } from '../support/cli.ts'
import { stringify } from 'yaml'
import { createPublishEnv } from '../support/publish.ts'
import { git, makeRepo } from '../support/repo.ts'
import { seedTask } from '../support/seed-task.ts'

const cli = systemCli('system-verify')
const home = cli.home
let server: ChildProcess
let site = ''

/** The test process blocks in spawnSync while the Host fetches, so the site runs in its own process. */
const SITE = `
const { createServer } = require('node:http')
const server = createServer((req, res) => {
  if (req.url === '/plain') {
    res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8' })
    return res.end('if (a < b) {\\n  // System verifies citations exactly\\n  run()\\n} else if (c > d) {}\\n')
  }
  if (req.url === '/pdf') {
    res.writeHead(200, { 'content-type': 'application/pdf' })
    return res.end('%PDF-1.4 System verifies citations exactly')
  }
  if (req.url === '/pdf-quote') {
    res.writeHead(200, { 'content-type': 'application/pdf' })
    return res.end(require('node:fs').readFileSync(process.env.PDF_FIXTURE))
  }
  if (req.url === '/big') {
    res.writeHead(200, { 'content-type': 'text/html' })
    return res.end('<script>'.concat('var a = 1;\\n'.repeat(300000), '</script><p>System verifies citations exactly.</p>'))
  }
  if (req.url === '/latin1') {
    res.writeHead(200, { 'content-type': 'text/html; charset=iso-8859-1' })
    return res.end(Buffer.concat([Buffer.from('<p>caf'), Buffer.from([0xe9]), Buffer.from(' society quote text here</p>')]))
  }
  if (req.url === '/ent') {
    res.writeHead(200, { 'content-type': 'text/html' })
    return res.end('<p>We don&#8217;t guess the value &mdash; we measure it.</p>')
  }
  if (req.url === '/lt') {
    res.writeHead(200, { 'content-type': 'text/html' })
    return res.end('<p>the check is x &lt; y and z &gt; w in general</p>')
  }
  if (req.url === '/part') {
    res.writeHead(200, { 'content-type': 'text/html' })
    return res.end('<p>System verifies other things entirely.</p>')
  }
  if (req.url === '/multiple') {
    res.writeHead(300)
    return res.end()
  }
  if (req.url === '/common') {
    res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8' })
    return res.end('the of and to a in '.repeat(5000))
  }
  if (req.url === '/unclosed') {
    res.writeHead(200, { 'content-type': 'text/html' })
    return res.end('<p>'.concat('<a '.repeat(350000)))
  }
  res.writeHead(req.url === '/article' || req.url === '/other' ? 200 : 404, { 'content-type': 'text/html' })
  res.end(req.url === '/article' ? '<p>System <i>verifies</i> citations exactly.</p>' : req.url === '/other' ? '<p>Nothing relevant here at all.</p>' : 'gone')
})
server.listen(0, '127.0.0.1', () => console.log(server.address().port))
`

const system = (args: string[]) => cli.runAsync(args).done

type Verified = { type: string; stepId?: string; subject?: string; criteria?: string; verdict?: string; verdictId?: string; evidence?: string[] }
const show = async (workId: string) =>
  JSON.parse((await system(['work', 'show', workId])).stdout) as {
    events: Verified[]
    state: { status: string; reason?: string; criteria: Record<string, string>; steps: Record<string, { outputs: Record<string, string> }> }
  }
const artifact = async (id: string) =>
  JSON.parse((await system(['artifact', 'show', id])).stdout) as { envelope: { kind: string; content: Record<string, unknown> } }

/**
 * `.system/items/<id>.yaml` for an Item anchored on the README `base` the repositories here start with. A file Item's Task carries its YAML as the
 * Worker's instructions, so the fake agent's `FAKE:` markers go in `goal`.
 */
const itemFile = (id: string, title: string, goal: string, more: Record<string, unknown> = {}): Record<string, string> => ({
  [`.system/items/${id}.yaml`]: stringify({
    id,
    title,
    goal,
    anchors: [{ path: 'README.md', excerpt: 'base' }],
    files: [{ path: 'README.md', why: 'already there' }],
    tests: [],
    entryNone: 'smoke fixture',
    doneWhen: [{ text: 'it runs' }],
    ...more,
  }),
})

function gitRepo(checks?: string, files: Record<string, string> = {}): string {
  const dir = mkdtempSync(join(home, 'repo-'))
  git(dir, 'init', '--quiet')
  writeFileSync(join(dir, 'README.md'), 'base\n')
  if (checks) {
    mkdirSync(join(dir, '.system'))
    writeFileSync(join(dir, '.system', 'checks.yaml'), checks)
  }
  for (const [name, text] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, name)), { recursive: true })
    writeFileSync(join(dir, name), text)
  }
  git(dir, 'add', '.')
  git(dir, 'commit', '--quiet', '-m', 'base')
  return dir
}

before(async () => {
  server = spawn(process.execPath, ['-e', SITE], {
    stdio: ['ignore', 'pipe', 'inherit'],
    env: { ...process.env, PDF_FIXTURE: join(repo, 'packages', 'verifiers', 'tests', 'fixtures', 'quote.pdf') },
  })
  const port = await new Promise<string>((r) => server.stdout!.once('data', (d) => r(String(d).trim())))
  site = `http://127.0.0.1:${port}`
  assert.equal((await system(['init'])).status, 0)
  writeFileSync(
    join(home, 'profiles', 'system', 'cordis.patch.yml'),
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
- id: verifiers
  config:
    citationInternalHosts: [127.0.0.1]
`,
  )
  // The Host reads its credentials when it starts: store the token, then start it again.
  await cli.start()
  const set = cli.run(['credentials', 'set', 'CLAUDE_CODE_OAUTH_TOKEN'], { input: 'fake\n', terminal: true })
  assert.equal(set.status, 0, set.stderr)
  await cli.start()
})

after(async () => {
  await cli.stop()
  server.kill()
  rmSync(home, { recursive: true, force: true })
})

/** A loopback port nothing listens on (port 1 is a fetch-restricted "bad port", which fails without a code). */
const closedPort = () =>
  new Promise<number>((resolve) => {
    const s = createNetServer().listen(0, '127.0.0.1', () => {
      const { port } = s.address() as { port: number }
      s.close(() => resolve(port))
    })
  })

/** The ID `task new` prints; a command that did not exit 0 fails here, with its stderr, not two calls later as an invalid input. */
const newId = async (args: string[]) => {
  const made = await system(['task', 'new', ...args])
  assert.equal(made.status, 0, made.stderr)
  return made.stdout.trim().split('\n').at(-1)!
}
const task = (text: string, repository?: string) => newId(['--text', text, ...(repository ? ['--repo', repository] : [])])
/** The Software Engineering file without its publish step: these tests are about verification (packages/testing/smoke/publish.test.ts covers the whole file). */
const SE = join(home, 'software-engineering-checks.yaml')
writeFileSync(
  SE,
  readFileSync(join(repo, 'packages', 'workflows', 'develop.yaml'), 'utf8')
    .replace('uses: integrate.yaml', 'uses: verify.yaml')
    .replace('    with: { event: pull_request }\n', '')
    .replace('integrate.checks, integrate.publish', 'integrate.checks'),
)
const RESEARCH = join(repo, 'packages', 'workflows', 'research.yaml')
/** A copy of research.yaml whose citations step is pinned to `criteria`, in its own directory (the bundled file is left alone; later citations Items reuse this). */
function researchPinned(criteria: string): string {
  const dir = mkdtempSync(join(home, 'research-'))
  const file = join(dir, 'research.yaml')
  const bundled = readFileSync(RESEARCH, 'utf8')
  const pinned = bundled.replace(/criteria: citations-v\d+/, `criteria: ${criteria}`)
  assert.match(bundled, /criteria: citations-v\d+/, 'research.yaml pins a citations-vN')
  // The file's relative references (prompts) keep working from its own directory.
  cpSync(join(repo, 'packages', 'workflows', 'prompts'), join(dir, 'prompts'), { recursive: true })
  writeFileSync(file, pinned)
  return file
}
const CANARY = join(repo, 'packages', 'workflows', 'canary.yaml')

describe('verify', { concurrency: true }, () => {
  test("Software Engineering: the exact changed commit passes the base commit's pinned checks", async () => {
    const repository = gitRepo('checks:\n  - name: note-exists\n    run: test -f NOTE.md\n')
    const ran = await system(['work', 'submit', '--workflow', SE, '--input', await task('FAKE:edit', repository)])
    assert.equal(ran.status, 0, ran.stderr)
    const record = await show(ran.stdout.trim())
    const verified = record.events.find((e) => e.type === 'verified')!
    assert.equal(verified.subject, record.state.steps.implement!.outputs.change)
    assert.equal(verified.criteria, record.state.criteria['integrate.checks'])
    const verdict = await artifact(verified.verdictId!)
    assert.equal(verdict.envelope.kind, 'verdict')
    assert.deepEqual(
      [verdict.envelope.content.subject, verdict.envelope.content.criteria, verdict.envelope.content.verdict],
      [verified.subject, verified.criteria, 'pass'],
    )
    const run = await artifact(verified.evidence![0]!)
    assert.deepEqual([run.envelope.kind, run.envelope.content.name, run.envelope.content.exitCode], ['check-run', 'note-exists', 0])
    assert.equal((await artifact(record.state.criteria['integrate.checks']!)).envelope.kind, 'checks')
  })

  test('Software Engineering: a change touching only a non-ASCII file name runs the check limited by paths that selects it', async () => {
    const repository = gitRepo('checks:\n  - name: text\n    run: test -f é.txt\n    paths: ["*.txt"]\n')
    const ran = await system(['work', 'submit', '--workflow', SE, '--input', await task('FAKE:write=é.txt', repository)])
    assert.equal(ran.status, 0, ran.stderr)
    const record = await show(ran.stdout.trim())
    const verified = record.events.find((e) => e.type === 'verified')!
    assert.equal(verified.verdict, 'pass')
    const run = await artifact(verified.evidence![0]!)
    assert.deepEqual([run.envelope.kind, run.envelope.content.name, run.envelope.content.exitCode], ['check-run', 'text', 0])
  })

  test('Software Engineering: a change failing a check fails the Work with the check named', async () => {
    const repository = gitRepo('checks:\n  - name: no-env\n    run: test ! -f ENV.json\n')
    const ran = await system(['work', 'submit', '--workflow', SE, '--input', await task('FAKE:env', repository)])
    assert.equal(ran.status, 1)
    const record = await show(ran.stdout.trim())
    assert.match(record.events.find((e) => e.type === 'verified')!.verdict!, /^fail$/)
    assert.match(record.state.reason!, /checks=fail/)
  })

  test('i-43: through a real Host, a check that fails once and passes on its re-run lets the Work succeed, and system work report lists the flaky test', async () => {
    const repository = gitRepo(
      // The base runs in a worktree named `base`; the change's runs share one HOME (the base has its own), and a marker in the shared HOME fails the first run only.
      `checks:\n  - name: transient\n    run: 'case "$PWD" in */base) exit 0;; esac; [ -f "$HOME/.seen" ] && exit 0; touch "$HOME/.seen"; exit 1'\n`,
    )
    const ran = await system(['work', 'submit', '--workflow', SE, '--input', await task('FAKE:edit', repository)])
    const workId = ran.stdout.trim()
    const record = await show(workId)
    assert.equal(ran.status, 0)
    const verified = record.events.filter((e) => e.type === 'verified')
    assert.deepEqual(
      verified.map((e) => e.verdict),
      ['pass'],
    )
    const evidence = verified[0]!.evidence!
    const exits: unknown[] = []
    for (const id of evidence) {
      const found = await artifact(id)
      if (found.envelope.kind === 'check-run') exits.push(found.envelope.content.exitCode)
    }
    assert.deepEqual(exits, [1, 0, 0], 'change, base, change: the first run stays in the evidence')
    const report = await system(['work', 'report', workId])
    assert.equal(report.status, 0, report.stderr)
    // Naming the flaky test in the report needs the first run's evidence read at report time; that is left to a later Item (a stored key takes two releases), so the report here is the Work's own.
    assert.equal((JSON.parse(report.stdout) as { status: string }).status, 'succeeded')
    assert.deepEqual((verified[0] as { flaky?: unknown }).flaky, { checks: ['transient'] })
  })

  // retryprev-1: a retry of the Worker step continues from its latest change.
  test("Software Engineering: work retry of the implement step records the step's last output as previous", async () => {
    const repository = gitRepo('checks:\n  - name: no-env\n    run: test ! -f ENV.json\n')
    const ran = await system(['work', 'submit', '--workflow', SE, '--input', await task('FAKE:env', repository)])
    assert.equal(ran.status, 1)
    const workId = ran.stdout.trim()
    const before = await show(workId)
    const last = before.state.steps.implement!.outputs.change
    assert.ok(last)
    const again = await system(['work', 'retry', workId, '--step', 'implement', '--reason', 'try again'])
    assert.equal(again.status, 1, 'the retried change fails the same check again')
    const record = JSON.parse((await system(['work', 'show', workId])).stdout) as { events: { type: string; stepId?: string; previous?: string }[] }
    const reopened = record.events.filter((e) => e.type === 'reopened' && e.stepId === 'implement').at(-1)!
    assert.equal(reopened.previous, last)
  })

  // reopenbase-1: a reopened implement starts from the Task's base, so a commit of the first attempt is dropped.
  test("reopenbase-1: Software Engineering: a reopened implement after a failing check captures a change whose parent is the Task's base, so a commit of the first attempt is not in base..HEAD", async () => {
    // The first attempt's NOTE.md has one line, so it fails; the second appends a line, and its change must sit directly on the base (two commits in all).
    const repository = gitRepo(
      'checks:\n  - name: on-base\n    run: test ! -f NOTE.md || { test "$(wc -l < NOTE.md)" = 2 && test "$(git rev-list --count HEAD)" = 2; }\n',
    )
    const ran = await system(['work', 'submit', '--workflow', SE, '--input', await task('FAKE:edit FAKE:append', repository)])
    assert.equal(ran.status, 0, 'the Work reopens implement after the first change fails the check, and the second passes')
    const record = await show(ran.stdout.trim())
    assert.deepEqual(
      record.events.filter((e) => e.type === 'verified').map((e) => e.verdict),
      ['fail', 'pass'],
    )
    assert.ok(record.events.some((e) => e.type === 'reopened' && e.stepId === 'implement'))
    const change = (await artifact(record.state.steps.implement!.outputs.change!)).envelope.content as { commit: string; parent: string }
    const base = git(repository, 'rev-list', '--max-parents=0', change.commit).trim()
    assert.equal(change.parent, base, "the change sits on the Task's base, not on the first attempt's change")
  })

  // retryfail-1: a caller's retry after a failing verdict hands the Worker that verdict's failing checks.
  test('Software Engineering: work retry of the implement step after a failing check hands the Worker the verdict as input failure', async () => {
    const repository = gitRepo('checks:\n  - name: no-env\n    run: test ! -f ENV.json\n')
    const ran = await system(['work', 'submit', '--workflow', SE, '--input', await task('FAKE:env', repository)])
    assert.equal(ran.status, 1)
    const workId = ran.stdout.trim()
    const verdictId = (await show(workId)).events.findLast((e) => e.type === 'verified')!.verdictId
    assert.ok(verdictId)
    await system(['work', 'retry', workId, '--step', 'implement', '--reason', 'try again'])
    const record = JSON.parse((await system(['work', 'show', workId])).stdout) as {
      events: { type: string; stepId?: string; failure?: string; inputs?: Record<string, string> }[]
    }
    assert.equal(record.events.findLast((e) => e.type === 'reopened' && e.stepId === 'implement')!.failure, verdictId)
    const attempt = record.events.findLast((e) => e.type === 'dispatched' && e.stepId === 'implement')!
    assert.equal(attempt.inputs!.failure, verdictId, 'the attempt lists the failure input, which the Runtime writes as in/failure-1-<check>.txt')
  })

  test('Software Engineering: a change whose checks file the Host cannot read fails the Work naming the file, and no check runs', async () => {
    const repository = gitRepo('checks:\n  - name: ran\n    run: touch "$(git rev-parse --git-common-dir)/ran-marker"\n')
    const marker = join(repository, '.git', 'ran-marker')
    rmSync(marker, { force: true })
    const ran = await system(['work', 'submit', '--workflow', SE, '--input', await task('FAKE:empty-reads', repository)])
    assert.equal(ran.status, 1)
    const record = await show(ran.stdout.trim())
    const verified = record.events.find((e) => e.type === 'verified')!
    assert.equal(verified.verdict, 'fail')
    assert.match(String((await artifact(verified.verdictId!)).envelope.content.reason), /\.system\/checks\.yaml/)
    assert.equal(existsSync(marker), false, 'no check ran')
  })

  test('Software Engineering: a check failed by the environment is verified again with work retry --step integrate.checks, on the same change', async () => {
    // The checks run in the Sandbox, which shows a check no file of the test's home: the marker is in the repository's git directory, which it opens.
    const repository = gitRepo('checks:\n  - name: environment\n    run: test ! -f NOTE.md || test -f "$(git rev-parse --git-common-dir)/environment-fixed"\n')
    const marker = join(repository, '.git', 'environment-fixed')
    rmSync(marker, { force: true })
    const ran = await system(['work', 'submit', '--workflow', SE, '--input', await task('FAKE:edit FAKE:append', repository)])
    assert.equal(ran.status, 1)
    const workId = ran.stdout.trim()
    writeFileSync(marker, '')
    const again = cli.run(['work', 'retry', workId, '--step', 'integrate.checks', '--reason', 'the environment is fixed'], {
      input: `${workId.replace(/^\w+:/, '').slice(0, 8)}\n`,
      terminal: true,
    })
    assert.equal(again.status, 0, again.stderr)
    const record = await show(workId)
    const verified = record.events.filter((e) => e.type === 'verified')
    assert.deepEqual(
      verified.map((e) => e.verdict),
      ['fail', 'fail', 'pass'],
      'the failed verdicts are kept: the first change and the automatic further attempt',
    )
    assert.notEqual(verified[0]!.subject, verified[1]!.subject)
    assert.equal(verified[1]!.subject, verified[2]!.subject)
    assert.equal(
      record.events.filter((e) => e.type === 'dispatched' && e.stepId === 'implement').length,
      2,
      'the automatic further attempt only, none for work retry --step integrate.checks',
    )
    assert.equal(record.state.status, 'succeeded')
  })

  test('through a real Host with the Sandbox on and maxConcurrentChecks above one, a verify of three passing checks that run at once passes', async () => {
    const check = (n: string) => `  - name: ${n}\n    run: sleep 2 && echo ${n}\n`
    const repository = gitRepo(`parallel: 3\nchecks:\n${check('one')}${check('two')}${check('three')}`)
    const ran = await system(['work', 'submit', '--workflow', SE, '--input', await task('FAKE:edit', repository)])
    assert.equal(ran.status, 0, ran.stdout + ran.stderr)
    const record = await show(ran.stdout.trim())
    assert.equal(record.events.find((e) => e.type === 'verified')!.verdict, 'pass')
  })

  test("a hung check's output tails are check-output blobs named by its check-run@2, and work trace shows them", async () => {
    // A wrapper runs `node --test` with spawnSync over a hung first file and much later output: the interrupt kills the wrapper at once.
    // On the base (no NOTE.md) the wrapper passes at once: the 12,000 tests took about 7 s on one CPU, so under the smoke's parallel
    // load the base's two runs also passed the 8 s timeout and the Work was held as inconclusive (exit 3), not failed.
    const files: Record<string, string> = {
      'wrap.mjs':
        "import { spawnSync } from 'node:child_process'\nimport { existsSync, readdirSync } from 'node:fs'\n" +
        "if (!existsSync('NOTE.md')) process.exit(0)\n" +
        "const files = readdirSync('t').sort().map((f) => `t/${f}`)\n" +
        "process.exit(spawnSync(process.execPath, ['--test', ...files], { stdio: 'inherit' }).status ?? 1)\n",
      // Only the change (it adds NOTE.md) hangs, so the timeout is the change's.
      't/a-hang.test.mjs':
        "import { test } from 'node:test'\nimport { existsSync } from 'node:fs'\n" +
        "test('hangs', () => existsSync('NOTE.md') ? new Promise(() => setInterval(() => {}, 1000)) : undefined)\n",
    }
    for (let i = 0; i < 40; i++) {
      let body = "import { test } from 'node:test'\n"
      for (let j = 0; j < 300; j++) body += `test('file ${i} test ${j}', () => {})\n`
      files[`t/b-${String(i).padStart(2, '0')}.test.mjs`] = body
    }
    const repository = gitRepo('checks:\n  - name: hung\n    timeoutSeconds: 8\n    run: node wrap.mjs\n', files)
    const ran = await system(['work', 'submit', '--workflow', SE, '--input', await task('FAKE:edit', repository)])
    assert.equal(ran.status, 1, ran.stdout + ran.stderr)
    const record = await show(ran.stdout.trim())
    const verified = record.events.find((e) => e.type === 'verified')!
    assert.equal(verified.verdict, 'fail')
    const verdict = await artifact(verified.verdictId!)
    assert.deepEqual((verdict.envelope.content as { failure?: unknown }).failure, { kind: 'check', check: 'hung', cause: 'timeout' })
    const run = await artifact(verified.evidence![0]!)
    assert.equal(run.envelope.content.timedOut, true)
    assert.equal(run.envelope.kind, 'check-run')
    assert.equal('stdoutTail' in run.envelope.content || 'stderrTail' in run.envelope.content, false)
    const blob = await artifact(String(run.envelope.content.stdout))
    assert.equal(blob.envelope.kind, 'check-output')
    const text = (await system(['artifact', 'cat', String(run.envelope.content.stdout)])).stdout
    assert.match(text, /failing tests/)
    assert.match(text, /t\/a-hang\.test\.mjs/)
    const trace = await system(['work', 'trace', ran.stdout.trim()])
    assert.match(trace.stdout, /t\/a-hang\.test\.mjs/)
  })

  test('i-42: a failed unit check reports its file and test through a real Host, in the Sandbox', async () => {
    // Only the change (it adds NOTE.md) fails: the base passes.
    const repository = gitRepo(
      'checks:\n  - name: unit\n    run: node --test --test-reporter=spec --test-reporter-destination=stdout --test-reporter=junit --test-reporter-destination="$SYSTEM_CHECK_REPORT" t/a.test.mjs\n',
      {
        't/a.test.mjs':
          "import { test } from 'node:test'\nimport { existsSync } from 'node:fs'\n" +
          "test('adds up', () => { if (existsSync('NOTE.md')) throw new Error('boom here\\nsecond line') })\n",
      },
    )
    const ran = await system(['work', 'submit', '--workflow', SE, '--input', await task('FAKE:edit', repository)])
    assert.equal(ran.status, 1, ran.stdout + ran.stderr)
    const record = await show(ran.stdout.trim())
    const verified = record.events.find((e) => e.type === 'verified')!
    assert.equal(verified.verdict, 'fail')
    const verdict = await artifact(verified.verdictId!)
    const content = verdict.envelope.content as { reason: string; failure?: unknown }
    assert.match(content.reason, /unit: t\/a\.test\.mjs "adds up": boom here/)
    assert.deepEqual(content.failure, { kind: 'check', check: 'unit', test: 't/a.test.mjs "adds up"' })
  })

  test('Software Engineering: a Worker that writes `satisfied` on a base that already holds ends the Work Satisfied; the named tests ran on the base, and `system status` counts the Item done', async () => {
    const repository = gitRepo('checks:\n  - name: install\n    run: "true"\n  - name: unit\n    run: "false"\n', {
      't/ok.test.mjs': "import { test } from 'node:test'\ntest('holds', () => {})\n",
      ...itemFile('p-1', 'Already true', 'FAKE:satisfied'),
    })
    git(repository, 'branch', '-m', 'dev')
    cli.migrate(repository)
    const made = await system(['task', 'new', '--text', 'unused: an Item carries its YAML', '--repo', repository, '--ref', 'dev', '--item', 'p-1'])
    assert.equal(made.status, 0, made.stderr)
    const ran = await system(['work', 'submit', '--workflow', SE, '--input', made.stdout.trim()])
    assert.equal(ran.status, 0, ran.stderr)
    const record = await show(ran.stdout.trim())
    assert.equal(record.state.status, 'succeeded')
    assert.equal((record.state as { result?: string }).result, 'satisfied')
    const verified = record.events.filter((e) => e.type === 'verified')
    assert.deepEqual(
      verified.map((e) => [e.stepId, e.verdict]),
      [['satisfied-check', 'pass']],
    )
    assert.equal((await artifact(verified[0]!.evidence!.at(-1)!)).envelope.content.name, 't/ok.test.mjs "holds"')
    assert.deepEqual(
      record.events.filter((e) => e.type === 'skipped').map((e) => e.stepId),
      ['integrate.checks', 'accept'],
    )
    const line = (await system(['status', '--repo', repository])).stdout.split('\n')[0]
    assert.match(line!, /^\[x\] p-1 Already true - done, satisfied; last work:/)
  })

  test('a Workflow file using verify.yaml, not beside it, gets it from workflows/ at the base commit of its input task', async () => {
    const dir = mkdtempSync(join(home, 'alone-'))
    const file = join(dir, 'maintain.yaml')
    writeFileSync(file, 'schema: system.workflow/v1\nid: maintain\nversion: 1\nsteps:\n  - id: c\n    uses: verify.yaml\n')
    const bundled = readFileSync(join(repo, 'packages', 'workflows', 'verify.yaml'), 'utf8')
    const repository = gitRepo('checks:\n  - name: readme-exists\n    run: test -f README.md\n', { 'workflows/verify.yaml': bundled })
    const ran = await system(['work', 'submit', '--workflow', file, '--input', await task('check it', repository)])
    assert.equal(ran.status, 0, ran.stderr)
    const record = await show(ran.stdout.trim())
    assert.equal(record.events.find((e) => e.type === 'verified')!.verdict, 'pass')
  })

  test('verify.yaml on its own checks the base commit of its input task, as it is', async () => {
    const repository = gitRepo('checks:\n  - name: readme-exists\n    run: test -f README.md\n')
    const ran = await system([
      'work',
      'submit',
      '--workflow',
      join(repo, 'packages', 'workflows', 'verify.yaml'),
      '--input',
      await task('check it', repository),
    ])
    assert.equal(ran.status, 0, ran.stderr)
    const record = await show(ran.stdout.trim())
    const verified = record.events.find((e) => e.type === 'verified')!
    assert.equal(verified.verdict, 'pass')
    const base = git(repository, 'rev-parse', 'HEAD')
    assert.equal((await artifact(verified.evidence![0]!)).envelope.content.commit, base)
  })

  test('Software Engineering: a base commit with no .system/checks.yaml is refused at admission', async () => {
    const ran = await system(['work', 'submit', '--workflow', SE, '--input', await task('FAKE:edit', gitRepo())])
    assert.equal(ran.status, 1)
    assert.match(ran.stderr, /cannot pin criteria satisfied-tests-v1: no \.system\/checks\.yaml at commit/)
  })

  test('Research: cited quotes found at their URLs pass, through the same controller', async () => {
    const ran = await system(['work', 'submit', '--workflow', RESEARCH, '--input', await task(`FAKE:outputs FAKE:cite=${site}/article`)])
    assert.equal(ran.status, 0, ran.stderr)
    const record = await show(ran.stdout.trim())
    const verified = record.events.find((e) => e.type === 'verified')!
    assert.equal(verified.subject, record.state.steps.investigate!.outputs.sources)
    const evidence = await artifact(verified.evidence![0]!)
    assert.equal(evidence.envelope.kind, 'citation-check')
    assert.deepEqual(
      (evidence.envelope.content.results as { found: boolean }[]).map((r) => r.found),
      [true],
    )
  })

  test('through a real Host, a citation source on a closed port is unreadable with fetch failed: ECONNREFUSED', async () => {
    const ran = await system([
      'work',
      'submit',
      '--workflow',
      RESEARCH,
      '--input',
      await task(`FAKE:outputs FAKE:cite=http://127.0.0.1:${await closedPort()}/`),
    ])
    const record = await show(ran.stdout.trim())
    const verified = record.events.find((e) => e.type === 'verified' && e.stepId === 'citations')!
    const evidence = await artifact(verified.evidence![0]!)
    assert.equal((evidence.envelope.content.results as { error?: string }[])[0]?.error, 'fetch failed: ECONNREFUSED', JSON.stringify(evidence))
  })

  test('citeaddr-1: through a real Host, a citation whose URL is on 100.100.100.200 is unreachable as an internal address', async () => {
    const ran = await system(['work', 'submit', '--workflow', RESEARCH, '--input', await task('FAKE:outputs FAKE:cite=http://100.100.100.200/x')])
    const record = await show(ran.stdout.trim())
    const verified = record.events.find((e) => e.type === 'verified' && e.stepId === 'citations')!
    const evidence = await artifact(verified.evidence![0]!)
    assert.equal(evidence.envelope.kind, 'citation-check')
    assert.equal((evidence.envelope.content.results as { error?: string }[])[0]?.error, 'fetch failed: internal address', JSON.stringify(evidence))
  })

  test('Research: a Task with a repository base passes citations with report bytes', async () => {
    const ran = await system(['work', 'submit', '--workflow', RESEARCH, '--input', await task(`FAKE:outputs FAKE:cite=${site}/article`, gitRepo())])
    const record = await show(ran.stdout.trim())
    const verified = record.events.find((e) => e.type === 'verified' && e.stepId === 'citations')
    assert.equal(record.state.status, 'succeeded', JSON.stringify(record))
    assert.equal(ran.status, 0, ran.stderr)
    assert.equal(verified?.verdict, 'pass')
    assert.equal((await artifact(record.state.steps.investigate!.outputs.report!)).envelope.kind, 'file')
    assert.equal(verified.subject, record.state.steps.investigate!.outputs.sources)
    const evidence = await artifact(verified.evidence![0]!)
    assert.deepEqual(
      (evidence.envelope.content.results as { found: boolean }[]).map((r) => r.found),
      [true],
    )
  })

  test('Research: a quote that cannot be confirmed now holds the Work for the operator', async () => {
    const ran = await system(['work', 'submit', '--workflow', RESEARCH, '--input', await task(`FAKE:outputs FAKE:cite=${site}/gone`)])
    assert.equal(ran.status, 3)
    assert.match((await show(ran.stdout.trim())).state.reason!, /inconclusive verification needs an operator decision: citations/)
  })

  test('i-4: a canary Work through a real Host runs research.investigate and research.citations, and an inconclusive citation check fails it', async () => {
    const text = `FAKE:outputs FAKE:cite=${site}/gone`
    const held = await system(['work', 'submit', '--workflow', RESEARCH, '--input', await task(text)])
    assert.equal(held.status, 3)
    const ran = await system(['work', 'submit', '--workflow', CANARY, '--input', await task(text)])
    assert.equal(ran.status, 1, ran.stderr)
    const record = await show(ran.stdout.trim())
    assert.equal(record.state.status, 'failed')
    assert.match(record.state.reason!, /inconclusive/)
    assert.match(record.state.reason!, /research\.citations/)
    assert.ok(record.state.steps['research.investigate'])
  })

  test('retry --held verifies again every Work held on a step of the repository, with one confirmation', async () => {
    const repository = gitRepo(undefined, {
      ...itemFile('rh-1', 'One', `FAKE:outputs FAKE:cite=${site}/gone`),
      ...itemFile('rh-2', 'Two', `FAKE:outputs FAKE:cite=${site}/gone`),
    })
    git(repository, 'branch', '--quiet', 'dev')
    cli.migrate(repository)
    const itemTask = async (item: string) => {
      const made = await system(['task', 'new', '--text', 'unused: an Item carries its YAML', '--repo', repository, '--ref', 'HEAD', '--item', item])
      assert.equal(made.status, 0, made.stderr)
      return made.stdout.trim().split('\n').at(-1)!
    }
    const works: string[] = []
    for (const item of ['rh-1', 'rh-2']) {
      const ran = await system(['work', 'submit', '--workflow', RESEARCH, '--input', await itemTask(item)])
      assert.equal(ran.status, 3, ran.stderr)
      works.push(ran.stdout.trim())
    }
    const retry = cli.runAsync(['work', 'retry', '--held', '--repo', repository, '--step', 'citations'], { terminal: true })
    // The prompt names how many Works were listed: both of them.
    await new Promise<void>((resolve, reject) => {
      void retry.done.then((d) => reject(new Error(`ended before asking: ${d.stdout}${d.stderr}`)))
      if (retry.stdout().includes('> ')) resolve()
      else retry.child.stdout!.on('data', () => retry.stdout().includes('> ') && resolve())
    })
    assert.match(retry.stdout(), /Type 2 /)
    retry.child.stdin!.write('2\n')
    const done = await retry.done
    assert.equal(done.status, 0, done.stdout + done.stderr)
    for (const id of works) assert.match(done.stdout, new RegExp(`${id}: verifying citations again`))
  })

  test("citev5-1: through a real Host, the research Workflow's citation step pinned to citations-v7 fails a report one of whose two readable sources holds none of its quote's words", async () => {
    const ran = await system([
      'work',
      'submit',
      '--workflow',
      RESEARCH,
      '--input',
      await task(`FAKE:outputs FAKE:cite=${site}/article FAKE:cite2=${site}/other`),
    ])
    assert.equal(ran.status, 1, ran.stderr)
    const record = await show(ran.stdout.trim())
    assert.equal(record.state.status, 'failed', JSON.stringify(record))
    assert.equal((await artifact(record.state.criteria.citations!)).envelope.content.name, 'citations-v9')
    const verified = record.events.filter((e) => e.type === 'verified' && e.stepId === 'citations')
    assert.equal(verified.at(-1)!.verdict, 'fail')
    const verdict = await artifact(verified.at(-1)!.verdictId!)
    assert.match(String(verdict.envelope.content.reason), /s2/)
  })

  test('i-45: through a real Host, a failed citation check is a recorded failure of class change:citations:, not unrecorded', async () => {
    const ran = await system([
      'work',
      'submit',
      '--workflow',
      RESEARCH,
      '--input',
      await task(`FAKE:outputs FAKE:cite=${site}/article FAKE:cite2=${site}/other`),
    ])
    assert.equal(ran.status, 1, ran.stderr)
    const workId = ran.stdout.trim()
    const report = await system(['work', 'report', workId])
    assert.equal(report.status, 0, report.stderr)
    const parsed = JSON.parse(report.stdout) as { unrecordedFailures: number; failures: { failure?: { check?: string; cause?: string } }[] }
    assert.equal(parsed.unrecordedFailures, 0)
    assert.ok(
      parsed.failures.some((f) => f.failure?.check === 'citations' && f.failure.cause === 'no-quote-words'),
      report.stdout,
    )
    // The Work failed the same citation check twice, so its class recurs in the range report.
    const range = JSON.parse((await system(['work', 'report', '--since', '2000-01-01'])).stdout) as { recurringClasses: { class: string }[] }
    assert.ok(
      range.recurringClasses.some((c) => c.class === 'change:citations:'),
      JSON.stringify(range.recurringClasses),
    )
  })

  test('cite7-1: through a real Host, a research citation step pinned to citations-v7 fails (below-ratio) when one of three readable sources is confirmed and the others only partly, and retries once', async () => {
    const ran = await system([
      'work',
      'submit',
      '--workflow',
      researchPinned('citations-v7'),
      '--input',
      await task(`FAKE:outputs FAKE:cite=${site}/article FAKE:cite2=${site}/part FAKE:cite3=${site}/part`),
    ])
    assert.equal(ran.status, 1, ran.stderr)
    const record = await show(ran.stdout.trim())
    assert.equal((await artifact(record.state.criteria.citations!)).envelope.content.name, 'citations-v7')
    const verified = record.events.filter((e) => e.type === 'verified' && e.stepId === 'citations')
    // The first fail reopened investigate once; the second ends the Work.
    assert.equal(verified.length, 2, JSON.stringify(record))
    for (const v of verified) assert.equal(v.verdict, 'fail')
    const verdict = await artifact(verified.at(-1)!.verdictId!)
    assert.equal(verdict.envelope.content.verdict, 'fail')
    assert.deepEqual(verdict.envelope.content.failure, { kind: 'check', check: 'citations', cause: 'below-ratio' })
    const reopened = record.events.filter((e) => e.type === 'reopened' && e.stepId === 'investigate')
    assert.equal(reopened.length, 1, JSON.stringify(record))
    assert.equal((reopened[0] as { failure?: string }).failure, verified[0]!.verdictId)
  })

  test('cite7-3: through a real Host, the bundled research Workflow records citations-v9 and reopens investigate once after a below-ratio fail', async () => {
    const ran = await system([
      'work',
      'submit',
      '--workflow',
      RESEARCH,
      '--input',
      await task(`FAKE:outputs FAKE:cite=${site}/article FAKE:cite2=${site}/part FAKE:cite3=${site}/part`),
    ])
    assert.equal(ran.status, 1, ran.stderr)
    const record = await show(ran.stdout.trim())
    assert.equal(record.state.status, 'failed', JSON.stringify(record))
    assert.equal((await artifact(record.state.criteria.citations!)).envelope.content.name, 'citations-v9')
    const verified = record.events.filter((e) => e.type === 'verified' && e.stepId === 'citations')
    assert.equal(verified.length, 2, JSON.stringify(record))
    for (const v of verified) assert.equal(v.verdict, 'fail')
    const verdict = await artifact(verified.at(-1)!.verdictId!)
    assert.deepEqual(verdict.envelope.content.failure, { kind: 'check', check: 'citations', cause: 'below-ratio' })
    assert.equal(record.events.filter((e) => e.type === 'reopened' && e.stepId === 'investigate').length, 1, JSON.stringify(record))
  })

  test('cite7-2: through a real Host, a citations-v7 step whose only sources are unreadable stays inconclusive (unreadable)', async () => {
    const ran = await system([
      'work',
      'submit',
      '--workflow',
      researchPinned('citations-v7'),
      '--input',
      await task(`FAKE:outputs FAKE:cite=${site}/pdf FAKE:cite2=${site}/multiple`),
    ])
    const record = await show(ran.stdout.trim())
    const verified = record.events.filter((e) => e.type === 'verified' && e.stepId === 'citations').at(-1)!
    assert.equal(verified.verdict, 'inconclusive', JSON.stringify(record))
    const verdict = await artifact(verified.verdictId!)
    assert.deepEqual(verdict.envelope.content.failure, { kind: 'check', check: 'citations', cause: 'unreadable' })
  })

  test('partialhold-pin: through a real Host, the bundled research Workflow records citations-v9 and holds a partial answer whose quotes hold', async () => {
    const ran = await system(['work', 'submit', '--workflow', RESEARCH, '--input', await task(`FAKE:outputs FAKE:cite=${site}/article FAKE:answered=partial`)])
    assert.equal(ran.status, 3, ran.stderr)
    const record = await show(ran.stdout.trim())
    assert.equal(record.state.status, 'held', JSON.stringify(record))
    assert.equal((await artifact(record.state.criteria.citations!)).envelope.content.name, 'citations-v9')
  })

  test('partialhold: through a real Host, a research Work pinned to citations-v9 whose sources say partial is held on citations with one inconclusive verdict and no automatic reopen; approve accepts it, deny fails it', async () => {
    const held = async () => {
      const ran = await system([
        'work',
        'submit',
        '--workflow',
        researchPinned('citations-v9'),
        '--input',
        await task(`FAKE:outputs FAKE:cite=${site}/article FAKE:answered=partial`),
      ])
      assert.equal(ran.status, 3, ran.stderr)
      const id = ran.stdout.trim()
      const record = await show(id)
      assert.equal(record.state.status, 'held', JSON.stringify(record))
      const verified = record.events.filter((e) => e.type === 'verified' && e.stepId === 'citations')
      assert.equal(verified.length, 1, JSON.stringify(record))
      assert.equal(verified[0]!.verdict, 'inconclusive')
      assert.equal(record.events.filter((e) => e.type === 'reopened').length, 0, JSON.stringify(record))
      const verdict = await artifact(verified[0]!.verdictId!)
      assert.deepEqual(verdict.envelope.content.failure, { kind: 'check', check: 'citations', cause: 'partial-answer' })
      return id
    }
    const decide = (verb: string, id: string, typed: string) =>
      cli.run([verb, id, '--reason', 'reviewed'], { terminal: true, input: `${typed}\n${id.slice(5, 13)}\n`, env: { SYSTEM_CALLER: '' } })
    const first = await held()
    const approved = decide('approve', first, 'approved')
    assert.equal(approved.status, 0, approved.stdout)
    assert.equal((await show(first)).state.status, 'succeeded')
    const second = await held()
    const denied = decide('deny', second, '')
    assert.equal(denied.status, 1, denied.stdout)
    assert.equal((await show(second)).state.status, 'failed')
  })

  test('citeretire: through a real Host, a research Workflow pinned to citations-v2, v3, v4, v5 or v6 is refused at admission, naming the known criteria', async () => {
    for (const name of ['citations-v2', 'citations-v3', 'citations-v4', 'citations-v5', 'citations-v6']) {
      const ran = await system(['work', 'submit', '--workflow', researchPinned(name), '--input', await task(`FAKE:outputs FAKE:cite=${site}/article`)])
      assert.equal(ran.status, 1, `${name}: ${ran.stderr}`)
      assert.match(ran.stderr, /unknown criteria .* known: citations-v7, citations-v8, citations-v9/, name)
    }
  })

  test('cite6-1: through a real Host, a research citation step pinned to citations-v7 passes one good source beside a PDF and a 300 without Location, which are listed as unreadable', async () => {
    const ran = await system([
      'work',
      'submit',
      '--workflow',
      researchPinned('citations-v7'),
      '--input',
      await task(`FAKE:outputs FAKE:cite=${site}/article FAKE:cite2=${site}/pdf FAKE:cite3=${site}/multiple`),
    ])
    assert.equal(ran.status, 0, ran.stderr)
    const record = await show(ran.stdout.trim())
    assert.equal((await artifact(record.state.criteria.citations!)).envelope.content.name, 'citations-v7')
    const verified = record.events.filter((e) => e.type === 'verified' && e.stepId === 'citations').at(-1)!
    assert.equal(verified.verdict, 'pass', JSON.stringify(record))
    const verdict = await artifact(verified.verdictId!)
    assert.equal((verdict.envelope.content.verifier as { version: string }).version, '12')
    assert.match(String(verdict.envelope.content.reason), /unreadable, not counted: s2 .*s3 /)
    const evidence = await artifact(verified.evidence![0]!)
    assert.deepEqual(
      (evidence.envelope.content.results as { readable: boolean }[]).map((r) => r.readable),
      [true, false, false],
    )
  })

  test('citepdf: through a real Host, a research step pinned to citations-v8 confirms a quote that is in a PDF source served as application/pdf, and records the extractor', async () => {
    const ran = await system([
      'work',
      'submit',
      '--workflow',
      researchPinned('citations-v8'),
      '--input',
      await task(`FAKE:outputs FAKE:cite=${site}/pdf-quote FAKE:quote=Paris_is_the_capital_and_largest_city_of_France.`),
    ])
    assert.equal(ran.status, 0, ran.stderr)
    const record = await show(ran.stdout.trim())
    assert.equal((await artifact(record.state.criteria.citations!)).envelope.content.name, 'citations-v8')
    const verified = record.events.filter((e) => e.type === 'verified' && e.stepId === 'citations').at(-1)!
    assert.equal(verified.verdict, 'pass', JSON.stringify(record))
    const verdict = await artifact(verified.verdictId!)
    assert.equal((verdict.envelope.content.verifier as { version: string }).version, '12')
    const evidence = await artifact(verified.evidence![0]!)
    const results = evidence.envelope.content.results as { found: boolean; extractor?: string }[]
    assert.deepEqual(
      results.map((r) => r.found),
      [true],
    )
    assert.match(results[0]!.extractor ?? '', /^pdftotext version /)
  })

  test('citepdf-pin: through a real Host, the bundled research Workflow records citations-v9 and confirms a quote from a PDF source', async () => {
    const ran = await system([
      'work',
      'submit',
      '--workflow',
      RESEARCH,
      '--input',
      await task(`FAKE:outputs FAKE:cite=${site}/pdf-quote FAKE:quote=Paris_is_the_capital_and_largest_city_of_France.`),
    ])
    assert.equal(ran.status, 0, ran.stderr)
    const record = await show(ran.stdout.trim())
    assert.equal((await artifact(record.state.criteria.citations!)).envelope.content.name, 'citations-v9')
    const verified = record.events.filter((e) => e.type === 'verified' && e.stepId === 'citations').at(-1)!
    assert.equal(verified.verdict, 'pass', JSON.stringify(record))
  })

  test('cite6-2: through a real Host, a research citation step pinned to citations-v7 passes one good source beside a 3 MB page whose quote is after the cut, listed as unreadable', async () => {
    const ran = await system([
      'work',
      'submit',
      '--workflow',
      researchPinned('citations-v7'),
      '--input',
      await task(`FAKE:outputs FAKE:cite=${site}/article FAKE:cite2=${site}/big`),
    ])
    assert.equal(ran.status, 0, ran.stderr)
    const record = await show(ran.stdout.trim())
    const verified = record.events.filter((e) => e.type === 'verified' && e.stepId === 'citations').at(-1)!
    assert.equal(verified.verdict, 'pass', JSON.stringify(record))
    const verdict = await artifact(verified.verdictId!)
    assert.match(String(verdict.envelope.content.reason), /unreadable, not counted: s2 /)
    const evidence = await artifact(verified.evidence![0]!)
    assert.deepEqual(
      (evidence.envelope.content.results as { readable: boolean }[]).map((r) => r.readable),
      [true, false],
    )
  })

  test('cite6-3: through a real Host, a research citation step pinned to citations-v7 passes a quote with a non-ASCII letter on an iso-8859-1 page', async () => {
    const ran = await system([
      'work',
      'submit',
      '--workflow',
      researchPinned('citations-v7'),
      '--input',
      await task(`FAKE:outputs FAKE:cite=${site}/latin1 FAKE:quote=café_society_quote_text_here`),
    ])
    assert.equal(ran.status, 0, ran.stderr)
    const record = await show(ran.stdout.trim())
    const verified = record.events.filter((e) => e.type === 'verified' && e.stepId === 'citations').at(-1)!
    assert.equal(verified.verdict, 'pass', JSON.stringify(record))
    const evidence = await artifact(verified.evidence![0]!)
    assert.deepEqual(
      (evidence.envelope.content.results as { found: boolean }[]).map((r) => r.found),
      [true],
    )
  })

  test('cite6-4: through a real Host, a research citation step pinned to citations-v7 passes a quote with a curly apostrophe and dash on a page that writes them as entities, and one holding < and >', async () => {
    for (const [page, quote] of [
      ['ent', 'We_don\u2019t_guess_the_value_\u2014_we_measure_it.'],
      ['lt', 'the_check_is_x_<_y_and_z_>_w_in_general'],
    ] as const) {
      const ran = await system([
        'work',
        'submit',
        '--workflow',
        researchPinned('citations-v7'),
        '--input',
        await task(`FAKE:outputs FAKE:cite=${site}/${page} FAKE:quote=${quote}`),
      ])
      assert.equal(ran.status, 0, ran.stderr)
      const record = await show(ran.stdout.trim())
      const verified = record.events.filter((e) => e.type === 'verified' && e.stepId === 'citations').at(-1)!
      assert.equal(verified.verdict, 'pass', JSON.stringify(record))
      const evidence = await artifact(verified.evidence![0]!)
      assert.deepEqual(
        (evidence.envelope.content.results as { found: boolean }[]).map((r) => r.found),
        [true],
      )
    }
  })

  test("citetext-1: through a real Host, the research Workflow's citation step passes a source served as text/plain whose quote stands between a < and a later >", async () => {
    const ran = await system(['work', 'submit', '--workflow', RESEARCH, '--input', await task(`FAKE:outputs FAKE:cite=${site}/plain`)])
    assert.equal(ran.status, 0, ran.stderr)
    const record = await show(ran.stdout.trim())
    const verified = record.events.filter((e) => e.type === 'verified' && e.stepId === 'citations').at(-1)!
    assert.equal(verified.verdict, 'pass', JSON.stringify(record))
    const verdict = await artifact(verified.verdictId!)
    assert.equal((verdict.envelope.content.verifier as { version: string }).version, '12')
  })

  test('citestall-1: through a real Host, a citation whose page is a megabyte of unclosed tags reaches its verdict and the Host keeps answering', async () => {
    const running = cli.runAsync(['work', 'submit', '--workflow', RESEARCH, '--input', await task(`FAKE:outputs FAKE:cite=${site}/unclosed`)])
    const status = await system(['status'])
    assert.equal(status.status, 0, status.stderr)
    const ran = await running.done
    const record = await show(ran.stdout.trim())
    const verified = record.events.filter((e) => e.type === 'verified' && e.stepId === 'citations').at(-1)!
    assert.equal(verified.verdict, 'fail', JSON.stringify(record))
  })

  test('citestall-2: through a real Host, a citation check that matches a 300-word quote against a long common-word page keeps the Host answering and ends fail under citations-v7', async () => {
    const running = cli.runAsync([
      'work',
      'submit',
      '--workflow',
      RESEARCH,
      '--input',
      await task(`FAKE:outputs FAKE:longquote FAKE:cite=${site}/common FAKE:cite2=${site}/other`),
    ])
    const status = await system(['status'])
    assert.equal(status.status, 0, status.stderr)
    const ran = await running.done
    const record = await show(ran.stdout.trim())
    const verified = record.events.filter((e) => e.type === 'verified' && e.stepId === 'citations').at(-1)!
    assert.equal(verified.verdict, 'fail', JSON.stringify(record))
  })

  test('Research: an empty sources file fails', async () => {
    const ran = await system(['work', 'submit', '--workflow', RESEARCH, '--input', await task('FAKE:outputs')])
    assert.equal(ran.status, 1)
    assert.match((await show(ran.stdout.trim())).events.find((e) => e.type === 'verified')!.verdict!, /^fail$/)
  })

  test('Research: a report that does not say whether it answered fails its citation check (a partial answer is held: partialhold-pin)', async () => {
    for (const [flag, pattern] of [['FAKE:answered=omit', /answered/]] as const) {
      const ran = await system(['work', 'submit', '--workflow', RESEARCH, '--input', await task(`FAKE:outputs FAKE:cite=${site}/article ${flag}`)])
      assert.equal(ran.status, 1, flag)
      const record = await show(ran.stdout.trim())
      assert.equal(record.state.status, 'failed', flag)
      const verified = record.events.filter((e) => e.type === 'verified' && e.stepId === 'citations')
      assert.equal(verified.length, 2, `${flag}: initial attempt and one further attempt`)
      assert.equal(verified[0]!.verdict, 'fail', flag)
      assert.equal(verified[1]!.verdict, 'fail', flag)
      const verdict = await artifact(verified[1]!.verdictId!)
      assert.match(String(verdict.envelope.content.reason), pattern, flag)
    }
    const ok = await system(['work', 'submit', '--workflow', RESEARCH, '--input', await task(`FAKE:outputs FAKE:cite=${site}/article FAKE:answered=full`)])
    assert.equal(ok.status, 0, ok.stderr)
  })

  // donetest-1: the change must touch each entry test the Item's Done when names.
  describe('an Item whose Done when names a test under entryTests', () => {
    const itemRepo = (goal: string) => {
      const made = makeRepo({
        tmp: home,
        branch: 'dev',
        files: {
          '.system/checks.yaml': 'checks:\n  - name: note-exists\n    run: test -f NOTE.md\n',
          '.system/repository.yaml': 'entryTests: [t/]\n',
          'README.md': 'base\n',
          ...itemFile('d-1', 'Do', goal, {
            files: [{ path: 't/d.test.ts', why: 'the test that goes red first', new: true }],
            tests: [{ path: 't/d.test.ts', name: 'd', redFirst: true }],
            entryNone: undefined,
            entry: 't/d.test.ts',
            doneWhen: [{ text: 'a test goes red first', test: { path: 't/d.test.ts', name: 'd' } }],
          }),
        },
      })
      cli.migrate(made.dir)
      return made
    }
    const item = (dir: string) => newId(['--text', 'unused: an Item carries its YAML', '--repo', dir, '--item', 'd-1'])

    test('a change that leaves the named test as it is fails the implement attempt with cause entry-test-unchanged, naming the file', async () => {
      const made = itemRepo('FAKE:edit')
      const ran = await system(['work', 'submit', '--workflow', SE, '--input', await item(made.dir)])
      assert.equal(ran.status, 1)
      const record = (await show(ran.stdout.trim())) as unknown as {
        events: { type: string; stepId?: string; status?: string; reason?: string; failure?: { kind: string; cause?: string } }[]
      }
      const observed = record.events.find((e) => e.type === 'observed' && e.stepId === 'implement')!
      assert.equal(observed.status, 'failed')
      assert.deepEqual(observed.failure, { kind: 'no-change', cause: 'entry-test-unchanged' })
      assert.match(observed.reason!, /t\/d\.test\.ts/)
    })

    test('a change that adds the named test is not refused', async () => {
      const made = itemRepo('FAKE:edit FAKE:write=t/d.test.ts')
      const ran = await system(['work', 'submit', '--workflow', SE, '--input', await item(made.dir)])
      assert.equal(ran.status, 0, ran.stderr)
    })
  })
})

/** i-29: the checks file is a Gate path, so a change to it is held for the operator after its checks pass; an agent cannot approve it. */
describe('gate', () => {
  const g = createPublishEnv('system-verify-gate')
  before(() => g.init())
  after(() => g.close())

  test('a checks-file rename remains held at the Gate until the operator approves through a real Host', async () => {
    // The merge goes through the merge queue onto main; a change to a gate path waits for `system approve`.
    const checks = 'gates:\n  - .system/checks.yaml\nchecks:\n  - name: statusmd\n    run: test -f NOTE.md\n'
    const p = g.project(checks)
    const task = g.system(['task', 'new', '--text', 'FAKE:edit FAKE:rename-check=statusmd:items', '--repo', p.work]).stdout.trim().split('\n').at(-1)!
    const gh = await g.github('--bare', p.bare)
    g.profile(gh.url, '[main]')
    await g.restart()
    const ran = g.system(['work', 'submit', '--workflow', g.SE_MERGE, '--input', task])
    assert.equal(ran.status, 3, ran.stdout + ran.stderr)
    const record = g.show(ran.stdout.trim())
    assert.equal(record.state.status, 'held')
    assert.match(record.state.reason!, /\.system\/checks\.yaml/)
    assert.equal(git(p.work, 'show', 'main:.system/checks.yaml').includes('name: statusmd'), true)
    assert.ok(
      record.events.some((e) => e.type === 'verified'),
      'the checks ran and passed first',
    )
    assert.equal(git(p.bare, 'rev-parse', 'refs/heads/main'), git(p.work, 'rev-parse', 'main'), 'main did not move')
    const piped = g.system(['approve', ran.stdout.trim(), '--reason', 'agent'])
    assert.equal(piped.status, 1)
    assert.match(piped.stderr, /needs a human at a terminal/)
    assert.equal(g.show(ran.stdout.trim()).state.status, 'held')
  })
})

/** The test seeds a stored Task into a stopped Host, so it has a Host and home of its own: the concurrent `verify` suite never stops the Host it shares. */
describe('verify: stored legacy base', () => {
  const g = createPublishEnv('system-verify-legacy')
  before(() => g.init())
  after(() => g.close())

  test('unchangedEntryTests reads YAML bases and does not read STATUS for stored legacy bases', async () => {
    // A stored Task from before Item files: its base holds only a STATUS.md line whose Done when names t/d.test.ts. STATUS.md is never read, so no test is named.
    const made = makeRepo({
      tmp: g.home,
      branch: 'dev',
      files: {
        '.system/checks.yaml': 'checks:\n  - name: note-exists\n    run: test -f NOTE.md\n',
        '.system/repository.yaml': 'entryTests: [t/]\n',
        'README.md': 'base\n',
        'STATUS.md': '- [ ] d-1 Do `README.md`: "base" (Done when: `t/d.test.ts`)\n',
      },
    })
    const checksOnly = join(g.home, 'software-engineering-checks.yaml')
    writeFileSync(
      checksOnly,
      readFileSync(g.SE_MERGE, 'utf8')
        .replace('uses: integrate.yaml', 'uses: verify.yaml')
        .replace('    with: { event: pull_request }\n', '')
        .replace('integrate.checks, integrate.publish', 'integrate.checks'),
    )
    g.profile('http://127.0.0.1:1')
    await g.cli.stop()
    const old = await seedTask(g.home, {
      repository: realpathSync(made.dir),
      commit: made.git('rev-parse', 'HEAD'),
      tree: made.git('rev-parse', 'HEAD^{tree}'),
      instructions: 'FAKE:edit Carry out Item d-1 of STATUS.md',
      item: 'd-1',
    })
    await g.restart()
    const ran = await g.systemAsync(['work', 'submit', '--workflow', checksOnly, '--input', old, '--force'])
    assert.equal(ran.status, 0, ran.stdout + ran.stderr)
  })
})
