/**
 * The `runtime-cli` row: registers each configured agent account whose CLI and
 * credential are present as a Worker; lists every account's state through
 * `capabilities` (`system workers`). Spawns through the DSH subprocess service. The `web` Accounts are the `runtime-web` row's (ADR-0018 decision 3).
 */
import { isAbsolute } from 'node:path'
import type { Context } from '@deepseek-ai/cordis'
import Schema from '@deepseek-ai/schemastery'
import { defineDomain, domainTable, type Domain } from '@deepseek-ai/dsh-storage-domain'
import { credentialRef } from '@deepseek-ai/dsh-credentials'
import { createHash } from 'node:crypto'
import type {} from '@deepseek-ai/dsh-subprocess' // the Context type of ctx.subprocess
import type { Artifacts } from '@system/artifacts/contract'
import type { Tier, WorkerPort } from '@system/work'
import { CLOCKS, TIERS, systemPath, z, tierCapability } from '@system/work/contract'
import { subprocessSpawner, lazyVersion, type Confiner } from '@system/attempt'
import { agentWorker, type Account, type AttemptBudget } from './agent.ts'
import { adapterFor } from './adapters/index.ts'
import type { QuotaCache, QuotaReport } from './quota.ts'
import { RUNTIME_ABILITIES, type Runtime } from './runtimes.ts'
import { LOCKED_REASON } from '@system/work/contract'
import { REGISTERING, SIGNED_OUT_REASON, type AccountRuntime, type AccountStatus } from './service.ts'

/** What a Runtime can do, declared in code; none for a runtime that is refused. */
const abilitiesOf = (runtime: string): readonly string[] =>
  Object.hasOwn(RUNTIME_ABILITIES, runtime) ? (RUNTIME_ABILITIES as Record<string, readonly string[]>)[runtime]! : []
/** Every Ability any Runtime declares, a closed vocabulary: a profile grants Roles and Tiers, never one of these (nm-1, RES-0064 F3). */
const ABILITIES: ReadonlySet<string> = new Set(Object.values(RUNTIME_ABILITIES).flat())
/** The profile's grants that are Abilities its Runtime does not have; none for a Runtime this row does not know (refused as unknown below). */
const borrowedAbilities = (runtime: string, granted: readonly string[]): string[] =>
  Object.hasOwn(RUNTIME_ABILITIES, runtime) ? granted.filter((c) => ABILITIES.has(c) && !abilitiesOf(runtime).includes(c)) : []

export const name = 'system-runtime-cli'
export const inject = ['capabilities', 'artifacts', 'subprocess', 'credentials', 'storageDomain']

const windowSchema = z.object({ percentUsed: z.number(), resetsAt: z.string().optional() })
/** The last quota reading an attempt's `rate_limit_event`s gave, by account ref: read back after a Host restart (ro-7). */
const agentsDomain = defineDomain({
  name: 'system_agents',
  version: 1,
  tables: {
    quota: domainTable(z.object({ observedAt: z.number(), windows: z.object({ five_hour: windowSchema.optional(), seven_day: windowSchema.optional() }) })),
    /** lockkind-3: the Accounts the provider locked, by ref: when and by which attempt. Only the Worker's `recheck` deletes a row. The previous release declares no such table and does not read it. */
    lock: domainTable(z.object({ at: z.number(), attempt: z.string() })),
  },
})

