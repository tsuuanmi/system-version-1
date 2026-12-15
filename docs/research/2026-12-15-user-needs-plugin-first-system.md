---
type: research
status: draft
reviewed: 2026-12-15
related: [requirements/purpose, requirements/vision, architecture/control-plane, architecture/plugin-composition-principles, ADR-0001, ADR-0012, ADR-0017, ADR-0025]
---

# User-needs-driven, plugin-first System: Intent to verified outcomes

> Research/proposal only. This page neither changes accepted ADRs nor authorizes implementation Items, Work, new packages, migrations, a UI, or a release-scope expansion. Source and tests are authoritative for shipped behavior. Read the [Charter](../requirements/purpose.md), [Vision](../requirements/vision.md), [control-plane ownership](../architecture/control-plane.md), and [plugin principles](../architecture/plugin-composition-principles.md) first.

## Decision sought

Preserve System as an **agnostic, plugin-native, outcome-oriented execution control plane** for one operator working across projects, machines, providers and clients. Keep building **System-owned core packages and plugins** wherever unique work/authority/evidence semantics demand them. **Reuse -> Adapt -> Integrate -> Build only when necessary** for replaceable execution and interaction capabilities. Existing external software may be a **temporary plugin or sidecar**, not a new system of record.

**Proposed purpose:** Turn an operator's Intent into durable Items and Works and eventually verified outcomes, using the best authorized execution resources, with minimum operator intervention and evidence-backed control.

**Tagline remains:** Work persists. Workers change. Humans govern.

## Concrete operator jobs and current baseline

| Job to be done / pain | Desired experience | Existing tool or capability to evaluate | System-owned gap / evidence to collect |
|---|---|---|---|
| Control from phone, laptop, desktop | Start, inspect, approve, resume same Work from any client | **Existing Claude Projects/Desktop/Mobile via System MCP** (currently sufficient); T3 Code, Paseo, Paradev and Orca are optional future clients | Stable MCP tools, consistent IDs, auth and status projection; no native UI/app now |
| Use Mac Mini, workstation and server | Run jobs where capacity and access fit, without changing Work identity | DSH/Cordis host + existing runtime adapters; Herdr for persistent terminal/machine aggregation; Paseo/Paradev for remote workspaces | Machine/resource capability registry and routing only where current Host lacks it; crash/reconnect tests |
| Use multiple Claude, ChatGPT, Gemini accounts, CLI agents and APIs | Choose suitable authorized account/provider by capabilities, quota and cost | Existing System agents/runtime-cli, Claude Code, Codex, Antigravity, ACP-capable adapters, provider APIs; T3 Code/Paseo as integration references | Provider kind vs instance identity, capability/availability observations, account-specific limits and policy; obey provider terms, never bypass quotas |
| Work across System, DNA and personal projects | Preserve project context, isolation, outputs and audit trail | Existing repositories, Git worktrees, Paradev workspaces, DSH composition | Project identity, authorized repo/workspace mapping, cross-project planning as future research only |
| Submit a vague idea rather than manually manage prompts | Clarify, research, propose, accept and execute scoped work | Existing caller workflows and **grill with docs** skill; System Intent/plan Workflow; Orca orchestration as reference | Versioned Intent -> proposal Artifact -> accepted Items -> admitted Work; respect ADR-0012 caller authority |
| Keep parallel coding work isolated | Parallel agents with safe handoff and review | Paradev worktrees; T3 Code/Paseo worktrees; Orca workers | Work/Attempt and Artifact IDs, conflict policy, exact revision verification; worktree != security sandbox |
| Survive disconnect, worker failure and unknown effects | No lost Work; bounded safe recovery | Existing System Host and DSH lifecycle; Herdr session runtime; Orca execution | One authoritative Work ledger; reconcile uncertain effects; never blind replay |
| Trust outcomes rather than 'agent done' | Exact evidence and meaningful acceptance | System Work/Artifacts/Verifiers; existing test runners, CI, citation checks | Criteria pinning, independent verification, coverage gaps, human approval, escaped defects |
| Avoid rebuilding commodity features | Replace tools with minimal migration cost | DSH/Cordis plugins, MCP, ACP where appropriate, third-party sidecars | Explicit versioned contracts, conformance tests, adapter removal path |

