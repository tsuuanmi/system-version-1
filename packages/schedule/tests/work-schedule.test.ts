import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { REFUSED, RpcError } from '@system/host-protocol'
import { caller, type HostClient } from '@system/host-protocol/client'
import { operations, type Services } from '@system/host-protocol/operations'
import type { Host } from '@system/work'
import { carrySchedule } from '../src/scheduled.ts'

function setup() {
  const dir = mkdtempSync(join(tmpdir(), 'work-schedule-'))
  const install = join(dir, 'install')
  const file = join(dir, 'ask.yaml')
  writeFileSync(file, 'kind: work\nworkflow: develop\nquestions: [one, two]\nat: daily\n')
  const state = join(install, 'schedule-state', 'ask.json')
  const out: string[] = []
  const err: string[] = []
  return { dir, install, file, state, out, err, io: { out: (t: string) => out.push(t), err: (t: string) => err.push(t) } }
}

function fakeHost(
  submit: (params: Record<string, unknown>) => unknown,
  show: (params: Record<string, unknown>) => unknown = () => ({ state: { status: 'succeeded' } }),
) {
  const calls: string[] = []
  const host = {
    call: async (method: string, params: Record<string, unknown>) => {
      calls.push(method)
      if (method === 'task.new') return { task: 'sha256:' + 'a'.repeat(64) }
      if (method === 'work.show') return show(params)
      if (method === 'work.submit') return submit(params)
      throw new Error(`unexpected ${method}`)
    },
  } as unknown as HostClient
  return { host, calls }
}

function acknowledged(params: Record<string, unknown>, id = 'w-1') {
  return {
    id,
    events: [{ type: 'admitted', input: params.input, caller: caller() }],
    receipts: [{ commandId: params.commandId, result: { workId: id } }],
  }
}

async function run(s: ReturnType<typeof setup>, host: HostClient, { home = s.dir, operator = 'tester' } = {}) {
  const env = process.env
  try {
    process.env = {
      ...env,
      SYSTEM_OPERATOR_ID: operator,
      SYSTEM_INSTALL: s.install,
      SYSTEM_SCHEDULE_NOTIFY_URL: '',
      SYSTEM_SCHEDULE_NOTIFY_COMMAND: `printf '%s\\n' "$1" >> ${join(s.dir, 'notified')}`,
    }
    return await carrySchedule(host, s.file, { home, now: () => new Date('2026-12-14T00:00:00Z') }, s.io)
  } finally {
    process.env = env
  }
}

test('running and held Work skips make no writes or notifications and held points to current options', async (t) => {
  const s = setup()
  t.after(() => rmSync(s.dir, { recursive: true, force: true }))
  mkdirSync(join(s.install, 'schedule-state'), { recursive: true })
  const before = JSON.stringify({ next: 1, work: 'work:old' })
  writeFileSync(s.state, before)
  for (const status of ['running', 'held']) {
    const current = fakeHost(acknowledged, () => ({ state: { status } }))
    assert.equal(await run(s, current.host), 0)
    assert.deepEqual(current.calls, ['work.show'])
    assert.equal(readFileSync(s.state, 'utf8'), before)
  }
  assert.deepEqual(s.out, [
    '2026-12-14 ask: skipped, Work work:old still running\n',
    '2026-12-14 ask: skipped, Work work:old held; inspect with system work show work:old\n',
  ])
  assert.deepEqual(s.err, [])
  assert.equal(existsSync(join(s.dir, 'notified')), false)
})

test('only a missing previous Work lets the Schedule continue after a refused lookup', async (t) => {
  const s = setup()
  t.after(() => rmSync(s.dir, { recursive: true, force: true }))
  mkdirSync(join(s.install, 'schedule-state'), { recursive: true })
  const before = JSON.stringify({ next: 1, work: 'work:old' })
  writeFileSync(s.state, before)
  for (const data of [undefined, { missingWork: 'work:other' }]) {
    const refused = fakeHost(acknowledged, () => {
      throw new RpcError(REFUSED, 'lookup refused', data)
    })
    assert.equal(await run(s, refused.host), 1)
    assert.deepEqual(refused.calls, ['work.show'])
    assert.equal(readFileSync(s.state, 'utf8'), before)
  }

  const empty = { view: { get: () => undefined } } as unknown as Host
  const show = operations({} as Services)['work.show']
  const missing = fakeHost(acknowledged, (params) => show.handler(empty, params, caller()))
  assert.equal(await run(s, missing.host), 0)
  assert.deepEqual(missing.calls, ['work.show', 'task.new', 'work.submit'])
  assert.deepEqual(JSON.parse(readFileSync(s.state, 'utf8')), { next: 2, work: 'w-1' })
})

