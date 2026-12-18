/**
 * `system mcp` serves only MCP 2026-07-28 (ADR-0034, Item mcpv2-2), through a real Host: a pinned client discovers it, calls `status`; a 2025 `initialize` is refused
 * with -32022 naming the one era it serves. `system mcp` serves no resource subscriptions and tells a session with no version to reconnect (ADR-0035, Item mcpexec-1).
 */
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import { after, before, test } from 'node:test'
import { stringify } from 'yaml'
import { MAX_FRAME, VERSION, connect } from '../../host-protocol/src/index.ts'
import { socketPath } from '../../host-protocol/src/socket.ts'
import { connectMcp, type McpClient } from '../support/mcp.ts'
import { entryOf, repo, systemCli } from '../support/cli.ts'
import { withFakes } from '../support/fakes.ts'
import { gitIn } from '../support/repo.ts'
import { storeHostConfig } from '../support/host-config.ts'

const cli = systemCli('system-mcp-2026', { SYSTEM_OPERATOR_ID: 'tester' })
const home = cli.home
let project = ''
let client: McpClient

before(async () => {
  assert.equal(cli.run(['init']).status, 0)
  writeFileSync(join(home, 'profiles', 'system', 'cordis.patch.yml'), withFakes({ workers: ['repo.write'] }))
  await cli.start({ env: { SYSTEM_FAKE_FAIL: 'boom', SYSTEM_FAKE_SIGNIN_LOG: join(home, 'signin.log') } })
  project = realpathSync(mkdtempSync(join(home, 'repo-')))
  const git = (...args: string[]) => gitIn(project, args)
  git('init', '--quiet', '-b', 'dev')
  mkdirSync(join(project, '.system', 'items'), { recursive: true })
  storeHostConfig(cli, project, 'checks:\n  - name: ok\n    run: "true"\n')
  writeFileSync(join(project, 'README.md'), 'Aim: smoke test\n')
  writeFileSync(
    join(project, '.system', 'items', 'o-1.yaml'),
    stringify({
      id: 'o-1',
      title: 'Output',
      goal: 'Carry out o-1',
      anchors: [{ path: 'README.md', excerpt: 'Aim:' }],
      files: [{ path: 'README.md', why: 'smoke test' }],
      tests: [{ path: 'tests/o-1.test.ts', name: 'o-1' }],
      entryNone: 'smoke test',
      doneWhen: [{ text: 'it passes' }],
    }),
  )
  git('add', '.')
  git('commit', '--quiet', '-m', 'init')
  cli.migrate(project)
})

after(async () => {
  await client?.close()
  await cli.stop()
  rmSync(home, { recursive: true, force: true })
})

test('mcpv2-2: a client pinned to 2026-07-28 discovers system mcp and calls status; a 2025 initialize is refused with -32022', async () => {
  const connected = await connectMcp({
    args: [entryOf(repo), 'mcp'],
    env: cli.env as Record<string, string>,
    name: 'mcp-2026',
    listen: { toolsListChanged: true },
  })
  client = connected.client
  assert.deepEqual(connected.subscription?.honoredFilter, { toolsListChanged: true })

  // server/discover: the capabilities and the instructions.
  assert.equal(client.getDiscoverResult()?.supportedVersions.includes('2026-07-28'), true)
  assert.equal(client.getServerCapabilities()?.tools?.listChanged, true)
  assert.match(client.getInstructions() ?? '', /durable work control plane/)

  const status = await client.callTool({ name: 'status', arguments: { repository: project } })
  assert.notEqual(status.isError, true, JSON.stringify(status.content))
  assert.ok(status.structuredContent)

  // A 2025 initialize line: -32022, and the one revision served.
  const child = spawn(process.execPath, [entryOf(repo), 'mcp'], { env: cli.env as Record<string, string>, stdio: ['pipe', 'pipe', 'ignore'] })
  try {
    const answer = new Promise<any>((resolve, reject) => {
      createInterface({ input: child.stdout }).once('line', (line) => resolve(JSON.parse(line)))
      child.once('error', reject)
    })
    child.stdin.write(
      `${JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'old', version: '0' } } })}\n`,
    )
    const reply = await answer
    assert.equal(reply.error.code, -32022)
    assert.deepEqual(reply.error.data.supported, ['2026-07-28'])
    assert.match(reply.error.message, /\/mcp/)
  } finally {
    child.kill()
  }
})

