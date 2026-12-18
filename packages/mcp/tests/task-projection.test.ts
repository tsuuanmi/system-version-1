// The projection of a Work record onto an MCP Task (Tasks extension, 2026-07-28): `taskOf` reads the record and stores nothing.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { NotRunning, REFUSED, RpcError } from '@system/host-protocol'
import { CLOCKS } from '@system/work/contract'
import { createMcpServer, taskOf } from '../src/mcp.ts'

const at = '2026-12-15T00:00:00.000Z'
const later = '2026-12-15T00:01:00.000Z'
const project = (state: Record<string, unknown>, events?: Parameters<typeof taskOf>[1]['events']) => {
  const record = Object.freeze({ id: 'work:held-1', state: Object.freeze({ ...state }), events })
  const before = JSON.stringify(record)
  const task = taskOf(record.id, record, at, later)
  // A projection only: the Work record is not changed (frozen, and equal after).
  assert.equal(JSON.stringify(record), before)
  return task
}

test('taskproj-1: a held Work is a working Task named by the Work ID, whose statusMessage says what it awaits', () => {
  const task = project({ status: 'held', awaiting: 'publish' }, [{ type: 'terminal', outcome: 'held', hold: 'approval' }])
  assert.deepEqual(task, {
    taskId: 'work:held-1',
    status: 'working',
    statusMessage: 'held at publish: awaiting operator approval; inspect work.show',
    createdAt: at,
    lastUpdatedAt: later,
    ttlMs: null,
    pollIntervalMs: CLOCKS.taskPollMs,
  })
})

test('taskproj-2: a held Work with no awaited step still says it is held', () => {
  assert.equal(project({ status: 'held' }).statusMessage, 'held: inspect work.show for the blocker')
})

