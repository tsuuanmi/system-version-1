import assert from 'node:assert/strict'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { test } from 'node:test'
import { git as sh, makeRepo } from '../../testing/support/repo.ts'
import {
  addWorktree,
  captureTree,
  git,
  GitError,
  gitSync,
  isAncestor,
  listRefs,
  listTree,
  mergeTree,
  readAt,
  readManyAt,
  readAtSync,
  removeWorktree,
  resolve,
  toplevel,
  toplevelSync,
} from '@system/git'

function repo() {
  const r = makeRepo({ files: { 'a.txt': 'one\n' } })
  return { dir: r.dir, base: r.git('rev-parse', 'HEAD') }
}

test('readAt and readManyAt return a committed file larger than 16 MiB', async () => {
  const { dir } = repo()
  try {
    const big = 'x'.repeat(17 * 1024 * 1024)
    writeFileSync(join(dir, 'big1.txt'), big)
    writeFileSync(join(dir, 'big2.txt'), big + 'y')
    sh(dir, 'add', '.')
    sh(dir, 'commit', '-qm', 'big')
    assert.equal(await readAt(dir, 'HEAD', 'big1.txt'), big)
    assert.equal(readAtSync(dir, 'HEAD', 'big1.txt'), big)
    assert.deepEqual(await readManyAt(dir, 'HEAD', ['big1.txt', 'big2.txt']), [big, big + 'y'])
  } finally {
    rmSync(dirname(dir), { recursive: true, force: true })
  }
})

test('git runs in a directory and names the failure', async () => {
  const { dir, base } = repo()
  try {
    assert.equal((await git(dir, ['rev-parse', 'HEAD'])).trim(), base)
    await assert.rejects(git(dir, ['rev-parse', '--verify', 'nope^{commit}']), /git rev-parse in .* failed/)
    // Git treats -C '' as no directory change. Reject it before starting Git, even outside a checkout.
    const missingDir = (error: unknown) => error instanceof GitError && error.exitCode === undefined
    await assert.rejects(git('', ['--version']), missingDir)
    assert.throws(() => gitSync('', ['--version']), missingDir)
    await assert.rejects(readManyAt('', 'HEAD', ['a.txt']), missingDir)
  } finally {
    rmSync(dirname(dir), { recursive: true, force: true })
  }
})

test('a worktree is added, captured as an exact commit, and removed', async () => {
  const { dir, base } = repo()
  const wt = join(dir, '..', `wt-${Date.now()}`)
  try {
    await addWorktree(dir, wt, base)
    const same = await captureTree(dir, wt, base, 'none')
    assert.equal(same.commit, base)
    writeFileSync(join(wt, 'b.txt'), 'two\n')
    const changed = await captureTree(dir, wt, base, 'add b')
    assert.notEqual(changed.commit, base)
    assert.equal(changed.parent, base)
    assert.equal(await git(dir, ['show', `${changed.commit}:b.txt`]), 'two\n')
    assert.equal(readFileSync(join(wt, 'b.txt'), 'utf8'), 'two\n')
    await removeWorktree(dir, wt)
    assert.equal(existsSync(wt), false)
    assert.doesNotMatch(await git(dir, ['worktree', 'list']), /wt-/)
    // A later cleanup must not delete a directory that reused the old worktree path.
    mkdirSync(wt)
    writeFileSync(join(wt, 'keep.txt'), 'new owner')
    await removeWorktree(dir, wt)
    assert.equal(readFileSync(join(wt, 'keep.txt'), 'utf8'), 'new owner')
  } finally {
    rmSync(dirname(dir), { recursive: true, force: true })
    rmSync(wt, { recursive: true, force: true })
  }
})

