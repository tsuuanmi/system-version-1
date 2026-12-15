---
type: research
status: draft
reviewed: 2026-12-15
related: [requirements/purpose, architecture/plugin-composition-principles, architecture/control-plane, ADR-0017, ADR-0025]
---
> **Historical research, superseded for implementation planning (2026-12-15).** The operator chose to keep the working Claude Projects → System MCP workflow and study T3 Code to improve existing System packages. Do not implement the connector, scheduling migration, Orca adapter or deletion sequence proposed below. Current plan: [architecture learning and existing-plugin optimization](../proposals/t3code-integration-implementation-plan.md). M0/M1 findings are recorded separately in RES-0058 / PR #1381.


# T3 Code as an optional external execution and UX capability

## Decision proposed (not implemented)

**Use T3 Code; do not replace System with it, fork it into System, or rebuild its control plane.** Investigate a small, optional `t3code` connector wrapping the *running, separately installed* T3 Code environment through its supported MCP/CLI interface. T3 Code owns its provider processes, threads, approvals, worktrees, remote connections and UI. System remains the DSH-hosted authority for Work, immutable Artifacts, pinned verification verdicts, Effects and operator policy.

This is research, **not** an accepted ADR, enabled plugin, tested integration, or promise of feature parity. A separate implementation decision is required after the spike.

## Evidence and upstream surfaces (reviewed 2026-12-15)

