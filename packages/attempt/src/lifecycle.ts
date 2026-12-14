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
import { capture, cleanup, prepare, type Reopen, type Workspace } from './workspace.ts'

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
 * The base's setup checks (verifiers' `attemptSetup`, i-135), given as a hook so this package does not depend on it: run on the worktree
 * after `prepare`, reading the checks at `base` (i-159) and before the turn; `{ failed }` ends the attempt before the Worker starts.
 */
export type AttemptSetupHook = (
  worktree: string,
  options: { base: { repository: string; commit: string }; signal: AbortSignal; activity: () => void },
) => Promise<{ failed: { check: string; reason: string } } | object>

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
  /** A sandboxed attempt's cache of the base's built `node_modules` (dependencies.ts). */
  dependencies?: Dependencies
  /** How a reopened step's inputs are laid out (the Runtime's; see `Reopen`); none lays out neither failure files nor a carried change. */
  reopen?: Reopen
  /** Setup checks for the worktree; absent when the Host has none. Not run for an attempt whose pnpm workspace was linked (already prepared). */
  setup?: AttemptSetupHook
  turn: Turn
}

/** An account's profile value in minutes (`attemptTimeoutMinutes`, `attemptStallMinutes`) as the lifecycle's milliseconds; none stays none. */
export const minutesToMs = (minutes: number | undefined): number | undefined => (minutes === undefined ? undefined : minutes * 60_000)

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
  let turnEnded = false
  let stallTimer: NodeJS.Timeout | undefined
  const activity = () => {
    if (o.stallMs === undefined || stalled || turnEnded || stopper.signal.aborted) return
    clearTimeout(stallTimer)
    stallTimer = setTimeout(() => {
      stalled = true
      forward()
    }, o.stallMs)
  }
  const producer = { type: 'worker' as const, ref: o.ref }
  const put = async (data: Uint8Array, mediaType: string) =>
    (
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
  let ws: Workspace | undefined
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
    if (o.setup && ws.base && !ws.dependencies) {
      // The setup is part of the attempt: its time and stall clocks are the turn's, and a cancel or limit stops it.
      activity()
      const setup = await o.setup(ws.work, { base: ws.base, signal: stopper.signal, activity })
      activity()
      // A stop during setup (cancel, time limit, stall) is not a setup fault, and no turn starts for it: the result is the stop's.
      if (stopper.signal.aborted) outcome = {}
      else if ('failed' in setup) {
        const { check, reason } = setup.failed as { check: string; reason: string }
        outcome = { failure: `setup check ${check} failed before the Worker started: ${reason}`, fields: { kind: 'toolchain', check, cause: 'setup' } }
      }
    }
    outcome ??= await o.turn(ctx)
    // The clocks measure the Worker's turn, not the Host's capture after it.
    turnEnded = true
    clearTimeout(timer)
    clearTimeout(stallTimer)
    const captured = outcome.captured ?? (o.files === false ? undefined : await capture(o.artifacts, ws, request, o.ref))
    const partial = { ...captured?.outputs, ...outcome.partial }
    const kept = captured || Object.keys(partial).length ? { partial } : {}
    // A stopped turn's output is incomplete, so its usage is unknown rather than a partial count.
    const stopped = (reason: string, status: WorkerResult['status']): Omit<WorkerResult, 'executor' | 'log' | 'prompt'> => ({
      status,
      outputs: {},
      ...kept,
      reason,
      usageGap: 'the attempt was stopped before the Runtime reported usage',
      ...(outcome.summary ? { summary: outcome.summary } : {}),
    })
    const noun = o.outputNoun ?? 'file'
    let result: Omit<WorkerResult, 'executor' | 'log' | 'prompt'>
    if (request.signal.aborted) result = stopped(o.cancelReason, 'cancelled')
    else if (stoppedFor) result = stopped(stoppedFor, 'failed')
    else if (stalled) result = { ...stopped(`attempt stalled: no output for ${o.stallMs! / 60_000} minutes`, 'failed'), failure: { kind: 'timeout' } }
    else if (timedOut) result = { ...stopped(`attempt exceeded its time limit of ${limit! / 60_000} minutes`, 'failed'), failure: { kind: 'timeout' } }
    else {
      const common = {
        ...(outcome.summary ? { summary: outcome.summary } : {}),
        ...(outcome.finalResult ? { finalResult: outcome.finalResult } : {}),
        ...(outcome.usage ? { usage: outcome.usage } : outcome.usageGap ? { usageGap: outcome.usageGap } : {}),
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
    if (result.summary) result.summary = redactValue(result.summary, o.secrets)
    if (result.message !== undefined) result.message = redactString(result.message, o.secrets)
    if (result.finalResult) result.finalResult = redactValue(result.finalResult, o.secrets)
    const more = await o.settle?.(result)
    if (more) result.partial = { ...result.partial, ...more }
    const log = await put(Buffer.from(redactLog(o.log(), o.secrets)), o.logMediaType ?? 'application/x-ndjson')
    const rawPrompt = o.prompt?.()
    const prompt = rawPrompt !== undefined ? await put(Buffer.from(redactLog(rawPrompt, o.secrets)), 'text/plain') : undefined
    return { ...result, log, ...(prompt ? { prompt } : {}), executor: o.executor }
  } finally {
    clearTimeout(timer)
    clearTimeout(stallTimer)
    request.signal.removeEventListener('abort', forward)
    // A teardown or cleanup that fails never replaces the result (or the error) the attempt already has.
    try {
      await o.teardown?.()
    } catch {
      // see above
    }
    if (ws) await cleanup(ws)
  }
}
