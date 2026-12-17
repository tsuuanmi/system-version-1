/**
 * The Host core (PROP-0004 C1, C2, C8, C11): the one process that owns every
 * Work of a home. It takes the Host lock, owns the `WorkController`, and runs
 * each Work-changing operation through one commit lane. A command's
 * `commandId` receipt is written with the event it caused, so a repeat is
 * answered from the record, also after a restart. On start, a Work with an
 * attempt that never reported has it marked `attempt-lost`. A Work whose lost
 * attempts are all Worker attempts confirmed gone (and with no effect left
 * unresolved) is run again by the Host itself, as is every unfinished Work that
 * lost no attempt and has no effect left unresolved (it was waiting); any other
 * waits for an explicit `run` or `retry`. A held Work keeps waiting for a human.
 */
import { createHash } from 'node:crypto'
import { hashDomain } from '@system/artifacts/contract'
import {
  WorkController,
  type Admission,
  type CancelRequest,
  type Command,
  type Approval,
  type RetryOptions,
  type SpecStore,
  type WorkTable,
} from './controller.ts'
import { WorkError } from './errors.ts'
import { ItemGate, readStatus, type ClaimTable, type GateOptions, type StatusFile } from './gate.ts'
import type { ItemSource } from './item-store.ts'
import { acquireHostLock, type HostLock } from './host-lock.ts'
import { CLOCKS } from './clocks.ts'
import { commitLane, type Lane } from './lane.ts'
import { readCpuPressure, type PressureReader } from './pressure.ts'
import type { Capabilities } from './registry.ts'
import { Slots, type LostAttempt } from './slots.ts'
import type { NewerWork } from './tolerant.ts'
import { TERMINAL, type Caller, type Claim, type WorkRecord } from './record.ts'

export interface HostOptions {
  /** `DSH_HOME`: the Host lock is named after its canonical path. */
  home: string
  /** The Works; `newer` (the guarded table of the row) names those a newer release wrote, which this Host neither drives nor cancels. */
  table: WorkTable & { newer?(): NewerWork[] }
  /** Session claims on Items; in memory when not given. */
  claims?: ClaimTable
  /** The first successful result of `Host.command`, kept across restarts; in memory only when not given. */
  commands?: CommandsTable
  /** Reads a repository's Items for the Item gate; default `readStatus` over `items` (a test replaces it). */
  readStatus?: GateOptions['readStatus']
  checkSelection?: GateOptions['checkSelection']
  /** The Items of the store (ADR-0049): a repository without its marker has no Items (ADR-0049 decision 7). */
  items?: ItemSource
  /** Whether a merge commit is in the running release of a repository, for an Item's `released` list. */
  releaseHolds?: GateOptions['releaseHolds']
  specs: SpecStore
  capabilities: Capabilities
  /** How long a running attempt may be quiet before it is reported stalled; default `DEFAULT_STALL_MINUTES`. */
  stallMinutes?: number
  /** psi-1: reads CPU pressure (default: `/proc/pressure/cpu`) and the percent above which no new attempt opens (default `DEFAULT_MAX_CPU_PRESSURE`). */
  cpuPressure?: PressureReader
  maxCpuPressure?: number
  /** The row's `ctx.logger`: a Work run that fails with nobody waiting on it is logged here, not dropped. */
  logger?: { error(line: string): void; warn?(line: string): void }
  /** How long a commit lane section may run before the Host logs its name; default `CLOCKS.laneQuietMs`. A warning only. */
  laneQuietMs?: number
}

/** The `commands` table (i-52): the first successful result of a command, by `commandId`; `args` is the hash of the command's arguments. */
export interface CommandsTable {
  get(key: string): { args: string; result: unknown } | undefined
  put(key: string, value: { args: string; result: unknown }): Promise<void>
  /** i-148: the row is stored but this release cannot read it (a newer release's): the command is refused. */
  unreadable?(key: string): boolean
}

/** An option every command takes: with it, a repeat is answered, not done again. */
interface Idempotent {
  commandId?: string
}

/** What `run` and `retry` also take: a signal that the Work is held and about to be driven (not given when a repeat is answered from a receipt). */
interface Starting extends Idempotent {
  started?: () => void
}

/** A command seen: the hash of its arguments, its answer (a stored receipt answers with the Work as it is now), and whether it has begun driving its Work. */
interface Seen {
  args: string
  result: () => Promise<unknown>
  begun: Promise<void>
}

