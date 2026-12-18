/**
 * Running one check of `code.required-checks`: spawn `sh -c <run>` in a worktree with a minimal environment (through the Sandbox when one is
 * mounted), its output tails, the failure it gives and the Xvfb and Chrome processes it left running; and what the runs of one verify share
 * (the toolchain it records, the dependency order, the throwaway directory of an attempt).
 */
import { TextRetainer } from '@deepseek-ai/dsh-output-retention'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { isAbsolute, join, relative } from 'node:path'
import { maskValues, type Spawner } from '@system/attempt'
import { CLOCKS, isSetup } from '@system/work/contract'
import type { FailureFields } from '@system/work'
import { confine, type EnvBind, type SandboxGetter } from './confine.ts'
import { failingTests } from './junit.ts'
import { failureLine } from './reasons.ts'
import type { Check, CheckRun } from './checks.ts'
import type { RunFacts } from './check-plan.ts'

const TAIL = 16 * 1024

/** The first `node` on `path` that runs: where it is and its version (what a check's `node` is). */
export function nodeOn(path: string): { path: string; version: string } | undefined {
  for (const dir of path.split(':').filter(Boolean)) {
    const candidate = join(dir, 'node')
    if (candidate === process.execPath) return { path: candidate, version: process.version }
    try {
      return { path: candidate, version: execFileSync(candidate, ['--version'], { encoding: 'utf8' }).trim() }
    } catch {
      // Not here or not executable; try the next directory on PATH.
    }
  }
  return undefined
}

/** The pnpm a check's `pnpm` is on `path`, run as a check runs it (a throwaway HOME); undefined when it cannot be run. */
export function pnpmOn(path: string, home: string): string | undefined {
  const bin = path
    .split(':')
    .filter(Boolean)
    .map((dir) => join(dir, 'pnpm'))
    .find((candidate) => existsSync(candidate))
  if (!bin) return undefined
  try {
    return (
      execFileSync(bin, ['--version'], {
        encoding: 'utf8',
        timeout: CLOCKS.toolProbeBackstopMs,
        stdio: ['ignore', 'pipe', 'ignore'],
        env: { PATH: path, HOME: home, CI: '1', COREPACK_ENABLE_DOWNLOAD_PROMPT: '0' },
      }).trim() || undefined
    )
  } catch {
    return undefined
  }
}

/** Item nodever-1: the first `checkEnv` variable named `*_HOME` or `*_DIR` whose path does not exist, as `NAME=path`. */
export function missingEnvPath(env: Record<string, string>): string | undefined {
  const name = Object.keys(env).find((k) => /(_HOME|_DIR)$/.test(k) && !existsSync(env[k]!))
  return name ? `${name}=${env[name]}` : undefined
}

/** Item sbxenv-2: the first `checkWritable` name whose `checkEnv` value is not an absolute path that exists, as `NAME=value`. */
export function missingWritablePath(env: Record<string, string>, writable: readonly string[]): string | undefined {
  const name = writable.find((k) => !isAbsolute(env[k] ?? '') || !existsSync(env[k]!))
  return name ? `${name}=${env[name]}` : undefined
}

/** A display server or browser: what a check's own tests leak, and what then holds a Worker's pipes and profile. */
const LEAKED = /^(Xvfb|chrome|chromium|chrome-headless-shell)$/

/**
 * The Xvfb and Chrome processes a check left running: those of this user whose environment carries the check's own
 * throwaway HOME (children keep it, and a leaked process is reparented, so its ancestry is no help). Each is killed.
 * With `check`, only those whose environment also names that check (`SYSTEM_CHECK_NAME`): checks that run at once share the HOME.
 * `stopped` holds the pids a sweep of the same verify already killed: a killed process can still be in /proc while it exits,
 * so a later sweep (the last one, with no check) does not name it again.
 */
export function stopLeftovers(
  home: string,
  check?: string,
  stopped: Set<number> = new Set(),
  kill: (pid: number) => void = (pid) => process.kill(pid, 'SIGKILL'),
): string[] {
  const found: string[] = []
  for (const entry of readdirSync('/proc')) {
    if (!/^\d+$/.test(entry) || stopped.has(Number(entry))) continue
    try {
      const name = readFileSync(`/proc/${entry}/comm`, 'utf8').trim()
      if (!LEAKED.test(name)) continue
      const environ = readFileSync(`/proc/${entry}/environ`, 'utf8').split('\0')
      if (!environ.includes(`HOME=${home}`) || (check !== undefined && !environ.includes(`SYSTEM_CHECK_NAME=${check}`))) continue
      kill(Number(entry))
      stopped.add(Number(entry))
      found.push(`${name} pid ${entry}`)
    } catch {
      // Gone already, another user's, or no /proc (not Linux): nothing to name.
    }
  }
  return found
}

