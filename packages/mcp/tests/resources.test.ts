import assert from 'node:assert/strict'
import { test, type TestContext } from 'node:test'
import { InMemoryTransport, type JSONRPCMessage, UriTemplate } from '@modelcontextprotocol/server'
import { NotRunning } from '@system/host-protocol'
import { VERDICT_KIND, verdictSchema } from '@system/work'
import { operations, type Services } from '../../host-protocol/src/operations.ts'
import { memoryArtifacts } from '../../testing/support/memory.ts'
import { createMcpServer } from '../src/mcp.ts'

async function sessionRequest(t: TestContext, open: Parameters<typeof createMcpServer>[1]) {
  const session = createMcpServer('/nonexistent', open)
  const [peer, server] = InMemoryTransport.createLinkedPair()
  await session.server.connect(server)
  t.after(async () => {
    await peer.close()
    await session.close()
  })
  let requestId = 0
  const pending = new Map<number, (message: JSONRPCMessage) => void>()
  peer.onmessage = (message) => {
    if (!('id' in message) || typeof message.id !== 'number') return
    pending.get(message.id)?.(message)
    pending.delete(message.id)
  }
  await peer.start()
  const _meta = {
    'io.modelcontextprotocol/protocolVersion': '2026-07-28',
    'io.modelcontextprotocol/clientInfo': { name: 'stub', version: '0' },
    'io.modelcontextprotocol/clientCapabilities': {},
  }
  return async (method: string, params: Record<string, unknown>) => {
    const id = ++requestId
    const reply = new Promise<JSONRPCMessage>((resolve) => pending.set(id, resolve))
    await peer.send({ jsonrpc: '2.0', id, method, params: { ...params, _meta } })
    return reply
  }
}

async function request(t: TestContext, method: string, params: Record<string, unknown>, open: Parameters<typeof createMcpServer>[1]) {
  return (await sessionRequest(t, open))(method, params)
}

test('resources/read round-trips SDK template variables exactly once and echoes the requested URI', async (t) => {
  const repository = '/work/Hà Nội/C++/%20'
  const workId = 'work:example'
  const id = 'i-1'
  const calls: unknown[] = []
  const open: Parameters<typeof createMcpServer>[1] = async () => ({
    async call(method, params) {
      calls.push([method, params])
      return method === 'work.show' ? { id: workId } : { repository, items: [{ id }] }
    },
    close() {},
  })
  const listed = await request(t, 'resources/templates/list', {}, open)
  assert.ok('result' in listed)
  for (const { name, uriTemplate } of listed.result.resourceTemplates as { name: string; uriTemplate: string }[]) {
    const uri = new UriTemplate(uriTemplate).expand({ repository, id: name === 'work' ? workId : id })
    const response = await request(t, 'resources/read', { uri }, open)
    assert.ok('result' in response)
    assert.equal((response.result.contents as { uri: string }[])[0]!.uri, uri)
    assert.deepEqual(calls.pop(), name === 'work' ? ['work.show', { workId }] : ['items.query', { repository }])
  }
  const direct = await request(t, 'resources/read', { uri: `system://items/${repository}` }, open)
  assert.ok('result' in direct)
  assert.deepEqual(calls.pop(), ['items.query', { repository }])
  const uri = new UriTemplate('system://item/{repository}/{id}').expand({ repository, id: 'i-2' })
  const missing = await request(t, 'resources/read', { uri }, open)
  assert.ok('error' in missing)
  assert.equal(missing.error.code, -32602)
  assert.deepEqual(missing.error.data, { uri })
})

test('resources/read rejects malformed percent encoding before calling the Host', async (t) => {
  const uri = 'system://work/work%3'
  const response = await request(t, 'resources/read', { uri }, async () => assert.fail('unexpected Host connection'))
  assert.ok('error' in response)
  assert.equal(response.error.code, -32602)
  assert.deepEqual(response.error.data, { uri })
})

