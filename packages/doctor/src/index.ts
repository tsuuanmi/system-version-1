/**
 * The doctor row: provides the `doctor` service, what `system doctor` reads about this composition. The rows come from the Loader's
 * entries, so a row a profile patch adds is reported without a list of rows in the code.
 */
import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
import type { Context } from '@deepseek-ai/cordis'
import Schema from '@deepseek-ai/schemastery'
import type { Storage } from '@deepseek-ai/dsh-storage'
import { defineDomain, domainTable, type DomainFacility } from '@deepseek-ai/dsh-storage-domain'
import { z } from 'zod'
import { profileMigrationOfFiles } from './profile-migration.ts'
import { REQUIRED_BACKEND, REQUIRED_ROWS, type DoctorService, type RowStatus, type StorageStatus } from './contract.ts'
import { checkStore } from './store-check.ts'

export * from './contract.ts'

export const name = 'system-doctor'

/** A domain whose records the doctor writes, reads back and deletes, one per probe. */
const doctorDomain = defineDomain({
  name: 'system_doctor',
  version: 1,
  tables: { probe: domainTable(z.object({ at: z.string() })) },
})

/**
 * Write a record and read it back. The key is this probe's own: every `system` command probes the one store, and a
 * shared key let another process's write land between this write and read ("read back a different record" under load).
 */
export async function probeStorage(ctx: Pick<Context, 'get'>): Promise<StorageStatus> {
  const hub = ctx.get('storage') as Storage | undefined
  const domains = ctx.get('storageDomain')
  if (!hub || !domains) return { ok: false, backend: REQUIRED_BACKEND, detail: 'storage services unavailable' }
  try {
    hub.backend.get(REQUIRED_BACKEND)
  } catch (error) {
    return { ok: false, backend: REQUIRED_BACKEND, detail: `backend not registered: ${(error as Error).message}` }
  }
  let domain: Awaited<ReturnType<DomainFacility['open']>> | undefined
  const failures: string[] = []
  const reason = (error: unknown) => (error instanceof Error ? error.message : String(error))
  try {
    domain = await domains.open(doctorDomain)
    const table = domain.table('probe')
    const at = new Date().toISOString()
    const key = `probe-${process.pid}-${randomUUID()}`
    await table.put(key, { at })
    try {
      const read = table.get(key) as { at?: string } | undefined
      if (read?.at !== at) failures.push('read back a different record')
    } catch (error) {
      failures.push(reason(error))
    }
    // A successful write always needs cleanup. Neither cleanup error should hide the original failure.
    try {
      await table.delete(key)
    } catch (error) {
      failures.push(`probe row not deleted: ${reason(error)}`)
    }
  } catch (error) {
    failures.push(reason(error))
  } finally {
    try {
      await domain?.close()
    } catch (error) {
      failures.push(`probe domain not closed: ${reason(error)}`)
    }
  }
  return { ok: failures.length === 0, backend: REQUIRED_BACKEND, detail: failures.length ? failures.join('; ') : 'durable write and read back' }
}

/** Item rt-4: a profile that patches the old rows, or lists a web Account under the CLI row, does not start (ADR-0018 decision 5). Read from the patch files dsh read, never rewritten. */
function profileProblem(ctx: Context): string | undefined {
  const profile = ctx.get('profileContext')
  return profile && profileMigrationOfFiles([profile.patchPath, join(profile.home, 'cordis.patch.yml')], profile.overlays.flat())
}

/** The part of the Loader (cordis-plugin-loader) the doctor reads: its entries, and whether each one's plugin is running. */
interface LoaderView {
  entries(): Iterable<{ disabled: boolean; fiber?: { state: number }; subtree?: unknown; options: { id: string; name: string; group?: boolean | null } }>
}
/** `FiberState.ACTIVE` of @deepseek-ai/cordis, a const enum the doctor does not import. */
const ACTIVE = 2

/** Every row of the effective composition in the Loader's order, then each required row the composition lacks altogether. */
export function rowsOf(loader: LoaderView | undefined): RowStatus[] {
  const rows: RowStatus[] = []
  for (const entry of loader?.entries() ?? []) {
    // A group or an include only holds the rows of its own tree, which `entries()` lists on their own; a row is named by its profile id.
    if (entry.options.group || entry.subtree) continue
    const id = entry.options.id
    const disabled = entry.disabled
    rows.push({
      id,
      name: entry.options.name,
      mounted: !disabled && entry.fiber?.state === ACTIVE,
      ...(disabled ? { disabled } : {}),
      required: REQUIRED_ROWS.includes(id),
    })
  }
  for (const id of REQUIRED_ROWS) if (!rows.some((row) => row.id === id)) rows.push({ id, name: id, mounted: false, required: true })
  return rows
}

/** The row has no configuration; a config that is not an object is refused at activation. */
export interface Config {}
export const Config: Schema<Config> = Schema.object({})

export function apply(ctx: Context, _config: Config): void {
  // Optional services are read when asked, so a composition without one still answers (and names it).
  ctx.provide('doctor', {
    rows: () => rowsOf(ctx.get('loader' as never) as LoaderView | undefined),
    probeStorage: () => probeStorage(ctx),
    checkStore: () => {
      const work = ctx.get('work')
      const artifacts = ctx.get('artifacts')
      if (!work || !artifacts) throw new Error('the work and artifacts services are not available (run `system doctor`)')
      return checkStore({ works: work.records(), artifacts, newer: work.newer(), newerArtifacts: artifacts.newer() })
    },
    profileProblem: () => profileProblem(ctx),
  })
}
