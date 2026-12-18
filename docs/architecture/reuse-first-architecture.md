---
type: architecture
status: draft
reviewed: 2026-12-18
related: [requirements/vision, requirements/purpose, requirements/stability, architecture/control-plane, architecture/plugin-composition-principles, ADR-0012, ADR-0017, ADR-0018, ADR-0020, ADR-0025, ADR-0044]
---

# Reuse-first architecture: a heterogeneous, cost-disciplined System

**Draft, not authorization.** The [control plane](control-plane.md) and
[packages](../../packages/README.md) define current responsibilities.
Source and tests establish behavior. This map grants no permissions, Item
selection, runtime or continuous research.

## Product contract

> **Build for the best tools of tomorrow, using the best tools available today.**

**Build less. Reuse more. Verify outcomes. Stay replaceable. Do not build the wheel.**

Start with a qualified tool. Build only for a demonstrated gap in
continuity, evidence, authorization, safety, interoperability, reliability
or total cost. A stronger model should make scaffolding removable.

**Hypothesis:** at equal accepted quality, reusing qualified tools reduces
total cost and operator time. Spare quota, agent count and token prices
alone prove neither. See [Charter](../requirements/purpose.md) for scope
and [Vision](../requirements/vision.md) for direction.

## One-page architecture: what exists, what is proposed

```text
Operator: Intent, acceptance, effects, budget
  → Caller: Claude Projects via MCP today, or CLI; selects Items
  → DSH/Cordis Host: authorizes and admits Work; pins Workflow
    → WorkerPort: local CLI (Claude Code, Codex, Antigravity)
                  or optional supported website research
    → VerifierPort: checks exact subjects, including citations
    → Effect gate: authorizes and reconciles effects such as Git publish
  ← Work/Attempt history, immutable Artifact IDs, provenance, Verdicts
```

These are implemented responsibilities, not separate services. Enablement
and real-Host qualification vary. **Proposed only:** local inference,
data-local GPU or remote CLI/check execution, mission planning, continuous
discovery and cost-optimal fleet routing.

### Ownership stays singular

Only the caller selects Items. The Host schedules and recovers admitted
steps in one ledger. Workers report observations, not acceptance. Missing
evidence cannot pass; reconcile unknown effects before any retry.
DSH/Cordis owns plugin lifecycle, not Work authority.