test('Account MCP metadata distinguishes CLI recheck from browser-only sign-in without changing access', async (t) => {
  const response = await request(t, 'tools/list', {}, async () => ({
    async call(method) {
      assert.equal(method, 'approval.policy')
      return { clients: ['stub'], accounts: true, confirm: false }
    },
    close() {},
  }))
  assert.ok('result' in response)
  const tools = response.result.tools as {
    name: string
    description: string
    inputSchema: { properties: Record<string, { description?: string }> }
    annotations?: { readOnlyHint?: boolean }
    _meta?: Record<string, unknown>
  }[]
  const recheck = tools.find(({ name }) => name === 'workers.recheck')!
  const signIn = tools.find(({ name }) => name === 'workers.loginRemote')!
  assert.match(recheck.description, /CLI Account/)
  assert.match(recheck.description, /does not sign in/)
  assert.match(recheck.inputSchema.properties.ref!.description!, /CLI or browser Account/)
  assert.match(signIn.inputSchema.properties.ref!.description!, /browser Account, `web\/<site>\/<name>`/)
  for (const tool of [recheck, signIn]) {
    assert.deepEqual(Object.keys(tool.inputSchema.properties), ['ref'])
    assert.equal(tool._meta?.['anthropic/requiresUserInteraction'], true)
    assert.equal(tool.annotations?.readOnlyHint, false)
  }
  for (const name of ['workers.list', 'credentials.status']) {
    assert.equal(tools.find((tool) => tool.name === name)?.annotations?.readOnlyHint, true, name)
  }
  assert.equal(tools.find((tool) => tool.name === 'workers.loginWait')?.annotations?.readOnlyHint, false)
  for (const name of ['workers.login', 'workers.move', 'credentials.set']) assert.ok(!tools.some((tool) => tool.name === name), name)
})

test('resources/read never labels an oversized Item list fragment as JSON', async (t) => {
  const uri = 'system://items/project'
  const response = await request(t, 'resources/read', { uri }, async () => ({
    call: async () => ({ repository: 'project', items: [{ id: 'i-1', title: 'x'.repeat(40_000) }] }),
    close() {},
  }))
  assert.ok('error' in response, 'an incomplete JSON document cannot be a successful resource read')
  assert.equal(response.error.code, -32603)
  assert.deepEqual(response.error.data, { uri })
  assert.match(response.error.message, /items\.query/)
})

test('work.events pages complete UTF-8 events, including concurrent appends, until no more remain', async (t) => {
  const workId = 'work:example'
  const event = (seq: number) => ({ seq, type: 'attempt-progress', detail: '🧪'.repeat(3000) })
  const events = [0, 1, 2, 3].map(event)
  let status = 'running'
  const open: Parameters<typeof createMcpServer>[1] = async () => ({
    async call(method, params) {
      assert.equal(method, 'work.events')
      const { after = -1 } = params as { after?: number }
      assert.deepEqual(params, { workId, ...(after === -1 ? {} : { after }) })
      return { events: events.filter((event) => event.seq > after), status }
    },
    close() {},
  })
  const read = async (args: object) => {
    const reply = await request(t, 'tools/call', { name: 'work.events', arguments: { workId, ...args } }, open)
    assert.ok('result' in reply)
    return reply.result
  }
  const legacy = await read({})
  assert.equal(legacy.isError, true)
  assert.equal(legacy.structuredContent, undefined)
  assert.match((legacy.content as { text: string }[])[0]!.text, /page: true/)
  const all: ReturnType<typeof event>[] = []
  let after: number | undefined
  for (let page = 0; page < 3; page++) {
    const result = await read({ page: true, ...(after === undefined ? {} : { after }) })
    assert.equal(result.isError, undefined, 'paged calls return complete structured content')
    const text = (result.content as { text: string }[])[0]!.text
    assert.ok(Buffer.byteLength(text) <= 32 * 1024)
    assert.deepEqual(JSON.parse(text), result.structuredContent)
    const value = result.structuredContent as { events: typeof events; status: string; hasMore: boolean; nextAfter?: number }
    assert.equal(value.status, status)
    assert.ok(value.events.length > 0)
    all.push(...value.events)
    assert.equal(value.hasMore, page < 2)
    assert.equal(value.nextAfter, value.hasMore ? value.events.at(-1)!.seq : undefined)
    after = value.nextAfter
    if (page === 0) {
      events.push(event(4))
      status = 'succeeded'
      // A stale/repeated read replays the same prefix and cursor; only the current Work status changes.
      const replay = await read({ page: true })
      assert.equal(replay.isError, undefined)
      assert.deepEqual(replay.structuredContent, { ...value, status })
    }
  }
  assert.deepEqual(all, events)
  const tail = await read({ after: 4, page: false })
  assert.deepEqual(tail.structuredContent, { events: [], status })
  const empty = await read({ after: 4, page: true })
  assert.deepEqual(empty.structuredContent, { events: [], status, hasMore: false })
  const invalid = await read({ page: 'true' })
  assert.equal(invalid.isError, true)
  assert.match((invalid.content as { text: string }[])[0]!.text, /page must be a boolean/)
})

