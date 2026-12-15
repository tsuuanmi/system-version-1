// The projection of a Work record onto an MCP Task (Tasks extension, 2026-07-28): `taskOf` reads the record and stores nothing.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { CLOCKS } from '@system/work/contract'
import { taskOf } from '../src/mcp.ts'

const at = '2026-12-15T00:00:00.000Z'
const later = '2026-12-15T00:01:00.000Z'
const project = (state: Record<string, unknown>) => {
  const record = Object.freeze({ id: 'work:held-1', state: Object.freeze({ ...state }) })
  const before = JSON.stringify(record)
  const task = taskOf(record.id, record, at, later)
  // A projection only: the Work record is not changed (frozen, and equal after).
  assert.equal(JSON.stringify(record), before)
  return task
}

test('taskproj-1: a held Work is a working Task named by the Work ID, whose statusMessage says what it awaits', () => {
  const task = project({ status: 'held', awaiting: 'publish', reason: 'verification passed; awaiting operator approval' })
  assert.deepEqual(task, {
    taskId: 'work:held-1',
    status: 'working',
    statusMessage: 'held, awaiting publish',
    createdAt: at,
    lastUpdatedAt: later,
    ttlMs: null,
    pollIntervalMs: CLOCKS.taskPollMs,
  })
})

test('taskproj-2: a held Work with no awaited step still says it is held', () => {
  assert.equal(project({ status: 'held' }).statusMessage, 'held, awaiting a decision')
})

test('taskproj-3: held, running and ended stay apart: running is working with no message, ended states are terminal', () => {
  const running = project({ status: 'running' })
  assert.equal(running.status, 'working')
  assert.equal('statusMessage' in running, false)
  for (const status of ['succeeded', 'failed']) {
    const ended = project({ status })
    assert.equal(ended.status, 'completed', status)
    assert.equal('statusMessage' in ended, false, status)
  }
  const cancelled = project({ status: 'cancelled', reason: 'operator stopped it' })
  assert.equal(cancelled.status, 'cancelled')
  assert.equal(cancelled.statusMessage, 'operator stopped it')
  // The same record always gives the same Task: nothing is kept between calls.
  assert.deepEqual(project({ status: 'held', awaiting: 'publish' }), project({ status: 'held', awaiting: 'publish' }))
})
