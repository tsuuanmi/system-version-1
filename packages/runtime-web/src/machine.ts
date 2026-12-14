/**
 * An Account's browser on another Machine (ADR-0040): Chrome and its private Xvfb run there, started by ONE `ssh` command that carries
 * Patchright's CDP pipe (file descriptors 3 and 4) on its own stdin and stdout, so nothing listens on a port of the Machine. Everything
 * here builds that command, probes the Machine and asks it whether an Account's lock is free; the host, user and key come only from the
 * row's `machines` config, and every `ssh` call has BatchMode, strict host-key checking and the configured known_hosts file.
 *
 * What stays on the Machine is a directory of its own, `home`: the profile (`web/<site>/<name>`), the lock file beside it
 * (`web/<site>/<name>.lock`, held with `flock` for as long as anything the command started lives) and the lock's Chrome
 * (`browsers/google-chrome/<version>`, the layout of chrome.ts `managedRoot`). The Machine's own Chrome is never used: a newer one
 * would upgrade a profile for good.
 */
import { spawn } from 'node:child_process'
import { PassThrough, type Readable, type Writable } from 'node:stream'
import { randomBytes } from 'node:crypto'
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, dirname, posix, join } from 'node:path'
import type { BrowserContext } from 'patchright-core'
import { processAlive } from '@system/attempt'
import { CLOCKS } from '@system/work/contract'
import { CHROME_LOCK } from './chrome.ts'
import { clockMs, launchTimeoutMs, type LaunchConfig } from './config.ts'
import { findOnPath, xauthority } from './display.ts'
import { launchContext, type launch } from './launch.ts'
import { refuseBrowser } from './no-browser.ts'

/** How to reach a Machine: all of it from the row's config. */
export interface SshSettings {
  host: string
  user: string
  port?: number
  /** The private key; only this key is offered. */
  identityFile: string
  /** The pinned host keys: a host that is not in it, or whose key changed, is refused. */
  knownHostsFile: string
}

/** A Machine as an Account's browser uses it, with the paths of its Account on it. */
export interface MachineSettings {
  name: string
  ssh: SshSettings
  /** The directory of the profiles and browsers on the Machine. */
  home: string
  /** The Account's profile on the Machine: `<home>/web/<site>/<name>`. */
  profile: string
  /** The lock file beside the profile. */
  lock: string
}

/** What the session asks of its Machine besides starting Chrome; replaced in tests. */
export interface MachineLink {
  /** Whether the Account's flock can be taken now: false when it is held, or when the Machine did not answer. */
  free(): Promise<boolean>
  /** End only the processes that hold the lock file, and say whether the flock is free after it. */
  end(): Promise<boolean>
}

/** The remote exit status of a launch that found the lock held. */
const LOCK_HELD = 75

/** The profile, lock and Chrome of an Account on a Machine. */
export function machineSettings(machine: { name: string; ssh: SshSettings; home: string }, site: string, account: string): MachineSettings {
  const profile = posix.join(machine.home, 'web', site, account)
  return { ...machine, profile, lock: `${profile}.lock` }
}

/** The lock's Chrome on the Machine, under the same layout as chrome.ts `managedRoot`. */
export function machineChromePath(home: string): string {
  const pkg = machinePackage()
  return posix.join(home, 'browsers', 'google-chrome', CHROME_LOCK.version, pkg.executable)
}

/** The lock's package of the Machine's platform (a Machine is Linux x64, as the lock's). */
function machinePackage() {
  const pkg = CHROME_LOCK.packages['linux-x64']
  if (!pkg) throw new Error('chrome.lock.json has no package for linux-x64, the platform of a Machine')
  return pkg
}

