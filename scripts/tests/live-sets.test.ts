/** Provider qualification must never be selected by a cloud suite. Exercise the runner against stand-ins only. */
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { test, type TestContext } from 'node:test'
import { set, SMOKE_DIR, tags } from '../test-sets.ts'

test('all credential-gated files are live only, never cloud or release tests', () => {
  const live = set('live')
  const files = readdirSync(SMOKE_DIR)
    .filter((f) => f.endsWith('.live.ts'))
    .map((f) => `${SMOKE_DIR}/${f}`)
  assert.ok(files.length > 0)
  assert.deepEqual(live.toSorted(), files.toSorted())
  for (const name of ['install-guide', 'upgrade'] as const) {
    assert.deepEqual(set(name), tags()[name])
    assert.ok(set(name).length > 0)
  }
  const cloud = new Set(['smoke', 'smoke-full', 'unit', 'web', 'install-guide', 'upgrade'].flatMap(set))
  for (const file of live) assert.ok(!cloud.has(file), file)
})

function fixture(t: TestContext): string {
  const dir = mkdtempSync(join(tmpdir(), 'system-live-sets-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  mkdirSync(join(dir, 'scripts'))
  mkdirSync(join(dir, SMOKE_DIR), { recursive: true })
  mkdirSync(join(dir, 'packages/testing/support'))
  for (const file of ['scripts/test-sets.ts', 'scripts/test-sets.json', 'packages/testing/support/clean-git-env.mjs']) cpSync(file, join(dir, file))
  return dir
}

test('live runner refuses missing opt-in or token, and runs only the groups authorized', (t) => {
  const dir = fixture(t)
  for (const file of set('live')) {
    writeFileSync(join(dir, file), "import { appendFileSync } from 'node:fs'\nappendFileSync('ran', import.meta.filename.split('/').at(-1) + '\\n')\n")
  }
  const run = (env: Record<string, string>) => spawnSync(process.execPath, ['scripts/test-sets.ts', 'run', 'live'], { cwd: dir, env, encoding: 'utf8' })
  assert.equal(run({}).status, 2)
  assert.equal(run({ SYSTEM_REAL_AGENTS: '1' }).status, 2)
  assert.equal(run({ SYSTEM_REAL_WEB: '1' }).status, 0)
  assert.deepEqual(readFileSync(join(dir, 'ran'), 'utf8').trim().split('\n'), ['real-web.live.ts'])
  assert.equal(run({ SYSTEM_REAL_AGENTS: '1', CLAUDE_CODE_OAUTH_TOKEN: 'fixture' }).status, 0)
  assert.deepEqual(readFileSync(join(dir, 'ran'), 'utf8').trim().split('\n'), ['real-web.live.ts', 'real-agents.live.ts'])
})

test('release selectors keep the pinned predecessor, not operator credentials or live flags', (t) => {
  const dir = fixture(t)
  for (const name of ['upgrade', 'install-guide']) {
    for (const file of set(name)) {
      mkdirSync(dirname(join(dir, file)), { recursive: true })
      writeFileSync(
        join(dir, file),
        `import assert from 'node:assert/strict'
        assert.equal(process.env.SYSTEM_TEST_RELEASE, 'pinned')
        assert.equal(process.env.SYSTEM_NO_BROWSER, '1')
        for (const key of ['GITHUB_TOKEN', 'CLAUDE_CODE_OAUTH_TOKEN', 'SYSTEM_REAL_WEB', 'DSH_HOME']) assert.equal(process.env[key], undefined)
      `,
      )
    }
    const ran = spawnSync(process.execPath, ['scripts/test-sets.ts', 'run', name], {
      cwd: dir,
      encoding: 'utf8',
      env: { SYSTEM_TEST_RELEASE: 'pinned', GITHUB_TOKEN: 'fixture', CLAUDE_CODE_OAUTH_TOKEN: 'fixture', SYSTEM_REAL_WEB: '1', DSH_HOME: 'fixture' },
    })
    assert.equal(ran.status, 0, ran.stdout + ran.stderr)
  }
})
