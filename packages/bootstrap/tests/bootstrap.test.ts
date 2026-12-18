import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, test } from 'node:test'
import { parse } from 'yaml'
import { repoConfigSchema, type RepoConfigFile } from '@system/work/contract'
import { bootstrapCheck as checkWith, formatBootstrap } from '../src/bootstrap.ts'
import { clearConfigs, storeConfig } from '../../testing/support/repo-config.ts'
import { git, makeRepo } from '../../testing/support/repo.ts'

const roots: string[] = []
after(() => {
  for (const root of roots) rmSync(root, { recursive: true, force: true })
})

const CHECKS = 'checks:\n  - name: unit\n    run: "true"\n'
const ITEM_FILE = (id: string): string => `id: ${id}\ntitle: First\ngoal: First\nanchors: []\nfiles: []\ntests: []\nentryNone: a test fixture\ndoneWhen: []\n`
const STATUS = '# System status\nAim: A thing.\n- [ ] bs-1 First\n- [x] bs-0 Zero\n'

/** The configs the Host's store would hold, by repository (ADR-0052: `bootstrap check` reads its `checks` and `guard` items from the store, never `.system/`). */
const stored = new Map<string, RepoConfigFile>()
const bootstrapCheck = (dir: string, options: Parameters<typeof checkWith>[1] = {}) =>
  checkWith(dir, { ...options, stored: async (top) => stored.get(realpathSync(top)) })

interface Fixture {
  /** The text of the stored checks (default: one passing check); null: the repository has no row. */
  checks?: string | null
  origin?: string | null
  /** 'dev' (local branch), 'origin' (only origin/dev), or none. */
  dev?: 'dev' | 'origin' | 'none'
  files?: Record<string, string | null>
}

/** A repository that passes every item, with the parts `fixture` changes. */
function repository(fixture: Fixture = {}): string {
  const files: Record<string, string | null> = { '.system/items/bs-1.yaml': ITEM_FILE('bs-1'), ...fixture.files }
  const made = makeRepo({
    branch: fixture.dev === 'origin' ? 'main' : 'dev',
    files: Object.fromEntries(Object.entries(files).filter((e): e is [string, string] => e[1] !== null)),
  })
  roots.push(made.root)
  const dir = made.dir
  const checks = fixture.checks === undefined ? CHECKS : fixture.checks
  if (checks !== null) stored.set(realpathSync(dir), repoConfigSchema.parse(parse(checks)))
  if (fixture.origin !== null) git(dir, 'remote', 'add', 'origin', fixture.origin ?? 'https://github.com/o/r.git')
  if (fixture.dev === 'origin') {
    git(dir, 'update-ref', 'refs/remotes/origin/dev', 'HEAD')
    git(dir, 'checkout', '-q', '--detach')
    git(dir, 'branch', '-q', '-D', 'main')
  }
  if (fixture.dev === 'none') git(dir, 'branch', '-q', '-m', 'main')
  return dir
}

const failures = async (dir: string) => (await bootstrapCheck(dir)).filter((r) => r.problem !== undefined)

test('a passing repository passes every item, one line each', async () => {
  const dir = repository({ files: { 'scripts/docs.py': 'import sys\nsys.exit(0)\n' } })
  const results = await bootstrapCheck(dir)
  assert.equal(results.length, 5)
  assert.deepEqual(
    results.filter((r) => r.problem),
    [],
  )
  const text = formatBootstrap(results)
  assert.equal(text.trimEnd().split('\n').length, 5)
  assert.ok(
    text
      .trimEnd()
      .split('\n')
      .every((line) => /: ok$/.test(line)),
    text,
  )
})

test('origin/dev alone is enough, and is read in preference to dev', async () => {
  assert.deepEqual(await failures(repository({ dev: 'origin' })), [])
})

test('item 1: no origin fails; an origin on any git host passes (ADR-0043)', async () => {
  const failed = await failures(repository({ origin: null }))
  assert.equal(failed.length, 1)
  assert.equal(failed[0]!.name, 'origin')
  for (const origin of [
    'git@github.com:o/r.git',
    'ssh://git@github.com/o/r.git',
    'https://github.com/o/r',
    'https://gitlab.com/o/r.git',
    'git@bitbucket.org:o/r.git',
    'file:///srv/git/r.git',
  ])
    assert.deepEqual(await failures(repository({ origin })), [], origin)
})