/** The throwaway directory (and HOME) of one verify attempt: its name carries the attempt ID, so a later Host can tell whether the run is gone. */
export const scratchOf = (attemptId: string): string => join(tmpdir(), `system-checks-${attemptId.replace(/[^A-Za-z0-9-]/g, '-')}`)

/** Whether any process of this user has `home` as its HOME: what a check, and whatever it started, still running looks like. */
export function anyWithHome(home: string): boolean {
  for (const entry of readdirSync('/proc')) {
    if (!/^\d+$/.test(entry)) continue
    try {
      if (readFileSync(`/proc/${entry}/environ`, 'utf8').split('\0').includes(`HOME=${home}`)) return true
    } catch {
      // Gone already or another user's.
    }
  }
  return false
}

/**
 * Item chk-par-2: run `list` at most `width` at a time (make's `-j`; GitHub Actions' `needs`): a check starts once every setup
 * check (`setup: true`) before it in the list has finished, passed or not, and of the ready ones the first in the list starts
 * first. Width 1 is one after another in list order. A throw starts nothing more. One settled result per check, in list order,
 * whatever order the checks finish in.
 */
export function inDependencyOrder<C extends { name: string; setup?: boolean | undefined }, T>(
  list: readonly C[],
  width: number,
  run: (check: C) => Promise<T>,
): Promise<PromiseSettledResult<T>>[] {
  const results = list.map(() => Promise.withResolvers<T>())
  const started = list.map(() => false)
  const finished = list.map(() => false)
  let running = 0
  let thrown: { error: unknown } | undefined
  const ready = (i: number): boolean => list.slice(0, i).every((check, j) => finished[j] || !isSetup(check))
  const pump = (): void => {
    for (let i = 0; i < list.length && (thrown || running < width); i++) {
      if (started[i]) continue
      if (thrown) {
        started[i] = true
        results[i]!.reject(thrown.error)
        continue
      }
      if (!ready(i)) continue
      started[i] = true
      running++
      void run(list[i]!)
        .then(
          (value) => results[i]!.resolve(value),
          (error: unknown) => {
            thrown ??= { error }
            results[i]!.reject(error)
          },
        )
        .finally(() => {
          finished[i] = true
          running--
          pump()
        })
    }
  }
  pump()
  return results.map(({ promise }) =>
    promise.then(
      (value): PromiseSettledResult<T> => ({ status: 'fulfilled', value }),
      (reason: unknown): PromiseSettledResult<T> => ({ status: 'rejected', reason }),
    ),
  )
}

/** The last TAIL bytes of a check's output, cut on a character boundary (never inside a surrogate pair). */
export const outputTail = (text: string) => {
  const retainer = new TextRetainer({ kind: 'tail', maxBytes: TAIL })
  retainer.push(text)
  return retainer.finish().text
}

/**
 * The signature of a run's output (i-38, i-140): the SHA-256 of the last 20 lines of its stdout and the last 20 lines of its stderr, each on its
 * own (an empty stream adds nothing; a trailing newline costs no line), with the run's own directories removed (literal split and join, longest
 * first). Digits are kept, so a count (`# fail 3`, `# fail 5`) tells runs apart. It is only compared for equality with another run's, never read,
 * so a difference it wrongly finds only downgrades a verdict from `base-broken` to `load`.
 */
export function outputSignature(streams: { stdout: string; stderr: string }, dirs: readonly string[]): string {
  const tail = (text: string): string => {
    const lines = text.replace(/\n+$/, '').split('\n').slice(-20)
    return text.length ? lines.join('\n') : ''
  }
  let text = JSON.stringify([tail(streams.stdout), tail(streams.stderr)])
  for (const dir of [...dirs].sort((a, b) => b.length - a.length)) if (dir) text = text.split(JSON.stringify(dir).slice(1, -1)).join('')
  return createHash('sha256').update(text).digest('hex')
}

