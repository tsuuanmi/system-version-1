/**
 * Provider portability (Vision; RES-0068 section 5, P1, P3, P6): a Work stays readable through any client, a retry may name an
 * Account of another Provider, and the record outlives the Provider that made it. Fakes only, offline.
 */
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import { connectMcp, type McpClient } from '../support/mcp.ts'
import { entryOf, repo, systemCli } from '../support/cli.ts'
import { withFakes } from '../support/fakes.ts'

const cli = systemCli('system-portability', { SYSTEM_OPERATOR_ID: 'tester' })
const home = cli.home
const patch = join(home, 'profiles', 'system', 'cordis.patch.yml')
const caps = ['repo.write', 'develop.implement', 'tier.standard']
const profile = (refs: string[]) => withFakes({ workers: caps, workerRefs: refs, verifiers: ['code.required-checks'], effects: ['git.publish'] })
const develop = join(repo, 'packages', 'workflows', 'develop.yaml')
let client: McpClient
let input = ''

interface Shown {
  events: Record<string, any>[]
  state: Record<string, any>
  [key: string]: any
}
const show = (id: string) => {
  const ran = cli.run(['work', 'show', id])
  assert.equal(ran.status, 0, ran.stderr)
  return JSON.parse(ran.stdout) as Shown
}
const mcp = async (name: string, args: Record<string, unknown>): Promise<any> => {
  const result = await client.callTool({ name, arguments: args })
  const text = (result.content as { text: string }[])[0]!.text
  assert.notEqual(result.isError, true, `${name}: ${text}`)
  return JSON.parse(text)
}
/** Every Artifact ID (`sha256:` + 64 hex) named anywhere in a record. */
const artifactIds = (record: Shown) => {
  // The hash of the Workflow file and of a command's arguments are hashes of things outside the store, not Artifacts.
  const { receipts: _receipts, ...rest } = record
  const text = JSON.stringify(rest, (key, value) => (key === 'source' ? undefined : value))
  return [...new Set(text.match(/sha256:[0-9a-f]{64}/g) ?? [])]
}
const readArtifact = (id: string) => {
  const ran = cli.run(['artifact', 'show', id])
  assert.equal(ran.status, 0, `${id}: ${ran.stderr} ${ran.stdout.slice(0, 300)}`)
  return ran.stdout
}

before(async () => {
  assert.equal(cli.run(['init']).status, 0)
  writeFileSync(patch, profile(['alpha/one', 'beta/one']))
  await cli.start({ env: { SYSTEM_FAKE_FAIL: 'implement', SYSTEM_FAKE_FAIL_KIND: 'process', SYSTEM_FAKE_FAIL_REF: 'alpha' } })
  client = (await connectMcp({ args: [entryOf(repo), 'mcp'], env: cli.env as Record<string, string>, name: 'portability' })).client
  const task = join(mkdtempSync(join(home, 'task-')), 'task.txt')
  writeFileSync(task, 'make the tests pass\n')
  input = cli.run(['artifact', 'put', task, '--media-type', 'text/plain']).stdout.trim()
  assert.match(input, /^sha256:/)
})

after(async () => {
  await client.close()
  await cli.stop()
  rmSync(home, { recursive: true, force: true })
})

let mcpWork = ''
let retriedWork = ''

test('a Work submitted through MCP reads the same through the CLI', { timeout: 240_000 }, async () => {
  const submitted = await mcp('work.submit', { workflow: develop, input })
  mcpWork = submitted.id
  assert.match(mcpWork, /^work/)
  const viaMcp = await mcp('work.show', { workId: mcpWork })
  const viaCli = show(mcpWork)
  assert.equal(viaCli.state.status, 'succeeded')
  assert.deepEqual(viaCli.events, viaMcp.events)
  assert.equal(viaCli.state.specId, viaMcp.state.specId)
  assert.deepEqual(viaCli, viaMcp)
  assert.ok(viaCli.events.length > 0)
  const ids = artifactIds(viaCli)
  assert.ok(ids.length > 0)
  for (const id of ids) readArtifact(id)
})

