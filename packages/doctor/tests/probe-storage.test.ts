/**
 * The doctor's storage probe on a store several processes probe at once: each
 * `system doctor` writes a record and reads it back, and a record another
 * process wrote in between must not read as a failure (the concurrency smoke
 * test failed under load with "read back a different record").
 */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { probeStorage } from '../src/index.ts'

/** One shared table (the store), as every process's domain sees it; each put yields so probes interleave. */
function sharedStore() {
  const rows = new Map<string, { at: string }>()
  const context = () => ({
    get: (name: string) =>
      name === 'storage'
        ? { backend: { get: () => ({}) } }
        : {
            open: async () => ({
              table: () => ({
                put: async (key: string, value: { at: string }) => {
                  await new Promise((r) => setImmediate(r))
                  rows.set(key, value)
                },
                get: (key: string) => rows.get(key),
                delete: async (key: string) => rows.delete(key),
              }),
              close: async () => undefined,
            }),
          },
  })
  return { rows, context }
}

test('probes of one store running together all read back what they wrote', async () => {
  const { rows, context } = sharedStore()
  const results = await Promise.all(
    Array.from({ length: 8 }, async (_, i) => {
      await new Promise((r) => setTimeout(r, i)) // different timestamps
      return probeStorage(context() as never)
    }),
  )
  assert.deepEqual(
    results.map((r) => r.detail),
    results.map(() => 'durable write and read back'),
  )
  assert.equal(rows.size, 0, 'a probe leaves no record behind')
})

/** A context whose table throws `fail` from the named call; `calls` records the deletes and closes. */
function failingStore(fail: 'open' | 'put' | 'get' | 'delete' | 'close', message: string) {
  const calls = { deleted: [] as string[], closed: 0 }
  const boom = () => {
    throw new Error(message)
  }
  let saved: unknown
  const context = {
    get: (name: string) =>
      name === 'storage'
        ? { backend: { get: () => ({}) } }
        : {
            open: async () => {
              if (fail === 'open') boom()
              return {
                table: () => ({
                  put: async (_key: string, value: unknown) => {
                    saved = value
                    if (fail === 'put') boom()
                  },
                  get: () => {
                    if (fail === 'get') boom()
                    return fail === 'delete' ? undefined : saved
                  },
                  delete: async (key: string) => {
                    calls.deleted.push(key)
                    if (fail === 'delete') boom()
                  },
                }),
                close: async () => {
                  calls.closed++
                  if (fail === 'close') boom()
                },
              }
            },
          },
  }
  return { calls, context }
}

test('a failed storage operation or cleanup fails the probe and reports the cause', async () => {
  for (const fail of ['open', 'put', 'get', 'delete', 'close'] as const) {
    const { calls, context } = failingStore(fail, 'SQLITE_BUSY')
    const status = await probeStorage(context as never)
    assert.equal(status.ok, false, fail)
    assert.match(status.detail, /SQLITE_BUSY/, fail)
    if (fail === 'delete') assert.equal(status.detail, 'read back a different record; probe row not deleted: SQLITE_BUSY')
    if (fail === 'close') assert.equal(status.detail, 'probe domain not closed: SQLITE_BUSY')
    if (fail !== 'open') assert.equal(calls.closed, 1, `${fail}: close ran`)
    if (fail === 'get' || fail === 'close') assert.equal(calls.deleted.length, 1, `${fail}: row deleted`)
  }
})
