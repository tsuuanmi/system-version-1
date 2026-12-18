import assert from 'node:assert/strict'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { after, test } from 'node:test'
import { fixture } from '../../testing/support/fixture.ts'
import type { Services } from '@system/host-protocol/operations'
import { operatorSocketPath, socketPath } from '@system/host-protocol/socket'
import { continueHeld, serveHost } from '../src/serve.ts'

// A socket path is limited to about 100 bytes, and tmpdir() may be longer.
const base = mkdtempSync('/tmp/sh-')
after(() => rmSync(base, { recursive: true, force: true }))
let count = 0
const fresh = () => {
  const path = join(base, `h${count++}`)
  mkdirSync(path)
  return path
}

test('something that is not a socket at the path is not removed', { timeout: 120_000 }, async () => {
  const home = fresh()
  mkdirSync(join(home, 'system'))
  writeFileSync(socketPath(home), 'mine')
  const host = await fixture().startHost(home)
  await assert.rejects(serveHost({ host, home, services: {} as Services, log: () => {} }), /EADDRINUSE/)
  assert.equal(existsSync(socketPath(home)), true)
  await host.close()
})

test('the Host makes the operator socket and its directory itself, mode 0700, even where the directory exists with another mode (an update from a release without it)', {
  timeout: 120_000,
}, async () => {
  const home = fresh()
  const dir = join(home, 'system', 'operator')
  mkdirSync(dir, { recursive: true })
  chmodSync(dir, 0o755)
  const host = await fixture().startHost(home)
  const serving = await serveHost({ host, home, services: {} as Services, log: () => {} })
  assert.equal(statSync(dir).mode & 0o777, 0o700)
  assert.equal(statSync(operatorSocketPath(home)).isSocket(), true)
  await serving.stop()
})

test('a home whose socket path is too long for a Unix socket is refused with the fix', { timeout: 120_000 }, async () => {
  const home = join(fresh(), 'x'.repeat(100))
  mkdirSync(home)
  const host = await fixture().startHost(home)
  await assert.rejects(serveHost({ host, home, services: {} as Services, log: () => {} }), /too long for a Unix socket.*shorter DSH_HOME/)
  await host.close()
})

test('a Host whose process outlives its stop is made to exit with its status, naming what kept it alive', async () => {
  const { exitWithin } = await import('../src/serve.ts')
  // Something left open after the stop, as a timer of a row or an idle connection may be.
  const lingering = setInterval(() => {}, 1000)
  const lines: string[] = []
  try {
    const exited = new Promise<number>((resolve) => {
      const timer = exitWithin(75, { graceMs: 20, log: (line) => lines.push(line), exit: resolve })
      assert.equal(timer.hasRef(), false, 'the backstop itself never keeps the process alive')
    })
    assert.equal(await exited, 75)
    assert.match(lines.join('\n'), /still running 0\.02 s after it stopped; exiting 75; open: .*Timeout/)
  } finally {
    clearInterval(lingering)
  }
})

test("an upgrade started by a client's hello that rejects is logged as upgrade failed and raises no unhandled rejection", { timeout: 120_000 }, async () => {
  const { connectHello } = await import('@system/host-protocol')
  const home = fresh()
  const real = await fixture().startHost(home)
  const host = Object.create(real, {
    view: {
      value: Object.create(real.view, {
        drain: {
          value: async () => {
            throw new Error('drain broke')
          },
        },
      }),
    },
  })
  const lines: string[] = []
  const unhandled: unknown[] = []
  const onUnhandled = (reason: unknown) => unhandled.push(reason)
  process.on('unhandledRejection', onUnhandled)
  const serving = await serveHost({
    host,
    home,
    services: {} as Services,
    log: (line) => lines.push(line),
    version: 'code-1',
    codeVersion: () => 'code-2',
    building: () => false,
    upgradePoll: 3_600_000,
  })
  try {
    const caller = { type: 'human', operatorId: 'tan' } as const
    await assert.rejects(connectHello(socketPath(home), { version: 'code-2', caller, retry: 0 }))
    for (let tries = 0; tries < 500 && !lines.some((line) => line.startsWith('upgrade failed:')); tries++) await new Promise((r) => setTimeout(r, 10))
    await new Promise((r) => setTimeout(r, 20))
    assert.ok(lines.includes('upgrade failed: drain broke'), lines.join('\n'))
    assert.deepEqual(unhandled, [])
  } finally {
    process.off('unhandledRejection', onUnhandled)
    await serving.stop()
  }
})

const changedCode = { version: 'code-1', codeVersion: () => 'code-2', building: () => false, upgradePoll: 10 }

