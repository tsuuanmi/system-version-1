---
type: requirement
status: active
reviewed: 2026-12-03
related: [architecture/control-plane]
---

# System Product Charter

## Identity

**System is the gate and the ledger for the work one operator delegates to AI Workers.**
A result (a change merged into a repository, or a stored report) is accepted
only by the Verifier pinned for it, and everything a new session or Worker
needs to carry on is a record. It is not an agent loop: Workers do the work,
each in the Role it fits.

**Tagline:** Work persists. Workers change. Humans govern.

**What sets System apart:** the evidence and authority for a result belong to
the Work, not to the agent session that produced it. Changing a caller,
Worker, model or execution machine should not change what was authorized,
which Artifact was checked or what remains unresolved. The test is whether a
replacement can continue or read back the same Work under the same evidence
and policy. This is the product promise, not a claim that every combination
has been qualified.

System works for one **operator** (GLOSSARY Operator) across several
repositories and possibly several machines. Other people or a team are a
non-goal until a second operator exists. Installing System on a new machine
(clone, then follow one guide or run one script) is a requirement, not a
nicety.

This is **the current product intent**; the criteria under "Success means" are pinned
by passing tests. System is a control plane hosted on DSH: the control-plane decision and selected DSH
host are recorded in [ADR-0001](../decisions/ADR-0001-control-plane-on-dsh.md).

## Mission

System turns the operator's Intents (what they want done, in plain prose)
into evidence-backed outcomes in three priority directions:
**Engineering, Development and Scientific Research**. Engineering
concerns operating systems, workflows, pipelines and integrations;
Development builds applications, tools and software products; Research
investigates questions and claims. They overlap in a single Work
control plane, with as little operator attention as possible. Durable Work, Artifacts
and Verdicts are how; P1 to P3 below are the constraints that hold while it
does so. The supply of Items is part of that attention: turning a product's
evidence into a Batch the operator accepts in one act is done by a caller's
Workflows and the product repository's checks, outside the Host (ADR-0012: the
Host never picks).

After the MVP the next aim is use, not more features (philosophy 14): the
[stable release gate](stability.md) says how a release earns the word
stable. Where the product goes after that is the
[draft Vision](vision.md), which describes no shipped capability.

## Headline measure

**Verified Items merged per operator act**, read from the Host's records and
repositories by `system work report`, not by hand. Verified Success Rate,
Recurring Failure Rate, Escaped Defect Rate, Cost per Verified Work and Time to
Verified Resolution are diagnostics. `work report --since` computes the headline
measure (`headline`): distinct Items merged, the operator acts in the range
(`parts`, and `operatorActs`, their sum) and their ratio (`itemsPerAct`, `no
acts` when there are none). An operator act is:

- an `intent@1` the operator settled (`settledBy: operator`, set by the MCP
  `intent_new` with `settledByOperator`, only when the
  operator said so in that session; an Intent without it is not counted);
- a `confirmation@1` the operator stored for an Artifact they confirmed, such as
  a dataset or a set of labels (MCP `artifact_confirm`);
