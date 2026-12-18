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
import { selectionProblem, type ParsedStatusItem } from './candidates.ts'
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

type Target = Pick<ParsedStatusItem, 'repository' | 'id' | 'itemLine' | 'selection'>

/** The Host writes the pinned Item's authoritative YAML into its Task. A Git-backed Item still uses the line and docs hints. */
export async function prepareWork(host: HostClient, target: Target, priorVerdict: string | undefined, scheduled: boolean): Promise<() => Promise<string>> {
  const { repository, id, itemLine, selection } = target
  const workflow = readWorkflowFile(workflowPathFor(target))
  const pin = scheduled && selection ? { expectedItemArtifact: selection.artifact } : {}
  const instructions = selection ? `Carry out Item ${id}` : [`Carry out Item ${id}: ${itemLine}`, ...(await docsToKeepInStep(repository, itemLine))].join('\n')
  // Status Anchors are a tip hint. The Host checks the actual base, which may be a Batch branch.
  const created = await host.call('task.new', {
    instructions,
    ...pin,
    repository,
    item: id,
    ...(priorVerdict ? { context: [priorVerdict] } : {}),
  })
  // Item submitrun-2: the Host admits and starts in this one call, so a Pass stopped after it leaves a running Work, never one nobody starts.
  return async () => (await host.call('work.submit', { ...workflow, ...pin, input: created.task, run: true })).id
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

export async function runAndMaybeRetry(
  host: HostClient,
  target: Target,
  firstWorkId: string,
  priorFailedCount: number,
  /** ADR-0049 decision 6c: a Pass retries only the same confirmed version and keeps submitted IDs even if following fails. */
  pass?: { works: string[]; who: string },
): Promise<ItemCarryResult> {
  const { repository, id, selection } = target
  const works = pass?.works ?? []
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
    if (pass) {
      const status = await host.call('status.items', { repository, item: id })
      const row = status.items.find((i) => i.id === id)
      if (row?.claimedBy && row.claimedBy !== pass.who) {
        reason = `not retried: Item ${id} is claimed by ${row.claimedBy}`
        break
      }
      if (row?.awaitsConfirmation) {
        reason = `not retried: Item ${id} waits for a confirmation of its current version (artifact.confirm); a Pass takes only a confirmed version`
        break
      }
      if (
        !row?.listed ||
        row.state === 'done' ||
        row.blocked ||
        row.workId ||
        selectionProblem(status.source, row) ||
        row.selection?.artifact !== selection?.artifact
      ) {
        reason = `not retried: Item ${id} is no longer available at the selected version`
        break
      }
    }
    const submit = await prepareWork(host, target, priorVerdict, !!pass)
    currentId = await submit()
    works.push(currentId)
  }

  const { account, tokens, cacheReadShare, cost } = summaryOf(ran)
  return {
    ...(pass ? { repository } : {}),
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
  const status = await host.call('status.items', { repository, item: id })
  const entry = status.items.find((i) => i.id === id)
  const skip = (reason: string): number => {
    io.err(`skipping ${id}: ${reason}\n`)
    io.out(`${JSON.stringify({ item: id, works: [], outcome: 'skipped', reason, account: null, tokens: 0, cost: null })}\n`)
    return 1
  }
  if (!entry || !entry.listed) return skip(`Item ${id} has no line in STATUS.md`)
  if (entry.state === 'done') return skip(`Item ${id} is already done`)
  if (entry.blocked) return skip(`Item ${id} is ${entry.blocked}`)
  const problem = selectionProblem(status.source, entry)
  if (problem) return skip(`Item ${id}: ${problem}`)

  const listed = (await host.call('work.list', {})).filter((w) => w.item === id)
  const records = (await Promise.all(listed.map((w) => host.call('work.show', { workId: w.id })))).filter((r) => sameRepository(r, repository))
  const active = records.find((r) => r.state.status === 'running' || r.state.status === 'held')
  if (active) return skip(`Item ${id} has a ${active.state.status} Work (${active.id})`)
  if (entry.state === 'doing' && entry.workId) return skip(`Item ${id} has a running or held Work`)
  const failed = countedFailedWorks(records, Date.now())
  if (failed.length >= 2) return skip(skipReason(id, failed))

  // An explicit operator request may take an unconfirmed Item. Only a Pass requests the confirmation gate.
  const target = { repository, id, itemLine: entry.line, selection: entry.selection }
  const firstWorkId = await claimAndSubmit(host, { repository, item: id }, entry.claimedBy !== undefined, async () => {
    const submit = await prepareWork(host, target, failed.length ? factsOf(failed.at(-1)!).failedVerdict : undefined, false)
    return submit()
  })
  const result = await runAndMaybeRetry(host, target, firstWorkId, failed.length)
  const { cacheReadShare: _share, ...json } = result
  io.out(`${JSON.stringify(json)}\n`)
  return result.outcome === 'merged' || result.outcome === 'held' ? 0 : 1
}
