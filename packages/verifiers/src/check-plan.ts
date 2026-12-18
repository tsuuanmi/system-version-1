/**
 * What `code.required-checks` decides without touching git or a process: which checks a verify runs (`planChecks`) and, when the change
 * fails some, what the base commit and a re-run say of them (`decide`). Both are pure apart from the two re-runs `decide` is given.
 */
import { checkSelected, isSetup, verifierRerunReason, type CheckEvent } from '@system/work/contract'
import type { Check } from './checks.ts'

export interface PlanInput {
  checks: readonly Check[]
  event: CheckEvent
  /** A second event whose checks run as well (a merge is checked on `merge_group` besides the step's event). */
  alsoOn?: CheckEvent
  /** The files the change touches against its base; ignored for a commit checked as it is. */
  touched: readonly string[]
  /** The commit is checked as it is (it is the base its checks were pinned from): every check whose `on` names the event runs. */
  asItIs: boolean
  /** Checks that failed in an earlier verdict of the same step in the Work: they run again, whatever the diff selects. */
  failedBefore: ReadonlySet<string>
  /** Checks an earlier pass already covers (name to the verdict it came from): not run again. */
  reusedNames: ReadonlyMap<string, string>
}

export interface Plan {
  /** The checks this verify accounts for, in file order: selected, failed earlier, or a setup check a later one needs. */
  wanted: Check[]
  /** Those of `wanted` that run now: not reused, and a setup check only when a later check still runs. */
  chosen: Check[]
  /** Names of the checks not run and not reused, in file order. */
  skipped: string[]
  /** Per wanted check, its entry of the verdict's `run:` list given the milliseconds it took (a reused check ignores them). */
  ranLabels: Map<string, (ms: number) => string>
}

/** Whether `check` is selected for `event` by the files the change touches. */
const picked = ({ event, alsoOn, touched, asItIs }: Pick<PlanInput, 'event' | 'alsoOn' | 'touched' | 'asItIs'>, check: Check): boolean =>
  [event, ...(alsoOn ? [alsoOn] : [])].some((on) => (asItIs ? !check.on || check.on.includes(on) : checkSelected(check, touched, on)))

/**
 * The checks a verify accounts for, before it looks for earlier passes to reuse. The setup checks (install, build) are wanted when a later
 * check chosen needs them, whatever `on` and `paths` say of them.
 */
export function wantedChecks(input: Omit<PlanInput, 'reusedNames'>): Check[] {
  const { checks, failedBefore } = input
  const needsSetup = checks.some((check) => !isSetup(check) && (picked(input, check) || failedBefore.has(check.name)))
  return checks.filter((check) => picked(input, check) || failedBefore.has(check.name) || (needsSetup && isSetup(check)))
}

/** Item chk-reuse-1: a check whose inputs are byte-identical to an earlier pass is not run again; the setup checks are never reused, and run only when a later check still runs. */
export function planChecks(input: PlanInput): Plan {
  const { checks, reusedNames } = input
  const wanted = wantedChecks(input)
  const stillNeedsSetup = wanted.some((check) => !isSetup(check) && !reusedNames.has(check.name))
  const chosen = wanted.filter((check) => !reusedNames.has(check.name) && (!isSetup(check) || stillNeedsSetup))
  const skipped = input.checks.filter((check) => !wanted.includes(check) || (isSetup(check) && !chosen.includes(check))).map((check) => check.name)
  const ranLabels = new Map<string, (ms: number) => string>()
  for (const check of wanted) {
    const verdict = reusedNames.get(check.name)
    ranLabels.set(
      check.name,
      verdict !== undefined
        ? () => `${check.name} pass (reused ${verdict})`
        : (ms) => `${check.name} ${(ms / 1000).toFixed(1)} s${input.failedBefore.has(check.name) && !picked(input, check) ? ' (failed earlier)' : ''}`,
    )
  }
  return { wanted, chosen, skipped, ranLabels }
}

/** What one check run did, by facts (i-38): kept in memory, never stored; `signature` is only compared for equality (`outputSignature`). */
export interface RunFacts {
  exitCode: number | null
  signal: string | null
  timedOut: boolean
  signature: string
}

export interface DecideInput {
  /** The checks the change failed, in file order, with the failure each gave. */
  failedOnChange: readonly { name: string; failure: string }[]
  /** The commit the checks were pinned from. */
  base: string
  /** Run the chosen checks on the base up to the last of `names` and say which of `names` fail there; undefined when the base cannot be checked out. */
  runBase: (names: string[]) => Promise<Set<string> | undefined>
  /** Run `names` once more on the change; each one's failure, undefined when it passes. */
  rerunChange: (names: string[]) => Promise<Map<string, string | undefined>>
  /** The runs of one check in this verify, in the order they ran: the change, the base, the change again, the base again. */
  factsOf?: (name: string) => readonly RunFacts[]
  /** i-40: takes the decision-time pressure reading and says whether a reading of this verify (that one or the one at the start) is over the Host's `loadPressureMax`; absent when the bound is unset (no failure is `load`). */
  overBound?: () => boolean | Promise<boolean>
}

