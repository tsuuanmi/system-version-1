/**
 * Item i-198: `system items carry --schedule <file>` on a `kind: work` Schedule through a real Host with the `fakes` row:
 * firings take the questions in order and wrap, and a firing skips while its last Work still runs.
 */
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import { systemCli } from '../support/cli.ts'
import { makeRepo } from '../support/repo.ts'
import { withFakes } from '../support/fakes.ts'

const cli = systemCli('system-schedule-work', { SYSTEM_OPERATOR_ID: 'tester' })
const home = cli.home
const patch = join(home, 'profiles', 'system', 'cordis.patch.yml')
const hold = join(home, 'hold')
const sent = join(home, 'notified.log')
const install = join(home, 'install')
const code = join(home, 'code')
const state = join(install, 'schedule-state', 'ask.json')
const FAKES_ON = withFakes({ workers: ['repo.write'], verifiers: ['report.check'] })
// The stand-in Workflow: one step the fake Worker runs (held while the hold file is missing). A bundled name is found under SYSTEM_CODE.
const WORKFLOW = 'schema: system.workflow/v1\nid: ask-test\nversion: 1\nsteps:\n  - id: task\n    capabilities: [repo.write]\n    outputs: [report]\n'
const env = {
  SYSTEM_INSTALL: install,
  SYSTEM_CODE: code,
  SYSTEM_SCHEDULE_NOTIFY_COMMAND: `printf '%s\\n' "$1" >> ${sent}`,
}
const fire = (file: string) => cli.run(['items', 'carry', '--schedule', file], { env })
const works = () => cli.run(['work', 'list']).stdout.trim().split('\n').filter(Boolean)
const status = (id: string) => (JSON.parse(cli.run(['work', 'show', id]).stdout) as { state: { status: string } }).state.status
const question = (id: string) => {
  const events = (JSON.parse(cli.run(['work', 'show', id]).stdout) as { events: { type: string; input?: string }[] }).events
  const task = events.find((e) => e.type === 'submitted' || e.input)?.input
  assert.ok(task, 'the Work records its input')
  return (JSON.parse(cli.run(['artifact', 'show', task]).stdout) as { envelope: { content: { instructions: string } } }).envelope.content
}

before(async () => {
  assert.equal(cli.run(['init']).status, 0)
  writeFileSync(patch, FAKES_ON)
  mkdirSync(join(code, 'packages', 'workflows'), { recursive: true })
  writeFileSync(join(code, 'packages', 'workflows', 'ask-test.yaml'), WORKFLOW)
  writeFileSync(hold, '')
  await cli.start({ env: { SYSTEM_FAKE_HOLD_AT: 'task', SYSTEM_FAKE_HOLD_FILE: hold } })
})

after(async () => {
  writeFileSync(hold, '')
  await cli.stop()
  rmSync(home, { recursive: true, force: true })
})

test('firings of a work Schedule take the questions in order and wrap, and a firing skips while its last Work still runs', async () => {
  const file = join(home, 'ask.yaml')
  writeFileSync(file, 'kind: work\nworkflow: ask-test\nquestions: [first question, second question]\nat: daily\n')
  const ids: string[] = []
  for (const expected of [0, 1, 0]) {
    const res = fire(file)
    assert.equal(res.status, 0, res.stderr)
    const line = JSON.parse(res.stdout) as { schedule: string; question: number; work: string }
    assert.deepEqual({ schedule: line.schedule, question: line.question }, { schedule: 'ask', question: expected })
    ids.push(line.work)
    for (let i = 0; i < 200 && status(line.work) === 'running'; i++) await new Promise((r) => setTimeout(r, 50))
    assert.equal(status(line.work), 'succeeded')
  }
  assert.deepEqual(JSON.parse(readFileSync(state, 'utf8')), { next: 1, work: ids[2] })
  assert.deepEqual(
    ids.map((id) => question(id).instructions),
    ['first question', 'second question', 'first question'],
  )

  // The fourth Work is held by the fake Worker: running. A firing now submits nothing.
  rmSync(hold)
  const fourth = fire(file)
  assert.equal(fourth.status, 0, fourth.stderr)
  const running = (JSON.parse(fourth.stdout) as { work: string }).work
  assert.equal(status(running), 'running')
  const before = works()
  const skipped = fire(file)
  assert.equal(skipped.status, 0, skipped.stderr)
  assert.match(skipped.stdout, new RegExp(`^\\d{4}-\\d\\d-\\d\\d ask: skipped, Work ${running} still running\\n$`))
  assert.deepEqual(works(), before)
  assert.equal(existsSync(sent), false)
})

