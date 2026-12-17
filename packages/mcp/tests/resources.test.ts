import assert from 'node:assert/strict'
import { test } from 'node:test'
import { InMemoryTransport, type JSONRPCMessage } from '@modelcontextprotocol/server'
import { createMcpServer } from '../src/mcp.ts'

test('resources/read never labels an oversized Item list fragment as JSON', async (t) => {
  const uri = 'system://items/project'
  const session = createMcpServer('/nonexistent', async () => ({
    call: async () => ({ repository: 'project', items: [{ id: 'i-1', title: 'x'.repeat(40_000) }] }),
    close() {},
  }))
  const [peer, server] = InMemoryTransport.createLinkedPair()
  await session.server.connect(server)
  t.after(async () => {
    await peer.close()
    await session.close()
  })
  const reply = new Promise<JSONRPCMessage>((resolve) => {
    peer.onmessage = resolve
  })
  await peer.start()
  const _meta = {
    'io.modelcontextprotocol/protocolVersion': '2026-07-28',
    'io.modelcontextprotocol/clientInfo': { name: 'stub', version: '0' },
    'io.modelcontextprotocol/clientCapabilities': {},
  }
  await peer.send({ jsonrpc: '2.0', id: 1, method: 'resources/read', params: { uri, _meta } })
  const response = await reply
  assert.ok('error' in response, 'an incomplete JSON document cannot be a successful resource read')
  assert.equal(response.error.code, -32603)
  assert.deepEqual(response.error.data, { uri })
  assert.match(response.error.message, /items\.query/)
})