test('mcpexec-1: through a real Host, a request naming no protocol version gets -32602 telling the session to reconnect, and a listen naming a resource is refused while a toolsListChanged listen is acknowledged', async () => {
  const child = spawn(process.execPath, [entryOf(repo), 'mcp'], { env: cli.env as Record<string, string>, stdio: ['pipe', 'pipe', 'ignore'] })
  try {
    const lines = createInterface({ input: child.stdout })[Symbol.asyncIterator]()
    const next = async () => JSON.parse((await lines.next()).value as string)
    const send = (message: object) => child.stdin.write(`${JSON.stringify(message)}\n`)
    send({ jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} })
    const reply = await next()
    assert.equal(reply.id, 1)
    // Since Item mcpspec-1 the missing field is -32602 (basic/index `_meta`); the reconnect message stays.
    assert.equal(reply.error.code, -32602)
    assert.match(reply.error.message, /\/mcp/)
  } finally {
    child.kill()
  }

  const refused = await connectMcp({ args: [entryOf(repo), 'mcp'], env: cli.env as Record<string, string>, name: 'mcp-refused' })
  try {
    assert.equal(refused.client.getServerCapabilities()?.resources?.subscribe, undefined)
    await assert.rejects(refused.client.listen({ resourceSubscriptions: ['system://work/work:x'] }), (error: any) => {
      assert.equal(error.code, -32602)
      assert.match(error.message, /no resource subscriptions/)
      return true
    })
    await assert.rejects(refused.client.listen({ toolsListChanged: true, resourceSubscriptions: ['system://work/work:x'] }), /no resource subscriptions/)
    const listen = await refused.client.listen({ toolsListChanged: true })
    assert.deepEqual(listen.honoredFilter, { toolsListChanged: true })
    await listen.close()
  } finally {
    await refused.client.close()
  }
})

test('mcpexec-2: through a real Host, system mcp lists no work_watch or work_unwatch tool, and the Host refuses work.watch as an unknown method', async () => {
  const connected = await connectMcp({ args: [entryOf(repo), 'mcp'], env: cli.env as Record<string, string>, name: 'mcp-tools' })
  const names = await connected.client
    .listTools()
    .then((listed) => listed.tools.map((tool) => tool.name))
    .finally(() => connected.client.close())
  assert.ok(names.includes('work.events'), 'the tools are listed')
  assert.deepEqual(
    names.filter((name) => /^work[._](watch|unwatch)$/.test(name)),
    [],
  )

  const socket = await connect(socketPath(cli.home))
  try {
    await socket.call('host.hello', { version: VERSION, caller: { type: 'agent', operatorId: 'a1' } })
    for (const method of ['work.watch', 'work.unwatch']) {
      await assert.rejects(socket.call(method, { workId: 'work:none' }), (error: { code: number }) => error.code === -32601)
    }
  } finally {
    socket.close()
  }
})

test('mcpappr-1/mcpdoc-1/i-56: caller guidance names the portable Item skill and prefers a clear requirement', () => {
  const instructions = (client.getInstructions() ?? '').replace(/\s+/g, ' ')
  assert.match(instructions, /skill `item-line`/)
  assert.doesNotMatch(instructions, /\.agents\/skills\//)
  assert.doesNotMatch(instructions, /~\/\.claude/)
  assert.match(instructions, /a good Item is one whose requirement is clear, not one that is small \(ADR-0044\)/)
  assert.doesNotMatch(instructions, /fits one Worker attempt/)
})

/** A raw `system mcp` over stdio: the SDK client cannot offer the Tasks extension, so these tests send the 2026-07-28 envelope themselves. */
function rawMcp() {
  const child = spawn(process.execPath, [entryOf(repo), 'mcp'], { env: cli.env as Record<string, string>, stdio: ['pipe', 'pipe', 'ignore'] })
  const lines = createInterface({ input: child.stdout })[Symbol.asyncIterator]()
  let id = 0
  const request = async (method: string, params: Record<string, unknown>, tasks: boolean): Promise<any> => {
    const meta = {
      'io.modelcontextprotocol/protocolVersion': '2026-07-28',
      'io.modelcontextprotocol/clientInfo': { name: 'raw', version: '0' },
      'io.modelcontextprotocol/clientCapabilities': tasks ? { extensions: { 'io.modelcontextprotocol/tasks': {} } } : {},
    }
    id += 1
    child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params: { ...params, _meta: meta } })}\n`)
    const reply = JSON.parse((await lines.next()).value as string)
    assert.equal(reply.id, id)
    return reply
  }
  /** A request sent and not waited for: its id. */
  const post = (method: string, params: Record<string, unknown>): number => {
    const meta = {
      'io.modelcontextprotocol/protocolVersion': '2026-07-28',
      'io.modelcontextprotocol/clientInfo': { name: 'raw', version: '0' },
      'io.modelcontextprotocol/clientCapabilities': {},
    }
    id += 1
    child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params: { ...params, _meta: meta } })}\n`)
    return id
  }
  const cancel = (requestId: number) => child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', method: 'notifications/cancelled', params: { requestId } })}\n`)
  return { request, post, cancel, close: () => child.kill() }
}

