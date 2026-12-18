import assert from 'node:assert/strict'
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { git } from '@system/git'
import { ANCHORS_REQUIRED, RpcError } from '@system/host-protocol'
import type { HostClient } from '@system/host-protocol/client'
import { failedWork, heldWork, mergedWork, workRecord } from '../../testing/support/records.ts'
import { runAndMaybeRetry } from '../src/carry.ts'
import { carryCheck } from '../src/check.ts'
import { heldWorks } from '../src/held.ts'
import { carryPass } from '../src/pass.ts'
import { formatNotifyLine, formatPassReport } from '../src/report.ts'
import { parseSchedule, readSchedule } from '../src/schedule.ts'
import { carrySchedule } from '../src/scheduled.ts'
import { capableAccounts } from '../src/workflow-choice.ts'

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
    [base.replace('workflow: w', 'workflow: research.yaml'), /workflow/],
    [base.replace('workflow: w', 'workflow: workflows/research'), /workflow/],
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
    // The expression must be a positional argument, independent of the checker's option parser.
    writeFileSync(join(dir, 'systemd-analyze'), '#!/bin/sh\n[ "$1" = calendar ] && [ "$2" = "--" ] || exit 2\necho "bad: $3" >&2\nexit 1\n', { mode: 0o755 })
    assert.throws(() => parseSchedule('kind: items\nrepositories: [/a]\nat: daily\n'), /at: "daily": bad: daily/)
    chmodSync(join(dir, 'systemd-analyze'), 0o644)
    assert.throws(() => parseSchedule('kind: work\nworkflow: research\nquestions: [q]\nat: daily\n'), /at: "daily": .*EACCES/)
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

