---
type: requirement
status: draft
reviewed: 2026-12-15
related: [requirements/purpose, architecture/plugin-composition-principles, RES-0033, ADR-0002, ADR-0003, ADR-0012, ADR-0017, ADR-0020, ADR-0025]
---

# System vision: Intent to verified outcomes

**Future product direction, recorded 2026-12-03; not a claim of delivered
capabilities or a change to accepted ADRs.** The binding current MVP is
the [Product Charter](purpose.md). Supporting research is
[RES-0033](../research/RES-0033-intent-to-evidence-graph-vision.md),
[RES-0057](../research/RES-0057-verification-research.md)
and [RES-0032](../research/RES-0032-intent-artifact-status-ownership-alternatives.md).

> Intent drives the work. Evidence determines completion. Humans govern exceptions.

## Two primary applications and a stable stopping point

System is intended to be the operator's primary working system for
**Software Development** and **Scientific Research**. Both share one
durable Work/Artifact/Verifier control plane but use different
domain-specific acceptance evidence. Development must prove the
requested code behavior on the exact result; Scientific Research must
preserve question, sources or dataset provenance, method,
reproducibility where applicable, uncertainty and limitations.
Neither a green test nor a citation alone proves an entire outcome.

The long-term planner, structured Intent schema and multi-project graph
are **not** blockers for the initial stable release. The
[stable release gate](stability.md) sets a fixed,
usage-first gate following the completed MVP: use the supported
workflows, record actual results, repair demonstrated blockers,
release a pinned version, then iterate based on evidence.
Continuous architecture updates without real use are not progress.

A stronger model or new harness should replace an execution detail without
rewriting the Work, its acceptance criteria or its effect history. Evaluate
each candidate behind an existing seam: run matched work against the old
path, measure accepted results, operator time and recovery, and retain the
old path until the new one has evidence and a reversal plan. Prefer a
standard or reusable tool only where it reduces maintained code or operator
work without weakening the recorded proof. See
[ADR-0044](../decisions/ADR-0044-build-for-a-smarter-model.md).

## Desired experience

The user delegates an **outcome**, not a list of shell commands or a
queue of prompts. The user can name the objective, constraints, acceptable
risks and what would demonstrate success. System makes work progress
without requiring the person to monitor each Worker, but provides
explanations, proof and control at milestones, material changes and
exceptional decisions.

As the number of repositories and simultaneous Intents grows, System
should be able to answer at any moment: what objective is being served,
which dependent parts are still needed, what can run independently, which
outcomes are proved, what evidence is missing, why a Work is waiting and
what decision—if any—requires the operator.

**Not a black box:** every output and code change is attributable to
Intent, approved plan revision, Item, Work, Attempt, Artifact, check and
effect. An apparently green progress number is never a substitute for
verifiable evidence or the remaining unknowns.

## Future lifecycle: from Intent to evidence

1. **Capture and version.** Store an Intent with a stable logical ID,
   schema version, immutable revision, outcome, constraints, exclusions,
   authorized scope, projects and explicit acceptance obligations.
   Human-readable Markdown is a rendered view; machine-readable JSON is
   a candidate format, not a migration decision.
2. **Clarify without silently changing scope.** A planning capability can
   detect ambiguous goals, ask for necessary decisions, propose possible
   outcomes and acceptance oracles; it cannot itself expand authority or
   weaken a user-approved Definition of Done.
3. **Decompose and explain.** A proposed plan links Intent outcomes to
   milestones and smaller Items, each with ownership, inputs, expected
   Artifacts, required evidence, cost/risk bounds and dependencies.
4. **Validate a graph.** The coordination boundary checks cycles, missing
   dependencies, capability availability, resource constraints, impossible
   joins, authority and acceptance coverage before admitting planned Work.
5. **Coordinate autonomously.** Ready independent parts run concurrently
   within quotas and repository-conflict policy. Dependent parts wait on
   **verified prerequisites**, with durable reasons and deterministic
   wakeup after a restart; model processes need not remain awake while
   waiting.
6. **Execute through composable capabilities.** An admitted Work uses the
   existing generic controller and versioned Workflow, resolves Workers
   and verifiers through contracts, records Attempts, and exchanges immutable
   Artifact IDs, not copied chat context.
7. **Prove and repair.** Verification checks exact subjects and pinned
   criteria, plus whether the set of criteria adequately represents the
   original Intent. Failures may trigger bounded authorized repair; absent,
   inconclusive or stale evidence must never become an automatic pass.
8. **Report milestones and deliver.** Show achieved outcomes and citations
   to proof, open gaps, failures, changed files, cost/quality metrics and
   the next needed human action. Close an Intent only when the agreed
   outcome-level acceptance conditions and delivery effects are satisfied.

A Work may finish without an Item or milestone being accepted, and every
Work in a plan may finish without the original Intent being **proved**.

## Three separate types of graph

- **Decomposition graph:** Intent, milestones, Items, discovered work,
  source relationships and approved plan revisions.
- **Execution graph:** inter-Item/Work blocking dependencies plus each
  admitted Work's already implemented Workflow DAG. Parallelism is
  conditional on capability and isolation—not simply lack of a drawn edge.
- **Evidence graph:** outcome-level criteria linked to exact Artifact,
  verifier version, check evidence, verdict and published result. Changing
  an Artifact or criteria revision invalidates outdated proof.

