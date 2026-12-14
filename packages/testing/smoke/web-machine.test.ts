/**
 * A web Account whose browser runs on another Machine (ADR-0040), through the real Host and `system`, against the local fake ChatGPT
 * site. The Machine is this computer behind an `ssh` stand-in (packages/testing/support/fake-ssh.mjs) that runs the remote command
 * locally, so no second computer is needed. A headed Chrome that cannot start fails it (packages/testing/support/headed.ts).
 */
import assert from 'node:assert/strict'
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { spawn, spawnSync, type ChildProcess } from 'node:child_process'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import { repo, systemCli } from '../support/cli.ts'
import { CHROME, skipHeaded } from '../support/headed.ts'

const skip = skipHeaded
const serve = join(repo, 'packages', 'runtime-web', 'tests', 'serve-fake-chatgpt.ts')
const cli = systemCli('system-web-machine')
const { home } = cli
const system = (args: string[]) => cli.run(args, {})
const servers: ChildProcess[] = []
const lock = JSON.parse(readFileSync(join(repo, 'packages', 'runtime-web', 'chrome.lock.json'), 'utf8')) as {
  version: string
  packages: Record<string, { executable: string }>
}
const lockedExecutable = Object.values(lock.packages)[0]!.executable

// The Machines are directories of this computer; `ssh` is a script on the Host's PATH that runs the remote command here.
const bin = join(home, 'bin')
const log = join(home, 'ssh.log')
const machineHome = (name: string) => join(home, 'machines', name)
const calls = () =>
  readFileSync(log, 'utf8')
    .split('\n')
    .filter(Boolean)
    .map((line) => JSON.parse(line) as { options: string[]; user: string; host: string; port?: number; command: string })

async function site(options: object): Promise<string> {
  const server = spawn(process.execPath, [serve, JSON.stringify(options)], { stdio: ['ignore', 'pipe', 'inherit'] })
  servers.push(server)
  return new Promise<string>((resolve) => server.stdout!.once('data', (d) => resolve(String(d).trim())))
}

/** `Machine`'s home with the lock's Chrome in place: the probe finds it, so nothing is downloaded. */
function install(name: string): void {
  const exe = join(machineHome(name), 'browsers', 'google-chrome', lock.version, lockedExecutable)
  mkdirSync(join(exe, '..'), { recursive: true })
  writeFileSync(exe, `#!/bin/sh\nexec '${CHROME}' "$@"\n`)
  chmodSync(exe, 0o755)
}

before(async () => {
  if (skip) return
  mkdirSync(bin, { recursive: true })
  writeFileSync(join(bin, 'ssh'), `#!/bin/sh\nexec '${process.execPath}' '${join(repo, 'packages', 'testing', 'support', 'fake-ssh.mjs')}' "$@"\n`)
  chmodSync(join(bin, 'ssh'), 0o755)
  writeFileSync(join(home, 'known_hosts'), '')
  writeFileSync(join(home, 'id_test'), 'not a key')
  install('good')
  install('bare')
  const origin = await site({ answer: '```result\ncontent of result\nsecond line\n```' })
  assert.equal(system(['init']).status, 0)
  const row = (name: string, host: string) => `      - name: ${name}
        ssh: {host: ${host}, user: tester, port: 2222, identityFile: ${join(home, 'id_test')}, knownHostsFile: ${join(home, 'known_hosts')}}
        home: ${machineHome(name)}`
  writeFileSync(
    join(home, 'profiles', 'system', 'cordis.patch.yml'),
    `- id: runtime-web
  disabled: false
  config:
    machines:
${row('good', 'good.test')}
${row('bare', 'bare.test')}
    accounts:
      - ref: web/chatgpt/remote
        site: chatgpt
        machine: good
        capabilities: [research.remote]
        url: ${origin}/
        timeouts: {load: 20, answer: 30, stable: 0.5}
      - ref: web/chatgpt/bare
        site: chatgpt
        machine: bare
        capabilities: [research.bare]
        url: ${origin}/
        timeouts: {load: 20, answer: 30, stable: 0.5}
`,
  )
  await cli.start({ env: { PATH: `${bin}:${process.env.PATH}`, FAKE_SSH_LOG: log, FAKE_SSH_LACKING: JSON.stringify({ 'bare.test': ['x11vnc'] }) } })
})

