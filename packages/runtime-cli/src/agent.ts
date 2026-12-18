/**
 * One account of one agent CLI as a System Worker (ADR-0004 decisions 4-6,
 * ADR-0005). Each attempt: prepare the workspace, run the CLI headless through
 * a `Spawner` (the DSH subprocess service in production), capture outputs,
 * store the whole log and prompt, clean up. Cancellation aborts the process range with a
 * 30 s grace; whatever the attempt produced is kept as unaccepted partial output.
 * An attempt past its time limit is stopped the same way but fails: nobody cancelled it.
 */
import { existsSync, readFileSync, realpathSync, rmSync } from 'node:fs'
import { basename, dirname, join } from 'node:path'
import type { Artifacts } from '@system/artifacts/contract'
import type { Tier, WorkerRequest, WorkerResult } from '@system/work'
import { CLOCKS, requestedTier, writesRepository, type WorkerPort } from '@system/work/contract'
import { git, removeWorktree } from '@system/git'
import { adapterFor } from './adapters/index.ts'
import {
  SANDBOX_LAYER_UNAVAILABLE,
  attemptSandbox,
  exited,
  minutesToMs,
  readIdentity,
  realHost,
  restoreWrite,
  runAttempt,
  startCommand,
  startOf,
  type AttemptSetupHook,
  type Confiner,
  type SandboxHost,
  type Spawner,
} from '@system/attempt'
import type { QuotaEvent, QuotaReport } from './quota.ts'
import type { Runtime } from './runtimes.ts'
import { prompt } from './prompt.ts'
import { reopen } from './reopen.ts'
import { vendorFailure } from './vendor-text.ts'

export interface Account {
  ref: string
  runtime: Runtime
  capabilities: string[]
  /** Absolute path of the CLI. */
  command: string
  /** Its `--version` output, asked when first needed. */
  version: () => Promise<string>
  /** claude-code: resolves the credential named by the account's tokenRef. */
  token?: () => Promise<string | undefined>
  /** codex: the account's System-owned CODEX_HOME holding `auth.json`. */
  codexHome?: string
  /** antigravity: the Account's System-owned HOME, holding `.gemini/antigravity-cli` (its login, and the permission rules System writes). */
  agyHome?: string
  /** antigravity: accepted for profiles of the previous release; nothing reads it (agyusage-1). */
  quotaGroup?: 'gemini' | '3p'
  /** The model to run for each offered tier; a step with no tier gets `standard`, else the CLI's default. */
  models?: Partial<Record<Tier, string>>
  /** Optional wall-clock backstop of one attempt, in minutes (fractions allowed); none when absent. */
  attemptTimeoutMinutes?: number
  /** An attempt whose stream grows no more for this many minutes is stopped and fails "stalled". */
  attemptStallMinutes?: number
  /** What one attempt may spend before it is stopped and fails "over budget" (PROP-0007 decision 2). */
  attemptBudget?: AttemptBudget
  /** Off by default: run the Runtime's process through `ctx.sandbox.confine` (adapters/sandbox.ts, ADR-0016). */
  sandbox?: boolean
  /** How many attempts of this account run at once (the Host's slots); default 1. */
  maxConcurrentAttempts?: number
  /** From this share of a quota window used the account is not chosen (the row's `quotaCeilingPercent`; routing's default is 80). */
  quotaCeilingPercent?: number
  /** The account's cached quota reading; routing reads it and records it with the choice. */
  quota?: (fresh?: boolean) => Promise<QuotaReport>
  /** Runtimes that report quota windows: told the ones an attempt's `rate_limit_event`s reported (the last of each window); a throwing hook never fails the attempt. */
  onRateLimit?: (events: ReadonlyArray<QuotaEvent>) => void
}

/** Input tokens (cache reads included) and minutes; either may be absent. */
export interface AttemptBudget {
  inputTokens?: number
  minutes?: number
}

/** Where the CLI's process ID is kept while an attempt runs, so a later Host can tell whether it is gone. */
const attemptName = (attemptId: string) => attemptId.replace(/[^a-z0-9-]/gi, '_')
const pidFile = (attemptsDir: string, attemptId: string) => join(attemptsDir, `${attemptName(attemptId)}.pid`)

/**
 * Remove a lost attempt's directory and its worktree registration once its process is gone (the live run's `finally` did that for
 * an attempt this Host ran). The repository is found from the worktree's own git link. A failure is swallowed: the slot is freed anyway.
 */