export interface AccountConfig {
  ref: string
  runtime: AccountRuntime
  capabilities: string[]
  /** The CLI to run; resolved on PATH unless absolute. */
  command?: string
  /** claude-code: the credential-store name of the account's token. */
  tokenRef?: string
  /** Free text for people (an email, a name); shown in `system workers`. */
  label?: string
  /** claude-code: the directory holding the account's `.claude.json` (its provider account ID), relative to $DSH_HOME/system unless absolute; default `claude/<name>`. */
  claudeHome?: string
  /** codex: CODEX_HOME, relative to $DSH_HOME/system unless absolute. */
  codexHome?: string
  /** antigravity: the Account's HOME (holds `.gemini/antigravity-cli` with its login), relative to $DSH_HOME/system unless absolute; default `antigravity/<name>`. */
  agyHome?: string
  /** antigravity: the model group the Account draws on (`gemini` or `3p`). Optional and read by nothing: kept so a profile of the previous release still loads. */
  quotaGroup?: 'gemini' | '3p'
  /** The model per tier; each listed tier adds the capability `tier.<name>`. */
  models?: Partial<Record<Tier, string>>
  /** Optional wall-clock backstop of one attempt, in minutes; overrides the row's. */
  attemptTimeoutMinutes?: number
  /** Stop an attempt whose output has not grown for this many minutes; overrides the row's. */
  attemptStallMinutes?: number
  /** How many attempts of this account run at once; overrides the row's. */
  maxConcurrentAttempts?: number
  /** What one attempt may spend (input tokens, minutes) before it is stopped as over budget; overrides the row's. */
  attemptBudget?: AttemptBudget
  /** Off by default: `true` runs the Runtime's process through `ctx.sandbox.confine` (adapters/sandbox.ts, ADR-0016); every CLI Runtime takes it. */
  sandbox?: boolean
}

export interface Config {
  /** Optional wall-clock backstop of one attempt, in minutes (fractions allowed); default none. */
  attemptTimeoutMinutes?: number
  /** Stop an attempt whose output has not grown for this many minutes (fractions allowed); default 60. */
  attemptStallMinutes?: number
  /** How many attempts of one account run at once (the Host's slots); default 1. */
  maxConcurrentAttempts?: number
  /** What one attempt may spend before it is stopped as over budget; default none. */
  attemptBudget?: AttemptBudget
  /** From this share of a quota window used (1-100, default 80) an account is not chosen while another is under it; when all are over, the step waits. */
  quotaCeilingPercent?: number
  accounts?: AccountConfig[]
  /** Per repository (absolute path): variables `{ NAME: value }` given to its Attempts in the Sandbox; a value that is an existing absolute path is bound read-only. Only the operator sets it. */
  attemptData?: Record<string, Record<string, string>>
  /** A test hook: the quota cache's lifetime (default 10 minutes) and clock. */
  quota?: { ttlMs?: number; now?: () => number; readIdleMs?: number }
}