test('capture keeps files committed by the attempt even when a later ignore rule matches them', async () => {
  const r = makeRepo({ files: { 'a.txt': 'base' } })
  try {
    const base = r.git('rev-parse', 'HEAD')
    const wt = join(r.root, 'wt')
    await addWorktree(r.dir, wt, base)
    writeFileSync(join(wt, 'fixture.log'), 'expected')
    sh(wt, 'add', 'fixture.log')
    sh(wt, 'commit', '-qm', 'track fixture')
    writeFileSync(join(wt, '.gitignore'), '*.log\n')
    writeFileSync(join(wt, 'scratch.log'), 'ignored')
    const captured = await captureTree(r.dir, wt, base, 'capture')
    assert.equal(await readAt(r.dir, captured.commit, 'fixture.log'), 'expected')
    assert.equal(await readAt(r.dir, captured.commit, 'scratch.log'), undefined)
    assert.equal(await readAt(r.dir, captured.commit, '.gitignore'), '*.log\n')
  } finally {
    r.cleanup()
  }
})

test('a worktree survives a `git worktree prune` run where its directory is hidden (a Sandbox), and is still captured and removed', async () => {
  const { dir, base } = repo()
  const wt = join(dir, '..', `wt-hidden-${Date.now()}`)
  try {
    await addWorktree(dir, wt, base)
    writeFileSync(join(wt, 'b.txt'), 'two\n')
    // Another attempt's Sandbox hides this directory: from there, a prune of the shared git directory finds it missing.
    renameSync(wt, `${wt}.hidden`)
    await git(dir, ['worktree', 'prune'])
    renameSync(`${wt}.hidden`, wt)
    const changed = await captureTree(dir, wt, base, 'add b')
    assert.equal(await git(dir, ['show', `${changed.commit}:b.txt`]), 'two\n')
    await removeWorktree(dir, wt)
    assert.equal(existsSync(wt), false)
    assert.doesNotMatch(await git(dir, ['worktree', 'list']), /wt-hidden-/)
  } finally {
    rmSync(dirname(dir), { recursive: true, force: true })
    rmSync(wt, { recursive: true, force: true })
  }
})

test('removing a worktree whose directory is already gone drops its registration', async () => {
  const { dir, base } = repo()
  const wt = join(dir, '..', `wt-gone-${Date.now()}`)
  try {
    await addWorktree(dir, wt, base)
    rmSync(wt, { recursive: true, force: true })
    await removeWorktree(dir, wt)
    assert.doesNotMatch(await git(dir, ['worktree', 'list']), /wt-gone-/)
  } finally {
    rmSync(dirname(dir), { recursive: true, force: true })
  }
})

test("rel-4: the Docs-Unchanged trailers of the attempt's own commits carry into the captured commit", async () => {
  const { dir, base } = repo()
  const wt = join(dir, '..', `wt-trailer-${Date.now()}`)
  try {
    await addWorktree(dir, wt, base)
    writeFileSync(join(wt, 'b.txt'), 'two\n')
    sh(wt, 'add', '.')
    sh(wt, 'commit', '-qm', 'mine\n\nDocs-Unchanged: docs/x.md — still true')
    const captured = await captureTree(dir, wt, base, 'subject\n\nItem: x\nWork: w')
    const trailers = (await git(dir, ['log', '-1', '--format=%(trailers:key=Docs-Unchanged,valueonly)', captured.commit])).trim()
    assert.equal(trailers, 'docs/x.md — still true')
    const plain = await captureTree(dir, wt, base, 'Item: x')
    assert.equal(plain.commit === base, false)
    await removeWorktree(dir, wt)
  } finally {
    rmSync(dirname(dir), { recursive: true, force: true })
  }
})

test('carrywaiver-1: the Docs-Unchanged waiver of a carried commit is recorded though the attempt made no commit of its own', async () => {
  const { dir, base } = repo()
  const wt = join(dir, '..', `wt-carried-${Date.now()}`)
  try {
    await addWorktree(dir, wt, base)
    writeFileSync(join(wt, 'b.txt'), 'two\n')
    sh(wt, 'add', '.')
    sh(wt, 'commit', '-qm', 'earlier\n\nDocs-Unchanged: docs/x.md — still true')
    const carried = (await git(wt, ['rev-parse', 'HEAD'])).trim()
    sh(wt, 'reset', '-q', '--hard', base)
    sh(wt, 'cherry-pick', '--no-commit', carried)
    const captured = await captureTree(dir, wt, base, 'subject\n\nItem: x', carried)
    assert.equal((await git(dir, ['log', '-1', '--format=%(trailers:key=Docs-Unchanged,valueonly)', captured.commit])).trim(), 'docs/x.md — still true')
    await removeWorktree(dir, wt)
  } finally {
    rmSync(dirname(dir), { recursive: true, force: true })
  }
})

