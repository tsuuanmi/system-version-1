/**
 * Item i-42: the `smoke` and `smoke:full` scripts of package.json write the JUnit report of their one `node --test` when SYSTEM_CHECK_REPORT is set,
 * and run as before when it is not. The script line runs for real, in a directory whose smoke set is one failing fixture file.
 */
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { after, test } from 'node:test'
import { failingTests } from '../../packages/verifiers/src/junit.ts'

const repoRoot = resolve('.')
const dir = mkdtempSync(join(tmpdir(), 'system-smoke-report-'))
after(() => rmSync(dir, { recursive: true, force: true }))

mkdirSync(join(dir, 'scripts'))
mkdirSync(join(dir, 'packages/testing/support'), { recursive: true })
mkdirSync(join(dir, 'packages/testing/smoke'), { recursive: true })
for (const file of ['scripts/test-sets.ts', 'package.json']) cpSync(join(repoRoot, file), join(dir, file))
writeFileSync(join(dir, 'packages/testing/support/clean-git-env.mjs'), '')
writeFileSync(
  join(dir, 'packages/testing/smoke/fixture.test.ts'),
  "import { test } from 'node:test'\ntest('names itself', () => { throw new Error('boom') })\n",
)
writeFileSync(
  join(dir, 'scripts/test-sets.json'),
  JSON.stringify({ smoke: ['packages/testing/smoke/fixture.test.ts'], web: [], 'install-guide': [], upgrade: [] }),
)

const scripts = JSON.parse(readFileSync(join(repoRoot, 'package.json'), 'utf8')).scripts as Record<string, string>
const run = (name: string, env: Record<string, string>) => {
  const { NODE_TEST_CONTEXT: _, SYSTEM_CHECK_REPORT: __, ...base } = process.env
  return spawnSync('/bin/sh', ['-c', scripts[name]!], { cwd: dir, encoding: 'utf8', env: { ...base, ...env } })
}

test('the smoke script with SYSTEM_CHECK_REPORT set writes a JUnit report naming the failing test of a fixture file, and without it writes none and prints the same spec text', () => {
  const report = join(dir, 'report.xml')
  const withReport = run('smoke', { SYSTEM_CHECK_REPORT: report })
  assert.equal(withReport.status, 1)
  assert.match(withReport.stdout, /names itself/)
  const failing = failingTests(readFileSync(report, 'utf8'))
  assert.equal(failing?.first.test, 'names itself')
  assert.match(failing?.first.file ?? '', /fixture\.test\.ts$/)
  rmSync(report)
  const without = run('smoke', {})
  assert.equal(without.status, 1)
  assert.match(without.stdout, /names itself/)
  assert.equal(existsSync(report), false)
  // An empty selection must not silently run Node's auto-discovery. Unclaim the fixture before exercising smoke:full.
  assert.equal(run('smoke:full', {}).status, 2)
  writeFileSync(join(dir, 'scripts/test-sets.json'), JSON.stringify({ smoke: [], web: [], 'install-guide': [], upgrade: [] }))
  const full = run('smoke:full', { SYSTEM_CHECK_REPORT: report })
  assert.equal(full.status, 1)
  assert.equal(failingTests(readFileSync(report, 'utf8'))?.first.test, 'names itself')
})
