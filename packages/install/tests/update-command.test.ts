import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

const source = fileURLToPath(new URL('../src/update-command.ts', import.meta.url))

/** Run `capture(command, args)` in a child process so what it writes to the terminal is observable; the child prints nothing itself. */
function runCapture(command: string, args: string[]): { out: string; err: string; result: { status: number; stdout: string } } {
  const script = `import { writeFileSync } from 'node:fs'
    const { capture } = await import(${JSON.stringify(source)})
    writeFileSync(3, JSON.stringify(await capture(${JSON.stringify(command)}, ${JSON.stringify(args)}, process.env)))`
  const run = spawnSync(process.execPath, ['--input-type=module', '-e', script], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe', 'pipe'],
  })
  assert.equal(run.status, 0, run.stderr)
  return { out: run.stdout, err: run.stderr, result: JSON.parse(String(run.output[3])) }
}

test("system update's runner returns a query's stdout without writing it to the terminal, and shows a build step's output on stderr", () => {
  const query = runCapture('sh', ['-c', 'echo active'])
  assert.deepEqual(query.result, { status: 0, stdout: 'active\n' })
  assert.equal(query.out, '')
  assert.equal(query.err, '')

  // A UTF-8 code point split across stdout chunks still belongs to the query's result.
  const long = runCapture(process.execPath, ['-e', "process.stdout.write('€'.repeat(100_000))"])
  assert.equal(long.result.status, 0)
  assert.ok(long.result.stdout === '€'.repeat(100_000), 'the entire UTF-8 query result is intact')

  const dir = mkdtempSync('/tmp/uc-')
  try {
    const corepack = join(dir, 'corepack')
    writeFileSync(corepack, '#!/bin/sh\necho building\n')
    chmodSync(corepack, 0o755)
    const build = runCapture(corepack, ['pnpm', 'build'])
    assert.equal(build.result.status, 0)
    assert.equal(build.out, '')
    assert.equal(build.err, 'building\n')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('finish-pending reports an unreadable Install record instead of treating it as absent', () => {
  const dir = mkdtempSync('/tmp/uc-')
  try {
    mkdirSync(join(dir, 'pending-install-check.json'))
    const script = `const { finishPendingCheck } = await import(${JSON.stringify(source)})
      process.exitCode = await finishPendingCheck({ repo: process.env.SYSTEM_INSTALL })`
    const run = spawnSync(process.execPath, ['--input-type=module', '-e', script], {
      encoding: 'utf8',
      env: { ...process.env, SYSTEM_INSTALL: dir },
    })
    assert.equal(run.status, 0, run.stderr)
    assert.match(run.stderr, /pending-install-check\.json cannot be read/)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
