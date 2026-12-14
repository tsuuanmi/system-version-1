/**
 * What the web Runtime asks of a Machine over `ssh` (machine.ts), against the `ssh` stand-in that runs the remote command on this
 * computer (packages/testing/support/fake-ssh.mjs): the probe's gaps and their fixes, `free` and `end` of an Account's lock. No browser starts.
 */
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import { TIMEOUT_DEFAULTS } from '../src/config.ts'
import { machineChromePath, machineSettings, probeMachine, shQuote, sshArgv, sshLink } from '../src/machine.ts'
import { CHROME_LOCK } from '../src/chrome.ts'
import { standInX11vncDir } from '../../testing/support/stand-in-x11vnc.ts'

const root = mkdtempSync(join(tmpdir(), 'system-machine-'))
const saved = { ...process.env }
after(() => {
  process.env = saved
  rmSync(root, { recursive: true, force: true })
})

const ssh = { host: 'machine.test', user: 'tester', identityFile: join(root, 'id'), knownHostsFile: join(root, 'known_hosts') }
const machine = (name: string, host = ssh.host) => machineSettings({ name, ssh: { ...ssh, host }, home: join(root, name) }, 'chatgpt', 'one')

before(() => {
  mkdirSync(join(root, 'bin'))
  writeFileSync(
    join(root, 'bin', 'ssh'),
    `#!/bin/sh\nexec '${process.execPath}' '${join(import.meta.dirname, '..', '..', 'testing', 'support', 'fake-ssh.mjs')}' "$@"\n`,
  )
  chmodSync(join(root, 'bin', 'ssh'), 0o755)
  writeFileSync(ssh.identityFile, 'key')
  writeFileSync(ssh.knownHostsFile, '')
  // The probe needs x11vnc on the Machine's PATH, which is this computer's: a runner without it gets a stand-in.
  const standIn = standInX11vncDir()
  process.env.PATH = `${join(root, 'bin')}:${standIn ? `${standIn}:` : ''}${process.env.PATH}`
})

/** A Machine home that holds the lock's Chrome, so the probe has nothing to fetch. */
function withChrome(home: string): void {
  const exe = machineChromePath(home)
  mkdirSync(join(exe, '..'), { recursive: true })
  writeFileSync(exe, '#!/bin/sh\n')
  chmodSync(exe, 0o755)
}

test('the ssh argv has BatchMode, strict host keys and the configured known_hosts and key, and nothing of the user ssh config', () => {
  const argv = sshArgv({ ...ssh, port: 2200 })
  assert.match(argv[0]!, /ssh$/)
  for (const option of ['BatchMode=yes', 'StrictHostKeyChecking=yes', `UserKnownHostsFile=${ssh.knownHostsFile}`, 'IdentitiesOnly=yes'])
    assert.ok(argv.includes(option), option)
  assert.deepEqual(argv.slice(argv.indexOf('-F'), argv.indexOf('-F') + 2), ['-F', '/dev/null'])
  assert.deepEqual(argv.slice(argv.indexOf('-p'), argv.indexOf('-p') + 2), ['-p', '2200'])
  assert.equal(argv.at(-1), 'tester@machine.test')
  assert.equal(shQuote("it's"), `'it'\\''s'`)
})

test("the probe passes a Machine with every tool and the lock's Chrome in place, and names the profile paths of the layout of chrome.ts", async () => {
  const m = machine('ready')
  withChrome(m.home)
  assert.equal(await probeMachine(m), undefined)
  assert.equal(m.profile, join(m.home, 'web', 'chatgpt', 'one'))
  assert.equal(m.lock, `${m.profile}.lock`)
  assert.ok(machineChromePath(m.home).startsWith(join(m.home, 'browsers', 'google-chrome', CHROME_LOCK.version)))
})

test('the probe names each gap with the command that fixes it', async () => {
  const m = machine('gaps', 'gaps.test')
  process.env.FAKE_SSH_LACKING = JSON.stringify({ 'gaps.test': ['Xvfb', 'flock', 'curl', 'wget'] })
  try {
    const reason = await probeMachine(m)
    assert.match(reason ?? '', /machine gaps \(tester@gaps\.test\) is not ready/)
    assert.match(reason ?? '', /Xvfb is not installed \(fix: sudo apt install xvfb\)/)
    assert.match(reason ?? '', /flock is not installed \(fix: sudo apt install util-linux\)/)
    // Chrome is missing and there is no fetcher to get it: said with its fix.
    assert.match(
      reason ?? '',
      /Chrome \S+ is not under .*gaps\/browsers\/google-chrome\/\S+ and the probe cannot fetch it \(fix: sudo apt install dpkg curl coreutils/,
    )
    assert.doesNotMatch(reason ?? '', /x11vnc/)
  } finally {
    delete process.env.FAKE_SSH_LACKING
  }
})

test('a Machine that cannot be reached over ssh is refused with the call that failed and the page to read', async () => {
  process.env.FAKE_SSH_DOWN = JSON.stringify(['down.test'])
  try {
    const reason = await probeMachine(machine('down', 'down.test'))
    assert.match(reason ?? '', /machine down .* could not be probed over ssh \(exit 255/)
    assert.match(reason ?? '', /BatchMode=yes -o StrictHostKeyChecking=yes -o UserKnownHostsFile=/)
    assert.match(reason ?? '', /docs\/operations\/machines\.md/)
  } finally {
    delete process.env.FAKE_SSH_DOWN
  }
})

test('free is true only when the lock can be taken; end signals only the processes that hold the lock file, then the lock is free', async () => {
  const m = machine('lock', 'lock.test')
  const link = sshLink(m, { timeouts: { ...TIMEOUT_DEFAULTS, close: 20 } })
  // No lock file yet: free.
  assert.equal(await link.free(), true)
  mkdirSync(join(m.lock, '..'), { recursive: true })
  const holder = spawn('flock', [m.lock, 'sleep', '600'], { stdio: 'ignore' })
  const bystander = spawn('sleep', ['600'], { stdio: 'ignore' })
  try {
    for (let i = 0; i < 200 && (await link.free()); i++) await new Promise((resolve) => setTimeout(resolve, 25))
    assert.equal(await link.free(), false)
    assert.equal(await link.end(), true)
    assert.equal(await link.free(), true)
    assert.equal(bystander.exitCode, null, 'a process that does not hold the lock file is left alone')
    assert.equal(bystander.signalCode, null)
  } finally {
    holder.kill('SIGKILL')
    bystander.kill('SIGKILL')
  }
})
