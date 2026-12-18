/**
 * Item smoke-1: `system items carry --schedule <file>` through a real Host with the `fakes` row: a Pass from a
 * Schedule file sends one notifier line, `--check` on the healthy path is silent (exit 0), and a Pass that only skips
 * sends nothing (exit 0).
 */
import assert from 'node:assert/strict'
import { spawn, type ChildProcess } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import { stringify } from 'yaml'
import { hostClient, openCurrent } from '@system/host-protocol/client'
import { fakeAgent, systemCli } from '../support/cli.ts'
import { withFakes } from '../support/fakes.ts'
import { gitIn } from '../support/repo.ts'
import { commitAndMigrate } from '../support/smoke-items.ts'

const cli = systemCli('system-schedule-carry', { SYSTEM_OPERATOR_ID: 'tester' })
const home = cli.home
const patch = join(home, 'profiles', 'system', 'cordis.patch.yml')
const log = join(home, 'fake-calls.log')
const sent = join(home, 'notified.log')
// One real-runtime Account that can start (a stub command and a stored token), so `--check` sees an Account that is free.
const ACCOUNTS = `- id: runtime-cli
  config:
    $patch: replace
    accounts:
      - ref: claude-code/1
        runtime: claude-code
        capabilities: [develop.implement]
        command: ${fakeAgent}
        tokenRef: CLAUDE_CODE_OAUTH_TOKEN
`
const FAKES_ON =
  ACCOUNTS +
  withFakes({
    workers: ['repo.write', 'develop.implement', 'tier.standard'],
    verifiers: ['code.required-checks'],
    effects: ['git.publish'],
  })
const notifier = { SYSTEM_SCHEDULE_NOTIFY_COMMAND: `printf '%s\\n' "$1" >> ${sent}` }
const system = (args: string[], env: Record<string, string> = {}) => cli.run(args, { env: { ...notifier, ...env } })
const lines = (file: string) => (existsSync(file) ? readFileSync(file, 'utf8').trim().split('\n').filter(Boolean) : [])

async function repository(name: string, id: string, title: string): Promise<string> {
  const dir = mkdtempSync(join(home, `${name}-`))
  const git = (...args: string[]) => gitIn(dir, args)
  git('init', '--quiet', '-b', 'dev')
  writeFileSync(join(dir, 'README.md'), 'Aim: smoke test\n')
  mkdirSync(join(dir, '.system', 'items'), { recursive: true })
  writeFileSync(
    join(dir, '.system', 'items', `${id}.yaml`),
    stringify({
      id,
      title,
      goal: `Carry out ${id}`,
      anchors: [{ path: 'README.md', excerpt: 'Aim:' }],
      files: [{ path: 'README.md', why: 'smoke test' }],
      tests: [{ path: `tests/${id}.test.ts`, name: id }],
      entryNone: 'smoke test',
      doneWhen: [{ text: 'it passes' }],
    }),
  )
  mkdirSync(join(dir, 'workflows'), { recursive: true })
  await commitAndMigrate(cli, dir)
  return dir
}

const schedule = (name: string, repo: string) => {
  const file = join(home, `${name}.yaml`)
  writeFileSync(file, `kind: items\nrepositories: [${repo}]\nat: daily\n`)
  return file
}

before(async () => {
  assert.equal(cli.run(['init']).status, 0)
  writeFileSync(patch, FAKES_ON)
  await cli.start()
  assert.equal(cli.run(['credentials', 'set', 'CLAUDE_CODE_OAUTH_TOKEN'], { input: 'fake-token\n', terminal: true }).status, 0)
  await cli.start({ env: { SYSTEM_FAKE_LOG: log } })
})

after(async () => {
  await cli.stop()
  rmSync(home, { recursive: true, force: true })
})

test("split-8: the Pass code is @system/schedule's, not the thin client's", () => {
  const lib = (name: string, file: string) => existsSync(join(import.meta.dirname, '..', '..', name, 'lib', file))
  assert.ok(lib('schedule', 'pass.js') && lib('schedule', 'carry.js') && lib('schedule', 'schedule.js'))
  assert.ok(!lib('cli', 'pass.js') && !lib('cli', 'carry.js') && !lib('cli', 'schedule.js'))
})