/** What one check run needs from its verify: where it runs, what it sees, and how its reuse key is made. */
export interface CheckRunDeps {
  spawner: Spawner
  now: () => number
  sandbox?: SandboxGetter | undefined
  /** The verifiers row's `checkEnv` and its variable names. */
  givenEnv: Record<string, string>
  extra: string[]
  /** Item sbxenv-5: the binds `requiredChecks` resolved before the checkout, bound as given. */
  binds?: EnvBind[] | undefined
  /** `SYSTEM_CHECK_BASE`: the commit the change is compared with. */
  checkBase: string
  /** PATH of the check, with the repository's Node first; the verify attempt's throwaway directory. */
  path: string
  scratch: string
  node: { path: string; version: string } | undefined
  pnpmVersion: string | undefined
  /** The pids this verify's leftovers sweeps already killed. */
  stopped: Set<number>
  /** The reuse key of a check on a commit (the reuse index's `keyOf` at this verify's base). */
  keyOf: (check: Check, commit: string) => Promise<string>
  /** i-147: an abort that stops the check's process as its own backstop does (an Attempt's cancel or limit); it is not a time-out of the check. */
  signal?: AbortSignal | undefined
  /** i-156: called while the check's stdout or stderr grows (read every `CLOCKS.setupOutputPollMs`): a setup that prints is not a stall. */
  activity?: (() => void) | undefined
}

/**
 * How a check runs: `timeout -s INT -k <kill> <limit> /bin/sh -c <run>` (`$1` kill, `$2` limit, `$3` run). `timeout` returns when its own child
 * dies, but a wrapper (`spawnSync`, `corepack pnpm`, `uv run`) dies at the interrupt while the test runner it started goes on printing its
 * summary, and under the Sandbox's pid namespace the end of this shell would kill that runner at once. So the check's stdout goes through a
 * fifo to a `cat`, which sees end of file only when every process holding the check's stdout has exited: after `timeout` returns, the shell
 * waits for that `cat`, at most `<kill>` seconds (the timer is `timeout` itself, not a sleep), and then kills what is left (the check's
 * process group). A check that did not time out has its group killed first, as the end of the namespace did, so nothing is waited for.
 * An abort (the Attempt's stop) reaches the shell as SIGTERM: it passes an interrupt to `timeout`, which is in a group of its own, and waits for it
 * as it does for the limit. The shell exits with `timeout`'s status. The fifo lies in a directory `mktemp` made in HOME: every run's shell has the same pid under the
 * Sandbox's pid namespace and the checks alongside share one HOME, so no name made of the pid is its own. The directory is removed when the shell
 * ends, also by a signal; a leftover of a killed shell is under a name no later run takes.
 */
const SUPERVISE = `t=$(mktemp -d "$HOME/.system-check.XXXXXX") || exit 125
trap 'rm -rf "$t"' EXIT
trap 'exit 143' HUP INT TERM
d="$t/out"
mkfifo "$d" || exit 125
exec 3>&1
cat <"$d" >&3 &
f=$!
timeout -s INT -k "$1" "$2" /bin/sh -c "$3" >"$d" 3>&- &
p=$!
trap 'kill -s INT "$p" 2>/dev/null' HUP INT TERM
wait "$p"
rc=$?
while kill -0 "$p" 2>/dev/null; do
  wait "$p"
  rc=$?
done
trap 'exit 143' HUP INT TERM
rm -f "$d"
if [ "$rc" != 124 ]; then
  kill -s KILL -- "-$p" 2>/dev/null
fi
{
  timeout "$1" tail -f /dev/null
  kill -s KILL -- "-$p" 2>/dev/null
  kill -s KILL "$f" 2>/dev/null
} >/dev/null 2>&1 3>&- &
k=$!
wait "$f"
kill "$k" 2>/dev/null
kill -s KILL -- "-$p" 2>/dev/null
exit "$rc"
`

/** The first failing test of a check's JUnit report as `<file> "<test>"` (a crashed file: the file), with the count; undefined when there is no usable report. Never throws. */
function readReport(path: string, cwd: string): { count: number; test: string; message: string } | undefined {
  try {
    const failing = failingTests(readFileSync(path, 'utf8'))
    if (!failing) return undefined
    const { file, test, message } = failing.first
    const shown = isAbsolute(file) ? relative(cwd, file) : file
    return { count: failing.count, test: test === undefined ? shown : `${shown} "${test}"`, message }
  } catch {
    return undefined
  }
}

