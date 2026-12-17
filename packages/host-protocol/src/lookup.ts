import type { Host, WorkRecord } from '@system/work'
import { REFUSED, RpcError } from './index.ts'

/** The Work record of `id`, or a refusal naming it. */
export const known = (host: Host, id: string): WorkRecord => {
  const record = host.view.get(id)
  if (!record) throw new RpcError(REFUSED, `no Work ${id}`, { missingWork: id })
  return record
}