export class Host {
  private readonly controller: WorkController
  /** Reads, `drain`, `holdWorkers` and `held`: not `run`, `cancel` or `decide`, which only the commit lane and `commandId` may reach. */
  readonly view: Pick<WorkController, 'get' | 'list' | 'live' | 'replay' | 'drain' | 'holdWorkers' | 'held'> & {
    claims(): Claim[]
    /** The Works a newer release wrote (i-49). */
    newer(): NewerWork[]
    /** The commit lane section that runs now and since when (epoch ms); absent when idle. Read-only: it answers while the lane is held. */
    lane(): { section: string; since: number } | undefined
  }
  /** Whether an Item may get a Task, a Claim or a Work. */
  readonly gate: ItemGate
  /** A repository's Items as `status` shows them: from the store; a repository that is not migrated has none (ADR-0049). */
  readonly readItems: (path: string) => Promise<StatusFile>
  private readonly lock: HostLock
  private readonly lane: Lane
  /** The lane sections that run now: one at a time, so at most one. */
  private running: { section: string; since: number } | undefined
  /**
   * The Accounts' slots. Worker attempts lost at start, whose process may
   * still run, keep theirs: `slots.uncertain()` lists them, and
   * `slots.settle()` frees those whose process is confirmed gone.
   */
  readonly slots: Slots
  private readonly commands = new Map<string, Seen>()
  private readonly commandRows: CommandsTable | undefined
  private closed = false
  /** The Works that had an attempt marked lost when this Host started: `resume` leaves them alone; the settled ones are run by `recover`. */
  private readonly lostAtStart = new Set<string>()

  private readonly logger: HostOptions['logger']

  private constructor(lock: HostLock, options: HostOptions) {
    this.lock = lock
    this.commandRows = options.commands
    this.logger = options.logger
    this.readItems = (path) => readStatus(path, { items: options.items })
    const sequence = commitLane()
    // A closed Host writes nothing more, even for an attempt that was still running.
    const quietMs = options.laneQuietMs ?? CLOCKS.laneQuietMs
    const log = (line: string) => (this.logger?.warn ?? this.logger?.error)?.call(this.logger, line)
    this.lane = (name, section) =>
      sequence(name, async () => {
        if (this.closed) throw new WorkError(`the Host is closed (it ran ${this.lock.home})`)
        const since = Date.now()
        this.running = { section: name, since }
        let long = false
        const timer = setTimeout(() => {
          long = true
          log(`lane: section "${name}" has run for over ${Math.round(quietMs / 1000)} s and still holds the commit lane`)
        }, quietMs)
        timer.unref()
        try {
          return await section()
        } finally {
          clearTimeout(timer)
          this.running = undefined
          if (long) log(`lane: section "${name}" ended after ${Math.round((Date.now() - since) / 1000)} s`)
        }
      })
    this.slots = new Slots(options.capabilities)
    options.capabilities.slots = this.slots
    this.controller = new WorkController(options.table, options.specs, options.capabilities, this.lane, this.slots, options.stallMinutes, undefined, {
      read: options.cpuPressure ?? readCpuPressure,
      ...(options.maxCpuPressure !== undefined ? { max: options.maxCpuPressure } : {}),
    })
    const c = this.controller
    this.gate = new ItemGate({
      records: () => c.list(),
      newer: () => options.table.newer?.() ?? [],
      claims: options.claims,
      readStatus: options.readStatus ?? this.readItems,
      checkSelection: options.checkSelection,
      commitOf: options.specs.commitOf?.bind(options.specs),
      releaseHolds: options.releaseHolds,
    })
    this.view = {
      get: c.get.bind(c),
      list: c.list.bind(c),
      live: c.live.bind(c),
      replay: c.replay.bind(c),
      drain: c.drain.bind(c),
      holdWorkers: c.holdWorkers.bind(c),
      held: c.held.bind(c),
      claims: () => this.gate.claims(),
      newer: () => options.table.newer?.() ?? [],
      lane: () => (this.running ? { ...this.running } : undefined),
    }
  }

  /** Take the lock for `options.home`, then recover, then accept operations. Refuses when another Host holds the home. */
  static async start(options: HostOptions): Promise<Host> {
    const lock = await acquireHostLock(options.home)
    try {
      const host = new Host(lock, options)
      const again = await host.recover()
      // Fire and forget, like `resume`: start does not wait for the Works.
      for (const id of again) if (!host.controller.runningElsewhere(id)) host.run(id).catch(host.runFailed(id))
      host.verifyAgainWhereEnvironmentChanged()
      return host
    } catch (error) {
      await lock.release()
      throw error
    }
  }

