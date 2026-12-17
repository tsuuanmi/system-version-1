/** `entryTestsOf`: the entryTests of ADR-0029 decision 2, read without yaml. */
import assert from 'node:assert/strict'
import { test } from 'node:test'

// anchor-1: the entryTests of ADR-0029 decision 2, read without yaml.
import { entryTestsOf } from '../src/anchors.ts'
import { parseRepositoryConfig } from '../src/repository.ts'

test('anchors: entryTests read without yaml agrees with parseRepositoryConfig', () => {
  for (const text of ['entryTests: [a/, b]\n', 'integrationBranch: dev\nentryTests:\n  - a/\n  - "b/"\nremote: o\n', 'remote: o\n', '']) {
    assert.deepEqual(
      entryTestsOf(text),
      parseRepositoryConfig(text).entryTests.map((d) => (d.endsWith('/') ? d : `${d}/`)),
      text,
    )
  }
})

test('anchorfix-1: a comment after entryTests is dropped and an unreadable value is none', () => {
  assert.deepEqual(entryTestsOf('entryTests: [a/, b] # the tests\n'), ['a/', 'b/'])
  assert.deepEqual(entryTestsOf('entryTests:\n  - a/ # one\n  - b/\n'), ['a/', 'b/'])
  assert.deepEqual(entryTestsOf('entryTests: &x\n'), [])
})
