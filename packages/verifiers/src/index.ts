/**
 * The `verifiers` row: registers `code.required-checks`, `release.install-check` and
 * `research.citation-check` and the Artifact kinds of their criteria and
 * evidence (ADR-0003 decisions 6-8, ADR-0004 decisions 12-13).
 */
import type { Context } from '@deepseek-ai/cordis'
import Schema from '@deepseek-ai/schemastery'
import type {} from '@deepseek-ai/dsh-subprocess' // the Context type of ctx.subprocess
import { subprocessSpawner, type AttemptSetupHook, type Confiner } from '@system/attempt'
import type { Artifacts } from '@system/artifacts/contract'
import type {} from '@system/work/contract' // the Context type of ctx.capabilities
import {
  CHECKS_KIND,
  CHECKS_V2_KIND,
  CHECK_OUTPUT_KIND,
  CHECK_RUN_KIND,
  CHECK_RUN_V2_KIND,
  DEFAULT_NAMED_TEST_TIMEOUT_SECONDS,
  checkRunSchema,
  checkRunV2Schema,
  checksSchema,
  checksV2Schema,
  requiredChecks,
} from './checks.ts'
import { attemptSetup } from './attempt-setup.ts'
import { CHECK_LOAD_KIND, checkLoadSchema } from './load-evidence.ts'
import { installCheck } from './install-check.ts'
import { CITATION_CHECK_KIND, CITATION_CRITERIA_KIND, citationCheck, citationCheckSchema, citationCheckV10, citationCriteriaSchema } from './citations.ts'
import { PLAN_ITEMS_CHECK_KIND, PLAN_ITEMS_CRITERIA_KIND, planItemsCheck, planItemsCheckSchema, planItemsCriteriaSchema } from './plan-items.ts'

export * from './checks.ts'
export * from './attempt-setup.ts'
export { inDependencyOrder, outputTail, stopLeftovers } from './check-run.ts'
export * from './citations.ts'
export * from './install-check.ts'
export * from './load-evidence.ts'
export * from './plan-items.ts'
export { checkEnvironment, runningRelease } from './environment.ts'

export const name = 'system-verifiers'
export const inject = ['capabilities', 'artifacts', 'subprocess']

const DEFAULT_MAX_CONCURRENT_CHECKS = 2

export interface Config {
  /** Variables (names `[A-Z_][A-Z0-9_]*`, not HOME, PATH or CI) given to every `code.required-checks` check, e.g. RUSTUP_HOME. */
  checkEnv?: Record<string, string>
  /** Names of `checkEnv` whose path a check may write in the Sandbox; every other path `checkEnv` names is read-only. Default none. */
  checkWritable: string[]
  /** How many `code.required-checks` runs go at once on the machine; the others wait for a check slot. Default 2. */
  maxConcurrentChecks: number
  /** Seconds a single test named by `satisfied-tests-v1` may run (a backstop for a hang, not a budget). Default 1800. */
  namedTestTimeoutSeconds: number
  /** Host names or addresses `research.citation-check` may fetch although internal (loopback, private, link-local); empty by default. Only a test profile sets it. */
  citationInternalHosts: string[]
  /** `citations-v8`: the PDF-to-text tool (a name on PATH, or a path); default `pdftotext`. */
  pdfToText: string
  /** Seconds one run of that tool may take (a backstop for a hang). Default 600. */
  pdfToTextTimeoutSeconds: number
  /** Pressure (`some avg10` of /proc/pressure/{cpu,io,memory}) over which a failure is `load`; unset means off, so no failure is `load` (i-40). */
  loadPressureMax?: number
  /** The `/proc` the pressure is read from; default `/proc`. Only a test profile sets it. */
  procRoot?: string
}
export const Config: Schema<Config> = Schema.object({
  checkEnv: Schema.dict(Schema.string()).description(
    'Additional environment variables (UPPER_SNAKE_CASE, excluding HOME, PATH, and CI) passed to every code.required-checks command.',
  ),
  checkWritable: Schema.array(Schema.string())
    .default([])
    .description(
      'Names of checkEnv variables whose path a check may write in the Sandbox (a cache directory); the other paths checkEnv names are read-only. A writable path persists, is shared by every Work and repository, and must hold no program the Host runs.',
    ),
  maxConcurrentChecks: Schema.number()
    .min(1)
    .step(1)
    .default(DEFAULT_MAX_CONCURRENT_CHECKS)
    .description('Maximum number of code.required-checks runs allowed to execute concurrently on this Host.'),
  namedTestTimeoutSeconds: Schema.number()
    .min(1)
    .step(1)
    .default(DEFAULT_NAMED_TEST_TIMEOUT_SECONDS)
    .description('Backstop timeout in seconds for a single test run under satisfied-tests-v1.'),
  citationInternalHosts: Schema.array(Schema.string())
    .default([])
    .description('Host names or IP addresses that research.citation-check may fetch even when they resolve to internal addresses.'),
  pdfToText: Schema.string()
    .default('pdftotext')
    .description('The PDF-to-text tool research.citation-check runs for citations-v8 on a PDF source: a name found on PATH, or a path.'),
  pdfToTextTimeoutSeconds: Schema.number().min(1).step(1).default(600).description('Backstop timeout in seconds for one run of the PDF-to-text tool.'),
  loadPressureMax: Schema.number().description(
    'Pressure (avg10 of the some line of /proc/pressure/cpu, io and memory) over which a failure that is not the change is load; unset means no failure is load, it is unstable.',
  ),
  procRoot: Schema.string().description('The /proc directory the pressure is read from; only a test profile sets it.'),
})