/** Optional composites default to `undefined`: Schemastery would otherwise fill an unset list or object with `[]`/`{}`, which `apply` reads as a value. */
const budgetSchema = Schema.object({
  inputTokens: Schema.number().description('Maximum total input tokens (including cache reads) one attempt may spend before it is stopped as over budget.'),
  minutes: Schema.number().description('Maximum wall-clock minutes one attempt may run before it is stopped as over budget.'),
}).default(undefined as never)
/** Types only: range and enum checks (tiers, runtimes, whole-number slots) stay in `apply`, whose messages name the account. */
const accountSchema = Schema.object({
  ref: Schema.string().required().description('Unique account identifier in <runtime>/<name> form.'),
  runtime: Schema.string().required().description('CLI runtime adapter name for this account (such as claude-code, codex, or antigravity).'),
  capabilities: Schema.array(Schema.string())
    .required()
    .description('Workflow roles and capabilities granted to this account beyond its runtime abilities and model tiers.'),
  command: Schema.string().description('CLI executable path or name on PATH that overrides the runtime default.'),
  tokenRef: Schema.string().description("Credential-store key name holding this account's authentication token."),
  label: Schema.string().description('Human-readable label (such as an email or alias) shown in system workers.'),
  claudeHome: Schema.string().description('Directory holding the Claude Code account .claude.json, relative to $DSH_HOME/system unless absolute.'),
  codexHome: Schema.string().description('CODEX_HOME directory for a Codex account, relative to $DSH_HOME/system unless absolute.'),
  agyHome: Schema.string().description('HOME directory holding an Antigravity account login, relative to $DSH_HOME/system unless absolute.'),
  quotaGroup: Schema.string().description('Antigravity model group this account draws on (gemini or 3p); accepted for earlier profiles, nothing reads it.'),
  models: Schema.dict(Schema.string())
    .default(undefined as never)
    .description('Map of tier name (economy, standard, frontier) to model identifier, adding each tier.<name> capability.'),
  attemptTimeoutMinutes: Schema.number().description('Optional wall-clock backstop in minutes for one attempt on this account, overriding the row default.'),
  attemptStallMinutes: Schema.number().description(
    'Minutes without output growth before an attempt on this account is stopped as stalled, overriding the row default.',
  ),
  maxConcurrentAttempts: Schema.number().description('Maximum number of attempts this account may run concurrently, overriding the row default.'),
  attemptBudget: budgetSchema.description('Per-attempt token and time budget for this account, overriding the row default.'),
  sandbox: Schema.boolean().description('When true, confines the CLI process through ctx.sandbox.confine instead of running unconfined.'),
})
export const Config: Schema<Config> = Schema.object({
  attemptTimeoutMinutes: Schema.number().description('Optional row-wide wall-clock backstop in minutes for one attempt (none by default).'),
  attemptStallMinutes: Schema.number().description('Row-wide minutes without output growth before an attempt is stopped as stalled (default 60).'),
  maxConcurrentAttempts: Schema.number().description('Row-wide maximum number of concurrent attempts per account (default 1).'),
  attemptBudget: budgetSchema.description('Row-wide per-attempt token and time budget before an attempt is stopped as over budget.'),
  quotaCeilingPercent: Schema.number().description(
    'Quota usage percentage (1 to 100, default 80) at or above which an account is not chosen while another is below it.',
  ),
  accounts: Schema.array(accountSchema).default([]).description('Configured CLI worker accounts registered by this row.'),
  attemptData: Schema.dict(Schema.dict(Schema.string()))
    .default(undefined as never)
    .description(
      "Per repository (absolute path): variables (NAME: value) given to the Attempts whose base is that repository; a value that is an existing absolute path is bound read-only in the Sandbox, never writable. Another repository's Attempts get nothing.",
    ),
  quota: Schema.object({
    ttlMs: Schema.number().description('Lifetime in milliseconds of a cached quota reading before it is refreshed (default 600000).'),
    readIdleMs: Schema.number().description('Silence timeout in milliseconds before a quota reader or probe without output is treated as unreadable.'),
    now: Schema.function().description('Clock function returning the current Unix timestamp in milliseconds for quota cache expiry.'),
  })
    .default(undefined as never)
    .description('Quota reader cache and timing settings (primarily for testing).'),
}) as Schema<Config>

/** The configured models in tier order; a tier that is not a tier is left for the registration to refuse. */
function modelsOf(models: AccountConfig['models']): Partial<Record<Tier, string>> {
  return Object.fromEntries(TIERS.filter((tier) => models?.[tier]).map((tier) => [tier, models![tier]]))
}

/** signout-1, lockkind-3: tells `done` after each Attempt whether it failed `signed-out` or `locked`, or succeeded; other outcomes change nothing. */
function signOutOnAttempt(worker: WorkerPort, done: (outcome: 'signed-out' | 'locked' | 'succeeded', attemptId: string) => Promise<void>): WorkerPort {
  return {
    ...worker,
    async run(request) {
      const result = await worker.run(request)
      if (result.failure?.kind === 'signed-out') await done('signed-out', request.attemptId)
      else if (result.failure?.kind === 'locked') await done('locked', request.attemptId)
      else if (result.status === 'succeeded') await done('succeeded', request.attemptId)
      return result
    },
  }
}

export async function apply(ctx: Context, config: Config): Promise<void> {
  for (const [repository, env] of Object.entries(config.attemptData ?? {})) {
    if (!isAbsolute(repository)) throw new Error(`attemptData: ${repository} is not an absolute repository path`)
    for (const name of Object.keys(env))
      if (!/^[A-Z_][A-Z0-9_]*$/.test(name) || ['HOME', 'PATH', 'CI'].includes(name))
        throw new Error(`attemptData: ${repository}: ${name} is not a variable name that may be set (UPPER_SNAKE_CASE, not HOME, PATH or CI)`)
  }
  const ceiling = config.quotaCeilingPercent
  if (ceiling !== undefined && !(typeof ceiling === 'number' && ceiling >= 1 && ceiling <= 100))
    throw new Error(`quotaCeilingPercent is ${String(ceiling)}; it must be a number from 1 to 100`)

  // Own listings, Workers and the domain from the first registration. Cordis waits for an
  // async apply to settle before unloading, but clears the fiber's uid as soon as disposal starts.
  let closed = false
  const row: Activation = { registrations: [], stopped: () => closed || ctx.fiber?.uid === null }
  const unload = async () => {
    closed = true
    for (const unregister of row.registrations.splice(0).reverse()) unregister()
    const domain = row.domain
    row.domain = undefined
    await domain?.close().catch((error: unknown) => {
      ctx.logger(name).warn('closing the system_agents domain failed: %s', error instanceof Error ? error.message : String(error))
    })
  }
  ctx.effect(() => unload, 'agent registrations and storage')
  let ready = false
  try {
    await registerAccounts(ctx, config, row)
    ready = !row.stopped()
  } finally {
    if (!ready) await unload()
  }
}

