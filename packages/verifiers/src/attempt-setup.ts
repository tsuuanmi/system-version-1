/**
 * `attemptSetup` (Item i-135, RES-0054 option 1): run a worktree's setup checks from the Work's pinned criteria (ADR-0052)
 * before a Worker starts, as a verify runs them first: each through `runCheck`, in config order, one after another, in a throwaway HOME under its
 * own scratch directory (removed after). A setup check reads neither `paths` nor `on`. No Artifact is stored; the checks' `checkWritable` binds
 * belong to the check's own process, never to the Attempt's Sandbox.
 */
import { mkdtempSync, rmSync } from 'node:fs'
import { dirname, join } from 'node:path'
import type { Artifacts } from '@system/artifacts/contract'
import type { Spawner } from '@system/attempt'
import { approvedOf, isSetup, storedConfig, withSetup } from '@system/work/contract'
import type { FailureFields, WorkerRequest } from '@system/work'
import type { SandboxGetter } from './confine.ts'
import { bindsOf, checkEnvOf, checkRunDeps, checksForAttempt } from './checks.ts'
import { runCheck } from './check-run.ts'

/** What a setup failure names as its check when the config itself could not be read. */
const CONFIG = "the repository's config"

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

// Only a Workflow without a required-checks pin uses the current approval; no store row means no setup.
async function unpinnedChecks(repository: string) {
  const stored = await storedConfig(repository)
  return stored ? approvedOf(stored, repository).config.checks : []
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
      setup = withSetup(pinned?.checks ?? (await unpinnedChecks(base.repository))).filter(isSetup)
    } catch (error) {
      return fail(CONFIG, (error as Error).message)
    }
    if (!setup.length) return result
    const bindings = bindsOf(givenEnv, checkWritable, sandbox)
    if ('error' in bindings) return fail(CONFIG, bindings.error)
    // The scratch (HOME) lies in the Attempt's own directory, the Sandbox's writable root, which holds the worktree: a root elsewhere would leave the worktree unbound.
    const root = dirname(worktree)
    const stopped = new Set<number>()
    let scratch: string | undefined
    let current = CONFIG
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
        return fail(CONFIG, (error as Error).message)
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