export function apply(ctx: Context, config: Config): void {
  const capabilities = ctx.get('capabilities')!
  const artifacts = ctx.get('artifacts') as Artifacts
  // `ctx.sandbox` is DSH's (the `sandbox-local` row); read when a check runs, so a check with none mounted is refused, never run unconfined.
  const sandbox = () => ctx.get('sandbox') as Confiner | undefined
  const citationOptions = {
    internalHosts: config.citationInternalHosts,
    pdfToText: config.pdfToText,
    pdfToTextTimeoutMs: config.pdfToTextTimeoutSeconds * 1000,
  }
  const dispose = [
    artifacts.registerKind({ ...CHECKS_KIND, content: checksSchema }),
    artifacts.registerKind({ ...CHECKS_V2_KIND, content: checksV2Schema }),
    artifacts.registerKind({ ...CHECK_RUN_KIND, content: checkRunSchema }),
    artifacts.registerKind({ ...CHECK_LOAD_KIND, content: checkLoadSchema }),
    // Item i-130, i-133: `code.required-checks` writes `check-run@2` and its `check-output@1` blobs; `install-check.ts` still writes `check-run@1`.
    artifacts.registerKind({ ...CHECK_OUTPUT_KIND }),
    artifacts.registerKind({ ...CHECK_RUN_V2_KIND, content: checkRunV2Schema }),
    artifacts.registerKind({ ...CITATION_CRITERIA_KIND, content: citationCriteriaSchema }),
    artifacts.registerKind({ ...CITATION_CHECK_KIND, content: citationCheckSchema }),
    artifacts.registerKind({ ...PLAN_ITEMS_CRITERIA_KIND, content: planItemsCriteriaSchema }),
    artifacts.registerKind({ ...PLAN_ITEMS_CHECK_KIND, content: planItemsCheckSchema }),
    capabilities.registerVerifier(
      requiredChecks({
        artifacts,
        spawner: subprocessSpawner(ctx.get('subprocess')!),
        checkEnv: config.checkEnv,
        checkWritable: config.checkWritable,
        maxConcurrentChecks: config.maxConcurrentChecks,
        sandbox,
        namedTestTimeoutSeconds: config.namedTestTimeoutSeconds,
        loadPressureMax: config.loadPressureMax,
        procRoot: config.procRoot,
      }),
    ),
    capabilities.registerVerifier(installCheck(artifacts, subprocessSpawner(ctx.get('subprocess')!))),
    capabilities.registerVerifier(citationCheck(artifacts, citationOptions)),
    capabilities.registerVerifier(citationCheckV10(artifacts, citationOptions)),
    capabilities.registerVerifier(planItemsCheck(artifacts)),
  ]
  ctx.effect(
    () => () => {
      for (const d of dispose) d()
    },
    'verifier registrations',
  )
  // Item i-135: read by a caller when used (not injected, as `sandbox` is); the verifier's `checkEnv`, `checkWritable`, Sandbox and spawner.
  ctx.provide(
    'attemptSetup',
    attemptSetup({
      spawner: subprocessSpawner(ctx.get('subprocess')!),
      checkEnv: config.checkEnv,
      checkWritable: config.checkWritable,
      sandbox,
    }) satisfies AttemptSetupHook,
  )
}
