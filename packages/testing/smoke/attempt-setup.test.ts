/**
 * i-135 (RES-0054 option 1) through a real Host: the base's setup checks run on the Attempt's worktree before the Worker starts.
 */
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'
import { after, before, test } from 'node:test'
import { fakeAgent, repo, systemCli } from '../support/cli.ts'
import { git } from '../support/repo.ts'

const cli = systemCli('system-attempt-setup')
const home = cli.home
const system = (args: string[]) => cli.runAsync(args).done
const seen = join(home, 'seen.log')
const wrapper = join(home, 'wrapper-agent.mjs')
let lastRepo = ''

before(async () => {
  assert.equal((await system(['init'])).status, 0)
  // The Worker's command: records what its working directory holds when it starts, then is the fake agent.
  writeFileSync(
    wrapper,
    `#!/usr/bin/env node
import { appendFileSync, existsSync, readFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { chmodSync, mkdirSync, writeFileSync } from 'node:fs'
const args = process.argv.slice(2)
if (args.join(' ').includes('You are a Worker')) appendFileSync(${JSON.stringify(seen)}, existsSync('SETUP.txt') ? readFileSync('SETUP.txt', 'utf8') : 'absent\\n')
if (args.join(' ').includes('You are a Worker') && args.join(' ').includes('READONLY-HOME')) {
  // What \`go build\` leaves in its HOME: a module cache of read-only directories.
  const mod = process.env.HOME + '/go/pkg/mod'
  mkdirSync(mod, { recursive: true })
  writeFileSync(mod + '/f', 'x')
  chmodSync(mod, 0o555)
}
process.exit(spawnSync(${JSON.stringify(fakeAgent)}, args, { stdio: 'inherit' }).status ?? 1)
`,
    { mode: 0o755 },
  )
  writeFileSync(
    join(home, 'profiles', 'system', 'cordis.patch.yml'),
    `- id: runtime-cli
  config:
    $patch: replace
    accounts:
      - ref: claude-code/1
        runtime: claude-code
        capabilities: [repo.write, develop.implement, tier.standard, research, web.search]
        command: ${wrapper}
        tokenRef: CLAUDE_CODE_OAUTH_TOKEN
        models: { standard: sonnet }
`,
  )
  await cli.start()
  const set = cli.run(['credentials', 'set', 'CLAUDE_CODE_OAUTH_TOKEN'], { input: 'fake\n', terminal: true })
  assert.equal(set.status, 0, set.stderr)
  await cli.start()
})

after(async () => {
  await cli.stop()
  rmSync(home, { recursive: true, force: true })
})

async function start(checks: string, text = 'FAKE:edit') {
  const dir = mkdtempSync(join(home, 'repo-'))
  lastRepo = dir
  git(dir, 'init', '--quiet')
  writeFileSync(join(dir, 'README.md'), 'base\n')
  mkdirSync(join(dir, '.system'))
  writeFileSync(join(dir, '.system', 'checks.yaml'), checks)
  git(dir, 'add', '.')
  git(dir, 'commit', '--quiet', '-m', 'base')
  const task = (await system(['task', 'new', '--text', text, '--repo', dir])).stdout.trim().split('\n').at(-1)!
  const workflow = join(home, `develop-${Math.random().toString(16).slice(2)}.yaml`)
  writeFileSync(
    workflow,
    readFileSync(join(repo, 'packages', 'workflows', 'develop.yaml'), 'utf8')
      .replace('uses: integrate.yaml', 'uses: checks.yaml')
      .replace('    with: { event: pull_request }\n', '')
      .replace('integrate.checks, integrate.publish', 'integrate.checks'),
  )
  return cli.runAsync(['work', 'submit', '--workflow', workflow, '--input', task])
}
const submit = (checks: string, text?: string) => start(checks, text).then((running) => running.done)

test("a Worker starts in a worktree prepared by the base's setup checks, and a failing setup check ends the Attempt as a toolchain failure with cause setup before the Worker runs", async () => {
  await submit('checks:\n  - name: prepare\n    run: echo made > SETUP.txt\n    setup: true\n')
  assert.equal(readFileSync(seen, 'utf8'), 'made\n', 'the Worker found what the setup check made')

  rmSync(seen)
  const failed = await submit('checks:\n  - name: prepare\n    run: echo no toolchain >&2; exit 3\n    setup: true\n')
  assert.equal(existsSync(seen), false, 'the Worker never ran')
  const shown = (await system(['work', 'show', failed.stdout.trim()])).stdout
  assert.match(shown, /"kind": ?"toolchain"/)
  assert.match(shown, /"cause": ?"setup"/)
  assert.match(shown, /setup check prepare failed before the Worker started/)
})

test('work cancel during a running setup check ends the Work at once and the Worker never runs', async () => {
  rmSync(seen, { force: true })
  const running = await start('checks:\n  - name: wait\n    run: sleep 120\n    setup: true\n    timeoutSeconds: 300\n')
  let id = ''
  for (let i = 0; i < 600 && !id; i++) {
    id = running.stdout().trim().split('\n')[0]!
    if (!id) await new Promise((r) => setTimeout(r, 100))
  }
  assert.ok(id, 'the submit printed its Work ID')
  await new Promise((r) => setTimeout(r, 3_000))
  const started = Date.now()
  const cancel = cli.runAsync(['work', 'cancel', id, '--wait'])
  assert.equal((await cancel.done).status, 5, 'cancelled')
  assert.equal((await running.done).status, 5, 'cancelled')
  assert.ok(Date.now() - started < 30_000, 'ended within seconds, not after the check')
  assert.match((await system(['work', 'show', id])).stdout, /cancelled/)
  assert.equal(existsSync(seen), false, 'the Worker never ran')
})

