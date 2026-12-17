/**
 * `system bootstrap check --repo <path>` (Item bs-2): whether a repository is ready for System, read from git, and from the Host's store when the repository has a
 * config there (ADR-0052 decision 7: its `checks` and `guard` items read the store, and `.system/` is not read). It needs no Host (without one every repository is read from git) and writes nothing, not even to the working tree; the one thing it runs, `scripts/docs.py check`,
 * runs in a temporary worktree of dev.
 */
import { spawn } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Command } from 'commander'
import { addWorktree, git, readAt, removeWorktree, resolve, toplevel } from '@system/git'
import { branchRef, CHECKS_FILE, CLOCKS, parseChecksFile, repositoryConfig, settingsOf, withSetup, type RepoConfigFile } from '@system/work/contract'

interface BootstrapResult {
  name: string
  /** Absent when the item passes. */
  problem?: string
}

/** A glob that reaches only documentation: `*.md` (any depth) and `docs/**`. */
const DOCS_ONLY = /^(?:docs\/.*|(?:\*\*\/)?[^/]*\.md)$/

const message = (error: unknown): string => (error as Error).message

/** Run every check on the repository that contains `path`, in the order of the items. */
export async function bootstrapCheck(
  path: string,
  options: {
    docsBackstopMs?: number
    /** The repository's config in the Host's store (undefined: it has none, or there is no Host to ask); the CLI asks the Host. */
    stored?: (top: string) => Promise<RepoConfigFile | undefined>
  } = {},
): Promise<BootstrapResult[]> {
  const top = await toplevel(path)
  const results: BootstrapResult[] = []
  const item = async (name: string, check: () => Promise<string | undefined>): Promise<string | undefined> => {
    const problem = await check().catch((error: unknown) => {
      if (error instanceof Interrupted) {
        error.results = results
        throw error
      }
      return message(error)
    })
    results.push(problem === undefined ? { name } : { name, problem })
    return problem
  }

  const stored = await options.stored?.(top)
  const { integrationBranch, remote } = stored ? settingsOf(stored) : await repositoryConfig(top)
  await item('origin', async () => {
    const url = (await git(top, ['remote', 'get-url', remote]).catch(() => '')).trim()
    // ADR-0043: any git host will do; a remote off GitHub is published over git alone.
    return url ? undefined : `the repository has no remote named ${remote}`
  })

  // Read as `status` reads: the remote's integration branch (origin/dev by default), else the local one.
  const ref = await branchRef(top, integrationBranch, remote)
  await item('dev', async () => (ref ? undefined : `no ${integrationBranch} branch and no ${remote}/${integrationBranch}`))
  const show = async (file: string): Promise<string | undefined> => (ref ? readAt(top, ref, file) : undefined)
  const missing = (file: string): string =>
    ref ? `no ${file} on ${ref.replace(/^refs\/(heads|remotes)\//, '')}` : `no ${integrationBranch} branch to read it from`

  let checks: RepoConfigFile['checks'] | undefined
  await item('checks', async () => {
    if (stored) {
      checks = stored.checks
      return undefined
    }
    // N-1: a repository with no row in the store is read from its file; release N+1 removes this path (ADR-0052 decision 9).
    const text = await show(CHECKS_FILE)
    if (text === undefined) return missing(CHECKS_FILE)
    const parsed = parseChecksFile(text)
    if ('problem' in parsed) return `${CHECKS_FILE} is invalid: ${parsed.problem}`
    checks = parsed.checks
    return undefined
  })

  await item('guard', async () => {
    if (!checks) return `no valid ${CHECKS_FILE} to judge`
    return withSetup(checks).some((c) => !c.setup && (!c.paths || c.paths.some((glob) => !glob.startsWith('!') && !DOCS_ONLY.test(glob))))
      ? undefined
      : 'no non-setup check includes a path beyond documentation; exclusions do not select files'
  })

  // N-1: DNA still keeps its docs checker at tools/docs.py (the layout before a4b63077 moved System's own to scripts/). Remove this fallback in the first System release made after DNA's tools/ has moved to scripts/ (DNA has no Item for that move yet; look for it in DNA's STATUS.md before each release).
  let script: string | undefined
  for (const file of ref ? ['scripts/docs.py', 'tools/docs.py'] : []) {
    if ((await readAt(top, ref!, file)) !== undefined) {
      script = file
      break
    }
  }
  await item('docs', async () => (script ? docsCheck(top, ref!, script, options.docsBackstopMs ?? CLOCKS.docsCheckBackstopMs) : undefined))
  return results
}

