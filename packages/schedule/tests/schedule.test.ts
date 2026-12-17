import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { git } from '@system/git'
import { ANCHORS_REQUIRED, RpcError } from '@system/host-protocol'
import type { HostClient } from '@system/host-protocol/client'
import { failedWork, mergedWork } from '../../testing/support/records.ts'
import { runAndMaybeRetry } from '../src/carry.ts'
import { carryPass } from '../src/pass.ts'
import { parseSchedule, readSchedule } from '../src/schedule.ts'

const ok = () => undefined

test('an items Schedule keeps its repositories in order, every `at`, and the optional bounds', () => {
  const s = parseSchedule(
    `kind: items
repositories: [/w/System, /w/DNA]
at:
  - "*-*-* 01:00"
  - "*-*-* 02..07:00"
maxParallel: 2
checkAt: "*-*-* 00:30"
`,
    { calendar: ok },
  )
  assert.deepEqual(s, { kind: 'items', repositories: ['/w/System', '/w/DNA'], at: ['*-*-* 01:00', '*-*-* 02..07:00'], maxParallel: 2, checkAt: '*-*-* 00:30' })
})

test('`at` may be one string; maxParallel and checkAt are optional; ~ in a path is the home', () => {
  const s = parseSchedule('kind: items\nrepositories: [~/w/System]\nat: "daily"\n', { calendar: ok })
  assert.deepEqual(s, { kind: 'items', repositories: [join(homedir(), 'w/System')], at: ['daily'] })
})

test('a work Schedule keeps workflow, repository, questions in order and every at; its bad keys and values are refused by name', () => {
  const s = parseSchedule('kind: work\nworkflow: research\nrepository: ~/w/System\nquestions: [" first ", second]\nat: ["*-*-* 01:00", "*-*-* 02:00"]\n', {
    calendar: ok,
  })
  assert.deepEqual(s, {
    kind: 'work',
    workflow: 'research',
    repository: join(homedir(), 'w/System'),
    questions: ['first', 'second'],
    at: ['*-*-* 01:00', '*-*-* 02:00'],
  })
  assert.deepEqual(parseSchedule('kind: work\nworkflow: w\nquestions: [q]\nat: daily\n', { calendar: ok }), {
    kind: 'work',
    workflow: 'w',
    questions: ['q'],
    at: ['daily'],
  })
  const base = 'kind: work\nworkflow: w\nquestions: [q]\nat: daily\n'
  const bad: [string, RegExp][] = [
    [base + 'maxParallel: 1\n', /unknown key maxParallel/],
    [base + 'checkAt: daily\n', /unknown key checkAt/],
    [base + 'repositories: [/a]\n', /unknown key repositories/],
    [base + 'task: x\n', /unknown key task/],
    ['kind: work\nquestions: [q]\nat: daily\n', /workflow/],
    ['kind: work\nworkflow: ""\nquestions: [q]\nat: daily\n', /workflow/],
    ['kind: work\nworkflow: w\nat: daily\n', /questions/],
    ['kind: work\nworkflow: w\nquestions: []\nat: daily\n', /questions/],
    ['kind: work\nworkflow: w\nquestions: [1]\nat: daily\n', /questions/],
    ['kind: work\nworkflow: w\nquestions: ["  "]\nat: daily\n', /questions/],
    [base + 'repository: rel/path\n', /repository.*absolute/],
    ['kind: work\nworkflow: w\nquestions: [q]\n', /at/],
    ['kind: items\nrepositories: [/a]\nat: daily\nworkflow: w\n', /unknown key workflow/],
    ['kind: items\nrepositories: [/a]\nat: daily\nquestions: [q]\n', /unknown key questions/],
  ]
  for (const [text, message] of bad) assert.throws(() => parseSchedule(text, { calendar: ok }), message, text)
})

test('a work Schedule whose questions use {base} without repository is refused', () => {
  assert.throws(
    () => parseSchedule('kind: work\nworkflow: w\nquestions: [a, "at {base}"]\nat: daily\n', { calendar: ok }),
    (e: Error) => e.message.includes('{base}') && e.message.includes('repository'),
  )
  assert.equal(parseSchedule('kind: work\nworkflow: w\nrepository: /r\nquestions: ["at {base}"]\nat: daily\n', { calendar: ok }).kind, 'work')
})