test("a reopened Attempt runs the base commit's setup checks, not the ones its earlier change wrote into .system/checks.yaml", async () => {
  rmSync(seen, { force: true })
  // The Worker's change replaces .system/checks.yaml with a file that cannot be read, so its verify fails and the step is reopened.
  const dir = mkdtempSync(join(home, 'repo-'))
  git(dir, 'init', '--quiet')
  mkdirSync(join(dir, '.system'))
  writeFileSync(join(dir, '.system', 'checks.yaml'), 'checks:\n  - name: prepare\n    run: echo made > SETUP.txt\n    setup: true\n')
  git(dir, 'add', '.')
  git(dir, 'commit', '--quiet', '-m', 'base')
  const task = (await system(['task', 'new', '--text', 'FAKE:write=.system/checks.yaml', '--repo', dir])).stdout.trim().split('\n').at(-1)!
  const workflow = join(home, `develop-${Math.random().toString(16).slice(2)}.yaml`)
  writeFileSync(
    workflow,
    readFileSync(join(repo, 'packages', 'workflows', 'develop.yaml'), 'utf8')
      .replace('uses: integrate.yaml', 'uses: checks.yaml')
      .replace('    with: { event: pull_request }\n', '')
      .replace('integrate.checks, integrate.publish', 'integrate.checks'),
  )
  const ran = await system(['work', 'submit', '--workflow', workflow, '--input', task])
  const record = JSON.parse((await system(['work', 'show', ran.stdout.trim()])).stdout) as { events: { type: string; stepId?: string }[] }
  assert.ok(
    record.events.some((e) => e.type === 'reopened' && e.stepId === 'implement'),
    'the step was reopened',
  )
  assert.ok(!/"cause": ?"setup"/.test(JSON.stringify(record)), 'no setup failure')
  const starts = readFileSync(seen, 'utf8').trim().split('\n')
  assert.ok(starts.length >= 2, 'the Worker started again on the reopen')
  assert.ok(
    starts.every((line) => line === 'made'),
    'each start found what the base setup check made',
  )
})

test('a Worker that leaves a read-only directory in its HOME still succeeds and its attempt directory and worktree are removed', async () => {
  const attempts = join(home, 'system', 'attempts')
  try {
    const ran = await submit('checks:\n  - name: ok\n    run: "true"\n', 'READONLY-HOME FAKE:edit')
    const shown = (await system(['work', 'show', ran.stdout.trim()])).stdout
    assert.ok(!shown.includes('worker-threw'), 'no worker-threw failure')
    assert.match(shown, /"status": ?"succeeded"/)
    assert.deepEqual(existsSync(attempts) ? readdirSync(attempts) : [], [], 'no attempt directory is left')
    assert.ok(!git(lastRepo, 'worktree', 'list', '--porcelain').includes('worktree ' + attempts), 'no Attempt worktree is registered')
  } finally {
    // The fixture removes itself, whatever the code under test did: an unremoved read-only tree makes a Host's cleanup throw.
    if (existsSync(attempts)) {
      spawnSync('chmod', ['-R', 'u+w', attempts])
      for (const name of readdirSync(attempts)) rmSync(join(attempts, name), { recursive: true, force: true })
    }
  }
})

test('a Work whose input is over 16 MiB fails its step with the size error and leaves no attempt directory', async () => {
  const attempts = join(home, 'system', 'attempts')
  // The first step copies a committed 16 MiB + 1 file into its output; the second takes that blob as an input, which `prepare` refuses.
  const dir = mkdtempSync(join(home, 'repo-'))
  git(dir, 'init', '--quiet')
  writeFileSync(join(dir, 'big.bin'), Buffer.alloc(16 * 1024 * 1024 + 1, 'a'))
  git(dir, 'add', '.')
  git(dir, 'commit', '--quiet', '-m', 'base')
  const task = (await system(['task', 'new', '--text', 'FAKE:outputs FAKE:output-file=big.bin', '--repo', dir])).stdout.trim().split('\n').at(-1)!
  const workflow = join(home, 'big-input.yaml')
  writeFileSync(
    workflow,
    `schema: system.workflow/v1
id: big-input
version: 1
steps:
  - id: make
    capabilities: [research, tier.standard]
    inputs: { task: $work.input }
    outputs: [blob]
    instructions: make the blob
  - id: use
    dependsOn: [make]
    capabilities: [research, tier.standard]
    inputs: { task: $work.input, blob: $steps.make.blob }
    outputs: [report]
    instructions: use the blob
`,
  )
  const ran = await system(['work', 'submit', '--workflow', workflow, '--input', task])
  assert.equal(ran.status, 1, ran.stderr)
  const shown = (await system(['work', 'show', ran.stdout.trim().split('\n')[0]!])).stdout
  assert.match(shown, /input blob is 16777217 bytes; at most 16777216/)
  assert.deepEqual(existsSync(attempts) ? readdirSync(attempts) : [], [], 'no attempt directory is left')
})
