// Item safeup-2: `system --check-config` resolves each plugin's config through the plugin's own Config Schema.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { rejectedConfigs } from '../src/config-check.ts'

const load = async (name: string): Promise<unknown> => (name === '@system/work' ? import('@system/work') : undefined)

test('safeup-2: a config value the plugin Schema rejects is named by plugin id and key; a valid one and a !!js one pass', async () => {
  const bad = "- id: work\n  name: '@system/work'\n  config:\n    approval:\n      confirm: maybe\n"
  assert.deepEqual(await rejectedConfigs(bad, load), ['work: approval.confirm expected boolean but got maybe'])
  const good = "- id: work\n  name: '@system/work'\n  config:\n    approval:\n      confirm: true\n"
  assert.deepEqual(await rejectedConfigs(good, load), [])
  const expression = "- id: work\n  name: '@system/work'\n  config:\n    approval:\n      confirm: !!js flag()\n"
  assert.deepEqual(await rejectedConfigs(expression, load), [])
})
