#!/usr/bin/env node
/**
 * Test-only stand-in for `ssh`: runs the remote command with `sh -c` on this computer, so a test of a Machine needs no second one.
 * Put a script named `ssh` that runs this file on PATH (packages/testing/smoke/web-machine.test.ts does).
 *
 * It refuses a call that does not carry what System promises of every ssh call (BatchMode, strict host-key checking, a known_hosts
 * file), exits 255 as ssh does when it cannot connect, and records each call (its options, host, user and command) as a line of
 * JSON in the file `FAKE_SSH_LOG`. Environment:
 *   FAKE_SSH_LOG      the file the calls are appended to (none: not recorded)
 *   FAKE_SSH_LACKING  JSON `{"<host>": ["<tool>", ...]}`: the remote command of that host finds none of those tools on its PATH
 *   FAKE_SSH_DOWN     JSON `["<host>", ...]`: ssh to those hosts fails with 255
 * The remote command's stdin and stdout are pipes this process owns, so when this process ends (killed too) the command sees its stdin
 * close, as it does when a link drops.
 */
import { createHash } from 'node:crypto'
import { spawn } from 'node:child_process'
import { appendFileSync, existsSync, mkdtempSync, readdirSync, renameSync, symlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, join } from 'node:path'

const args = process.argv.slice(2)
const options = []
let identity
let port
let target
let command
for (let i = 0; i < args.length; i++) {
  const arg = args[i]
  if (target !== undefined) {
    command = args.slice(i).join(' ')
    break
  }
  if (arg === '-o') options.push(args[++i])
  else if (arg === '-i') identity = args[++i]
  else if (arg === '-p') port = Number(args[++i])
  else if (arg === '-F') args[++i]
  else if (arg.startsWith('-')) continue
  else target = arg
}
const [user, host] = target?.includes('@') ? target.split('@') : [undefined, target]
const record = { options, identity, port, user, host, command }
if (process.env.FAKE_SSH_LOG) appendFileSync(process.env.FAKE_SSH_LOG, `${JSON.stringify(record)}\n`)
const fail = (message) => {
  process.stderr.write(`ssh: ${message}\n`)
  process.exit(255)
}
for (const need of ['BatchMode=yes', 'StrictHostKeyChecking=yes']) if (!options.includes(need)) fail(`called without -o ${need}`)
const known = options.find((o) => o.startsWith('UserKnownHostsFile='))?.slice('UserKnownHostsFile='.length)
if (!known || !existsSync(known)) fail('called without an existing UserKnownHostsFile')
if (!identity || !existsSync(identity)) fail('called without an existing identity file')
if (!user || !host || command === undefined) fail('called without user@host and a command')
if (JSON.parse(process.env.FAKE_SSH_DOWN ?? '[]').includes(host)) fail(`connect to host ${host}: connection refused`)

/** A PATH without the tools the host lacks: a directory of links to every other executable of the real PATH, made once per PATH. */
function pathWithout(lacking) {
  const key = createHash('sha256')
    .update(`${process.env.PATH}\0${[...lacking].sort().join('\0')}`)
    .digest('hex')
    .slice(0, 16)
  const dir = join(tmpdir(), `fake-ssh-path-${process.getuid()}-${key}`)
  if (existsSync(dir)) return dir
  const staging = mkdtempSync(join(tmpdir(), 'fake-ssh-stage-'))
  const seen = new Set(lacking)
  for (const from of (process.env.PATH ?? '').split(delimiter)) {
    if (!from) continue
    let names = []
    try {
      names = readdirSync(from)
    } catch {
      continue
    }
    for (const name of names) {
      if (seen.has(name)) continue
      seen.add(name)
      symlinkSync(join(from, name), join(staging, name))
    }
  }
  try {
    renameSync(staging, dir)
  } catch {
    // Another call made it first.
  }
  return dir
}
const lacking = JSON.parse(process.env.FAKE_SSH_LACKING ?? '{}')[host] ?? []
const remotePath = lacking.length ? pathWithout(lacking) : process.env.PATH

const child = spawn('/bin/sh', ['-c', command], { stdio: ['pipe', 'pipe', 'inherit'], env: { ...process.env, PATH: remotePath } })
process.stdin.pipe(child.stdin)
child.stdin.on('error', () => {})
child.stdout.pipe(process.stdout)
process.stdout.on('error', () => child.kill('SIGHUP'))
for (const signal of ['SIGTERM', 'SIGINT', 'SIGHUP']) process.on(signal, () => process.exit(255))
// `close`: the command ended and everything it wrote has been read, so it reaches stdout before this process ends with the command's status.
child.on('close', (code, signal) => process.exit(code ?? (signal ? 255 : 0)))