interface Activation {
  registrations: (() => void)[]
  domain?: Domain<typeof agentsDomain>
  stopped: () => boolean
}

async function registerAccounts(ctx: Context, config: Config, row: Activation): Promise<void> {
  const capabilities = ctx.get('capabilities')!
  const artifacts = ctx.get('artifacts') as Artifacts
  const subprocess = ctx.get('subprocess')!
  const credentials = ctx.get('credentials')!
  const attempts = systemPath(ctx, 'attempts')
  const statuses: AccountStatus[] = []
  // The first registered ref of each provider account (runtime:id).
  const seen = new Map<string, string>()
  const versions = new Map<string, () => Promise<string>>()
  // Accounts out of routing as signed out (authgate-1, signout-1), until a later quota read or Attempt succeeds. `byAttempt`: an Attempt failed
  // `signed-out` (a `setup-token` token's quota read says "no plan limits", so only the Attempt shows it); only a success clears it, not an unreadable
  // quota. `digest`: sha256 of the credential `tokenRef` names then, in memory only; the Account is back once the credential differs.
  const signedOut = new Map<string, { byAttempt: boolean; digest?: string }>()
  const tokenRefs = new Map((config.accounts ?? []).flatMap((a) => (a.tokenRef ? [[a.ref, credentialRef(a.tokenRef)] as const] : [])))
  const digestOf = async (ref: string): Promise<string | undefined> => {
    const key = tokenRefs.get(ref)
    const value = key ? (await credentials.resolve(key).catch(() => undefined))?.value : undefined
    return value === undefined ? undefined : createHash('sha256').update(value).digest('hex')
  }
  // One home for the rule: a mark whose credential now differs from the one it was set under is removed (the status and both quota answers call this).
  const dropIfCredentialChanged = async (ref: string): Promise<void> => {
    const out = signedOut.get(ref)
    if (out?.digest !== undefined && (await digestOf(ref)) !== out.digest) signedOut.delete(ref)
  }
  // The Account's view as its Runtime tells it: a refused or registering one included; its version is asked apart (`versions`).
  const emailHomes = new Map<string, { adapter: NonNullable<ReturnType<typeof adapterFor>>; dir: string }>()
  const statusOf = async (status: AccountStatus): Promise<AccountStatus> => {
    const home = emailHomes.get(status.ref)
    const email = home?.adapter.email(home.dir)
    const live = email ? { ...status, email } : { ...status }
    if (locks.has(status.ref)) return { ...live, available: false, reason: LOCKED_REASON }
    await dropIfCredentialChanged(status.ref)
    return signedOut.has(status.ref) ? { ...live, available: false, reason: SIGNED_OUT_REASON } : live
  }
  const quotas = new Map<string, QuotaCache>()
  // lockkind-3: Accounts the provider locked, read from the stored `lock` table once the domain is open; only `recheck` below clears one (lockkind-4).
  const locks = new Map<string, { at: number; attempt: string }>()
  const spawner = subprocessSpawner(subprocess)
  const quota = async (ref: string, options?: { fresh?: boolean }): Promise<QuotaReport> => {
    if (locks.has(ref)) return { unreadable: LOCKED_REASON, locked: true }
    const cache = quotas.get(ref)
    if (cache) {
      if (options?.fresh) cache.invalidate()
      const report = await cache.get()
      await dropIfCredentialChanged(ref)
      if ('unreadable' in report && report.signedOut) signedOut.set(ref, { byAttempt: false, digest: await digestOf(ref) })
      else if (!('unreadable' in report) || !signedOut.get(ref)?.byAttempt) signedOut.delete(ref)
      // A mark an Attempt set outlives an unreadable read: routing reads this answer, and ranks any other unreadable one as a step it may take.
      if ('unreadable' in report && signedOut.has(ref)) return { unreadable: SIGNED_OUT_REASON, signedOut: true }
      return report
    }
    const status = statuses.find((s) => s.ref === ref)
    if (!status) return { unreadable: `no quota reader for ${ref}` }
    // An Account with no quota reader is marked signed out only by an Attempt: routing reads the mark here, as it does a failed read.
    if ((await statusOf(status)).reason === SIGNED_OUT_REASON) return { unreadable: SIGNED_OUT_REASON, signedOut: true }
    if (status.reason === REGISTERING) return { unreadable: 'still registering' }
    return { unreadable: status.available ? `no quota reader for ${ref}` : `not registered: ${status.reason}` }
  }
  // Every account is listed from the start, as registering: the Host serves while this loop is still going (WW6e).
  const entries = (config.accounts ?? []).map((account) => {
    const status: AccountStatus = {
      ref: account.ref,
      runtime: account.runtime,
      capabilities: [...new Set([...abilitiesOf(account.runtime), ...account.capabilities.filter((c) => !borrowedAbilities(account.runtime, [c]).length)])],
      models: modelsOf(account.models),
      ...(account.label ? { label: account.label } : {}),
      available: false,
      reason: REGISTERING,
    }
    statuses.push(status)
    // Listed from the start: `system workers` shows the accounts still registering, and one that is refused; its Worker, once registered, supplies the same view.
    row.registrations.push(
      capabilities.registerListing({
        ref: account.ref,
        status: () => statusOf(status),
        quota: (fresh) => quota(account.ref, { fresh }),
        version: async () => (await versions.get(account.ref)?.()) as string,
      }),
    )
    return { account, status }
  })
  // After the accounts are listed (as registering), which `system workers` serves while this awaits. Optional: a bare context (a test's) keeps no readings across a restart.
  const domain = await ctx.get('storageDomain')?.open(agentsDomain)
  row.domain = domain
  if (row.stopped()) return
  const observations = domain?.table('quota')
  const lockTable = domain?.table('lock')
  for (const { account } of entries) {
    const lock = lockTable?.get(account.ref)
    if (lock) locks.set(account.ref, lock)
  }
  for (const { account, status } of entries) {
    try {
      const unknown = Object.keys(account.models ?? {}).filter((tier) => !(TIERS as readonly string[]).includes(tier))
      if (unknown.length) throw new Error(`unknown tier ${unknown.join(', ')}; tiers are ${TIERS.join(', ')}`)
      const borrowed = borrowedAbilities(account.runtime, account.capabilities)
      if (borrowed.length)
        throw new Error(
          `${borrowed.join(', ')} ${borrowed.length > 1 ? 'are Abilities' : 'is an Ability'} that Runtime ${account.runtime} does not have; an Ability is declared by the Runtime, not granted in the profile`,
        )
      const tiers = TIERS.filter((tier) => account.models?.[tier])
      const slots = account.maxConcurrentAttempts ?? config.maxConcurrentAttempts
      if (slots !== undefined && !(Number.isInteger(slots) && slots >= 1))
        throw new Error(`maxConcurrentAttempts is ${slots}; it must be a whole number of at least 1`)
      const offered = [...new Set([...abilitiesOf(account.runtime), ...account.capabilities, ...tiers.map(tierCapability)])]
      status.capabilities = offered
      const attemptTimeoutMinutes = account.attemptTimeoutMinutes ?? config.attemptTimeoutMinutes
      const attemptStallMinutes = account.attemptStallMinutes ?? config.attemptStallMinutes ?? CLOCKS.attemptOutputStallMs / 60_000
      let askVersion: () => Promise<string>
      // A runtime with no adapter is refused here (the web Runtime's Accounts are the runtime-web row's; the profile check refuses one under this row).
      const adapter = adapterFor(account.runtime)
      if (!adapter) throw new Error(`unknown runtime ${account.runtime}`)
      const command = await subprocess.resolveExecutable(account.command ?? adapter.defaultCommand)
      if (row.stopped()) return
      status.command = command
      askVersion = lazyVersion(subprocess, command)
      const resolved: Account = {
        ref: account.ref,
        runtime: account.runtime as Runtime,
        capabilities: offered,
        command,
        version: askVersion,
        models: account.models,
        attemptTimeoutMinutes,
        attemptStallMinutes,
        attemptBudget: account.attemptBudget ?? config.attemptBudget,
        ...(account.sandbox ? { sandbox: true } : {}),
        maxConcurrentAttempts: slots,
        quotaCeilingPercent: config.quotaCeilingPercent,
        quota: (fresh) => quota(account.ref, { fresh }),
      }
      // The adapter checks the credential and sets the Account's hooks; the provider's account ID comes from the account's own files: unknown leaves it registered; a known one registers once.
      const {
        quota: cache,
        providerAccount: id,
        home: identityHome,
      } = await adapter.register({
        account,
        resolved,
        command,
        subprocess,
        credentials,
        home: (relative) => systemPath(ctx, relative),
        quota: { ttlMs: config.quota?.ttlMs, now: config.quota?.now, readIdleMs: config.quota?.readIdleMs },
        observations,
        logger: ctx.logger('system-runtime-cli'),
      })
      if (row.stopped()) return
      if (cache) quotas.set(account.ref, cache)
      const key = id && `${account.runtime}:${id}`
      if (id) status.providerAccount = id
      if (identityHome) emailHomes.set(account.ref, { adapter, dir: identityHome })
      if (key && seen.has(key))
        throw new Error(`provider account ${id} is already registered as ${seen.get(key)}; two refs on one account would count its quota twice`)
      row.registrations.push(
        capabilities.registerWorker({
          ...signOutOnAttempt(
            agentWorker(resolved, artifacts, spawner, attempts, {
              sandbox: () => ctx.get('sandbox') as Confiner | undefined,
              attemptSetup: () => ctx.get('attemptSetup'),
              attemptData: config.attemptData,
              logger: ctx.logger('system-runtime-cli'),
            }),
            async (outcome, attemptId) => {
              if (outcome === 'locked') {
                const lock = { at: Date.now(), attempt: attemptId }
                locks.set(account.ref, lock)
                await lockTable?.put(account.ref, lock)
              } else if (outcome === 'signed-out') signedOut.set(account.ref, { byAttempt: true, digest: await digestOf(account.ref) })
              else signedOut.delete(account.ref)
            },
          ),
          status: () => statusOf(status),
          version: askVersion,
          // lockkind-4: the operator, who has looked at the account, vouches for it; nothing goes to the provider and no CLI is spawned.
          // When the provider still refuses, the next attempt fails `locked` and stores the lock again.
          recheck: async () => {
            const lock = locks.get(account.ref)
            if (!lock) {
              // The operator vouches for a signed-out Account too: the mark leaves the set, nothing is sent; the next attempt that fails `signed-out` sets it again.
              const mark = signedOut.get(account.ref)
              if (!mark) return { ready: true, state: 'ready', detail: 'not locked' }
              signedOut.delete(account.ref)
              // The cached report may be the signed-out read that set the mark: drop it, so the next quota read asks the provider again (nothing is sent now).
              quotas.get(account.ref)?.invalidate()
              return { ready: true, state: 'ready', detail: `signed-out mark set by ${mark.byAttempt ? 'an attempt' : 'a quota read'} removed` }
            }
            await lockTable?.delete(account.ref)
            locks.delete(account.ref)
            return { ready: true, state: 'ready', detail: `lock recorded at ${new Date(lock.at).toISOString()} cleared` }
          },
        }),
      )
      if (key) seen.set(key, account.ref)
      status.available = true
      status.reason = 'registered'
      versions.set(account.ref, askVersion)
    } catch (error) {
      if (row.stopped()) return
      status.reason = (error as Error).message
      quotas.delete(account.ref)
    }
  }
}
