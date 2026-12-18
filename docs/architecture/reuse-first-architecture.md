---
type: architecture
status: draft
reviewed: 2026-12-18
related: [requirements/vision, requirements/purpose, architecture/control-plane, architecture/plugin-composition-principles, ADR-0012, ADR-0017, ADR-0018, ADR-0020, ADR-0025]
---

# Reuse-first architecture: a heterogeneous, cost-disciplined System

**Reading rule:** This is a design map and future-facing cost hypothesis, not
an accepted ADR or a claim that every pictured capability is built. See the
[active control-plane contract](control-plane.md), [package ownership](../../packages/README.md),
[Product Charter](../requirements/purpose.md) and source/tests for what works.
A draft cannot authorize a runtime, new privileges, new Item selection or
continuous research execution.

## Product contract

> **Build for the best tools of tomorrow, using the best tools available today.**

**Stand on the shoulders of giants.** Reuse excellent existing AI
products, agent runtimes, applications, tools, methods, workflows,
protocols and qualified compute. System owns *continuity, authority,
provenance and proof*, not a duplicate model, model-serving stack,
project UI, generic agent loop, plugin manager or scheduler.

**Do not assume an AI capability gap.** Existing Claude/ChatGPT/agents,
software tools and future models may already complete the user's work.
Test them on the *entire* intended outcome before inventing compensating
orchestration, more roles, new packages or a custom implementation.
When a product/worker succeeds end-to-end with sufficient evidence,
System should integrate or delegate to it, not replicate it. A new
component must solve an observed gap that existing capabilities cannot
meet at the required quality, cost, privacy and reliability. A future
stronger model can eliminate rather than expand orchestration logic.

The product target is an **Anthropic-inspired, heterogeneous AI work
system**, not a code-editing tool or a domain-specific engine. Compatible
providers, models, Accounts, tools and eventually qualified Machines can
support the same durable Work under unchanged authority and evidence.
**Software Development** and **Scientific Research** are the two product
priorities, not exclusive types hard-coded into the controller. Software
deliverables may be applications, tools, services, automations, reusable
components, business workflows or data/ML pipelines: their acceptance
depends on intended behavior, integration, operation and deployment
where applicable, not only a Git diff or a successful CI check.

**Economic hypothesis:** At comparable accepted outcome quality, System
can use the resources already available to the operator to reduce *total
cost per verified result* and *operator intervention*. This is not a claim
that System is currently cheaper than Anthropic's private biology
platform. Anthropic's internal cost per validated scientific result is
not public; the published multi-agent Research token multiplier is not
a price comparison. More Workers, cheap tokens or a full quota are not
the goal. A single Worker or a deterministic command may be optimal.

## One-page architecture: what exists, what is proposed

```text
   OPERATOR (Intent, acceptance, allowed effects, budget)
                   |
   CLIENT / CALLER (Claude Projects + MCP today; CLI also supported)
     - conversation; Item selection and submission
     - Professor research strategy: OPTIONAL logical proposal role [P]
                   |
                  MCP / CLI
                   |
   +-------- SYSTEM: DSH/Cordis HOST CONTROL PLANE --------+
   | authorization + Work admission [I]                   |
   | Work / Attempt ledger, pinned Workflow [I]            |
   | immutable Artifacts, provenance, Verdicts [I]         |
   | capability registry / headroom routing [I]            |
   | effect gate + reconciliation + recovery [I]           |
   |                                                      |
   |  admitted bounded steps -> WorkerPort / VerifierPort  |
   +---------------------------+--------------------------+
                               |
              +----------------+----------------+
              |                |                |
          runtime-cli       runtime-web      verifiers/effects
           [I, local]      [I, optional]          [I]
        Claude Code         supported         exact checks,
        Codex               website           citations,
        Antigravity         research           git publish
              |                |                |
              +----------------+----------------+
                               |
                  Artifact IDs + observations
                               |
            record evidence / check / decide / deliver

   [P] Future qualification, NOT active fleet scheduling:
       local model inference, GPU data-local execution,
       remote CLI/check execution, mission-level planner,
       autonomous continuous discovery, cost-optimal routing.
```

