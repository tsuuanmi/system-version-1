/** `--check`: what a Pass would hit, found without starting anything (ADR-0020 decision 5). */
import { basename } from 'node:path'
import { dshHomeFromEnv, countedFailedWorks } from '@system/work/contract'
import { explain, type HostClient } from '@system/host-protocol/client'
import { parseStatusItems, scheduleClaimant, type ParsedStatusItem } from './candidates.ts'
import { skipReason } from './carry.ts'
import { HELD_FINDING_MS, heldLine, heldWorks } from './held.ts'
import type { ItemsIo } from './io.ts'
import { notifyPass } from './notify.ts'
import { singleLine } from './report.ts'
import { canonicalRepo, sameRepository } from './repository.ts'
import { capableAccounts, type WorkersView } from './workflow-choice.ts'

/** A sign-in that ends within this long is worth a warning while the Operator can still act (ADR-0020 decision 5). */
const SIGN_IN_WARNING_MS = 3 * 86_400_000

/** The findings for the Ready Items of `repository` that a Pass would skip by the two-failed-Works rule, each with its Works (pass-3). */
async function skippedByTheRule(host: HostClient, repository: string, now: number, items: ParsedStatusItem[]): Promise<Map<string, string>> {
  const findings = new Map<string, string>()
  if (items.length === 0) return findings
  const listed = await host.call('work.list', {})
  for (const item of items) {
    const records = (await Promise.all(listed.filter((w) => w.item === item.id).map((w) => host.call('work.show', { workId: w.id })))).filter((r) =>
      sameRepository(r, repository),
    )
    const failed = countedFailedWorks(records, now)
    if (failed.length >= 2) findings.set(item.id, `${repository}: ${skipReason(item.id, failed)}; a Pass skips it`)
  }
  return findings
}

/**
 * The check before a pass (ADR-0020 decision 5): starts nothing, asks `workers.list` once (the Host answers, each
 * repository's status reads, how many Items are Ready, which Accounts can take them) and is silent when all is well.
 * Otherwise it says each finding on stderr, sends one line to the notifier and returns 1.
 */
export async function carryCheck(
  host: HostClient,
  repoPaths: string[],
  options: { now?: () => Date; home?: string; name?: string },
  io: ItemsIo,
): Promise<number> {
  // Each repository once, by canonical path, in the order first named, as a Pass reads them.
  const repos = [...new Set(repoPaths.map((path) => canonicalRepo(path)))]
  const now = (options.now ?? (() => new Date()))()
  const me = scheduleClaimant(options.name)
  const findings: string[] = []
  let ready = 0
  try {
    const workers = (await host.call('workers.list', { repository: repos })) as unknown as WorkersView
    const room = workers.room
    const wanted: ParsedStatusItem[] = []
    for (const entry of room?.ready ?? []) {
      if (entry.error !== undefined) findings.push(`${entry.repository}: status cannot be read: ${singleLine(entry.error)}`)
      else if (entry.count !== undefined) {
        const data = await host.call('status.items', { repository: entry.repository })
        const candidates = parseStatusItems(entry.repository, data)
        const items = candidates.filter((i) => !i.awaitsConfirmation && (i.kind === 'ready' || (i.kind === 'claimed' && i.claimedBy === me)))
        // The Host already subtracts Items with two recent failures from its count, even when that leaves zero.
        const skipped = await skippedByTheRule(host, entry.repository, now.getTime(), items)
        findings.push(...skipped.values())
        // workers.list counts Claims of every Schedule. Cap it by this Pass's candidates, rather than
        // subtracting foreign Claims that the Host might already have excluded for two failed Works.
        const otherClaim = candidates.some((i) => i.claimedBy?.startsWith('scheduled/') && i.claimedBy !== me)
        ready += otherClaim ? Math.min(entry.count, items.length - skipped.size) : entry.count
        if (entry.count === 0) continue
        for (const item of items) {
          if (item.problem) findings.push(`${entry.repository}: Item ${item.id}: ${item.problem}`)
          else {
            if (item.tipAnchorProblems)
              findings.push(`${entry.repository}: Item ${item.id}: Anchors at the integration tip: ${singleLine(item.tipAnchorProblems)}`)
            if (!skipped.has(item.id)) wanted.push(item)
          }
        }
      }
    }
    if (ready > 0) {
      const capable = capableAccounts(workers.accounts, wanted)
      for (const a of capable ?? workers.accounts) if (!a.available) findings.push(`${a.ref} is not available: ${singleLine(a.reason)}`)
      if (room && room.free === 0) findings.push(`${ready} Ready Item${ready === 1 ? '' : 's'} and no free Account (${room.free} of ${room.accounts} free)`)
      else if (capable?.length === 0) findings.push('no Account can run the Worker steps of any Ready Item')
    }
    for (const w of await heldWorks(host, repos)) {
      const line = heldLine(w)
      if (now.getTime() - Date.parse(w.since) > HELD_FINDING_MS) findings.push(line)
      else io.err(`${line}\n`)
    }
    for (const a of workers.accounts) {
      const ends = a.credentialExpiresAt === undefined ? NaN : Date.parse(a.credentialExpiresAt)
      if (a.available && ends - now.getTime() < SIGN_IN_WARNING_MS) findings.push(`${a.ref}: sign-in ends ${a.credentialExpiresAt}`)
    }
  } catch (error) {
    const explained = explain(error, options.home ?? dshHomeFromEnv())
    findings.push(explained instanceof Error ? singleLine(explained.message) : String(explained))
  }
  if (findings.length === 0) return 0
  for (const finding of findings) io.err(`${finding}\n`)
  const names = repos.map((r) => basename(r) || r).join(',')
  await notifyPass(`${now.toISOString().slice(0, 10)} ${names}: check failed: ${findings.join('; ')}, ready ${ready}`, io)
  return 1
}