/** Waits until `done` holds, looking every 50 ms while the test runs (the test's own bound ends a wait that never ends). */
async function until(done: () => boolean | Promise<boolean>): Promise<void> {
  while (!(await done())) await new Promise((resolve) => setTimeout(resolve, 50))
}
const signinLog = () => (existsSync(join(home, 'signin.log')) ? readFileSync(join(home, 'signin.log'), 'utf8') : '')

const TASKS = 'io.modelcontextprotocol/tasks'

test('mcptask-1: through a real Host, a work.submit that offers Tasks gets a task named by the Work ID, and tasks/get reports it working then completed with the Work record inline', async () => {
  const mcp = rawMcp()
  try {
    const discovered = await mcp.request('server/discover', {}, true)
    assert.ok(discovered.result.capabilities.extensions[TASKS], JSON.stringify(discovered))

    // Admitted and not run: a running Work is `working`.
    const submitted = await mcp.request('tools/call', { name: 'work.submit', arguments: { capabilities: ['repo.write'], run: false } }, true)
    assert.equal(submitted.result.resultType, 'task', JSON.stringify(submitted))
    const taskId = submitted.result.taskId as string
    assert.match(taskId, /^work/)
    for (const field of ['status', 'createdAt', 'lastUpdatedAt', 'pollIntervalMs']) assert.notEqual(submitted.result[field], undefined, field)
    assert.equal(submitted.result.ttlMs, null)
    assert.equal(submitted.result.status, 'working')

    const working = await mcp.request('tasks/get', { taskId }, true)
    assert.equal(working.result.taskId, taskId)
    assert.equal(working.result.status, 'working')
    assert.equal(working.result.result, undefined)

    // Cancelled: `cancelled` (mcptask-3).
    const cancelled = await mcp.request('tools/call', { name: 'work.cancel', arguments: { workId: taskId } }, true)
    assert.notEqual(cancelled.result.resultType, 'task', 'only work.submit becomes a task')
    const ended = await mcp.request('tasks/get', { taskId }, true)
    assert.equal(ended.result.status, 'cancelled', JSON.stringify(ended))

    // A Work that runs to success: completed, not an error.
    const run = await mcp.request('tools/call', { name: 'work.submit', arguments: { capabilities: ['repo.write'] } }, true)
    const runId = run.result.taskId as string
    let done: any
    for (let i = 0; i < 600; i += 1) {
      done = await mcp.request('tasks/get', { taskId: runId }, true)
      if (done.result.status !== 'working') break
      await new Promise((resolve) => setTimeout(resolve, 100))
    }
    assert.equal(done.result.status, 'completed', JSON.stringify(done))
    assert.notEqual(done.result.result.isError, true)
    assert.equal(JSON.parse(done.result.result.content[0].text).state.status, 'succeeded')
  } finally {
    mcp.close()
  }
})