test('a malformed Schedule is refused with what is wrong', () => {
  const bad: [string, RegExp][] = [
    ['- a', /mapping/],
    ['at: daily\nrepositories: [/a]', /kind/],
    ['kind: weekly\nat: daily\nrepositories: [/a]', /kind/],
    ['kind: items\nat: daily', /repositories/],
    ['kind: items\nat: daily\nrepositories: []', /repositories/],
    ['kind: items\nat: daily\nrepositories: [relative/path]', /absolute/],
    ['kind: items\nrepositories: [/a]', /at/],
    ['kind: items\nat: []\nrepositories: [/a]', /at/],
    ['kind: items\nat: daily\nrepositories: [/a]\nmaxParallel: 0', /maxParallel/],
    ['kind: items\nat: daily\nrepositories: [/a]\nmaxParallel: 1.5', /maxParallel/],
    ['kind: items\nat: daily\nrepositories: [/a]\ncheckAt: 3', /checkAt/],
    ['kind: items\nat: daily\nrepositories: [/a]\nbogus: 1', /bogus/],
    ['kind: items: [', /./],
  ]
  for (const [text, message] of bad) assert.throws(() => parseSchedule(text, { calendar: ok }), message, text)
})

test('each calendar expression goes to the checker, and its complaint refuses the file', () => {
  const seen: string[] = []
  const calendar = (expr: string) => {
    seen.push(expr)
    return expr === 'nonsense' ? 'Failed to parse calendar specification' : undefined
  }
  parseSchedule('kind: items\nrepositories: [/a]\nat: ["daily", "hourly"]\ncheckAt: weekly\n', { calendar })
  assert.deepEqual(seen, ['daily', 'hourly', 'weekly'])
  assert.throws(() => parseSchedule('kind: items\nrepositories: [/a]\nat: [daily, nonsense]\n', { calendar }), /at: "nonsense": Failed to parse/)
})

test('the default checker uses systemd-analyze when it is on the PATH, and passes when it is not', () => {
  const dir = mkdtempSync(join(tmpdir(), 'sched-'))
  const was = process.env.PATH
  try {
    process.env.PATH = dir
    assert.doesNotThrow(() => parseSchedule('kind: items\nrepositories: [/a]\nat: not a calendar\n'))
    writeFileSync(join(dir, 'systemd-analyze'), '#!/bin/sh\necho "bad: $2" >&2\nexit 1\n', { mode: 0o755 })
    assert.throws(() => parseSchedule('kind: items\nrepositories: [/a]\nat: daily\n'), /at: "daily": bad: daily/)
  } finally {
    process.env.PATH = was
    rmSync(dir, { recursive: true, force: true })
  }
})

