import assert from 'node:assert/strict'
import { mkdirSync, readdirSync, renameSync, rmSync, symlinkSync } from 'node:fs'
import { join } from 'node:path'
import { after, test } from 'node:test'
import { parseChecksFile } from '@system/work/contract'
import { bootstrapPlan } from '../src/bootstrap-plan.ts'
import { bootstrapMain } from '../src/bootstrap.ts'
import { configOf } from '../../testing/support/repo-config.ts'
import { git, makeRepo } from '../../testing/support/repo.ts'

const roots: string[] = []
after(() => {
  for (const root of roots) rmSync(root, { recursive: true, force: true })
})

function repository(workflows: Record<string, string>): string {
  const made = makeRepo()
  roots.push(made.root)
  for (const [name, text] of Object.entries(workflows)) made.write(`.github/workflows/${name}`, text)
  if (Object.keys(workflows).length === 0) mkdirSync(join(made.dir, '.github', 'workflows'), { recursive: true })
  return made.dir
}

const PLAIN = `name: CI
on: [push]
jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - name: Install deps
        run: npm ci
      - name: Build
        run: npm run build
      - name: Run tests
        run: |
          npm test
          npm run lint
`
const MATRIX = `name: Release
on: [push]
jobs:
  publish:
    runs-on: ubuntu-latest
    strategy:
      matrix:
        node: [18, 20]
    steps:
      - name: Publish
        run: npm publish
        env:
          TOKEN: \${{ secrets.NPM_TOKEN }}
      - name: Echo
        run: echo \${{ matrix.node }}
`
const USES_ONLY = `name: Pages
on: [push]
jobs:
  deploy:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/deploy-pages@v4
`

test('plain run steps are translated into a draft that passes the checks schema', async () => {
  const dir = repository({ 'ci.yml': PLAIN })
  const plan = await bootstrapPlan(dir)
  assert.ok(plan.draft)
  const parsed = parseChecksFile(plan.draft!)
  assert.ok(!('problem' in parsed), JSON.stringify(parsed))
  const checks = (parsed as { checks: { name: string; run: string }[] }).checks
  assert.deepEqual(
    checks.map((c) => c.run),
    ['npm run build', 'npm test\nnpm run lint\n'],
  )
  assert.equal(new Set(checks.map((c) => c.name)).size, 2)
  assert.ok(plan.notTranslated.some((l) => l.startsWith('not translated: ci/test/') && /uses/.test(l)))
})

const DNA = `name: CI
on: [push]
jobs:
  rust:
    runs-on: ubuntu-latest
    steps:
      - name: Install tool
        run: cargo install cargo-nextest
      - name: Toolchain
        run: rustup toolchain install stable
      - name: Target
        run: rustup target add wasm32-unknown-unknown
      - name: Test
        run: tools/gates.sh rust-test
`
const NPM = `name: Node
on: [push]
jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - name: Install
        run: npm ci
      - name: Test
        run: npm test
`

test('install and setup steps are listed as setup, not a check, and left out of the draft', async () => {
  const plan = await bootstrapPlan(repository({ 'ci.yml': DNA }))
  const checks = (parseChecksFile(plan.draft!) as { checks: { run: string }[] }).checks
  assert.deepEqual(
    checks.map((c) => c.run),
    ['tools/gates.sh rust-test'],
  )
  assert.deepEqual(plan.setup, [
    'setup, not a check: ci/rust/Install tool: cargo install cargo-nextest',
    'setup, not a check: ci/rust/Toolchain: rustup toolchain install stable',
    'setup, not a check: ci/rust/Target: rustup target add wasm32-unknown-unknown',
  ])
  assert.deepEqual(plan.notTranslated, [])
  for (const line of plan.setup) assert.ok(plan.text.includes(line + '\n'), line)
})