test('item 2: with neither dev nor origin/dev, the item fails and so do those that read dev', async () => {
  const failed = await failures(repository({ dev: 'none' }))
  assert.deepEqual(
    failed.map((r) => r.name),
    ['dev'],
  )
})

test("item 3: a repository with no config in the Host's store (or no Host) fails, naming `system repo add`", async () => {
  const original = repository({ checks: null })
  const dir = join(original, '..', 'project folder')
  renameSync(original, dir)
  const failed = await failures(dir)
  assert.deepEqual(
    failed.map((r) => r.name),
    ['checks', 'guard'],
  )
  assert.ok(failed[0]!.problem!.includes(`system repo add '${dir}'`), failed[0]!.problem)
  assert.deepEqual(
    (await checkWith(dir)).filter((r) => r.name === 'checks').map((r) => r.problem?.includes('system repo add')),
    [true],
  )
})

test('item 3: the checks are read from the store, not from the files of the repository', async () => {
  const dir = repository({ files: { '.system/checks.yaml': 'garbage: [\n' } })
  assert.deepEqual(await failures(dir), [])
})

test('bootstrap uses one config for branches and checks, even when the caller reports no row', async (t) => {
  const dir = repository({ checks: null })
  t.after(clearConfigs)
  storeConfig(dir, CHECKS, { settings: 'integrationBranch: trunk\n' })
  const direct = await checkWith(dir)
  assert.deepEqual(
    direct.filter((r) => r.problem).map((r) => r.name),
    ['dev'],
  )
  assert.deepEqual(
    (await failures(dir)).map((r) => r.name),
    ['checks', 'guard'],
  )
})

test('item 4: every check limited to documentation paths fails the false-green guard', async () => {
  const docsOnly = 'checks:\n  - name: docs\n    run: "true"\n    paths: [docs/**, "*.md"]\n  - name: more\n    run: "true"\n    paths: [docs/a/b.md]\n'
  const dir = repository({ checks: docsOnly })
  const failed = await failures(dir)
  assert.deepEqual(
    failed.map((r) => r.name),
    ['guard'],
  )
  assert.match(failed[0]!.problem!, /documentation/)
  // An exclusion cannot select a file, and the verifier skips setup unless it has a real check to run.
  for (const { checks, passes } of [
    { checks: [{ name: 'docs', paths: ['docs/**', '!src/**'] }], passes: false },
    { checks: [{ name: 'docs', paths: ['packages/*/README.md', 'src/**/*.md'] }], passes: false },
    { checks: [{ name: 'unit', paths: ['src/**/*.md', 'src/**/*.ts'] }], passes: true },
    { checks: [{ name: 'install' }], passes: false },
    {
      checks: [
        { name: 'prepare', setup: true },
        { name: 'docs', paths: ['*.md'] },
      ],
      passes: false,
    },
    { checks: [{ name: 'build', setup: false }], passes: true },
  ]) {
    const stored = async () => repoConfigSchema.parse({ checks: checks.map((c) => ({ ...c, run: 'true' })) })
    const guard = (await checkWith(dir, { stored })).find((r) => r.name === 'guard')!
    assert.equal(guard.problem === undefined, passes, JSON.stringify(checks))
  }
})

test('item 4: a check without paths, or with a path that reaches code, passes the guard', async () => {
  const withCode = 'checks:\n  - name: docs\n    run: "true"\n    paths: [docs/**]\n  - name: unit\n    run: "true"\n    paths: [packages/**]\n'
  assert.deepEqual(await failures(repository({ checks: withCode })), [])
  const noPaths = 'checks:\n  - name: docs\n    run: "true"\n    paths: [docs/**]\n  - name: unit\n    run: "true"\n'
  assert.deepEqual(await failures(repository({ checks: noPaths })), [])
})

