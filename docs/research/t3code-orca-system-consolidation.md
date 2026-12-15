---
type: research
status: draft
reviewed: 2026-12-15
related: [requirements/purpose, architecture/plugin-composition-principles, architecture/control-plane, ADR-0017, ADR-0025]
---
> **Historical research, superseded for implementation planning (2026-12-15).** The operator chose to keep the working Claude Projects → System MCP workflow and study T3 Code to improve existing System packages. Do not implement the connector, scheduling migration, Orca adapter or deletion sequence proposed below. Current plan: [architecture learning and existing-plugin optimization](../proposals/t3code-integration-implementation-plan.md). M0/M1 findings are recorded separately in RES-0058 / PR #1381.


# T3 Code vs Orca: replace duplicated System implementation, not System's mission

Companion to [T3 sidecar proposal](t3code-sidecar-plugin-proposal.md). This is a **deletion-oriented research plan**, not a migration decision or proof that any package can already be removed. Use before expansion; preserve the Product Charter and accepted ADRs.

## Sources and feature evidence

- [T3 Code README](https://github.com/pingdotgg/t3code/blob/main/README.md), [architecture](https://github.com/pingdotgg/t3code/blob/main/docs/internals/01_architecture.md), [external MCP](https://github.com/pingdotgg/t3code/blob/main/docs/user/outside-agents.md), [remote access](https://github.com/pingdotgg/t3code/blob/main/docs/user/remote-access.md), [workflows](https://github.com/pingdotgg/t3code/blob/main/docs/user/workflows.md).
- [Orca README](https://github.com/stablyai/orca/blob/main/README.md): agents in chat/terminal, multi-agent orchestration, remote hosts, parallel worktrees, Git review, mobile, bots, CLI, plugins, account usage, computer use.
- [Orca CLI](https://orca.dev/docs/cli/overview), [Orca bots](https://orca.dev/docs/bots), [Orca orchestration](https://orca.dev/docs/cli/orchestration), [Orca security](https://orca.dev/docs/bots/security).
- [System packages](../../packages/README.md), [Charter](../requirements/purpose.md), [plugin principles](../architecture/plugin-composition-principles.md), [System agent rules](../../AGENTS.md).

All capabilities below are **documented upstream claims**, not measured compatibility or security guarantees. Pin upstream versions and prove integration contracts in a spike.

## Comparison: three different ownership models

| Dimension | T3 Code | Orca | System's required position |
| --- | --- | --- | --- |
| Product center | Coding-agent control plane | Agent IDE + bots and orchestration | Durable Work, verifiable outcomes, bounded authority |
| Agent execution | Provider adapters, ACP, instance isolation | Any CLI agent, native chat/terminal | WorkerPort; execution can be external |
| Multi-agent | Linked environments, delegation, T3 workflows | Coordinator and parallel worker workspaces | Config-defined workflow and immutable artifact handoff |
| Remote | T3 Connect, SSH, Tailscale, mobile/web | SSH/remote server, cloud VM, mobile | No need to duplicate coding-agent remote UX |
| Git/worktree | Thread worktrees, checkpoints, diffs, PR/CI | Parallel worktrees, annotated diffs, PR/CI | Preserve exact evidence and authorized effects |
| Automation | Scheduled tasks, durable workflows, webhooks | Bots, triggers, schedules, automations | System controls canonical Work, not upstream thread state |
| External integration | Explicit OAuth MCP / host-local CLI | CLI and bots documented; verify machine-readable lifecycle and auth | Prefer supported, scoped, versioned APIs |
| Plugin ecosystem | Provider adapters, ACP | IDE plugins (themes, editors, panels) | DSH/Cordis composition, different semantic boundary |
| Scientific research | Not its documented primary mission | Not its documented primary mission | First-class required use case |
| Verified acceptance | PR checks/reviews are tools, not System's pinned Artifact verdict | PR checks/reviews are tools, not System's pinned Artifact verdict | Must stay in System |

### Preliminary preference (subject to spike)

**T3 Code first** for a thin headless/remote System Worker connector because its public documentation explicitly describes OAuth MCP operations `t3_thread_launch`, `t3_thread_wait`, `t3_thread_read` and machine-local `t3 thread`. **Orca second** as an alternate execution/IDE backend, especially if its CLI proves stable structured lifecycle, correlation, approvals and recovery. Orca's rich CLI is promising but a broad claim that “anything” is CLI-driven is not proof of the precise safe-retry/reconciliation semantics System needs. Do not couple System to either vendor's private APIs.

## Current System package disposition (proposal, not removal approval)

| Existing System package | Proposal | T3/Orca reuse | Reason and condition |
| --- | --- | --- | --- |
| `@system/runtime-cli` | **Candidate for shrink/replace for coding Workers** | T3 provider adapters, sessions, account instances; Orca CLI agents | After equivalence test, remove provider-specific spawning/session logic **only for opted-in T3 backend**. Keep fallback for unsupported providers and scientific research. |
| `@system/attempt` | **Candidate for shrink**, not wholesale deletion | Upstream process lifecycle, question/approval, workspaces | Retain generic System attempt policy and observations needed by non-T3 Workers; delete redundant provider-process logic only when no callers remain. |
| `@system/git` | **Candidate for shrink**, not wholesale deletion | T3/Orca worktrees, diffs, Git UI | Keep exact artifact capture and System Git safety; stop owning worktree setup for T3-managed attempts when the contract proves it. All System Git invocations remain through this package. |
| `@system/runtime-web` | **Evaluate retirement of overlapping coding UI/browser remote features** | T3 remote web/mobile/browser; Orca browser/computer use | This optional package also serves web Workers (e.g. browser-based accounts). Do **not** remove those capabilities without replacement and research-path parity. |
| `@system/effects` | **Keep** | T3/Orca can prepare PRs | System must authorize/reconcile push and merge; prevent duplicate or unauthorized Effects. Optionally use upstream only as an explicitly controlled effect backend after separate ADR. |
| `@system/workflows` | **Keep** | Upstream workflows may implement an external coding task | System's `develop` and `research` workflow definitions remain authoritative; do not silently replace with T3 workflows. |
| `@system/work` | **Keep** | Upstream threads are execution references only | Canonical Work, deterministic replay, operator decisions, recovery |
| `@system/artifacts` | **Keep** | Capture upstream outputs | Immutable Artifact IDs and provenance |
| `@system/verifiers` | **Keep** | Consume upstream CI/test evidence | Exact artifact, criteria, version and verdict |
| `@system/host`, `@system/host-protocol`, `@system/bundle` | **Keep** | No replacement | DSH Host, authority and plugin composition |
| `@system/mcp`, `@system/cli` | **Keep thin** | May expose T3 links / launch through System | User-facing System semantics and Host API must not become T3-specific |
| `@system/schedule` | **Keep** | T3/Orca schedule coding execution | System Item selection and deterministic caller authority remain |
| `@system/bootstrap`, `@system/install`, `@system/doctor`, `@system/testing` | **Keep; simplify integration-specific branches** | T3 installation/health can be probed, not owned | System lifecycle, checks and installation still required |

**No blanket package deletion** is justified from documentation alone. The likely first measurable reduction is in `runtime-cli` + selected `attempt` / `git` paths, **not** the correctness-critical Work/Artifact/Verifier/Effect core. Count removed production LOC minus new adapter/config/test LOC and ongoing compatibility maintenance.

## Target architecture: retain System semantics, outsource coding execution

```text
               Operator / external caller
                         |
             System CLI / MCP (thin)
                         |
         +---------------v----------------+
         | DSH System Host                 |
         | Work + Artifact + Verifier      |
         | policy + authorized Effects     |
         | deterministic ledger/recovery   |
         +---------------+----------------+
                         |
              existing WorkerPort
                         |
          +--------------+--------------+
          |                             |
  thin optional connector        existing fallback
  T3 MCP / local CLI             runtime-cli / runtime-web
          |                             |
   +------v----------------+      Research / unsupported
   | T3 Code (external)    |      coding Workers
   | agents, provider      |
   | instances, threads    |
   | worktrees, Git UI     |
   | remote, mobile,       |
   | workflows, approvals  |
   +-----------+-----------+
               |
      observed results, IDs,
      exact commit/diff evidence
               |
       System Artifact capture
               |
        pinned System verifier
               |
       authorized System Effect

  Alternative experimental backend: Orca CLI, same WorkerPort;
  never a second authoritative System Work ledger.
```

## Potential deletion sequence (one vertical slice at a time)

**Phase 0 — Baseline:** inspect actual imports/callers, current package LOC, tests, runtime paths and feature usage. Trace documentation IDs; establish two real scenarios: coding Work with T3, research Work with current Worker. No deletions.

**Phase 1 — T3 thin connector:** use supported MCP/CLI with explicit environment/thread identity, least privilege, structured results, wait/reconcile, Artifact capture and pinned verifier. Compare to `runtime-cli` baseline for the same coding task. Keep fallback enabled.

**Phase 2 — Remove proven duplication:** identify T3-only provider spawning, process approval, worktree and UI branches no longer used when T3 backend is selected. Delete only code with no callers; do not remove shared policy or non-T3 fallback. Run clean-build, layers, real-Host smoke and fault tests.

**Phase 3 — Optional Orca A/B:** test same Work contract via Orca CLI; only adopt if equivalent structured observability and safe recovery exist and measurable ROI exceeds a second backend's maintenance cost. Avoid implementing two connectors by default.

**Phase 4 — Consider deeper consolidation:** only after repeated verified real use, measured code shrink and an accepted ADR for any authority/behavior change. Explicitly record removed files, removed LOC, new LOC, dependencies, operational burden and rollback path.

## Verification and go/no-go metrics

- Must preserve both `develop` and `research` end-to-end.
- Must preserve exact Artifact provenance, pinned verifier semantics, unknown-effect reconciliation and operator-only authority.
- Must test lost acknowledgement, restart, stale output, duplicate launch, permission denial, upstream offline, provider quota, plugin disable and cancellation.
- Baseline and post-change: **net maintained LOC**, active bundle dependencies, build/check duration, verified Items per operator act, operator minutes per verified Item, escaped defects and incident recovery time.
- Go only when real-Host tests pass and maintenance burden falls without regression; otherwise keep T3/Orca as standalone operator tools and do not add a wrapper.

## Important distinction

T3 and Orca already solve **execution ergonomics**. System solves **acceptance semantics**. Reusing execution is desirable; transferring System's canonical Work, Artifacts or verifier authority to an IDE is a change of product, not codebase simplification.
