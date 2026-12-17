/**
 * Failure classification, the one home (GLOSSARY: Outside failure, Process failure, Recurring failure, Flaky check). A Work's
 * failures are read from its events and their `failure@1` fields, never from reason text; a record without fields is placed from its other typed fields (`derived`) and is `unrecorded` only when none places it, and `unknown` is a failure whose fields System could not place.
 * Callers (`summarize`, the report's measures, the two-failed-Works rule, the controller's holds) read `classify`/`isChangeFailure`
 * and do not place a cause themselves. The fold side (`outsideNext`, the hold's run state) stays in outside.ts, which record.ts reads.
 */
import type { FailureFields } from './failure.ts'
import type { LaterPass } from './later-pass.ts'
import { attemptCause, outsideCause, type OutsideCause } from './outside.ts'
import type { WorkEvent, WorkRecord } from './record.ts'

/** One failed attempt, failed or inconclusive verdict, hold, failed publish or operator touch, read from `event` (`<type>#<index>`); `outside` when its reason is an Outside failure, `unknown` when its fields cannot be placed, `unrecorded` when it has none (a record written before them), absent for a failure of the change. */
export interface Failure {
  event: string
  kind: 'attempt' | 'attempt-lost' | 'verdict' | 'hold' | 'publish' | 'touch'
  reason: string /** The failure's fields (failure.ts), which classification reads; a hold on an inconclusive verdict has the verdict's. Absent in records written before them, which class `unrecorded`. */
  failure?: FailureFields
  outside?: OutsideCause
  unknown?: true
  unrecorded?: true
  /** i-44: the class of a failure of the change whose event carries no fields, placed at read time from the event's other typed fields (`change-<kind>:<what>`); never stored. */
  derived?: string
}

/** What a failure is caused by: an Outside cause (`flaky` and `process` included), a failure of the `change`, or `unknown`. */
export type FailureCause = OutsideCause | 'change' | 'unknown' | 'unrecorded'

/** A failure with its cause and its class (`failureClass`). */
export interface ClassifiedFailure extends Failure {
  cause: FailureCause
  class: string
}

/** The cause of a failure as read from its `outside`/`unknown` marks. */
export const causeOf = (f: Pick<Failure, 'outside' | 'unknown' | 'unrecorded'>): FailureCause =>
  f.unrecorded ? 'unrecorded' : f.unknown ? 'unknown' : (f.outside ?? 'change')

/**
 * The class of one failure (not a touch), the unit of a Recurring failure: the cause when Outside (`flaky` adds its check and test),
 * `unknown` or `unrecorded`, else the check and first failing test of a failure of the change, else its kind.
 */
export function failureClass(f: Pick<Failure, 'kind' | 'failure' | 'outside' | 'unknown' | 'unrecorded' | 'derived'>): string {
  if (f.outside === 'flaky') return f.failure?.check === undefined ? 'flaky' : `flaky:${f.failure.check}:${f.failure.test ?? ''}`
  if (f.outside) return f.outside
  if (f.unrecorded) return 'unrecorded'
  if (f.unknown) return 'unknown'
  if (f.derived) return f.derived
  return f.failure?.check === undefined ? `change-${f.kind}` : `change:${f.failure.check}:${f.failure.test ?? ''}`
}

const rerunPasses = new WeakMap<readonly WorkEvent[], Set<number>>()
/**
 * The verdicts that failed and then passed on the controller's one re-run of the same change: the `flaky.firstRun` of a pass.
 * N-1 compatibility: a record written before `flaky` carries the first run only as `rerunOf`, read here too; REMOVE the `rerunOf`
 * read in the release after this one (records of that age no longer replay). Reason text is never read, old or new.
 */