test('anchorfix-2: carryPass uses the Host Anchor refusal, not the integration-tip warning or the RPC message', async () => {
  const home = mkdtempSync(join(tmpdir(), 'sched-anchorfix2-home-'))
  const repo = mkdtempSync(join(tmpdir(), 'sched-anchorfix2-repo-'))
  await git(repo, ['init', '--quiet'])
  let out = ''
  let err = ''
  const host = {
    async call(method: string, params: { expectedItemArtifact?: string }) {
      if (method === 'status.items')
        return {
          repository: repo,
          ref: 'HEAD',
          source: 'store',
          items: [{ ...storedItem, stale: true, staleReason: ['only a tip hint'] }],
          notes: [],
          missing: false,
        }
      if (method === 'work.list') return []
      if (method === 'workers.list') return { registered: ['claude/a'], accounts: [], room: { accounts: 1, free: 1, unknown: [], ready: [] } }
      if (method === 'task.new') {
        assert.equal(params.expectedItemArtifact, selection.artifact)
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
    const pass = { works: [], who: 'scheduled/pass' }
    return { asked, result: runAndMaybeRetry(host, { repository: '/r', id: 'a-1', itemLine: '[ ] a-1 One - todo: nobody' }, 'work:1', 0, pass) }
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

test('a Work discovered after status.items counts against maxParallel before the next Item starts', async (t) => {
  const repo = mkdtempSync(join(tmpdir(), 'sched-adopt-'))
  t.after(() => rmSync(repo, { recursive: true, force: true }))
  await git(repo, ['init', '--quiet'])
  const active = workRecord('work:1', { item: { id: 'i-1', repository: repo } })
    .dispatch('implement')
    .build()
  const submissions: [number, string][] = []
  let iteration = 0
  const host = {
    async call(method: string, p: { item: string; input: string }) {
      if (method === 'status.items') {
        iteration++
        const ids = iteration === 1 ? ['i-1', 'i-2'] : ['i-2']
        return { items: ids.map((id) => ({ id, listed: true, title: id, state: 'todo', line: id })) }
      }
      if (method === 'work.list') return iteration === 1 ? [{ id: active.id, item: 'i-1', status: 'running' }] : []
      if (method === 'work.show') return active
      if (method === 'workers.list') return { registered: ['a', 'b'], accounts: [], room: { accounts: 2, free: 1 } }
      if (method === 'task.new') return { task: p.item }
      if (method === 'item.claim') return {}
      if (method === 'work.submit') {
        submissions.push([iteration, p.input])
        return { id: p.input }
      }
      if (method === 'artifact.put') return { id: 'sha256:report' }
      throw new Error(`unexpected method: ${method}`)
    },
    wait: async (id: string) => mergedWork(id, { item: { id: id === active.id ? 'i-1' : id, repository: repo } }),
  } as unknown as HostClient
  assert.equal(await carryPass(host, [repo], { home: repo, maxParallel: 1 }, { out: ok, err: ok }), 0)
  assert.deepEqual(submissions, [[2, 'i-2']])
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

const selection = { artifact: `sha256:${'b'.repeat(64)}`, workflow: 'review', paths: ['new file.ts'] }
const storedItem = { id: 'a-1', listed: true, title: 'One', line: 'a-1 (workflow: develop) - todo', state: 'todo', selection }

test('the Account check counts Worker steps in a Sub-workflow even when its caller has none', () => {
  const web = { capabilities: ['web.search', 'tier.standard'] }
  const other = { capabilities: ['repo.read'] }
  const canary = { repository: '/r', itemLine: storedItem.line, selection: { ...selection, workflow: 'canary' } }
  assert.deepEqual(capableAccounts([web, other], [canary]), [web])
})

test('stored Pass pins Task and admission on a resumed Claim and retry; two Items naming a new path wait their turn', async (t) => {
  const repo = mkdtempSync(join(tmpdir(), 'sched-store-'))
  t.after(() => rmSync(repo, { recursive: true, force: true }))
  await git(repo, ['init', '--quiet'])
  const submitted: [number, string, unknown, boolean][] = []
  let iteration = 0
  const next = { ...storedItem, id: 'b-1', selection: { ...selection, artifact: `sha256:${'c'.repeat(64)}` } }
  const host = {
    async call(method: string, p: { item: string; input: string; expectedItemArtifact?: string; workflow: string }) {
      if (method === 'status.items') {
        if (p.item) return { source: 'store', items: [{ ...storedItem, stale: true, staleReason: ['only a tip hint'] }] }
        iteration++
        return { source: 'store', items: [{ ...storedItem, state: 'doing', claimedBy: 'scheduled/pass' }, next] }
      }
      if (method === 'work.list') return []
      if (method === 'workers.list') return { registered: ['a', 'b'], accounts: [], room: { accounts: 2, free: 2 } }
      if (method === 'item.claim') return {}
      if (method === 'task.new') {
        submitted.push([iteration, p.item, p.expectedItemArtifact, true])
        return { task: p.item }
      }
      if (method === 'work.submit') {
        submitted.push([iteration, p.input, p.expectedItemArtifact, /^id: review$/m.test(p.workflow)])
        return { id: p.input }
      }
      if (method === 'artifact.put') return { id: 'sha256:report' }
      throw new Error(`unexpected method: ${method}`)
    },
    wait: async (id: string) => (submitted.length === 2 ? failedWork : mergedWork)(id, { item: { id, repository: repo } }),
  } as unknown as HostClient
  const code = await carryPass(host, [repo], { home: repo }, { out: ok, err: ok })
  assert.deepEqual(submitted, [...Array(4).fill([1, 'a-1', selection.artifact, true]), ...Array(2).fill([2, 'b-1', next.selection.artifact, true])])
  assert.equal(code, 0)
})

test('a Pass notice separates interrupted following and non-merge successes from failed Works', () => {
  const results = ['detached', 'stopped', 'failed', 'held', 'skipped', 'merged'].map((outcome, i) => ({
    item: `i-${i}`,
    works: [`work:${i}`],
    outcome,
    account: null,
    tokens: 0,
    cost: null,
  }))
  assert.equal(
    formatNotifyLine('2026-12-18', ['/w/System'], results, 'sha256:report', 'observer closed'),
    '2026-12-18 System: merged 1, held 1, failed 1, skipped 1, interrupted 2, report sha256:report, cause: observer closed',
  )
  assert.equal(
    formatNotifyLine('2026-12-18', ['/w/System'], results.slice(2), undefined, undefined),
    '2026-12-18 System: merged 1, held 1, failed 1, skipped 1, report none',
  )
  const completedReport = { item: 'i-6', works: ['work:6'], outcome: 'succeeded', account: null, tokens: 0, cost: null }
  assert.equal(
    formatNotifyLine('2026-12-18', ['/w/System'], [...results, completedReport], 'sha256:report', undefined),
    '2026-12-18 System: merged 1, held 1, failed 1, skipped 1, interrupted 2, succeeded without merge 1, report sha256:report',
  )
})

test('a Pass report keeps multiline paths and literal pipes inside their Markdown columns', () => {
  const repository = '/w/one\\|two\r\nthree'
  const report = formatPassReport(
    '2026-12-18',
    [repository],
    [{ item: 'a-1', repository, works: ['work:1'], outcome: 'merged', account: 'a|b', tokens: 9, cacheReadShare: 0.25, cost: 0.5 }],
    [],
  )
  const lines = report.split('\n')
  assert.ok(lines.includes(String.raw`| a-1 | /w/one\\\|two three | work:1 | merged | a\|b | 9 | 25% | $0.50 |`))
  assert.ok(lines.includes(String.raw`Repositories: /w/one\\\|two three`))
})

test('a Pass report directs the operator to inspect a held Work, not approve or deny it', () => {
  const since = '2026-12-18T10:00:00Z'
  const report = formatPassReport('2026-12-18', ['/w/A'], [], [], [{ item: 'a-1', id: 'work:held', repository: '/w/A', since }])
  assert.match(report, /## Held Works/)
  assert.match(report, /a-1.*work:held.*held since 2026-12-18T10:00:00Z.*system work show work:held/)
  assert.doesNotMatch(report, /system (?:approve|deny)/)
})

test('a Pass records why a failed Work was not retried, with the submitted Work still listed', async (t) => {
  const repo = mkdtempSync(join(tmpdir(), 'sched-report-'))
  t.after(() => rmSync(repo, { recursive: true, force: true }))
  let report = ''
  let stderr = ''
  const host = {
    async call(method: string, p: { item?: string; data: string }) {
      if (method === 'status.items') return { source: 'store', items: [{ ...storedItem, awaitsConfirmation: !!p.item }] }
      if (method === 'work.list') return []
      if (method === 'workers.list') return { registered: ['a'], accounts: [] }
      if (method === 'task.new') return { task: 'task:1' }
      if (method === 'item.claim') return {}
      if (method === 'work.submit') return { id: 'work:1' }
      if (method === 'artifact.put') {
        report = Buffer.from(p.data, 'base64').toString()
        return { id: 'sha256:report' }
      }
      throw new Error(`unexpected method: ${method}`)
    },
    wait: async (id: string) => failedWork(id, { item: { id: 'a-1', repository: repo } }),
  } as unknown as HostClient
  assert.equal(await carryPass(host, [repo], { home: repo }, { out: ok, err: (s) => (stderr += s) }), 1)
  assert.match(report, /work:1 \| failed/)
  assert.match(report, /not retried: Item a-1 waits for a confirmation/)
  assert.match(stderr, /not retried: Item a-1 waits for a confirmation/)
})

test('a Pass does not retry a missing, replaced (even confirmed) or separately claimed stored Item', async () => {
  for (const items of [
    [],
    [{ ...storedItem, selection: undefined }],
    [{ ...storedItem, selection: { ...selection, artifact: `sha256:${'d'.repeat(64)}` } }],
    [{ ...storedItem, state: 'doing', claimedBy: 'another' }],
  ]) {
    const host = {
      wait: async (workId: string) => failedWork(workId, { item: { id: 'a-1', repository: '/r' } }),
      async call(method: string) {
        assert.equal(method, 'status.items')
        return { source: 'store', items }
      },
    } as unknown as HostClient
    const pass = { works: [], who: 'scheduled/daily' }
    const result = await runAndMaybeRetry(host, { repository: '/r', id: 'a-1', itemLine: storedItem.line, selection }, 'work:1', 0, pass)
    assert.deepEqual(result.works, ['work:1'])
    assert.match(result.reason ?? '', /not retried/)
  }
})

test('held Works follow repository identity across checkouts, never an unrelated or absent repository', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'sched-identity-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const repo = join(dir, 'one')
  const other = join(dir, 'two')
  for (const path of [repo, other]) {
    await git(dir, ['init', '--quiet', path])
    await git(path, ['remote', 'add', 'origin', join(dir, 'origin')])
  }
  const heldAt = '2026-11-28T12:00:00Z'
  const records = [
    heldWork('work:direct', { heldAt }),
    heldWork('work:unscoped', { heldAt, item: { id: 'a-1' } }),
    heldWork('work:foreign', { heldAt, item: { id: 'a-1', repository: join(dir, 'foreign') } }),
    heldWork('work:ours', { heldAt, item: { id: 'a-1', repository: other } }),
  ]
  const host = {
    async call(method: string, p: { workId: string }) {
      if (method === 'work.list') return records.map(({ id }) => ({ id, status: 'held', item: id === 'work:direct' ? undefined : 'a-1' }))
      if (method === 'work.show') return records.find((r) => r.id === p.workId)
      throw new Error(`unexpected method: ${method}`)
    },
  } as unknown as HostClient
  const held = await heldWorks(host, [repo])
  assert.deepEqual(
    held.map((w) => w.id),
    ['work:ours'],
  )
})

test('check reports two recent failures for Ready Items and its own interrupted Claim, excluding skipped Items from Account matching', async (t) => {
  const home = mkdtempSync(join(tmpdir(), 'sched-check-'))
  t.after(() => rmSync(home, { recursive: true, force: true }))
  const file = join(home, 'daily.yaml')
  writeFileSync(file, 'kind: items\nrepositories: [/r]\nat: daily\n')
  const item = { id: storedItem.id, repository: '/r' }
  const works = ['work:1', 'work:2'].map((id) => ({ id, item: item.id, status: 'failed' }))
  const items = [storedItem]
  const room = { accounts: 1, free: 0, ready: [{ repository: item.repository, count: 0 }] }
  const accounts = [{ ref: 'reviewer', capabilities: ['critique.synthesis', 'repo.read', 'tier.frontier'], available: true }]
  const host = {
    async call(method: string, p: { workId: string }) {
      if (method === 'workers.list') return { room, accounts }
      if (method === 'status.items') return { source: 'store', items }
      if (method === 'work.list') return works
      if (method === 'work.show') return failedWork(p.workId, { item, at: '2026-11-28T00:00:00Z', failure: { kind: 'check', check: 'unit' } })
      throw new Error(`unexpected method: ${method}`)
    },
  } as unknown as HostClient
  let stderr = ''
  const check = () => carrySchedule(host, file, { home, check: true, now: () => new Date('2026-11-29T00:00:00Z') }, { out: ok, err: (s) => (stderr += s) })
  assert.equal(await check(), 1)
  assert.match(stderr, /a-1 already has 2 failed Works \(work:1, work:2\)/)
  assert.doesNotMatch(stderr, /no free Account/)

  const claimed = { ...storedItem, state: 'doing', claimedBy: 'scheduled/daily', awaitsConfirmation: false }
  items[0] = claimed
  stderr = ''
  assert.equal(await check(), 1)
  assert.match(stderr, /a-1 already has 2 failed Works \(work:1, work:2\)/)
  stderr = ''
  claimed.awaitsConfirmation = true
  assert.equal(await check(), 0)
  claimed.awaitsConfirmation = false
  claimed.claimedBy = 'scheduled/other'
  assert.equal(await check(), 0)
  assert.equal(stderr, '')
  items[0] = storedItem

  // The free reviewer can run only the skipped Item, not the Ready one.
  stderr = ''
  room.free = 1
  room.ready[0]!.count = 1
  items.push({ ...storedItem, id: 'a-2', selection: { ...selection, workflow: 'develop' } })
  assert.equal(await check(), 1)
  assert.match(stderr, /a-1 already has 2 failed Works/)
  assert.match(stderr, /no Account can run the Worker steps of any Ready Item/)
})

test('check counts only Claims this Schedule can resume when reporting Account room', async () => {
  const items = [{ ...storedItem, state: 'doing', claimedBy: 'scheduled/other' }]
  const host = {
    async call(method: string) {
      if (method === 'workers.list')
        return { room: { accounts: 1, free: 0, ready: [{ repository: '/r', count: items.length }] }, accounts: [{ ref: 'reviewer', available: true }] }
      if (method === 'status.items') return { source: 'store', items }
      if (method === 'work.list') return []
      throw new Error(`unexpected method: ${method}`)
    },
  } as unknown as HostClient
  let stderr = ''
  const check = () => carryCheck(host, ['/r'], { name: 'daily' }, { out: ok, err: (s) => (stderr += s) })
  assert.equal(await check(), 0)
  assert.equal(stderr, '')
  items.push({ ...items[0]!, id: 'a-2', claimedBy: 'scheduled/daily' })
  assert.equal(await check(), 1)
  assert.match(stderr, /1 Ready Item and no free Account/)
})

test('check refuses missing or unsafe stored selections and uses declared Workflow capabilities, not display markers', async () => {
  let stderr = ''
  const host = {
    async call(method: string) {
      if (method === 'workers.list')
        return {
          room: { accounts: 2, free: 1, ready: [{ repository: '/r', count: 3 }] },
          accounts: [
            { ref: 'reviewer', capabilities: ['critique.synthesis', 'repo.read', 'tier.frontier'], available: false, reason: 'offline' },
            { ref: 'other', capabilities: [], available: false, reason: 'offline' },
          ],
        }
      if (method === 'status.items')
        return {
          source: 'store',
          items: [
            { ...storedItem, stale: true, staleReason: ['file changed'] },
            { ...storedItem, id: 'a-2', selection: undefined },
            { ...storedItem, id: 'a-3', selection: { ...selection, workflow: '../review' } },
          ],
        }
      if (method === 'work.list') return []
      throw new Error(`unexpected method: ${method}`)
    },
  } as unknown as HostClient
  assert.equal(await carryCheck(host, ['/r'], {}, { out: ok, err: (s) => (stderr += s) }), 1)
  assert.match(stderr, /a-1: Anchors at the integration tip: file changed/)
  assert.match(stderr, /a-2: missing or invalid stored Item selection/)
  assert.match(stderr, /a-3: invalid stored Workflow name/)
  assert.match(stderr, /reviewer is not available/)
  assert.doesNotMatch(stderr, /other is not available/)
})

test('a restart refuses an edited Item when its running Task pins a different version', async (t) => {
  const repo = mkdtempSync(join(tmpdir(), 'sched-resume-'))
  t.after(() => rmSync(repo, { recursive: true, force: true }))
  const active = workRecord('work:1', { item: { id: 'a-1', repository: repo } })
    .dispatch('implement')
    .build()
  active.state.input = `sha256:${'d'.repeat(64)}`
  let stderr = ''
  const seen: string[] = []
  const host = {
    async call(method: string) {
      seen.push(method)
      if (method === 'status.items')
        return {
          source: 'store',
          items: [
            { ...storedItem, state: 'doing', workId: active.id },
            { ...storedItem, id: 'a-2' },
          ],
        }
      if (method === 'work.list') return [{ id: active.id, item: 'a-1', status: 'running' }]
      if (method === 'work.show') return active
      if (method === 'artifact.show')
        return { state: 'stored', envelope: { kind: 'task', schemaVersion: 1, content: { item: 'a-1', context: [`sha256:${'e'.repeat(64)}`] } } }
      if (method === 'workers.list') return { registered: ['a', 'b'], accounts: [], room: { accounts: 2, free: 1 } }
      if (method === 'artifact.put') return { id: 'sha256:report' }
      throw new Error(`unexpected method: ${method}`)
    },
  } as unknown as HostClient
  assert.equal(await carryPass(host, [repo], { home: repo }, { out: ok, err: (s) => (stderr += s) }), 1)
  assert.match(stderr, /cannot verify the selected version of Item a-1/)
  assert.ok(!seen.includes('task.new'))
})
