/**
 * `attemptSetup` (Item i-135, RES-0054 option 1): run a worktree's setup checks (the approved config of a repository in the Host's store, ADR-0052; else `.system/checks.yaml` at the Attempt's base commit, the checks `isSetup` selects after `withSetup`)
 * before a Worker starts, as a verify runs them first: each through `runCheck`, in file order, one after another, in a throwaway HOME under its
 * own scratch directory (removed after). A setup check reads neither `paths` nor `on`. No Artifact is stored; the checks' `checkWritable` binds
 * belong to the check's own process, never to the Attempt's Sandbox.
 */
import { mkdtempSync, rmSync } from 'node:fs'
import { dirname, join } from 'node:path'
import type { Spawner } from '@system/attempt'
import { readAt } from '@system/git'
import { CHECKS_FILE, approvedOf, isSetup, parseChecksFile, storedConfig, withSetup } from '@system/work/contract'
import type { FailureFields } from '@system/work'
import type { SandboxGetter } from './confine.ts'
import { bindsOf, checkEnvOf, checkRunDeps } from './checks.ts'
import { runCheck } from './check-run.ts'

export interface AttemptSetupDeps {
  spawner: Spawner
  now?: (() => number) | undefined
  checkEnv?: Record<string, string> | undefined
  checkWritable?: string[] | undefined
  sandbox?: SandboxGetter | undefined
}

export type AttemptSetupResult = { ran: string[] } | { failed: { check: string; reason: string; fields: FailureFields } }

export type AttemptSetup = (
  worktree: string,
  options: { base: { repository: string; commit: string }; signal?: AbortSignal | undefined; activity?: (() => void) | undefined },
) => Promise<AttemptSetupResult>

export function attemptSetup({ spawner, now = Date.now, checkEnv = {}, checkWritable = [], sandbox }: AttemptSetupDeps): AttemptSetup {
  const { givenEnv, extra } = checkEnvOf(checkEnv, checkWritable)
  const fail = (check: string, reason: string): AttemptSetupResult => ({ failed: { check, reason, fields: { kind: 'check', check } } })
  return async (worktree, { base, signal, activity }) => {
    // The store's approved version for a repository with a row; else (N-1, release N+1 removes it) the base commit's file, not the worktree's: a reopen has already carried the earlier change into the worktree (i-159).
    let setup
    try {
      const stored = await storedConfig(base.repository)
      if (stored) setup = withSetup(approvedOf(stored, base.repository).config.checks).filter(isSetup)
      else {
        const text = await readAt(base.repository, base.commit, CHECKS_FILE)
        if (text === undefined) return { ran: [] }
        const parsed = parseChecksFile(text)
        if ('problem' in parsed) return fail(CHECKS_FILE, parsed.problem)
        setup = withSetup(parsed.checks).filter(isSetup)
      }
    } catch (error) {
      return fail(CHECKS_FILE, (error as Error).message)
    }
    if (!setup.length) return { ran: [] }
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
      const ran: string[] = []
      for (const check of setup) {
        if (signal?.aborted) return fail(check.name, `${check.name} (stopped)`)
        current = check.name
        const out = await runCheck(deps, check, worktree, '', scratch, false)
        // A stop (cancel, time limit, stall) ended the check's process: the result is the stop, not the check's exit.
        if (signal?.aborted) return fail(check.name, `${check.name} (stopped)`)
        if (out.failed) return { failed: { check: check.name, reason: out.failed, fields: out.fields ?? { kind: 'check', check: check.name } } }
        ran.push(check.name)
      }
      return { ran }
    } catch (error) {
      // An error thrown while a check starts (scratch, sandbox refusal, spawn) is a setup failure; a stop stays a stop.
      return fail(current, signal?.aborted ? `${current} (stopped)` : (error as Error).message)
    } finally {
      if (scratch) rmSync(scratch, { recursive: true, force: true })
    }
  }
}