/** A word for a POSIX shell. */
export const shQuote = (text: string): string => `'${text.replace(/'/g, `'\\''`)}'`

/** The `ssh` program on PATH and the options of every call: never a fixed path, never the user's own ssh config or agent. */
export function sshArgv(ssh: SshSettings): string[] {
  const program = findOnPath(['ssh'])
  if (!program) throw new Error('ssh is not on PATH (apt install openssh-client); a Machine is reached over ssh')
  return [
    program,
    '-T',
    '-F',
    '/dev/null',
    '-o',
    'BatchMode=yes',
    '-o',
    'StrictHostKeyChecking=yes',
    '-o',
    `UserKnownHostsFile=${ssh.knownHostsFile}`,
    '-o',
    'IdentitiesOnly=yes',
    '-o',
    'IdentityAgent=none',
    '-i',
    ssh.identityFile,
    ...(ssh.port === undefined ? [] : ['-p', String(ssh.port)]),
    '-o',
    `ConnectTimeout=${Math.ceil(CLOCKS.machineConnectMs / 1000)}`,
    '-o',
    `ServerAliveInterval=${Math.ceil(CLOCKS.machineLinkStallMs / 3000)}`,
    '-o',
    'ServerAliveCountMax=3',
    `${ssh.user}@${ssh.host}`,
  ]
}

/** A place an Account's profile can be: a Machine's directory, or this computer's (no `machine`). */
export interface Place {
  /** How a person is told of it: `the Host` or `machine <name>`. */
  label: string
  /** The profile directory in that place. */
  profile: string
  machine?: MachineSettings
}

/** The bytes a program of a place reads and writes, when they are not captured. */
interface Streams {
  input?: Readable | string
  output?: Writable
}

type Ran = { status: number; stdout: string; stderr: string }

/** One program (`sh -c script -- args`) run in a place: over `ssh` on a Machine, locally on this computer. Resolves with its exit status (255: ssh itself failed). */
function runOn(place: Pick<Place, 'machine'>, script: string, args: string[], io: Streams = {}): Promise<Ran> {
  let child
  try {
    if (place.machine) {
      const [program, ...options] = sshArgv(place.machine.ssh)
      child = spawn(program!, [...options, ['sh', '-c', script, 'sh', ...args].map(shQuote).join(' ')], { stdio: ['pipe', 'pipe', 'pipe'] })
    } else child = spawn('sh', ['-c', script, 'sh', ...args], { stdio: ['pipe', 'pipe', 'pipe'] })
  } catch (error) {
    return Promise.resolve({ status: 255, stdout: '', stderr: (error as Error).message })
  }
  const spawned = child
  return new Promise((resolve) => {
    let stdout = ''
    let stderr = ''
    if (io.output) {
      spawned.stdout.pipe(io.output)
      // A reader that is gone ends the writer, which would block on a full pipe for good.
      io.output.once('close', () => spawned.kill())
    } else spawned.stdout.on('data', (d) => (stdout += d))
    spawned.stderr.on('data', (d) => (stderr += d))
    spawned.stdin.on('error', () => {})
    if (typeof io.input === 'object') io.input.pipe(spawned.stdin)
    else spawned.stdin.end(io.input)
    spawned.on('error', (error) => resolve({ status: 255, stdout, stderr: `${stderr}${error.message}` }))
    spawned.on('close', (code) => resolve({ status: code ?? 255, stdout, stderr }))
  })
}

/** One `ssh` call to run `script` with `args` through `sh -c` on the Machine; `input` is its stdin. Resolves with its exit status (255: ssh itself failed). */
function runSsh(machine: MachineSettings, script: string, args: string[], input?: string): Promise<Ran> {
  return runOn({ machine }, script, args, { input })
}

/**
 * The probe: one `sh` on the Machine that prints one JSON line and nothing else the Host reads. Booleans for the tools; for the Chrome
 * one of a fixed set of tokens. When the lock's Chrome is missing and the Machine has `dpkg-deb`, a fetcher and `sha256sum`, the probe
 * fetches the lock's package, holds it to the lock's sha256 and unpacks it under `home` (into a directory beside its place, moved whole).
 */
const PROBE = String.raw`
home=$1 version=$2 url=$3 sha=$4 exe=$5
has() { if command -v "$1" >/dev/null 2>&1; then echo true; else echo false; fi; }
if mkdir -p "$home/web" "$home/browsers" 2>/dev/null && [ -w "$home" ]; then homeok=true; else homeok=false; fi
root="$home/browsers/google-chrome/$version"
chrome=missing
if [ -x "$root/$exe" ]; then
  chrome=present
