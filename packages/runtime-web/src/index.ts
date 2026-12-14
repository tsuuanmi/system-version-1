/**
 * The `runtime-web` row: the `web` Runtime (WW2a). It owns its Accounts in its own row's `config.accounts` (ADR-0018 decision 3), checks each, registers
 * its Worker (sign-in and recheck are the Worker's own, found by its ref) and lists it in the Worker registry; it reads no other Runtime's config.
 * With the row off nothing of this package is loaded and there are no `web` Accounts.
 */
import { isAbsolute, join, resolve } from 'node:path'
import type { Context } from '@deepseek-ai/cordis'
import Schema from '@deepseek-ai/schemastery'
import type { SubprocessRuntime } from '@deepseek-ai/dsh-subprocess'
import { lazyVersion } from '@system/attempt'
import type { Artifacts } from '@system/artifacts/contract'
import {
  systemPath,
  TIERS,
  type Capabilities,
  type MoveReport,
  type RemoteSignIn,
  type SignInReport,
  type SignInStep,
  type WorkerStatus,
} from '@system/work/contract'
import { CHROME_LOCK, discoverChrome, managedChromePath } from './chrome.ts'
import { holderText, profileHolder } from './launch.ts'
import { CLOCKS, webDefaults, type WebConfig } from './config.ts'
import { XVFB_MISSING, findXvfb } from './display.ts'
import type { PowerTier } from './driver/index.ts'
import { AccountHealth, HEALTH_DEFAULTS, type HealthSettings } from './health.ts'
import { webLogin } from './login.ts'
import { hasProfile, machineChromePath, machineSettings, moveProfile, probeMachine, type Place, type SshSettings } from './machine.ts'
import { recheck, type RecheckReport } from './recheck.ts'
import { startRemoteLogin, type RemoteSession } from './remote-login.ts'
import { sessionOf, type BrowserSession } from './session.ts'
import { loadSites, type Site } from './sites.ts'
import { offeredTiers, webWorker } from './worker.ts'

export const name = 'system-runtime-web'
export const inject = ['capabilities', 'artifacts', 'subprocess']

/** The `web` settings of an Account entry; the row validates them and fills the defaults. */
export interface WebAccountSettings {
  /** The Chrome profile (the signed-in session), relative to $DSH_HOME/system unless absolute; default `web/<site>/<name>`. */
  profileDir?: string
  /** Open each attempt in a temporary chat (default: true when the Site's UI map has one). */
  temporaryChat?: boolean
  /** The page to open (default: the home of the Site's UI map, `site.origin`). */
  url?: string
  /** The Chrome to drive; default `CHROME_PATH`, a system Chrome (found on `PATH`) as new as the engine's Chromium, else the pinned Google Chrome, unpacked under $DSH_HOME/system/browsers on first use. */
  chromePath?: string
  /** Seconds per stage, all optional with generous defaults (see `TIMEOUT_DEFAULTS` in config.ts): `load`, `answer`, `mode` are how long nothing may move; `backstop`, `loadBackstop`, `launch`, `launchGrace`, `attach`, `screenshot`, `diagnostics`, `login`, `remote`; `stable` is how long the answer's text must stay unchanged. */
  timeouts?: Partial<
    Record<
      | 'load'
      | 'answer'
      | 'stable'
      | 'launch'
      | 'launchGrace'
      | 'close'
      | 'mode'
      | 'attach'
      | 'backstop'
      | 'loadBackstop'
      | 'screenshot'
      | 'diagnostics'
      | 'login'
      | 'remote'
      | 'sendAck',
      number
    >
  >
  /** Characters (whitespace ignored) the answer may hold outside its output blocks (default 200); more fails the attempt, as an output may be cut short. */
  maxOutsideChars?: number
  /** Seconds an Account cools down after the 1st, 2nd... consecutive site error (default [120, 300, 900, 3600]; the last repeats). */
  cooldownSeconds?: number[]
  /** Consecutive `ui_drift` failures (the page no longer fits the map) before the Account cools down (default 3). */
  driftFailures?: number
  /** Seconds the Account's Chrome stays up with no tab open, so the next attempt finds it running; overrides the row's. 0 ends it with its last tab. */
  keepChromeSeconds?: number
}

