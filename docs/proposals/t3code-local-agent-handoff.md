# Local agent handoff — T3 Code integration (#1379)

Copy the prompt below into a local coding agent with checkout access to `tsuuanmi/System`.

```text
You are implementing a staged, deletion-first integration of T3 Code into System.

Repository: https://github.com/tsuuanmi/System
Research PR: https://github.com/tsuuanmi/System/pull/1379
Upstream: https://github.com/pingdotgg/t3code
Alternative for comparison only: https://github.com/stablyai/orca

FIRST: Read PR #1379 and every changed document, especially:
- docs/proposals/t3code-integration-implementation-plan.md
- docs/research/t3code-sidecar-plugin-proposal.md
- docs/research/t3code-orca-system-consolidation.md
Then read AGENTS.md, docs/requirements/purpose.md, docs/README.md,
docs/architecture/control-plane.md, docs/architecture/plugin-composition-principles.md,
relevant accepted ADRs, packages/README.md, relevant source and tests.
Treat upstream documentation as evidence, not as an API compatibility guarantee.

Operator decisions:
- System retains Work, immutable Artifact, Verifiers and the minimum Host/authority/Effect
  mechanics required for safe acceptance and deterministic recovery.
- T3 owns coding threads, worktrees, provider sessions, remote execution/UI and scheduling.
- Prefer reusing upstream automation; do not rebuild a scheduler.
- T3 first; Orca is a comparison/optional future backend, not a simultaneous build.
- Objective is NET REDUCTION in maintained System code, with no regression in
  Software Development or Scientific Research workflows.

Do not treat a T3 thread as canonical Work, a T3 completed status as verification,
or upstream approval as authorization to merge/publish. Never blindly retry an
external action whose outcome is unknown. No private T3 RPC, DB access, UI scraping,
credential copying, hardcoded machine paths or duplicate orchestration engine.

EXECUTION:
1. Inspect working tree, branch and any existing changes; do not overwrite unrelated work.
2. Perform M0 inventory and baseline exactly as specified in the plan: actual callers,
   per-package code ownership, baseline LOC, active bundle, tests and research parity.
3. Perform M1 supported-interface spike using installed/pinned T3 MCP or local CLI.
   Prove structured start/read/wait/stop, thread identity, exact evidence, permissions,
   lost-acknowledgement reconciliation, restart and offline behavior. If T3 is not installed,
   credentials are missing, or required permission is unavailable, document the blocker
   and provide reproducible setup commands. Never invent results or bypass auth.
4. STOP AT THE M1 GO/NO-GO GATE. Report evidence and proposed implementation PR breakdown
   before modifying production code. Do not claim that this research PR implements the plugin.
5. If M1 GO is confirmed and operator authorizes implementation, open a NEW branch/PR for M2:
   write failing tests first, implement smallest optional WorkerPort adapter using existing
   DSH seams, run real Host smoke and full applicable checks, then measure net LOC.
6. Subsequent M3-M6 are separate, gated PRs. Do not remove runtime-cli/attempt/git/runtime-web/
   schedule paths until real callers, parity, recovery and net LOC reduction are proven.
   Never delete Work, Artifacts, Verifiers or bypass Effects/authority.

Follow repo governance: docs trace/check/sync/impact, DSH plugin shape rules,
ADR-0017/0025 layering, no new schema write before reader compatibility release,
all System Git invocations via @system/git, test-first behavior changes, real-Host smoke,
corepack pnpm format and check. Preserve uncommitted local changes.

DELIVERABLES for the first run:
- M0 inventory table (package, responsibility, callers, replaceable portion, retain portion)
- M1 interface/capability and failure-mode evidence with exact versions and commands
- GO/NO-GO for T3 adapter, with blocker list
- revised architecture boundary and smallest implementation diff plan
- baseline vs projected net maintained LOC and operational cost (mark estimates)
- separate PR sequence, tests, acceptance gates, rollback
- list of tests actually executed and their outcomes
- exact questions requiring operator authorization

Prefer measurable simplification over feature count. If T3 cannot satisfy a critical
contract, keep existing System runtime and report NO-GO rather than adding fragile glue.
```
