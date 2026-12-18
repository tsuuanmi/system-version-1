---
type: requirement
status: draft
reviewed: 2026-12-18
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

## Product thesis: two priorities, technology-agnostic outcomes

> **Build for the best tools of tomorrow, using the best tools available today.**

**Purpose.** Turn bounded Intents into accepted **Software Development**
(applications, tools, workflows, pipelines and automations) and
**Scientific Research** (traceable, reproducible findings) outcomes
with less attention and total cost. These are primary directions,
**not hard-coded domains** of the Work engine. This elaborates the
[active Charter](purpose.md), not P1-P3.

**Vision.** A durable AI work system that incorporates or replaces
models, tools, methods and environments as they improve, without
losing Work, proof or authority. An outcome is not defined by whether
it produces source code: each deliverable needs its own acceptance.

**No capability-deficit premise.** Never justify System by asserting
that Claude, ChatGPT, other agents or future models *cannot* do
something. First test the best available authorized tool end-to-end;
reuse it when sufficient. Build only for measured gaps in continuity,
evidence, authorization, interoperability, cost or reliability.
Remove workaround scaffolding when better AI makes it unnecessary.
See [ADR-0044](../decisions/ADR-0044-build-for-a-smarter-model.md).

**Moat to earn.** Reliable delegation across interruptions, inspectable
evidence-backed outcomes, low-friction replacement of capabilities,
and equal-quality results at lower measured total cost/operator effort.
More agents, frameworks or features are not themselves a moat.

