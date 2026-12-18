---
type: requirement
status: draft
reviewed: 2026-12-18
related: [requirements/purpose, architecture/plugin-composition-principles, RES-0033, ADR-0002, ADR-0003, ADR-0012, ADR-0017, ADR-0020, ADR-0025]
---

# System vision: Intent to verified outcomes

**Draft · 2026-12-03.** The [Product Charter](purpose.md) and accepted
ADRs still govern. This direction does not describe shipped features.
Evidence: [RES-0033](../research/RES-0033-intent-to-evidence-graph-vision.md),
[RES-0057](../research/RES-0057-verification-research.md),
[RES-0032](../research/RES-0032-intent-artifact-status-ownership-alternatives.md).

> Intent drives the work. Evidence determines completion. Humans govern exceptions.

## Three priorities, one adaptable System

> **Build for the best tools of tomorrow, using the best tools available today.**

**Build less. Reuse more. Verify outcomes. Stay replaceable. Do not build the wheel.**

One Intent can span three priorities. Choose acceptance by what must be
proved, not which Worker wrote code.

| Priority | Examples | Evidence |
|---|---|---|
| Engineering | Integrate and operate systems, infrastructure, automation and data/ML pipelines | End-to-end function, data correctness and applicable reliability, performance, security and operations checks |
| Development | Build applications, services, tools, APIs, libraries and features | Requested behavior, integration, tests, packaging and delivery on the exact subject |
| Scientific Research | Investigate a question or hypothesis | Traceable sources or datasets, reproducible methods, uncertainty, contrary evidence and appropriate independent scrutiny |

Try the best authorized end-to-end path first. Build only for demonstrated
gaps and remove obsolete scaffolding ([ADR-0044](../decisions/ADR-0044-build-for-a-smarter-model.md),
[reuse-first architecture](../architecture/reuse-first-architecture.md)).

## Three configurable Workflows; one controller

`develop` and `research` ship today. `engineering` is proposed. These
are configurations, not stored Work types or separate engines.

One Worker may solve a multi-step Task. Require neither a Professor nor
a team. Declared capabilities determine eligibility, not competence;
compare accepted results on whole tasks. A new model or harness should
preserve Work, criteria and Effect history. Measure cost and recovery
against the best existing route and retain rollback
([ADR-0044](../decisions/ADR-0044-build-for-a-smarter-model.md)).

The [stable release gate](stability.md) comes first: use supported Workflows,
record results, fix proven blockers and release a pinned version. Don't wait
for a planner, structured Intent schema or cross-project graph.

## Desired experience

For each Intent, show the objective, dependencies, parallel work, proof,
gaps, blockers and any decision the operator must make. Trace every result
through its approved plan revision, Item, Work, Attempt, Artifact, check
and effect.

## The moat to earn: reliable delegation over days

**Hypothesis:** the operator can leave and return to a product and its
evidence without reconstructing conversations. More agents, quota or
unattended hours do not establish that advantage.

- **Before leaving:** agree on the objective, acceptance examples, risk,
  authorized effects and recovery budget. System proposes a plan. Ask only
  when the answer changes scope, authority, cost or acceptance.
- **While away:** test and repair within bounds. Use prior evidence to avoid
  disproved ideas. Stop at limits. After interruption, reopen the same Work;
  never blindly repeat an uncertain effect or invent missing proof.
- **On return:** show the deliverable, exact Artifact/Verdict pairs, unmet
  criteria, who is waiting for whom and the next decision, if any.

## Future lifecycle: from Intent to evidence

1. **Version the Intent.** Record stable ID, schema version, immutable
   revision, outcome, constraints, exclusions, scope, projects and acceptance
   obligations. Render Markdown; JSON is a candidate, not a migration decision.
2. **Clarify.** Propose answers and acceptance checks. A planner cannot
   expand authority or weaken an approved Definition of Done.
3. **Plan.** Link outcomes to milestones and Items with owners, inputs,
   expected Artifacts, evidence, cost and risk bounds, and dependencies.