test('a resumed Tasks poll distinguishes operator approval, inconclusive evidence and an unspecified hold', async () => {
  const taskId = 'work:held-1'
  const _meta = { 'io.modelcontextprotocol/clientCapabilities': { extensions: { 'io.modelcontextprotocol/tasks': {} } } }
  for (const [hold, awaiting, expected] of [
    ['approval', 'publish', 'held at publish: awaiting operator approval; inspect work.show'],
    ['inconclusive', 'accept', 'held at accept: inconclusive verification needs operator review; inspect work.show'],
    ['inconclusive', undefined, 'held: inconclusive verification needs operator review; inspect work.show'],
    [undefined, 'repair', 'held at repair: inspect work.show for the blocker'],
  ]) {
    const record = {
      id: taskId,
      state: { status: 'held', awaiting, reason: 'a detailed diagnostic not meant for the Task summary' },
      events: [
        { type: 'admitted', at },
        { type: 'terminal', outcome: 'held', at, hold: 'approval' }, // A past hold is never today's reason.
        { type: 'reopened', at },
        { type: 'terminal', outcome: 'held', at: later, hold },
      ],
    }
    const session = createMcpServer('/nonexistent', async () => ({
      async call(method, params) {
        assert.equal(method, 'work.show')
        assert.deepEqual(params, { workId: taskId })
        return record
      },
      close() {},
    }))
    try {
      const reply = await session.tasks({ id: 1, method: 'tasks/get', params: { taskId, _meta } })
      assert.ok(reply && 'result' in reply)
      assert.equal(reply.result.taskId, taskId)
      assert.equal(reply.result.status, 'working')
      assert.equal(reply.result.statusMessage, expected)
      assert.equal(reply.result.createdAt, at)
      assert.equal(reply.result.lastUpdatedAt, later)
    } finally {
      await session.close()
    }
  }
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

test('Tasks submit, command replay and poll use the same Work events, including the oldest event beyond the display bound', async () => {
  const record = { id: 'work:submitted', state: { status: 'running' }, events: [{ at, detail: 'x'.repeat(40_000) }, { at: later }] }
  const calls: string[] = []
  const session = createMcpServer('/nonexistent', async () => ({
    async call(method, params) {
      calls.push(method)
      if (method === 'work.submit') assert.equal((params as { commandId: string }).commandId, 'repeat')
      return record
    },
    close() {},
  }))
  const _meta = { 'io.modelcontextprotocol/clientCapabilities': { extensions: { 'io.modelcontextprotocol/tasks': {} } } }
  const submit = { name: 'work.submit', arguments: { capabilities: ['repo.write'], run: false, commandId: 'repeat' }, _meta }
  try {
    for (const reply of [
      await session.tasks({ id: 1, method: 'tools/call', params: submit }),
      await session.tasks({ id: 2, method: 'tools/call', params: submit }),
      await session.tasks({ id: 3, method: 'tasks/get', params: { taskId: record.id, _meta } }),
    ]) {
      assert.ok(reply && 'result' in reply)
      assert.equal(reply.result.taskId, record.id)
      assert.equal(reply.result.createdAt, at)
      assert.equal(reply.result.lastUpdatedAt, later)
    }
    assert.deepEqual(calls, ['work.submit', 'work.submit', 'work.show'])
  } finally {
    await session.close()
  }
})

test('Tasks only poll or cancel a matching Work with a known status and event times', async () => {
  const taskId = 'work:submitted'
  const _meta = { 'io.modelcontextprotocol/clientCapabilities': { extensions: { 'io.modelcontextprotocol/tasks': {} } } }
  const running = { id: taskId, state: { status: 'running' }, events: [{ at }] }
  for (const record of [
    { ...running, state: { status: 'unknown' } },
    { ...running, id: 'work:other' },
    { ...running, events: [] },
  ]) {
    const calls: string[] = []
    const session = createMcpServer('/nonexistent', async () => ({
      async call(method) {
        calls.push(method)
        return record
      },
      close() {},
    }))
    try {
      for (const method of ['tasks/get', 'tasks/cancel']) {
        const reply = await session.tasks({ id: 1, method, params: { taskId, _meta } })
        assert.deepEqual(reply, { error: { code: -32603, message: `invalid Work record for ${taskId}` } }, method)
      }
      assert.deepEqual(calls, ['work.show', 'work.show'])
    } finally {
      await session.close()
    }
  }
})

test('Tasks report Host handler failures as internal errors, not a missing task', async () => {
  const taskId = 'work:submitted'
  const _meta = { 'io.modelcontextprotocol/clientCapabilities': { extensions: { 'io.modelcontextprotocol/tasks': {} } } }
  for (const [method, failing] of [
    ['tasks/get', 'work.show'],
    ['tasks/cancel', 'work.show'],
    ['tasks/cancel', 'work.cancel'],
  ] as const) {
    const session = createMcpServer('/nonexistent', async () => ({
      async call(name) {
        if (name === failing) throw new RpcError(-32603, 'store unavailable')
        assert.equal(name, 'work.show')
        return { id: taskId, state: { status: 'running' }, events: [{ at }] }
      },
      close() {},
    }))
    try {
      const reply = await session.tasks({ id: 1, method, params: { taskId, _meta } })
      assert.deepEqual(reply, { error: { code: -32603, message: 'store unavailable' } }, failing)
    } finally {
      await session.close()
    }
  }
})

test('Tasks distinguish a refused Host handshake from a missing Work, including on reconnect', async () => {
  const taskId = 'work:submitted'
  const _meta = { 'io.modelcontextprotocol/clientCapabilities': { extensions: { 'io.modelcontextprotocol/tasks': {} } } }
  for (const method of ['tasks/get', 'tasks/cancel']) {
    let opens = 0
    const session = createMcpServer('/nonexistent', async () => {
      opens++
      if (opens === 1 || opens === 3) throw new RpcError(REFUSED, 'version mismatch')
      return {
        async call() {
          if (opens === 2) throw new NotRunning('disconnected')
          throw new RpcError(REFUSED, 'missing Work', { missingWork: taskId })
        },
        close() {},
      }
    })
    try {
      const ask = (id: number) => session.tasks({ id, method, params: { taskId, _meta } })
      const unavailable = { error: { code: -32603, message: 'version mismatch' } }
      assert.deepEqual(await ask(1), unavailable)
      assert.deepEqual(await ask(2), unavailable)
      assert.deepEqual(await ask(3), { error: { code: -32602, message: `no task ${taskId}: missing Work` } })
    } finally {
      await session.close()
    }
  }
})
