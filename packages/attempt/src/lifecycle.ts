/**
 * The Worker attempt lifecycle, written once for every Runtime (the CLI agents of agent.ts and the web Runtime): prepare
 * the workspace, enforce the time limit, map a cancel, store the whole log and prompt as Artifacts, capture the declared outputs
 * and shape the `WorkerResult`. A Runtime gives only its turn: run it, and say what came of it.
 *
 * The limit stops the turn through the same abort as an operator cancel (`TurnContext.signal`), so a Runtime has one path
 * to stop; what tells them apart is the result: a cancel is `cancelled`, anything else that stopped the turn is `failed`.
 * The order is: a cancel, then a stop the turn asked for (`ctx.stop`), then the stall and the time limit, then the turn's own failure,
 * then a declared output that is missing or empty.
 */
import type { Artifacts } from '@system/artifacts/contract'
import type { FailureFields, PortCause, UsageObserved, WorkerRequest, WorkerResult } from '@system/work'
import type { Dependencies } from './dependencies.ts'
import { redactLog, redactString, redactValue } from './redact.ts'
import { capture, cleanup, hasPinnedChecks, prepare, type Reopen, type Workspace, writePinnedChecks } from './workspace.ts'

/** What the lifecycle gives a turn. */
export interface TurnContext {
  ws: Workspace
  /** Aborts on a cancel, on the time limit and on `stop`. */
  signal: AbortSignal
  /** Stop the turn and fail the attempt with `reason` (the first one wins); a cancel still wins over it. */
  stop(reason: string): void
  /** The turn made progress (output grew): restarts the stall clock; the clock is armed by the first call. */
  activity(): void
  /** Whether the time limit is what stopped the turn. */
  timedOut(): boolean
  /** Store bytes as an Artifact of this attempt (with the request's inputs when the lifecycle was given `inputs`). */
  put(data: Uint8Array, mediaType: string): Promise<string>
}

/** What a turn says came of it; every part is optional. A turn does not throw for a failure it can describe. */
interface TurnOutcome {
  /** The turn's own failure: the attempt fails with this reason. */
  failure?: string
  /** Why `failure` happened, as fields (WorkerResult.failure). */
  fields?: FailureFields
  /** The marker of an Outside failure for `failure` (WorkerResult.cause). */
  cause?: PortCause
  message?: string
  usage?: Omit<UsageObserved, 'state'>
  usageGap?: string
  summary?: WorkerResult['summary']
  /** finish-1: structured final result when the Runtime reports one. */
  finalResult?: WorkerResult['finalResult']
  /** The outputs the turn stored itself; absent when the lifecycle captures `out/<slot>` files. */
  captured?: { outputs: Record<string, string>; missing: string[]; empty?: string[]; refused?: { slot: string; cause: string }[] }
  /** Extra partial outputs, kept whatever the status (and, alone, on success). */
  partial?: Record<string, string>
}

export type Turn = (ctx: TurnContext) => Promise<TurnOutcome>

/**
 * Verifiers resolve the Work's checks and return their source Artifact ID for preflight. A linked workspace needs
 * resolution only; otherwise the hook also runs setup before the turn. A failure never starts the Worker.
 */
export type AttemptSetupHook = (
  worktree: string,
  options: {
    base: { repository: string; commit: string }
    signal: AbortSignal
    activity: () => void
    verificationCriteria?: WorkerRequest['verificationCriteria']
    linked?: boolean
  },
) => Promise<{ failed: { check: string; reason: string } } | { ran?: readonly string[]; config?: string }>

function setupFailure(check: string, reason: string): TurnOutcome {
  return { failure: `setup check ${check} failed before the Worker started: ${reason}`, fields: { kind: 'toolchain', check, cause: 'setup' } }
}

/** The service verifiers provides as `attemptSetup` and runtime-cli reads when an attempt starts (optional: undefined without the verifiers row). */
declare module '@deepseek-ai/cordis' {
  interface Context {
    attemptSetup: AttemptSetupHook
  }
}