  /** Mark what the restart cut short, and return the Works to run again: those that lost nothing and have no unresolved effect, and those where all lost attempts are Worker attempts confirmed gone, no effect is unresolved. */
  private async recover(): Promise<string[]> {
    const lost = new Map<string, LostAttempt[]>()
    const effectsSettled = new Set<string>()
    // Admitted and not finished, with nothing lost and no effect unresolved: the Host carries it on (a held Work is terminal and waits for a human).
    const carried: string[] = []
    for (const record of this.controller.list()) {
      for (const receipt of record.receipts ?? []) {
        this.commands.set(receipt.commandId, { args: receipt.args, result: async () => this.controller.get(record.id), begun: Promise.resolve() })
      }
      if (TERMINAL.has(record.state.status)) continue
      // An effect left intended, absent or unknown is reconciled by `interrupt`; the Work still waits for the operator. One that
      // reconciles to absent counts as resolved when the operator approved its step after the hold (resumeok-1): the publish
      // was never observed, so it runs on. An unknown side effect is never retried blindly, and a denied Work is finished.
      const before = record.state.effects
      const attempts = await this.lane(`host:recover ${record.id}`, () => this.controller.interrupt(record.id))
      if (!attempts.length) {
        const now = this.controller.get(record.id)!
        if (
          Object.entries(before).every(
            ([key, e]) =>
              e.state === 'applied' ||
              e.state === 'failed' ||
              ((e.state === 'intended' || e.state === 'absent') && now.state.effects[key]?.state === 'absent' && approvedAfterHold(now, e.stepId)),
          )
        )
          carried.push(record.id)
        continue
      }
      this.lostAtStart.add(record.id)
      lost.set(record.id, attempts)
      const after = this.controller.get(record.id)
      if (after && Object.values(after.state.effects).every((e) => e.state === 'applied' || e.state === 'failed')) effectsSettled.add(record.id)
    }
    // Those whose process is already gone free their slot now; the rest stay held.
    const gone = new Set((await this.slots.settle()).map((a) => a.attemptId))
    const again: string[] = [...carried]
    for (const [id, attempts] of lost) {
      const record = this.controller.get(id)
      if (!record || TERMINAL.has(record.state.status) || !effectsSettled.has(id)) continue
      const workers = attempts.every((a) => {
        const d = record.events.findLast((e) => e.type === 'dispatched' && e.attemptId === a.attemptId)
        return d?.type === 'dispatched' && d.executor === 'worker' && gone.has(a.attemptId)
      })
      if (workers) again.push(id)
    }
    return again
  }

  /**
   * reverify-1 (ADR-0028): each Work held on an `inconclusive` verdict whose verifier's check environment differs from the one that
   * judged it is verified again, once. The new verdict records the present environment, so the next start finds nothing to do.
   */
  private verifyAgainWhereEnvironmentChanged(): void {
    for (const record of this.controller.list()) {
      const last = record.events.at(-1)
      if (record.state.status !== 'held' || last?.type !== 'terminal' || last.hold !== 'inconclusive') continue
      const verdict = record.events.findLast((e) => e.type === 'verified' && e.verdict === 'inconclusive')
      if (verdict?.type !== 'verified' || !verdict.verifier) continue
      const verifier = this.controller.capabilities.verifierFor(verdict.verifier.ref)
      const now = verifier?.environment?.()
      if (now === undefined || verdict.environment === now || this.controller.runningElsewhere(record.id)) continue
      this.controller
        .retry(record.id, {
          caller: { type: 'host', operatorId: 'host' },
          step: verdict.stepId,
          reason: 'verified again by the Host: the check environment changed',
          verifyAgain: true,
        })
        .catch(this.runFailed(record.id))
    }
  }

  /** What a run nobody awaits does with its failure: one logger line naming the Work and the error. */
  private runFailed(workId: string): (error: unknown) => void {
    // A Host that closed cut its own runs short; that is not a failure to report.
    return (error) => !this.closed && this.logger?.error(`work ${workId}: run failed: ${error instanceof Error ? error.message : String(error)}`)
  }

