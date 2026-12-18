/**
 * Items wf-1 and wf-4: the bundled Workflow `maintain` (once `hygiene`) is admitted through a real Host by its new name;
 * the old name is refused, naming the new one.
 */
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { after, before, test } from 'node:test'
import { fakeAgent, systemCli } from '../support/cli.ts'
import { gitIn } from '../support/repo.ts'
import { storeHostConfig } from '../support/host-config.ts'

const cli = systemCli('system-wfnames')
const home = cli.home
const system = (args: string[]) => cli.runAsync(args).done

before(async () => {
  assert.equal((await system(['init'])).status, 0)
  writeFileSync(
    join(home, 'profiles', 'system', 'cordis.patch.yml'),
    `- id: runtime-cli
  config:
    $patch: replace
    accounts:
      - ref: claude-code/1
        runtime: claude-code
        capabilities: [repo.read, repo.write, develop.implement, critique.finding, critique.synthesis, tier.standard, tier.economy, tier.frontier]
        command: ${fakeAgent}
        tokenRef: CLAUDE_CODE_OAUTH_TOKEN
        models: { standard: sonnet, economy: haiku, frontier: opus }
        maxConcurrentAttempts: 4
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

const specOf = async (name: string) => {
  const dir = mkdtempSync(join(home, 'repo-'))
  const git = (...args: string[]) => gitIn(dir, args)
  git('init', '--quiet')
  writeFileSync(join(dir, 'README.md'), 'base\n')
  mkdirSync(join(dir, '.system'))
  storeHostConfig(cli, dir, 'checks:\n  - name: readme-exists\n    run: test -f README.md\n')
  git('add', '.')
  git('commit', '--quiet', '-m', 'base')
  const task = (await system(['task', 'new', '--text', 'tidy', '--repo', dir])).stdout.trim().split('\n').at(-1)!
  return system(['work', 'submit', '--workflow', name, '--input', task])
}

test('`--workflow maintain` admits maintain.yaml; `--workflow hygiene` is refused naming maintain', async () => {
  const fresh = await specOf('maintain')
  assert.match(fresh.stdout, /^work:/m, fresh.stderr)
  assert.doesNotMatch(fresh.stderr, /is now/)
  const old = await specOf('hygiene')
  assert.notEqual(old.status, 0, old.stdout)
  assert.doesNotMatch(old.stdout, /^work:/m)
  assert.match(old.stderr, /workflow "hygiene" is now "maintain"/)
})

test('i-5: `--workflow review` admits review.yaml; `--workflow critique` is refused naming review', async () => {
  const fresh = await specOf('review')
  assert.match(fresh.stdout, /^work:/m, fresh.stderr)
  assert.doesNotMatch(fresh.stderr, /is now/)
  const old = await specOf('critique')
  assert.notEqual(old.status, 0, old.stdout)
  assert.doesNotMatch(old.stdout, /^work:/m)
  assert.match(old.stderr, /workflow "critique" is now "review"/)
})

test('i-139: through a real Host, `--workflow review` and `--workflow maintain` are admitted with one Worker step each on tier.frontier', async () => {
  const specSteps = async (name: string) => {
    const out = await specOf(name)
    assert.match(out.stdout, /^work:/m, out.stderr)
    const shown = JSON.parse((await system(['work', 'show', out.stdout.match(/^(work:\S+)/m)![1]!])).stdout) as { state: { specId: string } }
    const spec = JSON.parse((await system(['artifact', 'show', shown.state.specId])).stdout) as { envelope: { content: { steps: Record<string, any>[] } } }
    return spec.envelope.content.steps
  }
  const workers = (steps: Record<string, any>[]) => steps.filter((s) => Array.isArray(s.capabilities))
  const summary = (steps: Record<string, any>[]) => workers(steps).map((s) => [s.id, [...s.capabilities].sort(), s.outputs])
  assert.deepEqual(summary(await specSteps('review')), [['review', ['critique.synthesis', 'repo.read', 'tier.frontier'], ['summary']]])
  const maintain = await specSteps('maintain')
  assert.deepEqual(summary(maintain), [['implement', ['develop.implement', 'repo.write', 'tier.frontier'], ['change']]])
  assert.deepEqual(
    maintain.map((s) => s.id),
    ['implement', 'integrate.checks', 'integrate.publish', 'accept'],
  )
})

test("i-7: `--workflow ship` is refused naming integrate, and a develop Work's steps are integrate.checks and integrate.publish", async () => {
  const old = await specOf('ship')
  assert.notEqual(old.status, 0, old.stdout)
  assert.doesNotMatch(old.stdout, /^work:/m)
  assert.match(old.stderr, /workflow "ship" is now "integrate"/)
  const fresh = await specOf('develop')
  assert.match(fresh.stdout, /^work:/m, fresh.stderr)
  const id = /^(work:\S+)/m.exec(fresh.stdout)![1]!
  const shown = (await system(['work', 'show', id])).stdout
  assert.match(shown, /integrate\.checks/)
  assert.match(shown, /integrate\.publish/)
  assert.doesNotMatch(shown, /ship\./)
})

test('i-8: `--workflow verify` admits verify.yaml; `--workflow checks` is refused naming verify', async () => {
  const fresh = await specOf('verify')
  assert.match(fresh.stdout, /^work:/m, fresh.stderr)
  assert.doesNotMatch(fresh.stderr, /is now/)
  const old = await specOf('checks')
  assert.notEqual(old.status, 0, old.stdout)
  assert.doesNotMatch(old.stdout, /^work:/m)
  assert.match(old.stderr, /workflow "checks" is now "verify"/)
})

test('i-10: no bundled file checks.yaml remains, and `--workflow checks` is still refused naming verify', async () => {
  const packages = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
  assert.equal(existsSync(join(packages, 'workflows', 'checks.yaml')), false)
  const old = await specOf('checks')
  assert.notEqual(old.status, 0, old.stdout)
  assert.match(old.stderr, /workflow "checks" is now "verify"/)
})
