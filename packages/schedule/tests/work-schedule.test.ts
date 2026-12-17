import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { REFUSED, RpcError } from '@system/host-protocol'
import type { HostClient } from '@system/host-protocol/client'
import { carrySchedule } from '../src/scheduled.ts'

function setup() {
  const dir = mkdtempSync(join(tmpdir(), 'work-schedule-'))
  const install = join(dir, 'install')
  const file = join(dir, 'ask.yaml')
  writeFileSync(file, 'kind: work\nworkflow: develop\nquestions: [one, two]\nat: daily\n')
  const state = join(install, 'schedule-state', 'ask.json')
  const out: string[] = []
  const err: string[] = []
  const notified: string[] = []
  return { dir, install, file, state, out, err, notified, io: { out: (t: string) => out.push(t), err: (t: string) => err.push(t) } }
}

function fakeHost(submit: () => unknown) {
  const calls: string[] = []
  const host = {
    call: async (method: string) => {
      calls.push(method)
      if (method === 'task.new') return { task: 'sha256:' + 'a'.repeat(64) }
      if (method === 'work.submit') return submit()
      throw new Error(`unexpected ${method}`)
    },
  } as unknown as HostClient
  return { host, calls }
}

const run = (s: ReturnType<typeof setup>, host: HostClient) => {
  process.env.SYSTEM_INSTALL = s.install
  process.env.SYSTEM_SCHEDULE_NOTIFY_COMMAND = `printf '%s\\n' "$1" >> ${join(s.dir, 'notified')}`
  return carrySchedule(host, s.file, { home: s.dir, now: () => new Date('2026-12-14T00:00:00Z') }, s.io)
}

test('a refused submit leaves the position; a corrupt state file fails the firing and is kept', async () => {
  const s = setup()
  const refusing = fakeHost(() => {
    throw new RpcError(REFUSED, 'no room')
  })
  assert.equal(await run(s, refusing.host), 1)
  assert.equal(existsSync(s.state), false)
  assert.match(readFileSync(join(s.dir, 'notified'), 'utf8'), /^2026-12-14 ask: pass failed, cause: no room$/m)

  const accepting = fakeHost(() => ({ id: 'w-1' }))
  assert.equal(await run(s, accepting.host), 0)
  assert.deepEqual(JSON.parse(readFileSync(s.state, 'utf8')), { next: 1, work: 'w-1' })

  mkdirSync(join(s.install, 'schedule-state'), { recursive: true })
  writeFileSync(s.state, '{ not json')
  const again = fakeHost(() => ({ id: 'w-2' }))
  assert.equal(await run(s, again.host), 1)
  assert.equal(readFileSync(s.state, 'utf8'), '{ not json')
  assert.deepEqual(again.calls, [])
  assert.match(s.err.join(''), /not JSON/)
})

test('an abstract socket error reaches the notifier and its own command failure does not replace the cause', async (t) => {
  const s = setup()
  const env = process.env
  t.after(() => {
    process.env = env
    rmSync(s.dir, { recursive: true, force: true })
  })
  writeFileSync(s.file, 'kind: items\nrepositories: [/r]\nat: daily\n')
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
  assert.match(s.err[1]!, /^notifier command failed: .*listen EPERM: \\0system-carry:test/)
  assert.equal(s.err.length, 2)
})