/** Another computer a web Account's browser may run on (ADR-0040): reached only over `ssh`, with the host, user and key given here. */
export interface MachineConfig {
  /** What an Account's `machine` names. */
  name: string
  /** The `ssh` call: the key and the pinned host keys are files, relative to $DSH_HOME/system unless absolute. */
  ssh: SshSettings
  /** The directory on the Machine (absolute) that holds the profiles (`web/<site>/<name>`), their lock files and the lock's Chrome (`browsers/`). */
  home: string
}

export interface AccountConfig extends WebAccountSettings {
  /** `web/<site>/<name>`. */
  ref: string
  /** The Site's id: the UI map of that name, shipped or listed in the row's `sites`. Required. */
  site?: string
  capabilities: string[]
  /** Free text for people; shown in `system workers`. */
  label?: string
  /** The `name` of one of the row's `machines`: the Account's Chrome and its display run there, over `ssh` (no `profileDir` or `chromePath`: they are on the Machine). Absent, they run on this computer. */
  machine?: string
  /** Wall-clock limit of one attempt, in minutes; overrides the row's. */
  attemptTimeoutMinutes?: number
  /** How many attempts run at once on the Account, each in a tab of its one Chrome; overrides the row's. */
  maxConcurrentAttempts?: number
  /** The model to select for a step of each tier (`economy`, `standard`, `frontier`; no tier asked: `standard`'s), by the name the Site's menu shows. A tier without one keeps the model the Site has selected. */
  models?: Partial<Record<PowerTier, string>>
}

export interface Config {
  /** Wall-clock backstop of one attempt, in minutes (fractions allowed; none when absent). */
  attemptTimeoutMinutes?: number
  /** How many attempts run at once on each Account (default 1). */
  maxConcurrentAttempts?: number
  /** Seconds each Account's Chrome stays up with no tab open (default 0: it ends with its last tab). */
  keepChromeSeconds?: number
  /** UI map files of more Sites, or of a shipped Site's id to replace it: paths relative to $DSH_HOME/system unless absolute, each named `<site>.ui.yaml` (or `.ui.json`). Read when the row starts. */
  sites?: string[]
  /** The other computers Accounts may run their browsers on (`machine:` of an Account); the Machine is probed once when the row starts. */
  machines?: MachineConfig[]
  accounts?: AccountConfig[]
}