test('sysfix-1: an attempt that only commits a Docs-Unchanged waiver is captured as a commit holding it', async () => {
  const { dir, base } = repo()
  const wt = join(dir, '..', `wt-waiver-${Date.now()}`)
  try {
    await addWorktree(dir, wt, base)
    sh(wt, 'commit', '-q', '--allow-empty', '-m', 'waive\n\nDocs-Unchanged: docs/x.md — still true')
    const captured = await captureTree(dir, wt, base, 'subject\n\nItem: x')
    assert.notEqual(captured.commit, base)
    assert.equal(captured.parent, base)
    assert.equal(captured.tree, (await git(dir, ['rev-parse', `${base}^{tree}`])).trim())
    assert.equal((await git(dir, ['log', '-1', '--format=%(trailers:key=Docs-Unchanged,valueonly)', captured.commit])).trim(), 'docs/x.md — still true')
    await removeWorktree(dir, wt)
  } finally {
    rmSync(dirname(dir), { recursive: true, force: true })
  }
})

test('waiver-2: a Docs-Unchanged line outside the last paragraph of a commit message is still a waiver', async () => {
  const { dir, base } = repo()
  const wt = join(dir, '..', `wt-waiver2-${Date.now()}`)
  try {
    await addWorktree(dir, wt, base)
    const same = await captureTree(dir, wt, base, 'subject\n\nItem: x')
    assert.equal(same.commit, base)
    sh(wt, 'commit', '-q', '--allow-empty', '-m', 'waive\n\nDocs-Unchanged: docs/x.md — still true\n\nCo-Authored-By: A <a@example.com>')
    const captured = await captureTree(dir, wt, base, 'subject\n\nItem: x')
    assert.notEqual(captured.commit, base)
    assert.equal((await git(dir, ['log', '-1', '--format=%(trailers:key=Docs-Unchanged,valueonly)', captured.commit])).trim(), 'docs/x.md — still true')
    await removeWorktree(dir, wt)
  } finally {
    rmSync(dirname(dir), { recursive: true, force: true })
  }
})

test('waiver-3: a docs-unchanged line is read as git reads a trailer: any key case, indented continuation lines joined', async () => {
  const { dir, base } = repo()
  const wt = join(dir, '..', `wt-waiver3-${Date.now()}`)
  try {
    await addWorktree(dir, wt, base)
    sh(wt, 'commit', '-q', '--allow-empty', '-m', 'waive\n\ndocs-unchanged: docs/x.md — a reason\n  that continues here\n\nCo-Authored-By: A <a@example.com>')
    const captured = await captureTree(dir, wt, base, 'subject\n\nItem: x')
    assert.equal(
      (await git(dir, ['log', '-1', '--format=%(trailers:key=Docs-Unchanged,valueonly,unfold)', captured.commit])).trim(),
      'docs/x.md — a reason that continues here',
    )
    await removeWorktree(dir, wt)
  } finally {
    rmSync(dirname(dir), { recursive: true, force: true })
  }
})

/** Run `body` with a `git` first on PATH that is the shell script `script`. */
async function withFakeGit<T>(script: string, body: () => Promise<T>): Promise<T> {
  const bin = mkdtempSync(join(tmpdir(), 'system-fake-git-'))
  writeFileSync(join(bin, 'git'), `#!/bin/sh\n${script}\n`)
  chmodSync(join(bin, 'git'), 0o755)
  const path = process.env.PATH
  process.env.PATH = `${bin}:${path}`
  try {
    return await body()
  } finally {
    process.env.PATH = path
    rmSync(bin, { recursive: true, force: true })
  }
}