function rerunFirstRuns(events: readonly WorkEvent[]): Set<number> {
  const cached = rerunPasses.get(events)
  if (cached) return cached
  // Verdict IDs name content, not attempts. Match only the preceding verdict of this step, as firstRunOf does.
  const lastFailure = new Map<string, { id: string; index: number }>()
  const matched = new Set<number>()
  for (const [index, event] of events.entries()) {
    if (event.type !== 'verified') continue
    const first = lastFailure.get(event.stepId)
    if (event.verdict === 'pass' && first && first.id === (event.flaky?.firstRun ?? event.rerunOf)) matched.add(first.index)
    if (event.verdict === 'fail' && event.verdictId) lastFailure.set(event.stepId, { id: event.verdictId, index })
    else lastFailure.delete(event.stepId)
  }
  rerunPasses.set(events, matched)
  return matched
}

/**
 * Whether the verdict at `events[index]` is flaky (GLOSSARY: a check that both fails and passes on the same tree), the one meaning.
 * Two kinds of evidence: `rerun` (the `flaky` field: this pass followed a failed run of the same change, or a pass names this fail as its first run) or `other-pass` (`later`: a
 * pass of the same check on the same tree, in this Work after it or in another Work; a failed verdict only).
 */
export function flaky(record: WorkRecord, index: number, later?: LaterPass): 'rerun' | 'other-pass' | undefined {
  const event = record.events[index]
  if (event?.type !== 'verified') return undefined
  if (event.verdict === 'pass' && event.flaky) return 'rerun'
  if (event.verdict === 'fail' && rerunFirstRuns(record.events).has(index)) return 'rerun'
  return event.verdict === 'fail' && later?.(event.subject, event.stepId, record, index) ? 'other-pass' : undefined
}

/**
 * The failures of a Work with their cause, in event order. `later` (cls-5) is the cross-Work view: a failed check whose change
 * passed it later is `flaky`, and a "no change" after a reopen whose previous change passed later is `process`; without it only this Work is read.
 */
