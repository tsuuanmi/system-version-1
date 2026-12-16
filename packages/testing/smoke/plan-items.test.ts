/**
 * itemf-8, i-28, i-224: `plan` proposes YAML Item files, verified by `plan.items-check` through a real Host with the fake Worker. A repository needs no
 * `.system/items/` (ADR-0049); the plan Task carries the repository's current Items as one context Artifact.
 */
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { after, before, test } from 'node:test'
import { hostClient, openCurrent } from '@system/host-protocol/client'
import { itemSchema } from '@system/work/contract'
import { parseAllDocuments } from 'yaml'
import { fakeAgent, systemCli } from '../support/cli.ts'
import { git } from '../support/repo.ts'

const cli = systemCli('system-plan-items', { SYSTEM_OPERATOR_ID: 'tester' })
const home = cli.home
const system = (args: string[]) => cli.runAsync(args).done

type WorkShown = {
  events: { type: string; stepId?: string; verdict?: string; reason?: string; evidence?: string[] }[]
  state: { status: string; reason?: string; steps: Record<string, { state: string; outputs: Record<string, string> }> }
}

const show = async (workId: string): Promise<WorkShown> => JSON.parse((await system(['work', 'show', workId])).stdout) as WorkShown

function gitRepo(files: Record<string, string>): string {
  const dir = mkdtempSync(join(home, 'repo-'))
  git(dir, 'init', '--quiet', '-b', 'dev')
  writeFileSync(join(dir, 'README.md'), 'base\n')
  for (const [name, text] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, name)), { recursive: true })
    writeFileSync(join(dir, name), text)
  }
  git(dir, 'add', '.')
  git(dir, 'commit', '--quiet', '-m', 'base')
  return dir
}

const VALID_ITEM_YAML = (id: string, intent: string) =>
  [
    `id: ${id}`,
    `title: Carry out ${id}`,
    `goal: Implement ${id}`,
    'anchors:',
    '  - path: README.md',
    '    excerpt: base',
    'files:',
    '  - path: README.md',
    '    why: example',
    'tests:',
    '  - path: tests/example.test.ts',
    '    name: example works',
    'entryNone: smoke fixture',
    'doneWhen:',
    '  - text: example works',
    `intent: "${intent}"`,
    '',
  ].join('\n')

let intentId = ''
let intentHex = ''

before(async () => {
  assert.equal((await system(['init'])).status, 0)
  writeFileSync(
    join(home, 'profiles', 'system', 'cordis.patch.yml'),
    `- id: runtime-cli
  config:
    $patch: replace
    accounts:
      - ref: claude-code/1
        runtime: claude-code
        capabilities: [repo.read, tier.standard]
        command: ${fakeAgent}
        tokenRef: CLAUDE_CODE_OAUTH_TOKEN
        models: { standard: sonnet }
        maxConcurrentAttempts: 4
`,
  )
  await cli.start()
  const set = cli.run(['credentials', 'set', 'CLAUDE_CODE_OAUTH_TOKEN'], { input: 'fake\n', terminal: true })
  assert.equal(set.status, 0, set.stderr)
  await cli.start()
  const host = hostClient({ open: (who, opts) => openCurrent(home, who, opts), err: () => undefined })
  intentId = (await host.call('intent.new', { title: 'Plan items test', body: '## Outcome\nPropose items.\n' })).intent
  intentHex = intentId.slice('sha256:'.length, 'sha256:'.length + 12)
})

after(async () => {
  await cli.stop()
  rmSync(home, { recursive: true, force: true })
})

const taskFor = async (text: string, repository: string) =>
  (await system(['task', 'new', '--text', text, '--repo', repository, '--ref', 'HEAD', '--context', intentId])).stdout.trim().split('\n').at(-1)!

test('itemf-8: a plan Work on a repository with .system/items/ yields Items that parse, and output that does not parse fails the step', async () => {
  const validStream = `${VALID_ITEM_YAML('p-2', intentHex)}---\n${VALID_ITEM_YAML('p-3', intentHex)}`
  const badStream = 'id: p-2\ntitle: Missing required fields\n'
  const repository = gitRepo({
    '.system/items/p-1.yaml': VALID_ITEM_YAML('p-1', intentHex),
    'proposed-valid.yaml': validStream,
    'proposed-bad.yaml': badStream,
  })

  const okRun = await system([
    'work',
    'submit',
    '--workflow',
    'plan',
    '--input',
    await taskFor('FAKE:outputs FAKE:output-file=proposed-valid.yaml', repository),
  ])
  assert.equal(okRun.status, 0, okRun.stderr)
  const okWork = await show(okRun.stdout.trim())
  assert.equal(okWork.state.status, 'succeeded', okWork.state.reason)
  const okVerified = okWork.events.find((e) => e.type === 'verified')
  assert.equal(okVerified?.verdict, 'pass', 'expected plan.items-check to verify the proposed Items')
  const itemsId = okWork.state.steps.propose!.outputs.items!
  const cat = await system(['artifact', 'cat', itemsId])
  assert.equal(cat.status, 0, cat.stderr)
  const docs = parseAllDocuments(cat.stdout).map((d) => itemSchema.parse(d.toJS()))
  assert.deepEqual(
    docs.map((d) => [d.id, d.intent]),
    [
      ['p-2', intentHex],
      ['p-3', intentHex],
    ],
  )

  const badRun = await system(['work', 'submit', '--workflow', 'plan', '--input', await taskFor('FAKE:outputs FAKE:output-file=proposed-bad.yaml', repository)])
  assert.equal(badRun.status, 1, 'unparseable items must fail the plan Work')
  const badWork = await show(badRun.stdout.trim())
  assert.equal(badWork.state.status, 'failed')
  const badVerified = badWork.events.find((e) => e.type === 'verified')
  assert.equal(badVerified?.verdict, 'fail')
})

