---
id: PROP-0010
type: proposal
status: proposed
created: 2026-12-13
summary: Evaluate scheduled Website Worker research and brainstorm Works with durable evidence and a daily synthesis gate.
related: [PROP-0009, PROP-0008, ADR-0012, ADR-0020, ADR-0003, ADR-0013]
---

# Scheduled Website research and daily synthesis

**Discussion-only proposal. No timer, background job, new Workflow, package,
account login or source-changing automation is implemented by this document.**
This follows the Website Worker [purpose and request/response proposal]
(PROP-0009-website-worker-purpose-and-contract.md); [PROP-0008]
(PROP-0008-remote-worker-execution.md) discusses remote execution, which is
orthogonal. A scheduled Work may run locally before any remote runner exists.

## The user scenario

Once Website Workers are reliable, use their available **authorized** capacity
for bounded, periodic research or brainstorming. A proposed pilot is:

- Every **15, 30 or 60 minutes**, let a deterministic caller submit predefined
  public/repository-safe research and brainstorm questions, for example
  "Read the pinned public System repository snapshot and identify one
  evidence-backed improvement worth testing".
- A cycle might aim for **up to 10 Works** as an illustrative ceiling, subject
  to live Account availability, provider limits, slots, cost, and a total
  daily budget. Ten completed Works per 15 minutes is **not a throughput
  promise** and should not become a default configuration.
- Each Work returns through the existing Website WorkerPort, is recorded
  with its status, failures, provenance and output Artifact IDs, and goes
  through the Workflow's existing verification.
- **Once per day** a separately admitted synthesis Work reads an immutable
  manifest of the day's eligible Artifacts, deduplicates and ranks findings,
  reconciles contradictory evidence, and produces a digest and **candidate**
  follow-ups. It must not silently alter the System codebase or accepted docs.

**Product goal:** turn idle, permitted Website capacity into a steady stream
of *reviewable, evidence-linked* potential improvements, not maximize calls,
generate repeated speculation, or turn every model suggestion into an Item.

## Grounding: what System already does vs what is missing

- [`@system/schedule`](../../packages/schedule/README.md) already implements
  a deterministic Scheduled session, `kind: items` over Ready Items and a
  systemd-based timer. Its [schema](../../packages/schedule/src/schedule.ts)
  explicitly **rejects `kind: work` as not built yet**. It would be incorrect
  to claim arbitrary recurring research submissions work today.
- [ADR-0020](../decisions/ADR-0020-the-scheduled-session-is-a-deterministic-caller.md)
  expressly allows a future fixed Workflow+Task schedule, but the caller
  performs fixed rules **without an LLM choosing Work**. It never writes Items
  or grants approvals. [ADR-0012](../decisions/ADR-0012-host-carries-works-on-never-picks-items.md)
  keeps the Host from autonomously picking Items.
- The existing [research Workflow](../../packages/workflows/research.yaml)
  creates report/sources Artifacts and runs a citation checker; the
  [research-lanes Workflow](../../packages/workflows/research-lanes.yaml)
  adds independently sourced lanes and synthesis; neither is an end-to-end
  guarantee of truth or scientific correctness.
- The [brainstorm Workflow](../../packages/workflows/brainstorm.yaml)
  produces proposals and synthesis, **but has no verifier**. Its completed
  output is a hypothesis to investigate, not a verified improvement.
- [`runtime-web`](../../packages/runtime-web/README.md) is an optional
  Account-backed browser Worker with Responses-shaped `ask`; it is not the
  schedule owner and must not gain its own cron, Work ledger, or approval path.

## Proposed dataflow and ownership

~~~text
Operator: approves a fixed recurring research brief + limits
             |
System Scheduled caller (deterministic; currently lacks kind: work)
             |
             +--> every 15/30/60 min: fixed Work submission(s)
             |        |
             |        +--> existing capability/headroom/slot routing
             |                 |
             |                 +--> Website Worker Account (local/remote)
             |                           |
             |                           +--> AskResponse; no guaranteed usage
             |        |
             |        +--> Work event + Artifact ID + verifier verdict
             |
             +--> end-of-day: deterministic Artifact manifest
                          |
                          +--> new/adapted synthesis Work
                                  |
                                  +--> Daily insight Artifact + candidates
                                  +--> optional operator review / follow-up
~~~

The **Host remains the sole owner** of Work/Attempt/Artifact identifiers,
dispatch, validation, verification, admission and effects. The Scheduled
caller never impersonates the operator. Website sessions live with the
registered Accounts and are used within each provider's applicable limits.

### A single periodic Work

The caller reads a named, **versioned and operator-authorized** schedule
and a fixed Task brief. It submits via existing Host operations; it does
not create a new Work based on a model recommendation or scrape suggestions
and immediately act on them. The Worker sees exactly the available
`input` Artifact(s), task constraints and response slots.

If the prompt needs repository knowledge, the caller **must pin an exact
commit and source snapshot or permitted public URL**. A Website Worker
does **not** automatically have `repo.read` simply because it can browse.
An authorized repository-reading capability can prepare a minimal, bounded
context Artifact, which can then be sent to a website **only when its
classification and outbound disclosure policy allow it**. Otherwise keep
repo-reading and analysis on the company server, and send only public
research questions to external Sites.

