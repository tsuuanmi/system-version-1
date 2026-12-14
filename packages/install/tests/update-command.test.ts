import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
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
