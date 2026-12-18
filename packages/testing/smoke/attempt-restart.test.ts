/**
 * i-186 through a real Host: the Host is killed during an attempt and started again; the lost attempt's directory and worktree
 * registration are removed once the new Host has settled it and the Work has finished.
 */
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import { fakeAgent, repo, systemCli } from '../support/cli.ts'
import { git } from '../support/repo.ts'
import { storeHostConfig } from '../support/host-config.ts'

const cli = systemCli('system-attempt-restart')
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
        capabilities: [repo.write, develop.implement, tier.standard, research, web.search]
        command: ${fakeAgent}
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

const wait = async (done: () => boolean, what: string) => {
  for (let i = 0; i < 1200 && !done(); i++) await new Promise((r) => setTimeout(r, 100))
  assert.ok(done(), what)
}

test("after a Host restart during an attempt the lost attempt's directory and worktree registration are removed", async () => {
  const dir = mkdtempSync(join(home, 'repo-'))
  git(dir, 'init', '--quiet')
  writeFileSync(join(dir, 'README.md'), 'base\n')
  mkdirSync(join(dir, '.system'))
  storeHostConfig(cli, dir, 'checks:\n  - name: ok\n    run: "true"\n')
  git(dir, 'add', '.')
  git(dir, 'commit', '--quiet', '-m', 'base')
  const flag = join(home, 'hung')
  const task = (await system(['task', 'new', '--text', `FAKE:edit FAKE:hang=implement:${flag}`, '--repo', dir])).stdout.trim().split('\n').at(-1)!
  const workflow = join(home, 'develop-restart.yaml')
  writeFileSync(
    workflow,
    readFileSync(join(repo, 'packages', 'workflows', 'develop.yaml'), 'utf8')
      .replace('uses: integrate.yaml', 'uses: verify.yaml')
      .replace('    with: { event: pull_request }\n', '')
      .replace('integrate.checks, integrate.publish', 'integrate.checks'),
  )
  const running = cli.runAsync(['work', 'submit', '--workflow', workflow, '--input', task])
  await wait(() => existsSync(flag), 'the Worker is running')
  const attempts = join(home, 'system', 'attempts')
  const first = readdirSync(attempts).filter((n) => !n.endsWith('.pid'))
  assert.equal(first.length, 1, 'one attempt directory while it runs')
  process.kill(await cli.pid(), 'SIGKILL')
  await running.done
  await cli.start()
  const workId = running.stdout().trim().split('\n')[0]!
  // The new Host marks the attempt lost, settles it and runs the step again: wait for the Work to finish.
  const status = async () => (JSON.parse((await system(['work', 'show', workId])).stdout) as { state: { status: string } }).state.status
  let now = ''
  for (let i = 0; i < 1200 && !['succeeded', 'failed', 'cancelled'].includes(now); i++) {
    now = await status()
    if (!['succeeded', 'failed', 'cancelled'].includes(now)) await new Promise((r) => setTimeout(r, 100))
  }
  assert.equal(now, 'succeeded')
  assert.equal(existsSync(join(attempts, first[0]!)), false, 'the lost attempt directory is gone')
  const listed = git(dir, 'worktree', 'list', '--porcelain')
    .split('\n')
    .filter((l) => l.startsWith('worktree '))
    .map((l) => l.slice('worktree '.length))
  for (const path of listed) assert.ok(existsSync(path), `${path} is listed and exists`)
  assert.ok(!listed.some((p) => p.includes(first[0]!)), 'no worktree of the lost attempt is registered')
})