test('readSchedule names the file in its errors', () => {
  const dir = mkdtempSync(join(tmpdir(), 'sched-'))
  try {
    const file = join(dir, 'daily.yaml')
    writeFileSync(file, 'kind: items\nat: daily\n')
    assert.throws(() => readSchedule(file, { calendar: ok }), new RegExp(`${file.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')}: .*repositories`))
    assert.throws(() => readSchedule(join(dir, 'missing.yaml'), { calendar: ok }), /missing\.yaml/)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('anchorfix-2: carryPass builds the Anchor skip reason from error.data.problems even when the message lacks "needs Anchors:"', async () => {
  const home = mkdtempSync(join(tmpdir(), 'sched-anchorfix2-home-'))
  const repo = mkdtempSync(join(tmpdir(), 'sched-anchorfix2-repo-'))
  await git(repo, ['init', '--quiet'])
  let out = ''
  let err = ''
  const host = {
    async call(method: string) {
      if (method === 'status.items')
        return {
          repository: repo,
          ref: 'HEAD',
          items: [{ id: 'a-1', listed: true, title: 'Item', state: 'todo', line: '[ ] a-1 Item - todo: nobody' }],
          notes: [],
          missing: false,
        }
      if (method === 'work.list') return []
      if (method === 'workers.list') return { registered: ['claude/a'], accounts: [], room: { accounts: 1, free: 1, unknown: [], ready: [] } }
      if (method === 'task.new') {
        throw new RpcError(ANCHORS_REQUIRED, 'refused in other words', { problems: ['no Anchor', 'file missing'] })
      }
      if (method === 'artifact.put') return { id: 'sha256:report' }
      throw new Error(`unexpected method: ${method}`)
    },
  } as unknown as HostClient
  try {
    const code = await carryPass(host, [repo], { home }, { out: (s) => (out += s), err: (s) => (err += s) })
    assert.equal(code, 0, err)
    assert.match(err, /skipping a-1: needs Anchors: no Anchor; file missing/)
    assert.doesNotMatch(err, /a-1 failed:/)
    assert.equal(out.trim(), 'sha256:report')
  } finally {
    rmSync(home, { recursive: true, force: true })
    rmSync(repo, { recursive: true, force: true })
  }
})

test('i-111: a read that fails for one Item fails that Item alone and the Pass carries the other', async () => {
  const home = mkdtempSync(join(tmpdir(), 'sched-i111-home-'))
  const repo = mkdtempSync(join(tmpdir(), 'sched-i111-repo-'))
  await git(repo, ['init', '--quiet'])
  let out = ''
  let err = ''
  const submitted: unknown[] = []
  const host = {
    async call(method: string, params: Record<string, unknown>) {
      if (method === 'status.items')
        return {
          repository: repo,
          ref: 'HEAD',
          items: [
            { id: 'a-1', listed: true, title: 'One', state: 'todo', line: '[ ] a-1 One - todo: nobody' },
            { id: 'a-2', listed: true, title: 'Two', state: 'todo', line: '[ ] a-2 Two - todo: nobody' },
          ],
          notes: [],
          missing: false,
        }
      if (method === 'work.list') return [{ id: 'work:one', item: 'a-1' }]
      if (method === 'work.show') throw new Error('the store broke')
      if (method === 'workers.list') return { registered: ['claude/a'], accounts: [], room: { accounts: 2, free: 2, unknown: [], ready: [] } }
      if (method === 'task.new') {
        submitted.push(params)
        throw new RpcError(ANCHORS_REQUIRED, 'refused', { problems: ['no Anchor'] })
      }
      if (method === 'artifact.put') return { id: 'sha256:report' }
      throw new Error(`unexpected method: ${method}`)
    },
  } as unknown as HostClient
  try {
    const code = await carryPass(host, [repo], { home }, { out: (s) => (out += s), err: (s) => (err += s) })
    assert.equal(code, 1, err)
    assert.match(err, /a-1 failed: the store broke/)
    assert.match(err, /skipping a-2: needs Anchors/)
    assert.equal(submitted.length, 1)
    assert.equal(out.trim(), 'sha256:report')
  } finally {
    rmSync(home, { recursive: true, force: true })
    rmSync(repo, { recursive: true, force: true })
  }
})

test('R9 B3: a Pass does not retry a failed Work of an Item whose current version was updated and not confirmed since; a confirmed one is retried', async () => {
  const run = async (awaitsConfirmation: boolean) => {
    const asked: string[] = []
    const host = {
      async wait(workId: string) {
        return failedWork(workId, { item: { id: 'a-1', repository: '/r' } })
      },
      async call(method: string) {
        asked.push(method)
        if (method === 'status.items')
          return {
            items: [{ id: 'a-1', listed: true, title: 'One', state: 'todo', line: 'a-1', ...(awaitsConfirmation ? { awaitsConfirmation } : {}) }],
            notes: [],
          }
        if (method === 'task.new') throw new Error('retry submitted')
        throw new Error(`unexpected method: ${method}`)
      },
    } as unknown as HostClient
    return { asked, result: runAndMaybeRetry(host, '/r', 'a-1', '[ ] a-1 One - todo: nobody', 'work:1', 0, true, [], true) }
  }
  const waiting = await run(true)
  const result = await waiting.result
  assert.equal(result.outcome, 'failed')
  assert.deepEqual(result.works, ['work:1'])
  assert.match(result.reason ?? '', /not retried: Item a-1 waits for a confirmation/)
  assert.ok(!waiting.asked.includes('task.new'))
  const confirmed = await run(false)
  await assert.rejects(confirmed.result, /retry submitted/)
})

test('a deferred Item rechecks tracked paths after a merge unblocks another Item naming the new file', async (t) => {
  const repo = mkdtempSync(join(tmpdir(), 'sched-paths-'))
  t.after(() => rmSync(repo, { recursive: true, force: true }))
  await git(repo, ['init', '--quiet'])
  const submissions: [number, string][] = []
  let iteration = 0
  const host = {
    async call(method: string, p: { item: string; input: string }) {
      if (method === 'status.items') {
        iteration++
        const item = (id: string) => ({ id, listed: true, title: id, state: 'todo', line: id === 'i-1' ? 'prepare' : 'edit shared.ts' })
        if (iteration === 2) {
          writeFileSync(join(repo, 'shared.ts'), '')
          await git(repo, ['add', 'shared.ts'])
        }
        return { items: [item(iteration === 1 ? 'i-1' : 'i-2'), item('i-3')] }
      }
      if (method === 'work.list') return []
      if (method === 'workers.list') return { registered: ['a', 'b'], accounts: [], room: { accounts: 2, free: iteration === 1 ? 1 : 2 } }
      if (method === 'task.new') return { task: p.item }
      if (method === 'item.claim') return {}
      if (method === 'work.submit') {
        submissions.push([iteration, p.input])
        return { id: p.input }
      }
      if (method === 'artifact.put') return { id: 'sha256:report' }
      throw new Error(`unexpected method: ${method}`)
    },
    wait: async (id: string) => mergedWork(id, { item: { id, repository: repo } }),
  } as unknown as HostClient
  assert.equal(await carryPass(host, [repo], { home: repo }, { out: ok, err: ok }), 0)
  assert.deepEqual(submissions, [
    [1, 'i-1'],
    [2, 'i-2'],
    [3, 'i-3'],
  ])
})