export function failuresOf(record: WorkRecord, later?: LaterPass): Failure[] {
  const failures: Failure[] = []
  const add = (
    index: number,
    kind: Failure['kind'],
    reason: string,
    cause: OutsideCause | 'unknown' | 'unrecorded' | undefined,
    failure?: FailureFields,
    derived?: string,
  ) => {
    failures.push({
      event: `${record.events[index]!.type}#${index}`,
      kind,
      reason,
      ...(failure ? { failure } : {}),
      ...(derived ? { derived } : {}),
      ...(cause === 'unrecorded' ? { unrecorded: true as const } : cause === 'unknown' ? { unknown: true as const } : cause ? { outside: cause } : {}),
    })
  }
  /** A failure of the change (or a verdict, publish or hold) needs its fields to be placed: without them it is `unrecorded`, never read back from the reason. */
  const ofChange = (failure: FailureFields | undefined) => (failure ? undefined : ('unrecorded' as const))
  // cls-3: a "no change" on a step reopened with a previous change that a later verdict passed unchanged is System's (a Process failure).
  const processAfterCorrectChange = (index: number, stepId: string): boolean => {
    const previous = record.events.slice(0, index).findLast((e) => e.type === 'reopened' && e.stepId === stepId)
    const kept = previous?.type === 'reopened' ? previous.previous : undefined
    return (
      !!kept &&
      (record.events.slice(index + 1).some((e) => e.type === 'verified' && e.verdict === 'pass' && e.subject === kept) ||
        !!later?.(kept, undefined, record, index))
    )
  }
  /** i-44: a failure without fields is placed by the event's typed fields when one says where it recurs; `undefined` leaves it `unrecorded`. */
  const placed = (failure: FailureFields | undefined, derived: string | undefined) => (failure || !derived ? ofChange(failure) : undefined)
  const causeOfFailure = (f: Failure | undefined) => (f?.unrecorded ? ('unrecorded' as const) : f?.unknown ? ('unknown' as const) : f?.outside)
  const lastCause = () => causeOfFailure(failures.at(-1))
  const lastVerdict = () => failures.findLast((f) => f.kind === 'verdict')
  for (const [index, event] of record.events.entries()) {
    if (event.type === 'observed' && event.status === 'failed') {
      const derived = event.failure
        ? undefined
        : event.noChange
          ? 'change-attempt:no-change'
          : event.finalResult?.status === 'blocked'
            ? 'change-attempt:worker-blocked'
            : Object.keys(event.outputs).length === 0
              ? 'change-attempt:no-output'
              : undefined
      add(
        index,
        'attempt',
        event.reason ?? '',
        (event.noChange || event.failure?.kind === 'no-change') && processAfterCorrectChange(index, event.stepId)
          ? 'process'
          : derived
            ? undefined
            : attemptCause(event.failure),
        event.failure,
        derived,
      )
    }
    if (event.type === 'attempt-lost') add(index, 'attempt-lost', event.reason, 'restart', { kind: 'restart' })
    if (event.type === 'verified' && (event.verdict === 'fail' || event.verdict === 'inconclusive')) {
      const verdictClass = event.verifier ? `change-verdict:${event.verifier.ref}` : undefined
      add(
        index,
        'verdict',
        event.reason,
        flaky(record, index, later) ? 'flaky' : (outsideCause(event.failure, 'verdict') ?? placed(event.failure, verdictClass)),
        event.failure,
        event.failure ? undefined : verdictClass,
      )
    }
    if (event.type === 'effect-observed' && event.state === 'failed') {
      const publishClass = event.rejected && event.rejected !== 'conflict' ? `change-publish:${event.rejected}` : undefined
      add(
        index,
        'publish',
        event.reason,
        event.rejected === 'conflict' ? 'conflict' : (outsideCause(event.failure) ?? placed(event.failure, publishClass)),
        event.failure,
        event.failure ? undefined : publishClass,
      )
    }
    // i-44: a hold with no marker that awaits a step after a passing last verdict, with no fields, is an Approval wait.
    const approvalWait =
      event.type === 'terminal' &&
      event.outcome === 'held' &&
      !event.hold &&
      !!event.awaiting &&
      !event.failure &&
      record.events.slice(0, index).findLast((e) => e.type === 'verified')?.verdict === 'pass'
    if (event.type === 'terminal' && event.outcome === 'held' && event.hold !== 'approval' && !approvalWait) {
      // A hold that waits for the Operator's Approval (marked `approval`, a Gate path change's included) is a correct stop, not a failure round.
      if (event.hold === 'inconclusive') {
        const held = lastVerdict()
        add(index, 'hold', event.reason, causeOfFailure(held), held?.failure, held?.derived)
      } else add(index, 'hold', event.reason, outsideCause(event.failure) ?? ofChange(event.failure), event.failure)
    }
    if (event.type === 'terminal' && event.outcome === 'cancelled' && event.caller?.type === 'human') add(index, 'touch', event.reason, undefined)
    if (event.type === 'reopened' && event.caller?.type === 'human') add(index, 'touch', event.reason, lastCause())
    if (event.type === 'decided') add(index, 'touch', event.reason, lastCause())
  }
  return failures
}

/** `{kind, cause, class}` per failure of a Work (see `failuresOf`). */
export const classify = (record: WorkRecord, later?: LaterPass): ClassifiedFailure[] =>
  failuresOf(record, later).map((f) => ({ ...f, cause: causeOf(f), class: failureClass(f) }))

/** Whether a Work failed for a cause of the change itself: it failed, and not all of its failures (the touch ones aside) are Outside failures (agyf-1, pass-3). */
export function isChangeFailure(record: WorkRecord): boolean {
  if (record.state.status !== 'failed') return false
  const counted = failuresOf(record).filter((f) => f.kind !== 'touch')
  return counted.length === 0 || !counted.every((f) => f.outside !== undefined)
}

/** The number of Outside failures of a Work (flaky and process ones included), as the report counts them. */
export const outsideFailureCount = (record: WorkRecord): number => failuresOf(record).filter((f) => f.outside).length