const NO_ITEMS = { '.system/items/bs-1.yaml': null }

test("bootstrap needs no .system/items/ (ADR-0049: Items are in the Host's store) and reads no Item file or STATUS.md", async () => {
  for (const text of [null, STATUS, 'junk line\n'])
    assert.deepEqual(await failures(repository({ files: { ...NO_ITEMS, 'STATUS.md': text } })), [], String(text))
  assert.deepEqual(await failures(repository({ files: { '.system/items/bs-4.yaml': 'id: bs-4\n' } })), [], 'a bad Item file is not a bootstrap problem')
})

test('item 6: a failing scripts/docs.py fails; a repository without it skips the item', async () => {
  const failed = await failures(repository({ files: { 'scripts/docs.py': 'import sys\nprint("broken link")\nsys.exit(1)\n' } }))
  assert.deepEqual(
    failed.map((r) => r.name),
    ['docs'],
  )
  assert.match(failed[0]!.problem!, /broken link/)
  const results = await bootstrapCheck(repository())
  assert.equal(results.length, 5)
  assert.equal(results.find((r) => r.name === 'docs')!.problem, undefined)
})

test('item 6: a repository that still has tools/docs.py (N-1) is checked with it', async () => {
  const failed = await failures(repository({ files: { 'tools/docs.py': 'import sys\nprint("broken link")\nsys.exit(1)\n' } }))
  assert.deepEqual(
    failed.map((r) => r.name),
    ['docs'],
  )
})

test('item 6 runs `docs.py check` on dev in a temporary worktree and leaves the repository as it was', async () => {
  const script =
    'import os, sys\nopen(os.path.join(os.getcwd(), "ran-" + " ".join(sys.argv[1:])), "w").close()\nsys.exit(0 if os.path.isdir(".system/items") else 1)\n'
  const dir = repository({ files: { 'scripts/docs.py': script } })
  writeFileSync(join(dir, 'untracked.txt'), 'mine')
  const before = git(dir, 'status', '--porcelain') + git(dir, 'worktree', 'list') + git(dir, 'for-each-ref')
  assert.deepEqual(await failures(dir), [])
  assert.equal(git(dir, 'status', '--porcelain') + git(dir, 'worktree', 'list') + git(dir, 'for-each-ref'), before)
  assert.equal(execFileSync('ls', ['-A', dir], { encoding: 'utf8' }).includes('ran-'), false)
})

test('item 6: the docs check is bounded by the backstop of the caller, wide by default, and says so when it is ended', async () => {
  const slow = { 'scripts/docs.py': 'import sys, time\ntime.sleep(1.5)\nsys.exit(0)\n' }
  const ended = (await bootstrapCheck(repository({ files: slow }), { docsBackstopMs: 300 })).find((r) => r.name === 'docs')!
  assert.match(ended.problem ?? '', /took longer than 0\.3 s/)
  assert.equal(
    (await bootstrapCheck(repository({ files: slow }))).find((r) => r.name === 'docs')!.problem,
    undefined,
    'the default backstop does not end a check that is only slow',
  )
})

test('item 6: the backstop ends the whole group, so a process the script started is gone too', async () => {
  const pidFile = join(tmpdir(), `bootstrap-backstop-${process.pid}.pid`)
  const script = `import subprocess, time\np = subprocess.Popen(['sleep', '600'])\nopen(${JSON.stringify(pidFile)}, 'w').write(str(p.pid))\ntime.sleep(600)\n`
  try {
    const ended = (await bootstrapCheck(repository({ files: { 'scripts/docs.py': script } }), { docsBackstopMs: 1500 })).find((r) => r.name === 'docs')!
    assert.match(ended.problem ?? '', /took longer than 1\.5 s/)
    const pid = Number(readFileSync(pidFile, 'utf8'))
    for (let i = 0; i < 100; i++) {
      try {
        process.kill(pid, 0)
      } catch {
        break
      }
      await new Promise((r) => setTimeout(r, 50))
    }
    assert.throws(() => process.kill(pid, 0), /ESRCH/)
  } finally {
    rmSync(pidFile, { force: true })
  }
})
