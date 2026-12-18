/** A firing of a `kind: work` Schedule (ADR-0046): one Work for the next question, skipped while the last one runs. */
import { randomUUID } from 'node:crypto'
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { isDeepStrictEqual } from 'node:util'
import { NotAnswering, NotRunning, REFUSED, RpcError, UPGRADING } from '@system/host-protocol'
import { caller, type HostClient } from '@system/host-protocol/client'
import { CLOCKS, callerSchema, contentIdSchema, z } from '@system/work/contract'
import { readWorkflowFile } from '@system/work/workflow-files'
import { bundledWorkflowPath } from '@system/workflows'
import type { ItemsIo } from './io.ts'
import { acquirePassLock } from './lock.ts'
import { canonicalRepo } from './repository.ts'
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

// Keep just one unacknowledged command, never Work status. An older caller rejects the extra key instead of submitting anew.
const pendingSchema = z.strictObject({
  question: z.number().int().nonnegative(),
  home: z.string().min(1),
  caller: callerSchema,
  commandId: z.uuidv4(),
  input: contentIdSchema,
  workflow: z.string().min(1),
  uses: z.record(z.string(), z.string()),
})
const positionSchema = z.strictObject({
  next: z.number().int().nonnegative(),
  work: z.string().optional(),
  pending: pendingSchema.optional(),
})
type Position = z.infer<typeof positionSchema>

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
  const position = positionSchema.safeParse(data)
  if (!position.success) throw new Error(`${file}: not { next: number, work?: string, pending?: submit command }`)
  return position.data
}

function writePosition(file: string, position: Position): void {
  mkdirSync(dirname(file), { recursive: true })
  const temp = `${file}.${randomUUID()}.tmp`
  writeFileSync(temp, `${JSON.stringify(position)}\n`, { flag: 'wx', mode: 0o600, flush: true })
  renameSync(temp, file)
}

/** Fire the Schedule once; returns the exit code. Throws what the caller turns into a failed pass. */
export async function fireWorkSchedule(host: HostClient, schedule: WorkSchedule, firing: WorkFiring, io: ItemsIo): Promise<number> {
  const date = firing.now().toISOString().slice(0, 10)
  const file = join(firing.install, 'schedule-state', `${firing.name}.json`)
  const skipped = (id: string, status: 'running' | 'held') =>
    io.out(`${date} ${firing.name}: skipped, Work ${id} ${status === 'held' ? `held; inspect with system work show ${id}` : 'still running'}\n`)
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

    const home = canonicalRepo(join(firing.home, 'system'))
    const submit = async ({ question, caller: who, home: originalHome, ...params }: z.infer<typeof pendingSchema>) => {
      if (originalHome !== home || !isDeepStrictEqual(who, caller())) throw new Error(`${file}: pending submit needs its original Host home and caller`)
      const submitted = await call('work.submit', { ...params, run: true })
      const admitted = submitted.events?.[0]
      const receipt = submitted.receipts?.find((r) => r.commandId === params.commandId)
      if (
        typeof submitted.id !== 'string' ||
        !submitted.id ||
        receipt?.result.workId !== submitted.id ||
        admitted?.type !== 'admitted' ||
        admitted.input !== params.input ||
        !isDeepStrictEqual(admitted.caller, who)
      )
        throw new Error(`${file}: Work does not acknowledge the pending submit`)
      writePosition(file, { next: question + 1, work: submitted.id })
      io.out(`${JSON.stringify({ schedule: firing.name, question, work: submitted.id })}\n`)
      return 0
    }
    const position = readPosition(file)
    // Recover before reading a possibly edited question or a different release's bundled Workflow.
    if (position.pending) return await submit(position.pending)
    if (position.work !== undefined) {
      try {
        const record = await call('work.show', { workId: position.work })
        if (record.state.status === 'running' || record.state.status === 'held') {
          skipped(position.work, record.state.status)
          return 0
        }
      } catch (error) {
        // Only an explicitly missing Work lets us proceed. A refused handshake says nothing about the previous Work.
        if (!(error instanceof RpcError && error.code === REFUSED && isDeepStrictEqual(error.data, { missingWork: position.work }))) throw error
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
    // Even a refusal can follow admission. Save the exact retry before sending and only advance on a reply.
    const pending = pendingSchema.parse({ question: index, home, caller: caller(), commandId: randomUUID(), input: created.task, ...workflow })
    writePosition(file, { ...position, pending })
    return await submit(pending)
  } finally {
    await lock.release()
  }
}