test('a firing while the last Work is held points to its current options without starting another Work', async () => {
  // The Workflow ends at an operator approval: the Work is held and never moves by itself.
  writeFileSync(hold, '')
  writeFileSync(
    join(code, 'packages', 'workflows', 'ask-approve.yaml'),
    `${WORKFLOW}  - id: check\n    dependsOn: [task]\n    verify: { capability: report.check, subject: $steps.task.report, criteria: any }\n  - id: accept\n    dependsOn: [check]\n    accept: { requires: [check], approval: operator }\n`.replace(
      'ask-test',
      'ask-approve',
    ),
  )
  const file = join(home, 'stuck.yaml')
  writeFileSync(file, 'kind: work\nworkflow: ask-approve\nquestions: [only question]\nat: daily\n')
  const first = fire(file)
  assert.equal(first.status, 0, first.stderr)
  const stuck = (JSON.parse(first.stdout) as { work: string }).work
  for (let i = 0; i < 400 && status(stuck) === 'running'; i++) await new Promise((r) => setTimeout(r, 50))
  assert.equal(status(stuck), 'held')
  const before = works()
  const position = readFileSync(join(install, 'schedule-state', 'stuck.json'), 'utf8')
  const skipped = fire(file)
  assert.equal(skipped.status, 0, skipped.stderr)
  assert.match(skipped.stdout, new RegExp(`^\\d{4}-\\d\\d-\\d\\d stuck: skipped, Work ${stuck} held; inspect with system work show ${stuck}\\n$`))
  assert.deepEqual(works(), before)
  assert.equal(readFileSync(join(install, 'schedule-state', 'stuck.json'), 'utf8'), position)
  assert.equal(existsSync(sent), false)
})

test("a question with {base} is stored with the full SHA of the Task's base commit", async () => {
  const origin = makeRepo({ files: { 'README.md': 'x\n' }, remote: true, tmp: home })
  const tip = origin.git('rev-parse', 'HEAD')
  writeFileSync(hold, '')
  const file = join(home, 'pinned.yaml')
  writeFileSync(file, `kind: work\nworkflow: ask-test\nrepository: ${origin.dir}\nquestions: ["read /{base}/a and /{base}/b", "plain {x}"]\nat: daily\n`)
  for (const expected of ['read /{base}/a and /{base}/b', 'plain {x}']) {
    const res = fire(file)
    assert.equal(res.status, 0, res.stderr)
    const id = (JSON.parse(res.stdout) as { work: string }).work
    const text = question(id).instructions
    assert.equal(text, expected.replaceAll('{base}', tip))
    assert.match(tip, /^[0-9a-f]{40}$/)
    const events = (JSON.parse(cli.run(['work', 'show', id]).stdout) as { events: { input?: string }[] }).events
    const task = events.find((e) => e.input)!.input!
    const content = (JSON.parse(cli.run(['artifact', 'show', task]).stdout) as { envelope: { content: { base?: unknown } } }).envelope.content
    const base = (JSON.parse(cli.run(['artifact', 'show', String(content.base)]).stdout) as { envelope: { content: { commit: string } } }).envelope.content
    assert.equal(base.commit, tip)
    for (let i = 0; i < 200 && status(id) === 'running'; i++) await new Promise((r) => setTimeout(r, 50))
  }
})