test('smoke-1: a Pass from a Schedule file reports a stub Worker success without merge once', async () => {
  const repo = await repository('pass', 's-1', 'Ready item')
  rmSync(log, { force: true })
  rmSync(sent, { force: true })
  const res = system(['items', 'carry', '--schedule', schedule('pass', repo)])
  // The stub Work succeeds without merging, which does not make this Pass successful.
  assert.equal(res.status, 1, res.stderr)
  const reportId = res.stdout.trim()
  assert.match(reportId, /^sha256:[0-9a-f]{64}$/, res.stderr)
  assert.deepEqual(
    lines(log).map((l) => l.split(' ')[1]),
    ['implement'],
  )
  const sentLines = lines(sent)
  assert.equal(sentLines.length, 1)
  assert.match(sentLines[0]!, /^\d{4}-\d\d-\d\d /)
  assert.equal(sentLines[0]!.slice(11), `${repo.split('/').pop()}: merged 0, held 0, failed 0, skipped 0, succeeded without merge 1, report ${reportId}`)
})

test('smoke-1: --check on the healthy path is silent and exits 0', async () => {
  const repo = await repository('healthy', 'h-1', 'Ready item')
  rmSync(sent, { force: true })
  const res = system(['items', 'carry', '--schedule', schedule('healthy', repo), '--check'])
  assert.deepEqual({ status: res.status, stdout: res.stdout, stderr: res.stderr }, { status: 0, stdout: '', stderr: '' })
  assert.deepEqual(lines(sent), [])
})

test('smoke-1: a Pass that only skips exits 0 and sends nothing', async () => {
  // An Item with two failed Works is skipped by the next Pass; the stub Worker fails its implement step.
  await cli.start({ env: { SYSTEM_FAKE_LOG: log, SYSTEM_FAKE_FAIL: 'implement' } })
  const repo = await repository('skip', 'k-1', 'Always fails')
  const file = schedule('skip', repo)
  let res = system(['items', 'carry', '--schedule', file])
  for (let i = 0; i < 3 && !/skipping k-1/.test(res.stderr); i += 1) res = system(['items', 'carry', '--schedule', file])
  assert.match(res.stderr, /skipping k-1: Item k-1 already has \d+ failed Works/)
  rmSync(log, { force: true })
  rmSync(sent, { force: true })
  res = system(['items', 'carry', '--schedule', file])
  assert.equal(res.status, 0, res.stderr)
  assert.match(res.stderr, /skipping k-1/)
  assert.deepEqual(lines(sent), [])
  assert.deepEqual(lines(log), [])
})

test('a Schedule file whose name has a space is refused before any Task is stored, on a Pass and on --check', async () => {
  const repo = await repository('spaced', 'sp-1', 'Ready item')
  const file = schedule('my sched', repo)
  for (const check of [false, true]) {
    rmSync(log, { force: true })
    rmSync(sent, { force: true })
    const res = system(['items', 'carry', '--schedule', file, ...(check ? ['--check'] : [])])
    assert.equal(res.status, 1, JSON.stringify(res))
    assert.match(res.stderr, /my sched\.yaml/)
    assert.match(res.stderr, /letters, digits/)
    assert.equal(res.stdout, '')
    const sentLines = lines(sent)
    assert.equal(sentLines.length, 1)
    assert.match(sentLines[0]!, check ? /my sched: check failed: / : /my sched: pass failed, cause: /)
    assert.deepEqual(lines(log), [])
    const status = JSON.parse(system(['status', '--repo', repo, '--item', 'sp-1', '--json']).stdout) as { items: { state: string; claimedBy?: string }[] }
    assert.deepEqual(
      status.items.map((i) => [i.state, i.claimedBy]),
      [['todo', undefined]],
    )
    const works = JSON.parse(system(['work', 'list', '--json']).stdout) as { item?: string }[]
    assert.equal(works.filter((w) => w.item === 'sp-1').length, 0)
  }
})

test('--check on a Schedule that names a repository twice counts its Ready Items once', async () => {
  // No Account is free (none is registered), so the check fails and its notifier line says what it counted.
  writeFileSync(patch, ACCOUNTS.replace('tokenRef: CLAUDE_CODE_OAUTH_TOKEN', 'tokenRef: UNSET_TOKEN'))
  await cli.start({ env: { SYSTEM_FAKE_LOG: log } })
  try {
    const repo = await repository('twice', 't-1', 'Ready item')
    const file = join(home, 'twice.yaml')
    writeFileSync(file, `kind: items\nrepositories: [${repo}, ${repo}]\nat: daily\n`)
    rmSync(sent, { force: true })
    const res = system(['items', 'carry', '--schedule', file, '--check'])
    assert.equal(res.status, 1, JSON.stringify(res))
    assert.equal(res.stderr.match(/no free Account/g)?.length, 1, res.stderr)
    const [line] = lines(sent)
    assert.match(line!, /ready 1$/)
    assert.equal(line!.split(repo.split('/').pop()!).length - 1, 1, line)
  } finally {
    writeFileSync(patch, FAKES_ON)
    await cli.start({ env: { SYSTEM_FAKE_LOG: log } })
  }
})