const accountSchema = Schema.object({
  ref: Schema.string().required().description('Unique web account identifier in web/<site>/<name> form.'),
  site: Schema.string().description('Required site identifier: the UI map of that name, shipped with the package or listed in the row sites.'),
  capabilities: Schema.array(Schema.string())
    .required()
    .description('Workflow roles and capabilities granted to this account beyond the web runtime abilities and map tiers.'),
  label: Schema.string().description('Human-readable label shown for this account in system workers.'),
  machine: Schema.string().description('Name of one of the row machines: the Chrome of this account runs there over ssh; absent, on this computer.'),
  attemptTimeoutMinutes: Schema.number().description('Optional wall-clock backstop in minutes for one attempt on this account, overriding the row setting.'),
  maxConcurrentAttempts: Schema.number().description(
    'Maximum concurrent attempts for this account, each in a tab of its one Chrome, overriding the row setting.',
  ),
  models: Schema.dict(Schema.string())
    .default(undefined as never)
    .description('Model to select per tier (economy, standard, frontier), by the name the site menu shows; a tier without one keeps the selected model.'),
  profileDir: Schema.string().description('Chrome profile directory holding the signed-in session, relative to $DSH_HOME/system unless absolute.'),
  temporaryChat: Schema.boolean().description('When true, opens each attempt in a temporary chat (default: true when the site UI map has a temporary chat).'),
  url: Schema.string().description('Initial site URL to open for this account (default: the origin of the site UI map).'),
  chromePath: Schema.string().description('Path to the Chrome executable to launch instead of auto-discovering system or managed Chrome.'),
  timeouts: Schema.dict(Schema.number())
    .default(undefined as never)
    .description('Per-stage timeout overrides in seconds (such as load, answer, stable, launch, and backstop).'),
  maxOutsideChars: Schema.number().description('Maximum non-whitespace characters allowed in an answer outside its fenced output blocks (default 200).'),
  cooldownSeconds: Schema.array(Schema.number())
    .default(undefined as never)
    .description('Cooldown durations in seconds after consecutive site errors, repeating the last entry (default [120, 300, 900, 3600]).'),
  driftFailures: Schema.number().description('Consecutive ui_drift failures before this account cools down (default 3; whole number above 0).'),
  keepChromeSeconds: Schema.number().description(
    'Seconds the Chrome of this account stays up with no tab open before it is ended, overriding the row setting; 0 ends it with its last tab.',
  ),
})
const machineSchema = Schema.object({
  name: Schema.string().required().description('The name an account gives in its machine key.'),
  ssh: Schema.object({
    host: Schema.string().required().description('Host name or address of the machine.'),
    user: Schema.string().required().description('The user of the machine that owns the profiles and browsers (a user of its own).'),
    port: Schema.number().description('The ssh port (default: the ssh default).'),
    identityFile: Schema.string().required().description('The private key, relative to $DSH_HOME/system unless absolute; only this key is offered.'),
    knownHostsFile: Schema.string()
      .required()
      .description('The pinned host keys, relative to $DSH_HOME/system unless absolute; a host not in it, or with another key, is refused.'),
  })
    .required()
    .description('How to reach the machine over ssh: every call uses BatchMode and strict host-key checking.'),
  home: Schema.string().required().description('Absolute directory on the machine holding web/<site>/<name> profiles, their lock files and browsers/.'),
})
export const Config: Schema<Config> = Schema.object({
  attemptTimeoutMinutes: Schema.number().description('Optional row-wide wall-clock backstop in minutes for one web attempt (none by default).'),
  maxConcurrentAttempts: Schema.number().description('Row-wide maximum number of concurrent attempts per account (default 1).'),
  keepChromeSeconds: Schema.number().description(
    'Row-wide seconds the Chrome of each account stays up with no tab open before it is ended (default 0: it ends with its last tab).',
  ),
  sites: Schema.array(Schema.string())
    .default(undefined as never)
    .description(
      'UI map files of additional sites, or replacing a shipped one of the same id; relative to $DSH_HOME/system unless absolute. Read when the row starts.',
    ),
  machines: Schema.array(machineSchema)
    .default(undefined as never)
    .description(
      'Other computers whose accounts run their browser there over ssh; each is probed when the row starts and refuses its accounts with the gaps it has.',
    ),
  accounts: Schema.array(accountSchema).default([]).description('Configured web worker accounts owned and registered by this row.'),
}) as Schema<Config>

/** An Account the row registered: its settings, its Site, its circuit breaker and its browser. */
interface Registered {
  web: WebConfig
  site: Site
  health: AccountHealth
  session: BrowserSession
}

/** The host names of this machine itself. */
const LOOPBACK = new Set(['localhost', '127.0.0.1', '[::1]'])

/** Why a web Account's Site and ref do not fit, if they do not: its ref is `web/<site>/<name>`. */
function accountProblem(account: Pick<AccountConfig, 'ref' | 'site'>): string | undefined {
  if (!account.site) return 'a web account names its site (site: <the id of a UI map>)'
  const [runtime, site, name, ...rest] = account.ref.split('/')
  if (runtime !== 'web' || site !== account.site || !name || rest.length)
    return `the ref ${account.ref} does not match site ${account.site}: a web account is web/<site>/<name>, here web/${account.site}/<name>`
  return undefined
}

