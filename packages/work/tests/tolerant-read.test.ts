/** i-39: a stored Work with a key or shape this release does not know no longer stops `system_work` opening, and is frozen. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { DomainFacility } from '@deepseek-ai/dsh-storage-domain'
import { isTolerantReader } from '@system/artifacts/contract'
import { mergedWork } from '../../testing/support/records.ts'
import { NewerReleaseError, guardedWorkTable } from '../src/tolerant.ts'
import { ItemGate, type ClaimTable } from '../src/gate.ts'
import { readable, workDomain, type ItemIdsTable } from '../src/index.ts'

type Rows = Record<string, Record<string, unknown>>

/** A DSH domain facility over an in-memory unit holding `tables` as raw documents; `writes` records every putRecord. */
async function openOver(tables: Rows) {
  const writes: { table: string; key: string; value: unknown }[] = []
  const unit = {
    loadAll: async () => ({ tables, global: null }),
    putRecord: async (table: string, key: string, value: unknown) => {
      writes.push({ table, key, value })
    },
    deleteRecord: async () => {},
    deleteRecords: async () => {},
    close: async () => {},
  }
  const ctx = {
    storage: { backend: { get: () => ({ kv: { open: async () => unit } }) } },
    emit: () => {},
    logger: { warn() {}, error() {} },
  }
  const facility = new DomainFacility(ctx as never, { backend: 'memory' })
  const domain = await facility.open(workDomain)
  return { domain, writes }
}

const good = (id: string) => JSON.parse(JSON.stringify(mergedWork(id)))

test('a stored Work with an extra key reads without it and is frozen; one with an unknown event type or a wrong type is unreadable and does not stop the row', async () => {
  const extra = { ...good('work:extra'), futureKey: { a: 1 } }
  const withEventKey = good('work:eventkey')
  withEventKey.events[1].futureField = true
  const futureEvent = good('work:event')
  futureEvent.events.push({ type: 'from-the-future', seq: 99, at: 'now' })
  const wrongType = { ...good('work:wrong'), id: 5 }
  const { domain, writes } = await openOver({
    work: { 'work:ok': good('work:ok'), 'work:extra': extra, 'work:eventkey': withEventKey, 'work:event': futureEvent, 'work:wrong': wrongType },
    claims: { 'r/i-1': { repository: 'r', item: 'i-1', who: 'w', at: 'now', next: 1 } },
    item_ids: { r: { n: 3, more: true } },
  })
  const table = guardedWorkTable(domain.table('work') as never)
  assert.deepEqual([...table.keys()], ['work:ok'])
  assert.equal(table.get('work:ok')?.id, 'work:ok')
  for (const id of ['work:event', 'work:wrong', 'work:extra', 'work:eventkey']) assert.throws(() => table.get(id), NewerReleaseError)
  assert.deepEqual(
    table.newer().map((n) => [n.id, n.kind]),
    [
      ['work:event', 'unreadable'],
      ['work:eventkey', 'dropped-keys'],
      ['work:extra', 'dropped-keys'],
      ['work:wrong', 'unreadable'],
    ],
  )
  // frozen: nothing is written, the callback never runs
  const record = table.get('work:ok')!
  await assert.rejects(table.put('work:extra', record), NewerReleaseError)
  let ran = false
  await assert.rejects(
    table.update('work:extra', (c) => {
      ran = true
      return c
    }),
    NewerReleaseError,
  )
  await assert.rejects(table.put('work:event', record), NewerReleaseError)
  assert.equal(ran, false)
  assert.deepEqual(writes, [])
  // a Work that reads fully still writes
  await table.update('work:ok', (c) => c)
  assert.equal(writes.length, 1)
  // the other two tables of the row read through the same reader
  assert.equal(domain.table('item_ids').get('r') !== undefined, true)
})

test('every table schema of the Work row is a tolerant reader', () => {
  const tables: Record<string, { valueSchema: unknown }> = workDomain.tables
  const names = Object.keys(tables)
  assert.deepEqual(names.sort(), ['claims', 'commands', 'item_ids', 'items', 'repo_config', 'work'])
  for (const name of names) assert.ok(isTolerantReader(tables[name]!.valueSchema), `${name} reads strictly`)
})

test('an unreadable claim or item_ids row is neither replaced nor deleted nor read as absent', async () => {
  const bad = { repository: 5, item: 'p-3', who: 'w', at: 'now' }
  const key = 'r\np-3'
  const { domain, writes } = await openOver({
    claims: { [key]: bad, 'r\np-4': { repository: 'r', item: 'p-4', who: 'me', at: '2026-01-01T00:00:00.000Z' } },
    item_ids: { r: { n: 'three' }, s: { n: 4 } },
  })
  const claims = readable(domain.table('claims') as never) as unknown as Required<ClaimTable>
  const itemIds = readable(domain.table('item_ids') as never) as unknown as ItemIdsTable
  assert.equal(claims.unreadable(key), true)
  assert.equal(claims.unreadable('r\np-4'), false)
  assert.equal(itemIds.unreadable('r'), true)
  assert.equal(itemIds.unreadable('s'), false)
  assert.equal(itemIds.get('s')?.n, 4)
  await assert.rejects(claims.put(key, { repository: 'r', item: 'p-3', who: 'x', at: 'now' }))
  await assert.rejects(itemIds.put('r', { n: 9 }))
  assert.equal(await claims.delete(key), false)
  assert.equal(writes.length, 0)

  const gate = new ItemGate({ records: () => [], claims, readStatus: async () => ({}) as never })
  const caller = { operatorId: 'me' } as never
  for (const force of [false, true]) {
    await assert.rejects(gate.claim('r', 'p-3', caller, force), /needs a newer release/)
    await assert.rejects(gate.release('r', 'p-3', caller, force), /needs a newer release/)
  }
  assert.deepEqual(
    gate.claims().map((c) => [c.item, c.who]),
    [
      ['p-4', 'me'],
      ['p-3', 'a newer release'],
    ],
  )
  // a claim on another Item is unaffected
  await gate.claim('r', 'p-5', caller)
  await gate.release('r', 'p-4', caller)
  assert.deepEqual(
    writes.map((w) => w.key),
    ['r\np-5'],
  )
})