test('a call has no wall-clock bound; git and ssh stop a stalled transfer themselves', async () => {
  const seen = await withFakeGit('echo "$GIT_HTTP_LOW_SPEED_LIMIT $GIT_HTTP_LOW_SPEED_TIME $GIT_SSH_COMMAND"', () => git('/', ['fetch']))
  assert.equal(seen.trim(), '1000 60 ssh -o ServerAliveInterval=15 -o ServerAliveCountMax=4')
  const own = await withFakeGit('echo "$GIT_HTTP_LOW_SPEED_TIME|$GIT_SSH_COMMAND"', () =>
    git('/', ['fetch'], { GIT_SSH_COMMAND: 'my-ssh', GIT_HTTP_LOW_SPEED_TIME: '5' }),
  )
  assert.equal(own.trim(), '5|my-ssh')
  const sshProgram = await withFakeGit('echo "[$GIT_SSH_COMMAND]"', () => git('/', ['fetch'], { GIT_SSH: '/bin/my-ssh' }))
  assert.equal(sshProgram.trim(), '[]')
})

test('a caller may give a backstop; it is only a backstop', async () => {
  await withFakeGit('sleep 30', async () => {
    await assert.rejects(git('/', ['fetch'], {}, { timeoutMs: 100 }), (e) => e instanceof GitError && e.message.startsWith('git fetch in / failed'))
  })
  assert.equal((await withFakeGit('echo done', () => git('/', ['fetch'], {}, { timeoutMs: 60_000 }))).trim(), 'done')
})

test('a failure carries its exit status and output as fields; input reaches stdin', async () => {
  const out = await withFakeGit('cat; echo partial; exit 1', async () => {
    try {
      await git('/', ['x'], {}, { input: 'in\n' })
      return undefined
    } catch (e) {
      return e as GitError
    }
  })
  assert.equal(out?.exitCode, 1)
  assert.equal(out?.stdout, 'in\npartial\n')
  const sync = await withFakeGit('echo oops >&2; exit 3', async () => {
    try {
      gitSync('/', ['x'])
      return undefined
    } catch (e) {
      return e as GitError
    }
  })
  assert.equal(sync?.exitCode, 3)
  assert.equal(sync?.stderr, 'oops\n')
  const { dir, base } = repo()
  try {
    assert.equal(gitSync(dir, ['rev-parse', 'HEAD']).trim(), base)
    // With no input, both calls must send EOF rather than leaving git waiting on an open pipe.
    const hash = ['hash-object', '--stdin']
    assert.equal(await git(dir, hash, {}, { timeoutMs: 5000 }), gitSync(dir, hash))
  } finally {
    rmSync(dirname(dir), { recursive: true, force: true })
  }
})

const rm = (...dirs: string[]) => {
  for (const d of dirs) rmSync(d, { recursive: true, force: true })
}

test('readAt tells an absent path or rev from a failure', async () => {
  const { dir, base } = repo()
  const outside = mkdtempSync(join(tmpdir(), 'system-notrepo-'))
  try {
    assert.equal(await readAt(dir, base, 'a.txt'), 'one\n')
    assert.equal(readAtSync(dir, 'HEAD', 'a.txt'), 'one\n')
    assert.equal(await readAt(dir, base, 'nope.txt'), undefined)
    assert.equal(readAtSync(dir, base, 'nope.txt'), undefined)
    assert.equal(await readAt(dir, 'no-such-rev', 'a.txt'), undefined)
    // An empty revision must not turn a pinned read into Git's :path index lookup.
    writeFileSync(join(dir, 'a.txt'), 'staged\n')
    sh(dir, 'add', 'a.txt')
    assert.equal(await readAt(dir, '', 'a.txt'), undefined)
    assert.equal(readAtSync(dir, '', 'a.txt'), undefined)
    assert.deepEqual(await readManyAt(dir, '', ['a.txt', 'nope.txt']), [undefined, undefined])
    mkdirSync(join(dir, 'sub'))
    writeFileSync(join(dir, 'sub', 'b.txt'), 'two\n')
    sh(dir, 'add', '.')
    sh(dir, 'commit', '-qm', 'sub')
    assert.equal(await readAt(dir, 'HEAD', 'sub'), undefined, 'a directory is absent')
    assert.equal(await readAt(dir, 'HEAD', 'sub/'), undefined, 'a directory with a closing slash is absent')
    assert.equal(readAtSync(dir, 'HEAD', 'sub'), undefined)
    await assert.rejects(readAt(outside, 'HEAD', 'a.txt'), GitError)
    assert.throws(() => readAtSync(outside, 'HEAD', 'a.txt'), GitError)
  } finally {
    rm(dirname(dir), outside)
  }
})