- a release: a merge of `dev` into `main` seen in the repository (a first-parent
  merge of `main` that merges `dev`), for each repository the Host knows Items for,
  unless a caller made it under the delegation of [PLAN](../../PLAN.md) (merge
  commit with a `Released-By: caller` git trailer, or a listed merge commit such
  as #466, #469, #471, #478, #490 of 2026-11-26): it is reported apart as
  `releasesByCaller` and not counted; the delegation counts once, as its Intent;
- a human touch, as `summary.ts` counts them (human callers only).

Conversation with a caller session is not seen by System: only what the caller
records (the flag and the confirmation) is counted, so an unrecorded decision is
not an act. Say it was the operator's only when it was.

## Vision

A person delegates an **outcome**, not a sequence of tool commands. A change
of Provider or Worker does not lose a Work, its artifacts, history or
acceptance criteria, and each Role is held by the Provider that fits it.
The person retains control of material risks and decisions, instead of
becoming a bottleneck for routine operations.

**Intent drives the work. Evidence determines completion. Humans govern
exceptions.** The long-term form of this (versioned Intents, graphs of
Items and Works across projects, outcome-level evidence, review at
milestones) is the [draft Vision](vision.md), and is not implemented.

**Current boundary:** A Work pins its Workflow and verification criteria;
Attempts exchange immutable Artifact IDs. The [plan Workflow](../../packages/workflows/plan.yaml)
proposes `item@1` documents for a caller to submit after operator agreement.
`system status` derives readiness from `after` and `released`. Callers,
including the deterministic Scheduled session, select Items and submit Work
under [ADR-0012](../decisions/ADR-0012-host-carries-works-on-never-picks-items.md).
Cross-project planning and Intent-level acceptance are not implemented.

## Fundamental purposes

**P1 — Work continuity.** Work and essential artifacts outlive a Worker
session, process restart and provider change. A failed Worker must not erase
the identity of the task or force unsafe effect replay.

**P2 — Workflow generality.** The core stays the same; what differs with the
nature of the work is the Workflow, the Role and the Verifier. A kind of work
enters System when its result has a Verifier and a durable Artifact
or authorized delivery effect. **Engineering, Development and Scientific Research** are three
configurable Workflow directions, not separate controllers, stored
Work kinds or mandatory multi-agent teams
([GLOSSARY](../../GLOSSARY.md)). The currently implemented
configurations remain `develop` and `research`; `engineering`
is a **proposed third Workflow**, awaiting a real use case and
outcome-specific operational verification. The frozen stable-release
gate qualifies only existing Development/Research behaviors.
The `research` Workflows answer a question from cited sources: their
verifier checks that quotations are at their URLs, not that a claim
follows from them. An analysis is a `develop` Work in a repository whose
required checks re-run it.

**P3 — Bounded autonomy.** Authorized routine work advances without an
approval for every command; privileged or uncertain effects are subject to
explicit policy and operator authority. Autonomy is never permission to
evade policy. A single eligible Worker may perform a multi-step Task
without mandatory decomposition; whether it *can* deliver that outcome
is established by evidence, not declared capability labels.

## Philosophy

1. **Work-first, not agent-first:** work and its outcomes are the domain model;
   a change of Provider or Worker does not lose a Work, and each Role is held by the Provider that fits it.
2. **State outside Workers:** conversations may help execution, but canonical
   Work/Task state, immutable Artifact IDs and decisions remain under System control.
3. **Outcome over activity:** success means accepted, evidenced work, not a
   Worker declaring itself complete. Verification is a **capability contract**
   selected per workflow, not a fixed multi-agent review ritual. What is
   unproved is said to be unproved.
4. **Deterministic handoff, not deterministic generation:** Workers exchange
   immutable Artifact IDs; the controller replays recorded events and
   decisions. Model text may differ between attempts.
5. **Config-defined workflows:** Work/Task is primitive; multi-step workflow
   definitions and order live in independently versioned files, not engine code.
6. **Small active core, expansive optional ecosystem:** correctness-critical
   contracts are explicit; optional capabilities are enabled through DSH
   configuration and can remain installed but inactive.
7. **Reliability before feature breadth:** prioritize safe recovery, effects,
   authority and accounting over the number of services and plugins.
8. **Reuse standards and DSH before building:** DSH/Cordis is the chosen host
   and composition foundation. **Build less. Reuse more. Verify outcomes.
   Stay replaceable. Do not build the wheel.** Test a suitable existing
   AI system, tool, method or standard (git, JSON Schema, MCP, systemd)
   before writing a replacement; a new mechanism must explain why reuse
   was insufficient. Canonical System records stay evidence-backed and
   explainable.
9. **Complexity must earn its place:** every required module needs a measurable
   guarantee or use case. A small *active composition* is the target, not
   deleting code merely to reduce its directory size.
10. **Humans govern exceptions and high-stakes decisions:** automatic
   execution is bounded and explainable, not unconditionally autonomous.
11. **Stay changeable as it grows:** growth is expected; losing the ability
   to change is not. Over time, systems, docs and research swell, drift from
   their first intent and become hard to change (System 1 still runs, but
   its code and docs grew too large to change safely). System manages growth
   with measures it tests: the size of the active core and of the docs is
   recorded at every milestone, growth beyond the agreed budget is justified
   or paid for by removal (a trend, not a gate: ADR-0015), and every milestone ends with a pass that proposes
   deletions and simplifications.
12. **Fast, accurate, testable feedback loops:** a change is checked quickly
   and exactly enough to iterate many times. The required checks stay within
   their time budget, every behavior has a test that can fail, and a flaky
   test is a defect fixed before new features.
13. **Everything Is A Plugin (logical capabilities):** each independently
   meaningful capability has a contract that can be tested on its own
   and composes with the rest. A plugin need not be a package, a
   Cordis row or a process: splitting without a measured benefit makes
   the system less maintainable, and no capability gets a second
   registry, controller, store or authority. ADR-0017 and ADR-0025
   govern the concrete boundaries; the
   [draft principles](../architecture/plugin-composition-principles.md)
   elaborate.
14. **Use before expansion; stable is a measured product state:**
   real outcomes in the prioritized directions, and their revealed
   defects, come before new features. The existing stable-release
   qualification remains scoped to its declared Development and
   Research cases; Engineering is not silently added to that gate. A
   release scope is frozen, used and released when its declared gate
   passes; a feature without a real blocking use case belongs to a
   later version. The gate is the [stable release page](stability.md).
15. **Build for the best tools of tomorrow, using the best tools
   available today** (operator, 2026-12-18): **Build less. Reuse more.
   Verify outcomes. Stay replaceable. Do not build the wheel.** Never
   assume existing AI cannot solve a multi-step Task. Qualify the
   best available authorized end-to-end path first; do not force
   decomposition, and do not equate declared capabilities with
   demonstrated competence. Let users change providers without
   losing Work or evidence. Remove superseded orchestration scaffolding
   ([ADR-0044](../decisions/ADR-0044-build-for-a-smarter-model.md)).

## Success means

Each criterion names the test that pins it today (`file`: "test name").

- **Work continuity:** a Work survives a killed Host and a Workflow file edit;
  done steps never re-run. `packages/testing/smoke/work.test.ts`: "the pinned spec survives a
  Workflow file edit and a killed host; done steps never re-run".
- **Workers change without losing Work:** the controller and Workflow compiler name no domain,
  Worker or verifier; a retry hands a cancelled attempt's partial output on.
  `packages/work/tests/controller.test.ts`: "the controller and Workflow
  compiler name no domain, Worker or verifier"; "a cancel during an attempt
  keeps its partial output, and retry hands it on as previous".
- **Effect integrity:** an effect records intent before and outcome after; an
  unknown outcome is reconciled or held, never blindly retried.
  `packages/work/tests/effects.test.ts`: "a host lost after the remote applied
  the effect but before it was recorded: reconcile records it, nothing is
  applied again"; "an outcome reconciliation cannot establish holds the Work
  and applies nothing"; `packages/testing/smoke/publish-crash.test.ts`: all three crash points.
- **Authority:** an Approval is the Operator's, and a denial fails the Work. Built
  today, a person confirms it at a terminal, or through `system mcp` at the
  client's per-call prompt (`anthropic/requiresUserInteraction`,
  [ADR-0036](../decisions/ADR-0036-an-approval-may-come-through-system-mcp.md)).
  A form elicitation ([ADR-0039](../decisions/ADR-0039-an-approval-through-system-mcp-is-confirmed-by-a-form-elicitation.md))
  is accepted but not built: `packages/mcp/src` sends none. Whether a client
  shows the prompt is the client's (measured in
  [MCP clients](../operations/mcp-clients.md)); the Host serves the approval
  tools only to clients its `approval` policy lists.
  While the profile sets `approval.confirm: false`
  ([ADR-0045](../decisions/ADR-0045-approvals-through-mcp-may-skip-the-prompt.md)),
  the calling session decides under the Operator's standing delegation: that is
  a delegated Approval, not a per-call human confirmation. An agent or a pipe
  outside these channels cannot approve. Each Approval records its channel
  (`terminal`, or `mcp` with the client's name and version); the record does
  not show whether the prompt was on, so a delegated `mcp` Approval cannot be
  told apart from a confirmed one afterwards.
  `packages/testing/smoke/publish-approval.test.ts`: "marking the pull request ready waits for a
  human at a terminal; an agent or a pipe cannot approve";
  `packages/testing/smoke/authority.test.ts`: "mcpappr-4: ..." (prompted) and
  "mcpnoask-1: ..." (`approval.confirm` false, recorded with channel `mcp`).
  `packages/runtime-cli/tests/runtimes.test.ts`: "an attempt's git over ssh is refused by GIT_SSH_COMMAND, without a
  network" (a Guardrail against accident, not a sandbox: an agent that unsets the variable gets past it). Egress limits:
  not pinned.
- **Exact-subject verification:** a verdict about another subject, other
  criteria or without evidence is never a pass; a changed subject voids the old
  verdict. `packages/work/tests/controller.test.ts`: "a verdict about another
  subject, other criteria, or without stored evidence is an error, never a
  pass"; "retry --step after failed checks reruns the Worker and re-verifies the
  new subject; the old verdict never counts".
- **Two domains, one core:** Software Engineering and Research reach verified
  outcomes through the same controller, with a code-tree checker and a
  citation checker. `packages/testing/smoke/work.test.ts`: "a direct Task, Software Engineering
  and Research all succeed through one controller"; `packages/testing/smoke/verify.test.ts`:
  "Research: cited quotes found at their URLs pass, through the same
  controller".
- **Config-defined workflows:** invalid Workflows (duplicates, cycles, missing
  outputs, unavailable capabilities) are refused before any Worker runs, and
  the admitted spec is pinned. `packages/work/tests/workflow.test.ts`: "cycles
  are refused with their path"; "capabilities no enabled Worker or verifier
  provides are refused before any Worker runs"; `packages/testing/smoke/work.test.ts`: "an
  invalid Workflow is refused before any Worker runs, and no Work is created".
- **Artifact handoff:** an attempt keeps the Artifacts it reports and replay
  matches. `packages/work/tests/controller.test.ts`: "a succeeded attempt keeps
  the Artifacts it reports beside its outputs, and replay matches".
- **Optional plugins stay optional:** a disabled row is unavailable without
  breaking the rest. `packages/testing/smoke/web-worker-off.test.ts`: "the runtime-web row is off
  in the bundle". Disabling a plugin with in-flight work: not pinned.
- **Accounting and operator touches:** usage the Worker does not report is
  unknown, never zero; decisions, retries and cancels count as touches.
  `packages/work/tests/controller.test.ts`: "usage a Worker does not report is
  recorded as unavailable with a reason, never zero"; `packages/work/tests/summary.test.ts`:
  "human decisions, retries and cancels are touches; unknown usage is counted
  apart, never as zero". Comparing usage with an oracle: not pinned.

External reference targets R1–R5 are recorded in
RES-0001 (retired; [ledger](../governance/retired.md)); they are **not** shipped
System results or automatically adopted release thresholds.

## Stable release beyond MVP

The test-backed criteria above describe the **implemented MVP core**;
they do not by themselves establish a stable product for the two
currently qualified use cases (Development and Research), nor prove
the distinct Engineering direction. The [stable release gate](stability.md) is that
separate qualification. No structured-Intent planner or
graph expansion is required for the first stable release unless real
use shows it is a blocker.

## Explicit non-goals

- Training or creating a foundation model, a new agent loop, or a replacement
  for the DSH plugin manager.
- A proprietary replacement for every community plugin or model adapter.
- Treating token arbitrage, complex multi-agent debate, a full project
  board, or a rich dashboard as the reason System exists. Website Workers
  (`packages/runtime-web`, an optional Worker type, off by default) are not the product's purpose.
- Creating a new runtime service for every logical boundary.
- Claiming universality without an executed second domain.
- A planner inside the Host.
- A model that accepts a result.
- Owning a product's evaluation set, error budget or release.

## Product / implementation separation

Product purpose is independent of a particular Worker and workflow. Hosting
is **not** undecided: DSH/Cordis is selected for execution/plugin composition
([ADR-0001](../decisions/ADR-0001-control-plane-on-dsh.md)).
System-specific work contracts should not expose DSH-internal event types
at their public boundary where a narrow adapter will suffice. Additional
accepted decisions: [Workflow as configuration](../decisions/ADR-0002-work-primitive-configured-workflows.md)
and [artifact/verification contracts](../decisions/ADR-0003-artifact-ids-and-verification-contracts.md).
