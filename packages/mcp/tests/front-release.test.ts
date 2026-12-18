/** `system mcp` follows the install's `current` link (ADR-0035): a release with no `bin` leaves the running server serving, and stderr names the release once. */
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdirSync, mkdtempSync, realpathSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import { test } from 'node:test'
import { pathToFileURL } from 'node:url'
import { connectMcp, type McpClient } from '../../testing/support/mcp.ts'
import { memoryArtifacts } from '../../testing/support/memory.ts'
import { VERDICT_KIND, verdictSchema, type Verdict } from '@system/work'
import { fold, type NewEvent, type WorkRecord } from '../../work/src/record.ts'

test('a current release without a bin field leaves the running server serving and names the release on stderr', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'mcp-follow-'))
  try {
    const old = join(dir, 'releases', 'old')
    const bare = join(dir, 'releases', 'bare')
    for (const release of [old, bare]) mkdirSync(join(release, 'packages', 'cli'), { recursive: true })
    writeFileSync(join(bare, 'packages', 'cli', 'package.json'), '{"name":"@system/cli"}')
    const current = join(dir, 'current')
    symlinkSync(old, current)
    const lib = pathToFileURL(join(import.meta.dirname, '..', 'lib', 'mcp.js')).href
    const script = `import { runMcp } from ${JSON.stringify(lib)}\nprocess.exit(await runMcp([], '/nowhere', async () => { throw new Error('no host') }, { install: ${JSON.stringify(current)}, pollMs: 50 }))`
    const child = spawn(process.execPath, ['--input-type=module', '-e', script], { stdio: ['pipe', 'pipe', 'pipe'] })
    let stderr = ''
    child.stderr.on('data', (chunk) => (stderr += chunk))
    const answers = createInterface({ input: child.stdout })[Symbol.asyncIterator]()
    const ask = async (id: number) => {
      child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method: 'tools/list' })}\n`)
      const { value } = await answers.next()
      return JSON.parse(value as string) as { id: number; error?: { code: number } }
    }
    assert.equal((await ask(1)).id, 1)
    symlinkSync(bare, join(dir, 'current.tmp'))
    renameSync(join(dir, 'current.tmp'), current)
    for (let n = 2; !stderr.includes('declares no `bin`'); n++) {
      assert.equal((await ask(n)).id, n, 'the running server still answers')
      await new Promise((r) => setTimeout(r, 20))
    }
    assert.ok(stderr.includes(`the release ${realpathSync(bare)} declares no \`bin\``), stderr)
    await new Promise((r) => setTimeout(r, 200))
    assert.equal((await ask(100)).id, 100)
    assert.equal(stderr.split('declares no `bin`').length - 1, 1, `named once: ${stderr}`)
    child.stdin.end()
    await new Promise((r) => child.on('exit', r))
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('the stdio front reports an unsupported Task poll version even after a valid request', async () => {
  const lib = pathToFileURL(join(import.meta.dirname, '..', 'lib', 'mcp.js')).href
  const script = `import { runMcp } from ${JSON.stringify(lib)}\nprocess.exit(await runMcp([], '/nowhere', async () => { throw new Error('no host') }))`
  const child = spawn(process.execPath, ['--input-type=module', '-e', script], { stdio: ['pipe', 'pipe', 'ignore'] })
  try {
    const lines = createInterface({ input: child.stdout })[Symbol.asyncIterator]()
    const _meta = {
      'io.modelcontextprotocol/protocolVersion': '0000-00-00',
      'io.modelcontextprotocol/clientInfo': { name: 'raw', version: '0' },
      'io.modelcontextprotocol/clientCapabilities': { extensions: { 'io.modelcontextprotocol/tasks': {} } },
    }
    const supported = { ..._meta, 'io.modelcontextprotocol/protocolVersion': '2026-07-28' }
    child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list', params: { _meta: supported } })}\n`)
    assert.ok(JSON.parse((await lines.next()).value as string).result.tools)
    child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tasks/get', params: { taskId: 'work:poll', _meta } })}\n`)
    const reply = JSON.parse((await lines.next()).value as string)
    assert.equal(reply.error?.code, -32022)
    assert.deepEqual(reply.error.data.supported, ['2026-07-28'])
  } finally {
    child.stdin.end()
  }
})

