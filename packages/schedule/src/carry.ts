/**
 * Carrying one Item as a deterministic caller (ADR-0020 decisions 1-3): no model call; fixed rules for
 * skipping, claiming, storing the Task, picking the Workflow, submitting, waiting, and retrying once with the failed
 * Work's verdict.
 */
import { resolve } from 'node:path'
import type { WorkRecord } from '@system/work'
import { countedFailedWorks, dshHomeFromEnv, factsOf, isChangeFailure } from '@system/work/contract'
import type { HostClient } from '@system/host-protocol/client'
import { readWorkflowFile } from '@system/work/workflow-files'
import { acquirePassLock } from './lock.ts'
import { docsToKeepInStep } from './docs-in-step.ts'
import type { ItemsIo } from './io.ts'
import { sameRepository } from './repository.ts'
import { workflowPathFor } from './workflow-choice.ts'

export interface ItemCarryResult {
  item: string
  repository?: string
  works: string[]
  outcome: string
  reason?: string
  account: string | null
  tokens: number
  cacheReadShare?: number | null
  cost: number | null
}

export const skipReason = (id: string, failed: WorkRecord[]): string =>
  `Item ${id} already has ${failed.length} failed Works (${failed.map((r) => r.id).join(', ')})`

function summaryOf(records: WorkRecord[]): { account: string | null; tokens: number; cacheReadShare: number | null; cost: number | null } {
  let account: string | null = null
  let tokens = 0
  let cacheReadTokens = 0
  let splitInputTokens = 0
  let cost: number | null = null
  for (const { account: last, usage } of records.map(factsOf)) {
    if (last) account = last
    tokens += usage.inputTokens + usage.outputTokens
    cacheReadTokens += usage.cacheReadTokens
    splitInputTokens += usage.splitInputTokens
    if (usage.costUsd !== undefined) cost = (cost ?? 0) + usage.costUsd
  }
  return { account, tokens, cacheReadShare: splitInputTokens === 0 ? null : cacheReadTokens / splitInputTokens, cost }
}

/** Resolves the Item's Workflow file and stores its Task: everything a Work needs that does not change the Item's state. */
export async function prepareWork(
  host: HostClient,
  repository: string,
  id: string,
  itemLine: string,
  priorVerdict: string | undefined,
): Promise<() => Promise<string>> {
  const workflow = readWorkflowFile(workflowPathFor(repository, itemLine))
  const instructions = [`Carry out Item ${id}: ${itemLine}`, ...(await docsToKeepInStep(repository, itemLine))].join('\n')
  const created = await host.call('task.new', {
    instructions,
    repository,
    item: id,
    ...(priorVerdict ? { context: [priorVerdict] } : {}),
  })
  // Item submitrun-2: the Host admits and starts in this one call, so a Pass stopped after it leaves a running Work, never one nobody starts.
  return async () => (await host.call('work.submit', { ...workflow, input: created.task, run: true })).id
}

/**
 * Takes the Claim of an Item and submits its Work. When the Host refuses the Work (any throw), the Claim taken here is released with the same `who`,
 * once: its failure is dropped so the refusal stays the error. A Claim held before the call (`alreadyHeld`) is left as it was; a submit that succeeds
 * keeps the Claim for the Work.
 */
export async function claimAndSubmit(
  host: HostClient,
  claim: { repository: string; item: string; who?: string },
  alreadyHeld: boolean,
  submit: () => Promise<string>,
): Promise<string> {
  await host.call('item.claim', claim)
  try {
    return await submit()
  } catch (error) {
    if (!alreadyHeld) await host.call('item.release', claim).catch(() => undefined)
    throw error
  }
}

async function submitWork(host: HostClient, repository: string, id: string, itemLine: string, priorVerdict: string | undefined): Promise<string> {
  return (await prepareWork(host, repository, id, itemLine, priorVerdict))()
}

