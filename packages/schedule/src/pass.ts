/**
 * A Pass over repositories (ADR-0020 decisions 3-5): carries every Ready Item in parallel up to free Accounts and
 * `--max-parallel`, adopts Claims and running Works a killed pass left, stores the report Artifact, fails loudly and
 * sends a one-line verdict to the notifier.
 */
import { resolve } from 'node:path'
import { ANCHORS_REQUIRED, ITEM_FINISHED, NotAnswering, NotRunning, RpcError, UPGRADING } from '@system/host-protocol'
import { CLOCKS, TASK_KIND, countedFailedWorks, dshHomeFromEnv, factsOf } from '@system/work/contract'
import type { Task, WorkRecord } from '@system/work'
import { errorLine, explain, type HostClient } from '@system/host-protocol/client'
import { namedPaths, parseStatusItems, scheduleClaimant, trackedFiles, type ParsedStatusItem, type StatusItems } from './candidates.ts'
import { claimAndSubmit, prepareWork, runAndMaybeRetry, skipReason, type ItemCarryResult } from './carry.ts'
import { heldWorks, type HeldWork } from './held.ts'
import type { ItemsIo } from './io.ts'
import { acquirePassLock } from './lock.ts'
import { notifyPass } from './notify.ts'
import { formatNotifyLine, formatPassReport, singleLine } from './report.ts'
import { canonicalRepo, sameRepository } from './repository.ts'
import { capableAccounts, type WorkersView } from './workflow-choice.ts'

const isHostDown = (error: unknown): boolean =>
  error instanceof NotRunning || error instanceof NotAnswering || (error instanceof RpcError && error.code === UPGRADING)

// A stored Item can change while its Work runs. Never infer that Work's paths or retry from a newer version.
async function checkRunningSelection(host: HostClient, id: string, artifact: string, active: WorkRecord): Promise<void> {
  const input = active.state.input
  const read = input
    ? ((await host.call('artifact.show', { id: input })) as { state: string; envelope?: { kind: string; schemaVersion: number; content?: Task } })
    : undefined
  const task = read?.state === 'stored' ? read.envelope : undefined
  if (
    task?.kind !== TASK_KIND.kind ||
    task.schemaVersion !== TASK_KIND.schemaVersion ||
    task.content?.item !== id ||
    !Array.isArray(task.content.context) ||
    !task.content.context.includes(artifact)
  ) {
    throw new Error(`cannot verify the selected version of Item ${id} in running Work ${active.id}; no new starts for this repository`)
  }
}

export interface CarryPassOptions {
  maxParallel?: number
  home?: string
  now?: () => Date
  /** How long to wait for the Host to answer at the start of the pass (ms); 0 or unset means do not wait. */
  waitForHostMs?: number
  /** Delay between Host checks while waiting (ms). */
  waitIntervalMs?: number
  /** The Schedule name; the Pass claims as `scheduled/<name>` (`scheduled/pass` without one). */
  name?: string
}

/**
 * Run one deterministic pass over `repoPaths` in order (ADR-0020 decisions 3, 4, 5):
 * reads `status` of each repository in order, carries every Ready Item with sch-1's rules,
 * runs Works in parallel up to `workers.list` `room` and `--max-parallel`, picks up Items
 * unblocked by merges, adopts Claims and running Works left by a killed pass without
 * submitting anything twice, stores a Markdown report Artifact and prints its ID, fails
 * loudly on Host/status/Item errors, and sends a one-line verdict to the notifier when the
 * pass took an Item or failed.
 */