test('mcptask-1: a work.submit without the Tasks extension gets the Work record as before; tasks/get without the extension gets -32021 and for an unknown ID -32602', async () => {
  const mcp = rawMcp()
  try {
    const plain = await mcp.request('tools/call', { name: 'work.submit', arguments: { capabilities: ['repo.write'], run: false } }, false)
    assert.notEqual(plain.result.resultType, 'task')
    assert.equal(plain.result.isError, undefined)
    const record = JSON.parse(plain.result.content[0].text)
    assert.match(record.id, /^work/)

    const refused = await mcp.request('tasks/get', { taskId: record.id }, false)
    assert.equal(refused.error.code, -32021)
    // basic/index, error -32021 MissingRequiredClientCapability: `data.requiredCapabilities` lists what is missing (MUST).
    assert.deepEqual(refused.error.data, { requiredCapabilities: { extensions: { 'io.modelcontextprotocol/tasks': {} } } })

    const unknown = await mcp.request('tasks/get', { taskId: 'work:nothing' }, true)
    assert.equal(unknown.error.code, -32602)

    // Another tool, with the extension, answers as before.
    const listed = await mcp.request('tools/call', { name: 'work.list', arguments: {} }, true)
    assert.notEqual(listed.result.resultType, 'task')
    assert.ok(Array.isArray(JSON.parse(listed.result.content[0].text)))
  } finally {
    mcp.close()
  }
})

test('mcptask-5: a subscriptions/listen naming taskIds from a client that did not offer Tasks gets -32021 with data.requiredCapabilities', async () => {
  const mcp = rawMcp()
  try {
    // tasks.md "Task Status Notifications": a listen with `taskIds` from a client without the extension MUST get -32021.
    const refused = await mcp.request('subscriptions/listen', { notifications: { taskIds: ['work:x'] } }, false)
    assert.equal(refused.error?.code, -32021, JSON.stringify(refused))
    assert.deepEqual(refused.error.data, { requiredCapabilities: { extensions: { [TASKS]: {} } } })
  } finally {
    mcp.close()
  }
})

test("mcptask-2: through a real Host, tasks/cancel of a running Work's task cancels the Work and acknowledges; for an ended Work it acknowledges and changes nothing; an unknown ID gets -32602", async () => {
  const mcp = rawMcp()
  try {
    const submitted = await mcp.request('tools/call', { name: 'work.submit', arguments: { capabilities: ['repo.write'], run: false } }, true)
    const taskId = submitted.result.taskId as string

    const refused = await mcp.request('tasks/cancel', { taskId }, false)
    assert.equal(refused.error.code, -32021)
    assert.deepEqual(refused.error.data, { requiredCapabilities: { extensions: { 'io.modelcontextprotocol/tasks': {} } } })

    const cancelled = await mcp.request('tasks/cancel', { taskId }, true)
    assert.deepEqual(cancelled.result, { resultType: 'complete' }, JSON.stringify(cancelled))
    const ended = await mcp.request('tasks/get', { taskId }, true)
    assert.equal(ended.result.status, 'cancelled', JSON.stringify(ended))

    // Cancelling it again leaves it as it is.
    const again = await mcp.request('tasks/cancel', { taskId }, true)
    assert.deepEqual(again.result, { resultType: 'complete' }, JSON.stringify(again))

    // A Work that ran to success stays succeeded.
    const run = await mcp.request('tools/call', { name: 'work.submit', arguments: { capabilities: ['repo.write'] } }, true)
    const runId = run.result.taskId as string
    let done: any
    for (let i = 0; i < 600; i += 1) {
      done = await mcp.request('tasks/get', { taskId: runId }, true)
      if (done.result.status !== 'working') break
      await new Promise((resolve) => setTimeout(resolve, 100))
    }
    assert.equal(done.result.status, 'completed', JSON.stringify(done))
    const ack = await mcp.request('tasks/cancel', { taskId: runId }, true)
    assert.deepEqual(ack.result, { resultType: 'complete' }, JSON.stringify(ack))
    const after = await mcp.request('tasks/get', { taskId: runId }, true)
    assert.equal(after.result.result.structuredContent.state.status, 'succeeded')

    const unknown = await mcp.request('tasks/cancel', { taskId: 'work:nothing' }, true)
    assert.equal(unknown.error.code, -32602)
  } finally {
    mcp.close()
  }
})

