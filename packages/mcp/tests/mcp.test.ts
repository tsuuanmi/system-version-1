/**
 * `system mcp`: the SDK's MCP client spawns
 * `system mcp` against a Host served in this process, over a fixture with
 * fake Workers.
 */
import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { createInterface } from 'node:readline'
import { mkdtempSync, mkdirSync, readFileSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { createServer, type Socket } from 'node:net'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import { connectMcp, type McpClient } from '../../testing/support/mcp.ts'
import { TASK_KIND, taskSchema } from '@system/work'
import { entryOf, repo } from '../../testing/support/cli.ts'
import { fixture } from '../../testing/support/fixture.ts'
import { memoryArtifacts } from '../../testing/support/memory.ts'
import { makeRepo } from '../../testing/support/repo.ts'
import { storedItems } from '../../work/tests/stored-items.ts'
import { NotRunning, RpcError, UPGRADING, VERSION, connect, paramsSchemaOf, serve, tableOf } from '../../host-protocol/src/index.ts'
import { createMcpServer } from '../src/mcp.ts'
import { operations, type Services } from '../../host-protocol/src/operations.ts'

const entry = entryOf(repo)
// A socket path is limited to about 100 bytes, and tmpdir() may be longer.
const home = mkdtempSync('/tmp/sm-')
const human = { type: 'human', operatorId: 'tan' }
const { artifacts } = memoryArtifacts({ ...TASK_KIND, content: taskSchema })
const services = {
  capabilities: undefined as unknown as Services['capabilities'],
  operatorRecords: { all: () => [] },
  repoConfigNote: async () => undefined,
  artifact: (id: string) => artifacts.get(id),
  readBytes: (id: string) => artifacts.readBytes(id),
  putFile: (data: Uint8Array, mediaType: string, classification: string, who: { operatorId: string }) =>
    artifacts.putBytes({
      kind: 'file',
      schemaVersion: 1,
      data,
      mediaType,
      classification: classification as 'local-private',
      producer: { type: 'operator', ref: who.operatorId },
    }),
} as unknown as Services
const table = tableOf(operations(services))
/** The Host's Item store (ADR-0049): a repository with Item files is migrated into it. */
const stored = storedItems()
let stop: () => Promise<void>
let human1: Awaited<ReturnType<typeof connect>>
const clients: McpClient[] = []

before(async () => {
  const f = fixture()
  mkdirSync(join(home, 'data'))
  const host = await f.startHost(join(home, 'data'), { items: stored.store })
  services.capabilities = f.capabilities
  mkdirSync(join(home, 'system'))
  const listen = () => serve(host, { path: join(home, 'system', 'host.sock'), methods: operations(services) })
  const server = await listen()
  stop = async () => {
    await server.close()
    await host.close()
  }
  human1 = await connect(join(home, 'system', 'host.sock'))
  await human1.call('host.hello', { version: VERSION, caller: human })
})

after(async () => {
  human1.close()
  await Promise.all(clients.map((client) => client.close()))
  await stop()
  rmSync(home, { recursive: true, force: true })
})

/** An MCP client on a `system mcp` child of this Host. */
async function mcp(env: Record<string, string> = {}): Promise<McpClient> {
  const { client } = await connectMcp({ args: [entry, 'mcp'], env: { ...process.env, DSH_HOME: home, SYSTEM_OPERATOR_ID: 'o1', ...env } })
  clients.push(client)
  return client
}

/** The text of a tool result, parsed; `error` when the tool reported one. */
async function call(client: McpClient, name: string, args: Record<string, unknown> = {}): Promise<{ error?: string; value?: any }> {
  const result = (await client.callTool({ name, arguments: args })) as { isError?: boolean; content: { type: string; text: string }[] }
  const text = result.content[0]!.text
  return result.isError ? { error: text } : { value: JSON.parse(text) }
}

const until = async (what: string, ok: () => Promise<boolean>) => {
  for (const end = Date.now() + 120_000; Date.now() < end; await new Promise((r) => setTimeout(r, 20))) if (await ok()) return
  assert.fail(`timed out waiting for ${what}`)
}

const workflow = `schema: system.workflow/v1
id: mcp-file
version: 1
steps:
  - id: write
    capabilities: [repo.write]
    outputs: [result]
`

test('work.submit with a path admits the Work as the agent', { timeout: 120_000 }, async () => {
  const path = join(mkdtempSync(join(home, 'wf-')), 'wf.yaml')
  writeFileSync(path, workflow)
  const submitted = await call(await mcp(), 'work.submit', { workflow: path, run: false })
  assert.equal(submitted.error, undefined, submitted.error)
  assert.ok(submitted.value.id)
  assert.deepEqual(submitted.value.events[0].caller, { type: 'agent', operatorId: 'o1' })
})

test('work.submit with a ~ path expands the MCP process HOME', { timeout: 120_000 }, async () => {
  const dir = mkdtempSync(join(home, 'wf-home-'))
  writeFileSync(join(dir, 'wf.yaml'), workflow)
  const submitted = await call(await mcp({ HOME: dir }), 'work.submit', { workflow: '~/wf.yaml', run: false })
  assert.equal(submitted.error, undefined, submitted.error)
  assert.ok(submitted.value.id)
})

test('work.submit with a path reads a Sub-workflow beside the file', { timeout: 120_000 }, async () => {
  const dir = mkdtempSync(join(home, 'wf-sub-'))
  writeFileSync(join(dir, 'main.yaml'), 'schema: system.workflow/v1\nid: main\nversion: 1\nsteps:\n  - id: c\n    uses: sub.yaml\n')
  writeFileSync(join(dir, 'sub.yaml'), workflow)
  const client = await mcp()
  const submitted = await call(client, 'work.submit', { workflow: join(dir, 'main.yaml'), run: false })
  assert.equal(submitted.error, undefined, submitted.error)
  assert.ok(submitted.value.id)
  const shown = await call(client, 'work.show', { workId: submitted.value.id })
  assert.equal(shown.error, undefined, shown.error)
  assert.deepEqual(Object.keys(shown.value.state.steps), ['c.write'])
})

test('work.submit with contents still admits the Work', { timeout: 120_000 }, async () => {
  const submitted = await call(await mcp(), 'work.submit', { workflow, run: false })
  assert.equal(submitted.error, undefined, submitted.error)
  assert.ok(submitted.value.id)
})

test('work.submit with a bare name sends the bundled Workflow of that name', { timeout: 120_000 }, async () => {
  const client = await mcp()
  // This Host has no Task Artifact to give; the bundled research.yaml reaching it shows as its own refusal, for the input it uses.
  const submitted = await call(client, 'work.submit', { workflow: 'research', run: false })
  assert.match(submitted.error ?? '', /the workflow uses \$work\.input, but no input Artifact was given/)
})

test('work.submit with an unknown bare name is refused naming the bundled names', { timeout: 120_000 }, async () => {
  const submitted = await call(await mcp(), 'work.submit', { workflow: 'no-such-workflow', run: false })
  assert.match(submitted.error ?? '', /unknown workflow "no-such-workflow".*develop.*research/)
})

test('work.submit with an old bare name is refused naming the new one (wf-4)', { timeout: 120_000 }, async () => {
  const submitted = await call(await mcp(), 'work.submit', { workflow: 'hygiene', run: false })
  assert.match(submitted.error ?? '', /workflow "hygiene" is now "maintain"/)
})

test('work.submit with a missing path reports an unreadable file', { timeout: 120_000 }, async () => {
  const path = join(mkdtempSync(join(home, 'wf-missing-')), 'missing.yaml')
  const submitted = await call(await mcp(), 'work.submit', { workflow: path, run: false })
  assert.equal(typeof submitted.error, 'string')
  assert.match(submitted.error!, /not a readable file/)
  assert.doesNotMatch(submitted.error!, /expected object/)
})

test('work.submit with neither a file nor Workflow contents explains both accepted forms', { timeout: 120_000 }, async () => {
  const submitted = await call(await mcp(), 'work.submit', { workflow: 'hello world', run: false })
  assert.equal(typeof submitted.error, 'string')
  assert.match(submitted.error!, /neither the path of a readable \.yaml file nor the contents of a Workflow/)
})

test('the instructions and the work.submit description agree on paths and contents', { timeout: 120_000 }, async () => {
  const client = await mcp()
  const instructions = client.getInstructions() ?? ''
  assert.ok(instructions.includes('Workflow name `develop`'))
  const { tools } = await client.listTools()
  const submit = tools.find((tool) => tool.name === 'work.submit')
  assert.ok(submit)
  assert.match(submit.description ?? '', /path/)
  assert.match(submit.description ?? '', /contents/)
  assert.match(instructions, /contents/)
})

test('the tools are exactly the rows with authority: caller; every operator operation is absent and refused over MCP', { timeout: 120_000 }, async () => {
  const client = await mcp()
  const { tools } = await client.listTools()
  // `approval.policy` is the Host's read for `system mcp` itself (mcpappr-4), not a tool; `approval.decide` needs the Operator socket and a listed client.
  const open = Object.entries(table).filter(([name, method]) => method.authority === 'caller' && name !== 'approval.policy')
  const operators = Object.entries(table).filter(([, method]) => method.authority === 'operator')
  assert.ok(operators.length > 0, 'the table has operator operations')
  assert.deepEqual(tools.map((t) => t.name).sort(), open.map(([name]) => name).sort())
  for (const tool of tools) {
    const row = table[tool.name]!
    assert.equal(tool.inputSchema.type, 'object')
    if (tool.name === 'work.events') {
      const { page, ...hostProperties } = tool.inputSchema.properties ?? {}
      const option = page as { type?: string; description?: string } | undefined
      assert.ok(option)
      assert.equal(option.type, 'boolean')
      assert.ok(option.description?.includes('after: nextAfter'))
      assert.equal(tool.description, `${row.summary} ${option.description}`)
      const expected = paramsSchemaOf(row)
      assert.deepEqual(hostProperties, expected.properties)
      assert.deepEqual(tool.inputSchema.required, expected.required)
      assert.equal(tool.inputSchema.additionalProperties, expected.additionalProperties)
    } else {
      assert.equal(tool.description, row.summary)
    }
  }
  for (const [name, keys] of Object.entries({
    'work.submit': ['capabilities', 'commandId', 'expectedItemArtifact', 'force', 'input', 'run', 'uses', 'worker', 'workflow'],
    'task.new': ['against', 'commandId', 'context', 'expectedItemArtifact', 'force', 'instructions', 'item', 'ref', 'repository'],
  })) {
    const { inputSchema } = tools.find((t) => t.name === name)!
    assert.deepEqual(Object.keys(inputSchema.properties ?? {}).sort(), keys, name)
    assert.deepEqual(inputSchema.properties?.expectedItemArtifact, { type: 'string', pattern: '^sha256:[0-9a-f]{64}$' }, name)
    assert.ok(!inputSchema.required?.includes('expectedItemArtifact'), name)
  }
  const claim = tools.find((t) => t.name === 'item.claim')!
  assert.ok(Object.hasOwn(claim.inputSchema.properties ?? {}, 'commandId'))
  for (const [closed] of operators) {
    assert.ok(!tools.some((t) => t.name === closed), `${closed} must not be listed as an MCP tool`)
    const refused = await call(client, closed, {})
    assert.equal(typeof refused.error, 'string', `${closed} must be refused over MCP`)
    assert.match(refused.error!, /unknown tool/)
  }
})

test('toolsOf derives from the operation table so a new operator or worker operation never appears as an MCP tool', async () => {
  const { toolsOf } = await import('../src/mcp.ts')
  const derived = toolsOf({
    tableOf,
    operations: (s) => ({
      ...operations(s),
      'test.operatorOnly': { authority: 'operator', summary: 'human only', handler: () => null },
      'test.workerOnly': { authority: 'worker', summary: 'worker only', handler: () => null },
      'test.callerOpen': { authority: 'caller', summary: 'caller ok', handler: () => null },
    }),
  })
  const names = derived.map((t) => t.name)
  assert.ok(names.includes('test.callerOpen'))
  assert.ok(!names.includes('test.operatorOnly'))
  assert.ok(!names.includes('test.workerOnly'))
})

test('item_claim accepts commandId through MCP and status reports the claim', { timeout: 120_000 }, async () => {
  const itemYaml = [
    'id: p-2',
    'title: Second',
    'goal: Carry out p-2',
    'anchors:',
    '  - path: README.md',
    '    excerpt: hello',
    'files:',
    '  - path: README.md',
    '    why: already there',
    'tests:',
    '  - path: tests/p-2.test.ts',
    '    name: p-2',
    'entryNone: unit test',
    'doneWhen:',
    '  - text: it passes',
    `intent: ${'a'.repeat(12)}`,
    '',
  ].join('\n')
  const project = makeRepo({ tmp: home, branch: 'dev', files: { 'README.md': 'hello\n', '.system/items/p-2.yaml': itemYaml } }).dir
  await stored.migrate(project)
  const client = await mcp()
  const claimed = await call(client, 'item.claim', { repository: project, item: 'p-2', commandId: 'c-mcp' })
  assert.equal(claimed.error, undefined, claimed.error)
  assert.equal(claimed.value.who, 'o1')
  const shown = await call(client, 'status', { repository: project, item: 'p-2' })
  assert.equal(shown.error, undefined, shown.error)
  assert.match((shown.value as string[])[0]!, /doing: claimed by o1 since/)
})

test('work.submit runs the Work unless run is false; work.list shows an unrun Work as admitted, not running', { timeout: 120_000 }, async () => {
  const client = await mcp()
  const held = (await call(client, 'work.submit', { capabilities: ['repo.write'], run: false })).value.id as string
  const listed = async (id: string) => ((await call(client, 'work.list', {})).value as { id: string; status: string }[]).find((w) => w.id === id)?.status
  assert.equal(await listed(held), 'admitted, not running')
  const id = (await call(client, 'work.submit', { capabilities: ['repo.write'] })).value.id as string
  await until('the Work to end', async () => (await call(client, 'work.events', { workId: id })).value.status === 'succeeded')
  assert.equal(await listed(id), 'succeeded')
  assert.equal(await listed(held), 'admitted, not running')
})

test('work_submit with a single Task by capability no.such.capability is refused through a real Host', { timeout: 120_000 }, async () => {
  const submitted = await call(await mcp(), 'work.submit', { capabilities: ['no.such.capability'], run: false })
  assert.equal(typeof submitted.error, 'string')
  assert.match(submitted.error!, /no\.such\.capability/)
})

test('a tool call goes to the Host: submit a direct Task, run it and follow it with work.events', { timeout: 120_000 }, async () => {
  const client = await mcp()
  const submitted = await call(client, 'work.submit', { capabilities: ['repo.write'], run: false })
  const id = submitted.value.id as string
  assert.deepEqual(submitted.value.events[0].caller, { type: 'agent', operatorId: 'o1' })
  assert.equal((await call(client, 'work.run', { workId: id })).value.id, id)
  await until('the Work to end', async () => (await call(client, 'work.events', { workId: id })).value.status !== 'running')
  assert.equal((await call(client, 'work.events', { workId: id })).value.status, 'succeeded')
  assert.match((await call(client, 'work.show', { workId: 'work:nope' })).error!, /no Work work:nope/)
  assert.match((await call(client, 'work.show', {})).error!, /invalid params/)
})

test('--goal is no longer an option: the adapter refuses it and starts nothing', () => {
  const run = spawnSync(process.execPath, [entry, 'mcp', '--goal', `sha256:${'a'.repeat(64)}`], {
    env: { ...process.env, DSH_HOME: home, SYSTEM_OPERATOR_ID: 'o1' },
    encoding: 'utf8',
    timeout: 30_000,
  })
  assert.equal(run.status, 2)
  assert.match(run.stderr, /usage: system mcp\n/)
})

const textOf = (read: { contents: object[] }) => JSON.parse((read.contents[0] as { text: string }).text)

test('reading a Work resource gives work.show', { timeout: 120_000 }, async () => {
  const client = await mcp()
  const id = (await call(client, 'work.submit', { capabilities: ['repo.write'], run: false })).value.id as string
  const uri = `system://work/${id}`
  assert.ok((await client.listResources()).resources.some((r) => r.uri === uri))
  await call(client, 'work.run', { workId: id })
  await until('the Work to end', async () => (await call(client, 'work.events', { workId: id })).value.status === 'succeeded')
  const shown = textOf(await client.readResource({ uri }))
  assert.equal(shown.id, id)
  assert.equal(shown.state.status, 'succeeded')
  const missing = 'system://work/work:nope'
  await assert.rejects(client.readResource({ uri: missing }), { code: -32602, data: { uri: missing }, message: 'no Work work:nope' })
  await assert.rejects(client.readResource({ uri: 'file:///etc/passwd' }))
})

test('a notice only wakes the client: one that was away reads work.events from its cursor and misses nothing', { timeout: 120_000 }, async () => {
  const first = await mcp()
  const id = (await call(first, 'work.submit', { capabilities: ['repo.write'], run: false })).value.id as string
  const cursor = (await call(first, 'work.events', { workId: id })).value.events.at(-1).seq as number
  await first.close()
  // The Work ends while no client is connected: nobody hears a notice.
  await human1.call('work.run', { workId: id })
  await until('the Work to end', async () => ((await human1.call('work.events', { workId: id })) as { status: string }).status === 'succeeded')
  const second = await mcp()
  const missed = (await call(second, 'work.events', { workId: id, after: cursor })).value
  const all = (await call(second, 'work.events', { workId: id })).value
  assert.equal(missed.status, 'succeeded')
  assert.deepEqual(missed.events, all.events.slice(cursor + 1))
  assert.equal(missed.events.at(-1).type, 'terminal')
})

test('the server/discover result carries instructions: the steps, the repository config and the human-only commands', { timeout: 120_000 }, async () => {
  const text = (await mcp()).getInstructions() ?? ''
  for (const word of ['status', 'item_claim', 'task_new', 'intent_new', 'work_submit', 'system repo add', 'system approve', 'system deny', 'system work retry'])
    assert.ok(text.includes(word), `instructions lack ${word}`)
})

test('the instructions name develop.yaml as the Workflow for any change and only the canonical others', { timeout: 120_000 }, async () => {
  const text = (await mcp()).getInstructions() ?? ''
  assert.ok(text.includes('Workflow name `develop`'))
  for (const name of ['maintain', 'research', 'research-lanes', 'review', 'plan', 'brainstorm', 'investigate', 'synthesise', 'verify'])
    assert.ok(text.includes(`${name} (`) || text.includes(`${name}, `) || text.includes(`${name}\n`), name)
  assert.ok(!text.includes('develop.yaml'), 'names, not files')
  assert.ok(!text.includes('current/workflows'))
  for (const gone of ['feature', 'software-engineering', 'debate', 'second-opinion', 'research-fanout', 'research-source', 'red:'])
    assert.ok(!text.includes(gone), gone)
})

test('the instructions tell the caller to write the Task under the six context-pack headings (fl-2)', async () => {
  const { INSTRUCTIONS } = await import('../src/mcp.ts')
  const text = INSTRUCTIONS.replace(/\s+/g, ' ')
  let at = text.indexOf('Goal')
  assert.ok(at >= 0, 'Goal')
  for (const heading of ['Files to change and why', 'Tests to add or update', 'Invariants not to change', 'Out of scope', 'Done when']) {
    const next = text.indexOf(heading, at)
    assert.ok(next > at, `${heading} after the previous heading`)
    at = next
  }
  assert.match(text, /workflows\/README\.md/)
})

test("the instructions say the Task of an Item is the Item's line, the pack is for a Task with no Item, and what (workflow: <name>) does (sch-7)", async () => {
  const { INSTRUCTIONS } = await import('../src/mcp.ts')
  const text = INSTRUCTIONS.replace(/\s+/g, ' ')
  assert.match(text, /Task of an Item is the Item's line/)
  assert.match(text, /names its files, its tests and what shows it is done/)
  assert.match(text, /For a Task that names no Item, write the instructions as a context pack/)
  assert.match(text, /\(workflow: <name>\)/)
  assert.match(text, /develop unless/)
})

test('the instructions say the caller calls an approval tool itself with its recommended decision and reason, a Deny in the prompt decides nothing, and the command is printed only where the tool is not listed or the client denies without asking', async () => {
  const { INSTRUCTIONS } = await import('../src/mcp.ts')
  const text = INSTRUCTIONS.replace(/\s+/g, ' ')
  assert.ok(!text.includes('only when the operator has asked'))
  assert.match(text, /says in chat what it awaits and why, then calls the tool itself with the decision it recommends and that why as `reason`/)
  assert.match(text, /that prompt is the question/)
  assert.match(text, /Allow is the operator's decision/)
  assert.match(text, /Deny in the prompt decides nothing/)
  assert.match(text, /does not call again for the same Works or Account and asks the operator in chat/)
  assert.match(text, /only where the tool is not listed, or the client denied the call without asking \(a `claude -p` or scheduled session\)/)
  for (const tool of ['workers.recheck', 'workers.loginRemote', 'system workers recheck <ref>', 'system workers login <ref> --remote'])
    assert.ok(text.includes(`\`${tool}\``), tool)
  assert.match(text, /`credentials.set` and `workers.login` with cookies stay at a terminal because their values would pass through the model/)
})

test('apprask-1: the instructions say the prompt shows in every permission mode including auto, the caller does not ask in chat first, and weak evidence goes in reason with the recommended decision', async () => {
  const { INSTRUCTIONS } = await import('../src/mcp.ts')
  const text = INSTRUCTIONS.replace(/\s+/g, ' ')
  assert.match(text, /shows this prompt in every permission mode, auto and bypassPermissions included, and offers no 'always allow'/)
  assert.match(text, /the caller does not ask in chat first, it calls the tool and the prompt is the question/)
  assert.match(
    text,
    /When the evidence is weak \(a verdict passed at its edge, a source that did not confirm\), it still calls, with the decision it recommends \(`denied`, or a verify step asked again\) and the weakness in `reason`, which the prompt shows/,
  )
})

test('the instructions name the three approval tools, when to call them, and the terminal command for each where they are not listed (ADR-0036)', async () => {
  const { INSTRUCTIONS } = await import('../src/mcp.ts')
  const text = INSTRUCTIONS.replace(/\s+/g, ' ')
  for (const tool of ['approval.decide', 'work.verifyAgain', 'release.approve']) assert.ok(text.includes(`\`${tool}\``), tool)
  assert.ok(!text.includes('only when the operator has asked'))
  assert.match(text, /asks the operator to confirm each call/)
  for (const command of ['system approve <work>', 'system deny <work>', 'system work retry <work> --step <verify step>', 'system release approve <commit>'])
    assert.ok(text.includes(`\`${command}\``), command)
})

test("the instructions say an Intent about the operator's own use names the channel the operator uses, and its Items measure there", async () => {
  // ADR-0035/0037 measured a terminal and `claude -p`, never the desktop app the operator approves from.
  const { INSTRUCTIONS } = await import('../src/mcp.ts')
  const text = INSTRUCTIONS.replace(/\s+/g, ' ')
  assert.match(text, /its Constraints name the channel the operator uses/)
  assert.match(text, /its Items measure on that channel/)
})

test('the instructions tell the caller to leave the ref out for an Item (carrybase-5)', async () => {
  const { INSTRUCTIONS } = await import('../src/mcp.ts')
  const text = INSTRUCTIONS.replace(/\s+/g, ' ')
  assert.match(text, /For an Item leave the `ref` out/)
  assert.match(text, /commit the Item's line was read at/)
  assert.match(text, /without an Item the default is the fetched tip of the remote's integration branch/)
  assert.match(text, /`HEAD` given explicitly is the checkout/)
  assert.doesNotMatch(text, /the repository, the ref and the `item`/)
})

test('an MCP server of older code than the Host recovers on the code under SYSTEM_CODE, and its session keeps working', { timeout: 120_000 }, async () => {
  // A Host of other code than this build's, and an install whose `current` code is that Host's.
  const dir = mkdtempSync('/tmp/sm-old-')
  const lib = join(dir, 'packages', 'host-protocol', 'lib')
  mkdirSync(lib, { recursive: true })
  const real = new URL('../../host-protocol/lib/index.js', import.meta.url).href
  writeFileSync(join(lib, 'index.js'), `export * from '${real}'\nexport const VERSION = 'newer-code'\n`)
  mkdirSync(join(dir, 'system'))
  const f = fixture()
  mkdirSync(join(dir, 'data'))
  const host = await f.startHost(join(dir, 'data'))
  const server = await serve(host, {
    path: join(dir, 'system', 'host.sock'),
    methods: operations({ capabilities: f.capabilities, artifact: (id: string) => artifacts.get(id) } as Services),
    version: 'newer-code',
    onDisk: () => 'newer-code',
  })
  // The client's own refusal names the client, not the Host.
  const old = await connect(join(dir, 'system', 'host.sock'))
  await assert.rejects(old.call('host.hello', { version: VERSION, caller: human }), /the client is older: restart the client/)
  old.close()
  const { client } = await connectMcp({ args: [entry, 'mcp'], env: { ...process.env, DSH_HOME: dir, SYSTEM_CODE: dir, SYSTEM_OPERATOR_ID: 'o1' } })
  clients.push(client)
  const listed = await call(client, 'work.list')
  assert.equal(listed.error, undefined, listed.error)
  assert.deepEqual(listed.value, [])
  await client.close()
  await server.close()
  await host.close()
  rmSync(dir, { recursive: true, force: true })
})

test("an MCP server recovers on every update: the install's current link moves twice under one running server", { timeout: 120_000 }, async () => {
  const dir = mkdtempSync('/tmp/sm-link-')
  const realIndex = new URL('../../host-protocol/lib/index.js', import.meta.url).href
  const realOperations = new URL('../../host-protocol/lib/operations.js', import.meta.url).href
  for (const n of [1, 2, 3]) {
    const lib = join(dir, 'releases', `r${n}`, 'packages', 'host-protocol', 'lib')
    mkdirSync(lib, { recursive: true })
    writeFileSync(join(lib, 'index.js'), `export * from '${realIndex}'\nexport const VERSION = 'code-${n}'\n`)
    writeFileSync(join(lib, 'operations.js'), `export { operations } from '${realOperations}'\n`)
  }
  const move = (n: number) => {
    symlinkSync(`releases/r${n}`, join(dir, 'current.tmp'))
    renameSync(join(dir, 'current.tmp'), join(dir, 'current'))
  }
  move(1)
  mkdirSync(join(dir, 'system'))
  mkdirSync(join(dir, 'data'))
  const f = fixture()
  const host = await f.startHost(join(dir, 'data'))
  const methods = operations({ capabilities: f.capabilities, artifact: (id: string) => artifacts.get(id) } as Services)
  const listen = (n: number) => serve(host, { path: join(dir, 'system', 'host.sock'), methods, version: `code-${n}`, onDisk: () => `code-${n}` })
  let server = await listen(1)
  let client!: McpClient
  try {
    client = (await connectMcp({ args: [entry, 'mcp'], env: { ...process.env, DSH_HOME: dir, SYSTEM_CODE: join(dir, 'current'), SYSTEM_OPERATOR_ID: 'o1' } }))
      .client
    for (const n of [1, 2, 3]) {
      if (n > 1) {
        move(n)
        await server.close()
        // The first call on the old connection (fl-7) reconnects, on the release the link now holds.
        server = await listen(n)
      }
      const listed = await call(client, 'work.list')
      assert.equal(listed.error, undefined, `release r${n}: ${listed.error}`)
      assert.deepEqual(listed.value, [])
    }
  } finally {
    await client.close()
    await server.close()
    await host.close()
    rmSync(dir, { recursive: true, force: true })
  }
})

test('an MCP session refreshes its tools and notifies after recovering on newer Host code', { timeout: 120_000 }, async () => {
  const dir = mkdtempSync('/tmp/sm-refresh-')
  const lib = join(dir, 'packages', 'host-protocol', 'lib')
  mkdirSync(lib, { recursive: true })
  const realIndex = new URL('../../host-protocol/lib/index.js', import.meta.url).href
  const realOperations = new URL('../../host-protocol/lib/operations.js', import.meta.url).href
  const extra = "'test.ping': { authority: 'caller', summary: 'ping', params: undefined, handler: () => 'pong' }"
  writeFileSync(join(lib, 'index.js'), `export * from '${realIndex}'\nexport const VERSION = 'newer-code'\n`)
  writeFileSync(
    join(lib, 'operations.js'),
    `import { operations as real } from '${realOperations}'\nexport const operations = (s) => ({ ...real(s), ${extra} })\n`,
  )
  mkdirSync(join(dir, 'system'))
  const f = fixture()
  mkdirSync(join(dir, 'data'))
  const host = await f.startHost(join(dir, 'data'))
  const methods = operations({ capabilities: f.capabilities, artifact: (id: string) => artifacts.get(id) } as Services)
  const server = await serve(host, {
    path: join(dir, 'system', 'host.sock'),
    methods: { ...methods, 'test.ping': { authority: 'caller', summary: 'ping', params: undefined, handler: () => 'pong' } },
    version: 'newer-code',
    onDisk: () => 'newer-code',
  })
  const changed: unknown[] = []
  let client!: McpClient
  try {
    client = (
      await connectMcp({
        args: [entry, 'mcp'],
        env: { ...process.env, DSH_HOME: dir, SYSTEM_CODE: dir, SYSTEM_OPERATOR_ID: 'o1' },
        notifications: { 'notifications/tools/list_changed': (notice) => changed.push(notice) },
      })
    ).client
    clients.push(client)
    assert.equal(client.getServerCapabilities()?.tools?.listChanged, true)
    await client.listen({ toolsListChanged: true })
    // Listing reads the Host's approval policy (mcpappr-4), so it opens the connection and may already learn of the newer code.
    await client.listTools()
    const listed = await call(client, 'work.list')
    assert.equal(listed.error, undefined, listed.error)
    await until('tools/list_changed', async () => changed.length > 0)
    const refreshed = await client.listTools()
    assert.ok(refreshed.tools.some((tool) => tool.name === 'test.ping'))
    assert.deepEqual(await call(client, 'test.ping'), { value: 'pong' })
    assert.match((await call(client, 'not.a.tool')).error!, /unknown tool/)
  } finally {
    await client.close()
    await server.close()
    await host.close()
    rmSync(dir, { recursive: true, force: true })
  }
})

test('fl-7: the first call after the Host restarts reconnects and is sent again (a read, or a write with a commandId the MCP makes when the caller gave none)', {
  timeout: 120_000,
}, async () => {
  const dir = mkdtempSync('/tmp/sm-rs-')
  mkdirSync(join(dir, 'system'))
  mkdirSync(join(dir, 'data'))
  const f = fixture()
  const methods = operations({ capabilities: f.capabilities, artifact: (id: string) => artifacts.get(id) } as Services)
  let host = await f.startHost(join(dir, 'data'))
  let server = await serve(host, { path: join(dir, 'system', 'host.sock'), methods })
  const restart = async () => {
    await server.close()
    await host.close()
    host = await f.startHost(join(dir, 'data'))
    server = await serve(host, { path: join(dir, 'system', 'host.sock'), methods })
  }
  const { client } = await connectMcp({ args: [entry, 'mcp'], env: { ...process.env, DSH_HOME: dir, SYSTEM_OPERATOR_ID: 'o1' } })
  clients.push(client)
  const submit = { capabilities: ['repo.write'], run: false, commandId: 'c-restart' }
  const first = await call(client, 'work.submit', submit)
  assert.equal(first.error, undefined, first.error)
  // A read right after a restart succeeds on the first call.
  await restart()
  const listed = await call(client, 'work.list')
  assert.equal(listed.error, undefined, listed.error)
  assert.deepEqual(
    (listed.value as { id: string }[]).map((w) => w.id),
    [first.value.id],
  )
  // A write with commandId after a restart succeeds on the first call and is the same Work, once.
  await restart()
  const again = await call(client, 'work.submit', submit)
  assert.equal(again.error, undefined, again.error)
  assert.equal(again.value.id, first.value.id)
  assert.equal(((await call(client, 'work.list')).value as unknown[]).length, 1)
  // A write without commandId gets one from the MCP before the first send (mcp-1): it succeeds on the first call, as one more Work.
  await restart()
  const bare = await call(client, 'work.submit', { capabilities: ['repo.write'], run: false })
  assert.equal(bare.error, undefined, bare.error)
  assert.equal(((await call(client, 'work.list')).value as unknown[]).length, 2)
  await client.close()
  await server.close()
  await host.close()
  rmSync(dir, { recursive: true, force: true })
})

test('the bootstrap steps cite a section that exists in documentation-architecture.md', async () => {
  const { INSTRUCTIONS } = await import('../src/mcp.ts')
  assert.doesNotMatch(INSTRUCTIONS, /Appendix B/)
  assert.match(INSTRUCTIONS, /section 9, "Repository profile and agent\s+contract"/)
  assert.match(INSTRUCTIONS, /system bootstrap plan --repo <path>/)
  assert.match(INSTRUCTIONS, /system bootstrap check/)
  assert.doesNotMatch(INSTRUCTIONS, /\.system\/items\//, "Items are in the Host's store (ADR-0049)")
  assert.match(INSTRUCTIONS, /item_new/)
  assert.doesNotMatch(INSTRUCTIONS, /STATUS\.md/)
  assert.match(INSTRUCTIONS, /Only a human approves/)
})

const BOUND = 32 * 1024

test('alog-2: an MCP tool result over 32 KiB is cut with a marker; artifact.cat reads an Artifact in parts; work.show drops the oldest events', {
  timeout: 120_000,
}, async () => {
  const client = await mcp()
  // An Artifact over the bound (its bytes are 100 KB of text lines).
  const bytes = Buffer.from(Array.from({ length: 5000 }, (_, i) => `line ${String(i).padStart(5, '0')} of an attempt log\n`).join(''))
  assert.ok(bytes.length > 100_000)
  const stored = await call(client, 'artifact.put', { data: bytes.toString('base64'), mediaType: 'text/plain' })
  assert.equal(stored.error, undefined)
  const id = stored.value.id as string

  // With no arguments the first part comes back, within the bound, and says how to read on.
  const first = await call(client, 'artifact.cat', { id })
  assert.equal(first.error, undefined)
  assert.equal(first.value.size, bytes.length)
  assert.equal(first.value.offset, 0)
  const head = Buffer.from(first.value.data, 'base64')
  assert.ok(head.length > 0 && head.length < bytes.length)
  assert.deepEqual(head, bytes.subarray(0, head.length))
  // The parts put together are the whole Artifact.
  const parts = [head]
  while (Buffer.concat(parts).length < bytes.length) {
    const part = await call(client, 'artifact.cat', { id, offset: Buffer.concat(parts).length, maxBytes: 10_000 })
    assert.equal(part.error, undefined)
    parts.push(Buffer.from(part.value.data, 'base64'))
  }
  assert.deepEqual(Buffer.concat(parts), bytes)
  assert.deepEqual(Buffer.from((await call(client, 'artifact.cat', { id, offset: bytes.length - 5 })).value.data, 'base64'), bytes.subarray(bytes.length - 5))

  // A result over the bound that is not cut by its own tool is cut by the MCP server, with a marker line.
  const raw = (await client.callTool({ name: 'artifact.cat', arguments: { id, maxBytes: 60_000 } })) as {
    isError?: boolean
    structuredContent?: unknown
    content: { text: string }[]
  }
  // A cut result is an error result with the cut text and no structuredContent; an uncut one keeps its structuredContent.
  assert.equal(raw.isError, true)
  assert.equal(raw.structuredContent, undefined)
  const text = raw.content[0]!.text
  assert.ok(Buffer.byteLength(text) < BOUND + 512, `${Buffer.byteLength(text)} bytes`)
  const marker = text.split('\n').at(-1)!
  assert.match(marker, new RegExp(`${Buffer.byteLength(JSON.stringify(await human1.call('artifact.cat', { id })))}|\\d+ bytes`))
  assert.match(marker, /artifact\.cat/)
  assert.match(marker, /offset/)

  // The CLI path (the Host call itself) still gives everything.
  assert.deepEqual(Buffer.from(((await human1.call('artifact.cat', { id })) as { data: string }).data, 'base64'), bytes)

  // A Work whose record is over the bound: work.show drops the oldest events and says how many.
  const workId = (await call(client, 'work.submit', { capabilities: ['repo.write'], run: false })).value.id as string
  const reason = 'r'.repeat(20_000)
  // The cancel and the retry each record their reason as an event, and the retried Work runs to its end.
  const ok = async (name: string, args: Record<string, unknown>) => {
    const r = (await client.callTool({ name, arguments: args })) as { isError?: boolean; content: { text: string }[] }
    // A Work record over the bound is trimmed like work.show and is a normal result (i-146).
    assert.notEqual(r.isError, true, r.content[0]!.text.slice(0, 300))
  }
  await ok('work.cancel', { workId, reason })
  await ok('work.retry', { workId, step: 'task', reason })
  await until('the retried Work to end', async () => (await (human1.call('work.events', { workId }) as Promise<any>)).status === 'succeeded')
  const all = (await (human1.call('work.events', { workId }) as Promise<any>)).events as { seq: number }[]
  const full = await (human1.call('work.show', { workId }) as Promise<any>)
  assert.ok(JSON.stringify(full).length > BOUND, 'the fixture record is over the bound')
  const shown = await call(client, 'work.show', { workId })
  assert.equal(shown.error, undefined)
  assert.ok(JSON.stringify(shown.value).length <= BOUND)
  assert.ok(shown.value.omittedEvents > 0)
  assert.equal(shown.value.events.length + shown.value.omittedEvents, all.length)
  assert.deepEqual(
    shown.value.events.map((e: { seq: number }) => e.seq),
    all.slice(all.length - shown.value.events.length).map((e) => e.seq),
  )
  assert.match(shown.value.omittedNote, /work\.events/)
  // The CLI path keeps every event.
  assert.equal(full.events.length, all.length)

  // work.trace is a caller operation, bounded at 32 KiB through MCP just like other tool results.
  const fullTrace = await (human1.call('work.trace', { workId }) as Promise<any>)
  assert.ok(JSON.stringify(fullTrace).length > BOUND, 'the fixture trace is over the bound')
  const rawTrace = (await client.callTool({ name: 'work.trace', arguments: { workId } })) as { isError?: boolean; content: { text: string }[] }
  assert.equal(rawTrace.isError, true)
  const traceText = rawTrace.content[0]!.text
  assert.ok(Buffer.byteLength(traceText) < BOUND + 512, `${Buffer.byteLength(traceText)} bytes`)
  assert.match(traceText.split('\n').at(-1)!, /\[cut: the result is \d+ bytes/)
})

test('the instructions tell the caller to read the skill item-line before writing an Item line, and show the Anchor form (skill-1)', async () => {
  const { INSTRUCTIONS } = await import('../src/mcp.ts')
  const text = INSTRUCTIONS.replace(/\s+/g, ' ')
  assert.match(text, /Read the skill `item-line` before writing or rewriting an Item line/)
  assert.match(text, /`<path>: "<verbatim excerpt>"`/)
})

test('credmask-1: the descriptions of workers.recheck and workers.loginRemote say the call is sent as a human caller with channel mcp and claim no record', () => {
  const src = readFileSync(new URL('../src/mcp.ts', import.meta.url), 'utf8')
  for (const name of ['workers.recheck', 'workers.loginRemote']) {
    const at = src.indexOf(`name: ${name === 'workers.recheck' ? 'RECHECK' : 'LOGIN_REMOTE'},`)
    assert.ok(at > 0, name)
    const description = src.slice(at, src.indexOf('inputSchema', at))
    assert.match(description, /sent to the Host as a human caller with channel `mcp`/, name)
    assert.doesNotMatch(description, /recorded/, name)
  }
})

test('a list whose Host answers within connectRetryMs is complete in the first answer; one that does not is short, and the complete list is announced exactly once', {
  timeout: 120_000,
}, async () => {
  const dir = mkdtempSync('/tmp/sm-bound-')
  mkdirSync(join(dir, 'data'))
  mkdirSync(join(dir, 'system', 'operator'), { recursive: true })
  const f = fixture()
  const host = await f.startHost(join(dir, 'data'))
  const methods = operations({ capabilities: f.capabilities, artifact: (id: string) => artifacts.get(id) } as Services)
  const paths = { path: join(dir, 'system', 'host.sock'), operatorPath: join(dir, 'system', 'operator', 'host.sock') }
  // Sockets that accept and never answer.
  const sockets: Socket[] = []
  const silent = await Promise.all(
    [paths.path, paths.operatorPath].map(
      (path) =>
        new Promise<ReturnType<typeof createServer>>((resolve) => {
          const server = createServer((socket) => {
            sockets.push(socket)
            socket.on('error', () => {})
          })
          server.listen(path, () => resolve(server))
        }),
    ),
  )
  const heard: unknown[] = []
  let client!: McpClient
  let served: Awaited<ReturnType<typeof serve>> | undefined
  const hasApproval = async () => (await client.listTools()).tools.some((tool) => tool.name === 'approval.decide')
  try {
    client = (
      await connectMcp({
        args: [entry, 'mcp'],
        env: { ...process.env, DSH_HOME: dir, SYSTEM_OPERATOR_ID: 'o1' },
        name: 'claude-code',
        notifications: { 'notifications/tools/list_changed': (notice) => heard.push(notice) },
        listen: { toolsListChanged: true },
      })
    ).client
    clients.push(client)
    assert.ok(!(await hasApproval()), 'short: the Host does not answer')
    heard.length = 0
    for (const socket of sockets) socket.destroy()
    await Promise.all(silent.map((server) => new Promise((resolve) => server.close(resolve))))
    served = await serve(host, { ...paths, methods })
    await until('tools/list_changed', async () => heard.length > 0)
    assert.ok(await hasApproval(), 'the next list holds the approval tools')
    assert.equal(heard.length, 1, 'announced exactly once')
    // A Host that answers within the bound: complete at the first answer, nothing announced.
    heard.length = 0
    assert.ok(await hasApproval(), 'complete in the first answer')
    await new Promise((resolve) => setTimeout(resolve, 100))
    assert.equal(heard.length, 0)
  } finally {
    await client.close()
    await served?.close()
    await host.close()
    rmSync(dir, { recursive: true, force: true })
  }
})

/** A raw `system mcp` over stdio on a Host whose `work.submit` (or `gated`) waits for `release()`: the SDK client cannot offer the Tasks extension. */
async function heldSubmit(gated: 'work.submit' | 'work.show' = 'work.submit') {
  const dir = mkdtempSync('/tmp/sm-held-')
  mkdirSync(join(dir, 'system'))
  mkdirSync(join(dir, 'data'))
  const f = fixture()
  const host = await f.startHost(join(dir, 'data'))
  const methods = operations({ capabilities: f.capabilities, artifact: (id: string) => artifacts.get(id) } as Services)
  let release!: () => void
  const gate = new Promise<void>((resolve) => {
    release = resolve
  })
  let arrived!: () => void
  /** Resolves once a call of `gated` has reached the Host and waits at the gate. */
  const reached = new Promise<void>((resolve) => {
    arrived = resolve
  })
  const submit = methods[gated] as (typeof methods)['work.submit']
  const held = { ...methods, [gated]: { ...submit, handler: async (h: any, p: unknown, c: any) => (arrived(), await gate, submit.handler(h, p, c)) } }
  const server = await serve(host, { path: join(dir, 'system', 'host.sock'), methods: held as typeof methods })
  const child = spawn(process.execPath, [entry, 'mcp'], { env: { ...process.env, DSH_HOME: dir, SYSTEM_OPERATOR_ID: 'o1' }, stdio: ['pipe', 'pipe', 'ignore'] })
  const replies = new Map<number, (reply: any) => void>()
  const got: any[] = []
  createInterface({ input: child.stdout }).on('line', (line) => {
    const reply = JSON.parse(line)
    got.push(reply)
    replies.get(reply.id)?.(reply)
  })
  const answer = (id: number) =>
    new Promise<any>((resolve) => (got.find((r) => r.id === id) ? resolve(got.find((r) => r.id === id)) : replies.set(id, resolve)))
  let next = 0
  /** Sends a request; `id` reuses one already sent (a client breaking JSON-RPC), else the next. */
  const send = (method: string, params: Record<string, unknown>, tasks: boolean, id?: number): number => {
    const meta = {
      'io.modelcontextprotocol/protocolVersion': '2026-07-28',
      'io.modelcontextprotocol/clientInfo': { name: 'raw', version: '0' },
      'io.modelcontextprotocol/clientCapabilities': tasks ? { extensions: { 'io.modelcontextprotocol/tasks': {} } } : {},
    }
    if (id === undefined) id = next += 1
    child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params: { ...params, _meta: meta } })}\n`)
    return id
  }
  const cancel = (requestId: number) => child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', method: 'notifications/cancelled', params: { requestId } })}\n`)
  const close = async () => {
    release()
    child.kill()
    await server.close()
    await host.close()
    rmSync(dir, { recursive: true, force: true })
  }
  return { send, answer, release, reached, cancel, got, close }
}

test('a Tasks work.submit that the Host holds does not delay the answer to a later tools/list', { timeout: 120_000 }, async () => {
  const raw = await heldSubmit()
  try {
    const submit = raw.send('tools/call', { name: 'work.submit', arguments: { capabilities: ['repo.write'], run: false } }, true)
    const list = raw.send('tools/list', {}, false)
    const listed = await raw.answer(list)
    assert.ok(Array.isArray(listed.result.tools))
    assert.equal(
      raw.got.some((r) => r.id === submit),
      false,
    )
    raw.release()
    const task = await raw.answer(submit)
    assert.equal(task.result.resultType, 'task')
    assert.equal(typeof task.result.taskId, 'string')
  } finally {
    await raw.close()
  }
})

test('two Tasks requests at once each get their own answer', { timeout: 120_000 }, async () => {
  const raw = await heldSubmit()
  try {
    const first = raw.send('tools/call', { name: 'work.submit', arguments: { capabilities: ['repo.write'], run: false } }, true)
    const second = raw.send('tools/call', { name: 'work.submit', arguments: { capabilities: ['repo.write'], run: false } }, true)
    const unknown = raw.send('tasks/get', { taskId: 'no-such-work' }, true)
    assert.equal((await raw.answer(unknown)).error.code, -32602)
    raw.release()
    const [a, b] = await Promise.all([raw.answer(first), raw.answer(second)])
    assert.equal(a.result.resultType, 'task')
    assert.equal(b.result.resultType, 'task')
    assert.notEqual(a.result.taskId, b.result.taskId)
  } finally {
    await raw.close()
  }
})

test('a cancelled Tasks work.submit gets no late answer; by design its write, already sent, still admits the Work', { timeout: 120_000 }, async () => {
  const raw = await heldSubmit()
  try {
    const submit = raw.send('tools/call', { name: 'work.submit', arguments: { capabilities: ['repo.write'], run: false } }, true)
    // The write has reached the Host when it is cancelled.
    await raw.reached
    raw.cancel(submit)
    // The Host runs in this process: an answered request sent after the cancel on the same stream shows the server read the cancel before the
    // Host is released (else the Host may answer first, and a cancel after the answer is rightly too late; see the test below with 20 requests).
    await raw.answer(raw.send('tools/list', {}, false))
    raw.release()
    let works: { id: string }[] = []
    for (let i = 0; i < 100 && works.length === 0; i += 1) {
      const listed = await raw.answer(raw.send('tools/call', { name: 'work.list', arguments: {} }, false))
      works = JSON.parse(listed.result.content[0].text)
      if (works.length === 0) await new Promise((resolve) => setTimeout(resolve, 50))
    }
    assert.equal(works.length, 1, 'the admitted Work stays: cancelling the request neither cancels nor rolls it back')
    // Core cancellation: the receiver SHOULD NOT answer a cancelled request. One more round trip, then no answer to it.
    await raw.answer(raw.send('tools/list', {}, false))
    assert.equal(
      raw.got.some((r) => r.id === submit),
      false,
      JSON.stringify(raw.got.find((r) => r.id === submit)),
    )
  } finally {
    await raw.close()
  }
})

test('a cancelled tasks/get stops waiting for the Host and gets no late answer', { timeout: 120_000 }, async () => {
  const raw = await heldSubmit('work.show')
  try {
    const get = raw.send('tasks/get', { taskId: 'no-such-work' }, true)
    await raw.reached
    raw.cancel(get)
    // The read is abandoned at once: a later request is answered while the Host still holds it.
    await raw.answer(raw.send('tools/list', {}, false))
    raw.release()
    await raw.answer(raw.send('tools/list', {}, false))
    assert.equal(
      raw.got.some((r) => r.id === get),
      false,
      JSON.stringify(raw.got.find((r) => r.id === get)),
    )
  } finally {
    await raw.close()
  }
})

test('two requests that reuse one id each keep their own cancel: a cancel ends only the newer, and the earlier is answered once', {
  timeout: 120_000,
}, async () => {
  const raw = await heldSubmit('work.show')
  try {
    const id = raw.send('tasks/get', { taskId: 'no-such-work' }, true)
    raw.send('tasks/get', { taskId: 'no-such-work' }, true, id)
    await raw.reached
    // The id names the newest request; the earlier one is not touched.
    raw.cancel(id)
    // The Host runs in this process: an answered request sent after the cancel on the same stream shows the server read the cancel before the
    // Host is released (else the Host may answer first, and a cancel after the answer is rightly too late; see the test below with 20 requests).
    await raw.answer(raw.send('tools/list', {}, false))
    raw.release()
    await raw.answer(raw.send('tools/list', {}, false))
    await new Promise((resolve) => setTimeout(resolve, 200))
    await raw.answer(raw.send('tools/list', {}, false))
    const answers = raw.got.filter((r) => r.id === id)
    assert.equal(answers.length, 1, JSON.stringify(answers))
    assert.equal(answers[0].error?.code, -32602)
  } finally {
    await raw.close()
  }
})

test('cancelled and answered Tasks requests leave no pending entry: after many, a later request is still answered at once', { timeout: 120_000 }, async () => {
  const raw = await heldSubmit('work.show')
  try {
    const ids = Array.from({ length: 20 }, () => raw.send('tasks/get', { taskId: 'no-such-work' }, true))
    await raw.reached
    for (const id of ids.slice(0, 10)) raw.cancel(id)
    // The Host runs in this process: released before the server has read the cancels, it may answer first, and a cancel that comes
    // after the answer is (rightly) too late. An answered tools/list, sent after the cancels on the same stream, shows they were read.
    await raw.answer(raw.send('tools/list', {}, false))
    raw.release()
    await raw.answer(raw.send('tools/list', {}, false))
    for (const id of ids.slice(10)) assert.equal((await raw.answer(id)).error?.code, -32602)
    await new Promise((resolve) => setTimeout(resolve, 200))
    assert.equal(raw.got.filter((r) => ids.slice(0, 10).includes(r.id)).length, 0)
  } finally {
    await raw.close()
  }
})

const taskGet = (error: Error) => {
  const stub = { call: async () => Promise.reject(error), close: () => {}, onNotice: () => {} } as never
  const session = createMcpServer('/nonexistent', async () => stub)
  const meta = { 'io.modelcontextprotocol/clientCapabilities': { extensions: { 'io.modelcontextprotocol/tasks': {} } } }
  return session.tasks({ id: 1, method: 'tasks/get', params: { taskId: 'w-1', _meta: meta } }).finally(() => session.close())
}

test('tasks/get while the Host is not running answers a JSON-RPC error and no task status', async () => {
  const answer = (await taskGet(new NotRunning('Host not running'))) as any
  assert.equal(answer.error?.code, -32603)
  assert.equal(answer.result, undefined)
})

test('tasks/get takes an RpcError of another class with the same name as the Host refusal', async () => {
  class Other extends Error {
    code = -32000
  }
  Object.defineProperty(Other, 'name', { value: 'RpcError' })
  const answer = (await taskGet(new Other('no such work'))) as any
  assert.equal(answer.error?.code, -32602)
  assert.match(answer.error.message, /^no task w-1/)
})

const taskCancel = (error: Error) => {
  const stub = { call: async () => Promise.reject(error), close: () => {}, onNotice: () => {} } as never
  const session = createMcpServer('/nonexistent', async () => stub)
  const meta = { 'io.modelcontextprotocol/clientCapabilities': { extensions: { 'io.modelcontextprotocol/tasks': {} } } }
  return session.tasks({ id: 1, method: 'tasks/cancel', params: { taskId: 'w-1', _meta: meta } }).finally(() => session.close())
}

test('tasks/get and tasks/cancel answer -32603 when the Host answers UPGRADING, and -32602 for a refusal', async () => {
  for (const ask of [taskGet, taskCancel]) {
    const upgrading = (await ask(new RpcError(UPGRADING, 'Host is upgrading'))) as any
    assert.equal(upgrading.error?.code, -32603)
    assert.equal(upgrading.result, undefined)
    const refused = (await ask(new RpcError(-32000, 'no such work'))) as any
    assert.equal(refused.error?.code, -32602)
    assert.match(refused.error.message, /^no task w-1/)
  }
})

/** A `tools/call` through the real createMcpServer, whose Host client is a stub: `lose` says which sends lose their reply. */
async function stubbed(lose: (method: string, n: number) => boolean) {
  const sent: { method: string; params: Record<string, unknown> }[] = []
  const stub = {
    call: async (method: string, params: Record<string, unknown>) => {
      sent.push({ method, params })
      if (lose(method, sent.filter((s) => s.method === method).length)) throw new NotRunning('Host not running')
      return { defect: `sha256:${'a'.repeat(64)}` }
    },
    close: () => {},
    onNotice: () => {},
  } as never
  const session = createMcpServer('/nonexistent', async () => stub)
  const replies = new Map<number, (reply: any) => void>()
  const transport = {
    start: async () => {},
    close: async () => {},
    send: async (message: any) => replies.get(message.id)?.(message),
  } as any
  await session.server.connect(transport)
  let next = 0
  const call = (name: string, args: Record<string, unknown>) =>
    new Promise<any>((resolve) => {
      next += 1
      replies.set(next, resolve)
      const meta = {
        'io.modelcontextprotocol/protocolVersion': '2026-07-28',
        'io.modelcontextprotocol/clientInfo': { name: 'stub', version: '0' },
        'io.modelcontextprotocol/clientCapabilities': {},
      }
      transport.onmessage({ jsonrpc: '2.0', id: next, method: 'tools/call', params: { name, arguments: args, _meta: meta } })
    })
  return { sent, call, close: () => session.close() }
}

const THREE: [string, Record<string, unknown>][] = [
  ['defect.add', { subject: 'i-1', foundBy: 'w', reason: 'r', guardrail: 'none: x' }],
  ['defect.withdraw', { withdraws: `sha256:${'b'.repeat(64)}`, reason: 'r' }],
  ['artifact.confirm', { subject: `sha256:${'c'.repeat(64)}` }],
]

test('a defect.add, defect.withdraw or artifact.confirm repeated after a lost reply carries the date of the first send', async () => {
  const h = await stubbed((_m, n) => n === 1)
  try {
    for (const [name, args] of THREE) {
      const before = h.sent.length
      const reply = await h.call(name, args)
      assert.ok(!reply.error && !reply.result?.isError, `${name}: ${JSON.stringify(reply)}`)
      const both = h.sent.slice(before)
      assert.equal(both.length, 2, name)
      assert.equal(typeof both[0]!.params.date, 'string', name)
      assert.equal(both[1]!.params.date, both[0]!.params.date, name)
      assert.equal(both[1]!.params.commandId, both[0]!.params.commandId, name)
    }
  } finally {
    await h.close()
  }
})

test('a date given by the caller is kept for those three tools', async () => {
  const h = await stubbed((_m, n) => n === 1)
  try {
    for (const [name, args] of THREE) {
      const before = h.sent.length
      await h.call(name, { ...args, date: '2026-01-02' })
      for (const s of h.sent.slice(before)) assert.equal(s.params.date, '2026-01-02', name)
    }
  } finally {
    await h.close()
  }
})
