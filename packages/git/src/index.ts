/**
 * The git operations System runs: one safe `git` call (no hooks, no signing, no prompt), a detached
 * worktree added and removed, and a worktree captured as an exact commit. Capture is the technique of
 * System 1's worktree recorder (tsuuanmi/system f199a27, packages/plugins/agent-workers/src/worktrees.ts);
 * its worktree ownership and landing are not used.
 */
import { execFile, execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'

const run = promisify(execFile)
/** Never run repository hooks or sign; never prompt. */
const SAFE = ['-c', 'core.hooksPath=/dev/null', '-c', 'commit.gpgsign=false', '-c', 'core.fsmonitor=false']
/** The commit identity of the product: every commit System makes is by System, whoever asked for it. */
export const IDENTITY = {
  GIT_AUTHOR_NAME: 'System',
  GIT_AUTHOR_EMAIL: 'system@localhost',
  GIT_COMMITTER_NAME: 'System',
  GIT_COMMITTER_EMAIL: 'system@localhost',
}
/**
 * Hardening DSH's own git runners use (dsh-experimental-worktree, dsh-workspace-changes): a read never takes the optional
 * index lock (it must not race the user's own git), never fetches a missing object lazily from a promisor remote, and never
 * downloads LFS content.
 */
const HARDEN = { GIT_OPTIONAL_LOCKS: '0', GIT_NO_LAZY_FETCH: '1', GIT_LFS_SKIP_SMUDGE: '1' }
/**
 * A call waits for progress, not for a wall clock: a network command that moves fewer than `LOW_SPEED_LIMIT` bytes/s for
 * `LOW_SPEED_TIME` s is stopped by git itself (http), and ssh stops one whose peer answers no keep-alive for
 * `ServerAliveInterval * ServerAliveCountMax` s. A caller's own setting wins; a caller's GIT_SSH or GIT_SSH_COMMAND is left alone.
 */
const STALL_ENV = { GIT_HTTP_LOW_SPEED_LIMIT: '1000', GIT_HTTP_LOW_SPEED_TIME: '60' }
const STALL_SSH = 'ssh -o ServerAliveInterval=15 -o ServerAliveCountMax=4'

/** What a capture returns; `@system/work`'s `GitTreeContent` has this shape. */
interface CapturedTree {
  repository: string
  commit: string
  tree: string
  parent?: string
}

/** What a call may ask beyond its arguments. */
export interface GitOptions {
  /** A backstop only: the call is killed after this long in total. Absent, nothing kills a call that is making progress. */
  timeoutMs?: number
  /** Optional output limit in bytes (unbounded by default). */
  maxBuffer?: number
  /** Written to git's standard input, which is then closed. */
  input?: string
}

/** A failed git call; `exitCode` is the exit status (a number) or the system error code, `stdout` what it wrote before failing. Its message is for humans: read the fields. */
export class GitError extends Error {
  readonly exitCode: number | string | undefined
  readonly stdout: string
  readonly stderr: string
  constructor(message: string, exitCode: number | string | undefined, stdout: string, stderr: string) {
    super(message)
    this.name = 'GitError'
    this.exitCode = exitCode
    this.stdout = stdout
    this.stderr = stderr
  }
}

/**
 * The environment is built from nothing but PATH and HOME, so no repository selector of the caller's process (GIT_DIR,
 * GIT_WORK_TREE, GIT_INDEX_FILE, GIT_CONFIG*, GIT_OBJECT_DIRECTORY, GIT_ALTERNATE_OBJECT_DIRECTORIES, GIT_NAMESPACE,
 * GIT_CEILING_DIRECTORIES...) reaches git; only an explicit `env` argument may set one.
 */
function environment(env: Record<string, string>): Record<string, string> {
  return {
    PATH: process.env.PATH ?? '/usr/bin:/bin',
    HOME: process.env.HOME ?? '/',
    ...STALL_ENV,
    ...('GIT_SSH' in env || 'GIT_SSH_COMMAND' in env ? {} : { GIT_SSH_COMMAND: STALL_SSH }),
    ...HARDEN,
    ...IDENTITY,
    GIT_TERMINAL_PROMPT: '0',
    ...env,
  }
}

function failure({
  error,
  args,
  dir,
  timeoutMs,
  exitCode,
  killed,
}: {
  error: unknown
  args: string[]
  dir: string
  timeoutMs: number | undefined
  exitCode: number | string | undefined
  killed: boolean | undefined
}): GitError {
  const e = error as Error & { code?: string; stdout?: string | Buffer; stderr?: string | Buffer }
  const stderr = (e.stderr ?? '').toString()
  const said =
    e.code === 'ENOENT'
      ? 'git is not installed'
      : killed && timeoutMs !== undefined
        ? `it took longer than ${timeoutMs / 1000} s`
        : (stderr || e.message).trim()
  return new GitError(`git ${args[0]} in ${dir} failed: ${said}`, exitCode, (e.stdout ?? '').toString(), stderr)
}

function gitArgs(dir: string, args: string[]): string[] {
  // Git silently ignores -C '' and would operate on the caller's checkout instead.
  if (dir === '') throw new GitError(`git ${args[0]} failed: empty working directory`, undefined, '', '')
  return ['-C', dir, ...SAFE, ...args]
}

export async function git(dir: string, args: string[], env: Record<string, string> = {}, options: GitOptions = {}): Promise<string> {
  const { timeoutMs, maxBuffer = Infinity, input } = options
  const command = gitArgs(dir, args)
  try {
    const call = run('git', command, {
      env: environment(env),
      maxBuffer,
      ...(timeoutMs === undefined ? {} : { timeout: timeoutMs, killSignal: 'SIGKILL' as const }),
    })
    // Always send EOF, including when no input was supplied. Git's exit, not a late EPIPE, is the call's result.
    call.child.stdin?.on('error', () => {})
    call.child.stdin?.end(input)
    return (await call).stdout
  } catch (error) {
    const e = error as { code?: number | string; killed?: boolean }
    throw failure({ error, args, dir, timeoutMs, exitCode: e.code, killed: e.killed })
  }
}

/** `git`, blocking: for the few places that cannot wait (a synchronous interface). The same environment and errors, with no options. */
export function gitSync(dir: string, args: string[], env: Record<string, string> = {}): string {
  const command = gitArgs(dir, args)
  try {
    return execFileSync('git', command, {
      env: environment(env),
      maxBuffer: Infinity,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    })
  } catch (error) {
    const e = error as { status?: number | null; code?: string }
    throw failure({ error, args, dir, timeoutMs: undefined, exitCode: e.code ?? e.status ?? undefined, killed: undefined })
  }
}

/**
 * Check `commit` out, detached, into a new worktree at `path`, locked (`git worktree lock`): a `git worktree prune` run where
 * `path` is hidden (another attempt's Sandbox hides `$DSH_HOME/system`) would otherwise drop its registration, and the attempt's
 * capture would fail with "not a git repository". git never prunes a locked worktree.
 */
export async function addWorktree(repository: string, path: string, commit: string): Promise<void> {
  await git(repository, ['worktree', 'add', '--detach', '--quiet', '--lock', path, commit])
}

/**
 * Capture everything in the worktree, tracked or not (ignored files excepted),
 * as one commit on `base`; an unchanged worktree is `base` itself. A worktree in the middle of a merge (`MERGE_HEAD`, from
 * `git merge --no-commit --no-ff`) is recorded as a merge commit: its additional parents are the commits `MERGE_HEAD` names (batch-1),
 * so the merged branch's commits are ancestors of the result. `carried` is a commit whose change was applied uncommitted to the worktree
 * (a reopened step's previous change on a moved base): its waivers are kept as those of the attempt's own commits (carrywaiver-1).
 */
export async function captureTree(repository: string, worktree: string, base: string, message: string, carried?: string): Promise<CapturedTree> {
  const scratch = mkdtempSync(join(tmpdir(), 'system-index-'))
  try {
    const index = { GIT_INDEX_FILE: join(scratch, 'index') }
    const inside = (args: string[]) => git(worktree, args, index)
    // Seed tracked paths from the attempt's commits: a later ignore rule must not hide a newly committed file.
    await inside(['read-tree', 'HEAD'])
    // An uncommitted merge or cherry-pick can track additional ignored files. Pass Git's quoted paths
    // through to the scratch index; add --all then captures the working copies, not the staged bytes.
    const ignored = await git(worktree, ['-c', 'core.quotePath=true', 'ls-files', '--stage', '--cached', '--ignored', '--exclude-standard'])
    if (ignored) await git(worktree, ['update-index', '--index-info'], index, { input: ignored })
    await inside(['add', '--all', '--', '.'])
    const tree = (await inside(['write-tree'])).trim()
    const baseTree = (await git(repository, ['rev-parse', `${base}^{tree}`])).trim()
    // rel-4: the `Docs-Unchanged:` lines of commits the attempt made on `base` carry into the recorded commit (the one `docs.py impact` reads).
    // waiver-3: read as git reads a trailer (key in any case, continuation lines that begin with white space joined), but from a line anywhere in a message (waiver-2).
    const own = await git(worktree, ['log', `${base}..HEAD`, '--format=%B']).catch(() => '')
    const lines = (carried ? `${own}\n${await git(worktree, ['show', '-s', '--format=%B', carried]).catch(() => '')}` : own).split('\n')
    const found: string[] = []
    let open = false
    for (const line of lines) {
      const key = /^docs-unchanged:/i.exec(line)
      if (key) {
        found.push(line.slice(key[0].length).trim())
        open = true
      } else if (open && /^\s/.test(line) && line.trim()) found[found.length - 1] = `${found[found.length - 1]} ${line.trim()}`.trim()
      else open = false
    }
    const waivers = found.filter(Boolean)
    // sysfix-1: a waiver alone (same tree) is still a change, so it is recorded rather than lost as "no change".
    // A bare revision lookup can resolve a branch or tag named MERGE_HEAD even when no merge is in progress.
    const mergeHead = (await git(worktree, ['rev-parse', '--path-format=absolute', '--git-path', 'MERGE_HEAD'])).trimEnd()
    const parents = ['-p', base]
    if (existsSync(mergeHead)) {
      // Resolving MERGE_HEAD as a single revision loses every head after the first. Peel annotated tags too.
      for (const oid of readFileSync(mergeHead, 'utf8').trimEnd().split('\n')) {
        parents.push('-p', (await git(worktree, ['rev-parse', '--verify', '--end-of-options', `${oid}^{commit}`])).trim())
      }
    } else if (tree === baseTree && !waivers.length) return { repository, commit: base, tree, parent: base }
    const full = waivers.length ? `${message}\n${[...new Set(waivers)].map((w) => `Docs-Unchanged: ${w}`).join('\n')}` : message
    const commit = (await inside(['commit-tree', tree, ...parents, '-m', full])).trim()
    return { repository, commit, tree, parent: base }
  } finally {
    rmSync(scratch, { recursive: true, force: true })
  }
}

/** The exit status of a failed git call, whatever its message says. */
const code = (e: unknown) => (e instanceof GitError ? e.exitCode : undefined)

// A gitlink names a commit that can be absent from this repository. On a failed type lookup,
// only the exact tree entry can distinguish that case from an unreadable blob.
const entryArgs = (rev: string, path: string) => ['--literal-pathspecs', 'ls-tree', '--full-tree', '-z', '--end-of-options', rev, '--', path]
const gitlink = (oid: string, path: string) => `160000 commit ${oid}\t${path}\0`

/**
 * The content of `path` at `rev`, or undefined when that path (or rev) does not exist. Absent is told by git's own status:
 * `rev-parse --verify --quiet <rev>:<path>` exits 1 for a missing path or rev and 128 for a real failure (not a repository,
 * unreadable); the blob is then read by its id. A path that is not a file (a directory, `cat-file -t` is `tree`) is undefined, not an error.
 */
export async function readAt(repo: string, rev: string, path: string): Promise<string | undefined> {
  if (rev === '') return undefined // :path would read the mutable index instead of a revision.
  const oid = await verify(repo, `${rev}:${path}`)
  if (oid === undefined) return undefined
  try {
    if ((await git(repo, ['cat-file', '-t', oid])).trim() !== 'blob') return undefined
  } catch (error) {
    if (code(error) === 128 && (await git(repo, entryArgs(rev, path))) === gitlink(oid, path)) return undefined
    throw error
  }
  return git(repo, ['cat-file', 'blob', oid])
}

/**
 * `readAt` for many paths at one revision with one git process (`cat-file --batch`, fed `<rev>:<path>` lines). The output is
 * git's specified format: `<oid> <type> <size>\n`, the bytes and a newline, or `<name> missing\n`. Each result is the text of a
 * blob, or undefined for a path that is missing, is not a blob (a directory) or lies on a missing revision; a real failure
 * (not a repository) is a `GitError`. Read paths containing LF or ending in CR with `readAt`: git treats both LF and CRLF as line endings.
 * Route embedded NULs through the same argument validation as readAt; cat-file would silently truncate the request.
 */
export async function readManyAt(repo: string, rev: string, paths: string[]): Promise<(string | undefined)[]> {
  const out: (string | undefined)[] = paths.map(() => undefined)
  if (rev === '') return out
  const batched: { path: string; i: number }[] = []
  const batchableRev = !rev.includes('\n') && !rev.includes('\0')
  for (const [i, path] of paths.entries()) {
    if (!batchableRev || path.includes('\n') || path.endsWith('\r') || path.includes('\0')) out[i] = await readAt(repo, rev, path)
    else batched.push({ path, i })
  }
  if (batched.length === 0) return out
  const args = gitArgs(repo, ['cat-file', '--batch'])
  let stdout: Buffer
  try {
    const call = run('git', args, { env: environment({}), maxBuffer: Infinity, encoding: 'buffer' })
    // An error of git's stdin (EPIPE when git exits before it reads) is not the call's result: git's exit is, and a late error changes nothing.
    call.child.stdin?.on('error', () => {})
    call.child.stdin?.end(batched.map(({ path }) => `${rev}:${path}\n`).join(''))
    stdout = (await call).stdout
  } catch (error) {
    const e = error as { code?: number | string; killed?: boolean }
    throw failure({ error, args: ['cat-file', '--batch'], dir: repo, timeoutMs: undefined, exitCode: e.code, killed: e.killed })
  }
  let at = 0
  for (const { i } of batched) {
    const eol = stdout.indexOf(0x0a, at)
    if (eol < 0) throw new GitError(`git cat-file in ${repo} failed: the batch output ended early`, undefined, '', '')
    const fields = stdout.subarray(at, eol).toString('utf8').split(' ')
    at = eol + 1
    if (fields.length < 3 || fields[fields.length - 1] === 'missing') continue
    const size = Number(fields[fields.length - 1])
    if (!Number.isInteger(size)) throw new GitError(`git cat-file in ${repo} failed: unreadable batch header`, undefined, '', '')
    if (fields[fields.length - 2] === 'blob') out[i] = stdout.subarray(at, at + size).toString('utf8')
    at += size + 1
  }
  return out
}

/** `readAt`, blocking: for a synchronous interface. Like `readAt`, a path that is not a file (a directory) is undefined, not an error. */
export function readAtSync(repo: string, rev: string, path: string): string | undefined {
  if (rev === '') return undefined
  const oid = verifySync(repo, `${rev}:${path}`)
  if (oid === undefined) return undefined
  try {
    if (gitSync(repo, ['cat-file', '-t', oid]).trim() !== 'blob') return undefined
  } catch (error) {
    if (code(error) === 128 && gitSync(repo, entryArgs(rev, path)) === gitlink(oid, path)) return undefined
    throw error
  }
  return gitSync(repo, ['cat-file', 'blob', oid])
}

/** Every file of the tree at `rev` (`ls-tree -r -z --full-tree`, a format git specifies): mode, type (`blob`, or `commit` for a submodule), object id and path. */
export async function listTree(repo: string, rev: string): Promise<{ path: string; mode: string; type: string; oid: string }[]> {
  const out = await git(repo, ['ls-tree', '-r', '-z', '--full-tree', rev, '--'], {}, { maxBuffer: Infinity })
  return out
    .split('\0')
    .filter(Boolean)
    .map((entry) => {
      const tab = entry.indexOf('\t')
      const [mode, type, oid] = entry.slice(0, tab).split(' ')
      return { path: entry.slice(tab + 1), mode: mode!, type: type!, oid: oid! }
    })
}

/** Every ref under `prefix` (or every ref when omitted), via `for-each-ref` with a tab-delimited plumbing format. */
export async function listRefs(repo: string, prefix?: string): Promise<{ ref: string; oid: string }[]> {
  const out = await git(repo, ['for-each-ref', '--format=%(objectname)%09%(refname)', ...(prefix ? [prefix] : [])])
  return out
    .split('\n')
    .filter(Boolean)
    .map((line) => {
      const tab = line.indexOf('\t')
      return { oid: line.slice(0, tab), ref: line.slice(tab + 1) }
    })
}

/** The full object id `rev` names as a commit (or `tree`), or undefined when it names none: `rev-parse --verify --quiet` exits 1 for that, and any other failure is a GitError. */
export function resolve(repo: string, rev: string, kind: 'commit' | 'tree' = 'commit'): Promise<string | undefined> {
  return verify(repo, `${rev}^{${kind}}`)
}

async function verify(repo: string, spec: string): Promise<string | undefined> {
  try {
    return (await git(repo, ['rev-parse', '--verify', '--quiet', spec])).trim()
  } catch (e) {
    if (code(e) === 1) return undefined
    throw e
  }
}

function verifySync(repo: string, spec: string): string | undefined {
  try {
    return gitSync(repo, ['rev-parse', '--verify', '--quiet', spec]).trim()
  } catch (e) {
    if (code(e) === 1) return undefined
    throw e
  }
}

// Remove only the LF written by rev-parse: trailing whitespace may distinguish two sibling repositories.
const topPath = (output: string): string => realpathSync(output.endsWith('\n') ? output.slice(0, -1) : output)

/** The top directory of the repository or worktree holding `path`, with symlinks resolved. Not inside one is a GitError. */
export async function toplevel(path: string): Promise<string> {
  return topPath(await git(path, ['rev-parse', '--show-toplevel']))
}

/** `toplevel`, blocking: for a synchronous interface. */
export function toplevelSync(path: string): string {
  return topPath(gitSync(path, ['rev-parse', '--show-toplevel']))
}

/** Whether `a` is an ancestor of `b` (or the same commit): `merge-base --is-ancestor` exits 0 for yes and 1 for no; any other status (an unknown rev, not a repository) is a GitError. */
export async function isAncestor(repo: string, a: string, b: string): Promise<boolean> {
  try {
    await git(repo, ['merge-base', '--is-ancestor', a, b])
    return true
  } catch (e) {
    if (code(e) === 1) return false
    throw e
  }
}

/** `git merge-tree --write-tree` of `commit` into `tip`: the merged tree, or the files in conflict (exit 1); any other failure throws. */
export async function mergeTree(repo: string, tip: string, commit: string): Promise<{ tree: string } | { conflicts: string[] }> {
  try {
    const result = await git(repo, ['merge-tree', '--write-tree', '--name-only', '--no-messages', '-z', tip, commit])
    return { tree: result.split('\0', 1)[0]! }
  } catch (error) {
    // An invalid revision can also exit 1, but only a completed merge writes a tree id followed by NUL.
    if (error instanceof GitError && error.exitCode === 1 && error.stdout.indexOf('\0') > 0) {
      return { conflicts: error.stdout.split('\0').slice(1).filter(Boolean) }
    }
    throw error
  }
}

/**
 * Remove the worktree at `path` and its registration, locked or not, its directory present or not (`--force` twice). It never runs a
 * repository-wide `git worktree prune`: from a Sandbox that hides other worktrees, that would drop theirs.
 * Cleanup is best-effort. Never unlink the path after Git returns: it may no longer be our worktree.
 */
export async function removeWorktree(repository: string, path: string): Promise<void> {
  await git(repository, ['worktree', 'remove', '--force', '--force', path]).catch(() => undefined)
}
