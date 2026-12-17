/** itemf-1: the `item@1` schema of an Item file (ADR-0033 decision 2) and its committed JSON Schema. */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { ITEM_ID, ITEM_KIND, blockedBy, blockedText, cyclic, dependencyProblems, itemJsonSchema, itemSchema, type Item } from '../src/item.ts'

const full = {
  id: 'itemf-1',
  title: 'The schema',
  goal: 'Parse an Item file.',
  anchors: [{ path: 'packages/work/src/kinds.ts', excerpt: 'export const TASK_KIND' }],
  files: [{ path: 'packages/work/src/item.ts', why: 'the schema', new: true }],
  tests: [{ path: 'packages/work/tests/item.test.ts', name: 'parses', redFirst: true }],
  entryNone: 'no Host operation reads an Item file yet',
  doneWhen: [{ text: 'it parses', test: { path: 'packages/work/tests/item.test.ts', name: 'parses' } }],
  after: ['itemf-0'],
  released: ['itemf-00'],
  intent: '5bd55ddadb12',
  workflow: 'develop',
  branch: 'm/items',
  tier: 'standard',
  runtimes: ['claude'],
  invariants: ['none'],
  outOfScope: ['reading'],
}
const without = (key: string) => Object.fromEntries(Object.entries(full).filter(([k]) => k !== key))

test('item@1: a full Item parses, and intent and workflow are optional', () => {
  assert.deepEqual(ITEM_KIND, { kind: 'item', schemaVersion: 1 })
  assert.equal(itemSchema.safeParse(full).success, true)
  assert.equal(itemSchema.safeParse({ ...without('entryNone'), entry: 'item.claim' }).success, true)
  const minimal = Object.fromEntries(Object.entries(full).filter(([k]) => k !== 'intent' && k !== 'workflow'))
  assert.equal(itemSchema.safeParse(minimal).success, true)
})

test('item@1: each required field missing, and an unknown key, are refused', () => {
  for (const key of ['id', 'title', 'goal', 'anchors', 'files', 'tests', 'doneWhen']) assert.equal(itemSchema.safeParse(without(key)).success, false, key)
  assert.equal(itemSchema.safeParse(without('entryNone')).success, false, 'entry or entryNone')
  assert.equal(itemSchema.safeParse({ ...full, repo: '/x' }).success, false)
  assert.equal(itemSchema.safeParse({ ...full, state: 'done' }).success, false)
  assert.equal(itemSchema.safeParse({ ...full, anchors: [{ path: 'a', excerpt: '' }] }).success, false)
  assert.equal(itemSchema.safeParse({ ...full, id: 'Bad' }).success, false)
})

test('item@1: tier is economy, standard or frontier, never a model name', () => {
  for (const tier of ['economy', 'standard', 'frontier']) assert.equal(itemSchema.safeParse({ ...full, tier }).success, true)
  assert.equal(itemSchema.safeParse({ ...full, tier: 'claude-opus-5-5' }).success, false)
})

test('item@1: entry with entryNone is refused', () => {
  assert.equal(itemSchema.safeParse({ ...full, entry: 'item.claim' }).success, false)
})

test('item@1: the committed JSON Schema equals the generated one', () => {
  const committed = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '.system', 'item.schema.json')
  assert.deepEqual(JSON.parse(readFileSync(committed, 'utf8')), itemJsonSchema())
})

test('item@1: packages/work/schema/item.schema.json equals the generated schema', () => {
  const generated = join(dirname(fileURLToPath(import.meta.url)), '..', 'schema', 'item.schema.json')
  assert.deepEqual(JSON.parse(readFileSync(generated, 'utf8')), itemJsonSchema())
})

test('a title over 100 characters or with a newline is refused', () => {
  assert.equal(itemSchema.safeParse({ ...full, title: 'x'.repeat(100) }).success, true)
  assert.equal(itemSchema.safeParse({ ...full, title: 'x'.repeat(101) }).success, false)
  assert.equal(itemSchema.safeParse({ ...full, title: 'one\ntwo' }).success, false)
})

test('ITEM_ID and dependency helpers retain YAML identity, cycles and release blocking after parser deletion', () => {
  for (const ok of ['df-3', 'dna-13', 'itemf-1', 'a-b-2']) {
    assert.match(ok, ITEM_ID)
    assert.equal(itemSchema.shape.id.safeParse(ok).success, true, ok)
  }
  for (const bad of ['Df-3', 'df', 'df-', '3-3', 'df-x']) {
    assert.doesNotMatch(bad, ITEM_ID)
    assert.equal(itemSchema.shape.id.safeParse(bad).success, false, bad)
  }
  const it = (id: string, extra: Partial<Item> = {}): Item => ({ id, title: id, done: false, ...extra })
  const where = (id: string) => `.system/items/${id}.yaml`
  assert.deepEqual(dependencyProblems([it('a-1', { after: ['a-9'], released: ['a-8'] })], where), [
    '.system/items/a-1.yaml: Item a-1 comes after unknown id a-9',
    '.system/items/a-1.yaml: Item a-1 waits for release of unknown id a-8',
  ])
  assert.deepEqual(dependencyProblems([it('a-1', { after: ['a-1'] })], where), ['cycle: a-1 -> a-1'])
  assert.deepEqual(dependencyProblems([it('a-2', { after: ['a-3'] }), it('a-3', { after: ['a-2'] })], where), ['cycle: a-2 -> a-3 -> a-2'])
  const mixed = [it('a-1', { released: ['a-2'] }), it('a-2', { after: ['a-1'] }), it('a-3', { after: ['a-1'] })]
  assert.deepEqual(dependencyProblems(mixed, where), ['cycle: a-1 -> a-2 -> a-1'])
  assert.deepEqual([...cyclic(mixed)].sort(), ['a-1', 'a-2'])
  assert.deepEqual(
    blockedBy(mixed, mixed[2]!, () => false),
    { after: ['a-1'] },
  )
  assert.equal(
    blockedBy(mixed, mixed[0]!, () => true),
    'cycle',
  )
  const rel = [it('b-1'), it('b-2', { released: ['b-1'] })]
  assert.deepEqual(
    blockedBy(
      rel,
      rel[1]!,
      () => true,
      () => false,
    ),
    { released: ['b-1'] },
  )
  assert.equal(
    blockedBy(
      rel,
      rel[1]!,
      () => true,
      () => true,
    ),
    undefined,
  )
  assert.equal(blockedText('cycle'), 'blocked: cycle')
  assert.equal(blockedText({ after: ['x-1'], released: ['x-2'] }), 'blocked by x-1; until released: x-2')
})
