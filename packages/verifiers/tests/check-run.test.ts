/**
 * The signature of a check run (i-38, i-140): what `runCheck` keeps in memory to tell whether the change and its base fail alike.
 * A real process, no Sandbox.
 */
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, test } from 'node:test'
import { processSpawner } from '../../testing/support/process.ts'
import { runCheck } from '../src/check-run.ts'

const root = mkdtempSync(join(tmpdir(), 'system-check-run-'))
after(() => rmSync(root, { recursive: true, force: true }))

/** The signature of `script` run as a failing check in a fresh worktree and home under `root`. */
async function signatureOf(script: string): Promise<string> {
  const dir = mkdtempSync(join(root, 'wt-'))
  const home = mkdtempSync(join(root, 'home-'))
  const deps = {
    spawner: processSpawner,
    now: () => Date.now(),
    givenEnv: {},
    extra: [],
    checkBase: 'base',
    path: process.env.PATH ?? '/usr/bin:/bin',
    scratch: home,
    node: undefined,
    pnpmVersion: undefined,
    stopped: new Set<number>(),
    keyOf: async () => 'k',
  }
  const { facts } = await runCheck(deps, { name: 'unit', run: script, timeoutSeconds: 60 } as never, dir, 'c', home, false)
  return facts.signature
}

const warnings = 'i=0; while [ $i -lt 25 ]; do echo "warn: deprecated" >&2; i=$((i+1)); done'

test('two runs whose outputs differ only under 20 lines of the other stream, or only in a count, do not fail alike; the same text under two scratch directories does', async () => {
  // 25 identical stderr lines hide what stdout says.
  const a = await signatureOf(`echo "real failure A"; ${warnings}; exit 1`)
  const b = await signatureOf(`echo "real failure B"; ${warnings}; exit 1`)
  assert.notEqual(a, b)
  // Exactly 20 stdout lines whose first line differs.
  const lines = (first: string) => `echo ${first}; i=1; while [ $i -lt 20 ]; do echo same; i=$((i+1)); done; exit 1`
  assert.notEqual(await signatureOf(lines('one')), await signatureOf(lines('two')))
  // A count.
  assert.notEqual(await signatureOf('echo "# fail 3"; exit 1'), await signatureOf('echo "# fail 5"; exit 1'))
  // The run's own directories are removed.
  const here = 'echo "failed in $PWD with $HOME"; echo "oops at $PWD" >&2; exit 1'
  assert.equal(await signatureOf(here), await signatureOf(here))
})
