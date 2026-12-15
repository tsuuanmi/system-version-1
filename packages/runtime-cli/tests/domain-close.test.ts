/** Unloading a row whose storage domain fails to close (an I/O error while draining) logs it; an unhandled rejection would end the Host. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { apply as applyRuntimeCli } from '../src/index.ts'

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

test('runtime-cli: a rejecting domain close on unload is logged, not an unhandled rejection', async () => {
  const { unhandled, warnings } = await unloadWithRejectingClose(applyRuntimeCli as never, { accounts: [] })
  assert.deepEqual(unhandled, [])
  assert.ok(
    warnings.some((w) => /system_agents/.test(w) && /disk full/.test(w)),
    warnings.join('\n'),
  )
})