test('concurrent stops during a drain close the Host once: a failed close logs and exits 1 without rejecting either stop', { timeout: 120_000 }, async (t) => {
  const home = fresh()
  const host = await fixture().startHost(home)
  const drained = Promise.withResolvers<void>()
  const drain = t.mock.method(host.view, 'drain', () => drained.promise)
  const held = t.mock.method(host.view, 'held')
  const close = t.mock.method(host, 'close', async () => {
    throw new Error('close broke')
  })
  const lines: string[] = []
  t.mock.timers.enable({ apis: ['setInterval'] })
  const serving = await serveHost({ host, home, services: {} as Services, log: (line) => lines.push(line), ...changedCode })
  try {
    t.mock.timers.tick(2 * changedCode.upgradePoll)
    // The signal handler and row disposer race before the upgrade can collect held Works.
    const stop = () => serving.stop().then(() => close.mock.callCount())
    const stopped = Promise.all([stop(), stop()])
    drained.resolve()
    assert.deepEqual(await stopped, [1, 1], 'both callers wait for the same close')
    assert.equal(drain.mock.callCount(), 1)
    assert.equal(held.mock.callCount(), 0)
    assert.equal(await serving.exited, 1)
    assert.ok(lines.includes('stop failed: close broke'), lines.join('\n'))
    assert.equal(lines.includes('stopped'), false, 'a failed stop is not reported as stopped')
  } finally {
    close.mock.restore()
    await host.close()
  }
})

test('a missing upgrade handoff is silent; an unreadable one does not interrupt startup or get discarded', (t) => {
  const home = fresh()
  const file = join(home, 'system', 'upgrade.json')
  mkdirSync(join(home, 'system'))
  const resume = t.mock.fn((works: string[]) => works)
  const lines: string[] = []
  const options = { host: { resume }, home, log: (line: string) => lines.push(line) }
  continueHeld(options)
  assert.equal(lines.length, 0)
  // The failed handoff below leaves this directory in place for the next start.
  mkdirSync(file)
  continueHeld(options)
  assert.equal(resume.mock.callCount(), 0)
  assert.equal(statSync(file).isDirectory(), true)
  assert.equal(lines.length, 1)
  assert.ok(lines[0]!.startsWith('could not read upgrade.json:'))
})

test('a malformed upgrade handoff cannot interrupt startup or resume a partial list of Works', (t) => {
  const home = fresh()
  mkdirSync(join(home, 'system'))
  const resume = t.mock.fn((works: string[]) => works)
  const file = join(home, 'system', 'upgrade.json')
  const lines: string[] = []
  const options = { host: { resume }, home, log: (line: string) => lines.push(line) }
  for (const data of ['{}', '{"works":"work:a"}', '{"works":["work:a",null]}', '{"works":[""]}', '{']) {
    writeFileSync(file, data)
    continueHeld(options)
    assert.equal(existsSync(file), false)
    assert.equal(resume.mock.callCount(), 0)
    assert.ok(lines.pop()?.includes('upgrade.json'))
  }
  writeFileSync(file, JSON.stringify({ works: ['work:a'] }))
  continueHeld(options)
  continueHeld(options)
  assert.deepEqual(
    resume.mock.calls.map((call) => call.arguments),
    [[['work:a']]],
  )
})

for (const stage of ['held', 'write'] as const) {
  test(`failed upgrade handoff (${stage}) still closes the Host and exits 1`, { timeout: 120_000 }, async (t) => {
    const home = fresh()
    const host = await fixture().startHost(home)
    t.after(() => host.close())
    const close = t.mock.method(host, 'close')
    const collecting = Promise.withResolvers<void>()
    t.mock.method(host.view, 'held', async () => {
      collecting.resolve()
      if (stage === 'held') throw new Error('held broke')
      return []
    })
    const lines: string[] = []
    t.mock.timers.enable({ apis: ['setInterval'] })
    const serving = await serveHost({ host, home, services: {} as Services, log: (line) => lines.push(line), ...changedCode })
    // A directory at the handoff path makes the atomic rename fail even as root.
    if (stage === 'write') mkdirSync(join(home, 'system', 'upgrade.json'))
    t.mock.timers.tick(2 * changedCode.upgradePoll)
    await collecting.promise
    await serving.stop() // the row's disposer joins an irreversible upgrade; it must not reject
    assert.equal(await serving.exited, 1)
    assert.ok(
      lines.some((line) => line.startsWith('upgrade failed:') && line.includes(stage === 'held' ? 'held broke' : 'upgrade.json')),
      lines.join('\n'),
    )
    assert.equal(close.mock.callCount(), 1)
    const next = await fixture().startHost(home) // the same home can be locked again immediately
    await next.close()
  })
}