  /** Stop: refuse every further operation and free the home. Whatever was cut short is the next start's recovery. */
  async close(): Promise<void> {
    if (this.closed) return
    this.closed = true
    await this.lock.release()
  }

  /**
   * Run the Works a draining Host held, and return the ones started. A Work that had an attempt lost at this
   * start, one that is finished or one already driven is left alone: nothing interrupted resumes by itself.
   */
  resume(workIds: string[]): string[] {
    const started = workIds.filter((id) => {
      const record = this.controller.get(id)
      return record && !TERMINAL.has(record.state.status) && !this.lostAtStart.has(id) && !this.controller.runningElsewhere(id)
    })
    for (const id of started) this.run(id).catch(this.runFailed(id))
    return started
  }

  /** Admit a Work. With a `commandId` its ID derives from it, and the same submit again returns that Work. */
  submit(admission: Admission, options: Idempotent = {}): Promise<WorkRecord> {
    const workId = options.commandId ? workIdOf(options.commandId) : undefined
    // The Items are read before the lane (git); the decision that touches the record stays in it, so "busy" is race-free.
    return this.once({ commandId: options.commandId, op: 'submit', args: admission }, async (command) => {
      const decide = await this.gate.deciding(this.controller.itemOf(admission), admission.force)
      return this.lane(`submit ${workId ?? 'new Work'}`, async () => {
        // i-152: a first submit that failed past the record write (the claim delete) is not remembered (i-54); its resend answers from the
        // stored Work, whatever a run appended since, and never writes the record again.
        const stored = workId ? this.controller.get(workId) : undefined
        if (stored && command) {
          const receipt = stored.receipts?.find((r) => r.commandId === command.id)
          if (receipt) await (this.sameCommand(command.id, receipt.args, command.args) ?? Promise.resolve())
          return stored
        }
        return this.controller.admit(admission, { workId, command, decide })
      })
    })
  }

  /** Run `section` in the commit lane, one at a time with every other write (the store of Items, ADR-0049 decision 6a). */
  exclusive<T>(name: string, section: () => Promise<T>): Promise<T> {
    return this.lane(name, section)
  }

  /** Claim an Item for a session before it submits a Work for it. */
  claim(repository: string, item: string, caller: Caller, force?: boolean, options: Idempotent = {}, who?: string): Promise<Claim> {
    return this.once(
      { commandId: options.commandId, op: 'claim', args: { repository, item, who: who ?? caller.operatorId, force: force === true } },
      async () => {
        const top = await this.gate.claimTarget(repository, item, force)
        return this.lane(`claim ${repository} ${item}`, () => this.gate.claim(top, item, caller, force, who))
      },
    )
  }

  /** End a session's Claim on an Item (its own, or any with `force`). */
  release(repository: string, item: string, caller: Caller, force?: boolean, options: Idempotent = {}, who?: string): Promise<Claim> {
    return this.once(
      { commandId: options.commandId, op: 'release', args: { repository, item, who: who ?? caller.operatorId, force: force === true } },
      async () => {
        const top = await this.gate.claimTarget(repository, item, true)
        return this.lane(`release ${repository} ${item}`, () => this.gate.release(top, item, caller, force, who))
      },
    )
  }

  run(workId: string, options: Starting = {}): Promise<WorkRecord> {
    return this.once({ commandId: options.commandId, op: 'run', args: { workId }, started: options.started }, (command, started) =>
      this.controller.run(workId, command, started),
    )
  }

  retry(workId: string, options: Starting & RetryOptions): Promise<WorkRecord> {
    const { commandId, started, ...retry } = options
    return this.once({ commandId, op: 'retry', args: { workId, ...retry }, started }, (command, begun) => this.controller.retry(workId, retry, command, begun))
  }

  cancel(workId: string, options: Idempotent & CancelRequest): Promise<'requested' | WorkRecord> {
    const { commandId, ...request } = options
    return this.once({ commandId, op: 'cancel', args: { workId, ...request } }, (command) => this.controller.cancel(workId, request, command))
  }

  decide(workId: string, options: Starting & Approval): Promise<WorkRecord> {
    const { commandId, started, ...decision } = options
    return this.once({ commandId, op: 'decide', args: { workId, ...decision }, started }, (command, begun) =>
      this.controller.decide(workId, decision, command, begun),
    )
  }

