/** itemstore-use (ADR-0049, Item i-224): the entry-test rule reads the Item from the item@1 Artifact in the Task's context, not from a file at the base. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Artifacts } from '@system/artifacts'
import { storeConfig } from './stored-config.ts'
import { makeRepo } from '../../testing/support/repo.ts'
import { memoryArtifacts } from '../../testing/support/memory.ts'
import { specStore } from '../src/index.ts'
import { GIT_TREE_KIND, TASK_KIND, gitTreeSchema, taskSchema } from '../src/kinds.ts'
import { ITEM_KIND, itemSchema } from '../src/item.ts'

const item = {
  id: 'z-1',
  title: 'An Item',
  goal: 'Do it',
  anchors: [],
  files: [{ path: 'src/a.ts', why: 'x' }],
  tests: [{ path: 'tests/entry.test.ts', name: 'entry' }],
  entry: 'tests/entry.test.ts',
  doneWhen: [{ text: 'it works', test: { path: 'tests/entry.test.ts', name: 'entry' } }],
}

async function setup(context: 'item' | 'none') {
  const r = makeRepo()
  const base = r.commit('base', { 'tests/entry.test.ts': 'one\n', 'src/a.ts': 'x\n' })
  storeConfig(r.dir, 'checks:\n  - name: t\n    run: "true"\n', { settings: 'entryTests: [tests]\n' })
  const change = r.commit('change', { 'src/a.ts': 'y\n' })
  const { artifacts } = memoryArtifacts(
    { ...GIT_TREE_KIND, content: gitTreeSchema },
    { ...TASK_KIND, content: taskSchema },
    { ...ITEM_KIND, content: itemSchema },
  ) as { artifacts: Artifacts }
  const producer = { type: 'operator' as const, ref: 'tan' }
  const put = async (commit: string, parent?: string) =>
    (
      await artifacts.put({
        ...GIT_TREE_KIND,
        content: { repository: r.dir, commit, tree: r.git('rev-parse', `${commit}^{tree}`), ...(parent ? { parent } : {}) },
        subject: { type: 'git-commit', ref: commit },
        classification: 'local-private',
        producer,
      })
    ).id
  const baseId = await put(base)
  const changeId = await put(change, base)
  const itemId = (await artifacts.put({ ...ITEM_KIND, content: item, classification: 'local-private', producer })).id
  const ctx = context === 'item' ? [itemId] : []
  const task = (
    await artifacts.put({
      ...TASK_KIND,
      content: { instructions: 'x', base: baseId, item: 'z-1', ...(ctx.length ? { context: ctx } : {}) },
      inputs: [baseId, ...ctx],
      classification: 'local-private',
      producer,
    })
  ).id
  return { r, specs: specStore(artifacts), task, changeId }
}

test("itemstore-use: unchangedEntryTests reads the Item from the Task's item@1 Artifact when the base has no Item file", async () => {
  const x = await setup('item')
  try {
    assert.deepEqual(await x.specs.unchangedEntryTests!(x.changeId, x.task), ['tests/entry.test.ts'])
  } finally {
    x.r.cleanup()
  }
})

test('itemstore-use: a Task stored before the move with no item@1 Artifact names no tests', async () => {
  const x = await setup('none')
  try {
    assert.deepEqual(await x.specs.unchangedEntryTests!(x.changeId, x.task), [])
  } finally {
    x.r.cleanup()
  }
})
