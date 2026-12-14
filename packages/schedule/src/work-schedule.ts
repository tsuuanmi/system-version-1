/** A firing of a `kind: work` Schedule (ADR-0046): one Work for the next question, skipped while the last one runs. */
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { NotAnswering, NotRunning, REFUSED, RpcError, UPGRADING } from '@system/host-protocol'
import type { HostClient } from '@system/host-protocol/client'
import { CLOCKS } from '@system/work/contract'
import { readWorkflowFile } from '@system/work/workflow-files'
import { bundledWorkflowPath } from '@system/workflows'
import type { ItemsIo } from './io.ts'
import { acquirePassLock } from './lock.ts'
import type { WorkSchedule } from './schedule.ts'

export interface WorkFiring {
  /** The Schedule's name (its file without `.yaml`). */
  name: string
  /** The install directory; the position is `<install>/schedule-state/<name>.json`. */
  install: string
  home: string
  now: () => Date
  waitForHostMs?: number
  waitIntervalMs?: number
}

interface Position {
  next: number
  work?: string
}

const isHostDown = (error: unknown): boolean =>
  error instanceof NotRunning || error instanceof NotAnswering || (error instanceof RpcError && error.code === UPGRADING)

/** The state file, or `{ next: 0 }` when absent; a file that is not JSON of the shape is an error, never reset. */
function readPosition(file: string): Position {
  let text: string
  try {
    text = readFileSync(file, 'utf8')
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return { next: 0 }
    throw error
  }
  let data: unknown
  try {
    data = JSON.parse(text)
  } catch (error) {
    throw new Error(`${file}: not JSON: ${(error as Error).message}`)
  }
  const map = data as Record<string, unknown> | null
  const shaped =
    typeof map === 'object' &&
    map !== null &&
    !Array.isArray(map) &&
    Object.keys(map).every((k) => k === 'next' || k === 'work') &&
    typeof map.next === 'number' &&
    Number.isInteger(map.next) &&
    map.next >= 0 &&
    (map.work === undefined || typeof map.work === 'string')
  if (!shaped) throw new Error(`${file}: not { next: number, work?: string }`)
  return map as unknown as Position
}

function writePosition(file: string, position: Position): void {
  mkdirSync(dirname(file), { recursive: true })
  const temp = `${file}.${process.pid}.tmp`
  writeFileSync(temp, `${JSON.stringify(position)}\n`)
  renameSync(temp, file)
}

/** Fire the Schedule once; returns the exit code. Throws what the caller turns into a failed pass. */
export async function fireWorkSchedule(host: HostClient, schedule: WorkSchedule, firing: WorkFiring, io: ItemsIo): Promise<number> {
  const date = firing.now().toISOString().slice(0, 10)
  const file = join(firing.install, 'schedule-state', `${firing.name}.json`)
  const skipped = (id: string, status: 'running' | 'held') =>
    io.out(`${date} ${firing.name}: skipped, Work ${id} ${status === 'held' ? 'held, needs the operator' : 'still running'}\n`)
  const lock = await acquirePassLock(firing.home, [join(firing.install, 'schedule-state', `${firing.name}.lock`)])
  try {
    if (lock.busy.length) {
      io.out(`${date} ${firing.name}: skipped, another firing is running\n`)
      return 0
    }
    const waitMs = firing.waitForHostMs ?? 0
    const intervalMs = firing.waitIntervalMs ?? Math.min(CLOCKS.scheduleHostWaitIntervalMs, waitMs || CLOCKS.scheduleHostWaitIntervalMs)
    let answered = false
    // The wait is as a Pass's: silence uses the bound up, an "upgrading" Host starts it again.
    const call = (async (method: string, params: unknown) => {
      let deadline = Date.now() + waitMs
      for (;;) {
        try {
          const result = await (host.call as (m: string, p: unknown) => Promise<unknown>)(method, params)
          answered = true
          return result
        } catch (error) {
          if (answered || waitMs <= 0 || !isHostDown(error)) throw error
          if (error instanceof RpcError && error.code === UPGRADING) deadline = Date.now() + waitMs
          const remaining = deadline - Date.now()
          if (remaining <= 0) throw error
          await new Promise<void>((done) => setTimeout(done, Math.min(intervalMs, remaining)))
        }
      }
    }) as HostClient['call']

    const position = readPosition(file)
    if (position.work !== undefined) {
      try {
        const record = await call('work.show', { workId: position.work })
        if (record.state.status === 'running' || record.state.status === 'held') {
          skipped(position.work, record.state.status)
          return 0
        }
      } catch (error) {
        // A Work the Host does not know (a refusal) does not skip; a Host that does not answer fails the firing.
        if (!(error instanceof RpcError && error.code === REFUSED)) throw error
      }
    }
    const workflow = readWorkflowFile(bundledWorkflowPath(schedule.workflow))
    const index = position.next % schedule.questions.length
    const question = schedule.questions[index]!
    const repository = schedule.repository ? { repository: schedule.repository } : {}
    let created = await call('task.new', { instructions: question, ...repository })
    if (question.includes('{base}')) {
      // The first Task learns the base (the freshly fetched tip). The stored one is made again from that very commit as `ref`
      // (an explicit commit is used as it is, never moved), so its recorded base and the SHA in its text are one commit.
      if (!created.base) throw new Error(`task.new returned no base for ${schedule.repository}, so {base} cannot be filled`)
      // `base` is the Artifact ID of a `git-tree@1` (one commit and its tree); its commit is the SHA.
      const shown = (await call('artifact.show', { id: created.base })) as { envelope?: { content?: { commit?: unknown } } }
      const commit = shown.envelope?.content?.commit
      if (typeof commit !== 'string' || !/^[0-9a-f]{40}$/.test(commit)) throw new Error(`the base ${created.base} names no commit`)
      created = await call('task.new', { instructions: question.replaceAll('{base}', commit), ref: commit, ...repository })
    }
    const submitted = await call('work.submit', { ...workflow, input: created.task, run: true })
    writePosition(file, { next: index + 1, work: submitted.id })
    io.out(`${JSON.stringify({ schedule: firing.name, question: index, work: submitted.id })}\n`)
    return 0
  } finally {
    await lock.release()
  }
}