test('a fresh SDK client reopens the same Work and does not use a stale pass for the same subject', async () => {
  const workId = 'work:pilot'
  const criteria = `sha256:${'b'.repeat(64)}`
  const verifier = { ref: 'pilot/check', version: '1' }
  const { artifacts } = memoryArtifacts({ ...VERDICT_KIND, content: verdictSchema })
  const { id: subject } = await artifacts.putBytes({
    kind: 'file',
    schemaVersion: 1,
    classification: 'local-private',
    data: Buffer.from('fixture output'),
    mediaType: 'text/plain',
    workId,
    producer: { type: 'worker', ref: 'pilot/1' },
  })
  const stored = async (verdict: Verdict['verdict'], attemptId: string) =>
    artifacts.put({
      ...VERDICT_KIND,
      classification: 'local-private',
      producer: { type: 'verifier', ref: verifier.ref },
      workId,
      attemptId,
      content: { subject, criteria, capability: 'report.check', verifier, verdict, reason: verdict, evidence: [] },
    })
  const passId = (await stored('pass', 'verify-1')).id
  const unclearId = (await stored('inconclusive', 'verify-2')).id
  assert.notEqual(passId, unclearId)
  const dispatch = (stepId: string, attemptId: string, executor: 'worker' | 'verifier'): NewEvent => ({
    type: 'dispatched',
    stepId,
    attemptId,
    executor,
    capability: 'pilot',
    selected: 'pilot/1',
    candidates: [],
    inputs: {},
  })
  const observed = (attemptId: string): NewEvent => ({
    type: 'observed',
    stepId: 'implement',
    attemptId,
    status: 'succeeded',
    outputs: { change: subject },
    usage: { state: 'unknown' },
  })
  const verified = (attemptId: string, verdictId: string, verdict: Verdict['verdict']): NewEvent => ({
    type: 'verified',
    stepId: 'verify',
    attemptId,
    subject,
    criteria,
    verifier,
    verdict,
    verdictId,
    reason: verdict,
    evidence: [],
  })
  const held = (hold: 'approval' | 'inconclusive'): NewEvent => ({
    type: 'terminal',
    outcome: 'held',
    awaiting: 'accept',
    hold,
    reason: hold,
    results: {},
  })
  const first: NewEvent[] = [
    {
      type: 'admitted',
      caller: { type: 'agent', operatorId: 'pilot' },
      specId: `sha256:${'c'.repeat(64)}`,
      criteria: { verify: criteria },
      source: { kind: 'workflow-file' },
    },
    dispatch('implement', 'worker-1', 'worker'),
    observed('worker-1'),
    dispatch('verify', 'verify-1', 'verifier'),
    verified('verify-1', passId, 'pass'),
    held('approval'),
  ]
  const reopened: NewEvent[] = [
    ...first,
    { type: 'reopened', stepId: 'implement', reset: ['verify', 'accept'], reason: 'recheck' },
    dispatch('implement', 'worker-2', 'worker'),
    observed('worker-2'),
  ]
  const last = [...reopened, dispatch('verify', 'verify-2', 'verifier'), verified('verify-2', unclearId, 'inconclusive'), held('inconclusive')]
  const snapshot = (input: NewEvent[]): WorkRecord => {
    const events = input.map((event, seq) => ({ ...event, seq, at: new Date(seq * 1000).toISOString() }))
    return { id: workId, events, state: fold(['implement', 'verify', 'accept'], events) }
  }
  const index = Object.fromEntries([subject, passId, unclearId].map((id) => [id, artifacts.get(id)]))

  // These are actual stdio SDK calls and the real Work read operation rows; only the Host's durable snapshot is synthetic.
  const using = async (input: NewEvent[], inspect: (client: McpClient) => Promise<void>) => {
    const script = `import { runMcp } from ${JSON.stringify(new URL('../lib/mcp.js', import.meta.url).href)}
import { operations } from ${JSON.stringify(new URL('../../host-protocol/lib/operations.js', import.meta.url).href)}
const record = ${JSON.stringify(snapshot(input))}
const artifacts = ${JSON.stringify(index)}
const rows = operations({ artifact: id => artifacts[id] ?? { state: 'missing' } })
const host = { view: { get: id => id === record.id ? record : undefined, live: () => [] } }
const reads = new Set(['approval.policy', 'work.show', 'work.events', 'artifact.show'])
process.exit(await runMcp([], '/nowhere', async (caller, _onCode, operator) => {
  if (operator) throw new Error('the pilot does not open an Operator connection')
  return { async call(method, params) {
    if (!reads.has(method)) throw new Error('not a pilot read: ' + method)
    const row = rows[method]
    return row.handler(host, row.params.parse(params), caller)
  }, close() {} }
}))`
    const { client } = await connectMcp({ args: ['--input-type=module', '-e', script], env: process.env, name: 'pilot-sdk' })
    try {
      await inspect(client)
    } finally {
      await client.close()
    }
  }
  const tool = async <T>(client: McpClient, name: string, args: Record<string, unknown>) => {
    const reply = await client.callTool({ name, arguments: args })
    assert.notEqual(reply.isError, true, JSON.stringify(reply.content))
    assert.ok(reply.structuredContent)
    return reply.structuredContent as T
  }
  const show = (client: McpClient) => tool<WorkRecord>(client, 'work.show', { workId })
  const events = (client: McpClient, after: number) =>
    tool<{ events: WorkRecord['events']; status: string; hasMore: boolean }>(client, 'work.events', { workId, after, page: true })
  const verdict = async (client: McpClient, id: string) => {
    const { result } = await tool<{ result: { state: string; envelope: { id: string; kind: string; content: Verdict } } }>(client, 'artifact.show', { id })
    assert.deepEqual([result.state, result.envelope.id, result.envelope.kind], ['stored', id, 'verdict'])
    const { verdict: outcome, ...binding } = result.envelope.content
    assert.deepEqual([binding.subject, binding.criteria, binding.verifier], [subject, criteria, verifier])
    return outcome
  }

  let after = -1
  await using(first, async (client) => {
    const { tools } = await client.listTools()
    assert.ok(tools.some((tool) => tool.name === 'work.show'))
    assert.ok(!tools.some((tool) => tool.name === 'approval.decide'))
    const record = await show(client)
    const hold = record.events.at(-1)
    assert.equal(record.id, workId)
    assert.deepEqual([record.state.status, record.state.awaiting, hold?.type === 'terminal' && hold.hold], ['held', 'accept', 'approval'])
    assert.equal(record.state.steps.verify?.verdict, 'pass')
    const current = record.events.findLast((event) => event.type === 'verified')
    assert.equal(current?.verdictId, passId)
    assert.equal(await verdict(client, current!.verdictId!), 'pass')
    after = hold!.seq
  })
  await using(reopened, async (client) => {
    const uri = `system://work/${encodeURIComponent(workId)}`
    const { contents } = await client.readResource({ uri })
    const body = contents[0]!
    assert.equal(body.uri, uri)
    assert.ok('text' in body)
    const record = JSON.parse(body.text) as WorkRecord
    const page = await events(client, after)
    assert.equal(record.id, workId)
    assert.deepEqual([page.status, page.hasMore], ['running', false])
    assert.deepEqual(
      page.events.map((event) => event.type),
      ['reopened', 'dispatched', 'observed'],
    )
    const reset = page.events[0]
    assert.deepEqual(reset?.type === 'reopened' && reset.reset, ['verify', 'accept'])
    assert.equal(record.state.steps.implement?.outputs.change, subject)
    assert.equal(record.state.criteria.verify, criteria)
    assert.equal(record.state.steps.verify?.verdict, undefined)
    const historical = record.events.findLast((event) => event.type === 'verified')
    assert.equal(historical?.verdictId, passId)
    assert.equal(await verdict(client, historical!.verdictId!), 'pass', 'history is readable, not current evidence')
    after = page.events.at(-1)!.seq
  })
  await using(last, async (client) => {
    const page = await events(client, after)
    assert.deepEqual([page.status, page.hasMore], ['held', false])
    assert.deepEqual(
      page.events.map((event) => event.type),
      ['dispatched', 'verified', 'terminal'],
    )
    const found = page.events[1]
    assert.ok(found?.type === 'verified')
    const record = await show(client)
    const current = record.state.steps.verify
    assert.deepEqual([record.id, record.state.awaiting, current?.attempts.at(-1)], [workId, 'accept', found.attemptId])
    assert.deepEqual([current?.subject, current?.verdict, record.state.results], [found.subject, found.verdict, {}])
    assert.deepEqual([found.subject, found.criteria, found.verifier, found.verdictId, found.verdict], [subject, criteria, verifier, unclearId, 'inconclusive'])
    const hold = page.events.at(-1)
    assert.equal(hold?.type === 'terminal' && hold.hold, 'inconclusive')
    assert.equal(await verdict(client, found.verdictId!), 'inconclusive')
    const { result } = await tool<{ result: { state: string; envelope: { id: string; kind: string } } }>(client, 'artifact.show', { id: found.subject })
    assert.deepEqual([result.state, result.envelope.id, result.envelope.kind], ['stored', subject, 'file'])
    assert.deepEqual(
      record.events.filter((event) => event.type === 'admitted' || event.type === 'decided').map((event) => event.type),
      ['admitted'],
    )
  })
})
