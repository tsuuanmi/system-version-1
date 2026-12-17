/** Which Workflow an Item names, and which Accounts can run the Worker steps of those Workflows. */
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { parseWorkflow } from '@system/work/contract'
import { bundledWorkflowPath, isWorkflowName } from '@system/workflows'
import type { ParsedStatusItem } from './candidates.ts'

type WorkflowChoice = Pick<ParsedStatusItem, 'repository' | 'itemLine' | 'selection'>

/** What a Pass reads of `workers.list`: the room and the Accounts' capabilities and sign-in (the CLI's `system workers` prints the rest). */
export interface WorkersView {
  registered: string[]
  room?: { accounts: number; free: number; unknown: string[]; ready: { repository: string; count?: number; error?: string }[] }
  accounts: { ref: string; available: boolean; reason: string; credentialExpiresAt?: string; capabilities?: string[] }[]
}

/**
 * The line is `<id> <title><markers> - <state text>` (packages/work/src/status.ts) and the title may hold ` - ` itself, so the
 * line is not cut at the first ` - `. Only for Git-backed Items, read the marker where status puts it:
 * the last of the markers before the separator (only a `(branch: ...)` marker may follow it). The first such place wins, so the
 * state text after the separator is never read.
 */
function workflowMarker(itemLine: string): RegExpExecArray | null {
  return /\(workflow: ([a-z0-9][a-z0-9-]*)\)(?: \(branch: [^)]*\))? - /.exec(itemLine)
}

export function workflowPathFor({ repository, itemLine, selection }: WorkflowChoice): string {
  const name = selection ? selection.workflow : (workflowMarker(itemLine)?.[1] ?? 'develop')
  if (typeof name !== 'string' || !isWorkflowName(name)) throw new Error('invalid Workflow name')
  const repoFile = join(repository, 'workflows', `${name}.yaml`)
  return existsSync(repoFile) ? repoFile : bundledWorkflowPath(name)
}

/** The capabilities of each Worker step of the Workflow an Item names; undefined when the Workflow cannot be read (then nothing is known and every Account counts). */
function workerStepNeeds(item: WorkflowChoice): string[][] | undefined {
  try {
    const needs: string[][] = []
    // Follow each sibling Workflow once. If only the Host can supply one, the needs are unknown.
    const files = new Set([workflowPathFor(item)])
    for (const file of files) {
      for (const step of parseWorkflow(readFileSync(file, 'utf8')).steps) {
        if ('capabilities' in step) needs.push(step.capabilities)
        else if ('uses' in step) files.add(join(dirname(file), step.uses))
      }
    }
    return needs
  } catch {
    return undefined
  }
}

/** Accounts whose `capabilities` cover every Worker step of one of `items`' Workflows; undefined when some Account's capabilities or some Workflow is unknown. */
export function capableAccounts<A extends { capabilities?: string[] }>(accounts: A[], items: WorkflowChoice[]): A[] | undefined {
  if (accounts.length === 0 || accounts.some((a) => a.capabilities === undefined)) return undefined
  const needs = items.map(workerStepNeeds)
  if (needs.length === 0 || needs.some((n) => n === undefined)) return undefined
  return accounts.filter((a) => needs.some((steps) => steps!.every((caps) => caps.every((c) => a.capabilities!.includes(c)))))
}