/** Whether every run of `name` has the same exit code, signal and signature and none timed out, over the four runs (i-38). */
const failsAlike = (runs: readonly RunFacts[]): boolean =>
  runs.length === 4 && runs.every((r) => !r.timedOut && r.exitCode === runs[0]!.exitCode && r.signal === runs[0]!.signal && r.signature === runs[0]!.signature)

export type Decision =
  /** The verdict is settled here: `inconclusive` (cause `base-broken` when all four runs failed alike, else `load` only with a pressure reading over the bound, else `unstable`) or `fail`, of the check `check`. */
  | { kind: 'settled'; verdict: 'inconclusive' | 'fail'; reason: string; cause?: 'load' | 'base-broken' | 'unstable'; check: string }
  /** The ordinary verdict goes on with these failures (the change's, or the re-run's), a note on the base and, when the re-run passed, the `flaky` field (the checks and the human note for the reason) when the re-run passed. */
  | { kind: 'go-on'; failed: string[]; baseNote: string; flaky?: { checks: string[]; note: string } }

/**
 * A check the change fails is run again on the base (PROP-0007 / df-25): when the base fails it too, the change is not to blame. When every
 * failing check fails on the base too, the failing checks run once more (sc-13), on the change and then on the base: the evidence is
 * change, base, change, base. When the base passes every failing check they run once more on the change (i-43: change, base, change): a pass is flaky,
 * a second failure `fail`. The re-run passing gives the ordinary verdict (flaky); the base passing now, `fail`; still failing on both, `inconclusive`.
 */
export async function decide({ failedOnChange, base, runBase, rerunChange, factsOf, overBound }: DecideInput): Promise<Decision> {
  const failedNames = failedOnChange.map((f) => f.name)
  let failed = failedOnChange.map((f) => f.failure)
  let baseNote = ''
  let flaky: { checks: string[]; note: string } | undefined
  const baseFailed = await runBase(failedNames)
  if (baseFailed && !failedNames.every((name) => baseFailed.has(name))) {
    let still = failedNames
    if (failedNames.every((name) => !baseFailed.has(name))) {
      // i-43: the base passes every failed check: run them once more on the change (change, base, change), never a third time.
      const again = await rerunChange(failedNames)
      still = failedNames.filter((name) => again.get(name))
      if (!still.length) flaky = { checks: failedNames, note: verifierRerunReason(failedNames, failed.join('; ')) }
      failed = still.map((name) => again.get(name)!)
    }
    if (still.length)
      baseNote = ` (${still.map((name) => (baseFailed.has(name) ? `${name}: the base fails it too` : `${name}: the change broke it, the base passes`)).join('; ')})`
  }
  if (baseFailed && failedNames.every((name) => baseFailed.has(name))) {
    // Inconclusive: run the failing checks once more, on the change and then on the base, before the verdict holds the Work (sc-13).
    const firstFailed = failed.join('; ')
    const again = await rerunChange(failedNames)
    const still = failedNames.filter((name) => again.get(name))
    failed = still.map((name) => again.get(name)!)
    if (!still.length) {
      flaky = { checks: failedNames, note: verifierRerunReason(failedNames, firstFailed) }
    } else {
      const baseAgain = await runBase(still)
      const passedOnBase = baseAgain ? still.filter((name) => !baseAgain.has(name)) : []
      if (!passedOnBase.length) {
        const retry = baseAgain ? ', also on a re-run once' : '; the base could not be checked out for the re-run'
        return {
          kind: 'settled',
          verdict: 'inconclusive',
          reason: `${still.map((name) => `${name}: the base fails it too (base ${base})`).join('; ')}${retry}; failed on the change: ${firstFailed}; and again: ${failed.join('; ')}`,
          cause: factsOf && baseAgain && still.every((name) => failsAlike(factsOf(name))) ? 'base-broken' : (await overBound?.()) ? 'load' : 'unstable',
          check: still[0]!,
        }
      }
      const which = passedOnBase.length === still.length ? '' : ` for ${passedOnBase.join(', ')}`
      return {
        kind: 'settled',
        verdict: 'fail',
        reason: `failed: ${failed.join('; ')} (the base passed on re-run once${which}; the first run failed on both: ${firstFailed})`,
        check: passedOnBase[0]!,
      }
    }
  }
  return { kind: 'go-on', failed, baseNote, ...(flaky ? { flaky } : {}) }
}