Source map: [control-plane](control-plane.md#core-concepts-and-who-owns-them),
[work](../../packages/work/README.md),
[registry](../../packages/work/src/registry.ts),
[headroom](../../packages/work/src/headroom.ts),
[runtime-cli](../../packages/runtime-cli/README.md),
[runtime-web](../../packages/runtime-web/README.md),
[verifiers](../../packages/verifiers/README.md),
[artifacts](../../packages/artifacts/README.md),
[effects](../../packages/effects/README.md),
[plugin boundaries](plugin-composition-principles.md).

## Three configurable Workflows, one evidence substrate

| Product Workflow | Status | Typical Task | Output/acceptance boundary |
| --- | --- | --- | --- |
| `engineering` | **Proposed only** | Integrate, operate or optimize an authorized system, pipeline, automation or infrastructure | Executable end-to-end behavior, data correctness, reliability, operational checks and safe effects |
| `develop` | **Implemented** (bundled) | Build/modify an application, API, tool, service or component | Exact repository change, required checks and permitted publication; no automatic production acceptance |
| `research` | **Implemented** (bundled) | Answer a scoped scientific/technical question using authorized sources | Inspectable report and source checks; citation correctness does not establish scientific truth |

One Intent can use multiple Workflows on one Work Controller.
`system.workflow/v1` configures execution, not the pipeline being delivered.
Use direct Tasks or existing `develop`/verification until an approved real
Task and verifier justify and qualify `engineering.yaml`. No change to
[frozen release scope](../requirements/stability.md).

## Reusable roles and workflows: not another agent hierarchy

**Start with one qualified Worker for the whole bounded Task**, even when
it has many steps. Compare against the same acceptance, evidence and
budget before splitting into a versioned DAG for quality, cost, isolation,
independence or reliability. Internal tool calls need not become Works.

Abilities, Roles and tiers establish eligibility and permissions, not
competence or a subtask list. Never broaden permissions to fit a model.
Qualify it end to end on the requested outcome.

- **Research example:** the caller pins the question and sources. An
  optional *Professor* Attempt could propose subquestions, risks,
  falsifying tests, capabilities and budget as an Artifact, not admit Work.
  Authorized researchers gather evidence. A critic challenges the claims
  with evidence, not a second vote. Record a qualified or inconclusive
  result. A hypothesis is neither a Ready Item nor a discovery; independent
  replication needs domain-specific qualification.
- **Development example:** the caller submits `develop`. A Worker edits
  an isolated worktree. Tests examine the exact change. After authorized,
  reconciled publication the operator reviews the commit/PR and Verdict.

## Extension seams: build less, replace more

| Extend when needed | Prefer existing mechanism | Contract/test before adoption |
| --- | --- | --- |
| Another provider/model/Account | Existing WorkerPort through an eligible Runtime adapter, declared abilities, roles and tiers | Actual model identity where available, consent/provider rules, capability preflight, failure and quota cases, Artifact output, real-Host attempt |
| Better research method | Role instructions, versioned Workflow data, domain-specific external tools | Frozen input, negative controls, source provenance, repeatability, before/after accepted-outcome comparison |
| Different verification | Registered Verifier capability over pinned Artifact + criteria | False-pass, stale-subject, missing source and inconclusive tests; no model score as a universal pass |
| Another machine / local GPU | First qualify a Runtime and data-locality boundary; measure deployment | Cost, isolation, data access, fault/retry semantics and verified real Host; remote web browser support is **not** remote CLI/check support |
| More complex discovery | Bounded plan proposal by an authorized caller under existing admission rules | Evidence of net benefit, rejected leads, bounded continuation and stop/no-work decision |

Use [plugin composition principles](plugin-composition-principles.md)
and [ADR-0017](../decisions/ADR-0017-plugin-boundaries-follow-dsh-seams.md) /
[ADR-0025](../decisions/ADR-0025-packages-sit-in-layers.md)
before adding packages. A role need not be a plugin. External orchestrators
can act as Workers, never as alternative ledgers or approval authorities.

## Provider portability: flexibility belongs to the operator

Providers differ in abilities, pricing and tools. Test portability:

1. Record Work and criteria through client A. Disconnect it.
2. Read identical IDs and evidence through supported client B.
3. After an eligible failure, start a **new Attempt** with another
   qualified provider. Preserve scope, data residency, Account permissions
   and provider terms. Do not assume private context transfers.
4. Verify the exact result. Reconcile uncertain effects. Disable the
   former runtime and confirm records remain readable.

## Evolution without lock-in: a replaceability contract

Qualify, adopt, roll back or remove a tool without changing historical
evidence or authorization. No silent upgrades, mid-Attempt swaps or
experimentation on private data.

### Stable kernel versus replaceable edge

| Keep stable in System | Make replaceable at the edge | Replacement must preserve |
| --- | --- | --- |
| Intent/Item authority, caller admission, Work/Attempt IDs | Clients, coordinator prompts, Professor proposals | Operator's bounds; no new Item or Effect approval by an agent |
| Pinned Workflow spec and Work events | Model, provider, account, CLI harness, browser adapter | Typed inputs/outputs, declared abilities, recorded errors and recovery |
| Artifact identity and provenance | Retrieval, search, data parser, research analysis, code tool | Dataset/source revisions, reproducible steps, immutable evidence references |
| Verifier subject/criteria and Verdict semantics | Check runner, scientific reviewer or proof tool | Same acceptance contract; no unexplained change from inconclusive/fail to pass |
| Effect intent and reconciliation | Repository host, publication service, remote execution | Idempotency identity, read-only reconciliation, operator-authorized effects |
| Cost and quality observations | Tier routing, machine, acceleration or batch strategy | Honest measurement, privacy constraints, qualified compute placement |

### Capability adoption lifecycle (proposed process, no new service)

1. **Propose.** Cite the official source, version, interfaces, license,
   terms, egress rules and specific gap. Discovery changes nothing.
2. **Compare.** Try no change, a setting/prompt/Workflow, existing tools,
   then a small adapter before adding a dependency.
3. **Specify.** Pin schemas, abilities, credentials, observable model ID,
   Attempt/Artifact mapping, cancellation, timeout, quota, cost,
   reconnect and unknown outcomes. List unsupported operations.
4. **Qualify by ability.** Run contracts, matched frozen tasks, false-pass
   and stale-evidence checks, real-Host integration and recovery.
5. **Trial by opt-in.** Retain the baseline. Compare quality, total cost,
   latency, failures and operator minutes. Weaker evidence or authority
   safety blocks adoption.
6. **Adopt reversibly.** Record version, config, owner, fallback and
   stops. Settle in-flight Attempts; reconcile unknown Effects.
7. **Retire** only after migrating users and proving old Work, Artifacts
   and Verdicts remain readable. Remove redundant adapters and shims.

Measure time and code changed, Workflow compatibility, rollback, escaped
failures and maintenance. Storage compatibility,
[ADR-0044](../decisions/ADR-0044-build-for-a-smarter-model.md) and
[plugin review gates](plugin-composition-principles.md#review-gate-for-proposed-implementation)
take precedence over deleting code.

## Three priority outcomes, one execution fabric

Classify the question, not the Worker. For one pipeline, **Development**
tests behavior on a pinned build, **Engineering** tests data integrity
and reliability in the target environment, and **Scientific Research**
tests the method against pinned inputs, controls and counterevidence.
Reuse Artifact IDs. Green CI does not prove deployment;
`research.citation-check` does not prove scientific validity.

### Cross-track scenarios to validate

| Intent | Investigation | Delivery | Evidence gap to expose |
| --- | --- | --- | --- |
| Build a clinical data processing service | Research an appropriate method and dataset constraints | Develop service; engineer secure ingestion and processing pipeline | Scientific suitability vs tested behavior vs operational correctness |
| Build an AI-driven QA workflow | Assess past error patterns and reliability evidence | Develop configurable forms/tooling; engineer integrations and execution | Working UI does not prove risk alerts or production process efficacy |
| Improve a scientific pipeline | Test method changes on pinned inputs | Implement code and engineer reproducible runs on authorized machines | A faster run is not a more accurate scientific conclusion |

### Moat: compounding *verified* work, not accumulating agents

**Hypothesis:** a caller can reuse Work/effect history, source-linked
Artifacts and criteria-bound Verdicts instead of repeating investigations.
Measure duplicate work, operator minutes and false acceptance. Reproducible
tool qualification by task class could strengthen this loop; it is a
proposed practice, not a ranking store or cost router.

### Choose the smallest solution, with an explicit no-build option

| Decision | Choose when | Do not infer |
| --- | --- | --- |
| **Use directly** | A qualified existing AI/tool completes the bounded task with accepted evidence | That every task needs a System-specific workflow |
| **Compose** | Two or more existing tools together satisfy provenance, cost and verification | That a custom orchestration engine is required |
| **Adapt** | A narrow missing interface prevents use through an existing Worker/Verifier/Effect port | That every new provider deserves its own service |
| **Build** | A measured, ownership-critical gap cannot be satisfied with reuse/adaptation | That today's model weakness will be permanent |
| **Do no Work** | Additional investigation would not change the next decision | That idle capacity should be consumed |

### Worked example: a better tool or model appears

Treat a released tool's claims as untrusted. Compare it to the incumbent
on authorized, pinned Tasks. Enable a qualified improvement for new
admissions only. If it fails, disable it, reconcile uncertain effects and
restore the prior adapter. This is not an automatic upgrade pipeline.

## Cost-quality control loop

1. Pin objective, inputs, DoD, forbidden effects, privacy, error tolerance,
   review budget and reproducibility requirements.
2. Start with one qualified Worker or deterministic tool. Compare like
   inputs and review protocols across single-Worker, homogeneous and
   mixed teams, with or without a Professor. Record unequal tool access
   and compute budgets.
3. Report incremental cost (API, hosting, electricity, marginal labor)
   separately from full cost (also allocated subscriptions, depreciation,
   opportunity cost, maintenance, review, retries, tools and verification).
   Unknown is not zero. Quota is not transferable; owned machines may be
   unavailable or unqualified.
4. Count only verified results. Record sources, methods, disagreement,
   rejections, falsifying evidence and inconclusive outcomes.
5. Keep a route only if it meets the predefined quality floor and materially
   reduces total cost or operator effort. Otherwise revert or do no Work.

Track accepted outcomes per operator hour, cost per acceptance (undefined
at zero; report totals), false passes, repeats, recovery, latency,
maintenance and safety incidents. **Stop immediately** for unauthorized
effects, false acceptance, leaks or provider-term violations.

## Reality checks / known gaps

- The current registry performs ability/role/tier matching and
  [headroom routing](../../packages/runtime-cli/README.md#routing-by-headroom),
  **not** measured price/performance optimization or guaranteed
  provider/model portability.
- The current [Scheduled session](../operations/scheduled-session.md)
  is deterministic: it does not choose new research directions.
  [ADR-0012](../decisions/ADR-0012-host-carries-works-on-never-picks-items.md)
  and [ADR-0020](../decisions/ADR-0020-the-scheduled-session-is-a-deterministic-caller.md)
  remain binding.
- [Work/Host recovery](../../packages/work/README.md#crash-boundaries)
  can recover authoritative state without restoring a failed model's
  private context or every lost partial output. Any claim of multi-day
  seamless research needs a real Host crash/restart rehearsal.
- [Remote Machines](../operations/machines.md) currently support
  qualified browser Accounts; remote CLI/check placement and
  cost-aware fleet scheduling are not built by that mechanism.
- Do not equate Anthropic's Research benchmark with their
  December 2026 biology discovery platform: the methods, tasks
  and costs are different, and the latter's comparable unit cost is
  not public.

## Evidence and next decision

- [Anthropic multi-agent Research, 2025](https://www.anthropic.com/research/multi-agent-research-system):
  lead/subagents, parallelism, ~15x chat token usage in their data;
  task-dependent gains, not a blanket cost-benefit result.
- [Anthropic Managed Agents, 2026](https://www.anthropic.com/research/managed-agents):
  session/brain/hands decoupling; inspiration, not an implementation
  contract for System.
- [Anthropic agents in biology, 2026](https://www.anthropic.com/research/agents-in-biology):
  deterministic domain retrieval can improve agents across model sizes.
- [Inside Anthropic podcast ep. 2](https://www.anthropic.com/podcast/what-could-ai-help-us-discover)
  and [ep. 3](https://www.anthropic.com/podcast/the-latest-from-our-biology-team):
  Professor role, exploratory discovery and critical filtering.
- [Building effective agents, 2024](https://www.anthropic.com/research/building-effective-agents):
  simple composable workflows before complexity.

The [draft Vision](../requirements/vision.md) owns the product ambition;
the [active control-plane document](control-plane.md) owns the
architectural authority already selected. **Next:** a research-only
comparison of single-Worker, homogeneous and heterogeneous teams under
pinned acceptance and cost accounting. This page authorizes no new
runtime, experiment, permissions or recurring discovery task.