test('mcptask-3: through a real Host, a Work cancelled through work.cancel reads as a cancelled task, and a failed Work still reads completed with isError', async () => {
  const mcp = rawMcp()
  try {
    const submitted = await mcp.request('tools/call', { name: 'work.submit', arguments: { capabilities: ['repo.write'], run: false } }, true)
    const taskId = submitted.result.taskId as string
    await mcp.request('tools/call', { name: 'work.cancel', arguments: { workId: taskId, reason: 'no longer needed' } }, true)
    const ended = await mcp.request('tasks/get', { taskId }, true)
    assert.equal(ended.result.status, 'cancelled', JSON.stringify(ended))
    assert.match(ended.result.statusMessage, /no longer needed/)
    assert.equal(ended.result.result, undefined)

    // A Work that fails: a Workflow whose one step the fake Worker is scripted to fail (SYSTEM_FAKE_FAIL=boom).
    const workflow = 'schema: system.workflow/v1\nid: boom\nversion: 1\nsteps:\n  - id: boom\n    capabilities: [repo.write]\n    outputs: [out]\n'
    const failing = await mcp.request('tools/call', { name: 'work.submit', arguments: { workflow } }, true)
    const failedId = (failing.result.taskId ?? failing.result.structuredContent?.id) as string
    assert.ok(failedId, JSON.stringify(failing))
    let done: any
    for (let i = 0; i < 600; i += 1) {
      done = await mcp.request('tasks/get', { taskId: failedId }, true)
      if (done.result.status !== 'working') break
      await new Promise((resolve) => setTimeout(resolve, 100))
    }
    assert.equal(done.result.status, 'completed', JSON.stringify(done))
    assert.equal(done.result.result.isError, true)
    assert.equal(done.result.result.structuredContent.state.status, 'failed')
  } finally {
    mcp.close()
  }
})

test('mcpcancel-1: through a real Host, a cancelled workers.loginWait ends its wait and gets no response, and the next request is answered', async () => {
  const mcp = rawMcp()
  try {
    const waiting = mcp.post('tools/call', { name: 'workers.loginWait', arguments: { ref: 'fake-worker' } })
    await until(() => signinLog().includes('wait fake-worker'))
    mcp.cancel(waiting)
    // The wait is ended on the Host as its own cancel path does.
    await until(() => signinLog().includes('cancel fake-worker'))
    // The next line is the next request's answer: the cancelled one got none.
    const next = await mcp.request('tools/call', { name: 'work.list', arguments: {} }, false)
    assert.ok(Array.isArray(JSON.parse(next.result.content[0].text)))
  } finally {
    mcp.close()
  }
})

test('mcpcancel-1: through a real Host, a write cancelled after it was sent is recorded by the Host once and gets no response', async () => {
  const mcp = rawMcp()
  const count = async () => {
    const listed = await mcp.request('tools/call', { name: 'work.list', arguments: {} }, false)
    return (JSON.parse(listed.result.content[0].text) as unknown[]).length
  }
  try {
    const before = await count()
    const written = mcp.post('tools/call', { name: 'work.submit', arguments: { capabilities: ['repo.write'], run: false } })
    mcp.cancel(written)
    // The Host finishes the write and records it once.
    let seen = before
    await until(async () => (seen = await count()) > before)
    assert.equal(seen, before + 1)
    // Only its response is not sent: the next line is the next request's answer.
    assert.equal(await count(), before + 1)
  } finally {
    mcp.close()
  }
})

/** The `_meta` of a 2026-07-28 request; `version` is left out when undefined. */
const metaOf = (version?: string) => ({
  ...(version === undefined ? {} : { 'io.modelcontextprotocol/protocolVersion': version }),
  'io.modelcontextprotocol/clientCapabilities': {},
  'io.modelcontextprotocol/clientInfo': { name: 'raw', version: '0' },
})

/** Send raw requests to a `system mcp` and read one answer for each, by id. */
async function raw(requests: { method: string; params?: object; version?: string | null }[]): Promise<any[]> {
  const child = spawn(process.execPath, [entryOf(repo), 'mcp'], { env: cli.env as Record<string, string>, stdio: ['pipe', 'pipe', 'ignore'] })
  try {
    const lines = createInterface({ input: child.stdout })[Symbol.asyncIterator]()
    const answers: any[] = []
    for (const [index, request] of requests.entries()) {
      child.stdin.write(
        `${JSON.stringify({ jsonrpc: '2.0', id: index + 1, method: request.method, params: { ...request.params, _meta: metaOf(request.version === null ? undefined : (request.version ?? '2026-07-28')) } })}\n`,
      )
      answers.push(JSON.parse((await lines.next()).value as string))
    }
    return answers
  } finally {
    child.kill()
  }
}

