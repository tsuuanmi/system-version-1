/** Unloading a row whose storage domain fails to close (an I/O error while draining) logs it; an unhandled rejection would end the Host. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Context } from '@deepseek-ai/cordis'
import { Artifacts } from '@system/artifacts'
import { memoryBlobStore, memoryRecordTable } from '../../testing/support/memory.ts'
import * as work from '../src/index.ts'
import { installRepoConfigSource } from '../src/repo-config-source.ts'

const unloadWithRejectingClose = async (apply: (ctx: never, config: never) => Promise<void>, config: object) => {
  const warnings: string[] = []
  const disposers: Array<() => void> = []
  const domain = {
    table: () => ({ get: () => undefined, put: async () => {}, list: () => [], delete: async () => {} }),
    close: () => Promise.reject(new Error('disk full')),
  }
  const ctx = {
    get: (name: string) => (name === 'storageDomain' ? { open: async () => domain } : undefined),
    effect: (setup: () => () => void) => void disposers.push(setup()),
    provide: () => {},
    on: () => () => {},
    logger: () => ({
      warn: (format: string, ...args: unknown[]) => void warnings.push([format, ...args].join(' ')),
      info: () => {},
      debug: () => {},
      error: () => {},
    }),
  }
  const unhandled: unknown[] = []
  const listener = (reason: unknown) => void unhandled.push(reason)
  process.on('unhandledRejection', listener)
  try {
    // The rest of the row may fail on this bare context; the domain's disposer is registered first and is what is tested.
    await apply(ctx as never, config as never).catch(() => {})
    assert.ok(disposers.length > 0, 'the domain disposer was registered')
    for (const dispose of disposers) dispose()
    await new Promise((resolve) => setImmediate(resolve))
    await new Promise((resolve) => setImmediate(resolve))
  } finally {
    process.off('unhandledRejection', listener)
  }
  return { unhandled, warnings }
}

test('work: a rejecting domain close on unload is logged, not an unhandled rejection', async () => {
  const { unhandled, warnings } = await unloadWithRejectingClose(work.apply as never, {})
  assert.deepEqual(unhandled, [])
  assert.ok(
    warnings.some((w) => /system_work/.test(w) && /disk full/.test(w)),
    warnings.join('\n'),
  )
})

test('a failed Work activation releases even nested kinds and disposal waits for domain close before remount', async () => {
  const root = new Context()
  const artifacts = new Artifacts(memoryRecordTable(), memoryBlobStore())
  const conflict = { kind: 'escaped-defect', schemaVersion: 1, blob: true as const }
  const release = artifacts.registerKind(conflict)
  const closing = Promise.withResolvers<void>()
  let slow = false
  let closed = 0
  const domain = {
    table: () => ({ get: () => undefined, list: () => [] }),
    async close() {
      if (slow) await closing.promise
      closed++
    },
  }
  const opened = Promise.withResolvers<void>()
  const ready = Promise.withResolvers<typeof domain>()
  let suspend = false
  root.provide('artifacts', artifacts)
  root.provide('storageDomain', {
    async open() {
      if (!suspend) return domain
      opened.resolve()
      return ready.promise
    },
  } as never)
  try {
    const bad = root.plugin(work, work.Config())
    await assert.rejects(bad.await(), /escaped-defect@1/)
    await bad.dispose()
    assert.throws(() => artifacts.registerKind(conflict), /escaped-defect@1/, 'the other owner must survive rollback')
    release()
    const next = root.plugin(work, work.Config())
    await next.await()
    slow = true
    let disposed = false
    const uninstall = next.dispose().then(() => {
      disposed = true
    })
    await new Promise((resolve) => setImmediate(resolve))
    assert.equal(disposed, false, 'disposal must join asynchronous storage teardown')
    closing.resolve()
    await uninstall
    assert.equal(closed, 2)
    const remount = root.plugin(work, work.Config())
    await remount.await()
    await remount.dispose()
    suspend = true
    const pending = root.plugin(work, work.Config())
    await opened.promise
    const unloaded = pending.dispose()
    ready.resolve(domain)
    await unloaded
    assert.equal(closed, 4, 'the domain returned after disposal was also closed')
  } finally {
    ready.resolve(domain)
    closing.resolve()
    await root.fiber.dispose()
    installRepoConfigSource(undefined)
  }
})