test('work.events stops at an oversized next event without advancing beyond it', async (t) => {
  const workId = 'work:example'
  const first = { seq: 0 }
  const events = [first, { seq: 1, detail: 'event detail '.repeat(3000) }, { seq: 2 }]
  const status = 'running'
  const open: Parameters<typeof createMcpServer>[1] = async () => ({
    async call(method, params) {
      assert.equal(method, 'work.events')
      const { after = -1 } = params as { after?: number }
      assert.deepEqual(params, { workId, ...(after === -1 ? {} : { after }) })
      return { events: events.filter((event) => event.seq > after), status }
    },
    close() {},
  })
  const initial = await request(t, 'tools/call', { name: 'work.events', arguments: { workId, page: true } }, open)
  assert.ok('result' in initial)
  assert.equal(initial.result.isError, undefined)
  assert.deepEqual(initial.result.structuredContent, { events: [first], status, hasMore: true, nextAfter: first.seq })
  const reply = await request(t, 'tools/call', { name: 'work.events', arguments: { workId, after: first.seq, page: true } }, open)
  assert.ok('result' in reply)
  assert.equal(reply.result.isError, true)
  assert.equal(reply.result.structuredContent, undefined)
  const message = (reply.result.content as { text: string }[])[0]!.text
  assert.match(message, /event 1.*system work show/)
  assert.ok(!message.includes('event detail'))
})

test('an oversized Artifact read points to the full envelope by exact ID, not an impossible narrower query', async (t) => {
  const { artifacts } = memoryArtifacts({ ...VERDICT_KIND, content: verdictSchema })
  const { id } = await artifacts.put({
    ...VERDICT_KIND,
    producer: { type: 'verifier', ref: 'pilot/check' },
    classification: 'local-private',
    content: {
      subject: `sha256:${'a'.repeat(64)}`,
      criteria: `sha256:${'b'.repeat(64)}`,
      capability: 'report.check',
      verifier: { ref: 'pilot/check', version: '1' },
      verdict: 'inconclusive',
      reason: 'evidence '.repeat(4000),
      evidence: [],
    },
  })
  const ids: string[] = []
  const open: Parameters<typeof createMcpServer>[1] = async () => ({
    async call(method, params) {
      assert.equal(method, 'artifact.show')
      const parsed = operations({} as Services)['artifact.show'].params!.parse(params) as { id: string }
      ids.push(parsed.id)
      return artifacts.get(parsed.id)
    },
    close() {},
  })
  const ask = (id: string) => request(t, 'tools/call', { name: 'artifact.show', arguments: { id } }, open)
  const reply = await ask(id)
  assert.ok('result' in reply)
  assert.equal(reply.result.isError, true)
  assert.equal(reply.result.structuredContent, undefined)
  const marker = (reply.result.content as { text: string }[])[0]!.text.split('\n').at(-1)!
  assert.ok(marker.includes(`system artifact show ${id}`), marker)
  assert.ok(!marker.includes('narrower arguments'), marker)

  const invalid = await ask('not-an-artifact-id')
  assert.ok('result' in invalid)
  assert.equal(invalid.result.isError, true)
  assert.equal(invalid.result.structuredContent, undefined)
  assert.ok(!(invalid.result.content as { text: string }[])[0]!.text.includes('system artifact show'))
  assert.deepEqual(ids, [id], 'the malformed ID did not reach the Artifact lookup')
})

test('a late failure on an old Work read reuses the replacement MCP Host connection', async (t) => {
  const workId = 'work:example'
  const started = Promise.withResolvers<void>()
  const old = Promise.withResolvers<never>()
  let opened = 0
  const request = await sessionRequest(t, async () => {
    const connection = ++opened
    return {
      async call(method, params) {
        assert.equal(method, 'work.events')
        const { after } = params as { after: number }
        assert.deepEqual(params, { workId, after })
        if (connection === 1 && after === 0) {
          started.resolve()
          return old.promise
        }
        if (connection === 1) throw new NotRunning('the old Host closed the connection')
        return { events: [{ seq: after + 1 }], status: 'running' }
      },
      close() {},
    }
  })
  const read = async (after: number) => {
    const reply = await request('tools/call', { name: 'work.events', arguments: { workId, after, page: true } })
    assert.ok('result' in reply)
    assert.equal(reply.result.isError, undefined)
    assert.deepEqual(reply.result.structuredContent, { events: [{ seq: after + 1 }], status: 'running', hasMore: false })
  }
  const late = read(0)
  await started.promise
  try {
    await read(1)
  } finally {
    old.reject(new NotRunning('the old Host closed the connection'))
    await late
  }
  assert.equal(opened, 2, 'the late reply must not evict an unrelated healthy replacement')
})