Legend: **[I] implemented contract/adapter family** (actual enablement
and real-Host qualification are configuration-specific);
**[P] proposed**. This diagram is a *responsibility topology*, not
an instruction to create separate services or plugins.

### Ownership stays singular

| Boundary | System must own | Reuse or delegate | Must not happen |
| --- | --- | --- | --- |
| Intent/Item/caller | existing caller-owned Item selection, admitted Work authorization, records | Claude Projects, MCP clients or CLI | A Professor, Host or Worker silently picks new Items or self-grants scope |
| Work/Attempt | immutable admitted spec, event ledger, scheduling of admitted steps and recovery | DSH/Cordis hosting, registered WorkerPort | second Work ledger or new orchestrator deciding authority |
| Artifact/evidence | content-addressed handoff, provenance, exact subject and criteria | source repositories, specialist programs, datasets | treating an agent's chat or self-rating as a verified fact |
| Execution | capability-based admission and Worker observations | CLI providers, qualified browser, toolchain, sandbox | assuming all runtimes, models or Machines have the same abilities |
| Verification/effects | Verdicts, fail/unknown handling, effect gate and reconciliation | deterministic checks, citation validators, GitHub when authorized | automatic pass from missing evidence, blind repeat of unknown effect |
| Composition | System contracts and admission invariants | DSH/Cordis plugin lifecycle/config and existing standards | new plugin manager or package for each research role |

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

## Reusable roles and workflows: not another agent hierarchy

| Role | How to compose it | Current vs target |
| --- | --- | --- |
| Coordinator | Claude Projects conversation acts as the operator-facing caller and submits via MCP. | Current operator setup; another compatible client is possible, not automatically equivalent. |
| Professor | A **logical role** on a scoped Worker Attempt returns a strategy/plan proposal Artifact (subquestions, risks, falsifying tests, required capabilities and budget). | Proposed optional pattern; no always-on Professor service or authority to admit Work. |
| Researcher / coder | Independent bounded Workflow steps with the required roles, tiers and abilities. | Current Runtime and Workflow ports; every site/tool/model must be qualified. |
| Critic / replicator | Another read-only investigation or registered Verifier checks pinned claims and evidence. | Configurable verification exists; scientific independent replication is a domain-specific future test. |
| Publisher | Verified result produces an allowed effect or an inspectable report. | Existing effect gates and some publication paths; no automatic public scientific claim. |

**Default orchestration rule:** one capable Worker first. Use a
deterministic tool when it can answer the question reliably. Introduce
a separate Professor or parallel Workers only when decomposition has
independent subquestions, the result value justifies overhead, and
paired evaluation shows benefit. A critic must provide independent
evidence or an explicit counterexample, not merely another model's
agreement. All model outputs are proposals or observations until
validated by the relevant criterion.

**End-to-end example, research:** caller pins question and permitted
sources -> (optional) Professor produces plan Artifact -> caller submits
an authorized research Workflow -> eligible workers gather independent
sources / run local deterministic analyses -> recorded Artifact IDs ->
source/citation checks and independent challenge -> qualified finding or
inconclusive outcome -> operator sees evidence and decides what to do next.
A discovered hypothesis does not itself become a Ready Item or an
accepted scientific discovery.

**End-to-end example, software:** caller submits scoped develop Work ->
Worker modifies isolated worktree -> deterministic tests inspect the
exact result -> authorized publish effect is reconciled -> operator
reviews the commit/PR with Verdict evidence. No separate coding-agent
controller is needed.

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
before proposing any new package. A logical role is not a reason to
add a physical plugin or layer. An external orchestrator may be used as
a *worker* within System boundaries but cannot replace System's ledger,
approvals or acceptance semantics.

## Evolution without lock-in: a replaceability contract

**Always ready to upgrade** means a new capability can be *discovered,
qualified, adopted, rolled back or removed with bounded work*. It does
not mean System silently installs releases, swaps a Worker during an
Attempt, overrides provider terms or runs experimental tools on private
data. The work's evidence and authorization are stable; implementation
choices are replaceable.