test("mcpspec-1: through a real Host, an unknown resource and a request naming no protocol version get the spec's error codes", async () => {
  const [missing, unsupported, unknown, list1, list2, discover, resources, templates] = await raw([
    { method: 'tools/list', version: null },
    { method: 'server/discover', version: '0000-00-00' },
    { method: 'resources/read', params: { uri: 'system://nothing' } },
    { method: 'tools/list' },
    { method: 'tools/list' },
    { method: 'server/discover' },
    { method: 'resources/list' },
    { method: 'resources/templates/list' },
  ])
  // basic/index `_meta`: a request missing a required field gets -32602; basic/versioning: an unsupported version gets -32022 with data.supported.
  assert.equal(missing.error.code, -32602)
  assert.match(missing.error.message, /\/mcp/)
  assert.equal(unsupported.error.code, -32022)
  assert.deepEqual(unsupported.error.data.supported, ['2026-07-28'])
  // server/resources, Error Handling: a resource that does not exist gets -32602 with data.uri.
  assert.equal(unknown.error.code, -32602)
  assert.equal(unknown.error.data.uri, 'system://nothing')
  // utilities/caching: ttlMs >= 0 and cacheScope on these results; 0 is immediately stale, so a client never keeps a tools/list (it varies with the
  // Operator socket and the client) past the server's next change.
  for (const answer of [discover, resources, templates, list1]) {
    assert.equal(answer.result.ttlMs, 0)
    assert.equal(answer.result.cacheScope, 'private')
  }
  // Match the same package version that `system --version` reads.
  const { version } = JSON.parse(readFileSync(join(repo, 'packages', 'cli', 'package.json'), 'utf8')) as { version: string }
  const info = discover.result.serverInfo ?? discover.result._meta['io.modelcontextprotocol/serverInfo']
  assert.equal(info.name, 'system')
  assert.equal(info.version, version)
  // A deterministic order.
  assert.deepEqual(
    list1.result.tools.map((t: { name: string }) => t.name),
    list2.result.tools.map((t: { name: string }) => t.name),
  )
})