elif [ "$homeok" = true ] && command -v dpkg-deb >/dev/null 2>&1; then
  if command -v curl >/dev/null 2>&1; then fetcher=curl; elif command -v wget >/dev/null 2>&1; then fetcher=wget; else fetcher=; fi
  if [ -z "$fetcher" ] || ! command -v sha256sum >/dev/null 2>&1; then
    chrome=no-fetch-tool
  elif tmp=$(mktemp -d "$home/browsers/.install.XXXXXX" 2>/dev/null); then
    if [ "$fetcher" = curl ]; then curl -fsSL -o "$tmp/pkg.deb" "$url" 2>/dev/null; else wget -q -O "$tmp/pkg.deb" "$url" 2>/dev/null; fi
    if [ ! -s "$tmp/pkg.deb" ]; then
      chrome=download-failed
    else
      got=$(sha256sum "$tmp/pkg.deb" | cut -d' ' -f1)
      if [ "$got" != "$sha" ]; then
        chrome=sha256-mismatch
      elif dpkg-deb --extract "$tmp/pkg.deb" "$tmp/root" 2>/dev/null && mkdir -p "$(dirname "$root")" && mv "$tmp/root" "$root"; then
        chrome=installed
      else
        chrome=failed
      fi
    fi
    rm -rf "$tmp"
  else
    chrome=failed
  fi
fi
printf '{"xvfb":%s,"x11vnc":%s,"flock":%s,"dpkgDeb":%s,"home":%s,"chrome":"%s"}\n' "$(has Xvfb)" "$(has x11vnc)" "$(has flock)" "$(has dpkg-deb)" "$homeok" "$chrome"
`

interface Probe {
  xvfb: boolean
  x11vnc: boolean
  flock: boolean
  dpkgDeb: boolean
  home: boolean
  chrome: string
}

/** What to run to fix a missing tool, by the name `command -v` looks for. */
const TOOLS: Array<{ key: 'xvfb' | 'x11vnc' | 'flock' | 'dpkgDeb'; tool: string; package: string }> = [
  { key: 'xvfb', tool: 'Xvfb', package: 'xvfb' },
  { key: 'x11vnc', tool: 'x11vnc', package: 'x11vnc' },
  { key: 'flock', tool: 'flock', package: 'util-linux' },
  { key: 'dpkgDeb', tool: 'dpkg-deb', package: 'dpkg' },
]

/**
 * Why a Machine cannot run an Account's browser, or undefined when it can: every gap with the command that fixes it. It runs the one
 * probe over `ssh`; its output is JSON, and no English text is read back.
 */
export async function probeMachine(machine: MachineSettings): Promise<string | undefined> {
  const pkg = machinePackage()
  const ran = await runSsh(machine, PROBE, [machine.home, CHROME_LOCK.version, pkg.url, pkg.sha256, pkg.executable])
  const at = `machine ${machine.name} (${machine.ssh.user}@${machine.ssh.host})`
  let probe: Probe | undefined
  try {
    probe = JSON.parse(ran.stdout.trim().split('\n').at(-1) ?? '') as Probe
  } catch {
    // Not JSON: the probe did not run.
  }
  if (ran.status !== 0 || !probe || typeof probe !== 'object') {
    const detail = ran.stderr.trim().split('\n')[0]
    return `${at} could not be probed over ssh (exit ${ran.status}${detail ? `: ${detail}` : ''}); fix: check that \`ssh -o BatchMode=yes -o StrictHostKeyChecking=yes -o UserKnownHostsFile=${machine.ssh.knownHostsFile} -i ${machine.ssh.identityFile} ${machine.ssh.user}@${machine.ssh.host} true\` works, then run \`system workers\` again (docs/operations/machines.md)`
  }
  const gaps: string[] = []
  for (const { key, tool, package: apt } of TOOLS) if (probe[key] !== true) gaps.push(`${tool} is not installed (fix: sudo apt install ${apt})`)
  if (probe.home !== true) gaps.push(`${machine.home} cannot be written (fix: mkdir -p ${machine.home} as ${machine.ssh.user})`)
  const version = CHROME_LOCK.version
  if (probe.chrome === 'missing' || probe.chrome === 'no-fetch-tool')
    gaps.push(
      `Chrome ${version} is not under ${machine.home}/browsers/google-chrome/${version} and the probe cannot fetch it (fix: sudo apt install dpkg curl coreutils, then run system workers again)`,
    )
  else if (probe.chrome === 'download-failed')
    gaps.push(`Chrome ${version} could not be downloaded from ${pkg.url} (fix: make sure the Machine reaches that address, then run system workers again)`)
  else if (probe.chrome === 'sha256-mismatch')
    gaps.push(
      `the package of Chrome ${version} has another sha256 than chrome.lock.json and was not unpacked (fix: none on the Machine; the lock is changed in a pull request)`,
    )
  else if (probe.chrome === 'failed')
    gaps.push(`Chrome ${version} could not be unpacked under ${machine.home}/browsers (fix: free disk space there, then run system workers again)`)
  return gaps.length ? `${at} is not ready: ${gaps.join('; ')}` : undefined
}

