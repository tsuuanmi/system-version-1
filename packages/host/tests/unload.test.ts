/**
 * hard-2: disposing the `system-host` row closes the serving Host (both sockets, the lock), as a plugin unload does.
 */
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { after, test } from 'node:test'
import { Context } from '@deepseek-ai/cordis'
import { connectHello, VERSION } from '@system/host-protocol'
import { operatorSocketPath, socketPath } from '@system/host-protocol/socket'
import { fixture } from '../../testing/support/fixture.ts'
import * as hostProcess from '../src/index.ts'

// A socket path is limited to about 100 bytes, and tmpdir() may be longer.
const base = mkdtempSync('/tmp/sh-')
after(() => rmSync(base, { recursive: true, force: true }))

test('disposing the row closes both sockets and releases the lock', { timeout: 120_000 }, async () => {
  const home = join(base, 'home')
  mkdirSync(home)
  const root = new Context()
  root.provide('dshHomePath', ((...segments: string[]) => join(home, ...segments)) as never)
  root.provide('artifacts', {} as never)
  root.provide('capabilities', {} as never)
  root.provide('work', { startHost: (at: string, more?: object) => fixture().startHost(at, more as never) } as never)
  const writes: string[] = []
  const mount = (source: string) =>
    root.provide('credentials', {
      describe: async () => ({ configured: true, writable: true, source }),
      set: async () => {
        writes.push(source)
      },
    } as never)
  const remove = mount('A')
  const fiber = (root.plugin as (plugin: unknown, config: unknown) => { dispose(): unknown })(hostProcess, {})
  await new Promise((resolve) => setImmediate(resolve))
  const exited = root.get('hostProcess')!.run()
  const listening = Promise.withResolvers<void>()
  const probe = setInterval(() => {
    if (existsSync(operatorSocketPath(home))) listening.resolve()
  }, 20)
  try {
    await Promise.race([listening.promise, exited])
    assert.equal(existsSync(socketPath(home)), true, 'the Host serves')
    const client = await connectHello(operatorSocketPath(home), { version: VERSION, caller: { type: 'human', operatorId: 'test' } })
    try {
      const name = 'SYNTHETIC'
      const status = () => client.call('credentials.status', { names: [name] })
      const set = () => client.call('credentials.set', { name, value: 'fixture' })
      const expected = (source: string) => [{ name, configured: true, writable: true, source }]
      assert.deepEqual(await status(), expected('A'))
      await set()
      await remove()
      await assert.rejects(status(), { code: -32601 })
      await assert.rejects(set(), { code: -32601 })
      mount('B')
      assert.deepEqual(await status(), expected('B'))
      await set()
      assert.deepEqual(writes, ['A', 'B'])
    } finally {
      client.close()
    }
  } finally {
    clearInterval(probe)
    await fiber.dispose()
  }
  assert.equal(await exited, 0, 'run settles with the stop')
  assert.equal(existsSync(socketPath(home)), false, 'the socket file is gone')
  assert.equal(existsSync(operatorSocketPath(home)), false, 'the operator socket file is gone')
  const again = await fixture().startHost(home) // the lock is free: a second Host of the home starts
  await again.close()
})
