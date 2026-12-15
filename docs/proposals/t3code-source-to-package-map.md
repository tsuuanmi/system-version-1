---
type: proposal
status: draft
reviewed: 2026-12-15
related: [requirements/purpose, architecture/control-plane, architecture/plugin-composition-principles, ADR-0017, ADR-0020, ADR-0025]
---

# T3 Code source-to-System package map and naming conventions

**Scope:** research and incremental improvements to existing System packages. **Not** an instruction to integrate T3, add UI, migrate scheduling, or rename public/stored schemas. System is currently used successfully via Claude Projects -> System MCP. Existing Work / Artifacts / Verifiers, DSH sandbox and authority stay intact.

## Direct source links (T3 main; pin SHA before implementing)

- Provider boundary: [ProviderAdapter.ts](https://github.com/pingdotgg/t3code/blob/main/packages/provider-core/src/server/ProviderAdapter.ts), [provider architecture](https://github.com/pingdotgg/t3code/blob/main/docs/internals/03_providers.md).
- Provider conformance: [adapterContract.ts](https://github.com/pingdotgg/t3code/blob/main/packages/provider-testing/src/adapterContract.ts), [adapterHarness.ts](https://github.com/pingdotgg/t3code/blob/main/packages/provider-testing/src/adapterHarness.ts), [replayTranscript.ts](https://github.com/pingdotgg/t3code/blob/main/packages/provider-testing/src/replayTranscript.ts).
- Durable orchestration: [Orchestrator.ts](https://github.com/pingdotgg/t3code/blob/main/apps/server/src/orchestration-v2/Orchestrator.ts), [EventSink.ts](https://github.com/pingdotgg/t3code/blob/main/apps/server/src/orchestration-v2/EventSink.ts), [EffectWorker.ts](https://github.com/pingdotgg/t3code/blob/main/apps/server/src/orchestration-v2/EffectWorker.ts), [receipt race test](https://github.com/pingdotgg/t3code/blob/main/apps/server/src/orchestration-v2/Orchestrator.receipt-race.test.ts).
- Authorization: [McpToolAccess.ts](https://github.com/pingdotgg/t3code/blob/main/apps/server/src/mcp/McpToolAccess.ts), [access race test](https://github.com/pingdotgg/t3code/blob/main/apps/server/src/mcp/McpToolAccess.race.test.ts), [environment auth](https://github.com/pingdotgg/t3code/blob/main/docs/internals/04_environment-auth.md).
- Remote/connection: [supervisor.ts](https://github.com/pingdotgg/t3code/blob/main/packages/client-runtime/src/connection/supervisor.ts), [supervisor test](https://github.com/pingdotgg/t3code/blob/main/packages/client-runtime/src/connection/supervisor.test.ts), [remote trust](https://github.com/pingdotgg/t3code/blob/main/docs/internals/05_remote.md).
- Git/worktrees: [TaskFolders.ts](https://github.com/pingdotgg/t3code/blob/main/apps/server/src/workspace/TaskFolders.ts), [TaskFolders tests](https://github.com/pingdotgg/t3code/blob/main/apps/server/src/workspace/TaskFolders.test.ts), [source control](https://github.com/pingdotgg/t3code/blob/main/docs/user/source-control.md).
- Automation: [workflows](https://github.com/pingdotgg/t3code/blob/main/docs/user/workflows.md), [scheduled task](https://github.com/pingdotgg/t3code/blob/main/docs/user/remote-access.md) (remote hosts only; consult workflow docs for schedule details).

## Existing package by package: concrete learning candidates

| System package (existing source) | Upstream logic | Specific hypothesis / audit | Boundary |
| --- | --- | --- | --- |
| [runtime-cli](../../packages/runtime-cli/src/) (`adapters/{claude-code,codex,antigravity}.ts`, `identity.ts`, `quota.ts`, `service.ts`) | ProviderAdapter, adapterContract, provider architecture | Audit explicit provider instance identity and quota isolation; normalize capability detection and error classifications; test cancellation-before-start, account change and lazy provider options | Preserve account headroom routing and sandbox; no T3 runtime |
| [attempt](../../packages/attempt/src/) (`lifecycle.ts`, `process.ts`, `sandbox.ts`, `workspace.ts`) | Provider adapter contract, EffectWorker, TaskFolders | Test one authoritative lifecycle owner; distinguish cancel vs timeout vs stop vs unknown; test teardown, late output and workspace symlinks | Preserve DSH sandbox and shared verifier/web runtime lifecycle |
| [work](../../packages/work/src/) (`controller.ts`, `record.ts`, `facts.ts`, `effects-run.ts`) | Orchestrator, EventSink, receipt race test | Audit command receipt, replay and finalization order; ensure persisted state not derived from transient session; only fix demonstrated gaps | No second event ledger or T3 workflow semantics |
| [artifacts](../../packages/artifacts/src/) (`artifacts.ts`, `canonical.ts`, `envelope.ts`) | EventSink projections and checkpoint rules | Audit immutable evidence IDs, versioned decoding, durable provenance and late results; do not conflate T3 checkpoint with Artifact | Keep content-addressed immutable Artifacts |
| [verifiers](../../packages/verifiers/src/) (`check-run.ts`, `check-reuse.ts`, `load-evidence.ts`, `checkout.ts`) | Turn completion/checkpoint settlement, source control | Verify subject SHA, pinned criteria, stale check rejection, CI evidence vs actual verdict, wrong worktree | Never replace verifier with provider 'done' |
| [effects](../../packages/effects/src/) (`gates.ts`, `github.ts`) | EffectWorker, EffectOutbox (linked from EffectWorker), receipt race test | Test unknown-outcome reconciliation, no duplicate push/PR and permission gate before side effect | Existing EffectPort and operator authority remain |
| [git](../../packages/git/src/index.ts) | TaskFolders, source control | Test worktree ownership, symlink/canonical paths, exact tree capture, cleanup on failure | Every System Git command through @system/git |
| [mcp](../../packages/mcp/src/mcp.ts) | McpToolAccess and race test | Audit every MCP write tool's authority, request identity, stale-session/revocation race and negative cases | Keep current Claude Projects MCP protocol |
| [host-protocol](../../packages/host-protocol/src/) (`client.ts`, `socket.ts`, `operations.ts`) | supervisor.ts, environment auth | Audit socket reconnect, explicit retry ownership, idempotent mutation and transport-health vs state-freshness | No new network stack |
| [host](../../packages/host/src/) | EventSink, McpToolAccess | Verify one source of authority and host restart ownership, per-operation permissions | Keep DSH Host |
| [schedule](../../packages/schedule/src/) (`carry.ts`, `scheduled.ts`, `lock.ts`) | T3 workflows/schedules | Compare dedup, missed schedules, lock and replay semantics; preserve deterministic Item caller | ADR-0020; do not migrate to T3 schedule |
| [runtime-web](../../packages/runtime-web/src/) | T3 remote/browser documentation | Only audit lifecycle/test patterns, not feature parity: T3 browser preview is not a browser-account worker | Preserve optional web Worker |
| [testing](../../packages/testing/src/) | adapterContract, adapterHarness, replayTranscript | Add narrow shared lifecycle contract cases **if current tests lack them**; use recorded real-provider fixtures where possible | No new testing framework |
| [cli](../../packages/cli/src/) | T3 CLI host control | Compare structured errors, exit status and idempotent commands; keep CLI thin | No T3-specific CLI |
| [bundle](../../packages/bundle/) and [doctor](../../packages/doctor/) | T3 declared capabilities | Verify disabled optional plugins, dependency admission and health reporting reflect actual running capabilities | DSH/Cordis composition remains authoritative |

These are **audit candidates**, not confirmed defects. M0/M1 already found that T3 does not wholesale replace attempt/git/schedule/runtime-web. Prioritize reliability and measured simplification, not feature parity.

## Package creation/rename decision

**Default: create zero packages and rename zero existing packages.** System's seven-layer rule (ADR-0025) and plugin seam rules (ADR-0017) prohibit gratuitous splitting. Prefer local helpers/tests inside existing owners.

| Proposed name | Decision now | Trigger if reconsidered |
| --- | --- | --- |
| `@system/provider-contracts` | **Do not create** | Only if multiple independent runtimes must share a stable contract not already in `@system/work`'s WorkerPort or `@system/attempt` |
| `@system/provider-testing` | **Do not create** | Only if shared conformance fixtures are reused by 2+ adapters and cannot live cleanly in `@system/testing` |
| `@system/connection` | **Do not create** | Only if multiple transports demonstrably share retry ownership and `host-protocol` cannot own it |
| `@system/evidence` | **Do not create** | Existing `artifacts` + `verifiers` already own evidence and verdict; a distinct lifecycle would require an ADR |
| `@system/threads` | **Do not create** | T3 threads are an external UX/execution concept; System Work remains canonical |
| `@system/automation` | **Do not create** | `schedule` + Work admission already own relevant semantics |
| Rename `runtime-cli` to `providers` | **No** | Misleading: package is a concrete CLI Worker runtime, not all providers |
| Rename `attempt` to `execution` | **No** | Current name denotes a narrower lifecycle; existing callers and contracts matter |
| Rename `work`, `artifacts`, `verifiers` | **No** | Stable, semantically accurate product boundaries |

If a genuine new independently deployable lifecycle or security boundary is demonstrated, write an ADR and justify package/row separately. No automatic package split.

## Naming and API style proposal (for NEW internal code; no bulk rename)

Use **domain language from System's GLOSSARY**, not T3-specific terms. Types `PascalCase`; variables/functions `camelCase`; immutable constants `UPPER_SNAKE_CASE` only for true fixed domain constants; filenames follow nearest existing package conventions. Use `readonly` for immutable DTOs and explicit discriminated unions for state.

| Meaning | Preferred name | Avoid |
| --- | --- | --- |
| Stable System Work identity | `workId` | `threadId`, `jobId` for Work |
| One execution attempt | `attemptId` | `sessionId` for attempt |
| Provider account instance | `accountId` or `providerInstanceId` (choose by actual contract) | `provider` as global account key |
| Provider driver kind | `providerKind` | overloading `providerId` |
| Immutable Artifact reference | `artifactId` | `filePath` as durable identity |
| Verifier's exact target | `subjectArtifactId`, `criteriaVersion` | `latestOutput`, `verified: boolean` |
| External effect identity | `effectId`, `idempotencyKey` | `retryId` without semantics |
| Unknown external result | `outcome: 'unknown'` | `success: false` or automatic retry |
| Explicit runtime capability | `capabilities`, `supportsX` | infer by provider display name |
| Work submission | `submitWork` (only if current contract uses this concept) | `startThread` for System Work |
| Capturing immutable evidence | `captureArtifact` | `saveResult` if it hides provenance |
| Verifier operation | `verifyArtifact` (if it binds pinned criteria) | `checkDone` |
| Reconciliation | `reconcileEffect` | `retryEffect` on unknown |
| Auth check | `authorizeOperation` | `isAdmin` as sole policy |
| One authoritative completion | `settleAttempt`, `settleWork` (distinct) | generic `finish` across both |

**Do not rename existing exported APIs just for style.** First inventory usage and stored/public schemas. N-1 compatibility and two-release reader-before-writer rules apply. Avoid alias layers that increase maintained code without a measurable benefit.

### Contract example (illustrative, not drop-in code)

```ts
type AttemptOutcome =
  | { readonly status: 'completed'; readonly artifactIds: readonly string[] }
  | { readonly status: 'failed'; readonly reason: string }
  | { readonly status: 'cancelled'; readonly reason: string }
  | { readonly status: 'unknown'; readonly operationId: string };

interface ProviderCapabilities {
  readonly canInterrupt: boolean;
  readonly canResume: boolean;
  readonly supportsStructuredOutput: boolean;
}
```

Before adopting any names or status variants, compare against actual System `WorkerResult`, `WorkerPort`, stored records and ADRs. The example is a conceptual naming guide, **not** a proposal to add `unknown` to existing strict schemas.

## Concrete source-review and test workflow

1. Pin T3 commit SHA and exact upstream file/function/test references; do not cite moving `main` as proof for a later implementation.
2. Read existing System owner file and callers; document what already works and the smallest missing behavior.
3. Reproduce defect with a failing test in current package; compare upstream technique and alternatives (including no change).
4. Implement locally in existing package; preserve sandbox, Artifact ID, verifier, Work replay, effect gates and Claude Projects MCP behavior.
5. Run package tests, real Host smoke where required, docs checks and full applicable `corepack pnpm check`.
6. Report net maintained LOC, test burden, behavior evidence, and rollback. Stop if no measurable improvement.

## First three recommended audit slices

1. **Provider instance + failure lifecycle**: `runtime-cli/identity.ts`, `quota.ts`, `attempt/lifecycle.ts` vs ProviderAdapter + adapterContract.
2. **Durable effect/receipt races**: `work/effects-run.ts`, `effects/gates.ts`, `host-protocol/operations.ts` vs EventSink + EffectWorker + receipt-race tests.
3. **MCP authorization and reconnect**: `mcp/mcp.ts`, `host-protocol/client.ts` vs McpToolAccess + supervisor tests.

Each slice should first yield an **audit result**, not automatic code changes.