/** Whether the lock can be taken: exit 0, free (or no lock file yet); 75, held. */
const FREE = String.raw`
lock=$1
[ -e "$lock" ] || exit 0
exec 9>>"$lock" || exit 70
flock -n -E 75 9
`

/** Signal each process that holds the lock file open (found through /proc, a kernel ABI), but this one. */
const HOLDERS = String.raw`
lock=$1 sig=$2
for p in /proc/[0-9]*; do
  pid=$(basename "$p")
  [ "$pid" = "$$" ] && continue
  for f in "$p"/fd/*; do
    if [ "$f" -ef "$lock" ]; then kill -s "$sig" "$pid" 2>/dev/null; break; fi
  done
done
`

/** The Machine's side of an Account's session: its flock, and the end of what holds it. `web` supplies the close clock. */
export function sshLink(machine: MachineSettings, web: Pick<LaunchConfig, 'timeouts'>): MachineLink {
  const free = async () => (await runSsh(machine, FREE, [machine.lock])).status === 0
  const signal = (name: string) => runSsh(machine, HOLDERS, [machine.lock, name])
  return {
    free,
    async end() {
      await signal('TERM')
      for (const end = Date.now() + clockMs(web, 'close'); Date.now() < end; await new Promise((resolve) => setTimeout(resolve, CLOCKS.processGonePollMs)))
        if (await free()) return true
      await signal('KILL')
      return free()
    },
  }
}

/**
 * What runs on the Machine for one Chrome, as a program for `sh -c` with the Chrome's switches as `"$@"` after `chrome profile lock auth`:
 * descriptors 3 and 4 are the CDP pipe (the command's stdin and stdout), and everything else's stdout goes to stderr and stdin to /dev/null;
 * the flock is taken on the lock file before anything starts, and every process the command starts holds it (descriptor 9) until it exits;
 * the stale locks of Chrome's profile are removed only while the flock is held; the Xvfb is private (an authority file in a directory of
 * mode 0700, no TCP) and ends with Chrome; the profile's saved tabs are not restored.
 */
const REMOTE = String.raw`
chrome=$1 profile=$2 lock=$3 auth=$4
shift 4
exec 3<&0 4>&1 1>&2 0</dev/null
mkdir -p "$(dirname "$profile")" && mkdir -p -m 700 "$profile" && chmod 700 "$profile" || exit 70
exec 9>>"$lock" || exit 70
flock -n -E ${LOCK_HELD} 9 || exit ${LOCK_HELD}
rm -f "$lock.display"
# Chrome's profile socket lives under this directory, and a socket path may be 107 bytes at most: a long TMPDIR gives way to /tmp.
base=$TMPDIR
{ [ -n "$base" ] && [ "$(printf %s "$base" | wc -c)" -le 40 ]; } || base=/tmp
tmp=$(mktemp -d "$base/system-chrome.XXXXXX") || exit 70
xvfb=
trap 'exit 143' TERM HUP INT
trap '[ -z "$xvfb" ] || kill "$xvfb" 2>/dev/null; rm -rf "$tmp" "$lock.display"' EXIT
printf %s "$auth" | base64 -d > "$tmp/Xauthority" || exit 70
Xvfb -displayfd 8 -auth "$tmp/Xauthority" -nolisten tcp -screen 0 1440x1000x24 3<&- 4<&- 8>"$tmp/display" &
xvfb=$!
while [ ! -s "$tmp/display" ]; do
  kill -0 "$xvfb" 2>/dev/null || exit 71
  sleep 0.05
done
# Where a sign-in's VNC server finds this display: its number, then the directory of its authority file.
printf '%s\n%s\n' "$(cat "$tmp/display")" "$tmp" > "$lock.display"
rm -f "$profile/SingletonLock" "$profile/SingletonCookie" "$profile/SingletonSocket"
rm -rf "$profile/Default/Sessions"
DISPLAY=":$(cat "$tmp/display")" XAUTHORITY="$tmp/Xauthority" TMPDIR="$tmp" "$chrome" "$@" --user-data-dir="$profile"
exit $?
`