test('i-124: a large Work trims the retry result and recovers complete events through opt-in pages', async () => {
  const connected = await connectMcp({ args: [entryOf(repo), 'mcp'], env: cli.env as Record<string, string>, name: 'mcp-write-trim' })
  try {
    const sdk = connected.client
    type Reply = { isError?: boolean; structuredContent?: { id: string; omittedEvents?: number; events: unknown[] }; content: { text: string }[] }
    const submitted = (await sdk.callTool({ name: 'work.submit', arguments: { capabilities: ['repo.write'], run: false } })) as Reply
    const workId = submitted.structuredContent!.id
    const reason = 'r'.repeat(20_000)
    const cancelled = (await sdk.callTool({ name: 'work.cancel', arguments: { workId, reason } })) as Reply
    assert.notEqual(cancelled.isError, true)
    const r = (await sdk.callTool({ name: 'work.retry', arguments: { workId, step: 'task', reason } })) as Reply
    assert.notEqual(r.isError, true, r.content[0]!.text.slice(0, 200))
    assert.equal(r.structuredContent?.id, workId)
    assert.ok(r.structuredContent!.omittedEvents! > 0)
    assert.ok(Buffer.byteLength(JSON.stringify(r.structuredContent)) <= 32 * 1024)
    const cut = (await sdk.callTool({ name: 'work.events', arguments: { workId } })) as {
      isError?: boolean
      structuredContent?: unknown
      content: { text: string }[]
    }
    assert.equal(cut.isError, true)
    assert.equal(cut.structuredContent, undefined)
    const marker = cut.content[0]!.text.split('\n').at(-1)!
    assert.match(marker, /^\[cut: /)
    assert.match(marker, /work\.events/)
    assert.match(marker, /page: true/)

    // Retry returned once running. Compare against a settled ledger snapshot, not a moving tail.
    const finished = await cli.runAsync(['work', 'wait', workId]).done
    assert.equal(finished.status, 0, finished.stderr)
    const shown = cli.run(['work', 'show', workId, '--ndjson'])
    assert.equal(shown.status, 0, shown.stderr)
    type Event = { seq: number }
    const full = JSON.parse(shown.stdout) as { events: Event[]; state: { status: string } }
    type Page = { events: Event[]; status: string; hasMore: boolean; nextAfter?: number }
    const readPage = async (after?: number): Promise<Page> => {
      const result = (await sdk.callTool({
        name: 'work.events',
        arguments: { workId, page: true, ...(after === undefined ? {} : { after }) },
      })) as { isError?: boolean; structuredContent?: Page; content: { text: string }[] }
      const text = result.content[0]!.text
      assert.notEqual(result.isError, true, text.slice(0, 200))
      assert.ok(result.structuredContent)
      assert.equal(result.structuredContent.status, full.state.status)
      assert.ok(Buffer.byteLength(text) <= 32 * 1024)
      assert.deepEqual(JSON.parse(text), result.structuredContent)
      return result.structuredContent
    }
    const events: Event[] = []
    let page = await readPage()
    assert.equal(page.hasMore, true)
    for (let after = -1; ; ) {
      assert.ok(page.events.length > 0)
      events.push(...page.events)
      if (!page.hasMore) {
        assert.equal(page.nextAfter, undefined)
        break
      }
      assert.ok(events.length < full.events.length)
      const next = page.events.at(-1)!.seq
      assert.equal(page.nextAfter, next)
      assert.ok(next > after)
      after = next
      page = await readPage(after)
    }
    assert.deepEqual(events, full.events)

    const status = (await sdk.callTool({ name: 'status', arguments: { repository: project } })) as {
      isError?: boolean
      structuredContent?: unknown
      content: { text: string }[]
    }
    assert.notEqual(status.isError, true)
    assert.ok(status.structuredContent)
  } finally {
    await connected.client.close()
  }
})

test("an artifact.put over one frame through system mcp is an error result with the Host's invalid-request text, not a not-running Host", async () => {
  const connected = await connectMcp({ args: [entryOf(repo), 'mcp'], env: cli.env as Record<string, string>, name: 'mcp-frame' })
  try {
    const put = (await connected.client.callTool({ name: 'artifact.put', arguments: { data: 'A'.repeat(MAX_FRAME) } })) as {
      isError?: boolean
      content: { text: string }[]
    }
    assert.equal(put.isError, true)
    const text = put.content.map((part) => part.text).join('\n')
    assert.match(text, /invalid request: a line is larger than/)
    assert.doesNotMatch(text, /not running/)
  } finally {
    await connected.client.close()
  }
})

test('mcptask-4: a task resolves after a Host restart and from a new system mcp: the task is the Work, no task ledger is kept', async () => {
  const first = rawMcp()
  let taskId: string
  try {
    const submitted = await first.request('tools/call', { name: 'work.submit', arguments: { capabilities: ['repo.write'], run: false } }, true)
    assert.equal(submitted.result.resultType, 'task', JSON.stringify(submitted))
    taskId = submitted.result.taskId as string
    // Ended before the restart, so its state is fixed (a Work still running is carried on by the Host after a restart, ADR-0007).
    const cancelled = await first.request('tasks/cancel', { taskId }, true)
    assert.deepEqual(cancelled.result, { resultType: 'complete' }, JSON.stringify(cancelled))
    // The Host restarts (its store survives); the same system mcp reconnects on its next call (mcp-1).
    await cli.start({ env: { SYSTEM_FAKE_FAIL: 'boom', SYSTEM_FAKE_SIGNIN_LOG: join(home, 'signin.log') } })
    const again = await first.request('tasks/get', { taskId }, true)
    assert.equal(again.result.taskId, taskId, JSON.stringify(again))
    assert.equal(again.result.status, 'cancelled', JSON.stringify(again))
  } finally {
    first.close()
  }
  // A new system mcp (a replaced server, as after `system update`) knows the task only through the Host.
  const second = rawMcp()
  try {
    const known = await second.request('tasks/get', { taskId }, true)
    assert.equal(known.result.taskId, taskId, JSON.stringify(known))
    assert.equal(known.result.status, 'cancelled', JSON.stringify(known))
  } finally {
    second.close()
  }
})
