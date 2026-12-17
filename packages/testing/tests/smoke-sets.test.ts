/** Item ckt-3 (ADR-0021 decision 2): every packages/testing/smoke/*.test.ts runs in exactly one set. */
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { test } from 'node:test'
import { set, tags } from '../../../scripts/test-sets.ts'

const SMOKE = 'packages/testing/smoke/'
const scripts: Record<string, string> = JSON.parse(readFileSync('package.json', 'utf8')).scripts

const smokeOf = (names: string[]) => names.filter((f) => f.startsWith(SMOKE)).map((f) => f.slice(SMOKE.length))
/** The install-guide check's files: the tag (the check itself is in the repository's config in the Host's store, ADR-0052). */
const installGuide = smokeOf(tags()['install-guide'])

test('the core smoke set is 5 to 10 files covering init, work, verify, MCP and authority', () => {
  const core = smokeOf(set('smoke'))
  assert.ok(core.length >= 5 && core.length <= 10, `core set has ${core.length} files`)
  for (const f of ['smoke', 'work', 'verify', 'cli-host', 'intent', 'authority', 'mcp-exec', 'publish']) {
    assert.ok(core.includes(`${f}.test.ts`), `${f}.test.ts is in the core set`)
  }
})

test('every smoke file is in exactly one of smoke, smoke:full, test:web and the install-guide tag', () => {
  const sets: Record<string, string[]> = {
    smoke: smokeOf(set('smoke')),
    'smoke:full': smokeOf(set('smoke-full')),
    'test:web': smokeOf(set('web')),
    'install-guide': installGuide,
  }
  const files = readdirSync(SMOKE).filter((f) => f.endsWith('.test.ts'))
  for (const f of files) {
    const where = Object.keys(sets).filter((k) => sets[k]!.includes(f))
    assert.equal(where.length, 1, `${f} is in ${where.length} sets (${where.join(', ')}); it must be in exactly one`)
  }
  for (const [k, list] of Object.entries(sets)) {
    for (const f of list) assert.ok(files.includes(f), `${k} names ${f}, which does not exist`)
  }
})

test('the check script runs the static checks and every test set used by the Build workflow', () => {
  const steps = [...(scripts.check ?? '').matchAll(/run ([\w:]+)/g)].map((m) => m[1])
  for (const s of ['format:check', 'build', 'typecheck', 'lint', 'test', 'test:tools', 'smoke', 'smoke:full', 'test:web'])
    assert.ok(steps.includes(s), `check runs ${s}`)
})

test('the scripts take their file sets from scripts/test-sets.ts: no hand-written list of test files, no per-test cap, no fixed concurrency', () => {
  for (const [script, name] of [
    ['test', 'unit'],
    ['smoke', 'smoke'],
    ['smoke:full', 'smoke-full'],
    ['test:web', 'web'],
  ] as const) {
    const text = scripts[script] ?? ''
    // Item i-42: the smoke scripts run through `test-sets.ts run <set>`, which adds the reporter arguments when SYSTEM_CHECK_REPORT is set.
    assert.ok(
      text.includes(`$(node scripts/test-sets.ts ${name})`) || text.includes(`node scripts/test-sets.ts run ${name}`),
      `${script} reads its files from test-sets.ts ${name}`,
    )
    assert.ok(!/\.test\.ts/.test(text), `${script} names no test file`)
    assert.ok(!/--test-(timeout|concurrency)/.test(text), `${script} sets no per-test timeout or concurrency (the check's timeoutSeconds is the backstop)`)
  }
})

test('the tags name existing files and unit excludes both web and upgrade tests', () => {
  const t = tags()
  for (const f of Object.values(t).flat()) assert.ok(readdirSync(f.slice(0, f.lastIndexOf('/'))).includes(f.slice(f.lastIndexOf('/') + 1)), `${f} exists`)
  const unit = new Set(set('unit'))
  for (const f of [...t.web, ...t.upgrade]) assert.ok(!unit.has(f), `${f} is not a unit test`)
})