/** One check on one commit's worktree: the change and the base run it the same way, so "fails" means the same on both. */
export async function runCheck(
  deps: CheckRunDeps,
  check: Check,
  cwd: string,
  commit: string,
  home: string,
  alongside: boolean,
): Promise<{ run: CheckRun; tails: { stdout: string; stderr: string }; facts: RunFacts; failed?: string; fields?: FailureFields }> {
  const { spawner, now, sandbox, givenEnv, extra, binds, checkBase, path, scratch, node, pnpmVersion, stopped } = deps
  const started = now()
  // Item i-42: where the check may write its JUnit report: inside its own HOME (the one place the Sandbox lets it write), under its own name, emptied
  // before every run so a re-run never reads the last run's file; the base run has a HOME of its own.
  const reportDir = join(home, '.system-check-reports')
  // Named tests include the file and the whole title. Keep the scratch filename within NAME_MAX, not the evidence.
  const stem = /^[A-Za-z0-9-]{1,251}$/.test(check.name) ? check.name : `_${createHash('sha256').update(check.name).digest('hex')}`
  const report = join(reportDir, `${stem}.xml`)
  mkdirSync(reportDir, { recursive: true })
  rmSync(report, { force: true })
  const key = isSetup(check) ? undefined : await deps.keyOf(check, commit)
  // `timeout` interrupts the whole group first, so a test runner says what it was running; the abort is the backstop.
  const backstop = AbortSignal.timeout(check.timeoutSeconds * 1000 + CLOCKS.checkBackstopMs)
  const env = {
    ...Object.fromEntries(Object.keys(process.env).map((k) => [k, undefined])),
    ...givenEnv,
    SYSTEM_CHECK_BASE: checkBase,
    SYSTEM_CHECK_NAME: check.name,
    LANG: process.env.LANG,
    PATH: path,
    HOME: home,
    SYSTEM_CHECK_REPORT: report,
    CI: '1',
  }
  const argv = ['/bin/sh', '-c', SUPERVISE, 'system-check', String(CLOCKS.checkKillAfterMs / 1000), String(check.timeoutSeconds), check.run]
  const spawned = spawner.spawn({
    argv: sandbox ? await confine(sandbox, argv, { scratch, cwd, env, binds }) : argv,
    cwd,
    signal: deps.signal ? AbortSignal.any([backstop, deps.signal]) : backstop,
    graceMs: CLOCKS.checkGraceMs,
    env,
  })
  let seen = 0
  const watcher = deps.activity
    ? setInterval(() => {
        const size = spawned.stdout().length + spawned.stderr().length
        if (size > seen) deps.activity?.()
        seen = size
      }, CLOCKS.setupOutputPollMs)
    : undefined
  const outcome = await spawned.done.finally(() => clearInterval(watcher))
  const leftovers = stopLeftovers(home, alongside ? check.name : undefined, stopped)
  const run = {
    name: check.name,
    run: check.run,
    commit,
    exitCode: outcome.exitCode,
    signal: outcome.signal,
    timedOut: backstop.aborted || outcome.exitCode === 124,
    durationMs: Math.max(0, Math.round(now() - started)),
    ...(key ? { key } : {}),
    ...(leftovers.length ? { leftovers } : {}),
    ...(extra.length ? { checkEnv: extra } : {}),
    // Item sbxenv-3 (N-1): `checkWritable` is not written yet: the release before has a strict `check-run@1` schema. The release after this one writes it
    // (the sorted names, absent when none); the reuse key already holds them.
    ...(node ? { nodeVersion: node.version, nodePath: node.path } : {}),
    ...(pnpmVersion ? { pnpmVersion } : {}),
  }
  let failure: string | undefined
  let fields: FailureFields | undefined
  if (run.timedOut) {
    failure = `${check.name} (timed out after ${check.timeoutSeconds} s)`
    fields = { kind: 'check', check: check.name, cause: 'timeout' }
  } else if (run.exitCode !== 0) {
    const line = failureLine(
      check.name,
      run.exitCode,
      run.signal,
      { stderr: spawned.stderr(), stdout: spawned.stdout() },
      Object.values(givenEnv).filter((v): v is string => typeof v === 'string'),
    )
    failure = line.reason
    fields = { kind: 'check', check: check.name }
    const named = readReport(report, cwd)
    if (named) {
      const secrets = Object.values(givenEnv).filter((v): v is string => typeof v === 'string')
      const more = named.count > 1 ? ` (and ${named.count - 1} more)` : ''
      const message = named.message.split('\n')[0]!.replace(/\s+/g, ' ').trim()
      failure = maskValues(`${check.name}: ${named.test}${message ? `: ${message}` : ''}${more}`, secrets)
      fields = { kind: 'check', check: check.name, test: maskValues(named.test, secrets) }
    }
  } else if (leftovers.length) {
    failure = `${check.name} (left running: ${leftovers.join(', ')})`
    fields = { kind: 'check', check: check.name, cause: 'leftovers' }
  }
  // Item i-133: the tails are stored by the caller as `check-output@1` blobs, beside the `check-run@2` that names them.
  const tails = { stdout: outputTail(spawned.stdout()), stderr: outputTail(spawned.stderr()) }
  // Kept in memory only.
  const facts = {
    exitCode: run.exitCode,
    signal: run.signal ?? null,
    timedOut: run.timedOut,
    signature: outputSignature({ stdout: spawned.stdout(), stderr: spawned.stderr() }, [cwd, home, scratch]),
  }
  return { run, tails, facts, ...(failure ? { failed: failure, fields } : {}) }
}
