/**
 * `system bootstrap check` through the real `system`, against a temporary git repository, with no Host and no
 * profile: it reads git only, so a throwaway DSH home with nothing in it is enough.
 */
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, join } from 'node:path'
import { after, test } from 'node:test'
import { stringify } from 'yaml'
import { systemCli } from '../support/cli.ts'
import { gitIn } from '../support/repo.ts'

const cli = systemCli('system-bootstrap')
const dir = mkdtempSync(join(tmpdir(), 'bootstrap-smoke-'))
after(() => {
  rmSync(cli.home, { recursive: true, force: true })
  rmSync(dir, { recursive: true, force: true })
})

const git = (...args: string[]) => gitIn(dir, args)

test('bootstrap check prints one line per item, exits 0 when all pass and non-zero when one fails', () => {
  git('init', '-q', '-b', 'dev')
  mkdirSync(join(dir, '.system', 'items'), { recursive: true })
  writeFileSync(join(dir, '.system', 'checks.yaml'), 'checks:\n  - name: unit\n    run: "true"\n')
  writeFileSync(join(dir, 'README.md'), 'A thing.\n')
  writeFileSync(
    join(dir, '.system', 'items', 'bs-1.yaml'),
    stringify({
      id: 'bs-1',
      title: 'First',
      goal: 'Do the first thing.',
      anchors: [{ path: 'README.md', excerpt: 'A thing.' }],
      files: [{ path: 'README.md', why: 'target' }],
      tests: [{ path: 'tests/bs-1.test.ts', name: 'bs-1' }],
      entryNone: 'smoke test',
      doneWhen: [{ text: 'it passes' }],
    }),
  )
  git('add', '-A')
  git('commit', '-q', '-m', 'x')
  const before = git('status', '--porcelain') + git('for-each-ref') + git('worktree', 'list')

  const missing = cli.run(['bootstrap', 'check', '--repo', dir])
  assert.equal(missing.status, 1, missing.stderr)
  assert.match(missing.stdout, /fail: .*origin/)
  assert.equal(missing.stdout.trimEnd().split('\n').length, 6)

  git('remote', 'add', 'origin', 'https://github.com/o/r.git')
  const ran = cli.run(['bootstrap', 'check', '--repo', dir])
  assert.equal(ran.status, 0, ran.stdout + ran.stderr)
  assert.equal(ran.stdout.trimEnd().split('\n').length, 6)
  assert.ok(
    ran.stdout
      .trimEnd()
      .split('\n')
      .every((line) => line.endsWith(': ok')),
    ran.stdout,
  )
  assert.equal(git('status', '--porcelain') + git('for-each-ref') + git('worktree', 'list'), before)
})

test('bootstrap CLI refuses an absent Item directory once and accepts tracked .gitkeep with the real Host running', async () => {
  const other = mkdtempSync(join(tmpdir(), 'bootstrap-absent-'))
  const at = (...args: string[]) => gitIn(other, args)
  assert.equal(cli.run(['init']).status, 0)
  await cli.start()
  at('init', '-q', '-b', 'dev')
  at('remote', 'add', 'origin', 'https://github.com/o/r.git')
  try {
    mkdirSync(join(other, '.system'), { recursive: true })
    writeFileSync(join(other, '.system', 'checks.yaml'), 'checks:\n  - name: unit\n    run: "true"\n')
    writeFileSync(join(other, 'STATUS.md'), '# S\nAim: x.\n- [ ] bs-1 First\n')
    // An untracked, empty working-tree directory is absent at the tip.
    mkdirSync(join(other, '.system', 'items'))
    at('add', '-A')
    at('commit', '-q', '-m', 'x')
    const absent = cli.run(['bootstrap', 'check', '--repo', other])
    assert.equal(absent.status, 1, absent.stdout)
    assert.equal(absent.stdout.match(/no \.system\/items\//g)?.length, 1, absent.stdout)
    assert.equal(
      absent.stdout
        .trimEnd()
        .split('\n')
        .filter((line) => line.includes('fail:')).length,
      1,
      absent.stdout,
    )
    writeFileSync(join(other, '.system', 'items', '.gitkeep'), '')
    at('add', '-A')
    at('commit', '-q', '-m', 'keep')
    const kept = cli.run(['bootstrap', 'check', '--repo', other])
    assert.equal(kept.status, 0, kept.stdout + kept.stderr)
  } finally {
    await cli.stop()
    rmSync(other, { recursive: true, force: true })
  }
})

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  test(`bootstrap check interrupted during the docs check leaves no worktree, no scratch directory and no running docs check (${signal})`, async () => {
    const repoDir = mkdtempSync(join(tmpdir(), 'bootstrap-signal-'))
    const at = (...args: string[]) => gitIn(repoDir, args)
    const pidFile = join(repoDir, '..', `${basename(repoDir)}.pid`)
    const scratchBefore = new Set(readdirSync(tmpdir()).filter((n) => n.startsWith('system-bootstrap-')))
    try {
      at('init', '-q', '-b', 'dev')
      at('remote', 'add', 'origin', 'https://github.com/o/r.git')
      mkdirSync(join(repoDir, '.system', 'items'), { recursive: true })
      mkdirSync(join(repoDir, 'scripts'))
      writeFileSync(join(repoDir, '.system', 'checks.yaml'), 'checks:\n  - name: unit\n    run: "true"\n')
      writeFileSync(join(repoDir, '.system', 'items', '.gitkeep'), '')
      writeFileSync(join(repoDir, 'scripts', 'docs.py'), `import os, time\nopen(${JSON.stringify(pidFile)}, 'w').write(str(os.getpid()))\ntime.sleep(600)\n`)
      at('add', '-A')
      at('commit', '-q', '-m', 'x')
      const worktrees = () => at('worktree', 'list', '--porcelain')
      const before = worktrees()

      const running = cli.runAsync(['bootstrap', 'check', '--repo', repoDir])
      for (let i = 0; i < 600 && !existsSync(pidFile); i++) await new Promise((r) => setTimeout(r, 50))
      assert.ok(existsSync(pidFile), 'docs.py never started')
      const pid = Number(readFileSync(pidFile, 'utf8'))
      running.child.kill(signal)
      const ran = await running.done

      assert.notEqual(ran.status, 0, ran.stdout + ran.stderr)
      assert.doesNotMatch(ran.stdout, /^docs:/m)
      assert.equal(worktrees(), before)
      assert.deepEqual(
        readdirSync(tmpdir()).filter((n) => n.startsWith('system-bootstrap-') && !scratchBefore.has(n)),
        [],
      )
      assert.throws(() => process.kill(pid, 0), /ESRCH/)
    } finally {
      rmSync(repoDir, { recursive: true, force: true })
      rmSync(pidFile, { force: true })
    }
  })
}
