/**
 * i-40: the measurement a `load` failure stands on. A failure is `load` only with a pressure figure (Linux PSI, the `some` line's `avg10` of
 * `/proc/pressure/{cpu,io,memory}`, a kernel ABI format) over the Host's `loadPressureMax`; the one-minute load average is recorded, never decides.
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { z } from 'zod'

export const CHECK_LOAD_KIND = { kind: 'check-load', schemaVersion: 1 } as const

const RESOURCES = ['cpu', 'io', 'memory'] as const
const readingSchema = z.object({ cpu: z.number().optional(), io: z.number().optional(), memory: z.number().optional() }).strict()
export type PressureReading = z.infer<typeof readingSchema>

export const checkLoadSchema = z
  .object({
    /** The Host's `loadPressureMax` the readings were compared with. */
    bound: z.number(),
    /** The reading when the checks started; null when the machine has no `/proc/pressure`. */
    start: readingSchema.nullable(),
    /** The reading when `decide` decided; null when none was taken or the machine has none. */
    decision: readingSchema.nullable(),
    /** The one-minute load average, recorded only. */
    loadAverage1m: z.number().nullable(),
  })
  .strict()
export type CheckLoad = z.infer<typeof checkLoadSchema>

const read = (path: string): string | undefined => {
  try {
    return readFileSync(path, 'utf8')
  } catch {
    return undefined
  }
}

/** The `some avg10` of each pressure file under `root` (`/proc`); undefined when none can be read. */
export function readPressure(root = '/proc'): PressureReading | undefined {
  const reading: PressureReading = {}
  for (const resource of RESOURCES) {
    const line = read(join(root, 'pressure', resource))
      ?.split('\n')
      .find((l) => l.startsWith('some '))
    const value = line ? Number(/\savg10=(\d+(?:\.\d+)?)(?:\s|$)/.exec(line)?.[1]) : Number.NaN
    if (Number.isFinite(value)) reading[resource] = value
  }
  return Object.keys(reading).length ? reading : undefined
}

/** The one-minute load average under `root`; undefined when unreadable. */
export function readLoadAverage(root = '/proc'): number | undefined {
  const field = read(join(root, 'loadavg'))?.trim().split(/\s+/, 1)[0]
  if (!field || !/^\d+(?:\.\d+)?$/.test(field)) return undefined
  const value = Number(field)
  return Number.isFinite(value) ? value : undefined
}

/** Whether any resource of `reading` is over `bound`; no reading is never over. */
export const overBound = (reading: PressureReading | undefined, bound: number): boolean => !!reading && RESOURCES.some((r) => (reading[r] ?? -Infinity) > bound)