**Philosophy.** Own Intent/Work/evidence/authority; reuse the rest.
Prefer the simplest qualified path and preserve rollback. Let better
AI make System *simpler*, not perpetually more complicated. See the
[replaceability contract](../architecture/reuse-first-architecture.md#evolution-without-lock-in-a-replaceability-contract).
The stable-release gate takes priority over speculative integration.

## Two primary applications and a stable stopping point

System prioritizes **Software Development** and **Scientific
Research** without hard-coding either into its shared
Work/Artifact/Verifier control plane. Development encompasses
applications, tools, services, workflows, pipelines and automations;
proof may include tests, integration behavior, deployment checks or
operational evidence on the exact deliverable. Scientific Research
preserves questions, sources/data provenance, method, reproducibility,
uncertainty and limitations. Neither a green test nor a citation alone
proves an entire outcome.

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

## The moat to earn: reliable delegation over days

The operator should be able to give System an idea, agree on the outcome and
boundaries where needed, and step away. When they return, they should be
reviewing the product and its evidence, not reconstructing the project from
chat transcripts. A round of clarification is useful only if its answer
materially changes the objective, authority, cost or acceptance.

The moat is not more agents, more quota or unattended time. It is the
ability to keep an Intent moving through interruptions, then show exactly
what was delivered, what proves it, what is still uncertain and what
decision, if any, belongs to the operator. The Work history should make
each subsequent decision better: avoid repeating disproved ideas, inspect
where the evidence is weak, and spend the next Attempt where it can change
the outcome. This is a product hypothesis, not a demonstrated advantage.

A long-running project should have a reliable return path:

- **Before leaving:** agree on the objective, acceptance examples,
  permitted effects and recovery budget. System proposes the plan;
  the operator decides only what cannot be safely delegated.
- **While away:** Work can proceed independently, test and repair within
  scope, or stop when a limit is reached. After a disconnect or restart,
  re-open the same Work from its recorded state; do not treat an unknown
  external effect as a reason to repeat it or invent missing evidence.
- **On return:** show the deliverable first, then exact Artifact/Verdict
  pairs, unmet criteria, why anything is waiting, and the one decision
  needed next. A completed plan or green check list is not proof that the
  Intent was satisfied.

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

## Research machine direction: a Professor role with heterogeneous Workers

**Product target, not a claim that it runs today.** Learn the scientific
research loop described in Anthropic's
[Inside Anthropic episode 2 (2026-12-11)](https://www.anthropic.com/podcast/what-could-ai-help-us-discover)
and [episode 3 (2026-12-17)](https://www.anthropic.com/podcast/the-latest-from-our-biology-team),
while distinguishing reported behavior from an unpublished implementation.
The target is a reusable discovery system for both Scientific Research and
Software Development: a human supplies a bounded mission, an agent proposes
a strategy, specialized workers investigate in parallel, critical reviewers
challenge claims, and the human accepts or redirects the evidence-backed
outcome. **Unlike the reported Claude-only biology deployment, System should
support heterogeneous, authorized Workers** whose models, runtimes, tools,
Accounts and Machines can differ. Diversity is a capability and resilience
option, not proof that mixing models improves research.

### What the sources actually support

| Evidence | Reported Anthropic behavior | What is *not* established |
| --- | --- | --- |
| [Episode 2, transcript](https://www.anthropic.com/podcast/what-could-ai-help-us-discover) | A scientist defines a high-level mission; a coordinator manages the project; a **Professor** decides how to structure and split the problem and spawns many grad-student-style agents. Agents use databases, literature, web and code, exchange warnings about broken tools, escalate important choices, and rank reports for human review. | No public implementation contract for the Professor, model choice, context format, routing algorithm, authority, recovery, or exact coordinator/Professor boundary. |
| [Episode 3, transcript](https://www.anthropic.com/podcast/the-latest-from-our-biology-team) | The team broadened from directed missions to continuous exploratory search; additional agents criticize and filter leads; humans challenge claims and sometimes consult external experts before calling them conjectures. | Continuous operation, discovery yield, and independent verification are not automatically transferable to System; a conjecture is not a validated discovery. |
| [Claude Conjectures announcement, 2026-12-17](https://www.anthropic.com/conjectures) and [earlier enzyme finding](https://www.anthropic.com/research/claude-discovers-novel-enzyme-system) | Thousands of agents analyzed public data, several hundred curated conjectures were shared from tens of thousands of candidates; the earlier enzyme search involved about 950 agents over 21 hours. | Agent count, generated reports and model-rated significance are not verified outcomes or a cost-effectiveness baseline. |

The Professor is best modeled as a **logical research-strategy role**,
not a new authority-owning meta-agent, mandatory model, package or service.
It is distinct from the operator's Claude Projects coordinator: the client
coordinator converses with the operator, holds the caller's selection
responsibility, and submits authorized Work; a Professor-capable Worker
*proposes* the question decomposition, evidence plan, tool needs,
dependency structure, stopping conditions and disconfirming checks. A
single Worker can fill different roles in separate Attempts, and the same
role may use different compatible runtimes. A proposed plan or follow-up
is evidence to review, **not** permission to select Ready Items, widen
scope, admit Work, or publish effects.

### Proposed end-to-end research loop

1. **Mission:** the operator/caller fixes the Intent revision, research
   boundary, allowed data, permitted effects, cost/time budget and
   evidence needed for acceptance.
2. **Professor proposal:** from those pinned inputs, an authorized Worker
   emits an inspectable *plan proposal Artifact* with questions,
   hypotheses, decomposition, method, capabilities, dependencies, expected
   evidence, negative controls and stop/escalate conditions. A plan is
   provisional until admitted through existing caller/Host boundaries.
3. **Heterogeneous investigation:** the caller admits bounded Work via
   existing Workflows. The Host selects eligible, configured Workers
   according to declared capabilities and effective permissions; Claude
   Code, Codex, supported website Workers or future local/remote runtimes
   can contribute without pretending their Abilities are identical.
   Machine placement, quota awareness and remote execution must be
   qualified separately; no fleet scheduling is claimed.
4. **Durable exchange:** each Attempt publishes retrievable Artifact
   evidence: source/dataset revision, query or method, tool/code version,
   worker/runtime/account identity where permitted, result, uncertainty,
   and failures. Workers may *suggest* discoveries and useful warnings for
   other workers; transient chat or private reasoning is not the record.
   Share privacy-safe, verifiable observations rather than opaque summaries.
5. **Criticism and replication:** a separate reviewer/Verifier challenges
   novelty, confounders, contrary evidence, stale sources and reproducibility
   against pinned input. Different providers may reduce correlated errors
   but **do not guarantee independence**; record shared tools, data and
   assumptions. A model's score alone never establishes a pass.
6. **Triage and continuation:** return a small set of findings with
   evidence strength, importance *if true*, next falsifying test, expected
   cost and clear state (candidate, challenged, supported, inconclusive or
   externally validated as applicable). These are descriptive research
   stages, **not** new stored System enums or changed Verdict semantics.
   The caller decides whether to propose another Item; human approval
   remains required where authority or effects change.
7. **Recovery and delivery:** after a crash, retry or client switch,
   resume from the Work ledger and immutable Artifacts, distinguishing
   captured evidence from lost/unknown attempts. Never promote an
   undocumented partial to proof, re-run an ambiguous external effect
   blindly or count a finished Work as a proved Intent. Deliver the
   claim, provenance, counterevidence, Verdict and remaining decision.

The purpose is **high-quality verified discovery per operator minute and
bounded cost**, not continuously burning available Accounts. A valid
Professor conclusion is to narrow a mission, ask the human one material
question, or recommend **no Work**.

### Follow-up research PR, separately scoped

Use **both episode 2 and episode 3 as primary sources**, supplemented by
the two Anthropic research announcements above, in a *separate
research-only PR*. Before implementation, that PR should:

- Map each observed Anthropic behavior to the exact existing System
  package/contract and a code-backed **Implemented / Tested / Real Host /
  Gap** assessment; do not assume podcast behavior is source-code proof.
- Compare **client coordinator + logical Professor role** with a single
  coordinating agent doing both, and with no Professor specialization.
  Trace who owns the plan, Item selection, Work admission and escalation.
- Define capability-aware heterogeneous-Worker examples (research,
  coding, retrieval, criticism, offline/local compute) with realistic
  limits on data locality, tool access, provider rules, cost, concurrency,
  and failure/recovery. Check whether existing Worker/Runtime seams
  suffice before proposing a new package.
- Identify the minimum read-only vertical slice, frozen input/output
  Artifacts, independent criticism, recovery fault case and matched
  homogeneous-versus-heterogeneous comparison. Measure verified useful
  findings, false positives, repeatability, operator minutes and cost.
- Return evidence-gated options: reuse existing capabilities, refine an
  existing Workflow/role, add a narrowly justified seam, or do nothing.
  Preserve accepted ADRs unless an operator-reviewed change is necessary.

This research does **not** authorize background exploration, a second
orchestrator, a new scheduler, a new ledger, provider switching outside
Terms, automatic Item selection or unattended effects. It is complementary
to the small CI pilot below, not an expansion of that pilot's scope.

## Stand on the shoulders of giants: reuse first, earn the economics

**Product thesis (not a claim of current capability or savings):** build an
Anthropic-inspired, reusable AI research and development system, with
heterogeneous Workers across authorized providers, tools and eventually
qualified Machines. Reuse Claude Projects, DSH/Cordis, MCP, model
runtimes, deterministic domain tools and already owned compute rather
than recreating them. System uniquely holds Work continuity, authority,
Artifact provenance, verification, effects and recovery.

At comparable accepted quality and safety, seek a **lower total cost
per accepted, reproducible outcome**, measured across inference, tools,
subscriptions, hardware/power, retry, maintenance and operator time.
A model's low token price or a spare subscription quota does not prove
lower outcome cost. Anthropic's internal biology-system unit cost is
not public; we cannot claim System already undercuts it.

The [reuse-first architecture map](../architecture/reuse-first-architecture.md)
is the home for the system diagram, current/proposed capability labels,
make-versus-reuse boundaries, heterogeneous-worker qualification,
Professor comparison, reproducibility and cost-quality decision gates.
This draft Vision does not change the accepted ADRs, authorize a new
scheduler/orchestrator or start the proposed benchmark.

## Proactive discovery: choose the next useful question

Running ready work and deciding what work is worth doing are different
problems. The [Scheduled session](../operations/scheduled-session.md)
selects eligible Ready Items deterministically or runs a supplied question.
Do not turn it into a model-driven scheduler. Keep the Host responsible
for admitted Work and the caller responsible for selecting and submitting
new Work, as described under [Present boundaries](#present-boundaries-and-future-decisions).

The [episode 2 Professor/delegation account](https://www.anthropic.com/podcast/what-could-ai-help-us-discover)
and [episode 3 continuous discovery/criticism account](https://www.anthropic.com/podcast/the-latest-from-our-biology-team)
inform the [research-machine direction](#research-machine-direction-a-professor-role-with-heterogeneous-workers).
[Claude Conjectures](https://www.anthropic.com/conjectures) provides a
discovery pattern, not a runtime to port: people set a broad research
direction, agents surface candidate findings, and scientists refine the
candidates worth testing. The catalog is not a set of confirmed
discoveries. Borrow the separation between search, criticism and
confirmation, not the scale or domain-specific tools.

A periodic review by an authorized caller starts from one active Intent,
recent Work, Artifacts and Verdicts, and rejected or already tried leads.
Its output is either **no worthwhile action** or one question with the
observation, why it matters to the Intent now, an evidence gap, a
disconfirming check and its expected cost. Count a repeated hypothesis as
one lead unless new evidence could change the conclusion. An independent
reviewer tries to disprove the proposed finding using the same frozen
inputs. Record what was tested, the source IDs or revisions, contrary
evidence and the result, including null and inconclusive outcomes.

Read-only investigation can be preauthorized for a bounded Intent. Turning
findings into Ready Items, changing priorities or producing effects must
follow existing caller and approval rules. Treat unknown capacity as
unknown, never as spare. When the scope or budget is exhausted, pause;
no work is a valid outcome. Do not add a package, scheduler, ledger or
general-purpose meta-agent to try this.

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