/**
 * The VNC server of a sign-in, on the display of the Machine's Chrome (published beside the lock file by the Chrome command): one
 * `x11vnc -inetd` per connection, RFB on the stdin and stdout of the `ssh` command, so no port opens. `x11vnc -inetd` needs a socket
 * on its stdin, and sshd gives a command pipes: `perl` (perl-base, on every Debian and Ubuntu) makes a socket pair and copies between it
 * and its own stdio, and ends x11vnc when the stream ends. The command holds the lock file open (no flock), so ending the holders of the
 * lock ends it too.
 */
const VNC = String.raw`
lock=$1 bridge=$2
command -v perl >/dev/null 2>&1 || { echo 'perl is not installed on the machine (apt install perl-base)' >&2; exit 72; }
exec 9>>"$lock" || exit 70
{ read -r number && read -r tmp; } < "$lock.display" || { echo 'the Account has no Chrome running on the machine' >&2; exit 71; }
exec perl -e "$bridge" x11vnc -inetd -display ":$number" -auth "$tmp/Xauthority" -shared -nopw -quiet
`

/** The perl program of `VNC`: x11vnc on one end of a socket pair, this process's stdin and stdout on the other. */
const VNC_BRIDGE = String.raw`
use Socket;
$SIG{PIPE} = 'IGNORE';
socketpair(my $s, my $c, AF_UNIX, SOCK_STREAM, PF_UNSPEC) or die "socketpair: $!";
my $pid = fork();
defined $pid or die "fork: $!";
if (!$pid) {
  close $s;
  open(STDIN, "<&", $c) or exit 126;
  open(STDOUT, ">&", $c) or exit 126;
  exec @ARGV;
  exit 127;
}
close $c;
sub put { my ($h, $d) = @_; while (length $d) { my $n = syswrite($h, $d); defined $n or return 0; substr($d, 0, $n) = ""; } 1 }
my $buf;
while (1) {
  my $r = "";
  vec($r, 0, 1) = 1;
  vec($r, fileno($s), 1) = 1;
  select($r, undef, undef, undef) > 0 or last;
  if (vec($r, fileno($s), 1)) { my $n = sysread($s, $buf, 65536); $n or last; put(\*STDOUT, $buf) or last; }
  if (vec($r, 0, 1)) { my $n = sysread(STDIN, $buf, 65536); $n or last; put($s, $buf) or last; }
}
kill "TERM", $pid;
waitpid($pid, 0);
`

/** The `ssh` command that runs one VNC server of the Account's display on the Machine; its stdin and stdout are the RFB stream. */
export function vncCommand(machine: MachineSettings): string[] {
  const [program, ...options] = sshArgv(machine.ssh)
  return [program!, ...options, ['sh', '-c', VNC, 'sh', machine.lock, VNC_BRIDGE].map(shQuote).join(' ')]
}

/** The Chrome of one launch on a Machine: Patchright runs `launch`'s wrapper as its Chrome, and the wrapper is the one `ssh` command. */
export interface MachineBrowser {
  /** Starts Chrome on the Machine: the `launch` seam of the session. */
  launch: typeof launch
  /** The local process of the wrapper (its group is the `ssh` command), once it runs. */
  pid(): number | undefined
  /** Remove the wrapper's files. */
  dispose(): void
}