after(async () => {
  await cli.stop()
  for (const server of servers) server.kill('SIGTERM')
  rmSync(home, { recursive: true, force: true })
})

/** `system workers` until the Account is no longer `registering`: the probe of its Machine runs after the Host starts. */
async function workerLine(ref: string): Promise<string> {
  for (;;) {
    const line = system(['workers'])
      .stdout.split('\n')
      .find((l) => l.startsWith(ref))
    if (line && !line.includes('registering')) return line
    await new Promise((resolve) => setTimeout(resolve, 200))
  }
}

test('through a real Host, an Account with a machine answers a research step on the fake Site with its Chrome started by the ssh stand-in', {
  skip,
  timeout: 180_000,
}, async () => {
  assert.match(await workerLine('web/chatgpt/remote'), /web\/chatgpt\/remote\s+available/)
  const task = system(['task', 'new', '--text', 'Say something about the fake topic.']).stdout.trim().split('\n').at(-1)!
  const ran = system(['work', 'submit', '--capability', 'research.remote', '--input', task])
  assert.equal(ran.status, 0, ran.stderr + ran.stdout)
  const record = JSON.parse(system(['work', 'show', ran.stdout.trim()]).stdout) as {
    state: { status: string; steps: { task: { outputs: { result: string } } } }
    events: { type: string; worker?: { ref: string } }[]
  }
  assert.equal(record.state.status, 'succeeded')
  assert.equal(record.events.find((e) => e.type === 'observed')?.worker?.ref, 'web/chatgpt/remote')
  assert.equal(system(['artifact', 'cat', record.state.steps.task.outputs.result]).stdout, 'content of result\nsecond line')
  // The profile is on the Machine, beside its lock file; Chrome ran there through one ssh command carrying the pipe, with no port.
  assert.ok(readFileSync(join(machineHome('good'), 'web', 'chatgpt', 'remote', 'Local State'), 'utf8').length > 0)
  const mine = calls().filter((c) => c.host === 'good.test')
  const launch = mine.filter((c) => c.command.includes('--remote-debugging-pipe'))
  assert.equal(launch.length, 1)
  assert.doesNotMatch(launch[0]!.command, /--remote-debugging-port/)
  for (const call of calls()) {
    assert.equal(call.user, 'tester')
    assert.equal(call.port ?? 2222, 2222)
    for (const option of ['BatchMode=yes', 'StrictHostKeyChecking=yes', `UserKnownHostsFile=${join(home, 'known_hosts')}`])
      assert.ok(call.options.includes(option), option)
  }
})

test('a Machine missing x11vnc refuses its Account and system workers names the gap and its fix', { skip, timeout: 120_000 }, async () => {
  const line = await workerLine('web/chatgpt/bare')
  assert.match(line, /unavailable/)
  assert.match(line, /machine bare/)
  assert.match(line, /x11vnc is not installed/)
  assert.match(line, /sudo apt install x11vnc/)
})

test('a lock file held on the Machine refuses the launch, and the Work fails as an adapter failure of the browser', { skip, timeout: 120_000 }, async () => {
  const lockFile = join(machineHome('good'), 'web', 'chatgpt', 'remote.lock')
  mkdirSync(join(lockFile, '..'), { recursive: true })
  const holder = spawn('flock', [lockFile, 'sleep', '600'], { stdio: 'ignore' })
  try {
    // Held once a second flock cannot take it (the exit code 1 of `flock -n`).
    while (spawnSync('flock', ['-n', lockFile, 'true']).status !== 1) await new Promise((resolve) => setTimeout(resolve, 50))
    const task = system(['task', 'new', '--text', 'Say something while the profile is held.']).stdout.trim().split('\n').at(-1)!
    const id = system(['work', 'submit', '--capability', 'research.remote', '--input', task]).stdout.trim()
    const shown = system(['work', 'show', id]).stdout
    const record = JSON.parse(shown) as { state: { status: string }; events: { type: string; failure?: { kind: string; cause?: string } }[] }
    assert.equal(record.state.status, 'failed', shown)
    assert.match(shown, /is held by a running Chrome/)
    assert.deepEqual(record.events.find((e) => e.type === 'observed' && e.failure)?.failure, { kind: 'adapter', cause: 'browser_failed' })
  } finally {
    holder.kill('SIGKILL')
  }
})
