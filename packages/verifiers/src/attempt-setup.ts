/**
 * `attemptSetup` (Item i-135, RES-0054 option 1): run a worktree's setup checks from the Work's pinned criteria (ADR-0052)
 * before a Worker starts, as a verify runs them first: each through `runCheck`, in file order, one after another, in a throwaway HOME under its
 * own scratch directory (removed after). A setup check reads neither `paths` nor `on`. No Artifact is stored; the checks' `checkWritable` binds
 * belong to the check's own process, never to the Attempt's Sandbox.
 */
import { mkdtempSync, rmSync } from 'node:fs'
import { dirname, join } from 'node:path'
import type { Artifacts } from '@system/artifacts/contract'
import type { Spawner } from '@system/attempt'
import { readAt } from '@system/git'
import { CHECKS_FILE, approvedOf, isSetup, parseChecksFile, storedConfig, withSetup } from '@system/work/contract'
import type { FailureFields, WorkerRequest } from '@system/work'
import type { SandboxGetter } from './confine.ts'
import { bindsOf, checkEnvOf, checkRunDeps, checksForAttempt } from './checks.ts'
import { runCheck } from './check-run.ts'

export interface AttemptSetupDeps {
  artifacts?: Artifacts
  spawner: Spawner
  now?: (() => number) | undefined
  checkEnv?: Record<string, string> | undefined
  checkWritable?: string[] | undefined
  sandbox?: SandboxGetter | undefined
}

export type AttemptSetupResult = { ran: string[]; config?: string } | { failed: { check: string; reason: string; fields: FailureFields } }

export type AttemptSetup = (
  worktree: string,
  options: {
    base: { repository: string; commit: string }
    verificationCriteria?: WorkerRequest['verificationCriteria']
    linked?: boolean
    signal?: AbortSignal | undefined
    activity?: (() => void) | undefined
  },
) => Promise<AttemptSetupResult>

// Only a Workflow without a required-checks pin uses the current approval or (N-1, removed in release N+1) the base file, not a carried change.
async function unpinnedChecks({ repository, commit }: { repository: string; commit: string }) {
  const stored = await storedConfig(repository)
  if (stored) return approvedOf(stored, repository).config.checks
  const text = await readAt(repository, commit, CHECKS_FILE)
  if (text === undefined) return []
  const parsed = parseChecksFile(text)
  if ('problem' in parsed) throw new Error(parsed.problem)
  return parsed.checks
}

export function attemptSetup({ artifacts, spawner, now = Date.now, checkEnv = {}, checkWritable = [], sandbox }: AttemptSetupDeps): AttemptSetup {
  const { givenEnv, extra } = checkEnvOf(checkEnv, checkWritable)
  const fail = (check: string, reason: string): AttemptSetupResult => ({ failed: { check, reason, fields: { kind: 'check', check } } })
  return async (worktree, { base, verificationCriteria, linked, signal, activity }) => {
    const result: AttemptSetupResult = { ran: [] }
    let setup
    try {
      const ids = verificationCriteria?.filter((pin) => pin.capability === 'code.required-checks').map((pin) => pin.criteria)
      let pinned
      if (ids?.length) {
        if (!artifacts) throw new Error('the Artifact store is required for pinned setup checks')
        pinned = checksForAttempt(artifacts, base.repository, ids)
        result.config = pinned.config
      }
      if (linked) return result
      setup = withSetup(pinned?.checks ?? (await unpinnedChecks(base))).filter(isSetup)
    } catch (error) {
      return fail(CHECKS_FILE, (error as Error).message)
    }
    if (!setup.length) return result
    const bindings = bindsOf(givenEnv, checkWritable, sandbox)
    if ('error' in bindings) return fail(CHECKS_FILE, bindings.error)
    // The scratch (HOME) lies in the Attempt's own directory, the Sandbox's writable root, which holds the worktree: a root elsewhere would leave the worktree unbound.
    const root = dirname(worktree)
    const stopped = new Set<number>()
    let scratch: string | undefined
    let current = CHECKS_FILE
    try {
      scratch = mkdtempSync(join(root, 'system-setup-'))
      let deps
      try {
        deps = checkRunDeps({
          spawner,
          now,
          sandbox,
          givenEnv,
          extra,
          bound: bindings.bound,
          checkBase: '',
          worktree,
          scratch,
          stopped,
          keyOf: async () => '',
        })
      } catch (error) {
        return fail(CHECKS_FILE, (error as Error).message)
      }
      deps = { ...deps, scratch: root, signal, activity }
      for (const check of setup) {
        if (signal?.aborted) return fail(check.name, `${check.name} (stopped)`)
        current = check.name
        const out = await runCheck(deps, check, worktree, '', scratch, false)
        // A stop (cancel, time limit, stall) ended the check's process: the result is the stop, not the check's exit.
        if (signal?.aborted) return fail(check.name, `${check.name} (stopped)`)
        if (out.failed) return { failed: { check: check.name, reason: out.failed, fields: out.fields ?? { kind: 'check', check: check.name } } }
        result.ran.push(check.name)
      }
      return result
    } catch (error) {
      // An error thrown while a check starts (scratch, sandbox refusal, spawn) is a setup failure; a stop stays a stop.
      return fail(current, signal?.aborted ? `${current} (stopped)` : (error as Error).message)
    } finally {
      if (scratch) rmSync(scratch, { recursive: true, force: true })
    }
  }
}
