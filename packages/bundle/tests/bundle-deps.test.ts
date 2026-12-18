/** rm-2, ADR-0024 decision 3: the bundle may depend on `@system/testing` (a DSH profile resolves plugins only from its bundle's dependencies), but none of its rows is on in the shipped composition: a test patch inserts the `fakes` row. */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'

const json = JSON.parse(readFileSync('packages/bundle/package.json', 'utf8')) as { dependencies: Record<string, string> }
const patch = readFileSync('packages/bundle/cordis.patch.yml', 'utf8')

test('the bundle depends on no other test helper package, and on the test package by its name only', () => {
  for (const name of ['@system/fakes', '@system/fake-workers', '@system/test-support']) assert.equal(json.dependencies[name], undefined, name)
  assert.equal(json.dependencies['@system/testing'], 'workspace:*')
})

test('no row of @system/testing is on in the shipped composition', () => {
  assert.doesNotMatch(patch, /@system\/test/)
  assert.doesNotMatch(patch, /id: fakes/)
})

test('the web canary unit keeps paths with spaces as single systemd words', () => {
  const unit = readFileSync(new URL('../system-web-canary.service', import.meta.url), 'utf8')
    .replaceAll('@NODE@', '/Node Bin/node')
    .replaceAll('@REPO@', '/System Source')
    .replaceAll('@PATH@', '/Node Bin:/usr/bin')
    .split('\n')
  assert.ok(unit.includes('ExecStart="/Node Bin/node" "/System Source/packages/runtime-web/bin/web-canary"'))
  assert.ok(unit.includes('Environment="PATH=/Node Bin:/usr/bin"'))
})
