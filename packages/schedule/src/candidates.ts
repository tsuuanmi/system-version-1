/** Which Items a Pass may take: `status.items` read as Ready, claimed or active candidates, and their pinned selections. */
import { git } from '@system/git'
import type { Result } from '@system/host-protocol/client'
import { contentIdSchema } from '@system/work/contract'
import { isWorkflowName } from '@system/workflows'
import { canonicalRepo } from './repository.ts'

export type StatusItems = Result<'status.items'>

export const scheduleClaimant = (name?: string): string => `scheduled/${name || 'pass'}`

type StatusRow = StatusItems['items'][number]

/** A stored version selects the Workflow and path set as one unit; only Git-backed Items use the human line. */
export function selectionProblem(source: StatusItems['source'], row: StatusRow): string | undefined {
  const { selection } = row
  if (source !== 'store' && selection === undefined) return
  if (
    !selection ||
    !contentIdSchema.safeParse(selection.artifact).success ||
    !Array.isArray(selection.paths) ||
    selection.paths.some((path) => typeof path !== 'string' || !path)
  )
    return 'missing or invalid stored Item selection'
  if (typeof selection.workflow !== 'string' || !isWorkflowName(selection.workflow)) return 'invalid stored Workflow name'
}

export interface ParsedStatusItem {
  repository: string
  canonical: string
  id: string
  key: string
  itemLine: string
  selection?: StatusRow['selection']
  problem?: string
  /** Diagnostic only. The Host verifies Anchors at the actual base when storing the Task. */
  tipAnchorProblems?: string
  workId?: string
  kind: 'ready' | 'claimed' | 'active'
  claimedBy?: string
  /** ADR-0049 decision 6c: the Item's current version has no confirmation, so a Pass does not take it. */
  awaitsConfirmation?: boolean
}

/** The files the index tracks (`ls-files`, not HEAD's tree: a staged add or remove counts). A git failure throws. */
export const trackedFiles = (repository: string): Promise<Set<string>> =>
  git(repository, ['ls-files', '-z'], {}, { maxBuffer: 256 * 1024 * 1024 }).then((out) => new Set(out.split('\0').filter(Boolean)))

/** The words of an Item's line that are tracked paths of the repository (pass-8: two Items naming one path do not run at once). */
export function namedPaths(line: string, tracked: Set<string>): Set<string> {
  const named = new Set<string>()
  for (const word of line.split(/\s+/)) {
    const path = word.replace(/^[(\[{'"`]+/, '').replace(/[)\]}'"`,;:.]+$/, '')
    if (tracked.has(path)) named.add(path)
  }
  return named
}

/** The Items of `status.items` a Pass can look at: listed, not done, and Ready, claimed or with an active Work. */
export function parseStatusItems(repository: string, { items, source }: StatusItems): ParsedStatusItem[] {
  const canonical = canonicalRepo(repository)
  const found: ParsedStatusItem[] = []
  for (const i of items) {
    if (!i.listed || i.state === 'done') continue
    const base = {
      repository,
      canonical,
      id: i.id,
      key: `${canonical}\0${i.id}`,
      itemLine: i.line,
      selection: i.selection,
      problem: selectionProblem(source, i),
      ...(i.stale ? { tipAnchorProblems: i.staleReason?.join('; ') || 'check its Anchors' } : {}),
      ...(i['awaitsConfirmation'] === true ? { awaitsConfirmation: true } : {}),
    }
    if (i.state === 'todo') {
      if (!i.blocked) found.push({ ...base, kind: 'ready' })
    } else if (i.workId) found.push({ ...base, kind: 'active', workId: i.workId })
    else if (i.claimedBy) found.push({ ...base, kind: 'claimed', claimedBy: i.claimedBy })
  }
  return found
}
