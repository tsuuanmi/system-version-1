/** Task cidocs-1: the docs job installs the workspace before a step runs code from packages/; it checks no Item files (ADR-0049: the Host checks every Item write). */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { parse } from 'yaml'

type Step = { name?: string; run?: string }
const steps: Step[] = parse(readFileSync('.github/workflows/docs.yml', 'utf8')).jobs.docs.steps

test('a step that runs node packages/ comes after pnpm install --frozen-lockfile', () => {
  const install = steps.findIndex((s) => s.run?.includes('pnpm install --frozen-lockfile'))
  steps.forEach((s, i) => {
    if (s.run?.includes('node packages/')) assert.ok(install !== -1 && install < i, `${s.name}: runs node packages/ before the install`)
  })
})

test('the docs job runs neither check-items.ts (ADR-0049) nor the retired check-status.ts', () => {
  for (const s of steps) {
    assert.ok(!s.run?.includes('check-items.ts'), `${s.name}: runs check-items.ts`)
    assert.ok(!s.run?.includes('check-status.ts'), `${s.name}: runs check-status.ts`)
  }
})