test('a submodule is not a file even when its commit exists only in another repository', async (t) => {
  const parent = makeRepo({ files: { 'a.txt': 'one' } })
  t.after(() => parent.cleanup())
  const other = makeRepo({ files: { 'b.txt': 'two' } })
  t.after(() => other.cleanup())
  parent.git('update-index', '--add', '--cacheinfo', '160000', other.git('rev-parse', 'HEAD'), 'vendor')
  parent.git('commit', '-qm', 'pin vendor')
  assert.deepEqual(await readManyAt(parent.dir, 'HEAD', ['vendor', 'a.txt']), [undefined, 'one'])
  assert.equal(await readAt(parent.dir, 'HEAD', 'vendor'), undefined)
  assert.equal(readAtSync(parent.dir, 'HEAD', 'vendor'), undefined)
  // Missing file data is still an error; a type lookup failure alone is not proof of a submodule.
  const input = `100644 blob ${other.git('rev-parse', 'HEAD:b.txt')}\tmissing.txt\n`
  const tree = (await git(parent.dir, ['mktree', '--missing'], {}, { input })).trim()
  await assert.rejects(readAt(parent.dir, tree, 'missing.txt'), GitError)
  assert.throws(() => readAtSync(parent.dir, tree, 'missing.txt'), GitError)
})

test('reading many paths at a revision takes one git process and tells text, a missing path, a directory and a missing revision apart', async () => {
  const { dir } = repo()
  const outside = mkdtempSync(join(tmpdir(), 'system-notrepo-'))
  try {
    mkdirSync(join(dir, 'sub'))
    writeFileSync(join(dir, 'sub', 'b.txt'), 'two\n')
    writeFileSync(join(dir, 'empty.txt'), '')
    writeFileSync(join(dir, 'nonl.txt'), 'no newline')
    writeFileSync(join(dir, 'odd\nname.txt'), 'odd')
    writeFileSync(join(dir, 'a.txt\r'), 'distinct')
    writeFileSync(join(dir, 'uni.txt'), 'é→✓\n')
    sh(dir, 'add', '.')
    sh(dir, 'commit', '-qm', 'files')
    const paths = ['a.txt', 'empty.txt', 'nonl.txt', 'nope.txt', 'sub', 'sub/b.txt', 'odd\nname.txt', 'a.txt\r', 'empty.txt\r', 'uni.txt']
    const got = await readManyAt(dir, 'HEAD', paths)
    assert.deepEqual(got, await Promise.all(paths.map((p) => readAt(dir, 'HEAD', p))))
    assert.deepEqual(got, ['one\n', '', 'no newline', undefined, undefined, 'two\n', 'odd', 'distinct', undefined, 'é→✓\n'])
    assert.deepEqual(
      await readManyAt(dir, 'no-such-rev', paths),
      paths.map(() => undefined),
    )
    assert.deepEqual(await readManyAt(dir, 'HEAD', []), [])
    // A NUL is invalid in a git argument, not the end of a shorter, valid filename or revision.
    await assert.rejects(readAt(dir, 'HEAD', 'a.txt\0suffix'), GitError)
    await assert.rejects(readManyAt(dir, 'HEAD', ['empty.txt', 'a.txt\0suffix']), GitError)
    await assert.rejects(readManyAt(dir, 'HEAD\0suffix', ['a.txt']), GitError)
    await assert.rejects(readManyAt(outside, 'HEAD', ['a.txt']), GitError)
  } finally {
    rm(dirname(dir), outside)
  }
})