/** The command was sent SIGINT or SIGTERM while the docs check ran; `results` are the items finished before it. */
export class Interrupted extends Error {
  results: BootstrapResult[] = []
  signal: NodeJS.Signals
  constructor(signal: NodeJS.Signals) {
    super(`interrupted by ${signal}`)
    this.signal = signal
  }
}

/** `python3 <script> check` (the repository's `docs.py`) in a temporary worktree of `ref`; the problem is the end of its output. */
async function docsCheck(top: string, ref: string, script: string, backstopMs: number): Promise<string | undefined> {
  const scratch = mkdtempSync(join(tmpdir(), 'system-bootstrap-'))
  const worktree = join(scratch, 'tree')
  let interrupted: NodeJS.Signals | undefined
  let group: number | undefined
  const endGroup = (): void => {
    if (group === undefined) return
    try {
      process.kill(-group, 'SIGKILL')
    } catch {
      // The group is already gone.
    }
  }
  const onSignal = (signal: NodeJS.Signals): void => {
    interrupted ??= signal
    endGroup()
  }
  const signals = ['SIGINT', 'SIGTERM'] as const
  for (const signal of signals) process.on(signal, onSignal)
  try {
    const commit = await resolve(top, ref)
    if (!commit) throw new Error(`${ref} names no commit`)
    await addWorktree(top, worktree, commit)
    if (interrupted) throw new Interrupted(interrupted)
    const outcome = await runDocs(script, worktree, backstopMs, (pid) => {
      group = pid
      if (interrupted) endGroup()
    })
    if (interrupted) throw new Interrupted(interrupted)
    if (outcome.error) throw outcome.error
    if (outcome.timedOut) return `python3 ${script} check took longer than ${backstopMs / 1000} s`
    if (outcome.code === 0) return undefined
    const tail = outcome.tail.trim().split('\n').slice(-8).join(' | ')
    return `python3 ${script} check failed${tail ? `: ${tail}` : `: exited with ${outcome.code ?? outcome.signal}`}`
  } catch (error) {
    if (interrupted) throw new Interrupted(interrupted)
    const e = error as NodeJS.ErrnoException
    if (e.code === 'ENOENT' && e.syscall?.startsWith('spawn')) return 'python3 is not installed'
    throw error
  } finally {
    endGroup()
    // The handlers stay until the cleanup is done: a second signal must not end Node halfway through it.
    await removeWorktree(top, worktree)
    rmSync(scratch, { recursive: true, force: true })
    for (const signal of signals) process.off(signal, onSignal)
  }
}

/** What is kept of one output stream: its last lines, however much it prints. */
const TAIL_LINES = 8
function keepTail(kept: string, chunk: string): string {
  const tail = (kept + chunk)
    .split('\n')
    .slice(-(TAIL_LINES + 1))
    .join('\n')
  // One endless line must not grow the tail without end either; the end of it is what matters.
  return tail.length > 65536 ? tail.slice(-65536) : tail
}

interface DocsOutcome {
  code: number | null
  signal: NodeJS.Signals | null
  timedOut: boolean
  tail: string
  error?: Error
}

/**
 * `python3 <script> check` in its own process group (`onStart` gets the group id so the caller can end it on a signal); the backstop and the
 * script's own exit end the whole group too, so nothing it started outlives the check. Only the tail of its output is held.
 */