interface AttemptOptions {
  artifacts: Artifacts
  /** The Worker's ref: the producer of the log, and the subject of the missing-output reason. */
  ref: string
  executor: NonNullable<WorkerResult['executor']>
  request: WorkerRequest
  /** The workspace directory. */
  dir: string
  /** An optional wall-clock backstop, in milliseconds; none when absent (duration depends on load, so no fixed default). */
  timeoutMs?: number
  /** Stop the turn when it reports no `activity` for this many milliseconds; none when absent. */
  stallMs?: number
  /** What a cancel says ("cancelled; the agent was stopped"). */
  cancelReason: string
  /** What a declared output is called in the missing-output reason; `file` by default. */
  outputNoun?: 'file' | 'block'
  /** Whether the lifecycle captures `out/<slot>` files when the turn reports none of its own; true by default. */
  files?: boolean
  /** The log as the turn has it so far, read after `settle`; stored whole (redacted). */
  log: () => string
  logMediaType?: string
  /** The prompt given to the Worker for this attempt, read after `settle` and stored redacted as an Artifact. */
  prompt?: () => string | undefined
  /** Inputs recorded on the Artifacts the lifecycle (and `ctx.put`) stores. */
  inputs?: string[]
  /** Values masked wherever they appear in the log, the prompt, the reason, the summary, the final message and the final result: the Account's own token (Item redact-1). */
  secrets?: readonly (string | undefined)[]
  /** Runs once the result is known and before the log is read: end the Runtime's resources, record what it saw; returns more partial outputs. */
  settle?: (result: Omit<WorkerResult, 'executor' | 'log' | 'prompt'>) => Promise<Record<string, string> | void>
  /** Runs last, before the workspace is cleaned, whatever happened. */
  teardown?: () => Promise<void>
  /** Receives one line for each teardown or cleanup failure that is swallowed (the attempt named, secrets masked); none logs nothing. */
  warn?: (line: string) => void
  /** A sandboxed attempt's cache of the base's built `node_modules` (dependencies.ts). */
  dependencies?: Dependencies
  /** How a reopened step's inputs are laid out (the Runtime's; see `Reopen`); none lays out neither failure files nor a carried change. */
  reopen?: Reopen
  /** Setup checks for the worktree; required when the Work pins checks, even for a linked workspace. */
  setup?: AttemptSetupHook
  turn: Turn
}

/** An account's profile value in minutes (`attemptTimeoutMinutes`, `attemptStallMinutes`) as the lifecycle's milliseconds; none stays none. */
export function minutesToMs(minutes: number | undefined): number | undefined {
  if (minutes === undefined) return undefined
  const ms = minutes * 60_000
  // Node reduces an out-of-range timer to 1 ms, turning a wide backstop into an immediate stop.
  if (!(ms >= 1 && ms <= 2 ** 31 - 1)) throw new RangeError(`attempt clock of ${minutes} minutes is outside the Node timer range (1 to 2147483647 ms)`)
  return ms
}

const STALL = Symbol('stall')