export async function carryPass(host: HostClient, repoPaths: string[], options: CarryPassOptions, io: ItemsIo): Promise<number> {
  const seenCanon = new Set<string>()
  const requested: string[] = []
  for (const raw of repoPaths.length ? repoPaths : ['.']) {
    const resolved = resolve(raw)
    const canon = canonicalRepo(resolved)
    if (seenCanon.has(canon)) continue
    seenCanon.add(canon)
    requested.push(resolved)
  }

  const home = options.home ?? dshHomeFromEnv()
  const nowMs = () => (options.now ?? (() => new Date()))().getTime()
  const lock = await acquirePassLock(home, requested)
  for (const repo of lock.busy) io.err(`another pass is already running for ${repo}\n`)
  const heldRepos = new Set(lock.held)
  const repos = requested.filter((repo) => heldRepos.has(canonicalRepo(repo)))
  if (repos.length === 0) {
    await lock.release()
    return 0
  }

  try {
    const me = scheduleClaimant(options.name)
    const waitForHostMs = options.waitForHostMs ?? 0
    const waitIntervalMs = options.waitIntervalMs ?? Math.min(CLOCKS.scheduleHostWaitIntervalMs, waitForHostMs || CLOCKS.scheduleHostWaitIntervalMs)
    let hostAnswered = false
    const readStatus = async (repository: string): Promise<StatusItems> => {
      if (hostAnswered || waitForHostMs <= 0) {
        const lines = await host.call('status.items', { repository })
        hostAnswered = true
        return lines
      }
      let deadline = Date.now() + waitForHostMs
      for (;;) {
        try {
          const lines = await host.call('status.items', { repository })
          hostAnswered = true
          return lines
        } catch (error) {
          if (!isHostDown(error)) {
            hostAnswered = true
            throw error
          }
          // A Host that answers "upgrading" is alive and progressing: the wait for it starts again. Only silence uses it up.
          if (error instanceof RpcError && error.code === UPGRADING) deadline = Date.now() + waitForHostMs
          const remaining = deadline - Date.now()
          if (remaining <= 0) throw error
          await new Promise<void>((done) => setTimeout(done, Math.min(waitIntervalMs, remaining)))
        }
      }
    }
    /** The records `showWork` has read, with how many events each held, across iterations. */
    const shown = new Map<string, { events: number; record: WorkRecord }>()
    const settled = new Set<string>()
    const inFlight = new Map<string, Promise<{ key: string; result: ItemCarryResult }>>()
    const results: ItemCarryResult[] = []
    const errors: string[] = []
    const unreadableRepos = new Set<string>()
    let hostDown = false
    let fatalCause: string | undefined
    let interrupted = false
    let noRoom = false
    /** The first host-down error a follower met: the loop rethrows it at its next check, so it ends the Pass whenever it happened. */
    let followerDown: { error: unknown } | undefined
    const throwIfFollowerDown = () => {
      if (followerDown) throw followerDown.error
    }

    const trackedByRepo = new Map<string, Promise<Set<string>>>()
    const pathsByItem = new Map<string, Set<string>>()
    const pathsOf = async (item: ParsedStatusItem): Promise<Set<string>> => {
      let paths = pathsByItem.get(item.key)
      if (!paths) {
        if (item.selection) paths = new Set(item.selection.paths)
        else {
          let tracked = trackedByRepo.get(item.canonical)
          if (!tracked) trackedByRepo.set(item.canonical, (tracked = trackedFiles(item.repository)))
          paths = namedPaths(item.itemLine, await tracked)
        }
        pathsByItem.set(item.key, paths)
      }
      return paths
    }
    const conflictsWithRunning = async (item: ParsedStatusItem): Promise<boolean> => {
      const mine = await pathsOf(item)
      if (mine.size === 0) return false
      for (const key of inFlight.keys()) {
        if (key.split('\0', 1)[0] !== item.canonical) continue
        const theirs = pathsByItem.get(key)
        if (theirs && [...mine].some((path) => theirs.has(path))) return true
      }
      return false
    }

    const skipItem = (item: ParsedStatusItem, reason: string, works: string[] = []) => {
      io.err(`skipping ${item.id}: ${reason}\n`)
      const record: ItemCarryResult = { repository: item.repository, item: item.id, works, outcome: 'skipped', reason, account: null, tokens: 0, cost: null }
      results.push(record)
      settled.add(item.key)
    }
    const reportFailure = (id: string, reason: string) => {
      io.err(`${id} failed: ${reason}\n`)
      errors.push(`${id}: ${reason}`)
    }
    /** A read for one Item failed: a Host that is down ends the Pass; any other error fails this Item alone and the Pass goes on. */
    const failItem = (item: ParsedStatusItem, error: unknown) => {
      if (isHostDown(error)) throw error
      const explained = explain(error, home)
      const reason = singleLine(explained instanceof Error ? explained.message : String(explained))
      reportFailure(item.id, reason)
      results.push({ repository: item.repository, item: item.id, works: [], outcome: 'failed', reason, account: null, tokens: 0, cost: null })
      settled.add(item.key)
    }
    const follow = (item: ParsedStatusItem, workId: string, failedCount: number) => {
      const works: string[] = []
      const carried = runAndMaybeRetry(host, item, workId, failedCount, { works, who: me })
      const derived = carried.then(
        (result) => {
          if (result.outcome === 'failed' && result.reason) reportFailure(item.id, singleLine(result.reason))
          return { key: item.key, result }
        },
        (error: unknown) => {
          // A Host that is down ends the Pass; any other refusal fails this Item alone and the Pass goes on.
          if (isHostDown(error)) {
            followerDown ??= { error }
            throw error
          }
          const explained = explain(error, home)
          const reason = singleLine(explained instanceof Error ? explained.message : String(explained))
          reportFailure(item.id, reason)
          return {
            key: item.key,
            result: { repository: item.repository, item: item.id, works, outcome: 'failed', reason, account: null, tokens: 0, cost: null },
          }
        },
      )
      // Handled from the start, so a rejection before the race is never unhandled; the race and `followerDown` still see it.
      derived.catch(() => {})
      inFlight.set(item.key, derived)
    }
    /** Follow a running Work a killed pass left, without submitting anything twice. The Host drives every running Work (it submitted with run, and `Host.start` runs the unfinished ones), so the Pass only waits. */
    const adopt = async (item: ParsedStatusItem, active: WorkRecord, records: WorkRecord[]) => {
      if (item.selection) {
        try {
          await checkRunningSelection(host, item.id, item.selection.artifact, active)
        } catch (error) {
          unreadableRepos.add(item.repository)
          throw error
        }
      }
      await pathsOf(item)
      follow(item, active.id, countedFailedWorks(records, nowMs()).length)
    }

    try {
      for (;;) {
        throwIfFollowerDown()
        if (!interrupted) {
          trackedByRepo.clear() // merges move the base: read the tracked paths again
          // Only running Works keep their path snapshot. A deferred Item or the tracked set may have changed.
          for (const key of pathsByItem.keys()) if (!inFlight.has(key)) pathsByItem.delete(key)
          const candidates: ParsedStatusItem[] = []
          for (const repository of repos) {
            if (unreadableRepos.has(repository)) continue
            let statusData: StatusItems
            try {
              statusData = await readStatus(repository)
            } catch (error) {
              if (isHostDown(error)) throw error
              const reason = error instanceof Error ? error.message : String(error)
              const msg = `${repository}: status cannot be read: ${reason}`
              errors.push(msg)
              io.err(`${msg}\n`)
              unreadableRepos.add(repository)
              continue
            }
            for (const item of parseStatusItems(repository, statusData)) {
              if (inFlight.has(item.key) || settled.has(item.key)) continue
              if (item.kind === 'claimed' && item.claimedBy !== me) {
                skipItem(item, `Item ${item.id} is claimed by ${item.claimedBy}; a Pass takes only its own Claims (${me})`)
                continue
              }
              if (item.awaitsConfirmation) {
                skipItem(item, `Item ${item.id} waits for a confirmation of its current version (artifact.confirm); a Pass takes only a confirmed version`)
                continue
              }
              if (item.problem) {
                if (item.kind === 'active') unreadableRepos.add(repository)
                failItem(item, new Error(item.problem))
                continue
              }
              candidates.push(item)
            }
          }

          if (candidates.length > 0) {
            const allWorks = await host.call('work.list', {})
            // `events` is absent from a Host of the release before 2026-12-02 (remove this fallback with the next release): its Works are shown again.
            const listed = new Map(allWorks.map((w) => [w.id, (w as { events?: number }).events]))
            const fetched = new Set<string>() // shown in this iteration already
            /**
             * A record is shown once across the Pass's iterations while its log holds as many events as `work.list` now reports:
             * the log only grows, so the same count is the same record. A Work retried, held or still running has more events and is shown again.
             */
            const showWork = async (workId: string): Promise<WorkRecord> => {
              const known = shown.get(workId)
              const events = listed.get(workId)
              if (known && (fetched.has(workId) || (events !== undefined && known.events === events))) return known.record
              const record = await host.call('work.show', { workId })
              shown.set(workId, { events: record.events.length, record })
              fetched.add(workId)
              return record
            }
            const recordsFor = async (item: ParsedStatusItem): Promise<WorkRecord[]> => {
              const matching = allWorks.filter((w) => w.item === item.id)
              const loaded = await Promise.all(matching.map((w) => showWork(w.id)))
              return loaded.filter((r) => sameRepository(r, item.repository))
            }

            // Re-entry: adopt running Works left by a killed pass without submitting anything twice.
            for (const item of candidates.filter((c) => c.kind === 'active')) {
              try {
                const records = await recordsFor(item)
                let active = records.find((r) => r.state.status === 'running' || r.state.status === 'held')
                if (!active && item.workId) {
                  // A Work `work.list` does not list was written by a newer release: this release neither reads nor changes it.
                  if (!listed.has(item.workId)) {
                    skipItem(item, `${item.workId} needs a newer release`)
                    continue
                  }
                  active = await showWork(item.workId)
                }
                if (!active || active.state.status !== 'running') {
                  settled.add(item.key)
                  continue
                }
                await adopt(item, active, records)
              } catch (error) {
                if (item.selection) unreadableRepos.add(item.repository)
                failItem(item, error)
              }
            }

            // Start Ready (and our own claimed-only) Items up to room and --max-parallel.
            const startable = candidates.filter((c) => c.kind === 'ready' || c.kind === 'claimed')
            if (startable.length > 0) {
              const workers = await host.call('workers.list', {})
              const room = workers.room
              const capable = capableAccounts((workers.accounts ?? []) as unknown as WorkersView['accounts'], startable)
              const registeredAccounts = room && room.accounts > 0 ? room.accounts : workers.registered.length
              const totalAccounts = capable ? Math.min(registeredAccounts, capable.length) : registeredAccounts
              let free = room && room.accounts > 0 ? room.free : totalAccounts
              const cap = Math.min(totalAccounts, options.maxParallel ?? Infinity)
              let deferred = false

              for (const item of startable) {
                if (unreadableRepos.has(item.repository)) continue
                let records: WorkRecord[]
                try {
                  records = await recordsFor(item)
                  const active = records.find((r) => r.state.status === 'running' || r.state.status === 'held')
                  if (active) {
                    if (active.state.status === 'running') await adopt(item, active, records)
                    else settled.add(item.key)
                    continue
                  }
                } catch (error) {
                  failItem(item, error)
                  continue
                }
                const failed = countedFailedWorks(records, nowMs())
                if (failed.length >= 2) {
                  skipItem(
                    item,
                    skipReason(item.id, failed),
                    failed.map((r) => r.id),
                  )
                  continue
                }
                try {
                  if (await conflictsWithRunning(item)) continue
                } catch (error) {
                  failItem(item, error)
                  continue
                }
                // A Work adopted since workers.list counts toward the cap, not as a new use of a free Account.
                if (free <= 0 || inFlight.size >= cap) {
                  deferred = true
                  break
                }
                throwIfFollowerDown()
                let firstWorkId: string
                try {
                  const submit = await prepareWork(host, item, failed.length ? factsOf(failed.at(-1)!).failedVerdict : undefined, true)
                  firstWorkId = await claimAndSubmit(host, { repository: item.repository, item: item.id, who: me }, item.kind === 'claimed', submit)
                } catch (error) {
                  if (isHostDown(error)) throw error
                  const reason = singleLine(error instanceof Error ? error.message : String(error))
                  if (error instanceof RpcError && error.code === ANCHORS_REQUIRED) {
                    const problems = (error.data as { problems?: unknown } | undefined)?.problems
                    skipItem(item, `needs Anchors: ${Array.isArray(problems) ? problems.join('; ') : reason}`)
                    continue
                  }
                  if (error instanceof RpcError && error.code === ITEM_FINISHED) {
                    const work = (error.data as { work?: unknown } | undefined)?.work
                    skipItem(item, `Item ${item.id} already finished in Work ${typeof work === 'string' ? work : 'unknown'}`)
                    continue
                  }
                  reportFailure(item.id, reason)
                  results.push({ repository: item.repository, item: item.id, works: [], outcome: 'failed', reason, account: null, tokens: 0, cost: null })
                  settled.add(item.key)
                  continue
                }
                follow(item, firstWorkId, failed.length)
                throwIfFollowerDown()
                free -= 1
              }

              if (deferred && inFlight.size === 0) {
                const msg = `no free Accounts available (0 of ${totalAccounts} free)`
                errors.push(msg)
                io.err(`${msg}; stopping pass\n`)
                noRoom = true
                break
              }
            }
          }
        }

        if (inFlight.size === 0) break
        const finished = await Promise.race(inFlight.values())
        inFlight.delete(finished.key)
        settled.add(finished.key)
        results.push(finished.result)
        if (finished.result.outcome === 'detached' || finished.result.outcome === 'stopped') {
          interrupted = true
        }
      }
    } catch (error) {
      for (const pending of inFlight.values()) void pending.catch(() => {})
      const explained = explain(error, home)
      const message = explained instanceof Error ? explained.message : String(explained)
      fatalCause = message
      errors.push(message)
      io.err(errorLine(explained))
      if (isHostDown(error)) hostDown = true
    }

    const date = (options.now ?? (() => new Date()))().toISOString().slice(0, 10)
    const tookAny = results.some((r) => r.outcome !== 'skipped')
    const anyItemFailed = results.some((r) => r.outcome !== 'merged' && r.outcome !== 'held' && r.outcome !== 'skipped')
    let passFailed = hostDown || errors.length > 0 || noRoom || interrupted || anyItemFailed

    let held: HeldWork[] = []
    if (!hostDown) {
      try {
        held = await heldWorks(host, repos)
      } catch (error) {
        const explained = explain(error, home)
        const message = `held Works cannot be listed: ${singleLine(explained instanceof Error ? explained.message : String(explained))}`
        errors.push(message)
        io.err(`${message}\n`)
        passFailed = true
      }
    }

    let reportId: string | undefined
    if (!hostDown && (results.length > 0 || errors.length > 0 || held.length > 0)) {
      const report = formatPassReport(date, repos, results, errors, held)
      try {
        const envelope = await host.call('artifact.put', {
          data: Buffer.from(report, 'utf8').toString('base64'),
          mediaType: 'text/markdown',
          classification: 'local-private',
        })
        reportId = envelope.id
        io.out(`${reportId}\n`)
      } catch (error) {
        const explained = explain(error, home)
        const message = explained instanceof Error ? explained.message : String(explained)
        io.err(`failed to store pass report: ${message}\n`)
        errors.push(`failed to store pass report: ${message}`)
        passFailed = true
      }
    }

    if (tookAny || passFailed) {
      const cause = fatalCause ?? (errors.length > 0 ? errors.join('; ') : undefined)
      const line = formatNotifyLine(date, repos, results, reportId, cause)
      await notifyPass(line, io)
    }

    return passFailed ? 1 : 0
  } finally {
    await lock.release()
  }
}