- [T3 Code README](https://github.com/pingdotgg/t3code/blob/main/README.md): MIT-licensed source, provider support, remote clients, worktrees and CLI.
- [Architecture](https://github.com/pingdotgg/t3code/blob/main/docs/internals/01_architecture.md): server-owned execution, typed contracts, durable orchestration; **reuse, do not reproduce**.
- [Outside agents over MCP](https://github.com/pingdotgg/t3code/blob/main/docs/user/outside-agents.md): `/mcp` supports launching, reading, waiting and messaging threads with scoped OAuth; host-local `t3 thread` commands are another supported integration surface.
- [Provider architecture](https://github.com/pingdotgg/t3code/blob/main/docs/internals/03_providers.md): provider-instance isolation and capability declarations belong upstream.
- [Remote environments](https://github.com/pingdotgg/t3code/blob/main/docs/user/remote-access.md): Tailscale, SSH, T3 Connect, linked environments and delegation.
- [Workflows](https://github.com/pingdotgg/t3code/blob/main/docs/user/workflows.md): upstream durable workflow engine. System should not recreate it for T3-managed threads.
- [Environment auth](https://github.com/pingdotgg/t3code/blob/main/docs/internals/04_environment-auth.md): scopes, session credentials, RPC authorization and MCP access ceilings.
- [Source control](https://github.com/pingdotgg/t3code/blob/main/docs/user/source-control.md): worktree, diff, PR and CI workflows.

Upstream interfaces and feature availability must be verified against a **pinned T3 Code version** in the spike. Do not infer that a public MCP tool grants access to in-thread-only tools.

## Ownership boundary

| Concern | Owner | Connector behavior |
| --- | --- | --- |
| User intent, Work/Item identity, acceptance, authority | System | Never delegate the final verdict |
| Immutable Artifacts and provenance | System | Capture T3 output and exact repository evidence into System Artifacts |
| Provider login, quota, models, sessions and thread lifecycle | T3 Code | Reference external IDs; do not copy credentials or run a competing session manager |
| Git worktrees, checkpoints, diffs, PR interface | T3 Code | Reuse upstream operations; capture identifiers and observed outputs |
| Remote hosts, mobile/web UX, approval UI | T3 Code | Link/open upstream; no second dashboard or tunnel |
| Verification and authorized publish/merge Effects | System | Existing verifier and Effect policy remains authoritative |
| T3 workflows | T3 Code | Optional external execution; no shadow workflow ledger in System |

```text
Operator -> System (DSH Host: Work / Artifact / Verifier / Effect)
                 |
           optional T3 connector
                 | supported authenticated MCP or local CLI
                 v
       T3 Code environment (existing installation)
       threads / provider adapters / worktrees / remote UI
                 |
            result observations
                 v
       System Artifact capture -> pinned verifier -> authorized Effect
```

## Smallest integration path

1. **No package first.** Run one manual end-to-end spike using an already installed T3 Code host and existing System Work. Record exact command/tool names, versions, capabilities, permissions and evidence. Prefer upstream MCP for remote access; host-local CLI only where appropriate. Do not scrape UI or call private T3 RPC/database internals.
2. **Wrap existing WorkerPort if the spike succeeds.** Assess whether the existing `@system/runtime-cli` / `@system/attempt` seam can host the adapter with optional configuration. Add a dedicated `@system/runtime-t3code` DSH row only if distinct lifecycle/configuration or trust isolation is demonstrated; obey ADR-0017 and ADR-0025. No new plugin manager.
3. **Launch/correlate.** Submit one pinned Work step to a T3 thread, persist `environmentId`, `threadId`, `turnId` (when exposed), provider instance, Work/attempt correlation and external version. Treat upstream completion as an **observation**, not System acceptance.
4. **Capture/verify.** Read output and, where needed, exact Git commit/diff/tree evidence via supported interfaces; store immutable Artifact IDs with provenance. Reuse configured System verifier and existing publish Effect; never interpret T3 'done' or CI green alone as a final verdict.
5. **Recover safely.** On restart, reconnect/read existing external thread before any retry. A timeout or lost acknowledgement is **unknown**, not permission to launch another thread. If the API cannot reconcile the unknown outcome, hold the Work for operator action. Avoid duplicating PR creation, pushes or other effects.
6. **Disable/unload.** Existing work must drain or hold for reconciliation. No deletion of upstream sessions, credentials, worktrees or remote environments on plugin disable.

## Security and configuration constraints

- Opt-in, off by default; no implicit T3 installation, daemon launch, cloud signup, network exposure or authentication changes.
- Configure explicit environment endpoint and credential reference; never commit OAuth tokens, pairing URLs or provider secrets.
- Request the least MCP grant that can execute the spike; keep approval/Full access opt-in and visibly operator-controlled.
- T3 Code's permission modes and System's authority policy are **not equivalent**. Both must be enforced; an upstream grant cannot authorize a System Effect.
- Pin/test upstream version and supported API contracts. Treat T3 provider capabilities as dynamic, not hardcoded by provider name.
- Preserve System's existing Git wrapper rule: any Git invocation in System code goes through `@system/git`; T3-owned Git operations remain upstream and are not reimplemented.
- Use independent branding if distributing any fork; prefer a connector rather than forking T3.

## Test and evidence plan (implementation gate)

| Test | Required observation |
| --- | --- |
| Real Host smoke | DSH composition -> Work -> connector -> actual T3 thread -> Artifact -> configured verifier |
| Restart/reconnect | No duplicate thread or Effect after losing the acknowledgement |
| Provider error/quota/approval | Structured blocked/failed/unknown states, not fabricated success |
| Disabled/offline T3 | Existing non-T3 Workers unaffected; pending Work held safely |
| Permission negative | Read-only token cannot start work; T3 Full access cannot bypass System approval |
| Wrong result | Wrong thread, wrong commit, stale diff or missing artifact never passes verification |
| Cancellation/unload | No orphaned authority, safe drain/hold and reconcilable IDs |
| Cross-machine | Explicit host identity, no accidental local workspace fallback |
| ROI | Compare with existing runtime-cli for verified Works/operator act, operator minutes, failure rate and maintenance cost |

Do not call the connector implemented until a test fails first, the real Host smoke and fault-injection tests pass, `python3 scripts/docs.py check`, `python3 scripts/docs.py sync --check`, applicable impact checks and `corepack pnpm check` pass.

## Decision gates

**Go** if supported upstream MCP/CLI covers start/read/wait/reconcile, System can capture exact evidence, and the integration demonstrably removes duplicated UX/runtime code without weakening authority.

**No-go / keep manual T3 usage** if it requires private RPC, unscoped credentials, silent side-effect replay, a second authoritative Work ledger, or a parallel implementation of T3's UI, provider adapters, remote execution or workflow engine.

**Non-goals:** replacing System with T3, importing the T3 monorepo, building a second orchestration engine, cloning its UI, duplicating its remote infrastructure, automatically cycling multiple provider accounts, or migrating System Work records into T3 as the canonical ledger.