test('a Pass whose first Item cannot be resubmitted records it failed and still carries the second Item', { timeout: 180_000 }, async () => {
  const hold = join(home, 'resubmit-hold')
  rmSync(hold, { force: true })
  // The first implement run fails once; every run waits for the hold file first.
  await cli.start({
    env: { SYSTEM_FAKE_LOG: log, SYSTEM_FAKE_HOLD_AT: 'implement', SYSTEM_FAKE_HOLD_FILE: hold, SYSTEM_FAKE_FAIL: 'implement', SYSTEM_FAKE_FAIL_TIMES: '1' },
  })
  const repo = await repository('resubmit', 'm-2', 'Second item')
  const git = (...args: string[]) => gitIn(repo, args)
  writeFileSync(join(repo, 'one.txt'), 'Anchor: here\n')
  git('add', '.')
  git('commit', '--quiet', '-m', 'add one.txt')
  const host = hostClient({ open: (who, opts) => openCurrent(home, who, opts), err: () => undefined })
  const first = (await host.call('item.new', {
    repository: repo,
    item: {
      id: 'm-1',
      title: 'First item',
      goal: 'Carry out m-1',
      anchors: [{ path: 'one.txt', excerpt: 'Anchor:' }],
      files: [{ path: 'README.md', why: 'smoke test' }],
      tests: [{ path: 'tests/m-1.test.ts', name: 'm-1' }],
      entryNone: 'smoke test',
      doneWhen: [{ text: 'it passes' }],
    } as never,
  })) as unknown as { artifact: string }
  await host.call('artifact.confirm', { subject: first.artifact, note: 'a fixture Item' })
  rmSync(log, { force: true })
  rmSync(sent, { force: true })
  const run = cli.runAsync(['items', 'carry', '--schedule', schedule('resubmit', repo)], { env: notifier })
  for (let i = 0; i < 600 && lines(log).length === 0; i += 1) await new Promise((done) => setTimeout(done, 100))
  assert.equal(lines(log).length, 1, run.stderr())
  // The first Work's Anchor goes away while it waits, so the Host refuses the retry's submit.
  writeFileSync(join(repo, 'one.txt'), 'gone\n')
  git('commit', '--quiet', '-am', 'drop the anchor')
  writeFileSync(hold, '')
  const ran = await run.done
  assert.match(ran.stderr, /m-1 failed:/)
  assert.doesNotMatch(ran.stderr, /m-2 failed:/)
  // The stub Worker's Work ends `succeeded`, which the Pass counts apart from merged; what matters is that m-2 ran to its end.
  const report = cli.run(['artifact', 'cat', ran.stdout.trim()]).stdout
  assert.match(report, /\| m-1 \|[^\n]*\| work:[0-9a-f-]+ \| failed \|/)
  assert.match(report, /\| m-2 \|[^\n]*\| work:[0-9a-f-]+ \| succeeded \|/)
  assert.match(report, /- m-1: Item m-1 needs Anchors/)
  assert.equal(lines(sent).length, 1, ran.stderr)
})

test('a Pass whose submit is refused leaves the Item unclaimed', { timeout: 180_000 }, async () => {
  await cli.start({ env: { SYSTEM_FAKE_LOG: log } })
  const repo = await repository('refused', 'r-1', 'Refused submit')
  // task.new accepts the Item, but work.submit refuses a Workflow whose verifier no plugin provides, after the Pass took the Claim.
  writeFileSync(
    join(repo, 'workflows', 'develop.yaml'),
    stringify({
      schema: 'system.workflow/v1',
      id: 'develop',
      version: 1,
      steps: [
        { id: 'implement', capabilities: ['repo.write', 'develop.implement', 'tier.standard'], inputs: { task: '$work.input' }, outputs: ['change'] },
        { id: 'check', dependsOn: ['implement'], verify: { capability: 'no.such.verifier', subject: '$steps.implement.change', criteria: 'x-v1' } },
      ],
    }),
  )
  gitIn(repo, ['add', '.'])
  gitIn(repo, ['commit', '--quiet', '-m', 'workflow nobody can verify'])
  const ran = system(['items', 'carry', '--schedule', schedule('refused', repo)])
  assert.match(ran.stderr, /r-1 failed:/, ran.stderr)
  const status = JSON.parse(cli.run(['status', '--json', '--repo', repo, '--item', 'r-1']).stdout) as {
    items: { id: string; state: string; claimedBy?: string }[]
  }
  const item = status.items.find((i) => i.id === 'r-1')!
  assert.equal(item.claimedBy, undefined)
  assert.equal(item.state, 'todo')
})