async function removeLeftovers(attemptsDir: string, attemptId: string): Promise<void> {
  const dir = join(attemptsDir, attemptName(attemptId))
  try {
    if (!existsSync(dir)) return
    restoreWrite(dir)
    const work = join(dir, 'work')
    if (existsSync(join(work, '.git'))) {
      const common = (await git(work, ['rev-parse', '--path-format=absolute', '--git-common-dir']).catch(() => '')).trim()
      if (common) await removeWorktree(common, work)
    }
    rmSync(dir, { recursive: true, force: true })
  } catch {
    /* left for the operator; the attempt is gone all the same */
  }
}

export interface AgentWorkerOptions {
  /** How long a stopped attempt's process gets to end before it is killed; default `CLOCKS.attemptGraceMs`. */
  graceMs?: number
  /** How long the Worker waits for the process group to drain after the kill; default `CLOCKS.drainMs`. */
  drainMs?: number
  /** DSH's Sandbox, asked for at each attempt of an Account whose `sandbox` is set; default none. */
  sandbox?: () => Confiner | undefined
  /** The verifiers plugin's `attemptSetup`, asked for at each attempt: the base's setup checks run on the worktree before the Worker starts (i-135); default none. */
  attemptSetup?: () => AttemptSetupHook | undefined
  /** The host's facts the Sandbox policy needs; a test injects them. */
  host?: SandboxHost
  /** The operator's data paths per repository (the row's `attemptData`): an Attempt whose base is that repository gets the variables, and the paths read-only. */
  attemptData?: Record<string, Record<string, string>>
  /** The row's logger: a swallowed teardown or cleanup failure of an attempt is one warning line. */
  logger?: { warn(format: string, ...args: unknown[]): void }
}

/** The entry of `attemptData` for the Attempt's base repository; none for another repository or for no base. */
function dataOf(all: Record<string, Record<string, string>> | undefined, repository: string | undefined): Record<string, string> | undefined {
  if (!all || !repository) return undefined
  const real = (p: string) => {
    try {
      return realpathSync(p)
    } catch {
      return p
    }
  }
  const mine = real(repository)
  return Object.entries(all).find(([path]) => path === repository || real(path) === mine)?.[1]
}

/** The Host's slots limit how many attempts of an account run at once, so none queues here. */
export function agentWorker(account: Account, artifacts: Artifacts, spawner: Spawner, attemptsDir: string, options: AgentWorkerOptions = {}): WorkerPort {
  return {
    ref: account.ref,
    capabilities: account.capabilities,
    provider: adapterFor(account.runtime)?.provider,
    maxConcurrentAttempts: account.maxConcurrentAttempts,
    slotKey: adapterFor(account.runtime)?.slotKey?.(account),
    quotaCeilingPercent: account.quotaCeilingPercent,
    quota: account.quota,
    run: (request) => attempt(account, artifacts, spawner, attemptsDir, request, options),
    async gone(attemptId) {
      const file = pidFile(attemptsDir, attemptId)
      if (!existsSync(file)) {
        await removeLeftovers(attemptsDir, attemptId)
        return true
      }
      const id = readIdentity(readFileSync(file, 'utf8'))
      if (id && !exited(id.pid, id.start)) return false
      rmSync(file, { force: true })
      await removeLeftovers(attemptsDir, attemptId)
      return true
    },
    async end(attemptId) {
      const file = pidFile(attemptsDir, attemptId)
      if (!existsSync(file)) return false
      const id = readIdentity(readFileSync(file, 'utf8'))
      // Only a process whose start time is recorded and still matches is signalled: a reused ID, or an identity nobody recorded, never is.
      if (!id?.start || !id.pgid || startOf(id.pid) !== id.start) return false
      // The CLI leads its own group (the subprocess service starts it so): end the group, and never a group the CLI does not lead.
      const target = id.pgid === id.pid ? -id.pid : id.pid
      const stopped = async (ms: number) => {
        for (const stop = Date.now() + ms; Date.now() < stop; await new Promise((resolve) => setTimeout(resolve, CLOCKS.agentStopPollMs)))
          if (exited(id.pid, id.start)) return true
        return false
      }
      for (const [signal, wait] of [
        ['SIGTERM', 3000],
        ['SIGKILL', 5000],
      ] as const) {
        try {
          process.kill(target, signal)
        } catch {
          /* already gone */
        }
        if (await stopped(wait)) {
          rmSync(file, { force: true })
          await removeLeftovers(attemptsDir, attemptId)
          return true
        }
      }
      return false
    },
  }
}