test('a lost submit reply replays the exact admitted Work even after a Schedule edit', async (t) => {
  const s = setup()
  t.after(() => rmSync(s.dir, { recursive: true, force: true }))
  mkdirSync(join(s.install, 'schedule-state'), { recursive: true })
  writeFileSync(s.state, JSON.stringify({ next: 1, work: 'old' }))
  const admitted = new Map<string, string>()
  const requests: Record<string, unknown>[] = []
  let beforeSubmit = ''
  const submit = (params: Record<string, unknown>) => {
    requests.push(params)
    const id = String(params.commandId ?? requests.length)
    if (!admitted.has(id)) admitted.set(id, `w-${admitted.size + 1}`)
    if (requests.length === 1) {
      beforeSubmit = readFileSync(s.state, 'utf8')
      throw new Error('reply lost')
    }
    return acknowledged(params, admitted.get(id))
  }
  assert.equal(await run(s, fakeHost(submit).host), 1)
  assert.equal(readFileSync(s.state, 'utf8'), beforeSubmit)
  assert.equal(JSON.parse(beforeSubmit).next, 1)
  writeFileSync(s.file, 'kind: work\nworkflow: research\nquestions: [edited]\nat: daily\n')
  const retry = fakeHost(submit)
  assert.equal(await run(s, retry.host), 0)
  assert.equal(admitted.size, 1)
  assert.deepEqual(retry.calls, ['work.submit'])
  assert.equal(typeof requests[0]!.commandId, 'string')
  assert.deepEqual(requests[1], requests[0])
  assert.deepEqual(JSON.parse(readFileSync(s.state, 'utf8')), { next: 2, work: 'w-1' })
  assert.deepEqual(JSON.parse(s.out[0]!), { schedule: 'ask', question: 1, work: 'w-1' })
})

test('a refused submit preserves the pending command; corrupt state fails the firing and is kept', async (t) => {
  const s = setup()
  t.after(() => rmSync(s.dir, { recursive: true, force: true }))
  const refusing = fakeHost(() => {
    throw new RpcError(REFUSED, 'no room')
  })
  assert.equal(await run(s, refusing.host), 1)
  assert.ok(existsSync(s.state))
  const position = JSON.parse(readFileSync(s.state, 'utf8'))
  assert.equal(position.next, 0)
  assert.ok(position.pending.commandId)
  assert.match(readFileSync(join(s.dir, 'notified'), 'utf8'), /^2026-12-14 ask: pass failed, cause: no room$/m)

  const wrongCaller = fakeHost(acknowledged)
  assert.equal(await run(s, wrongCaller.host, { operator: 'another' }), 1)
  assert.equal(await run(s, wrongCaller.host, { home: s.install }), 1)
  assert.deepEqual(wrongCaller.calls, [])
  for (const change of [{ commandId: 'other' }, { input: 'other' }]) {
    const wrongReply = fakeHost((params) => acknowledged({ ...params, ...change }))
    assert.equal(await run(s, wrongReply.host), 1)
    assert.deepEqual(JSON.parse(readFileSync(s.state, 'utf8')), position)
  }
  const accepting = fakeHost(acknowledged)
  assert.equal(await run(s, accepting.host), 0)
  assert.deepEqual(accepting.calls, ['work.submit'])
  assert.deepEqual(JSON.parse(readFileSync(s.state, 'utf8')), { next: 1, work: 'w-1' })

  const invalid = JSON.stringify({ ...position, pending: { ...position.pending, force: true } })
  writeFileSync(s.state, invalid)
  const malformed = fakeHost(acknowledged)
  assert.equal(await run(s, malformed.host), 1)
  assert.deepEqual(malformed.calls, [])
  assert.equal(readFileSync(s.state, 'utf8'), invalid)
  writeFileSync(s.state, '{ not json')
  const again = fakeHost(acknowledged)
  assert.equal(await run(s, again.host), 1)
  assert.equal(readFileSync(s.state, 'utf8'), '{ not json')
  assert.deepEqual(again.calls, [])
  assert.match(s.err.join(''), /not JSON/)
})

test('the notifier gets one line for a multiline repository name and its command failure preserves the socket error', async (t) => {
  const s = setup()
  const env = process.env
  t.after(() => {
    process.env = env
    rmSync(s.dir, { recursive: true, force: true })
  })
  writeFileSync(s.file, 'kind: items\nrepositories: ["/r\\r\\nteam"]\nat: daily\n')
  process.env = {
    ...env,
    SYSTEM_SCHEDULE_NOTIFY_URL: '',
    SYSTEM_SCHEDULE_NOTIFY_COMMAND: 'printf "%s" "$1" >&2; exit 1',
  }
  const host = {
    call: async () => {
      throw new Error('listen EPERM: \0system-carry:test')
    },
  } as unknown as HostClient
  assert.equal(await carrySchedule(host, s.file, { home: s.dir, check: true }, s.io), 1)
  assert.match(s.err[0]!, /listen EPERM/)
  assert.match(s.err[1]!, /^notifier command failed: .* r team: check failed: .*listen EPERM: \\0system-carry:test/)
  assert.equal(s.err.length, 2)
})