test('new plan Works emit YAML only; a repository with no Item directory and one with an empty tracked directory plan normally', async () => {
  const proposal = VALID_ITEM_YAML('s-2', intentHex)
  const keep = gitRepo({ '.system/items/.gitkeep': '', 'proposed.yaml': proposal })
  const okRun = await system(['work', 'submit', '--workflow', 'plan', '--input', await taskFor('FAKE:outputs FAKE:output-file=proposed.yaml', keep)])
  assert.equal(okRun.status, 0, okRun.stderr)
  const okWork = await show(okRun.stdout.trim())
  assert.equal(okWork.state.status, 'succeeded', okWork.state.reason)
  assert.equal(okWork.events.find((e) => e.type === 'verified')?.verdict, 'pass')

  // No Markdown fallback: STATUS.md is never read; a repository with only STATUS.md plans as one with no Items (ADR-0049: no directory is required).
  const statusOnly = gitRepo({
    'STATUS.md': '# Project\n\nAim: test\n\n- [ ] s-1 Existing item\n',
    'proposed.yaml': proposal,
  })
  const noDir = await system(['work', 'submit', '--workflow', 'plan', '--input', await taskFor('FAKE:outputs FAKE:output-file=proposed.yaml', statusOnly)])
  assert.equal(noDir.status, 0, noDir.stderr)
  assert.equal((await show(noDir.stdout.trim())).events.find((e) => e.type === 'verified')?.verdict, 'pass')

  // A Task with no base refuses clearly rather than defaulting to status-lines.
  const noBase = (await system(['task', 'new', '--text', 'FAKE:outputs', '--context', intentId])).stdout.trim().split('\n').at(-1)!
  const noBaseRun = await system(['work', 'submit', '--workflow', 'plan', '--input', noBase])
  assert.notEqual(noBaseRun.status, 0)
  assert.match(`${noBaseRun.stdout}${noBaseRun.stderr}`, /base/)
})

test('i-142: through a real Host, a plan Work refused for its Task names the reason of its case', async () => {
  const text = (r: { stdout: string; stderr: string }) => `${r.stdout}${r.stderr}`
  const noBase = (await system(['task', 'new', '--text', 'FAKE:outputs', '--context', intentId])).stdout.trim().split('\n').at(-1)!
  const noBaseRun = await system(['work', 'submit', '--workflow', 'plan', '--input', noBase])
  assert.notEqual(noBaseRun.status, 0)
  assert.match(text(noBaseRun), /the Task has no base repository/)
  assert.doesNotMatch(text(noBaseRun), /is missing at/)

  // A repository with no `.system/items/` is not refused for it (ADR-0049); only the missing base is.
  const noDirectory = gitRepo({ 'README.md': 'x\n', 'proposed.yaml': VALID_ITEM_YAML('d-1', intentHex) })
  const noDirRun = await system(['work', 'submit', '--workflow', 'plan', '--input', await taskFor('FAKE:outputs FAKE:output-file=proposed.yaml', noDirectory)])
  assert.equal(noDirRun.status, 0, text(noDirRun))
  assert.doesNotMatch(text(noDirRun), /is missing at/)
})

test("itemstore-use: through a real Host, a plan Work is admitted on a repository with no .system/items/ and its Worker gets the repository's Items in its Task context", async () => {
  // A migrated repository whose directory is then removed: its Items live in the Host's store only.
  const repository = gitRepo({ '.system/items/p-1.yaml': VALID_ITEM_YAML('p-1', intentHex), 'proposed.yaml': VALID_ITEM_YAML('p-2', intentHex) })
  const migrated = cli.run(['items', 'migrate', '--repo', repository], { terminal: true })
  assert.equal(migrated.status, 0, migrated.stdout + migrated.stderr)
  git(repository, 'rm', '--quiet', '-r', '.system/items')
  git(repository, 'commit', '--quiet', '-m', 'drop the directory')
  const run = await system(['work', 'submit', '--workflow', 'plan', '--input', await taskFor('FAKE:outputs FAKE:output-file=proposed.yaml', repository)])
  assert.equal(run.status, 0, run.stderr)
  const work = await show(run.stdout.trim())
  assert.equal(work.state.status, 'succeeded', work.state.reason)
  const host = hostClient({ open: (who, opts) => openCurrent(home, who, opts), err: () => undefined })
  const record = await host.call('work.show', { workId: run.stdout.trim() })
  const taskId = (record.events[0] as { input?: string }).input!
  const task = (await host.call('artifact.show', { id: taskId })) as { envelope: { content: { context?: string[] } } }
  const texts: string[] = []
  for (const id of task.envelope.content.context ?? []) {
    const cat = await system(['artifact', 'cat', id])
    if (cat.status === 0) texts.push(cat.stdout)
  }
  const items = texts.find((t) => /^id: p-1$/m.test(t))
  assert.ok(items, `expected the Items of the repository in the Task context, got ${JSON.stringify(texts.map((t) => t.slice(0, 40)))}`)
  assert.deepEqual(
    parseAllDocuments(items).map((d) => itemSchema.parse(d.toJS()).id),
    ['p-1'],
  )
})