  /**
   * i-52: do `act` once per `commandId`, for an operation that writes outside the Work record (`item.new`, `item.update`, `defect.add`, `defect.withdraw`,
   * `artifact.confirm`, `release.approve`). It checks and joins as `once` does; besides the memory, the first successful result is written to the
   * `commands` table and read again after a restart. A refusal is not remembered (i-54). When the write of the row fails after `act` succeeded, the
   * result rejects (the act is done, but a repeat after a restart does it again).
   */
  command<T>(commandId: string | undefined, op: string, args: unknown, act: () => Promise<T>): Promise<T> {
    if (!commandId) return act()
    const hash = hashDomain('system.command/v1', { op, args })
    const seen = this.commands.get(commandId)
    if (seen) return this.sameCommand(commandId, seen.args, hash) ?? (seen.result() as Promise<T>)
    // i-148: an unreadable row counts as held: refuse before `act`, and remember nothing (an update forward answers from the row).
    if (this.commandRows?.unreadable?.(commandId))
      return Promise.reject(new WorkError(`row ${JSON.stringify(commandId)} needs a newer release; it is not replaced`))
    const row = this.commandRows?.get(commandId)
    let acted = false
    const result: Promise<T> = row
      ? (this.sameCommand(commandId, row.args, hash) ?? Promise.resolve(row.result as T))
      : act().then(async (value) => {
          acted = true
          await this.commandRows?.put(commandId, { args: hash, result: value })
          return value
        })
    const entry: Seen = { args: hash, result: () => result, begun: Promise.resolve() }
    this.commands.set(commandId, entry)
    this.forgetRefusal(commandId, entry, result, () => acted)
    return result
  }

  /** i-54: a refusal of a command that began nothing is not remembered: drop `entry` when `result` rejects (the joiners already hold the rejection), so a repeat is decided again. */
  private forgetRefusal(commandId: string, entry: Seen, result: Promise<unknown>, began: () => boolean = () => false): void {
    result.catch(() => {
      if (!began() && this.commands.get(commandId) === entry) this.commands.delete(commandId)
    })
  }

  /** A rejection when `commandId` was used with arguments other than the ones hashed to `hash`. */
  private sameCommand(commandId: string, was: string, hash: string): Promise<never> | undefined {
    if (was === hash) return undefined
    return Promise.reject(new WorkError(`commandId ${commandId} was used with different arguments; use a new commandId for a different command`))
  }

  /**
   * Do `act` once per `commandId`: a repeat joins or replays it, and different
   * arguments are refused. `started` is called when `act` says it has begun
   * driving its Work, and for a repeat when the first call had.
   */
  private once<T>(
    command: { commandId?: string; op: string; args: unknown; started?: () => void },
    act: (command: Command | undefined, started: () => void) => Promise<T>,
  ): Promise<T> {
    const { commandId, op, args, started } = command
    if (!commandId) return act(undefined, () => started?.())
    const hash = hashDomain('system.command/v1', { op, args })
    const seen = this.commands.get(commandId)
    if (seen) {
      const refused = this.sameCommand(commandId, seen.args, hash)
      if (refused) return refused
      if (started) void seen.begun.then(started)
      return seen.result() as Promise<T>
    }
    let begin!: () => void
    let began = false
    const begun = new Promise<void>((resolve) => {
      begin = () => {
        began = true
        resolve()
      }
    })
    if (started) void begun.then(started)
    const result = act({ id: commandId, args: hash }, begin)
    const entry: Seen = { args: hash, result: () => result, begun }
    this.commands.set(commandId, entry)
    this.forgetRefusal(commandId, entry, result, () => began)
    return result
  }
}

/** A UUIDv5-style Work ID: the first 128 bits of a SHA-256 of the commandId, with the version and variant set. */
function workIdOf(commandId: string): string {
  const bytes = createHash('sha256').update(`system-work\n${commandId}`).digest().subarray(0, 16)
  bytes[6] = (bytes[6]! & 0x0f) | 0x50
  bytes[8] = (bytes[8]! & 0x3f) | 0x80
  const hex = bytes.toString('hex')
  return `work:${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}

/** Whether the operator approved `stepId` after the Work was last held. */
function approvedAfterHold(record: WorkRecord, stepId: string): boolean {
  const hold = record.events.findLastIndex((e) => e.type === 'terminal' && e.outcome === 'held')
  return record.events.some((e, i) => i > hold && e.type === 'decided' && e.stepId === stepId && e.decision === 'approved')
}