export async function runAndMaybeRetry(
  host: HostClient,
  repository: string,
  id: string,
  itemLine: string,
  firstWorkId: string,
  priorFailedCount: number,
  includeRepository: boolean,
  /** Filled with every Work ID as it is submitted, so a caller whose follow rejects still knows them. */
  works: string[] = [],
  /** ADR-0049 decision 6c, for a Pass: the retry is submitted only while the Item's current version is confirmed (an update while the first Work ran is not). */
  confirmedOnly = false,
): Promise<ItemCarryResult> {
  works.push(firstWorkId)
  const ran: WorkRecord[] = []
  let outcome = 'failed'
  let priorVerdict: string | undefined
  let failedCount = priorFailedCount

  let currentId = firstWorkId
  let reason: string | undefined
  for (;;) {
    const followed = await host.wait(currentId)
    if (typeof followed === 'string') {
      outcome = followed
      break
    }
    ran.push(followed)
    if (factsOf(followed).merged) {
      outcome = 'merged'
      break
    }
    outcome = followed.state.status
    if (followed.state.status !== 'failed') break
    if (!isChangeFailure(followed)) break
    failedCount += 1
    if (failedCount >= 2) break
    priorVerdict = factsOf(followed).failedVerdict
    if (confirmedOnly && (await host.call('status.items', { repository, item: id })).items.find((i) => i.id === id)?.awaitsConfirmation) {
      reason = `not retried: Item ${id} waits for a confirmation of its current version (artifact.confirm); a Pass takes only a confirmed version`
      break
    }
    currentId = await submitWork(host, repository, id, itemLine, priorVerdict)
    works.push(currentId)
  }

  const { account, tokens, cacheReadShare, cost } = summaryOf(ran)
  return {
    ...(includeRepository ? { repository } : {}),
    item: id,
    works,
    outcome,
    ...(reason ? { reason } : {}),
    account,
    tokens,
    cacheReadShare,
    cost,
  }
}

/**
 * Carry one Item as a deterministic caller.
 * Prints one JSON record (`item`, `works`, `outcome`, `account`, `tokens`, `cost`) on stdout and
 * returns 0 only when the Item ended merged or held.
 */
export async function carryItem(host: HostClient, id: string, repoPath: string, io: ItemsIo, home: string = dshHomeFromEnv()): Promise<number> {
  const repository = resolve(repoPath)
  // The Pass lock of this repository: a Pass or another `carry <id>` on it excludes this one, as two Passes exclude each other.
  const lock = await acquirePassLock(home, [repository])
  try {
    if (lock.busy.length > 0) {
      for (const repo of lock.busy) io.err(`another pass is already running for ${repo}\n`)
      return 0
    }
    return await carryLockedItem(host, id, repository, io)
  } finally {
    await lock.release()
  }
}

async function carryLockedItem(host: HostClient, id: string, repository: string, io: ItemsIo): Promise<number> {
  const entry = (await host.call('status.items', { repository, item: id })).items.find((i) => i.id === id)
  const skip = (reason: string): number => {
    io.err(`skipping ${id}: ${reason}\n`)
    io.out(`${JSON.stringify({ item: id, works: [], outcome: 'skipped', reason, account: null, tokens: 0, cost: null })}\n`)
    return 1
  }
  if (!entry || !entry.listed) return skip(`Item ${id} has no line in STATUS.md`)
  const itemLine = entry.line
  if (entry.state === 'done') return skip(`Item ${id} is already done`)
  if (entry.blocked) return skip(`Item ${id} is ${entry.blocked}`)

  const listed = (await host.call('work.list', {})).filter((w) => w.item === id)
  const records = (await Promise.all(listed.map((w) => host.call('work.show', { workId: w.id })))).filter((r) => sameRepository(r, repository))
  const active = records.find((r) => r.state.status === 'running' || r.state.status === 'held')
  if (active) return skip(`Item ${id} has a ${active.state.status} Work (${active.id})`)
  if (entry.state === 'doing' && entry.workId) return skip(`Item ${id} has a running or held Work`)
  const failed = countedFailedWorks(records, Date.now())
  if (failed.length >= 2) return skip(skipReason(id, failed))

  const firstWorkId = await claimAndSubmit(host, { repository, item: id }, entry.claimedBy !== undefined, () =>
    submitWork(host, repository, id, itemLine, failed.length ? factsOf(failed.at(-1)!).failedVerdict : undefined),
  )
  const result = await runAndMaybeRetry(host, repository, id, itemLine, firstWorkId, failed.length, false)
  const { cacheReadShare: _share, ...json } = result
  io.out(`${JSON.stringify(json)}\n`)
  return result.outcome === 'merged' || result.outcome === 'held' ? 0 : 1
}
