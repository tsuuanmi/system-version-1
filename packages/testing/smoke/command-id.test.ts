/** i-52: the same `commandId` twice gives one result for the five write operations, through a real Host, also across a Host restart. */
import assert from 'node:assert/strict'
import { mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import { connectMcp, type McpClient } from '../support/mcp.ts'
import { NotAnswering, VERSION, connectHello } from '../../host-protocol/src/index.ts'
import { hostClient } from '../../host-protocol/src/client.ts'
import { operatorSocketPath } from '../../host-protocol/src/socket.ts'
import { entryOf, repo, systemCli } from '../support/cli.ts'
import { gitIn } from '../support/repo.ts'

const cli = systemCli('system-cmdid', { SYSTEM_OPERATOR_ID: 'tester' })
const home = cli.home
let project = ''
let client: McpClient

const connect = async () => (await connectMcp({ args: [entryOf(repo), 'mcp'], env: cli.env as Record<string, string>, name: 'command-id' })).client

before(async () => {
  assert.equal(cli.run(['init']).status, 0)
  await cli.start()
  client = await connect()
  project = realpathSync(mkdtempSync(join(home, 'repo-')))
  const git = (...args: string[]) => gitIn(project, args)
  git('init', '--quiet', '-b', 'dev')
  writeFileSync(join(project, 'README.md'), 'hello world\n')
  git('add', '.')
  git('commit', '--quiet', '-m', 'init')
})

after(async () => {
  await client.close()
  await cli.stop()
  rmSync(home, { recursive: true, force: true })
})

const call = async (name: string, args: Record<string, unknown>) => {
  const result = await client.callTool({ name, arguments: args })
  const text = (result.content as { text: string }[])[0]!.text
  return { failed: result.isError === true, text }
}
const ok = async (name: string, args: Record<string, unknown>) => {
  const done = await call(name, args)
  assert.equal(done.failed, false, done.text)
  return JSON.parse(done.text)
}
/** An operator-socket call by a human: `release.approve` is for no other caller. */
async function approve(commit: string, commandId: string): Promise<{ approval: string }> {
  const direct = await connectHello(operatorSocketPath(home), { version: VERSION, caller: { type: 'human', operatorId: 'tester' } })
  try {
    return (await direct.call('release.approve', { commit, commandId })) as { approval: string }
  } finally {
    direct.close()
  }
}

const item = () => ({
  title: 'Write the greeting',
  goal: 'The greeting says hello.',
  anchors: [{ path: 'README.md', excerpt: 'hello world' }],
  files: [{ path: 'README.md', why: 'holds the greeting' }],
  tests: [{ path: 'greet.test.ts', name: 'greets' }],
  entryNone: 'a data file',
  doneWhen: [{ text: 'it greets' }],
})
/** The IDs of the Items of the Host's store for `project` (ADR-0049). */
const itemFiles = () => (JSON.parse(cli.run(['status', '--repo', project, '--json']).stdout) as { items: { id: string }[] }).items.map((i) => i.id).sort()

test('defect.add, defect.withdraw, artifact.confirm, release.approve and item.new with the same commandId twice give one result', async () => {
  const defect = { subject: 'ms-1', foundBy: 'operator', reason: 'r', guardrail: 'none: test', date: '2026-12-01' }
  const first = await ok('defect.add', { ...defect, commandId: 'd-1' })
  await new Promise((resolve) => setTimeout(resolve, 5))
  assert.equal((await ok('defect.add', { ...defect, commandId: 'd-1' })).defect, first.defect)
  assert.match((await call('defect.add', { ...defect, reason: 'other', commandId: 'd-1' })).text, /different arguments/)

  const withdraw = { withdraws: first.defect, reason: 'wrong', date: '2026-12-01' }
  const w = await ok('defect.withdraw', { ...withdraw, commandId: 'w-1' })
  assert.equal((await ok('defect.withdraw', { ...withdraw, commandId: 'w-1' })).withdrawal, w.withdrawal)

  const confirm = { subject: first.defect, note: 'checked', date: '2026-12-01' }
  const c = await ok('artifact.confirm', { ...confirm, commandId: 'c-1' })
  assert.equal((await ok('artifact.confirm', { ...confirm, commandId: 'c-1' })).confirmation, c.confirmation)

  const a = await approve('abcdef1', 'a-1')
  assert.equal((await approve('abcdef1', 'a-1')).approval, a.approval)

  const made = await ok('item.new', { repository: project, item: item(), commandId: 'n-1' })
  assert.equal((await ok('item.new', { repository: project, item: item(), commandId: 'n-1' })).id, made.id)
  assert.equal(itemFiles().length, 1)
  assert.notEqual((await ok('item.new', { repository: project, item: item(), commandId: 'n-2' })).id, made.id, 'two ids with equal content are two Items')
  assert.equal(itemFiles().length, 2)
})

test('a repeat of item.new after a Host restart gives the same i-<n> and no second Item', async () => {
  const made = await ok('item.new', { repository: project, item: { ...item(), title: 'Another' }, commandId: 'n-restart' })
  const files = itemFiles()
  await client.close()
  await cli.start()
  client = await connect()
  const again = await ok('item.new', { repository: project, item: { ...item(), title: 'Another' }, commandId: 'n-restart' })
  assert.equal(again.id, made.id)
  assert.deepEqual(itemFiles(), files)
  assert.match((await call('item.new', { repository: project, item: { ...item(), title: 'Else' }, commandId: 'n-restart' })).text, /different arguments/)
  const d = { subject: 'ms-2', foundBy: 'operator', reason: 'r', guardrail: 'none: test', date: '2026-12-01' }
  const first = await ok('defect.add', { ...d, commandId: 'd-restart' })
  await client.close()
  await cli.start()
  client = await connect()
  assert.equal((await ok('defect.add', { ...d, commandId: 'd-restart' })).defect, first.defect)
})

test('a lost reply to item.new is resent with the same id and gives one Item; item.claim is not resent', async () => {
  const before = itemFiles().length
  const direct = await connectHello(operatorSocketPath(home), { version: VERSION, caller: { type: 'human', operatorId: 'tester' } })
  try {
    const lose = (method: string, params: object) =>
      (
        hostClient({
          err: () => {},
          open: async () => ({
            close: () => direct.close(),
            // The Host does the call, and its reply is lost the first time.
            call: async (m: string, p?: unknown) => {
              const sent = (calls[m] = (calls[m] ?? 0) + 1)
              const reply = await direct.call(m, p).catch((error: unknown) => (sent === 1 ? undefined : Promise.reject(error)))
              if (sent === 1) throw new NotAnswering(`the Host is not answering ${m}`)
              return reply
            },
          }),
        }).call as unknown as (method: string, params: object) => Promise<unknown>
      )(method, params)
    const calls: Record<string, number> = {}
    const made = (await lose('item.new', { repository: project, item: { ...item(), title: 'Lost reply' } })) as { id: string }
    assert.equal(calls['item.new'], 2)
    assert.ok(made.id)
    assert.equal(itemFiles().length, before + 1)
    await assert.rejects(lose('item.claim', { repository: project, item: made.id }), NotAnswering)
    assert.equal(calls['item.claim'], 1)
  } finally {
    direct.close()
  }
})

test('a refused command with a commandId runs when the cause is fixed and the same id is sent again', async () => {
  const later = { ...item(), title: 'Anchored later', anchors: [{ path: 'later.md', excerpt: 'arrives later' }] }
  const refused = await call('item.new', { repository: project, item: later, commandId: 'n-fixed' })
  assert.equal(refused.failed, true, refused.text)
  const before = itemFiles().length
  writeFileSync(join(project, 'later.md'), 'arrives later\n')
  gitIn(project, ['add', 'later.md'])
  gitIn(project, ['commit', '--quiet', '-m', 'later'])
  const made = await ok('item.new', { repository: project, item: later, commandId: 'n-fixed' })
  assert.ok(made.id)
  assert.equal(itemFiles().length, before + 1)
  assert.equal((await ok('item.new', { repository: project, item: later, commandId: 'n-fixed' })).id, made.id, 'the result is remembered')
})
