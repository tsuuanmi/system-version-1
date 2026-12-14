/**
 * The layout of a reopened step's inputs, which @system/attempt (it knows nothing of a Work's steps) leaves to the Runtime: the failure
 * files of a failing verdict and the carry-over of the previous change onto a new tip. `agentWorker` passes it to `runAttempt`.
 */
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { checkSize, type Reopen, type Workspace } from '@system/attempt'
import type { Artifacts, Envelope } from '@system/artifacts/contract'
import { git } from '@system/git'

/** The text of one `check-run@2` output: empty when absent, a one-line marker when its bytes are no longer stored (an Attempt's preparation never fails for it). */
async function outputText(artifacts: Artifacts, id: string | undefined): Promise<string> {
  if (id === undefined) return ''
  try {
    return Buffer.from(await artifacts.readBytes(id)).toString('utf8')
  } catch {
    return `(the output ${id} is no longer stored)`
  }
}

/**
 * A failing `citation-check` evidence Artifact as `in/failure-<n>-citations.txt`: each readable source not found with its HTTP status, word
 * share and nearest passage, each unreadable source with its error, so the Worker sees what the page says and replaces a dead source.
 * Returns the new count; any other kind or a missing Artifact writes nothing.
 */
function writeCitations(artifacts: Artifacts, ws: Workspace, id: string, n: number): number {
  const check = artifacts.content<{
    results: { id: string; url: string; status: number | null; found: boolean; error?: string; readable?: boolean; wordRatio?: number; passage?: string }[]
  }>(id, 'citation-check')
  if (!check) return n
  const blocks: string[] = []
  for (const r of check.results) {
    if (r.found) continue
    const head = [`source: ${r.id}`, `url: ${r.url}`, `status: ${r.status ?? 'none'}`]
    if (r.readable === false) {
      blocks.push([...head, `unreadable: ${r.error ?? `HTTP status ${r.status ?? 'none'}`}`, 'replace this source'].join('\n'))
    } else {
      blocks.push(
        [...head, ...(r.wordRatio === undefined ? [] : [`words found: ${Math.round(r.wordRatio * 100)}%`]), 'nearest passage:', r.passage ?? ''].join('\n'),
      )
    }
  }
  if (!blocks.length) return n
  const file = `failure-${n + 1}-citations.txt`
  const text = `citation check: sources whose quote was not confirmed\n\n${blocks.join('\n\n')}\n`
  const path = join(ws.inputs, file)
  checkSize(`failure ${file}`, Buffer.byteLength(text))
  writeFileSync(path, text, { mode: 0o400 })
  ws.listed.push({ name: `failure-${n + 1}`, where: `${path} (failing citation check: each unconfirmed source's nearest passage, each unreadable source)` })
  return n + 1
}

/**
 * Item reopen-1: each failing check-run Artifact of a failing verdict as `in/failure-<n>-<check>.txt` (its command, the commit it ran on,
 * its exit code and output tails), listed by name in the prompt, so a reopened step reads what failed, not only the reason line.
 */
async function writeFailingChecks(artifacts: Artifacts, ws: Workspace, verdict: { evidence?: string[] }): Promise<void> {
  let n = 0
  for (const id of verdict.evidence ?? []) {
    const run = artifacts.content<{
      name: string
      run: string
      commit: string
      exitCode: number | null
      signal: string | null
      timedOut: boolean
      leftovers?: string[]
      stdoutTail?: string
      stderrTail?: string
      stdout?: string
      stderr?: string
    }>(id, 'check-run')
    if (!run) {
      n = writeCitations(artifacts, ws, id, n)
      continue
    }
    if (run.exitCode === 0 && !run.timedOut && !run.leftovers?.length) continue
    const file = `failure-${++n}-${run.name.replace(/[^A-Za-z0-9._-]+/g, '_').slice(0, 60)}.txt`
    const text = [
      `check: ${run.name}`,
      `command: ${run.run}`,
      `commit: ${run.commit}`,
      `exit code: ${run.exitCode ?? `none (signal ${run.signal})`}${run.timedOut ? ' (timed out)' : ''}`,
      ...(run.leftovers?.length ? [`left running: ${run.leftovers.join(', ')}`] : []),
      '',
      '--- stdout (tail) ---',
      run.stdoutTail ?? (await outputText(artifacts, run.stdout)),
      '--- stderr (tail) ---',
      run.stderrTail ?? (await outputText(artifacts, run.stderr)),
    ].join('\n')
    const path = join(ws.inputs, file)
    checkSize(`failure ${file}`, Buffer.byteLength(text))
    writeFileSync(path, text, { mode: 0o400 })
    ws.listed.push({ name: `failure-${n}`, where: `${path} (failing check ${run.name}: command, exit code and output tail)` })
  }
}

/** Apply the change of `commit` to the worktree, uncommitted; on a conflict leave the worktree as it was. */
async function carryOver(work: string, commit: string): Promise<boolean> {
  try {
    await git(work, ['cherry-pick', '--no-commit', commit])
    return true
  } catch {
    await git(work, ['cherry-pick', '--quit']).catch(() => undefined)
    await git(work, ['reset', '--hard', 'HEAD']).catch(() => undefined)
    await git(work, ['clean', '-fdq']).catch(() => undefined)
    return false
  }
}

export const reopen: Reopen = {
  failure: (artifacts, ws, envelope) => writeFailingChecks(artifacts, ws, artifacts.requireContent<{ evidence?: string[] }>(envelope.id, 'verdict')),
  carried: async (ws, commit) =>
    (await carryOver(ws.work, commit))
      ? `commit ${commit}, your earlier change: already applied to the working directory, uncommitted, onto the starting commit (the new tip when the base moved on, else the Task's base, so a commit it made is not kept: commit nothing you want dropped); read the failure for what failed and fix what remains`
      : `commit ${commit}, your earlier change: it did not apply cleanly onto the new tip, so the working directory is the new tip without it; the base moved on, so carry the change over (git show or cherry-pick it) and never give up its intent`,
}
