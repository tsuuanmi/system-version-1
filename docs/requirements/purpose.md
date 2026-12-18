---
type: requirement
status: active
reviewed: 2026-12-03
related: [architecture/control-plane]
---

# System Product Charter

## Identity

**System is the gate and the ledger for the work one operator delegates to AI Workers.**
The pinned Verifier determines acceptance of a stored report or merged
change. Workers execute; System retains the authorization, evidence and
records needed to continue. It is a DSH-hosted control plane, not an
agent loop ([ADR-0001](../decisions/ADR-0001-control-plane-on-dsh.md)).

**Tagline:** Work persists. Workers change. Humans govern.

**Product promise:** replace a caller, Worker, model or machine and still
resume or inspect the same Work, checked Artifact, policy and open questions.
Not every combination is qualified.

One operator can use several repositories and machines. A new machine
must be installable from a clone with one guide or script. Team support
waits for a second operator. The tests under “Success means” pin today's MVP.

## Mission

Turn plain-language Intents into evidenced outcomes with minimal operator
attention. One Work may span **Engineering** (systems, pipelines, workflows
and integrations), **Development** (applications, tools and software
products) and **Scientific Research** (questions and claims).

Caller Workflows and product repository checks turn evidence into a Batch
the operator can accept in one act. The Host never picks Items (ADR-0012).
Prioritize use and the [stable release gate](stability.md) over features
(philosophy 14). The [Vision](vision.md) is a draft.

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

**Intent drives the work. Evidence determines completion. Humans govern
exceptions.** Delegate outcomes, not tool commands. The operator controls
material risks. Versioned Intent planning, cross-project graphs, milestone
review and outcome-level evidence remain [future work](vision.md).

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

**P2 — Workflow generality.** Each kind of work needs a Verifier and a
durable Artifact or authorized delivery effect. Vary the Workflow, Role and
Verifier, not the controller, stored Work type or team structure
([GLOSSARY](../../GLOSSARY.md)).

- `develop` and `research` ship and define the frozen release scope.
- `engineering` needs a real use case and operational verification before
  it can ship as a third Workflow.
- A `research` citation check verifies quotations at their URLs, not the
  conclusions. An analysis runs as `develop` with repository checks that
  re-run it.

**P3 — Bounded autonomy.** Routine authorized work need not pause for
every command. Privileged or uncertain effects remain subject to explicit
policy and operator authority. One eligible Worker may handle a multi-step
Task; evidence, not capability labels, establishes competence.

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
11. **Stay changeable as it grows:** System 1 became hard to change as
    code and docs grew. At each milestone record active-core and docs size,
    justify or offset excess growth, and propose deletions and simplifications.
    Track the trend, not a gate (ADR-0015).
12. **Fast, accurate, testable feedback loops:** keep required checks within
    budget. Give every behavior a test that can fail. Fix flaky tests before
    adding features.
13. **Everything Is A Plugin (logical capabilities):** give each capability
    an independently testable, composable contract. Require measurable benefit
    before splitting a package, Cordis row or process. No second registry,
    controller, store or authority. ADR-0017 and ADR-0025 govern boundaries;
    the [principles](../architecture/plugin-composition-principles.md) are drafts.
14. **Use before expansion; stable is a measured product state:** freeze
    scope, use System and fix real blockers. Defer nonblocking features.
    Release when the [stable release gate](stability.md) passes for its
    declared Development and Research cases. Do not silently add Engineering.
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

MVP tests do not establish stability. The [stable release gate](stability.md)
qualifies Development and Research separately from the MVP, not Engineering.
A structured-Intent planner or graph is unnecessary unless real use reveals
a blocker.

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