Capture in the Work record or related Artifacts:
the schedule ID/version, window ID, question/Task hash, snapshot commit,
Site/provider/Account ref, UI-map revision, request/response status, output,
source URLs and verified citations when applicable, missing evidence,
failure and quota state. The daily job must load these references rather
than copy unbounded conversations into its prompt.

### End-of-day synthesis

A **deterministic selector** creates a manifest for a fixed timezone and
interval (for example, the previous local calendar day), bounded by a
cutoff time and a maximum item count/bytes. It lists successful,
failed, held, incomplete and skipped Works separately; an absent Artifact
or missing verifier is never silently omitted or counted as passing.
The same window and pinned manifest must be repeatable and
idempotently deduplicated after restarts.

A synthesis Worker consumes *only* the pinned eligible Artifacts and writes:

1. **Daily digest**: key insights, exact source/Work/Artifact references,
   disagreement and unresolved evidence; distinguish facts from proposals.
2. **Novelty and priority**: de-duplicate earlier digests, existing Items,
   known defects and already accepted changes; rank by impact, evidence,
   cost and feasibility. Repetition is **not** independent corroboration.
3. **Candidate actions**: experiments, targeted research questions, and
   optional draft Item lines with files and acceptance checks to be
   reviewed by an authorized caller. No automatic Item admission.
4. **Operational summary**: requests attempted vs finished, verifier
   outcomes, tokens/cost only when known, website quota unknowns,
   retries, rate limits and required operator interventions.

**"Automatically update" has two different meanings:**

- **Automatically maintain derived knowledge** (e.g. an immutable daily
  insight Artifact and a read-only digest generated from it) is the
  recommended first experiment, with retention and provenance rules.
- **Automatically update the System repository**, write canonical docs,
  create/approve Items, or merge code is **not approved** by this proposal.
  A possible follow-up is a separate authorized develop Work producing a
  draft PR whose exact change must be tested, verified and approved under
  existing policy. Accepted decisions and production behavior are never
  silently changed by a daily AI synthesis.

## Scheduling and backpressure

A useful pilot should start with **hourly or 30-minute** batches and a
small maximum, not 10 Works every 15 minutes from day one. Fifteen minutes
may become an option only after quota, provider terms, Account health and
real throughput are observed.

Proposed per-schedule controls (names illustrative, **not current YAML keys**):
`workflow`, `taskArtifact`, `at`, `timezone`, `maxParallel`,
`maxWorksPerWindow`, `maxWorksPerDay`, `maxRuntime`,
`allowedCapabilities`, `dataScope`, `cooldown` and `reviewPolicy`.
Do not advertise this as a runnable `~/.system/schedules` file yet.

- Do **not** launch a new overlapping batch if the previous one is
  active; existing Works continue, with an explicit skip/defer record.
- Stop/back off at Account sign-out, challenge, detected rate limit,
  provider restriction or unreliable UI drift. Never rotate Accounts to
  defeat a limit.
- Record unknown usage as unknown; cap by Work count, time and allowed
  Account, not invented token/quota data.
- Use stable schedule/window/work idempotency keys and Host receipts to
  avoid duplicate Work admission after crash/retry; remote runner
  receipts are separately discussed in PROP-0008.
- Limit context bytes, generated output size, accumulated Artifacts and
  retention; monitor server and remote-runner load. Add a kill switch
  without deleting already committed evidence.
- Keep secrets, internal datasets and unpublished company information
  off external websites unless expressly authorized, even when the
  browser runs on a company PC.

## Experiment and acceptance gates

**S0: Elicit the target and choose a bounded brief.** Decide whether the
daily update is an Artifact digest, a candidate-Item review queue, or a
draft PR. Pick a public-only System question and an exact repository commit.
Confirm permitted Accounts/sites and provider policies.

**S1: Manual pilot.** Run representative research and brainstorm Works
through the existing Host to validate output slots, browser stability,
provenance and actual verifier semantics. Record quality and human review
cost. No new scheduler needed to learn this.

**S2: Implement the smallest fixed `kind: work` Scheduled caller
extension**, with one Work per window, stable idempotency keys, bounded
concurrency and tests for missed/overlapping windows, no readiness,
quota/rate-limit, cancellation and restart. No model in the caller role.

**S3: Add daily synthesis using a pinned Artifact manifest** and explicit
read-only results. Fault-inject missing/contradictory Artifacts and
unverified brainstorming claims. Require no fake pass and no duplicate
daily digest for the same manifest.

**S4: Evaluate before scaling** from 60 minutes to 30 or 15 minutes.
Compare distinct evidence-backed candidate findings, operator decisions
needed, verified downstream acceptance, site failure/rate limits, total
compute, data transfer and known/unknown cost. Reject expansion if noise
or provider strain increases without better verified outcomes.

## Questions to settle during PR review

- When you say **"auto update"**, should the first target be a daily
  Artifact/digest, a draft research note, draft Items, or a draft PR?
- Should the recurring brief stay fixed for a day, rotate across an
  operator-approved question set, or sample existing open public Items?
  The Host must not select new Items on its own.
- Should Website Workers do only public source research while a
  `repo.read` CLI Worker evaluates the pinned repository snapshot locally?
- What is the stop condition and useful-output threshold for 15-, 30-
  and 60-minute schedules? What daily Work and concurrency caps are safe?
- Should the report be prepared in Vietnam local time or the Host's
  timezone? The manifest must store the chosen timezone explicitly.

**No decision here changes existing ADR-0020 or authorizes a release,
autonomous repo mutation, a new scheduler or unattended website login.**