### Stable kernel versus replaceable edge

| Keep stable in System | Make replaceable at the edge | Replacement must preserve |
| --- | --- | --- |
| Intent/Item authority, caller admission, Work/Attempt IDs | Clients, coordinator prompts, Professor proposals | Operator's bounds; no new Item or Effect approval by an agent |
| Pinned Workflow spec and Work events | Model, provider, account, CLI harness, browser adapter | Typed inputs/outputs, declared abilities, recorded errors and recovery |
| Artifact identity and provenance | Retrieval, search, data parser, research analysis, code tool | Dataset/source revisions, reproducible steps, immutable evidence references |
| Verifier subject/criteria and Verdict semantics | Check runner, scientific reviewer or proof tool | Same acceptance contract; no unexplained change from inconclusive/fail to pass |
| Effect intent and reconciliation | Repository host, publication service, remote execution | Idempotency identity, read-only reconciliation, operator-authorized effects |
| Cost and quality observations | Tier routing, machine, acceleration or batch strategy | Honest measurement, privacy constraints, qualified compute placement |

Swapping a Worker **may require a fresh Attempt**; it does not imply
resuming its private context. A change of provider, tool, prompt or
Verifier cannot retroactively rewrite a pinned accepted Artifact or
replace the evidence supporting a past Verdict. Compatibility is
qualified per adapter, not promised merely by sharing an API surface.

### Capability adoption lifecycle (proposed process, no new service)

1. **Observe and propose:** a new model, protocol, agent harness,
   verifier or research method is recorded as a *candidate*, with an
   official release/source, supported interfaces, license/terms,
   data-egress rules and a specific gap it may close. Discovery alone
   changes nothing in the active composition.
2. **Classify and reuse first:** compare (a) no change, (b) improved
   prompt/Workflow/setting, (c) existing adapter or deterministic tool,
   (d) a small port implementation and (e) a new dependency/package.
   Prefer the smallest change that preserves System's ownership.
3. **Specify compatibility:** declare exact capabilities, input/output
   schema versions, Artifact/attempt mapping, credentials, model
   identity when observable, cancellation, timeout, quota/cost reporting,
   crash/reconnect and unknown-outcome handling. Pin the tested versions
   and list unsupported operations.
4. **Reproduce against frozen fixtures:** contract tests, a matched
   Development task and a matched Scientific Research task where
   relevant, adversarial false-pass and stale-evidence checks, real
   Host integration and interruption recovery. Different abilities
   warrant distinct qualification tracks, not an invented universal
   success number.
5. **Opt-in limited trial:** use a bounded capability/config path
   without replacing the established path; compare total cost,
   accepted output quality, operator attention, latency and failures.
   A downgrade in evidence quality or authority safety blocks
   promotion even if inference cost is lower.
6. **Adopt with a reversal path:** record the qualified provider/tool
   version, effective configuration, owner, fallback and stop conditions.
   Drain or settle in-flight Attempts as appropriate; preserve old Work,
   immutable Artifacts and readable records. Unknown Effects must be
   reconciled, never blindly replayed on the replacement.
7. **Retire only with evidence:** remove unused adapters or redundant
   scaffolding *after* dependent Work/records can still be read and
   supported users are migrated. Do not accumulate compatibility
   shims or duplicate registries indefinitely.