test('an npm job drafts npm test only, even beside a directory and an unreadable workflow', async () => {
  const dir = repository({ 'node.yml': NPM })
  // A directory is not a workflow, even with a YAML suffix.
  mkdirSync(join(dir, '.github', 'workflows', 'archive.yaml'))
  symlinkSync('absent', join(dir, '.github', 'workflows', 'missing.yml'))
  const plan = await bootstrapPlan(dir)
  assert.ok(plan.draft, plan.text)
  assert.equal(plan.notTranslated.length, 1)
  assert.match(plan.text, /not translated: missing.yml: .*ENOENT/)
  const checks = (parseChecksFile(plan.draft!) as { checks: { run: string }[] }).checks
  assert.deepEqual(
    checks.map((c) => c.run),
    ['npm test'],
  )
  assert.deepEqual(plan.setup, ['setup, not a check: node/test/Install: npm ci'])
})

test('a reusable workflow call is reported at the job, without changing the draft of plain steps', async () => {
  const plain = await bootstrapPlan(repository({ 'node.yml': NPM }), async () => undefined)
  const caller =
    NPM +
    `  delegated:
    uses: upstream/templates/.github/workflows/checks.yml@v1
    with:
      suite: unit
`
  const plan = await bootstrapPlan(repository({ 'node.yml': caller }), async () => undefined)
  const notice = 'not translated: node/delegated: calls a reusable workflow (job-level uses)'
  assert.deepEqual(plan.notTranslated, [notice])
  assert.equal(plan.draft, plain.draft)
  assert.deepEqual(plan.setup, plain.setup)
  assert.ok(plan.text.includes(notice + '\n'), plan.text)
})

test('inherited settings are not lost when drafting checks, and job settings stay local', async () => {
  const plan = await bootstrapPlan(
    repository({
      'app.yml': `defaults: { run: { working-directory: app } }
jobs:
  test: { runs-on: ubuntu-latest, steps: [{ run: npm test }] }
`,
      'node.yml': `env: { NODE_ENV: test }
jobs:
  test: { runs-on: ubuntu-latest, steps: [{ run: npm test }] }
`,
      'tools.yml': `jobs:
  suite:
    runs-on: ubuntu-latest
    env: { SUITE: unit }
    steps: [{ run: 'npm run "$SUITE"' }]
  script:
    runs-on: ubuntu-latest
    defaults: { run: { shell: python } }
    steps: [{ run: import unittest }]
  disabled: { runs-on: ubuntu-latest, if: false, steps: [{ run: npm test }] }
  gated:
    runs-on: ubuntu-latest
    if: github.event_name == 'push'
    steps: [{ run: npm ci }, { run: npm run build }]
  plain: { runs-on: ubuntu-latest, env: {}, steps: [{ run: npm run lint }] }
`,
    }),
  )
  assert.deepEqual(plan.notTranslated, [
    'not translated: app/test/step-1: it inherits defaults.run.working-directory',
    'not translated: node/test/step-1: it inherits workflow env',
    'not translated: tools/suite/step-1: it inherits job env',
    'not translated: tools/script/step-1: it inherits defaults.run.shell',
    'not translated: tools/disabled/step-1: the job sets if',
    'not translated: tools/gated/step-1: the job sets if',
    'not translated: tools/gated/step-2: the job sets if',
  ])
  assert.deepEqual(plan.setup, [])
  const parsed = parseChecksFile(plan.draft!)
  assert.ok('checks' in parsed)
  assert.deepEqual(
    parsed.checks.map((c) => c.run),
    ['npm run lint'],
  )
})

test('a job of setup steps only gives no draft', async () => {
  const text = 'name: S\non: [push]\njobs:\n  j:\n    runs-on: x\n    steps:\n      - run: corepack enable\n      - run: pip install -r requirements.txt\n'
  const plan = await bootstrapPlan(repository({ 's.yml': text }))
  assert.equal(plan.draft, undefined)
  assert.equal(plan.setup.length, 2)
  assert.match(plan.text, /no plain run steps/)
})

