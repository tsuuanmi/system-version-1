/** Account registration and storage must share the Cordis row's lifetime, including a failed or interrupted startup. */
import assert from 'node:assert/strict'
import { rmSync } from 'node:fs'
import { test } from 'node:test'
import { Context } from '@deepseek-ai/cordis'
import { observed } from '../../testing/support/accounts-view.ts'
import { tempDir } from '../../testing/support/accounts.ts'
import { apply, inject, type AccountConfig } from '../src/index.ts'

const account: AccountConfig = { ref: 'claude-code/one', runtime: 'claude-code', capabilities: ['research'] }

test('runtime-cli removes provisional listings on startup failure and logs a rejected close', async () => {
  const capabilities = observed()
  const warnings: string[] = []
  const disposers: Array<() => Promise<void>> = []
  let opens = 0
  const storageDomain = {
    async open() {
      if (++opens === 1) throw new Error('storage offline')
      return {
        table: () => ({ get: () => undefined }),
        close: () => Promise.reject(new Error('disk full')),
      }
    },
  }
  const services: Record<string, unknown> = { capabilities, storageDomain }
  const ctx = {
    get: (key: string) => services[key],
    effect: (setup: () => () => Promise<void>) => disposers.push(setup()),
    logger: () => ({ warn: (...args: unknown[]) => warnings.push(args.join(' ')) }),
  } as never
  await assert.rejects(apply(ctx, { accounts: [account], quotaCeilingPercent: 0 }), /quotaCeilingPercent/)
  assert.equal(opens, 0)
  assert.deepEqual(await capabilities.statuses(), [])
  await assert.rejects(apply(ctx, { accounts: [account] }), /storage offline/)
  assert.deepEqual(await capabilities.statuses(), [])
  await apply(ctx, { accounts: [] })
  for (const dispose of disposers) await dispose()
  assert.equal(warnings.length, 1)
  assert.match(warnings[0]!, /system_agents.*disk full/)
})

test('disposing a Cordis row waits for storage and never registers an Account after a suspended startup', async (t) => {
  const claudeHome = tempDir()
  t.after(() => rmSync(claudeHome, { recursive: true, force: true }))
  for (const stop of ['open', 'executable', 'adapter', 'mounted']) {
    const root = new Context()
    const paused = Promise.withResolvers<void>()
    const resume = Promise.withResolvers<void>()
    const events: string[] = []
    const pause = async (at: string) => {
      if (stop !== at) return
      paused.resolve()
      await resume.promise
    }
    const capabilities = observed(() => events.push('registered'))
    root.provide('capabilities', capabilities as never)
    root.provide('artifacts', {} as never)
    root.provide('storageDomain', {
      async open() {
        await pause('open')
        return {
          table: () => ({ get: () => undefined }),
          async close() {
            events.push('closing')
            await new Promise((resolve) => setImmediate(resolve))
            events.push('closed')
          },
        }
      },
    } as never)
    root.provide('subprocess', {
      async resolveExecutable() {
        await pause('executable')
        return 'unused'
      },
    } as never)
    root.provide('credentials', {
      async describe() {
        await pause('adapter')
        return { configured: true }
      },
    } as never)
    try {
      const row = root.plugin({ inject, apply }, { accounts: [{ ...account, claudeHome }] })
      if (stop === 'mounted') await row
      else {
        await paused.promise
        assert.equal((await capabilities.statuses()).length, 1)
      }
      const disposed = row.dispose()
      resume.resolve()
      await disposed
      assert.deepEqual(events, stop === 'mounted' ? ['registered', 'closing', 'closed'] : ['closing', 'closed'], stop)
      assert.equal(capabilities.available().workers.size, 0, stop)
      assert.deepEqual(await capabilities.statuses(), [], stop)
    } finally {
      resume.resolve()
      await root.fiber.dispose()
    }
  }
})
