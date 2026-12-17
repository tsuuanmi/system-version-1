/** The display and remote sign-in use the DSH subprocess service (dsh-3). Real Xvfb lifecycle cases run in remote-login.test.ts. */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'

test('display.ts and remote-login.ts import no node:child_process', () => {
  for (const file of ['display.ts', 'remote-login.ts'])
    assert.doesNotMatch(readFileSync(new URL(`../src/${file}`, import.meta.url), 'utf8'), /from 'node:child_process'/, file)
})
