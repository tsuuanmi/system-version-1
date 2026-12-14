/**
 * A web Account whose browser runs on another Machine (ADR-0040), through the real Host and `system`, against the local fake ChatGPT
 * site. The Machine is this computer behind an `ssh` stand-in (packages/testing/support/fake-ssh.mjs) that runs the remote command
 * locally, so no second computer is needed. A headed Chrome that cannot start fails it (packages/testing/support/headed.ts).
 */
import assert from 'node:assert/strict'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { spawn, spawnSync, type ChildProcess } from 'node:child_process'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import { repo, systemCli } from '../support/cli.ts'
import { CHROME, skipHeaded } from '../support/headed.ts'
import { hasX11vnc, standInX11vncDir } from '../support/stand-in-x11vnc.ts'

const skip = skipHeaded
// A Machine's probe needs x11vnc; where this computer has none the Machines get a stand-in, and the test that really runs it skips.
const realVnc = hasX11vnc()
const standIn = standInX11vncDir()
const skipVnc = skip || (realVnc ? false : 'x11vnc is not on PATH')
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

/** A profile with a sign-in's files: a `Local State`, a binary cookie database and the stale lock a killed Chrome leaves. */
function seedProfile(root: string, name: string): void {
  const dir = join(root, 'web', 'chatgpt', name)
  mkdirSync(join(dir, 'Default'), { recursive: true })
  writeFileSync(join(dir, 'Local State'), '{"seed":1}')
  writeFileSync(join(dir, 'Default', 'Cookies'), Buffer.from(Array.from({ length: 4096 }, (_, i) => (i * 7 + name.length) % 256)))
  symlinkSync('gone-1234', join(dir, 'SingletonLock'))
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
  install('dest')
  install('stale')
  // Profiles that are signed in already, in the places the config does not name: `mover` and `old` are on `good`, `busy` is on both.
  seedProfile(machineHome('good'), 'mover')
  seedProfile(machineHome('good'), 'old')
  seedProfile(machineHome('good'), 'busy')
  const slow = await site({ thinkMs: 600_000 })
  const origin = await site({ answer: '```result\ncontent of result\nsecond line\n```' })
  assert.equal(system(['init']).status, 0)
  seedProfile(join(home, 'system'), 'busy')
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
${row('dest', 'dest.test')}
${row('stale', 'stale.test')}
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
      - ref: web/chatgpt/mover
        site: chatgpt
        machine: dest
        capabilities: [research.mover]
        url: ${origin}/
        timeouts: {load: 20, answer: 30, stable: 0.5}
      - ref: web/chatgpt/old
        site: chatgpt
        machine: stale
        capabilities: [research.old]
        url: ${origin}/
        timeouts: {load: 20, answer: 30, stable: 0.5}
      - ref: web/chatgpt/busy
        site: chatgpt
        machine: good
        capabilities: [research.busy]
        url: ${slow}/
        timeouts: {load: 20, answer: 600, stable: 0.5}
`,
  )
  await cli.start({
    env: {
      PATH: `${bin}:${standIn ? `${standIn}:` : ''}${process.env.PATH}`,
      FAKE_SSH_LOG: log,
      FAKE_SSH_LACKING: JSON.stringify({ 'bare.test': ['x11vnc'] }),
    },
  })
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
  // A group of its own: `flock` forks its command, and the `sleep` must end with it or it holds the lock for the tests after this one.
  const holder = spawn('flock', [lockFile, 'sleep', '600'], { stdio: 'ignore', detached: true })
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
    process.kill(-holder.pid!, 'SIGKILL')
  }
})

/** What the Machine runs now: the command lines of this computer's processes (the Machine is a directory of it). */
const running = (match: RegExp): string[] =>
  spawnSync('ps', ['-eo', 'args'], { encoding: 'utf8' })
    .stdout.split('\n')
    .filter((line) => match.test(line))
const lockFree = (name: string, account: string) =>
  spawnSync('flock', ['-n', join(machineHome(name), 'web', 'chatgpt', `${account}.lock`), 'true']).status === 0

/** Logging in is a human's: a pseudo-terminal (ADR-0011). */
const human = (args: string[]) => cli.run(args, { terminal: true })

test("through a real Host, workers.loginRemote on a Machine's Account serves noVNC on the Host while Xvfb, Chrome and x11vnc run through the ssh stand-in, and Save leaves nothing running there", {
  skip: skipVnc,
  timeout: 180_000,
}, async () => {
  assert.match(await workerLine('web/chatgpt/remote'), /available/)
  const before = calls().length
  const signIn = cli.runAsync(['workers', 'login', 'web/chatgpt/remote', '--remote'], { terminal: true })
  try {
    let url: string | undefined
    for (const end = Date.now() + 90_000; !url && Date.now() < end; ) {
      url = /(http:\/\/127\.0\.0\.1:\d+\/[A-Za-z0-9_-]{43}\/)/.exec(signIn.stdout())?.[1]
      if (!url) await new Promise((r) => setTimeout(r, 100))
    }
    assert.ok(url, signIn.stdout() + signIn.stderr())
    assert.equal((await fetch(url)).status, 200)
    // The viewer's stream is the VNC server of the Machine, carried on the stdio of an ssh command.
    let ws!: WebSocket
    const banner = await new Promise<string>((resolve, reject) => {
      ws = new WebSocket(`${url!.replace(/^http/, 'ws')}websockify`)
      ws.binaryType = 'arraybuffer'
      ws.onmessage = (event) => {
        resolve(Buffer.from(event.data as ArrayBuffer).toString('latin1'))
      }
      ws.onerror = () => reject(new Error('the viewer stream failed'))
      setTimeout(() => reject(new Error(`no RFB banner in 30 s\n${signIn.stdout()}${signIn.stderr()}`)), 30_000)
    })
    assert.match(banner, /^RFB 003\.\d{3}/)
    const mine = calls()
      .slice(before)
      .filter((c) => c.host === 'good.test')
    assert.ok(mine.some((c) => c.command.includes('--remote-debugging-pipe')))
    assert.ok(mine.some((c) => c.command.includes('x11vnc') && c.command.includes('-inetd')))
    assert.doesNotMatch(mine.map((c) => c.command).join('\n'), /--remote-debugging-port/)
    assert.ok(running(/^Xvfb .*system-chrome\./).length > 0, 'Xvfb runs on the Machine')
    assert.ok(
      running(new RegExp(`^\\S*chrome\\S* .*--user-data-dir=${join(machineHome('good'), 'web', 'chatgpt', 'remote')}`)).length > 0,
      "the Machine's Chrome runs",
    )
    assert.ok(!lockFree('good', 'remote'), 'the profile lock is held while the sign-in runs')
    // Nothing listens on a port of the Machine: no x11vnc or Chrome has a TCP listener.
    assert.ok(running(/^\S*x11vnc -inetd /).length > 0, 'x11vnc runs on the Machine while the viewer is connected')
    assert.doesNotMatch(running(/^\S*x11vnc /).join('\n'), /-rfbport|-listen/)
    ws.close()
    assert.equal((await fetch(`${url}save`, { method: 'POST', headers: { origin: new URL(url).origin } })).status, 200)
    const ended = await signIn.done
    assert.equal(ended.status, 0, ended.stdout + ended.stderr)
    assert.match(ended.stdout, /web\/chatgpt\/remote: signed in/)
    assert.ok(lockFree('good', 'remote'), 'the lock is free after Save')
    assert.deepEqual(running(/^(Xvfb|\S*chrome\S*) .*system-chrome\./), [])
    assert.deepEqual(running(/^(\S*x11vnc -inetd|perl -e )/), [])
  } finally {
    signIn.child.kill('SIGKILL')
  }
})

test("through a real Host, workers.login with a cookie file signs in a Machine's Account without copying the file to the Machine", {
  skip,
  timeout: 180_000,
}, () => {
  const dir = mkdtempSync(join(home, 'cookies-'))
  const file = join(dir, 'cookies.json')
  writeFileSync(file, JSON.stringify([{ name: 'session', value: 'SECRET-COOKIE-VALUE', domain: '.chatgpt.com', path: '/', secure: true }]))
  const before = calls().length
  const ran = human(['workers', 'login', 'web/chatgpt/remote', '--cookies', file])
  assert.equal(ran.status, 0, ran.stdout + ran.stderr)
  assert.match(ran.stdout, /imported 1 cookie\(s\)/)
  assert.match(ran.stdout, /web\/chatgpt\/remote: signed in/)
  assert.doesNotMatch(ran.stdout + ran.stderr, /SECRET-COOKIE-VALUE/)
  const sent = calls().slice(before)
  assert.ok(
    sent.some((c) => c.host === 'good.test' && c.command.includes('--remote-debugging-pipe')),
    'Chrome was launched on the Machine',
  )
  // The cookie file is not on the Machine, and its content is in no ssh command line: only the pipe carried the cookies.
  assert.doesNotMatch(sent.map((c) => c.command).join('\n'), /SECRET-COOKIE-VALUE|cookies\.json/)
  assert.equal(spawnSync('grep', ['-rl', 'cookies.json', machineHome('good')]).status, 1)
  assert.ok(lockFree('good', 'remote'))
  assert.deepEqual(running(/^(Xvfb|\S*chrome\S*) .*system-chrome\./), [])
})

/** Every file under `dir` with its sha256, by relative path (a symlink by its target). */
function tree(dir: string, base = dir): Record<string, string> {
  const found: Record<string, string> = {}
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name)
    const rel = path.slice(base.length + 1)
    if (entry.isDirectory()) Object.assign(found, tree(path, base))
    else if (entry.isSymbolicLink()) found[rel] = 'link'
    else found[rel] = createHash('sha256').update(readFileSync(path)).digest('hex')
  }
  return found
}

test('through a real Host, an Account whose machine names a place without its profile is unavailable with the move command in its reason, and system workers move carries the profile with matching sha256 and makes it available', {
  skip,
  timeout: 180_000,
}, async () => {
  const line = await workerLine('web/chatgpt/mover')
  assert.match(line, /unavailable/)
  assert.match(line, /machine good/)
  assert.match(line, /system workers move web\/chatgpt\/mover/)
  const source = join(machineHome('good'), 'web', 'chatgpt', 'mover')
  const target = join(machineHome('dest'), 'web', 'chatgpt', 'mover')
  const before = tree(source)
  assert.ok(Object.keys(before).length >= 3)
  assert.ok(!existsSync(target), 'nothing is on the destination yet')
  const ran = cli.run(['workers', 'move', 'web/chatgpt/mover', '--json'], { terminal: true })
  assert.equal(ran.status, 0, ran.stdout + ran.stderr)
  const report = JSON.parse(ran.stdout) as { moved: boolean; ref: string; from: string; to: string; sha256: string; kept: string }
  assert.equal(report.moved, true)
  assert.equal(report.ref, 'web/chatgpt/mover')
  assert.match(report.from, /good/)
  assert.match(report.to, /dest/)
  assert.match(report.sha256, /^[0-9a-f]{64}$/)
  // The profile is on the destination with every file, but Chrome's stale lock; the source was renamed, not deleted, and is not where Chrome looks.
  const { SingletonLock, ...kept } = before
  assert.equal(SingletonLock, 'link')
  assert.deepEqual(tree(target), kept)
  assert.ok(!existsSync(source))
  assert.match(report.kept, /\.moved-\d{4}-\d\d-\d\dT/)
  assert.deepEqual(tree(report.kept), before)
  assert.match(report.kept, new RegExp(`^${join(machineHome('good'), 'web', 'chatgpt')}/mover\\.moved-`))
  // No ssh call carried a cookie's bytes in its command line, and the Account is available now.
  assert.match(
    system(['workers'])
      .stdout.split('\n')
      .find((l) => l.startsWith('web/chatgpt/mover')) ?? '',
    /available/,
  )
  assert.ok(lockFree('dest', 'mover'))
  // Nothing left to move: the profile is where the config says.
  const again = cli.run(['workers', 'move', 'web/chatgpt/mover', '--json'], { terminal: true })
  assert.notEqual(again.status, 0)
  assert.match(again.stdout + again.stderr, /nothing to move|already/)
})

test("system workers move refuses while an attempt of the Account runs and while the destination's Chrome is not the lock's version", {
  skip,
  timeout: 180_000,
}, async () => {
  // The destination's Chrome is not the lock's: the Machine has none at the locked version, so the profile stays where it is.
  const old = join(machineHome('good'), 'web', 'chatgpt', 'old')
  assert.match(await workerLine('web/chatgpt/old'), /system workers move web\/chatgpt\/old/)
  const exe = join(machineHome('stale'), 'browsers', 'google-chrome', lock.version)
  rmSync(exe, { recursive: true })
  const refused = cli.run(['workers', 'move', 'web/chatgpt/old', '--json'], { terminal: true })
  assert.notEqual(refused.status, 0)
  assert.match(refused.stdout + refused.stderr, new RegExp(`Chrome ${lock.version.replace(/\./g, '\\.')}`))
  assert.ok(existsSync(join(old, 'Local State')))
  assert.deepEqual(
    readdirSync(join(machineHome('good'), 'web', 'chatgpt')).filter((n) => n.includes('.moved-') && n.startsWith('old')),
    [],
  )
  assert.ok(!existsSync(join(machineHome('stale'), 'web', 'chatgpt', 'old')))
  // An attempt of the Account runs (the slow site holds its answer): the move is refused and nothing moves.
  assert.match(await workerLine('web/chatgpt/busy'), /available/)
  const task = system(['task', 'new', '--text', 'Say something slowly.']).stdout.trim().split('\n').at(-1)!
  const submit = cli.runAsync(['work', 'submit', '--capability', 'research.busy', '--input', task], {})
  try {
    const lockFile = join(machineHome('good'), 'web', 'chatgpt', 'busy.lock')
    for (const end = Date.now() + 90_000; existsSync(lockFile) ? lockFree('good', 'busy') : true; ) {
      assert.ok(Date.now() < end, 'the attempt never started Chrome')
      await new Promise((resolve) => setTimeout(resolve, 100))
    }
    const busy = cli.run(['workers', 'move', 'web/chatgpt/busy', '--json'], { terminal: true })
    assert.notEqual(busy.status, 0)
    assert.match(busy.stdout + busy.stderr, /attempt\(s\) are running/)
    assert.deepEqual(
      readdirSync(join(machineHome('good'), 'web', 'chatgpt')).filter((n) => n.startsWith('busy') && n.includes('.moved-')),
      [],
    )
  } finally {
    submit.child.kill('SIGKILL')
  }
})