function runDocs(script: string, cwd: string, backstopMs: number, onStart: (pid: number) => void): Promise<DocsOutcome> {
  return new Promise((resolveRun) => {
    const child = spawn('python3', [script, 'check'], {
      cwd,
      detached: true,
      stdio: ['ignore', 'pipe', 'pipe'],
      env: { PATH: process.env.PATH ?? '/usr/bin:/bin', HOME: process.env.HOME ?? '/' },
    })
    let out = ''
    let err = ''
    let timedOut = false
    let settled = false
    const endGroup = (): void => {
      if (child.pid === undefined) return
      try {
        process.kill(-child.pid, 'SIGKILL')
      } catch {
        // Already gone.
      }
    }
    const timer = setTimeout(() => {
      timedOut = true
      endGroup()
    }, backstopMs)
    const finish = (outcome: Pick<DocsOutcome, 'code' | 'signal' | 'error'>): void => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      endGroup()
      child.stdout.destroy()
      child.stderr.destroy()
      resolveRun({ ...outcome, timedOut, tail: `${out}\n${err}` })
    }
    child.stdout.setEncoding('utf8').on('data', (chunk: string) => (out = keepTail(out, chunk)))
    child.stderr.setEncoding('utf8').on('data', (chunk: string) => (err = keepTail(err, chunk)))
    child.on('error', (error) => finish({ code: null, signal: null, error }))
    // 'close' (all output read) when the script ended by itself; the group is ended at once if something it started holds the pipes open.
    child.on('exit', (code, signal) => {
      endGroup()
      child.on('close', () => finish({ code, signal }))
      setTimeout(() => finish({ code, signal }), CLOCKS.docsPipeGraceMs).unref()
    })
    if (child.pid !== undefined) onStart(child.pid)
  })
}

/** One line per item: `name: ok` or `name: fail: reason`. */
export function formatBootstrap(results: BootstrapResult[]): string {
  return results.map((r) => `${r.name}: ${r.problem === undefined ? 'ok' : `fail: ${r.problem.replace(/\s*\n\s*/g, ' ')}`}\n`).join('')
}

/** `system bootstrap ...`: the exit code is 1 when any item fails. */
export async function bootstrapMain(
  args: string[],
  out: (text: string) => void,
  bootstrapOptions: { stored?: (top: string) => Promise<RepoConfigFile | undefined> } = {},
): Promise<number> {
  let run: (() => Promise<number>) | undefined
  const program = new Command('system').exitOverride()
  const bootstrap = program.command('bootstrap').description('check that a repository is ready for System')
  bootstrap
    .command('check')
    .description('read-only: origin remote, dev branch, checks file, false-green guard, Item files, docs check; one line per item, non-zero exit if any fails')
    .option('--repo <path>', 'a git repository', '.')
    .action((options: { repo: string }) => {
      const stored = bootstrapOptions.stored
      run = async () => {
        const results = await bootstrapCheck(options.repo, { ...(stored ? { stored } : {}) }).catch((error: unknown) => {
          if (!(error instanceof Interrupted)) throw error
          out(formatBootstrap(error.results))
          return error.signal
        })
        if (typeof results === 'string') return results === 'SIGINT' ? 130 : 143
        out(formatBootstrap(results))
        return results.every((r) => r.problem === undefined) ? 0 : 1
      }
    })
  bootstrap
    .command('plan')
    .description(
      "read-only: print the file plan, the check results, a draft .system/checks.yaml from the repository's workflows and the commands to run; writes nothing",
    )
    .option('--repo <path>', 'a git repository', '.')
    .action((options: { repo: string }) => {
      run = async () => {
        const { bootstrapPlan } = await import('./bootstrap-plan.ts')
        out((await bootstrapPlan(options.repo)).text)
        return 0
      }
    })
  program.parse(args, { from: 'user' })
  return run ? run() : 0
}