test('a Pass started while the Host drives a running Work with only its admission event waits for it and does not ask to run it', {
  timeout: 180_000,
}, async () => {
  const hold = join(home, 'drive-hold')
  rmSync(hold, { force: true })
  rmSync(log, { force: true })
  await cli.start({ env: { SYSTEM_FAKE_LOG: log, SYSTEM_FAKE_HOLD_AT: 'implement', SYSTEM_FAKE_HOLD_FILE: hold } })
  const workflow = join(import.meta.dirname, '..', '..', 'workflows', 'develop.yaml')
  const submit = (repo: string, item: string) => {
    const task = cli
      .run(['task', 'new', '--text', `Carry out ${item}`, '--repo', repo, '--item', item])
      .stdout.trim()
      .split('\n')
      .at(-1)!
    return cli.runAsync(['work', 'submit', '--workflow', workflow, '--input', task])
  }
  // The only Account is busy on a held Worker, so the second Work waits for a slot with just its admission event.
  const busy = submit(await repository('drive-busy', 'd-0', 'Holds the Account'), 'd-0')
  for (let i = 0; i < 600 && lines(log).length === 0; i += 1) await new Promise((done) => setTimeout(done, 100))
  assert.equal(lines(log).length, 1, busy.stderr())
  const repo = await repository('drive', 'd-1', 'Driven by the Host')
  const waiting = submit(repo, 'd-1')
  let work = ''
  for (let i = 0; i < 600 && !work; i += 1) {
    await new Promise((done) => setTimeout(done, 100))
    const status = JSON.parse(cli.run(['status', '--json', '--repo', repo, '--item', 'd-1']).stdout) as { items: { id: string; workId?: string }[] }
    work = status.items.find((i) => i.id === 'd-1')?.workId ?? ''
  }
  assert.ok(work, waiting.stderr())
  const run = cli.runAsync(['items', 'carry', '--repo', repo], { env: notifier })
  await new Promise((done) => setTimeout(done, 2000))
  writeFileSync(hold, '')
  const ran = await run.done
  assert.doesNotMatch(ran.stderr, /already being run/)
  assert.doesNotMatch(ran.stderr, /d-1 failed/)
  // The stub Worker's Work ends `succeeded`, never merged, so the Pass exits 1 as for any such Work; what matters is that it followed d-1 to its end.
  const report = cli.run(['artifact', 'cat', ran.stdout.trim()]).stdout
  assert.match(report, /\| d-1 \|[^\n]*\| work:[0-9a-f-]+ \| succeeded \|/, ran.stderr)
  await busy.done
  await waiting.done
})

/** Another process that holds the Pass lock of `repos` (as a running Pass does) until it is killed. */
async function holdLock(repos: string[]): Promise<ChildProcess> {
  const lockUrl = new URL('../../schedule/src/lock.ts', import.meta.url).href
  const child = spawn(
    process.execPath,
    [
      '-e',
      `import(${JSON.stringify(lockUrl)}).then(async ({ acquirePassLock }) => { const l = await acquirePassLock(${JSON.stringify(home)}, ${JSON.stringify(repos)}); if (l.busy.length) process.exit(2); process.stdout.write('locked\\n'); setInterval(() => {}, 60000); })`,
    ],
    { stdio: ['ignore', 'pipe', 'pipe'] },
  )
  await new Promise<void>((resolve, reject) => {
    let out = ''
    child.stdout!.on('data', (chunk) => {
      out += chunk.toString()
      if (out.includes('locked')) resolve()
    })
    child.once('exit', (code) => reject(new Error(`holder exited early: ${code}`)))
  })
  return child
}