export function machineBrowser(machine: MachineSettings): MachineBrowser {
  let dir: string | undefined
  let pid: number | undefined
  const files = () => ({ pid: join(dir!, 'pid'), status: join(dir!, 'status') })
  const browser: MachineBrowser = {
    pid() {
      if (pid === undefined && dir) {
        try {
          pid = Number(readFileSync(files().pid, 'utf8')) || undefined
        } catch {
          /* not written yet */
        }
      }
      return pid
    },
    dispose() {
      if (dir) rmSync(dir, { recursive: true, force: true })
      dir = undefined
    },
    launch: async (web: LaunchConfig): Promise<BrowserContext> => {
      refuseBrowser()
      dir = mkdtempSync(join(tmpdir(), 'system-machine-'))
      chmodSync(dir, 0o700)
      const [program, ...options] = sshArgv(machine.ssh)
      const config = {
        ssh: [program, ...options],
        remote: ['sh', '-c', REMOTE, 'sh', machineChromePath(machine.home), machine.profile, machine.lock, xauthority('', randomBytes(16)).toString('base64')],
        pid: files().pid,
        status: files().status,
      }
      // Patchright starts this as its Chrome: its switches (but the profile, which is the Machine's) go to the remote command, and fds 3 and 4 to ssh.
      const wrapper = join(dir, 'chrome.mjs')
      writeFileSync(
        wrapper,
        `import { spawn } from 'node:child_process'
import { writeFileSync } from 'node:fs'
const config = ${JSON.stringify(config)}
const quote = (text) => "'" + text.replaceAll("'", "'\\\\''") + "'"
writeFileSync(config.pid, String(process.pid))
const switches = process.argv.slice(2).filter((arg) => !arg.startsWith('--user-data-dir='))
const [program, ...options] = config.ssh
const child = spawn(program, [...options, [...config.remote, ...switches].map(quote).join(' ')], { stdio: [3, 4, 'inherit'] })
for (const signal of ['SIGTERM', 'SIGINT', 'SIGHUP']) process.on(signal, () => child.kill('SIGTERM'))
child.on('error', () => process.exit(255))
child.on('exit', (code) => {
  writeFileSync(config.status, String(code ?? 255))
  process.exit(code ?? 255)
})
`,
      )
      const entry = join(dir, 'chrome')
      writeFileSync(entry, `#!/bin/sh\nexec ${shQuote(process.execPath)} ${shQuote(wrapper)} "$@"\n`, { mode: 0o700 })
      try {
        return await launchContext(web.profileDir, entry, { ...process.env } as Record<string, string>, launchTimeoutMs(web))
      } catch (error) {
        // The pipe closes before the wrapper has written the exit status of its `ssh`: wait for the wrapper to end (it is local, so this is brief).
        let status: number | undefined
        for (const end = Date.now() + clockMs(web, 'close'); ; ) {
          try {
            status = Number(readFileSync(files().status, 'utf8'))
            break
          } catch {
            // Not written yet, or the command never ended on its own.
          }
          const wrapperPid = browser.pid()
          if (wrapperPid === undefined || !processAlive(wrapperPid) || Date.now() > end) break
          await new Promise((resolve) => setTimeout(resolve, CLOCKS.processGonePollMs))
        }
        if (status === LOCK_HELD)
          throw new Error(`the profile ${machine.profile} on machine ${machine.name} is held by a running Chrome (lock ${machine.lock}); not launching on it`)
        throw error
      }
    },
  }
  return browser
}

/** Whether a place has a signed-in profile: Chrome's `Local State` is in it. Undefined when a Machine did not answer. */
export async function hasProfile(place: Place): Promise<boolean | undefined> {
  const ran = await runOn(place, '[ -e "$1/Local State" ]', [place.profile])
  return ran.status === 0 ? true : ran.status === 1 ? false : undefined
}

/** The remote exit status of a script that found a lock held. */
const HELD = 75

/** Pack the profile (in the lock's flock, when it has a lock file) to an archive beside it, and print the archive's sha256. */
const PACK = String.raw`
profile=$1 lock=$2 archive=$3
umask 077
if [ -n "$lock" ]; then exec 9>>"$lock" || exit 70; flock -n -E ${HELD} 9 || exit ${HELD}; fi
[ -d "$profile" ] || exit 66
tar -C "$(dirname "$profile")" --exclude=SingletonLock --exclude=SingletonCookie --exclude=SingletonSocket -cf "$archive" "$(basename "$profile")" || { rm -f "$archive"; exit 70; }
sha256sum "$archive" | cut -d' ' -f1
`

/** Read an archive from stdin into a file beside the profile, and print its sha256. */
const RECEIVE = String.raw`
archive=$1
umask 077
mkdir -p "$(dirname "$archive")" || exit 70
cat > "$archive" || { rm -f "$archive"; exit 70; }
sha256sum "$archive" | cut -d' ' -f1
`

/** Under the lock, rename the profile to a name of its own (never over another) and remove its archive. */
const KEEP = String.raw`
profile=$1 kept=$2 lock=$3 archive=$4
if [ -n "$lock" ]; then exec 9>>"$lock" || exit 70; flock -n -E ${HELD} 9 || exit ${HELD}; fi
[ ! -e "$kept" ] || exit 73
mv -- "$profile" "$kept" || exit 70
rm -f -- "$archive"
`