4. **Validate before admission.** Check cycles, missing dependencies,
   impossible joins, available capabilities, resources, authority and
   acceptance coverage.
5. **Coordinate.** Run independent parts within quota and repository conflict
   rules. Record why dependent parts wait. Resume deterministically from
   **verified prerequisites** after restart, without keeping models awake.
6. **Execute.** Use the existing controller, versioned Workflow, Worker and
   verifier contracts. Record Attempts and exchange immutable Artifact IDs,
   not chat context.
7. **Verify and repair.** Check exact subjects against pinned criteria and
   check the criteria against the Intent. Bound authorized repairs. Missing,
   inconclusive or stale evidence cannot pass automatically.
8. **Deliver.** Report proof, gaps, failures, changed files, cost, quality and
   any human action. Close only after outcome acceptance and delivery effects.

Completed Work alone proves neither Item acceptance nor Intent satisfaction.

## Research machine direction: a Professor role with heterogeneous Workers

**Proposed for Scientific Research and Software Development.** Learn from
Anthropic's [episode 2 (2026-12-11)](https://www.anthropic.com/podcast/what-could-ai-help-us-discover)
and [episode 3 (2026-12-17)](https://www.anthropic.com/podcast/the-latest-from-our-biology-team).
Unlike the reported Claude-only deployment, allow authorized Workers to
differ in model, runtime, tools, Account and Machine. Diversity offers
options, not evidence of better research.

### What the sources actually support

| Evidence | Reported Anthropic behavior | What is *not* established |
| --- | --- | --- |
| [Episode 2, transcript](https://www.anthropic.com/podcast/what-could-ai-help-us-discover) | A scientist defines a high-level mission; a coordinator manages the project; a **Professor** decides how to structure and split the problem and spawns many grad-student-style agents. Agents use databases, literature, web and code, exchange warnings about broken tools, escalate important choices, and rank reports for human review. | No public implementation contract for the Professor, model choice, context format, routing algorithm, authority, recovery, or exact coordinator/Professor boundary. |
| [Episode 3, transcript](https://www.anthropic.com/podcast/the-latest-from-our-biology-team) | The team broadened from directed missions to continuous exploratory search; additional agents criticize and filter leads; humans challenge claims and sometimes consult external experts before calling them conjectures. | Continuous operation, discovery yield, and independent verification are not automatically transferable to System; a conjecture is not a validated discovery. |
| [Claude Conjectures announcement, 2026-12-17](https://www.anthropic.com/conjectures) and [earlier enzyme finding](https://www.anthropic.com/research/claude-discovers-novel-enzyme-system) | Thousands of agents analyzed public data, several hundred curated conjectures were shared from tens of thousands of candidates; the earlier enzyme search involved about 950 agents over 21 hours. | Agent count, generated reports and model-rated significance are not verified outcomes or a cost-effectiveness baseline. |

**Professor is an optional research-strategy role**, not a new service,
package or authority. The Claude Projects coordinator talks with the
operator, selects Items and submits authorized Work. A Professor proposes
a plan. That proposal cannot select Items, widen scope, admit Work or
publish effects. One Worker can change roles across Attempts; compatible
runtimes can share a role.

### Proposed end-to-end research loop

1. **Scope.** Pin the Intent revision, research boundary, allowed data,
   effects, time, cost and required evidence with the operator or caller.
2. **Propose.** A Professor-capable Worker returns a plan Artifact: questions,
   hypotheses, methods, capabilities, dependencies, expected evidence,
   negative controls and stop or escalation conditions. It needs admission.
3. **Investigate.** The caller submits bounded Work through existing Workflows.
   The Host selects eligible Workers by capability and permission. Qualify
   Machine placement, quota awareness and remote execution separately;
   this does not imply fleet scheduling.
4. **Exchange evidence.** Each Attempt records the source or dataset revision,
   method, tool version, permitted Worker/Runtime/Account identity, result,
   uncertainty, failures and useful warnings in retrievable, privacy-safe
   Artifacts. Private reasoning and transient chat are not evidence.
5. **Challenge and replicate.** A separate reviewer or Verifier checks
   novelty, confounders, contrary evidence, stale sources and reproducibility
   against pinned inputs. Record shared tools, data and assumptions. Different
   providers do not ensure independence; model scores alone cannot pass.
6. **Prioritize.** For each lead, report evidence strength, importance if true,
   next falsifying test and cost. Candidate, challenged, supported,
   inconclusive and externally validated describe research, not new stored
   enums or Verdicts. The caller decides on follow-ups. Changes to authority
   or effects require human approval.
7. **Recover and deliver.** Resume from Work and immutable Artifacts after
   interruption. Distinguish lost Attempts from recorded evidence. Show the
   claim, provenance, counterevidence, Verdict and remaining decision.

Measure verified discoveries per operator minute within budget. Narrowing
scope, asking one material question or recommending **no Work** can be the
best use of a Professor.

### Follow-up research PR, separately scoped

Before implementation, a research-only PR should use both episodes and the
two announcements above to:

- Map each reported behavior to a package and code-backed assessment:
  **Implemented / Tested / Real Host / Gap**.
- Compare a coordinator plus Professor, one agent doing both and no Professor.
  Trace plan ownership, Item selection, Work admission and escalation.
- Test whether current Worker/Runtime contracts fit research, coding,
  retrieval, criticism and local compute. Account for data locality, access,
  provider limits, cost, concurrency and recovery.
- Define a read-only trial with frozen Artifacts, independent criticism,
  interruption and matched homogeneous versus heterogeneous Worker runs.
  Compare verified useful findings, false positives, repeatability,
  operator minutes and cost.
- Choose reuse, Workflow/role refinement, a justified narrow extension or
  no change. Preserve ADRs unless the operator reviews a change.

This neither expands the CI pilot nor authorizes background exploration,
another orchestrator, scheduler or ledger, switching outside provider terms,
automatic Item selection or unattended effects.

## Stand on the shoulders of giants: reuse first, earn the economics

Reuse Claude Projects, MCP, DSH/Cordis, existing runtimes, deterministic
tools and qualified compute. System owns continuity, authority, Artifact
provenance, verification, effects and recovery.

At equal accepted quality and safety, target **lower total cost per
reproducible, accepted outcome**. Include inference, tools, subscriptions,
hardware, power, retries, maintenance and operator time. Cheap tokens and
spare quota prove nothing about savings. Anthropic's internal unit cost is
not public.

The [reuse-first architecture map](../architecture/reuse-first-architecture.md)
covers component ownership, Worker qualification, Professor comparisons
and cost/quality gates. This draft does not authorize a benchmark.

## Proactive discovery: choose the next useful question

The [Scheduled session](../operations/scheduled-session.md) deterministically
selects eligible Ready Items or runs a supplied question. Keep it model-free.
An authorized caller proposes and submits new Work; the Host handles admitted
Work ([boundaries](#present-boundaries-and-future-decisions)).

Borrow search, criticism and confirmation from
[episode 2](https://www.anthropic.com/podcast/what-could-ai-help-us-discover),
[episode 3](https://www.anthropic.com/podcast/the-latest-from-our-biology-team)
and [Claude Conjectures](https://www.anthropic.com/conjectures), not their
scale or tools. See the [research loop](#research-machine-direction-a-professor-role-with-heterogeneous-workers).

1. Review one active Intent, recent Work, Artifacts, Verdicts and rejected
   leads. Count repeated hypotheses once unless new evidence matters.
2. Return **no worthwhile action** or one question: the observation, why it
   matters now, missing proof, disconfirming check and expected cost.
3. Have an independent reviewer challenge it on frozen inputs. Record tests,
   source IDs or revisions, contrary evidence and null or inconclusive results.

The operator can preauthorize bounded, read-only investigation.
Use existing caller and approval rules for Ready Items, priority changes and
effects. Unknown capacity is not spare. Stop at scope or budget limits.
No new package, scheduler, ledger or meta-agent.

### First experiment: one 7-day CI pilot

[RES-0056](../research/RES-0056-scheduled-research-findings.md) is the
local warning: an early batch of 14 static-question reports yielded one
Item; the next 15 evidence-driven or comparison reports yielded none.
That is a historical sample, not today's baseline. Use it as a reason to
measure decision value, not report volume.

**Intent:** find ways to reduce time from revision ready for review to
verifiable CI evidence without weakening checks. Use authorized System
PRs, GitHub Actions metadata and existing Work evidence only. No changes
to code, workflows, CI, branches or approval settings. No new permission
or account. Compare a proactive caller against the normal review process
using paired daily evidence snapshots, the same model and equal review
budgets where possible; record any mismatch. Cap each arm at one
investigation per day and one independent review of its finding. A
decision not to investigate costs no extra Work and stays in the
denominator. Do not spend unused capacity merely to equalize usage.

| Question | What to record |
| --- | --- |
| Did we find something new and useful? | Distinct findings that reproduce from the pinned input and change a named engineering decision; report the rejected and inconclusive counts too. |
| Did we take work off the operator? | Active review and coordination minutes, intervention count, and accepted findings per operator hour when defined; also report raw counts and model/compute use. |
| Can the operator safely step away? | In an authorized disposable fixture, return with a fresh client after an interruption; recover the same Work and correctly identify its current result or blocker, without resubmitting or treating stale proof as current. |

A useful first signal is at least two accepted findings the baseline
missed without higher operator time, a successful recovery rehearsal, and
no scope violation or false pass. If the two arms produce no measurable
advantage, dependencies are unavailable, or the sample is inconclusive,
report that rather than ship automation. Any scope violation or false
acceptance stops the pilot. This is a proposed screening rule, not a
statistical conclusion or authorization to run the pilot.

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

The [Charter](purpose.md#vision) describes the current Work and Item boundary.
The immutable `intent@1` Artifact records a title, Markdown body, supersession
and settlement. A schema-first Intent v2, admission by a planner,
cross-repository dependencies, automatic wake-up of dependent Items and an
outcome-wide verifier remain proposals.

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

The proposed CI pilot tests proactive work selection before any new
capability is built. It does not replace the verifier experiments in
[RES-0057](../research/RES-0057-verification-research.md) or commit to the
later ideas in [RES-0033](../research/RES-0033-intent-to-evidence-graph-vision.md).
None of it may delay the usage-based [stable release gate](stability.md).

## Any client, any Machine, any Account (direction, 2026-12-15)

Four choices vary independently. Preserve Work, Artifacts and Verdicts across
changes (Charter P1); do not assume equal Runtime capabilities.

- **Client:** the [caller](../../GLOSSARY.md) submits and observes Work over
  `system mcp` or the CLI. No new interface or second Work ledger.
  [MCP client support](../operations/mcp-clients.md) is not System
  implementation: form elicitation (ADR-0039) is accepted, not built.
- **Machine:** where the step runs. One Host owns each Work
  ([ADR-0007](../decisions/ADR-0007-one-long-lived-host.md)). A browser may run
  remotely ([ADR-0040](../decisions/ADR-0040-a-step-may-run-on-another-machine-over-ssh.md));
  remote CLI Attempts and checks are not built.
- **Account:** whose Provider quota is used. Require the Runtime's declared
  Abilities and Role, honor terms and keep unknown quota unknown.
- **Repository:** which Items and checks apply. Callers select Items
  ([ADR-0012](../decisions/ADR-0012-host-carries-works-on-never-picks-items.md)).
  Cross-repository dependencies and Intent-level acceptance are not built.

Use the [control-plane contracts](../architecture/control-plane.md#core-concepts-and-who-owns-them)
for external tools only after real use demonstrates the need.
