/** The offline runner must be independent of the parent session, including a developer who already has an install and signed-in CLIs. */
import assert from 'node:assert/strict'
import { rmSync } from 'node:fs'
import { test } from 'node:test'
import { systemCli } from '../support/cli.ts'

test('systemCli isolates the profile and credentials but keeps suite guards and explicit fixture overrides', (t) => {
  const original = process.env
  try {
    process.env = {
      HOME: '/outside',
      DSH_HOME: '/outside/profile',
      SYSTEM_NO_BROWSER: '1',
      SYSTEM_REQUIRE_SANDBOX: '1',
      SYSTEM_CODE: '/outside/current',
      SYSTEM_MCP_LISTENS: '[]',
      SYSTEM_NO_SERVICE: '1',
      CODEX_HOME: '/outside/account',
      CLAUDE_CODE_OAUTH_TOKEN: 'ambient',
      GITHUB_TOKEN: 'ambient',
    }
    const cli = systemCli('isolated-cli', { SYSTEM_OPERATOR_ID: 'fixture' }, undefined, '-e')
    t.after(() => rmSync(cli.home, { recursive: true, force: true }))
    const ran = cli.run(['console.log(JSON.stringify(Object.keys(process.env).sort()))'], { env: { SYSTEM_FAKE_VERDICT: 'pass' } })
    assert.equal(ran.status, 0, ran.stderr)
    assert.equal(cli.env.HOME, cli.home)
    assert.equal(cli.env.DSH_HOME, cli.home)
    assert.deepEqual(JSON.parse(ran.stdout), ['DSH_HOME', 'HOME', 'SYSTEM_FAKE_VERDICT', 'SYSTEM_NO_BROWSER', 'SYSTEM_OPERATOR_ID', 'SYSTEM_REQUIRE_SANDBOX'])
  } finally {
    process.env = original
  }
})