One system can expose all three without duplicating their authoritative
stores. Structured graph nodes and human-facing progress are projections
over versioned, recorded facts until a separate ownership decision is made.

## Everything Is A Plugin: design philosophy

System should be a **composable system of independently testable
capabilities**: planning, execution, verification, effects and views
can change or be switched off without rewriting the rest, while Work,
Artifact, Verifier and approval authority stay with System. A plugin is
a replaceable capability boundary, not necessarily a new package, DSH
row or process. The contracts, test levels and review gate are in the
[plugin composition principles](../architecture/plugin-composition-principles.md).

## Human oversight at the right granularity

The routine path should advance with no approval at every step. The
operator reviews meaningful milestones and exceptions: changed Intent
scope, insufficient acceptance oracle, irreversible effects, cross-project
privilege, uncertain publication, failed verification after bounded
retries, or risk beyond prior authorization.

The **system can identify missing proof** without claiming to know every
truth. When an outcome is subjective or cannot be objectively proved,
report the limitation and request the specific decision from a human
who holds that authority. Do not disguise a probabilistic model
judgment as a deterministic verification pass.

## Outcomes and metrics, not activity theater

The current measure is verified Items merged per operator act; keep it
until evidence supports a change. Additional future *candidate* measures
include accepted milestone/Intent outcomes per operator decision,
outcome acceptance coverage, unproved/inconclusive/stale criteria,
escaped defects, recurring failures, time to verified resolution, Work
recovery fidelity, known cost per accepted outcome and time a person
must spend understanding or correcting the system.

Report denominators, exact evidence and unknown values. Counting
Workers, commits or generated tokens is not proof of progress.
Never display percentage of completed tasks as a verified percentage of
the requested goal.

## Present boundaries and future decisions

System currently stores an immutable intent@1 Artifact with title,
Markdown body, supersedes and operator settlement fields. It also has
a content-addressed Work/Artifact ledger, a per-Work Workflow DAG,
registered verifier capabilities and a deterministic Scheduled caller.
Two pieces of the lifecycle above exist in a small form: the `plan`
Workflow proposes Item lines from an Intent for a caller to submit, and
an Item line names the Items it waits for with `(after:)` and
`(released:)`, from which `system status` derives Ready and Blocked.
It **does not** yet have a schema-first Intent v2, a planner that admits
Work, dependencies across repositories, a wake-up of dependent Items or
an outcome-wide verifier.

The accepted [ADR-0012](../decisions/ADR-0012-host-carries-works-on-never-picks-items.md)
says the Host resumes already admitted Work but never selects Items;
callers do. The accepted
[ADR-0020](../decisions/ADR-0020-the-scheduled-session-is-a-deterministic-caller.md)
specifies a deterministic model-free scheduled caller. A future optional
planning capability can produce proposals to an authorized caller without
moving admission authority into an LLM or the Host. Any change to that
boundary requires an explicit operator-reviewed ADR.

**No component replacement is implied by this vision.** Learn from
Beads, Gas City, Zeroshot, Paperclip and other active projects, then
compare native improvement, small new capability, standard reuse and
no change. A dependency or new runtime must earn its place through
contract tests, measured benefit and rollback.

## What comes first

This page sets no implementation order. The next step is research, in
[RES-0057](../research/RES-0057-verification-research.md)
(what a pass proves today, and the first experiment); the later ideas
are in [RES-0033](../research/RES-0033-intent-to-evidence-graph-vision.md).
None of it may delay the usage-based [stable release gate](stability.md).

## Any client, any Machine, any Account (direction, 2026-12-15)

The operator works from whichever device is at hand, through a client
that speaks MCP to `system mcp` or through the `system` CLI. Four things
change independently, and none stands for another: the **client** a
[caller](../../GLOSSARY.md) runs in (it starts and observes Work and holds
no Work state), the **Machine** a step runs on, the **Account** (and so
the Provider) whose quota a Worker uses, and the **repository** whose
Items and checks a Work serves. A Work, its Artifacts and its Verdicts
outlive a change of any of them: P1 of the Charter, extended from
Workers to clients and Machines.

**Agnostic** means the record and the acceptance stay the same when one
of the four changes, not that every Runtime can do the same things. A
step goes to an Account whose Runtime declares the Abilities and Role it
needs, an Account's unknown quota stays unknown, and every Account is
used within its Provider's terms.

**No new user interface.** The caller's client is the interface. System
adds none, and no client or third-party workspace keeps a second Work
ledger. What each client supports (MCP Tasks, form elicitation, the
per-call prompt) is measured in [MCP clients](../operations/mcp-clients.md);
that a client supports form elicitation does not mean System uses it
(ADR-0039 is accepted, not built).

**Build the core, reuse the rest.** What System owns, and what it takes
from DSH/Cordis, Runtimes and outside tools, is in the
[control plane](../architecture/control-plane.md#core-concepts-and-who-owns-them).
An outside tool comes in behind those contracts only after a real use
shows the need.

Today a Host owns every Work it runs ([ADR-0007](../decisions/ADR-0007-one-long-lived-host.md))
and may run a web Account's browser on another Machine
([ADR-0040](../decisions/ADR-0040-a-step-may-run-on-another-machine-over-ssh.md)).
CLI attempts and checks on another Machine, dependencies across
repositories and Intent-level acceptance are not built, and a caller
still picks every Item ([ADR-0012](../decisions/ADR-0012-host-carries-works-on-never-picks-items.md)).