export async function runAttempt(o: AttemptOptions): Promise<WorkerResult> {
  const { request } = o
  const limit = o.timeoutMs
  const stopper = new AbortController()
  const forward = () => stopper.abort()
  if (request.signal.aborted) forward()
  request.signal.addEventListener('abort', forward, { once: true })
  let timedOut = false
  let stoppedFor: string | undefined
  const timer =
    limit === undefined
      ? undefined
      : setTimeout(() => {
          timedOut = true
          forward()
        }, limit)
  let stalled = false
  // After the turn only the time limit is off: the stall clock goes on over capture, settle and the puts (i-195).
  let post = false
  let abandoned = false
  let abandon: () => void = () => {}
  const gate = new Promise<typeof STALL>((resolve) => (abandon = () => resolve(STALL)))
  let stallTimer: NodeJS.Timeout | undefined
  const activity = () => {
    if (o.stallMs === undefined || abandoned) return
    if (!post && (stalled || stopper.signal.aborted)) return
    clearTimeout(stallTimer)
    stallTimer = setTimeout(() => {
      stalled = true
      forward()
      if (post) {
        abandoned = true
        abandon()
      }
    }, o.stallMs)
  }
  // Wait for a call of the Host's own, giving it up when the stall clock fires; a late outcome of the given-up call is ignored.
  const givenUp: Promise<unknown>[] = []
  const guard = <T>(call: Promise<T>): Promise<T | typeof STALL> => {
    call.catch(() => {})
    return Promise.race([call, gate]).then((v) => {
      if (v === STALL) givenUp.push(call)
      return v
    })
  }
  const producer = { type: 'worker' as const, ref: o.ref }
  const put = async (data: Uint8Array, mediaType: string) => {
    const id = (
      await o.artifacts.putBytes({
        kind: 'file',
        schemaVersion: 1,
        ...(o.inputs ? { inputs: o.inputs } : {}),
        data,
        mediaType,
        classification: 'local-private',
        producer,
        workId: request.workId,
        attemptId: request.attemptId,
      })
    ).id
    activity()
    return id
  }
  let ws: Workspace | undefined
  let completed: WorkerResult
  try {
    ws = await prepare(o.artifacts, request, o.dir, o.dependencies, o.reopen, stopper.signal)
    const ctx: TurnContext = {
      ws,
      signal: stopper.signal,
      stop: (reason) => {
        stoppedFor ??= reason
        forward()
      },
      activity,
      timedOut: () => timedOut,
      put,
    }
    let outcome: TurnOutcome | undefined
    const pinned = hasPinnedChecks(request)
    if (ws.base && (pinned || (o.setup && !ws.dependencies))) {
      // The setup is part of the attempt: its time and stall clocks are the turn's, and a cancel or limit stops it.
      activity()
      const setup = await o.setup?.(ws.work, {
        base: ws.base,
        signal: stopper.signal,
        activity,
        verificationCriteria: request.verificationCriteria,
        linked: !!ws.dependencies,
      })
      activity()
      // A stop during setup (cancel, time limit, stall) is not a setup fault, and no turn starts for it: the result is the stop's.
      if (stopper.signal.aborted) outcome = {}
      else if (setup && 'failed' in setup) outcome = setupFailure(setup.failed.check, setup.failed.reason)
      else if (pinned) {
        try {
          writePinnedChecks(o.artifacts, ws, setup?.config)
        } catch (error) {
          outcome = setupFailure('code.required-checks', (error as Error).message)
        }
      }
    }
    // A failed or interrupted setup may have edited the worktree. Never hand its edits to a retry as Worker output.
    const captureFiles = outcome === undefined && o.files !== false
    outcome ??= await o.turn(ctx)
    // Only a stop during the turn makes its counts incomplete. A Host stall after it cannot erase reported usage.
    const interrupted = stopper.signal.aborted
    const accounting = outcome.usage ? { usage: outcome.usage } : outcome.usageGap ? { usageGap: outcome.usageGap } : {}
    // The time limit measures the Worker's turn, not the Host's capture after it; the stall clock restarts and goes on.
    post = true
    clearTimeout(timer)
    clearTimeout(stallTimer)
    activity()
    let captured = outcome.captured
    if (!captured && captureFiles) {
      const stored: Record<string, string> = {}
      const done = await guard(
        capture(o.artifacts, ws, request, o.ref, (slot, id) => {
          stored[slot] = id
          activity()
        }),
      )
      captured = done === STALL ? { outputs: stored, missing: [] } : done
    }
    const partial = { ...captured?.outputs, ...outcome.partial }
    const kept = captured || Object.keys(partial).length ? { partial } : {}
    // A post-turn stall can rebuild the result after settle. Never rebuild it from an unmasked summary.
    const summary = outcome.summary ? { summary: redactValue(outcome.summary, o.secrets) } : {}
    const stopped = (reason: string, status: WorkerResult['status']): Omit<WorkerResult, 'executor' | 'log' | 'prompt'> => ({
      status,
      outputs: {},
      ...kept,
      reason,
      ...(interrupted ? { usageGap: 'the attempt was stopped before the Runtime reported usage' } : accounting),
      ...summary,
    })
    const noun = o.outputNoun ?? 'file'
    let result: Omit<WorkerResult, 'executor' | 'log' | 'prompt'>
    if (request.signal.aborted) result = stopped(o.cancelReason, 'cancelled')
    else if (stoppedFor) result = stopped(stoppedFor, 'failed')
    else if (stalled) result = { ...stopped(`attempt stalled: no output for ${o.stallMs! / 60_000} minutes`, 'failed'), failure: { kind: 'timeout' } }
    else if (timedOut) result = { ...stopped(`attempt exceeded its time limit of ${limit! / 60_000} minutes`, 'failed'), failure: { kind: 'timeout' } }
    else {
      const common = {
        ...summary,
        ...(outcome.finalResult ? { finalResult: outcome.finalResult } : {}),
        ...accounting,
      }
      if (outcome.failure !== undefined)
        result = {
          status: 'failed',
          outputs: {},
          ...kept,
          reason: outcome.failure,
          ...(outcome.fields ? { failure: outcome.fields } : {}),
          ...(outcome.cause ? { cause: outcome.cause } : {}),
          ...common,
        }
      else if (captured?.missing.length)
        result = {
          status: 'failed',
          outputs: {},
          ...kept,
          reason: `${o.ref} wrote no output ${noun} for ${captured.missing.join(', ')}${captured.refused?.length ? `; refused: ${captured.refused.map((r) => `${r.slot}=${r.cause}`).join(', ')}` : ''}`,
          // Provisional (i-31): a refused slot is not marked retryable; the retry policy is unsettled.
          // A refused slot is a refusal, not an adapter fault: no failure, so the step is not retried on another Account (i-31 keeps its partial).
          ...(captured.refused?.length ? {} : { retryable: true, failure: { kind: 'adapter' as const, cause: 'no-output' } }),
          ...common,
        }
      else if (captured?.empty?.length)
        result = {
          status: 'failed',
          outputs: {},
          ...kept,
          reason: `${o.ref} wrote an empty output ${noun}: ${captured.empty.map((slot) => `output ${slot} is empty`).join(', ')}`,
          retryable: true,
          failure: { kind: 'adapter', cause: 'no-output' },
          ...common,
        }
      else
        result = {
          status: 'succeeded',
          outputs: captured?.outputs ?? {},
          ...(outcome.partial ? { partial: outcome.partial } : {}),
          ...(outcome.message ? { message: outcome.message } : {}),
          ...common,
        }
    }
    // Item redact-1: what is stored or recorded of the attempt carries no secret.
    if (result.reason !== undefined) result.reason = redactString(result.reason, o.secrets)
    if (result.message !== undefined) result.message = redactString(result.message, o.secrets)
    if (result.finalResult) result.finalResult = redactValue(result.finalResult, o.secrets)
    // A stall after the turn ends the attempt as a stall, whatever the result was; a cancel stays a cancel.
    const stall = () => {
      if (abandoned && !request.signal.aborted && !stoppedFor) {
        result = {
          ...stopped(`attempt stalled: no output for ${o.stallMs! / 60_000} minutes`, 'failed'),
          failure: { kind: 'timeout' },
          partial: { ...partial, ...result.partial },
        }
      }
    }
    let log: string | undefined
    let prompt: string | undefined
    if (!abandoned) {
      const more = o.settle ? await guard(o.settle(result)) : undefined
      if (more && more !== STALL) result.partial = { ...result.partial, ...more }
      if (!abandoned) {
        const l = await guard(put(Buffer.from(redactLog(o.log(), o.secrets)), o.logMediaType ?? 'application/x-ndjson'))
        if (l !== STALL) log = l
      }
      const rawPrompt = o.prompt?.()
      if (!abandoned && rawPrompt !== undefined) {
        const pr = await guard(put(Buffer.from(redactLog(rawPrompt, o.secrets)), 'text/plain'))
        if (pr !== STALL) prompt = pr
      }
    }
    stall()
    completed = { ...result, log, ...(prompt ? { prompt } : {}), executor: o.executor }
  } finally {
    clearTimeout(timer)
    clearTimeout(stallTimer)
    request.signal.removeEventListener('abort', forward)
    // A teardown or cleanup that fails never replaces the result (or the error) the attempt already has.
    const warn = (what: string, error: unknown) => {
      try {
        o.warn?.(redactString(`attempt ${request.attemptId}: ${what}: ${error instanceof Error ? error.message : String(error)}`, o.secrets))
      } catch {
        // a hook that throws changes nothing
      }
    }
    try {
      await o.teardown?.()
    } catch (error) {
      warn('teardown failed', error)
    }
    if (ws) {
      const w = ws
      if (givenUp.length === 0) await cleanup(w, warn)
      else {
        // The tree is not removed under a call the attempt gave up on: cleanup starts once each has settled, and the result does not wait.
        // One more stall period without that is a leftover, said once; the directory is removed still if the calls settle later.
        const left = setTimeout(() => warn('the directory is left: a given-up call has not settled', 'cleanup is waiting for it'), o.stallMs)
        left.unref()
        void Promise.allSettled(givenUp)
          .then(() => {
            clearTimeout(left)
            return cleanup(w, warn)
          })
          .catch(() => {})
      }
    }
  }
  // A cancel can arrive while storing evidence or cleaning up. The controller keeps only partial outputs on cancellation.
  if (!request.signal.aborted || completed.status === 'cancelled') return completed
  const { outputs, partial, log, prompt, executor, summary, usage, usageGap } = completed
  return {
    status: 'cancelled',
    reason: redactString(o.cancelReason, o.secrets),
    outputs: {},
    partial: { ...outputs, ...partial },
    log,
    executor,
    ...(prompt ? { prompt } : {}),
    ...(summary ? { summary } : {}),
    ...(usage ? { usage } : usageGap ? { usageGap } : {}),
  }
}
