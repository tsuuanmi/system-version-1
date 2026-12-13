import assert from 'node:assert/strict'
import { test } from 'node:test'
import { doneWhenFileTests } from '../src/anchors.ts'

const DIRS = ['packages/testing/smoke/']

test('doneWhenFileTests: the test of each doneWhen entry under entryTests, none with entryNone', () => {
  const doneWhen = [{ test: { path: 'packages/testing/smoke/a.test.ts' } }, { test: { path: 'packages/work/tests/u.test.ts' } }, {}]
  assert.deepEqual(doneWhenFileTests({ doneWhen }, DIRS), ['packages/testing/smoke/a.test.ts'])
  assert.deepEqual(doneWhenFileTests({ doneWhen, entryNone: 'doc' }, DIRS), [])
})
