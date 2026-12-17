/**
 * i-185 through a real Host: an Account token the Worker echoes in its final answer is not in the Work record.
 */
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync, writeFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import { fakeAgent, repo, systemCli } from '../support/cli.ts'
import { git } from '../support/repo.ts'
import { storeHostConfig } from '../support/host-config.ts'

const cli = systemCli('system-attempt-redaction')
const home = cli.home
const system = (args: string[]) => cli.runAsync(args).done
const TOKEN = 'sk-ant-oat01-' + 'A1b2C3d4E5f6G7h8I9j0'.repeat(3)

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
  const set = cli.run(['credentials', 'set', 'CLAUDE_CODE_OAUTH_TOKEN'], { input: `${TOKEN}\n`, terminal: true })
  assert.equal(set.status, 0, set.stderr)
  await cli.start()
})

after(async () => {
  await cli.stop()
  rmSync(home, { recursive: true, force: true })
})

test("an Account token echoed in the Worker's final answer is not in the Work record", async () => {
  const dir = mkdtempSync(join(home, 'repo-'))
  git(dir, 'init', '--quiet')
  writeFileSync(join(dir, 'README.md'), 'base\n')
  mkdirSync(join(dir, '.system'))
  storeHostConfig(cli, dir, 'checks:\n  - name: ok\n    run: "true"\n')
  git(dir, 'add', '.')
  git(dir, 'commit', '--quiet', '-m', 'base')
  const task = (await system(['task', 'new', '--text', `FAKE:blocked=${TOKEN}`, '--repo', dir])).stdout.trim().split('\n').at(-1)!
  const workflow = join(home, 'develop.yaml')
  writeFileSync(
    workflow,
    readFileSync(join(repo, 'packages', 'workflows', 'develop.yaml'), 'utf8')
      .replace('uses: integrate.yaml', 'uses: verify.yaml')
      .replace('    with: { event: pull_request }\n', '')
      .replace('integrate.checks, integrate.publish', 'integrate.checks'),
  )
  const ran = await system(['work', 'submit', '--workflow', workflow, '--input', task])
  const id = ran.stdout.trim().split('\n')[0]!
  const shown = await system(['work', 'show', id])
  assert.match(shown.stdout, /blocked/, 'the Worker ended blocked, so the final result was recorded')
  const events = await system(['work', 'events', id])
  for (const out of [shown.stdout, events.stdout]) {
    assert.ok(!out.includes(TOKEN), 'the token is not recorded')
    assert.ok(!out.includes('A1b2C3d4E5f6'), 'no part of the token is recorded')
  }
})