test('listTree lists every file of a rev, paths with odd characters intact', async () => {
  const { dir, base } = repo()
  try {
    mkdirSync(join(dir, 'sub dir'))
    writeFileSync(join(dir, 'sub dir', 'é\tx.txt'), 'two\n')
    sh(dir, 'add', '.')
    sh(dir, 'commit', '-qm', 'two')
    const tree = await listTree(dir, 'HEAD')
    assert.deepEqual(
      tree.map((e) => e.path),
      ['a.txt', 'sub dir/é\tx.txt'],
    )
    assert.equal(tree[0]!.mode, '100644')
    assert.equal(tree[0]!.type, 'blob')
    assert.equal(tree[0]!.oid, sh(dir, 'rev-parse', `${base}:a.txt`))
    await assert.rejects(listTree(dir, 'no-such-rev'), GitError)
  } finally {
    rm(dirname(dir))
  }
})

test('mergeTree preserves conflict paths verbatim and returns the exact tree on a clean merge', async () => {
  const path = 'tài liệu\nnotes.txt'
  const r = makeRepo({ files: { [path]: 'base\n' } })
  try {
    const base = r.git('rev-parse', 'HEAD')
    const tip = r.commit('tip', { [path]: 'left\n' })
    assert.deepEqual(await mergeTree(r.dir, base, tip), { tree: r.git('rev-parse', 'HEAD^{tree}') })
    r.git('switch', '-q', '--detach', base)
    const change = r.commit('change', { [path]: 'right\n' })
    assert.deepEqual(await mergeTree(r.dir, tip, change), { conflicts: [path] })
    await assert.rejects(mergeTree(r.dir, tip, 'no-such-rev'), GitError)
  } finally {
    r.cleanup()
  }
})

test('resolve gives an id or undefined, and throws on a real failure', async () => {
  const { dir, base } = repo()
  const outside = mkdtempSync(join(tmpdir(), 'system-notrepo-'))
  try {
    assert.equal(await resolve(dir, 'HEAD'), base)
    assert.equal(await resolve(dir, 'nope'), undefined)
    assert.equal(await resolve(dir, 'HEAD', 'tree'), sh(dir, 'rev-parse', 'HEAD^{tree}'))
    await assert.rejects(resolve(outside, 'HEAD'), GitError)
  } finally {
    rm(dirname(dir), outside)
  }
})

test('toplevel resolves symlinks without trimming the repository name; outside one it throws', async () => {
  const source = makeRepo({ files: { 'deep/a.txt': 'one\n' } })
  try {
    const { dir } = source.clone('repo ') // Trimming the last space would select the sibling repo instead.
    const link = join(source.root, 'link')
    symlinkSync(dir, link)
    assert.equal(await toplevel(join(link, 'deep')), realpathSync(dir))
    assert.equal(toplevelSync(join(link, 'deep')), realpathSync(dir))
    await assert.rejects(toplevel(source.root), GitError)
  } finally {
    source.cleanup()
  }
})

test('isAncestor is exit 0, 1, and a throw for anything else', async () => {
  const { dir, base } = repo()
  const outside = mkdtempSync(join(tmpdir(), 'system-notrepo-'))
  try {
    sh(dir, 'commit', '-q', '--allow-empty', '-m', 'next')
    const next = sh(dir, 'rev-parse', 'HEAD')
    assert.equal(await isAncestor(dir, base, next), true)
    assert.equal(await isAncestor(dir, base, base), true)
    assert.equal(await isAncestor(dir, next, base), false)
    await assert.rejects(isAncestor(dir, 'no-such-rev', next), GitError)
    await assert.rejects(isAncestor(outside, base, next), GitError)
  } finally {
    rm(dirname(dir), outside)
  }
})