async function attempt(
  account: Account,
  artifacts: Artifacts,
  spawner: Spawner,
  attemptsDir: string,
  request: WorkerRequest,
  {
    graceMs = CLOCKS.attemptGraceMs,
    drainMs = CLOCKS.drainMs,
    logger,
    sandbox = () => undefined,
    attemptSetup = () => undefined,
    host = realHost(),
    attemptData,
  }: AgentWorkerOptions,
): Promise<WorkerResult> {
  const tier = requestedTier(request.capabilities)
  const model = tier ? account.models?.[tier] : account.models?.standard
  const executor: NonNullable<WorkerResult['executor']> = {
    ref: account.ref,
    account: account.ref.split('/').slice(1).join('/') || account.ref,
    command: account.command,
    version: await account.version(),
    ...(tier ? { tier } : {}),
    ...(model ? { model } : {}),
  }
  const adapter = adapterFor(account.runtime)!
  const pre = await adapter.preflight(account)
  if ('failed' in pre) return { status: 'failed', outputs: {}, reason: pre.failed, executor }
  let stdout = () => ''
  let promptText: string | undefined
  const secrets = [await account.token?.()]
  const setup = attemptSetup()
  const run = () =>
    runAttempt({
      secrets,
      ...(logger ? { warn: (line: string) => logger.warn('%s', line) } : {}),
      ...(account.sandbox ? { dependencies: { cache: join(dirname(attemptsDir), 'node-modules-cache') } } : {}),
      artifacts,
      ref: account.ref,
      executor,
      request,
      dir: join(attemptsDir, attemptName(request.attemptId)),
      timeoutMs: minutesToMs(account.attemptTimeoutMinutes),
      stallMs: minutesToMs(account.attemptStallMinutes),
      cancelReason: 'cancelled; the agent was stopped',
      log: () => stdout(),
      reopen,
      ...(setup ? { setup } : {}),
      prompt: () => promptText,
      turn: async (ctx) => {
        const { ws } = ctx
        const text = prompt(ws, request)
        promptText = text
        const staged = await pre.stage(ws.root)
        const invocation = adapter.invocation({
          command: account.command,
          ws,
          prompt: text,
          model,
          codeWrite: writesRepository(request.capabilities),
          env: staged.env,
          ...(account.sandbox ? { sandbox: account.sandbox } : {}),
        })
        executor.scope = invocation.scope
        // The layer is part of the spawn: when it cannot start, or enforces less than all, the attempt fails Outside and the Runtime never runs unwrapped (ADR-0016 decision 3).
        let argv = invocation.argv
        if (account.sandbox) {
          const confiner = sandbox()
          if (!confiner)
            return {
              failure: `${SANDBOX_LAYER_UNAVAILABLE}: the sandbox service (the sandbox-local row) is not mounted`,
              fields: { kind: 'load', cause: 'sandbox-layer' },
            }
          try {
            // The adapter built the PATH (baseEnv); the Attempt's own `system` goes first on it, and the policy is from the same release (sbxpre-2, sbxpre-3).
            const given = attemptSandbox(
              ws,
              {
                state: dirname(attemptsDir),
                command: account.command,
                env: invocation.env,
                writesRepository: writesRepository(request.capabilities),
                data: dataOf(attemptData, ws.base?.repository),
              },
              host,
            )
            invocation.env = given.env
            const confined = await confiner.confine(
              invocation.argv.map((arg, i) => (i === 0 && arg === account.command ? startCommand(arg, host.home()) : arg)),
              given.policy,
              ctx.signal,
            )
            if (confined.enforcement !== 'full')
              return {
                failure: `${SANDBOX_LAYER_UNAVAILABLE}: the runner enforces ${confined.enforcement}, not full`,
                fields: { kind: 'load', cause: 'sandbox-layer' },
              }
            argv = confined.argv
            executor.scope = { ...invocation.scope, sandbox: basename(argv[0]!) }
          } catch (error) {
            return { failure: `${SANDBOX_LAYER_UNAVAILABLE}: ${(error as Error).message}`, fields: { kind: 'load', cause: 'sandbox-layer' } }
          }
        }
        // Remove every host variable the agent was not given (SSH agent, tokens, ...).
        const env: Record<string, string | undefined> = Object.fromEntries(Object.keys(process.env).map((key) => [key, undefined]))
        Object.assign(env, invocation.env)
        // The checks the Task pins, a file beside the worktree: `system checks preflight` reads them there, not from the checkout (ADR-0052 decision 6).
        if (ws.checks) env.SYSTEM_CHECKS = ws.checks
        // pnpm puts its store on the project's device, and the hidden home is another one: keep it inside the attempt, the one place that is writable.
        if (account.sandbox) env.npm_config_store_dir = join(ws.root, '.pnpm-store')
        // Staging and confinement can await. DSH rejects a pre-aborted spawn before creating a process handle.
        if (ctx.signal.aborted) return {}
        const spawned = spawner.spawn({ argv, cwd: ws.work, env, signal: ctx.signal, graceMs, drainMs, pidFile: pidFile(attemptsDir, request.attemptId) })
        // Over budget is stopped through the lifecycle's abort, and fails with what was spent.
        const budget = account.attemptBudget
        const overBudget = (input: number | undefined) =>
          budget?.inputTokens !== undefined && input !== undefined && input > budget.inputTokens
            ? `over budget: input tokens (${input} of ${budget.inputTokens})`
            : undefined
        const budgetTimer =
          budget?.minutes === undefined ? undefined : setTimeout(() => ctx.stop(`over budget: ${budget.minutes} minutes`), budget.minutes * 60_000)
        stdout = spawned.stdout
        // Output that grew is activity: what it says so far is the attempt's progress.
        const read = adapter.progress()
        let seen = 0
        ctx.activity()
        const watch = setInterval(() => {
          const out = spawned.stdout()
          if (out.length === seen) return
          seen = out.length
          ctx.activity()
          const progress = read(out)
          request.progress?.(progress)
          const over = overBudget(progress.inputTokens)
          if (over) ctx.stop(over)
        }, CLOCKS.attemptProgressMs)
        watch.unref()
        const done = await spawned.done.finally(() => {
          clearInterval(watch)
          clearTimeout(budgetTimer)
          rmSync(pidFile(attemptsDir, request.attemptId), { force: true })
        })
        const out = spawned.stdout()
        // Even a rejected or stopped attempt tells the truth about quota.
        const events = adapter.rateLimitEvents?.(out)
        if (events?.length && account.onRateLimit)
          try {
            account.onRateLimit(events)
          } catch {
            /* a bad hook cannot fail the attempt */
          }
        // The CLI has ended: a refreshed login is copied back whatever follows, since Codex has rotated the token the Account still holds.
        let parsed: ReturnType<typeof adapter.parse>
        try {
          parsed = adapter.parse(out, { ws })
        } catch (error) {
          // The first error is the one the Attempt reports; a failing copy-back does not replace it.
          try {
            await staged.finish()
          } catch {
            /* the parse error is the one reported */
          }
          throw error
        }
        await staged.finish()
        if (parsed.servedModels?.length) executor.servedModels = parsed.servedModels
        const summary = adapter.summarize(out)
        const finalResult = parsed.finalResult ? { finalResult: parsed.finalResult } : {}
        if (done.exitCode !== 0 || !parsed.ok) {
          const why = done.signal ? `signal ${done.signal}` : `exit ${done.exitCode}`
          // A clean CLI exit with a blocked task is not a provider failure. A warning on stderr must not take its Account out of routing.
          const blocked = done.exitCode === 0 && parsed.finalResult?.status === 'blocked'
          const fields = parsed.failure ?? (blocked ? undefined : vendorFailure(spawned.stderr()))
          return {
            failure: `${account.ref} ${why}: ${(parsed.message || spawned.stderr()).slice(0, 500)}`,
            ...(fields ? { fields } : {}),
            ...finalResult,
            summary,
            usage: parsed.usage,
            ...(parsed.usageGap ? { usageGap: parsed.usageGap } : {}),
          }
        }
        // The last turn may arrive between polls. Finish the last line at EOF; aborting now would discard the reported usage.
        const over = budget?.inputTokens === undefined ? undefined : overBudget(read(out.endsWith('\n') ? out : out + '\n').inputTokens)
        return {
          ...(over ? { failure: over } : finalResult),
          ...(!over && parsed.message ? { message: parsed.message } : {}),
          summary,
          usage: parsed.usage,
          ...(parsed.usageGap ? { usageGap: parsed.usageGap } : {}),
        }
      },
    })
  return adapter.exclusive ? adapter.exclusive(account, run) : run()
}