test('a retry names an Account of another Provider after a failed attempt and keeps the spec and criteria', { timeout: 240_000 }, () => {
  const failed = cli.run(['work', 'submit', '--workflow', develop, '--worker', 'alpha/one', '--input', input])
  assert.equal(failed.status, 1, failed.stderr)
  retriedWork = failed.stdout.trim().split('\n')[0]!
  const before = show(retriedWork)
  assert.equal(before.state.status, 'failed')
  const observedBefore = before.events.filter((e) => e.type === 'observed')
  assert.equal(observedBefore.length, 1, JSON.stringify(before.events))
  assert.equal(observedBefore[0]!.status, 'failed')

  const retried = cli.run(['work', 'retry', retriedWork, '--worker', 'beta/one', '--reason', 'another provider'])
  assert.equal(retried.status, 0, retried.stderr)
  const after = show(retriedWork)
  assert.equal(after.state.status, 'succeeded')
  assert.equal(after.state.specId, before.state.specId)
  assert.deepEqual(after.state.criteria, before.state.criteria)
  assert.deepEqual(
    after.events.filter((e) => e.type === 'dispatched' && e.executor === 'worker').map((e) => e.selected),
    ['alpha/one', 'beta/one'],
  )
  // The failed attempt and its failure stay, as recorded.
  assert.deepEqual(after.events.slice(0, before.events.length), before.events)
  const observed = after.events.filter((e) => e.type === 'observed')
  assert.equal(observed[0]!.status, 'failed')
  assert.equal(observed[1]!.status, 'succeeded')
  assert.equal(observed[1]!.worker.ref, 'beta/one')
})

test('past Works and their Artifacts read in full after their Provider is removed from the profile', { timeout: 240_000 }, async () => {
  const works = [mcpWork, retriedWork]
  const records = new Map(works.map((id) => [id, show(id)]))
  const content = new Map<string, string>()
  for (const record of records.values()) for (const id of artifactIds(record)) content.set(id, readArtifact(id))
  assert.ok(content.size > 0)
  // The same Works and their Verdicts as the MCP client reads them, before the Provider goes.
  const viaMcpBefore = new Map<string, Shown>()
  for (const id of works) viaMcpBefore.set(id, await mcp('work.show', { workId: id }))
  const verdictsOf = (record: Shown) => record.events.filter((e) => e.type === 'verified').map((e) => e.verdictId as string)
  for (const [id, record] of records) assert.ok(verdictsOf(record).length > 0, `${id} has a stored Verdict`)
  const verdictIds = [...records.values()].flatMap(verdictsOf)
  const verdictsBefore = new Map<string, unknown>()
  for (const id of verdictIds) verdictsBefore.set(id, await mcp('artifact.show', { id }))

  await client.close()
  await cli.stop()
  writeFileSync(patch, profile(['beta/one']))
  await cli.start()
  client = (await connectMcp({ args: [entryOf(repo), 'mcp'], env: cli.env as Record<string, string>, name: 'portability' })).client

  const listed = cli.run(['work', 'list', '--json'])
  assert.equal(listed.status, 0, listed.stderr)
  const ids = (JSON.parse(listed.stdout) as { id: string }[]).map((w) => w.id)
  for (const id of works) {
    assert.ok(ids.includes(id), `${id} is listed`)
    assert.deepEqual(show(id), records.get(id))
  }
  for (const [id, text] of content) assert.equal(readArtifact(id), text)
  // i-237: the reconnected MCP client reads what it read before, and each Verdict still binds the subject, criteria and evidence its Work recorded.
  for (const id of works) {
    const viaMcp = (await mcp('work.show', { workId: id })) as Shown
    assert.deepEqual(viaMcp, viaMcpBefore.get(id))
    assert.deepEqual(viaMcp, records.get(id))
    for (const verified of viaMcp.events.filter((e) => e.type === 'verified')) {
      const verdict = await mcp('artifact.show', { id: verified.verdictId })
      assert.deepEqual(
        [verdict.envelope.id, verdict.envelope.kind, verdict.envelope.content.subject, verdict.envelope.content.criteria, verdict.envelope.content.verdict],
        [verified.verdictId, 'verdict', verified.subject, verified.criteria, verified.verdict],
      )
      assert.ok(verified.evidence?.length > 0, `${verified.verdictId} has evidence`)
      assert.deepEqual(verdict.envelope.content.evidence, verified.evidence)
      assert.deepEqual(verdict, verdictsBefore.get(verified.verdictId))
    }
  }
  assert.doesNotMatch(cli.run(['workers']).stdout, /alpha\//)
})