test('listRefs lists refs under a prefix with their object ids and throws outside a repository', async () => {
  const { dir, base } = repo()
  const outside = mkdtempSync(join(tmpdir(), 'system-notrepo-'))
  try {
    sh(dir, 'branch', 'release/aaaaaaa', base)
    sh(dir, 'commit', '-q', '--allow-empty', '-m', 'next')
    const next = sh(dir, 'rev-parse', 'HEAD')
    sh(dir, 'branch', 'release/bbbbbbb', next)
    assert.deepEqual(await listRefs(dir, 'refs/heads/release/'), [
      { ref: 'refs/heads/release/aaaaaaa', oid: base },
      { ref: 'refs/heads/release/bbbbbbb', oid: next },
    ])
    assert.deepEqual(await listRefs(dir, 'refs/heads/missing/'), [])
    await assert.rejects(listRefs(outside, 'refs/heads/'), GitError)
  } finally {
    rm(dirname(dir), outside)
  }
})

test('git runs hardened and never inherits a repository selector from the process', async () => {
  const { dir, base } = repo()
  const other = repo()
  const saved = { ...process.env }
  try {
    Object.assign(process.env, {
      GIT_DIR: join(other.dir, '.git'),
      GIT_WORK_TREE: other.dir,
      GIT_INDEX_FILE: join(other.dir, 'nope-index'),
      GIT_OBJECT_DIRECTORY: join(other.dir, 'objects'),
      GIT_NAMESPACE: 'ns',
      GIT_CEILING_DIRECTORIES: '/',
      GIT_CONFIG_COUNT: '1',
      GIT_CONFIG_KEY_0: 'core.bare',
      GIT_CONFIG_VALUE_0: 'true',
      GIT_OPTIONAL_LOCKS: '1',
    })
    assert.equal((await git(dir, ['rev-parse', 'HEAD'])).trim(), base)
    const env = Object.fromEntries(
      (await git(dir, ['-c', 'alias.e=!env', 'e']))
        .split('\n')
        .filter(Boolean)
        .map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)]),
    )
    for (const name of [
      'GIT_WORK_TREE',
      'GIT_INDEX_FILE',
      'GIT_OBJECT_DIRECTORY',
      'GIT_NAMESPACE',
      'GIT_CEILING_DIRECTORIES',
      'GIT_CONFIG_COUNT',
      'GIT_CONFIG_KEY_0',
    ])
      assert.equal(env[name], undefined, name)
    assert.equal(env.GIT_OPTIONAL_LOCKS, '0')
    assert.equal(env.GIT_NO_LAZY_FETCH, '1')
    assert.equal(env.GIT_LFS_SKIP_SMUDGE, '1')
    assert.equal(env.GIT_TERMINAL_PROMPT, '0')
    // only an explicit env argument selects a repository
    assert.equal((await git(dir, ['rev-parse', 'HEAD'], { GIT_DIR: join(other.dir, '.git') })).trim(), other.base)
  } finally {
    for (const k of Object.keys(process.env)) if (!(k in saved)) delete process.env[k]
    Object.assign(process.env, saved)
    rm(dirname(dir), dirname(other.dir))
  }
})