These are candidate fits, not claims that external products already integrate with System or meet its contracts.

## Non-negotiable boundaries

1. **DSH/Cordis is the selected host/plugin foundation** (ADR-0001). Do not invent a second plugin framework, dependency injection runtime, plugin registry or scheduler without measured incompatibility and an accepted decision. Use existing System package layers, Cordis service lifecycle and DSH profiles.
2. **MCP is the caller-facing protocol**. Claude currently provides cross-device interaction adequately; do not build native mobile/desktop/web apps, a parallel client protocol or a new MCP standard. Preserve operator approvals and authorization checks on the Host, regardless of client.
3. **System owns authoritative Work/Item/Attempt identity and state, Artifact provenance, verification/acceptance, effects policy, approval and durable recovery.** External tools own only their runtime/session/workspace specifics. No second Work ledger, verdict authority or approval authority.
4. **Core still requires implementation.** Existing and future System packages/plugins should implement genuinely missing Intent-to-Item/Work orchestration, Work control, Artifact/evidence, Verifiers, policy and recovery. Reuse does not mean outsourcing these invariants.
5. **Intent, Item, Work, Attempt, Artifact and Verdict are distinct.** Intent exploration may yield research Artifacts before any Item/Work is authorized. A Work finishing does not prove an Item or Intent. Do not silently alter settled scope/criteria.
6. **Caller/Host authority is unchanged.** The caller proposes/selects Items and submits Work under ADR-0012; planning output cannot automatically grant authority. Any future automated Item admission or Intent-level closure requires a separately accepted ADR and explicit permission.
7. **Plugin means a capability boundary, not necessarily a new package.** Prefer an existing port, pure function, declarative workflow or Cordis row; use an external sidecar only when its operational boundary warrants one.
8. **Usage before expansion.** The stable-use gate in PLAN.md and stability.md takes priority. Research does not create Items or authorize new feature work.

## Target conceptual flow (not an implementation claim)

```text
Operator intent via Claude mobile/desktop/Projects or another MCP caller
  -> MCP adapter (existing contract, authenticated caller)
  -> Intent capture / clarification / research (grill with docs + caller workflows)
  -> proposal Artifacts and explicit operator scope/acceptance
  -> Items with dependencies and evidence obligations
  -> admitted Work / durable Attempt execution on DSH/Cordis
  -> provider/runtime/workspace plugins (local or remote)
  -> immutable Artifacts + exact-subject verification
  -> evidence coverage / human-governed decision / delivery
```

Clients, machines, providers and projects are **orthogonal**: a client is where the operator interacts, a machine is where execution occurs, a provider instance is an authorized AI resource, and a project defines context/permissions. Do not conflate their IDs or lifecycles.

## Build vs reuse decision matrix

| Area | Own in System | Reuse/integrate first | Explicitly defer |
|---|---|---|---|
| Intent -> Item -> Work | Canonical records, bounded plan validation, authorized admission, dependency semantics | grill with docs, existing plan Workflow, caller skills, Orca orchestration ideas | Fully autonomous cross-project Item admission |
| Durable execution | Work ledger, Attempts, idempotency, safe retry and recovery | DSH/Cordis, current worker adapters; Herdr only for terminal persistence | Replacement host/scheduler |
| Provider abstraction | Capability/policy mapping, providerKind/providerInstanceId, usage provenance | Existing adapters, ACP where appropriate, APIs/CLIs | Universal agent session format without evidence |
| Workspace and remote machines | Ownership/isolation policy and Artifact handoff | Git worktrees, Paradev, Paseo, Herdr, T3 Code where useful | Native multi-device UI |
| Verification | Criteria version, exact Artifact subject, evidence/verdict, human gates | Existing tests, CI, citation verifiers, third-party checkers | Model self-review as acceptance |
| Automation | Admission, effect idempotency, audit and policy | Existing scheduler/triggers and external automation | Another scheduling framework |
| Client access | MCP contracts, operator authority, projections | Claude clients today; optional T3 Code/Paseo later | New mobile/desktop app |

