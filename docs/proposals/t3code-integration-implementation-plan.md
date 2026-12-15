---
type: proposal
status: draft
reviewed: 2026-12-15
related: [requirements/purpose, architecture/control-plane, architecture/plugin-composition-principles, ADR-0012, ADR-0017, ADR-0020, ADR-0025]
---

# Implementation plan: T3 Code integration, Orca evaluation, and codebase reduction

**Status: implementation plan only.** This document authorizes neither deletion nor an architecture change by itself. Read [T3 connector research](../research/t3code-sidecar-plugin-proposal.md) and [T3 vs Orca consolidation](../research/t3code-orca-system-consolidation.md). Follow the accepted ADRs and the current source/tests over this proposal.

## Operator decisions (2026-12-15)

1. Prefer T3 **threads + Git worktrees** as coding execution units (similar UX motivation to Claude Projects Beta threads; do not assume identical semantics).
2. Reuse upstream **automation/scheduling**, not a new scheduler. Preserve System's deterministic Item selection and Work admission semantics.
3. **Retain System Work, Artifact, Verifiers** as the essential product core. Keep minimal authority/Effects/Host mechanics needed to uphold those contracts.
4. Prefer **T3 first**, Orca as a candidate alternative; do **not** implement both adapters until an evidence-based A/B gate passes.
5. Goal: **net reduction of maintained System code**, not merely adding another abstraction.

## Ownership and invariants

- System: Work/Item identity, immutable Artifact IDs, criteria-bound verification, operator authority, authorized Effects, deterministic replay and unknown-effect reconciliation.
- T3: coding provider accounts/sessions, thread runtime, worktrees, remote execution/UI, upstream workflow scheduling and approvals within its own trust boundary.
- Connector: translates a System attempt to an upstream thread, records durable correlation, observes results and captures immutable evidence. Never stores a second canonical Work state or blindly retries unknown launches.
- Research Worker paths remain usable; T3 is optional/off by default. No implicit cloud account, T3 install or daemon startup.
- An upstream completed thread or green CI is **not** a System verifier verdict. A T3 approval cannot expand System authority.

## Architecture

```text
Operator / System CLI / MCP
            |
       DSH System Host
   +--------+---------+
   | Work / Artifacts |
   | Verifiers / Auth |
   | Effects / Replay |
   +--------+---------+
            |
       WorkerPort
      /           \
 T3 adapter      existing runtimes
 (optional)      (research/fallback)
      |
 authenticated T3 MCP or host-local CLI
      |
 T3 host: threads, providers, worktrees,
 remote machines, Git UI, automation
      |
 structured observations + exact evidence
      |
 System immutable Artifact -> pinned Verifier
      |
 authorized System Effect

Automation path:
 T3 schedule/trigger -> narrow System caller/Work admission
                      -> idempotency + policy -> Work
 Not: T3 schedule -> silently accepted Work or merged PR
```

## Milestones, implementation tasks, and gates

### M0 — Inventory and baseline (no behavior change)

- Read `AGENTS.md`, Charter, governance, ADRs 0012/0017/0020/0025, `packages/README.md`, relevant implementation and tests. Run `python3 scripts/docs.py trace <doc-or-ID>`.
- Inspect `runtime-cli`, `attempt`, `git`, `runtime-web`, `schedule`, `work`, `verifiers`, `effects`, bundle and WorkerPort. List **actual** callers and which paths are coding-only versus research/shared.
- Record baseline production LOC, dependencies, active bundle rows, package tests, check time, and one real coding + one real research Work. Save reproducible commands and observed outcomes.
- Verify installed T3 version, supported MCP/CLI tools and permissions; do not trust unpinned upstream docs as an API contract.
- **Exit:** inventory matrix and baseline evidence committed; no deletion decisions without callers and real-use data.

### M1 — T3 protocol and failure spike (no production adapter)

- Choose **remote OAuth MCP** when cross-host or **host-local `t3 thread` CLI** when co-located. Document exact structured input/output, version and authentication. Avoid private RPC, database reads and UI scraping.
- Prove: discover environment/provider, launch with explicit project/worktree, correlate thread/turn, wait/read, observe pending approval, stop, restart/reconnect, and fetch exact result evidence. Test read-only denial.
- Force lost launch acknowledgement; check whether an existing thread can be found by a durable correlation key **without duplicating launch**. If not, define a hold/reconcile path (never auto retry).
- Compare T3 and Orca API **on paper**; Orca executable spike only if T3 fails a requirement or Orca promises measurable extra value.
- **Exit:** machine-readable contract/failure matrix and GO/NO-GO. If no safe reconciliation or evidence capture, stop integration and keep T3 standalone.

### M2 — Minimum vertical slice through real System Host

- Add a failing integration/contract test **before** implementation.
- Prefer extending an existing WorkerPort adapter seam; introduce a distinct `@system/runtime-t3code` Cordis row **only if** independent lifecycle/trust/config demands it, following DSH plugin skill and ADR-0025 layers. Default disabled.
- Config: explicit T3 endpoint or local executable, credential reference, environment/project identity, permission ceiling, provider instance selection and feature detection. No hardcoded hosts/paths or secrets in logs.
- Persist Work ID + attempt ID -> T3 environment/thread/turn and version in System's existing durable observation model; observe upstream status and record exact evidence/provenance.
- Capture immutable Artifact IDs, invoke configured pinned verifier, and retain System authority for Effects. Preserve research and CLI fallback paths.
- **Exit:** one real-Host coding Work completes with verified Artifact; wrong/stale result fails; research Work unchanged; all applicable tests pass.

