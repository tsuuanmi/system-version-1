/**
 * `system checks preflight` (ADR-0027 decision 4): run, in a working directory and with no Host, the checks of its `.system/checks.yaml` marked
 * `preflight: true` that their `paths` select for the files changed against a base. The selection is the checks step's own (`checkSelected`);
 * nothing here is a Verdict or is recorded.
 */
import { spawn } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { git } from '@system/git'
import { CHECKS_FILE, CHECKS_FILE_KEYS, branchRef, checkSelected, parseChecksFile, repositoryConfig } from '@system/work/contract'

/** The files that differ from `base`, as paths from the repository's top: committed, staged and unstaged changes, and untracked files (not ignored ones). */
async function changedFiles(top: string, base: string): Promise<string[]> {
  const split = (text: string): string[] => text.split('\0').filter(Boolean)
  const tracked = split(await git(top, ['diff', '--name-only', '-z', '--no-renames', base, '--']))
  const untracked = split(await git(top, ['ls-files', '-z', '--others', '--exclude-standard']))
  return [...new Set([...tracked, ...untracked])].sort()
}

/** One check, run as `sh -c <run>` in `top`; resolves its exit code (null: killed by a signal or the backstop). */
function runOne(run: string, top: string, base: string, timeoutSeconds: number): Promise<number | null> {
  return new Promise((resolve) => {
    const child = spawn('sh', ['-c', run], { cwd: top, stdio: ['ignore', 'inherit', 'inherit'], env: { ...process.env, SYSTEM_CHECK_BASE: base } })
    // The check's own backstop from the file, not a budget: a stall is judged by it alone.
    const timer = setTimeout(() => child.kill('SIGKILL'), timeoutSeconds * 1000)
    child.on('error', () => resolve(null))
    child.on('close', (code) => {
      clearTimeout(timer)
      resolve(code)
    })
  })
}

/**
 * The checks text and where it came from (ADR-0052 decision 6): the file `SYSTEM_CHECKS` names (the Attempt's pinned config, a `repo-config@1` as JSON), else
 * the approved config of the repository in the Host's store (`stored`, which answers undefined without a Host or a row), else `.system/checks.yaml` of the checkout (N-1: release N+1 removes it).
 */
async function checksText(top: string, env: NodeJS.ProcessEnv, stored: Stored | undefined): Promise<{ text: string; from: string }> {
  const keep = (config: Record<string, unknown>) =>
    JSON.stringify(Object.fromEntries(CHECKS_FILE_KEYS.filter((key) => key in config).map((key) => [key, config[key]])))
  if (env.SYSTEM_CHECKS) return { text: keep(JSON.parse(readFileSync(env.SYSTEM_CHECKS, 'utf8')) as Record<string, unknown>), from: 'SYSTEM_CHECKS' }
  const config = await stored?.(top)
  if (config) return { text: keep(config), from: "the Host's approved config" }
  return { text: readFileSync(join(top, CHECKS_FILE), 'utf8'), from: CHECKS_FILE }
}

/** The approved config of the repository at `top` in the Host's store, if a Host answers and the repository has an approved version. */
export type Stored = (top: string) => Promise<Record<string, unknown> | undefined>

/** Run the Preflight checks that the change against `base` (default: the integration branch of the repository) selects; 0 only when all pass. */
export async function preflight(
  cwd: string,
  base: string | undefined,
  out: (text: string) => void,
  stored?: Stored,
  env: NodeJS.ProcessEnv = process.env,
): Promise<number> {
  const top = (await git(cwd, ['rev-parse', '--show-toplevel'])).trim()
  const config = await repositoryConfig(top)
  const ref = base ?? (await branchRef(top, config.integrationBranch, config.remote))
  if (ref === undefined) throw new Error(`no base: ${config.integrationBranch} does not exist here; give --base <ref>`)
  const commit = (await git(top, ['rev-parse', '--verify', `${ref}^{commit}`])).trim()
  const source = await checksText(top, env, stored)
  const parsed = parseChecksFile(source.text)
  if ('problem' in parsed) throw new Error(`${source.from}: ${parsed.problem}`)
  const marked = parsed.checks.filter((check) => check.preflight)
  if (marked.length === 0) {
    out(`no check of ${source.from} is a Preflight check (preflight: true)\n`)
    return 0
  }
  const touched = await changedFiles(top, commit)
  const chosen = marked.filter((check) => checkSelected(check, touched))
  if (chosen.length === 0) {
    out(`no Preflight check is selected by the ${touched.length} file(s) changed against ${ref}\n`)
    return 0
  }
  let failed = 0
  for (const check of chosen) {
    const started = Date.now()
    const code = await runOne(check.run, top, commit, check.timeoutSeconds)
    if (code !== 0) failed += 1
    out(`${check.name}: ${code === 0 ? 'ok' : code === null ? 'fail (killed)' : `fail (exit ${code})`} ${((Date.now() - started) / 1000).toFixed(1)} s\n`)
  }
  return failed === 0 ? 0 : 1
}
