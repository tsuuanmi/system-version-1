---
type: proposal
status: draft
reviewed: 2026-12-15
related: [requirements/purpose, architecture/control-plane, architecture/plugin-composition-principles, ADR-0012, ADR-0016, ADR-0017, ADR-0020, ADR-0023, ADR-0025]
---

# T3 Code architecture learning: improve existing System plugins, no integration

## Operator decision (2026-12-15)

System already works well through Claude Projects as an MCP client. There is no current demand for a new UI or execution backend. **Do not build a T3 adapter, wrap T3, replace the System MCP front, add a dashboard, or outsource scheduling.** Study T3 source/tests and apply narrowly scoped improvements to existing System packages, preserving System's Work, Artifact and Verifier contracts.

The earlier M0/M1 report (RES-0058, proposed in PR #1381) found **NO-GO** for the adapter: unsandboxed provider execution versus ADR-0016/0023, missing remote commit/diff evidence, projected net source growth, and scheduling authority conflicting with ADR-0020. M0/M1 was source/test analysis in a cloud container, **not a real provider end-to-end run**. Treat that report as evidence, not as a reason to silently relax accepted ADRs.

## Architecture: keep today's working path

```text
Operator -> Claude Projects -> System MCP -> System DSH Host
                                              |
                            +-----------------+------------------+
                            | Work (authority / ledger)          |
                            | Artifacts (immutable provenance)   |
                            | Verifiers (criteria-bound verdict) |
                            +-----------------+------------------+
                                              |
                       existing runtime-cli / runtime-web / attempt
                                              |
                              existing sandbox / Git / Effects

T3 Code source + tests --research patterns--> targeted improvements
Orca --comparison reference only--> no runtime dependency
Future UI need --new evidence/decision--> separate proposal, not this PR
```

## What to learn and where to apply it

| Priority | Upstream T3 pattern to inspect | Existing System owner | Candidate improvement (hypothesis; verify before changing) | Explicitly not included |
| --- | --- | --- | --- | --- |
| P0 | Provider instance isolation, capability truth, quota and lifecycle contract tests ([providers](https://github.com/pingdotgg/t3code/blob/main/docs/internals/03_providers.md)) | `runtime-cli`, `attempt` | Audit instance-specific credentials, unsupported capability fallbacks, cancellation, quota classification; improve tests or simplify branching | Replacing providers with T3, bypassing DSH sandbox |
| P0 | Command/event/effect separation, command receipts, durable settlement ([architecture](https://github.com/pingdotgg/t3code/blob/main/docs/internals/01_architecture.md)) | `work`, `host`, `effects` | Audit existing unknown-outcome handling and durable receipt behavior; remove duplicated state derivation **only if** equivalent System semantics proven | New event-sourcing engine or second ledger |
| P0 | Provider adapter replay fixtures and fault-conformance tests ([providers](https://github.com/pingdotgg/t3code/blob/main/docs/internals/03_providers.md)) | `testing`, `runtime-cli` | Add minimal deterministic regression fixtures for real observed failures; reuse existing test harness | Large new testing framework |
| P1 | Worktree checkpoint coordination and late turn finalization ([architecture](https://github.com/pingdotgg/t3code/blob/main/docs/internals/01_architecture.md)) | `git`, `attempt`, `verifiers` | Compare exact snapshot/provenance and completion sequencing; fix measured races only | Replacing `@system/git` or T3 thread adoption |
| P1 | Scoped RPC auth, session identity, permission ceilings ([environment auth](https://github.com/pingdotgg/t3code/blob/main/docs/internals/04_environment-auth.md)) | `mcp`, `host-protocol`, `host` | Audit tool authority and reconnect behavior at existing MCP boundary; add negative tests where missing | Exposing Host socket or adopting T3 OAuth |
| P1 | Retry ownership, stale cache vs live state, idempotent mutation ([connection runtime](https://github.com/pingdotgg/t3code/blob/main/docs/internals/09_connection-runtime.md)) | `host-protocol`, `cli`, `mcp` | Fix only observed reconnect/status issues in current Claude Projects MCP workflow | Mobile app, websocket client runtime |
| P2 | Schedules, workflow triggers, delivery deduplication ([workflows](https://github.com/pingdotgg/t3code/blob/main/docs/user/workflows.md)) | `schedule`, `work` | Audit missed/duplicate triggers and deterministic caller contract; keep ADR-0020, avoid agent selecting Items | Replacing scheduler with T3 or model caller |
| P2 | Remote identity and cross-machine trust ([remote](https://github.com/pingdotgg/t3code/blob/main/docs/internals/05_remote.md)) | `host`, `runtime-cli` | Research only unless a real multi-machine System defect is reproduced | Building T3 Connect, SSH manager, remote UI |

## Detailed staged plan

### R0 — Governance and baseline (docs-only)
- Read `AGENTS.md`, Charter, accepted ADRs and canonical package READMEs; run docs trace for affected docs. Read RES-0058 / PR #1381, note its reported tests and the fact no real T3 provider run occurred.
- Inventory current implementation and tests per row above; identify real bugs, redundant code and missing negative tests. Establish baseline source LOC, runtime behavior, current Claude Projects MCP smoke, and checks. Do not assume every T3 design is better.
- Validate docs metadata and navigation: prior PR #1379 documents reportedly fail `docs.py check` (missing ID, invalid status, unlinked from router). Fix using repository governance rather than guessing IDs or manually editing generated indexes.
- **Gate:** evidence-backed ranked opportunities with exact source references and test gaps; no speculative production change.

### R1 — Provider reliability first (separate implementation PR if justified)
- Audit existing `runtime-cli` account/provider instance isolation, quota classification, cancellation and unsupported capabilities.
- Select **one** reproducible defect or demonstrable simplification. Write failing test first; implement in existing package, preserving headroom selection and DSH sandbox.
- **Gate:** real Host smoke, affected workflow parity, no new runtime dependency, net complexity/LOC measured.

### R2 — Durable lifecycle and effect safety (separate PR if justified)
- Compare T3's command/effect separation with System Work and Effects. System already has a durable ledger: do not clone T3 orchestrator.
- Reproduce one concrete lost-ack/unknown-outcome or settlement issue before modifying. Test no blind retry, no double effect, no stale acceptance.
- **Gate:** existing Artifact IDs and pinned verification unchanged, deterministic replay maintained.

### R3 — Git/evidence and MCP hardening (separate PRs only for observed issues)
- Examine exact commit/tree capture, worktree cleanup, stale checkpoint and cross-session evidence; preserve `@system/git` and verifier semantics.
- Test existing Claude Projects -> System MCP path, tool scopes, reconnect and authorization. Avoid changes to user-facing workflow without evidence.
- **Gate:** no regression in develop/research, auth negatives pass, real Host smoke passes.

### R4 — Scheduling review (research first)
- Contrast T3 schedules with System's deterministic Item carry and ADR-0020. Improve existing `schedule` only for reproducible duplicate/missed-trigger defects.
- **Gate:** no model-driven Item admission, no T3 dependency, no second scheduler.

### R5 — Evaluate results and stop
- Report net maintained production LOC, test burden, escaped defects, real-work outcomes and operator effort. If no measurable improvement, conclude **NO CHANGE**.
- Keep Orca as a reference in the comparison research, not an implementation target.
- Revisit UI or T3 integration only on a new operator need and separate architecture decision.

## Implementation rules and acceptance

- Preserve Work, Artifacts, Verifiers, authority, Effects, DSH/Cordis, research/develop workflows and the currently working Claude Projects MCP integration.
- Prefer modifying existing packages; **no new packages or plugins** unless an accepted ADR and measured lifecycle requirement justify one.
- No direct imports of T3 source, T3 runtime dependency, fork, wrapper, external credentials or private APIs.
- Every behavior change needs a failing test first and real Host smoke when applicable. Never claim tests passed unless executed.
- All System Git calls go through `@system/git`. Follow schema N-1 and two-release public/stored key rules, documentation governance and layers.
- Required checks: `python3 scripts/docs.py check`, `python3 scripts/docs.py sync --check`, `python3 scripts/docs.py impact <base-ref>` as applicable, `corepack pnpm format`, `corepack pnpm check`, `.system/checks.yaml`.
- Do not silently merge #1381 or #1379; surface conflicts/duplicate research docs and recommend canonical consolidation.
- Keep this PR as research/planning. Follow-up changes are small, independent, test-first PRs with rollback and evidence.