/** Under the destination's lock, unpack the archive into the profile and remove Chrome's lock files; a profile this made is removed again when it fails. */
const UNPACK = String.raw`
archive=$1 profile=$2 lock=$3
umask 077
if [ -n "$lock" ]; then exec 9>>"$lock" || exit 70; flock -n -E ${HELD} 9 || exit ${HELD}; fi
fresh=0
[ -e "$profile" ] || fresh=1
if mkdir -p "$profile" && tar -C "$profile" --strip-components=1 -xf "$archive"; then
  rm -f -- "$archive" "$profile/SingletonLock" "$profile/SingletonCookie" "$profile/SingletonSocket"
  chmod 700 "$profile"
else
  [ "$fresh" = 0 ] || rm -rf -- "$profile"
  exit 70
fi
`

const sha256Of = (ran: Ran): string => ran.stdout.trim().split('\n').at(-1) ?? ''
const ranText = (ran: Ran): string => `exit ${ran.status}${ran.stderr.trim() ? `: ${ran.stderr.trim().split('\n')[0]}` : ''}`

/**
 * Move an Account's profile from one place to another (ADR-0040 decision 8) and never leave it in use in two: the source is packed under its
 * lock, the archive goes through this process (never a file here, never a log) to a file beside the destination's profile, and the sha256 of
 * both ends must agree; then the source is renamed to `<name>.moved-<ISO time>` under its lock, and only then is the archive unpacked under the
 * destination's lock (the source is put back if that fails). The destination's Chrome must be the lock's: a newer one upgrades a profile for good.
 */
export async function moveProfile(from: Place, to: Place, now: Date = new Date()): Promise<{ sha256: string; kept: string }> {
  if (to.machine) {
    const chrome = machineChromePath(to.machine.home)
    if ((await runOn(to, '[ -x "$1" ]', [chrome])).status !== 0)
      throw new Error(
        `Chrome ${CHROME_LOCK.version} is not at ${chrome} on ${to.label}, so the profile is not moved (a newer Chrome upgrades a profile for good; fix: run system workers so the probe unpacks the lock's Chrome there)`,
      )
  }
  const archive = (place: Place) => `${place.machine ? posix.dirname(place.profile) : dirname(place.profile)}/.${basename(place.profile)}.move.tar`
  const lock = (place: Place) => place.machine?.lock ?? ''
  const held = (place: Place) =>
    new Error(`the lock of the profile on ${place.label}${place.machine ? ` (${place.machine.lock})` : ''} is held; end what holds it, then move again`)
  const clean = async () => {
    for (const place of [from, to]) await runOn(place, 'rm -f -- "$1"', [archive(place)])
  }
  let sha256: string
  try {
    const packed = await runOn(from, PACK, [from.profile, lock(from), archive(from)])
    if (packed.status === HELD) throw held(from)
    if (packed.status !== 0) throw new Error(`packing the profile on ${from.label} failed (${ranText(packed)})`)
    sha256 = sha256Of(packed)
    const pipe = new PassThrough()
    const [sent, received] = await Promise.all([
      runOn(from, 'cat -- "$1"', [archive(from)], { output: pipe }),
      runOn(to, RECEIVE, [archive(to)], { input: pipe }),
    ])
    if (sent.status !== 0) throw new Error(`reading the archive on ${from.label} failed (${ranText(sent)})`)
    if (received.status !== 0) throw new Error(`receiving the archive on ${to.label} failed (${ranText(received)})`)
    if (!/^[0-9a-f]{64}$/.test(sha256) || sha256Of(received) !== sha256)
      throw new Error(`the archive arrived with another sha256 on ${to.label} than it left ${from.label} with; nothing was moved`)
  } catch (error) {
    await clean()
    throw error
  }
  const kept = `${from.profile}.moved-${now.toISOString()}`
  const renamed = await runOn(from, KEEP, [from.profile, kept, lock(from), archive(from)])
  if (renamed.status !== 0) {
    await clean()
    throw renamed.status === HELD ? held(from) : new Error(`renaming the profile on ${from.label} failed (${ranText(renamed)}); nothing was moved`)
  }
  const unpacked = await runOn(to, UNPACK, [archive(to), to.profile, lock(to)])
  if (unpacked.status !== 0) {
    const back = await runOn(from, 'mv -- "$1" "$2"', [kept, from.profile])
    await clean()
    const where = back.status === 0 ? `the profile is back on ${from.label}` : `the profile is at ${kept} on ${from.label} (put back by hand)`
    throw unpacked.status === HELD ? held(to) : new Error(`unpacking the profile on ${to.label} failed (${ranText(unpacked)}); ${where}`)
  }
  return { sha256, kept }
}