export function apply(ctx: Context, config: Config = {}): void {
  const capabilities = ctx.get('capabilities') as Capabilities
  const artifacts = ctx.get('artifacts') as Artifacts
  const subprocess = ctx.get('subprocess') as SubprocessRuntime
  const attempts = systemPath(ctx, 'attempts')
  const registry = loadSites((config.sites ?? []).map((file) => (isAbsolute(file) ? file : systemPath(ctx, file))))
  const webs = new Map<string, Registered>()
  // A notice of a state change goes to the Host's log.
  const logger = ctx.logger('system-runtime-web')
  const log = (line: string) => {
    logger.info(line)
    process.stderr.write(`system host: runtime-web: ${line}\n`)
  }
  const disposers = new Set<() => void>()
  let closed = false
  // The Machines of the row by name: their ssh settings with the files made absolute, or why one cannot be used.
  const machines = new Map<string, { name: string; ssh: SshSettings; home: string } | string>()
  for (const machine of config.machines ?? []) {
    const file = (path: string) => (isAbsolute(path) ? path : systemPath(ctx, path))
    const problem = machines.has(machine.name)
      ? `the machine ${machine.name} is given twice`
      : !machine.name || !machine.ssh?.host || !machine.ssh.user || !machine.ssh.identityFile || !machine.ssh.knownHostsFile
        ? `the machine ${machine.name} needs a name, ssh.host, ssh.user, ssh.identityFile and ssh.knownHostsFile`
        : machine.ssh.port !== undefined && !(Number.isInteger(machine.ssh.port) && machine.ssh.port >= 1 && machine.ssh.port <= 65535)
          ? `the machine ${machine.name}: ssh.port is ${machine.ssh.port}; it must be a port number`
          : !machine.home?.startsWith('/')
            ? `the machine ${machine.name}: home is ${machine.home}; it is an absolute directory on the machine`
            : undefined
    machines.set(
      machine.name,
      problem ?? {
        name: machine.name,
        home: machine.home,
        ssh: { ...machine.ssh, identityFile: file(machine.ssh.identityFile), knownHostsFile: file(machine.ssh.knownHostsFile) },
      },
    )
  }
  const remotes = new Map<string, RemoteSession>()
  ctx.effect(
    () => () => {
      closed = true
      for (const dispose of [...disposers]) dispose()
    },
    'web worker registrations',
  )
  ctx.effect(
    () => () => {
      for (const remote of remotes.values()) void remote.cancel()
    },
    'remote sign-ins',
  )

  // The Account's registered state: its Chrome profile and health, or why it is not registered.
  const account = (ref: string): Registered => {
    const found = webs.get(ref)
    if (found) return found
    throw new Error(`${ref} is not a registered web account${failed.has(ref) ? `: ${failed.get(ref)}` : ' (system workers)'}`)
  }
  // A registration that failed is remembered with its reason: an operation that comes after it is refused with that.
  const failed = new Map<string, string>()
  const login = async (ref: string, cookies: string | undefined): Promise<SignInReport> => {
    const { web, site, session } = account(ref)
    // A sign-in runs its own Chrome on the profile, where a person can see it: no attempt has a tab meanwhile.
    const release = await session.reserve(`a sign-in of ${ref} is running`)
    try {
      return await webLogin(subprocess, web, site.map, { cookies, display: process.env.DISPLAY })
    } finally {
      release()
    }
  }
  const loginRemote = async (ref: string): Promise<RemoteSignIn> => {
    const { web, site, session: browser } = account(ref)
    if (remotes.has(ref))
      throw new Error(`a remote sign-in of ${ref} is already running: finish it, or cancel it (system workers login ${ref} --remote, then Ctrl-C)`)
    const release = await browser.reserve(`a remote sign-in of ${ref} is running`)
    let remote: RemoteSession
    try {
      remote = await startRemoteLogin(subprocess, web, site.map)
    } catch (error) {
      release()
      throw error
    }
    remotes.set(ref, remote)
    // Registered before anyone waits for `done`, so the browser is free again when the recheck that follows a sign-in asks for a tab.
    void remote.done.then(() => {
      release()
      if (remotes.get(ref) === remote) remotes.delete(ref)
    })
    return { url: remote.url, port: remote.port, ssh: remote.ssh, expiresAt: remote.expiresAt }
  }
  const recheckOf = async (ref: string): Promise<RecheckReport> => {
    const { web, site, health, session } = account(ref)
    return recheck(session, web, site.map, health)
  }
  const loginWait = async (ref: string, cancel: boolean): Promise<SignInReport> => {
    const session = remotes.get(ref)
    if (!session) throw new Error(`no remote sign-in of ${ref} is running`)
    if (cancel) await session.cancel()
    const report = await session.done
    // A successful sign-in does the recheck itself: the Account is ready again only when the checks pass.
    if (!report.signedIn) return report
    const checked = await recheckOf(ref)
    return checked.ready ? report : { ...report, signedIn: false, detail: `signed in, but ${checked.detail}` }
  }

  // A ref is how an Account is routed, signed in and rechecked: two entries under one ref would be two Chromes answering to one name.
  const given = new Map<string, number>()
  for (const entry of config.accounts ?? []) given.set(entry.ref, (given.get(entry.ref) ?? 0) + 1)
  const register = (entry: AccountConfig) => {
    const problem = accountProblem(entry)
    if (problem) throw new Error(problem)
    if (given.get(entry.ref)! > 1) throw new Error(`the ref ${entry.ref} is given to ${given.get(entry.ref)} Accounts of this row; each Account has its own`)
    // A map that did not load refuses the Accounts of its Site with that one reason (WW6f).
    const mapProblem = registry.problems.get(entry.site!)
    if (mapProblem) throw new Error(`the UI map did not load: ${mapProblem}`)
    const site = registry.sites.get(entry.site!)
    if (!site) throw new Error(`unknown site ${entry.site}; the sites are: ${[...registry.sites.keys()].join(', ')}`)
    const maxConcurrentAttempts = entry.maxConcurrentAttempts ?? config.maxConcurrentAttempts ?? 1
    if (!(Number.isInteger(maxConcurrentAttempts) && maxConcurrentAttempts >= 1))
      throw new Error(
        `maxConcurrentAttempts is ${maxConcurrentAttempts}; it must be a whole number, 1 or more (each attempt is a tab of the Account's one Chrome)`,
      )
    const keepChromeSeconds = entry.keepChromeSeconds ?? config.keepChromeSeconds ?? 0
    if (!(typeof keepChromeSeconds === 'number' && keepChromeSeconds >= 0))
      throw new Error(`keepChromeSeconds is ${keepChromeSeconds}; it must be a number of seconds, 0 or more`)
    for (const tier of Object.keys(entry.models ?? {}))
      if (!(TIERS as readonly string[]).includes(tier)) throw new Error(`models.${tier} is not a tier; the tiers are ${TIERS.join(', ')}`)
    const name = entry.ref.split('/')[2] ?? 'default'
    const system = systemPath(ctx)
    // An Account with a `machine` runs its Chrome and display there; its profile and Chrome are the Machine's (the probe checked them), and this computer's own
    // directory of the Account only keeps its health record.
    const where = entry.machine === undefined ? undefined : machines.get(entry.machine)
    if (entry.machine !== undefined && where === undefined)
      throw new Error(`the machine ${entry.machine} is not in the row's machines; they are: ${[...machines.keys()].join(', ') || 'none'}`)
    if (typeof where === 'string') throw new Error(where)
    if (where && (entry.chromePath !== undefined || entry.profileDir !== undefined))
      throw new Error(
        `profileDir and chromePath name places on this computer; an Account on machine ${where.name} has its profile and Chrome under the machine's home`,
      )
    if (!where && !findXvfb()) throw new Error(XVFB_MISSING)
    const browsers = systemPath(ctx, 'browsers')
    const chromePath = entry.chromePath
    const command = where ? machineChromePath(where.home) : discoverChrome(chromePath, { managedDir: browsers }).path
    const profile = entry.profileDir ?? join(system, 'web', site.id, name)
    const defaults = webDefaults(isAbsolute(profile) ? profile : systemPath(ctx, profile), site.map)
    const web: WebConfig = {
      ...defaults,
      ...(where ? { machine: machineSettings(where, site.id, name) } : {}),
      ...(chromePath ? { executablePath: chromePath } : {}),
      managedDir: browsers,
      keepChromeSeconds,
      temporaryChat: entry.temporaryChat ?? defaults.temporaryChat,
      url: entry.url ?? defaults.url,
      timeouts: { ...defaults.timeouts, ...entry.timeouts },
      maxOutsideChars: entry.maxOutsideChars ?? defaults.maxOutsideChars,
    }
    const url = new URL(web.url)
    // The session is the operator's credential: it travels encrypted, except to this machine itself.
    if (url.protocol !== 'https:' && !LOOPBACK.has(url.hostname)) throw new Error(`url is ${web.url}; a Site is opened over https`)
    for (const [stage, seconds] of Object.entries(web.timeouts)) {
      if (!CLOCKS.includes(stage)) throw new Error(`timeouts.${stage} is not a clock; the clocks are ${CLOCKS.join(', ')}`)
      if (!(typeof seconds === 'number' && seconds > 0)) throw new Error(`timeouts.${stage} is ${seconds}; it must be a number of seconds above 0`)
    }
    if (!(Number.isInteger(web.maxOutsideChars) && web.maxOutsideChars >= 0))
      throw new Error(`maxOutsideChars is ${web.maxOutsideChars}; it must be a whole number of characters, 0 or more`)
    // A profile is one Chrome and one health record: a second Account on it would share both.
    const sharing = [...webs].find(([, other]) => resolve(other.web.profileDir) === resolve(web.profileDir))
    if (sharing) throw new Error(`profileDir ${resolve(web.profileDir)} is the profile of ${sharing[0]}; each Account has its own`)
    const cooldownSeconds = entry.cooldownSeconds ?? HEALTH_DEFAULTS.cooldownSeconds
    if (!(Array.isArray(cooldownSeconds) && cooldownSeconds.length > 0 && cooldownSeconds.every((n) => typeof n === 'number' && n > 0)))
      throw new Error(`cooldownSeconds is ${JSON.stringify(cooldownSeconds)}; it must be a list of seconds above 0`)
    const driftFailures = entry.driftFailures ?? HEALTH_DEFAULTS.driftFailures
    if (!(Number.isInteger(driftFailures) && driftFailures >= 1)) throw new Error(`driftFailures is ${driftFailures}; it must be a whole number above 0`)
    const attemptTimeoutMinutes = entry.attemptTimeoutMinutes ?? config.attemptTimeoutMinutes
    if (attemptTimeoutMinutes !== undefined && !(typeof attemptTimeoutMinutes === 'number' && attemptTimeoutMinutes > 0))
      throw new Error(`attemptTimeoutMinutes is ${attemptTimeoutMinutes}; it must be a number of minutes above 0 (leave it out for no limit)`)
    const healthSettings: HealthSettings = { cooldownSeconds, driftFailures }
    // The Account's state lives in its directory, beside the profile, and survives a restart.
    const health = new AccountHealth(web.profileDir, entry.ref, { log, settings: healthSettings })
    // A Machine's Chrome is the lock's, whose version is known without running it.
    const version = where ? async () => `Google Chrome ${CHROME_LOCK.version}` : lazyVersion(subprocess, command)
    const offered = [...new Set([...entry.capabilities, ...offeredTiers(site.map, entry.models)])]
    // `site.<id>` lets a Workflow step name the Site. What every Account of the Site can do is the map's (`site.abilities`, `web.*` only); the Roles and Tiers are the entry's and the Power control's.
    const all = [...new Set([`site.${site.id}`, ...(site.map.site?.abilities ?? []), ...offered])]
    const session = sessionOf({ web, subprocess })
    // Where the config says the profile is, and the other places it may be: this computer's directory, and every Machine of the row.
    const here: Place = where
      ? { label: `machine ${where.name}`, profile: web.machine!.profile, machine: web.machine! }
      : { label: 'the Host', profile: resolve(web.profileDir) }
    const others: Place[] = [
      ...(where ? [{ label: 'the Host', profile: resolve(defaults.profileDir) }] : []),
      ...[...machines.values()]
        .filter((other): other is Exclude<typeof other, string> => typeof other !== 'string' && other.name !== where?.name)
        .map((other): Place => {
          const settings = machineSettings(other, site.id, name)
          return { label: `machine ${other.name}`, profile: settings.profile, machine: settings }
        }),
    ]
    // A profile in the wrong place is not started over on an empty one: until it is moved, the Account is unavailable with the command that moves it.
    const located: { reason: string | undefined } = { reason: others.length ? 'registering (looking for its profile)' : undefined }
    const survey = async () => {
      const there = await hasProfile(here)
      const elsewhere: Place[] = []
      if (there !== true) for (const other of others) if ((await hasProfile(other)) === true) elsewhere.push(other)
      return { there, elsewhere }
    }
    const locate = async () => {
      try {
        const { there, elsewhere } = await survey()
        located.reason =
          there === true || !elsewhere.length
            ? undefined
            : `its profile is on ${elsewhere.map((place) => `${place.label} (${place.profile})`).join(' and ')}, not on ${here.label} where its config puts it; fix: restart the row with nothing in flight, then run \`system workers move ${entry.ref}\` (docs/operations/machines.md)`
      } catch (error) {
        log(`${entry.ref}: could not look for its profile: ${(error as Error).message}`)
        located.reason = undefined
      }
    }
    const move = async (): Promise<MoveReport> => {
      // Like a sign-in, a move takes the whole Account: no attempt has a tab, and its Chrome is ended.
      const release = await session.reserve(`a move of the profile of ${entry.ref} is running`)
      try {
        const { there, elsewhere } = await survey()
        if (there === undefined) throw new Error(`${here.label} did not answer; the profile of ${entry.ref} is not moved`)
        if (there) throw new Error(`the profile of ${entry.ref} is on ${here.label} already: nothing to move (change \`machine:\` of the Account first)`)
        if (!elsewhere.length)
          throw new Error(
            `no profile of ${entry.ref} is on ${others.map((place) => place.label).join(', ') || 'another place'}: nothing to move (it signs in on ${here.label})`,
          )
        if (elsewhere.length > 1)
          throw new Error(
            `the profile of ${entry.ref} is on ${elsewhere.map((place) => place.label).join(' and ')}: leave one (rename the other by hand), then move again`,
          )
        const from = elsewhere[0]!
        // A Chrome of this computer's own holds its profile by Chrome's lock; a Machine's by its flock (taken by the move).
        for (const place of [from, here]) {
          const holder = place.machine ? undefined : profileHolder(place.profile)
          if (holder) throw new Error(`the profile on the Host is held by ${holderText(place.profile, holder)}; the profile of ${entry.ref} is not moved`)
        }
        if (!here.machine && command !== managedChromePath(browsers))
          throw new Error(
            `the Chrome of ${entry.ref} on the Host (${command}) is not the lock's Chrome ${CHROME_LOCK.version}, and a newer Chrome upgrades a profile for good; the profile is not moved (remove chromePath, so the Account uses the lock's Chrome)`,
          )
        const moved = await moveProfile(from, here)
        located.reason = undefined
        log(`${entry.ref}: its profile moved from ${from.label} to ${here.label} (sha256 ${moved.sha256}); the old copy is ${moved.kept}`)
        return { moved: true, ref: entry.ref, from: from.label, to: here.label, sha256: moved.sha256, kept: moved.kept }
      } finally {
        release()
      }
    }
    const worker = webWorker(
      {
        ref: entry.ref,
        capabilities: all,
        command,
        version,
        attemptTimeoutMinutes,
        maxConcurrentAttempts,
        site,
        web,
        ...(entry.models ? { models: entry.models } : {}),
        subprocess,
        session,
        health,
        misplaced: () => located.reason,
        log,
      },
      artifacts,
      attempts,
    )
    // ADR-0018 decision 2: sign-in and recheck are the Worker's own, found by its ref.
    worker.signIn = (request: SignInStep) =>
      request.step === 'login' ? login(entry.ref, request.cookies) : request.step === 'remote' ? loginRemote(entry.ref) : loginWait(entry.ref, request.cancel)
    worker.recheck = () => recheckOf(entry.ref)
    worker.move = move
    const off = capabilities.registerWorker(worker)
    const registered: Registered = { web, site, health, session }
    webs.set(entry.ref, registered)
    const dispose = () => {
      if (!disposers.delete(dispose)) return
      if (webs.get(entry.ref) === registered) webs.delete(entry.ref)
      off()
      // The Host does not cancel running attempts when the row unloads: the Account's Chrome and display end here, at the `close` clock.
      void session.dispose().catch((error: Error) => log(`${entry.ref}: its browser session did not end cleanly: ${error.message}`))
    }
    disposers.add(dispose)
    return { command, version, capabilities: all, locate, unavailable: () => located.reason ?? health.unavailable() ?? session.busy() }
  }

  // One probe of each Machine, whoever asks first; a probe that throws refuses with its message, never the Host.
  const probes = new Map<string, Promise<string | undefined>>()
  const probed = (machine: { name: string; ssh: SshSettings; home: string }): Promise<string | undefined> => {
    let probe = probes.get(machine.name)
    if (!probe) {
      // The paths of an Account are not needed to probe: the Machine's tools, home and Chrome are the same for all of its Accounts.
      probe = probeMachine(machineSettings(machine, 'probe', 'probe')).catch((error: Error) => `machine ${machine.name} could not be probed: ${error.message}`)
      probes.set(machine.name, probe)
    }
    return probe
  }
  for (const entry of config.accounts ?? []) {
    // Listed whether or not it registers: `system workers` shows a refused Account with its reason; its Worker, once registered, supplies the same view.
    const status: WorkerStatus = {
      runtime: 'web',
      capabilities: [...new Set([...(registry.sites.get(entry.site ?? '')?.map.site?.abilities ?? []), ...entry.capabilities])],
      models: {},
      available: false,
      reason: 'registering',
      ...(entry.label ? { label: entry.label } : {}),
    }
    let version: () => Promise<string> = async () => ''
    let unavailable: () => string | undefined = () => undefined
    disposers.add(
      capabilities.registerListing({
        ref: entry.ref,
        status: () => ({ ...status, ...(unavailable() ? { available: false, reason: unavailable()! } : {}) }),
        quota: async () => ({ unreadable: 'a web account has no quota reader' }),
        version: () => version(),
      }),
    )
    const accepted = (registered: ReturnType<typeof register>) => {
      status.available = true
      status.reason = 'registered'
      status.command = registered.command
      status.capabilities = registered.capabilities
      version = registered.version
      unavailable = registered.unavailable
    }
    const refused = (error: Error) => {
      status.reason = error.message
      failed.set(entry.ref, status.reason)
    }
    if (entry.machine === undefined) {
      try {
        const registered = register(entry)
        accepted(registered)
        // Another place may hold the profile of a profile whose config names this computer: found once, off the registration.
        void registered.locate()
      } catch (error) {
        refused(error as Error)
      }
      continue
    }
    // An Account on a Machine is registered once the Machine has been probed: `system workers` shows it as registering until then, and as
    // refused, with each gap and its fix, when the probe finds one. The probe runs once per Machine.
    const target = machines.get(entry.machine)
    if (typeof target === 'string' || target === undefined) {
      try {
        register(entry)
      } catch (error) {
        refused(error as Error)
      }
      continue
    }
    void (async () => {
      const gaps = await probed(target)
      if (closed) return
      if (gaps) return refused(new Error(gaps))
      const registered = register(entry)
      accepted(registered)
      await registered.locate()
    })().catch((error: Error) => refused(error))
  }
}