const killed = (child: ChildProcess) =>
  new Promise<void>((done) => (child.exitCode !== null ? done() : (child.once('exit', () => done()), child.kill('SIGKILL'))))

test('a Pass over two repositories, one of them held by another Pass, carries the free one and names the held one', { timeout: 180_000 }, async () => {
  await cli.start({ env: { SYSTEM_FAKE_LOG: log } })
  const held = await repository('lock-held', 'l-1', 'Held repository')
  const free = await repository('lock-free', 'l-2', 'Free repository')
  const holder = await holdLock([held])
  try {
    rmSync(log, { force: true })
    const res = system(['items', 'carry', '--repo', held, '--repo', free])
    // The stub Worker's Work ends `succeeded`, never merged, so the Pass exits 1 for the carried repository alone.
    assert.equal(res.status, 1, res.stderr)
    assert.ok(res.stderr.includes(`another pass is already running for ${held}`), res.stderr)
    assert.ok(!res.stderr.includes(`running for ${free}`), res.stderr)
    assert.match(res.stdout.trim(), /^sha256:[0-9a-f]{64}$/, res.stderr)
    assert.equal(lines(log).length, 1)
    const state = (repo: string, id: string) =>
      (JSON.parse(system(['status', '--repo', repo, '--item', id, '--json']).stdout) as { items: { state: string; claimedBy?: string }[] }).items[0]!
    assert.equal(state(held, 'l-1').state, 'todo')
    assert.equal(state(held, 'l-1').claimedBy, undefined)
    // The Item of the free repository got its Work; the held one got none.
    const works = JSON.parse(system(['work', 'list', '--json']).stdout) as { item?: string }[]
    assert.equal(works.filter((w) => w.item === 'l-2').length, 1)
    assert.equal(works.filter((w) => w.item === 'l-1').length, 0)
  } finally {
    await killed(holder)
  }
})

test('a Pass whose repositories are all held by another Pass carries nothing and exits 0', async () => {
  const a = await repository('lock-all-a', 'la-1', 'Held A')
  const b = await repository('lock-all-b', 'lb-1', 'Held B')
  const holder = await holdLock([a, b])
  try {
    rmSync(log, { force: true })
    rmSync(sent, { force: true })
    const res = system(['items', 'carry', '--repo', a, '--repo', b])
    assert.equal(res.status, 0, res.stderr)
    assert.ok(res.stderr.includes(`another pass is already running for ${a}`), res.stderr)
    assert.ok(res.stderr.includes(`another pass is already running for ${b}`), res.stderr)
    assert.equal(res.stdout, '')
    assert.deepEqual(lines(log), [])
    assert.deepEqual(lines(sent), [])
  } finally {
    await killed(holder)
  }
})

test("carrying one Item while another process holds its repository's lock claims nothing and says another pass is running", async () => {
  const repo = await repository('carry-one-held', 'c-1', 'Held for carry one')
  const holder = await holdLock([repo])
  try {
    rmSync(log, { force: true })
    const res = system(['items', 'carry', 'c-1', '--repo', repo])
    assert.equal(res.status, 0, res.stderr)
    assert.ok(res.stderr.includes(`another pass is already running for ${repo}`), res.stderr)
    assert.equal(res.stdout, '')
    assert.deepEqual(lines(log), [])
    const items = (JSON.parse(system(['status', '--repo', repo, '--item', 'c-1', '--json']).stdout) as { items: { state: string; claimedBy?: string }[] }).items
    assert.equal(items[0]!.state, 'todo')
    assert.equal(items[0]!.claimedBy, undefined)
    const works = JSON.parse(system(['work', 'list', '--json']).stdout) as { item?: string }[]
    assert.equal(works.filter((w) => w.item === 'c-1').length, 0)
  } finally {
    await killed(holder)
  }
})

test('carrying one Item with the lock free carries it and releases the lock', { timeout: 180_000 }, async () => {
  await cli.start({ env: { SYSTEM_FAKE_LOG: log } })
  const repo = await repository('carry-one-free', 'c-2', 'Free for carry one')
  const res = system(['items', 'carry', 'c-2', '--repo', repo])
  assert.equal(res.status, 1, res.stderr)
  assert.doesNotMatch(res.stderr, /another pass is already running/)
  assert.equal((JSON.parse(res.stdout) as { item: string }).item, 'c-2')
  // The lock is released: a holder can take it now.
  const holder = await holdLock([repo])
  await killed(holder)
})