test('batch-1: a worktree with MERGE_HEAD is captured as a commit whose parents are the base and the merged commit', async () => {
  const { dir, base } = repo()
  const wt = join(dir, '..', `wt-merge-${Date.now()}`)
  try {
    sh(dir, 'switch', '-q', '-c', 'm/x')
    writeFileSync(join(dir, 'b.txt'), 'two\n')
    writeFileSync(join(dir, '.gitignore'), '*.log\n')
    writeFileSync(join(dir, 'fixture.log'), 'expected')
    sh(dir, 'add', '--force', 'b.txt', '.gitignore', 'fixture.log')
    sh(dir, 'commit', '-qm', 'branch work')
    const branch = sh(dir, 'rev-parse', 'HEAD')
    sh(dir, 'switch', '-q', '--detach', base)
    await addWorktree(dir, wt, base)
    // A branch of the same name is not worktree merge state.
    sh(dir, 'branch', 'MERGE_HEAD', branch)
    assert.equal((await captureTree(dir, wt, base, 'unchanged')).commit, base)
    sh(wt, 'merge', '--no-commit', '--no-ff', 'm/x')
    writeFileSync(join(wt, 'fixture.log'), 'updated')
    writeFileSync(join(wt, 'scratch.log'), 'ignored')
    const captured = await captureTree(dir, wt, base, 'integrate\n\nItem: x')
    assert.equal(captured.parent, base)
    assert.deepEqual((await git(dir, ['rev-list', '--parents', '-n1', captured.commit])).trim().split(' ').slice(1), [base, branch])
    assert.equal(await git(dir, ['show', `${captured.commit}:b.txt`]), 'two\n')
    assert.equal(await readAt(dir, captured.commit, 'fixture.log'), 'updated')
    assert.equal(await readAt(dir, captured.commit, 'scratch.log'), undefined)
    assert.equal(sh(wt, 'show', ':fixture.log'), 'expected', 'capture leaves the merge index intact')
    assert.equal(await isAncestor(dir, branch, captured.commit), true)
    await removeWorktree(dir, wt)
  } finally {
    rmSync(dirname(dir), { recursive: true, force: true })
  }
})

test('capture keeps every pending merge parent in order, not just the first MERGE_HEAD entry', async () => {
  const r = makeRepo({ files: { 'base.txt': 'base' } })
  try {
    const base = r.git('rev-parse', 'HEAD')
    const left = r.commit('left', { 'left.txt': 'left' })
    r.git('switch', '-q', '--detach', base)
    const right = r.commit('right', { 'right.txt': 'right' })
    r.git('tag', '-a', 'right-tag', '-m', 'right')
    const wt = join(r.root, 'wt')
    await addWorktree(r.dir, wt, base)
    sh(wt, 'merge', '--no-commit', '--no-ff', left, 'right-tag')
    const captured = await captureTree(r.dir, wt, base, 'integrate both')
    assert.equal(captured.tree, sh(wt, 'write-tree'))
    assert.deepEqual(r.git('show', '-s', '--format=%P', captured.commit).split(' '), [base, left, right])
  } finally {
    r.cleanup()
  }
})

test('a batch read of more paths than a pipe holds, in a directory that is not a repository, rejects with GitError and leaves no uncaught error', async () => {
  const outside = mkdtempSync(join(tmpdir(), 'system-notrepo-'))
  const seen: unknown[] = []
  const onError = (error: unknown) => seen.push(error)
  process.on('uncaughtException', onError)
  process.on('unhandledRejection', onError)
  try {
    const paths = Array.from({ length: 5000 }, (_, i) => `directory/file-number-${String(i).padStart(8, '0')}.yaml`)
    await assert.rejects(readManyAt(outside, 'HEAD', paths), GitError)
    await new Promise((resolve) => setTimeout(resolve, 200))
    assert.deepEqual(seen, [])
  } finally {
    process.off('uncaughtException', onError)
    process.off('unhandledRejection', onError)
    rm(outside)
  }
})

test('a git call with more input than a pipe holds, in a directory that is not a repository, rejects with GitError and leaves no uncaught error', async () => {
  const outside = mkdtempSync(join(tmpdir(), 'system-notrepo-'))
  const seen: unknown[] = []
  const onError = (error: unknown) => seen.push(error)
  process.on('uncaughtException', onError)
  process.on('unhandledRejection', onError)
  try {
    const input = Array.from({ length: 10000 }, (_, i) => `directory/file-number-${String(i).padStart(8, '0')}.yaml`).join('\0')
    assert.ok(input.length > 256 * 1024)
    await assert.rejects(git(outside, ['check-ignore', '--no-index', '-z', '--stdin'], {}, { input }), GitError)
    await new Promise((resolve) => setTimeout(resolve, 200))
    assert.deepEqual(seen, [])
  } finally {
    process.off('uncaughtException', onError)
    process.off('unhandledRejection', onError)
    rm(outside)
  }
})