async function verifyAgain(t: TestContext, record: { id: string; state: object; events: object[] }) {
  const params = { name: 'work.verifyAgain', arguments: { workId: record.id, step: 'verify' } }
  const response = await request(t, 'tools/call', params, async (_who, _onCode, operator) => ({
    async call(method) {
      if (method === 'approval.policy') return { clients: ['stub'], verifyAgain: true }
      assert.equal(operator, true)
      assert.equal(method, params.name)
      return record
    },
    close() {},
  }))
  assert.ok('result' in response)
  const { content, structuredContent, isError } = response.result
  return { text: (content as { text: string }[])[0]!.text, structuredContent, isError }
}

test('work.verifyAgain trims the oldest events in the operator result without changing the Work', async (t) => {
  const record = { id: 'work:retry', state: { status: 'running' }, events: [{ seq: 1, detail: 'x'.repeat(40_000) }, { seq: 2 }] }
  const { text, structuredContent, isError } = await verifyAgain(t, record)
  assert.equal(isError, undefined)
  assert.ok(Buffer.byteLength(text) <= 32 * 1024)
  assert.deepEqual(JSON.parse(text), structuredContent)
  assert.deepEqual((structuredContent as typeof record).events, [{ seq: 2 }])
  assert.equal((structuredContent as { omittedEvents: number }).omittedEvents, 1)
  assert.equal(record.events.length, 2)
})

test('work.verifyAgain with oversized state points to a read, not another attempt', async (t) => {
  const record = { id: 'work:retry', state: { status: 'running', detail: '\uFFFD'.repeat(13_000) }, events: [] }
  const { text, structuredContent, isError } = await verifyAgain(t, record)
  assert.equal(isError, true)
  assert.equal(structuredContent, undefined)
  assert.ok(text.includes('system work show'))
  // Keep literal replacement characters, not a partial UTF-8 sequence at the cut.
  const prefix = text.split('\n')[0]!
  assert.ok(JSON.stringify(record).startsWith(prefix))
  assert.ok(Buffer.byteLength(prefix) >= 32 * 1024 - 2)
  assert.ok(Buffer.byteLength(prefix) <= 32 * 1024)
})

async function cutWrite(t: TestContext, name: string, args: Record<string, unknown>, result: object) {
  const response = await request(t, 'tools/call', { name, arguments: args }, async () => ({
    async call(method) {
      assert.equal(method, name)
      return result
    },
    close() {},
  }))
  assert.ok('result' in response)
  const { content, structuredContent, isError } = response.result
  assert.equal(isError, true)
  assert.equal(structuredContent, undefined)
  const marker = (content as { text: string }[])[0]!.text.split('\n').at(-1)!
  assert.ok(!marker.includes(name), marker)
  return marker
}

test('work.submit with oversized state directs the caller to read the admitted Work, not submit it again', async (t) => {
  const record = { id: 'work:admitted', state: { status: 'running', detail: 'x'.repeat(40_000) }, events: [] }
  const marker = await cutWrite(t, 'work.submit', { capabilities: ['repo.write'], run: false }, record)
  assert.ok(marker.includes('system work show'), marker)
})

test('oversized Item writes direct the caller to the stored Item, not another write', async (t) => {
  const id = 'i-42'
  for (const name of ['item.new', 'item.update']) {
    const item = {
      ...(name === 'item.new' ? {} : { id }),
      title: 'Update docs',
      goal: 'x'.repeat(40_000),
      anchors: [],
      files: [],
      tests: [],
      doneWhen: [],
      entryNone: 'docs',
    }
    const stored = { path: `store:${id}`, yaml: JSON.stringify({ ...item, id }), id, warnings: [] }
    const marker = await cutWrite(t, name, { repository: 'project', item }, stored)
    assert.ok(marker.includes('system items show'), marker)
  }
})

test('oversized milestone.merge keeps the Work ID even when the batch list pushes it past the cut', async (t) => {
  const work = { id: 'work:integration', state: { status: 'running' }, events: [] }
  const args = { repository: 'project', branch: 'm/docs', workflow: 'id: integration\nversion: 1' }
  const marker = await cutWrite(t, 'milestone.merge', args, { items: Array.from({ length: 5000 }, (_, i) => `i-${i}`), work })
  assert.ok(marker.includes('system work show') && marker.includes(work.id), marker)
})