### M3 — Thread/worktree and remote integration

- One System attempt maps to a T3 execution thread; do not assume one Work equals one thread. Thread migration/fork/retry must retain Work identity and distinct attempt provenance.
- Prefer T3-managed worktrees, checkpoints, diff, Git UI, SSH/Tailscale/linked environments and mobile approval. Do not reimplement them inside System.
- Verify exact Git SHA/tree/diff capture; ensure System Git operations still go through `@system/git`. A T3-managed PR is evidence/reference, not authorization for System merge.
- Negative cases: wrong environment, same repo cloned on two machines, offline host, expired token, denied approval, provider quota, stop during startup, canceled run, unavailable capability.
- **Exit:** remote real-Host smoke and no accidental local workspace fallback or duplicate effects.

### M4 — Scheduling reuse (separate, narrow integration)

- First map `@system/schedule` code: separate timer/trigger delivery from Item carry, eligibility and ADR-0020 caller authority.
- Prefer T3 scheduled task/webhook invoking a **narrow authenticated System entrypoint** that checks policy, validates idempotency and admits eligible Work. Do not expose privileged Host socket or treat webhook delivery as permission to create arbitrary Work.
- Verify schedule ownership, delivery deduplication, missed trigger behavior, offline hosts, replay, authorization and disable/unload.
- Only remove System's redundant timer path if a T3 trigger is reliable for the chosen scenario and research/other schedules still work. Keep `@system/schedule`'s Item carry semantics unless a separate accepted ADR changes them.
- **Exit:** one scheduled coding scenario with no duplicate Work on retried delivery; deterministic Item eligibility unchanged.

### M5 — Net codebase reduction (delete after proving parity)

- For `runtime-cli`: remove T3-replaced coding-provider process/session branches only when no active caller requires them; preserve non-T3 fallback/research.
- For `attempt`: delete only duplicated provider-specific execution/workspace/question machinery; keep shared attempt lifecycle, policy and evidence.
- For `git`: remove T3-only worktree orchestration where no longer used; keep exact capture and `@system/git` rule.
- For `runtime-web`: assess coding browser/remote duplication; retain browser-account/research Worker capabilities unless proven replaceable.
- For `schedule`: remove redundant trigger infrastructure **only**, not Item authority.
- Do not remove `work`, `artifacts`, `verifiers`, or required Host/Effect/auth code.
- **Exit:** before/after per-package production LOC, newly added connector LOC, dependencies, checks, operational cost and rollback steps; **net reduction** demonstrated. If no reduction, keep the feature opt-in and document the result instead of forcing deletion.

### M6 — Orca decision (optional; not parallel implementation by default)

- Use the same WorkerPort contract and test fixtures to assess Orca CLI: start/read/wait/stop, structured identity, permissions, exact evidence, lost-ack reconciliation, remote/headless and upgrade stability.
- Implement an Orca adapter only if a concrete use case T3 cannot satisfy exists and the measured gain exceeds second-adapter maintenance. Otherwise allow Orca as an independent IDE and document NO-GO.
- **Exit:** explicit A/B decision with evidence, not a preference-only verdict.

## Test matrix and acceptance criteria

| Category | Required test |
| --- | --- |
| Real Host | Work -> T3 thread -> immutable Artifact -> pinned verifier -> authorized Effect |
| Research parity | Existing research Work runs without T3 installed or enabled |
| Durable recovery | Restart after launch and during wait; resume same thread, no duplicate |
| Unknown outcome | Lost acknowledgement causes hold/reconcile, not retry |
| Evidence | Wrong thread, stale commit, missing diff, changed criteria cannot pass |
| Auth | Read-only T3 grant denied; System authority cannot be escalated by T3 Full access |
| Network | Offline, reconnect, token expiry, route mismatch |
| Provider | Quota, crash, pending question, cancel, missing capability |
| Scheduling | Duplicate trigger, missed trigger, disabled T3, replay, operator-only admission |
| Lifecycle | Plugin disable with in-flight work drains/holds safely |
| Git | No unauthorized push/merge, no duplicate PR, exact SHA provenance |
| Changeability | Net maintained LOC and dependencies vs baseline; no regressions |

Required repository checks: `python3 scripts/docs.py check`, `python3 scripts/docs.py sync --check`, `python3 scripts/docs.py impact <base-ref>` when applicable, `corepack pnpm format`, `corepack pnpm check` and checks in `.system/checks.yaml`. If unavailable, report explicitly, never claim success.

## Work sequencing and PR hygiene

- **Do not implement everything in this research PR.** Keep #1379 as planning/research; create small follow-up implementation PRs per milestone, test-first, each with rollback instructions.
- Start M0/M1 locally and report feasibility before editing production code. M2 depends on M1 GO; M4 is independent of M3 after authenticated integration exists; M5 depends on measured parity; M6 is optional.
- Record each milestone's result in the repo's established Item/PLAN format (observe schema compatibility and governance); no invented parallel tracker.
- Avoid scope creep: no generic scheduler, plugin manager, remote UI, model loop, T3 fork, Orca adapter or new abstraction unless a measured need passes a gate.