**Readiness is tested, not claimed:** time and code touched to add or
swap a Worker; whether unchanged Workflows, artifacts and Verdicts
remain valid; rollback success; operator minutes; escaped failures;
total maintenance burden. A new release can remain *unadopted*
when the baseline is already better. Existing storage compatibility
and [ADR-0044](../decisions/ADR-0044-build-for-a-smarter-model.md)
take precedence over reducing active code at any price. Follow
[plugin review gates](plugin-composition-principles.md#review-gate-for-proposed-implementation)
and accepted layer boundaries.

### Two first-class application tracks and their evidence

| | Software Development / Engineering | Scientific Research |
| --- | --- | --- |
| Outcomes | Applications, tools, services, workflows, pipelines, automations and reusable components | Answer, tested hypothesis or defensible finding with methods and limitations |
| Evidence subjects | Exact code/config/workflow revisions, dependencies, integration interfaces, deployment and execution traces as relevant | Pinned literature/database/dataset, protocol, code/environment and cited observations |
| Typical Workers/tools | Coding agents, platform tools, CI, integration runners, test suites and operational checks | Literature search, deterministic retrieval, local analysis, statistics, replication and specialist review |
| Verification | Required functional, integration, security, pipeline execution or operational checks on the *actual deliverable*, with evidence appropriate to its effects | Source integrity, method, controls, reproducibility and contrary evidence; conjecture differs from confirmed experiment |
| Failure examples | A green unit test but broken integration, non-running workflow, incorrect pipeline result or unauthorized deployment | Unsupported claim, data leakage, wrong cohort, irreproducible result or false discovery |
| Target metric | Accepted requested outcome per total cost and operator minute, not number of commits | Reproducible accepted finding per total cost and operator minute |

The shared Work controller does not decide scientific truth merely
because a citation check passed. Similarly, a green unit-test suite
does not prove an application runs, an integration works or a pipeline
produces correct output. A **System Workflow** (the admitted execution
spec) is different from a **workflow built as the user's deliverable**;
do not confuse the two or specialize the controller for either.
Promote methods by evidence appropriate to each outcome; keep the
generic control plane.

### Worked example: a better tool or model appears

A new CLI agent or scientific search tool is released. System records
its claim and interface as *untrusted external evidence*. A small,
authorized test Work compares it with the incumbent on pinned tasks.
If it improves quality or equal-quality cost, a qualified port/Workflow
change may be enabled by configuration for **new** admitted steps.
Already admitted Work keeps its pinned criteria and recorded
observations. If the new path fails, the operator can disable it,
reconcile any uncertain effects and use the old qualified adapter
without reconstructing the project from agent chat. This is the
desired workflow, not a currently implemented auto-upgrade pipeline.

## Cost-quality control loop

The design goal is **cost efficiency at equivalent outcome quality**,
not lowest unit model price:

1. **Define acceptance before running:** version the objective,
   source snapshot, DoD, forbidden effects, privacy requirements,
   error tolerance, review budget and reproducibility requirements.
2. **Qualify minimal execution:** prefer one step, a cheaper qualified
   tier or a deterministic local tool; use frontier reasoning,
   parallel fan-out and cross-provider review only when required.
3. **Record *two* costs:** incremental cash (API, hosting, electricity,
   marginal labor) and fully allocated total (subscriptions allocated
   transparently, hardware depreciation/opportunity cost, maintenance,
   operator review, retries, tool and verifier work). Report unknowns
   instead of setting them to zero.
4. **Compare on the same inputs:** baseline one Worker, optional
   homogeneous team, optional heterogeneous team, with or without
   Professor. Hold evidence criteria and human review protocol equal;
   record mismatched provider/tool access or computational budgets.
5. **Accept only evidence-backed outcomes:** verified software result
   or independently substantiated research finding; cite exact
   sources and methods, record rejection, disagreement, falsifying
   evidence and inconclusive cases. A plausible hypothesis is not
   experimental confirmation.
6. **Promote or revert:** keep a new route only when it meets the
   predefined non-inferiority quality gate and materially improves
   total cost or operator effort. Otherwise choose the simpler
   qualified path; *no new Work* is valid.

Useful measures: accepted outcomes per operator hour, total cost per
accepted outcome, false passes, repeated work, recovered evidence after
restart, wall-clock latency, maintenance effort and data-safety incidents.
If there are zero accepted outcomes, cost/accepted-outcome is undefined:
report totals and the zero denominator, not a fictitious low price.

**Stop immediately** for unauthorized effects, false acceptance,
credential/data leakage or violation of provider terms. Treat unknown
quota as unknown and subscription capacity as non-transferable. Existing
Mac/GPU/server resources may lower *incremental* expense but are not
free, not necessarily available to System and not automatically qualified.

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