test('setup commands mixed with a real command stay a check; templated installs stay not translated', async () => {
  const text =
    'name: M\non: [push]\njobs:\n  j:\n    runs-on: x\n    steps:\n      - run: |\n          npm ci\n          npm test\n      - run: npm ci ${{ matrix.x }}\n'
  const plan = await bootstrapPlan(repository({ 'm.yml': text }))
  assert.deepEqual(plan.setup, [])
  assert.equal(plan.notTranslated.length, 1)
  assert.match(plan.draft!, /npm test/)
})

test('a matrix with secrets is listed as not translated, step by step', async () => {
  const dir = repository({ 'release.yml': MATRIX })
  const plan = await bootstrapPlan(dir)
  assert.equal(plan.draft, undefined)
  assert.equal(plan.notTranslated.length, 2)
  for (const line of plan.notTranslated) assert.match(line, /^not translated: release\/publish\/.+: .+/)
  assert.match(plan.notTranslated.join('\n'), /matrix/)
})

test('only uses: steps give an empty draft and a note', async () => {
  const dir = repository({ 'pages.yml': USES_ONLY })
  const plan = await bootstrapPlan(dir)
  assert.equal(plan.draft, undefined)
  assert.equal(plan.notTranslated.length, 2)
  assert.match(plan.text, /no plain run steps/)
  assert.match(plan.text, /not translated: pages\/deploy\//)
})

test('the plan prints every section and writes nothing even for a repository name starting with a dash', async () => {
  const original = repository({ 'ci.yml': PLAIN })
  const dir = join(original, '..', '-project')
  renameSync(original, dir)
  const before = readdirSync(dir, { recursive: true }).join() + git(dir, 'for-each-ref')
  const { text } = await bootstrapPlan(dir)
  const at = ['== files ==', '== checks ==', '== draft checks ==', '== commands =='].map((h) => {
    const i = text.indexOf(h)
    assert.ok(i >= 0, h)
    return i
  })
  assert.deepEqual(
    at,
    [...at].sort((a, b) => a - b),
  )
  const commands = text.slice(at[3]!)
  const order = ['branch dev main', 'push', 'repo add', 'item_new', 'bootstrap check'].map((s) => commands.indexOf(s))
  assert.doesNotMatch(commands, /git -C \S+ add \.system\/items/, 'Items are stored in the Host, not committed (ADR-0049)')
  assert.ok(
    order.every((i) => i >= 0),
    commands,
  )
  assert.deepEqual(
    order,
    [...order].sort((a, b) => a - b),
  )
  assert.match(text, /create .*docs\/governance\/documentation\.md/)
  assert.equal(readdirSync(dir, { recursive: true }).join() + git(dir, 'for-each-ref'), before)
})

test('bootstrap plan uses one Host config for the checks and the commands', async () => {
  const made = makeRepo({ branch: 'trunk', remote: 'upstream', files: {} })
  roots.push(made.root)
  const config = configOf('checks:\n  - name: t\n    run: "true"\n', 'integrationBranch: trunk\nreleaseBranch: stable\nremote: upstream\n')
  const reads: string[] = []
  const stored = async (top: string) => {
    reads.push(top)
    return config
  }
  let text = ''
  const status = await bootstrapMain(['bootstrap', 'plan', '--repo', made.dir], (out) => (text += out), { stored })
  assert.equal(status, 0)
  assert.deepEqual(reads, [made.dir])
  assert.ok(text.includes('origin: ok\ndev: ok\nchecks: ok\nguard: ok\n'), text)
  const commands = text.slice(text.indexOf('== commands =='))
  assert.ok(commands.includes(`system repo config show ${made.dir}\n`))
  assert.ok(!commands.includes('system repo add'))
  assert.match(commands, /Create trunk from stable/)
  assert.match(commands, /branch trunk stable\n/)
  assert.match(commands, /switch trunk\n/)
  assert.match(commands, /push -u upstream trunk\n/)
  assert.doesNotMatch(commands, /\b(dev|main|origin)\b/)
})