### External project audit pointers (validate versions, licenses and fit before integration)

- **Herdr**: https://github.com/herdrdev/herdr — background terminal runtime, detach/reconnect, agent-state detection, CLI/socket API, multi-machine sessions. Runtime only, not Work authority.
- **T3 Code**: https://github.com/pingdotgg/t3code — unified agent control plane, provider switching, threads, worktrees, remote clients. Interaction reference; not a reason to build UI.
- **Paradev**: https://github.com/ParadevAI/Paradev — parallel isolated Git worktrees, CLI/MCP and remote workspaces. Worktree isolation does not sandbox processes.
- **Paseo**: https://github.com/getpaseo/paseo — local/remote daemons, multi-provider agents, orchestration, mobile/web/desktop clients. Evaluate protocol and lifecycle, not wholesale adoption.
- **Orca**: https://github.com/stablyai/orca — bot triggers, coordinator/worker orchestration, review and PR delivery. Compare task/dispatch/decision gate semantics without surrendering System verdict/approval ownership.
- **DSH/Cordis**: use pinned dependencies and accepted System ADRs as the architectural authority, rather than treating external agent products as a substitute for the host.

## Proposed incremental evaluation, not implementation authorization

**E0 — Source audit:** inventory existing packages/plugins, active DSH profile, MCP operations, grill with docs and caller workflows. For every user job above record: shipped / partially shipped / external fit / missing; cite code and tests, do not create duplicates.

**E1 — Two real end-to-end trials:** one Software Development task in System and one Scientific Research task in DNA. Use current Claude/MCP client, existing accounts and machines. Measure operator acts, cost, verified completion, recovered failures, evidence coverage and escaped defects. No new UI.

**E2 — Contract gap analysis:** identify a *specific* failure that cannot be fixed in an existing package/port/config. Benchmark external tool under a narrow adapter with version pin, permission limits, capability negotiation, conformance tests, disconnect/crash tests and uninstall path.

**E3 — Only then propose Items/ADRs:** rank gaps by verified outcomes per operator act and cost of maintenance; update accepted decisions only through their governance process. Preserve the existing stable-release scope.

## Verification and acceptance for this research PR

- Documentation only; no package/code/lockfile changes.
- Clearly distinguish current behavior from future vision and third-party candidate capabilities.
- Link current Charter, Vision, control-plane and plugin principles without superseding them.
- No new source of authority for Work, Item admission, approval, effects or verification.
- No claim that a third-party integration is already implemented.
- No UI or new protocol work authorized.
- Follow-up agent must inspect code/tests and provide a gap/evidence table before recommending implementation.

## Local-agent research prompt

> Read the current System Charter, Vision, PLAN.md, accepted ADR-0001/0012/0017/0025, architecture/control-plane.md, architecture/plugin-composition-principles.md and this research page. Inventory existing packages and DSH/Cordis plugin rows, MCP entry points, grill with docs, Item/Work/Artifact/Verifier/approval semantics, providers and machine execution paths. For each operator job in the matrix, cite exact source files, tests and evidence of current support. Compare Herdr, T3 Code, Paradev, Paseo and Orca only at the specific capability seams. Return a reuse/adapt/integrate/build matrix, minimal contract gaps, risk/authority analysis, measurable ROI, and a staged plan. Do not implement, rename packages, build UI, add a new plugin framework, change MCP protocol, admit Items or alter accepted ADRs without explicit operator authorization.
