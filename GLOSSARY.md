# System

System records delegated work, outputs and acceptance evidence.

## Language

Use plain engineering terms in prose: “retry the run (`Work`)”, then
“retry the run”. Preserve exact identifiers in commands, fields, stored
records, policies, examples, logs and APIs.

| When you mean… | System name | Distinction |
|---|---|---|
| Planned work item | Item | May lead to several requests. |
| Immutable execution request | Task | Describes the work; does not execute it. |
| Run (a workflow or a single task) | Work | Keeps the same `workId` through retries. |
| One worker or verifier execution | Attempt | A new execution has a new `attemptId`. |
| Stored input or output | Artifact | An `artifactId` identifies data, not a run or a permission. |
| Verification result | Verdict | Applies only to the exact subject and criteria checked. |
| Controlled external side effect | Effect | Requires authorization and reconciliation, not just a successful attempt. |

### Workers

**Runtime**: Executes a step, e.g. Claude Code, Codex or the `web` adapter
for a signed-in browser.

**Provider**: Manages sign-in and quota. May differ from the model developer.

**Account**: One quota allocation, credentials and capabilities for a
signed-in identity. Separately metered model groups can have separate
Accounts; never count one quota twice.

**Worker**: An Account registered to run steps through a Runtime.
The model is a resource it uses.

**Capability**: A routing requirement, not authorization to call a Host
operation. The [registry](packages/work/src/registry.ts) distinguishes:

- **Ability**: a supported operation declared by the Runtime, such as
  `web.search` or `repo.write`.
- **Role**: a workflow responsibility assigned to an Account, such as
  `develop.implement`. This is not an access-control role.
- **Tier**: a model selection category (`economy`, `standard` or
  `frontier`), not a specific model ID.

**Remaining quota** (Headroom): the unused percentage in the most-used
reported quota window. Among eligible Accounts with usable readings,
[routing](packages/work/src/headroom.ts) prefers more remaining quota.
An unreadable quota is unknown, not zero.

**Quota threshold** (Ceiling): the usage percentage **at or above** which
an Account stops taking new steps. This is a routing policy, not the
provider's quota limit.

### Running and directing work

**Operator**: Owns the installation, profile and repositories across machines.

**Caller**: Requests Host operations for the operator (CLI, `system mcp`
client or scheduled session). Callers select Items, never the Host.

**Authorization** (Authority): who may invoke an operation. A caller can
submit work. Workers return outputs but cannot call Host operations.
See the [operation table](packages/host-protocol/src/operations.ts) and
[approval policy](docs/decisions/ADR-0045-approvals-through-mcp-may-skip-the-prompt.md)
for terminal confirmation and MCP delegation.

**Sandbox**: Limits a worker process or check to permitted resources and
writable directories.

**Host**: Long-running service that owns Work records and handles client requests.

**Machine**: Computer running a step. [Remote browsers](docs/operations/machines.md)
over SSH do not imply remote CLI Attempts or checks.

**Engineering**, **Development** and **Scientific Research**: one Intent
can span systems and pipelines, software products and traceable claims.
The [three directions](docs/architecture/reuse-first-architecture.md#three-priority-outcomes-one-execution-fabric)
use one Work Controller, not separate stored Work types. `engineering` is
proposed; only `develop` and `research` ship and fall under the
[stable-release gate](docs/requirements/stability.md#the-two-use-cases).

**Intent**: The operator's goal and rationale, agreed with a caller and
stored as an `intent@1` Artifact. A change to that goal creates a new Intent.

**Outcome**: The state the operator wants to achieve. Successful runs are
evidence for it, not proof that it has been achieved. System does not store
a separate outcome acceptance record.

**Item**: A planned work item with a stable project ID, instructions, files,
tests and completion conditions. Its versions are `item@1` Artifacts in the
Host's store. An Item can lead to multiple Tasks. A merge, a verified
already-satisfied result or a successful run requiring no external effect
can complete it. See [ADR-0049](docs/decisions/ADR-0049-items-are-kept-as-artifacts-in-the-hosts-store.md).

**Source reference** (Anchor): a path and verbatim excerpt in an Item.
The excerpt must still match at the Task's base commit.

**Reservation** (Claim): a caller holds an Item until Work takes over,
a caller releases it or another explicitly takes it over. No automatic expiry.

**Declared write set** (Write set): files and tests an Item expects to
modify, not a Git diff. A trailing `/` includes descendants.

**Independent**: two Items with disjoint write sets and no dependency
between them. Integration can still fail.

**Item status**: dependency status, activity and freshness answer different questions.

- **Ready**: unfinished, with all prerequisites complete. A scheduled run
  may still require confirmation of the current version.
- **Blocked**: waiting for an unfinished prerequisite. `after:` specifies
  dependencies, not priority. A blocked Item is not a held Work.
- **Idle**: claimed or in progress with no Work running or waiting. An idle
  claim flagged after `claimIdleDays` is not automatically released.
- **Stale**: a pending Item would fail the source-reference or file check
  at the integration tip. Its author must update or drop it.

**Task**: Immutable request with instructions, optional context Artifacts
and any base commit. For an Item it includes the `item@1` reference and
instructions. Multiple runs can share a Task.

**Acceptance requirement** (Obligation): a testable Task condition,
e.g. “Done when”. Not automatically a verifier criterion.

**Workflow**: Versioned steps, dependencies, inputs, outputs and retry
rules. Admission pins the [resolved definition](docs/architecture/workflow-composition.md).

**Work**: Durable run of a Task under a pinned Workflow. Cancel, retry
and approve the run independently of the submitting session.

**Step**: Runs a worker, verifies an Artifact, applies an effect, accepts a
result or includes a sub-workflow.

**Sub-workflow**: A reusable Workflow included via `uses` with optional
`with` parameters. Expanded at admission, not a second Work.

**Attempt**: One execution of a worker or verification step. A retried
worker step can use a different Account. Earlier attempts remain in the [run history](docs/architecture/work-record.md).

**Attempt log**: The redacted runtime output of an Attempt, stored as an
Artifact. It is neither the caller's conversation nor a verification result.

**Carry-over**: Reapplying an earlier change when a worker step reopens
on a newer base. A rebase is one mechanism, not the name of the policy.

**Artifact**: An immutable, typed, content-addressed record. Its
[identity](packages/artifacts/src/envelope.ts) includes the kind, schema
version, content or blob reference, inputs, subject and lineage. Identical
file bytes alone need not identify the same Artifact.

**Provenance**: The origin of an Artifact, including input references and
recorded production events. Repeated production can share one Artifact ID
but has distinct occurrences. Provenance does not establish truth or grant
read access. See [ADR-0003](docs/decisions/ADR-0003-artifact-ids-and-verification-contracts.md).

**Effect**: A controlled external side effect, such as merging a commit.
Required Verdicts must pass for the exact subject. System records the
intended action and observed result. An unknown outcome requires
reconciliation, not a blind retry. Sending a model prompt is a
worker attempt, not an Effect.

**Hold**: A run in the `held` state. Check what it is waiting for before
acting. It may need an approval, an inconclusive result resolved, or
attention after repeated failures. An unknown external effect can require
reconciliation instead of approval. See the [state transitions](packages/work/src/record.ts).

**Approval**: An authorization decision on a pending action, such as
approving or denying a held step. Release approval refers to a specific
commit. Where the profile permits delegated MCP decisions
(`approval.confirm: false`), the recorded channel does not prove a person
reviewed that call. Approval does not change a Verdict to `pass`.

**Confirmation**: A caller records what the operator explicitly confirmed
about an exact Artifact using `artifact.confirm` (`confirmation@1`, subject
ID and note). This is not an approval to publish, and it does not transfer
to a revised report or Item.

**Path requiring approval** (Gate path): changing a matching path requires
operator approval for the checked commit. A change cannot exempt itself
from its own approval rule.

**Quota wait**: Waiting for quota reset; no operator decision required.

**Stall**: No reported Attempt progress within the configured interval.
A warning, not a timeout or failure verdict.

**Integrate an existing change** (Land): [verify and publish](packages/workflows/integrate.yaml)
a change as its own Work without a worker step.

**Release**: Merge an approved or reviewed `dev` revision into `main` and
install it. System prepares; the operator decides.

**Installation** (Install): Apply a release to one machine. Reinstalling
the same commit resumes at the first incomplete step.

**Batch**: Work items grouped under one Intent for a single release.
The operator reviews the group and compares the product measure before
and after. This is not a merge queue group.

**Batch branch**: An integration branch for a Batch, created from `dev`
and merged back after checks. Its name starts with `m/`.

**Schedule**: A timed configuration on one machine. `kind: items` processes
the configured repositories; `kind: work` rotates through questions unless
the previous Work is still running or held.

**Scheduled session**: An unattended caller that runs a Schedule.
It does not write Items or approve actions.

**Scheduled run** (Pass): one execution of an Items Schedule. The current
`item@1` version needs confirmation for unattended selection. A scheduled
run is distinct from the verification result `pass`.
See the [scheduled session guide](docs/operations/scheduled-session.md).

### Checking work

**Check**: In a workflow, a verification step calls a Verifier. In a
repository config, a check is a named command such as build, lint or test.
One check can run many tests.

**Preflight**: Fast checks run inside a worker attempt before handoff.
They provide feedback, not acceptance evidence or a Verdict.
See [ADR-0027](docs/decisions/ADR-0027-a-work-checks-its-merge-with-the-integration-tip.md).

**Verifier**: A component that evaluates an exact subject Artifact against
pinned criteria. It does not modify the subject.

**Verdict**: The [verification result](packages/work/src/verification.ts)
bound to the subject, criteria and verifier version:

- `pass`: the criteria were met and supporting evidence is stored.
- `fail`: the subject did not meet the criteria.
- `inconclusive`: the available evidence could not settle the check.
- `error`: verification failed to run correctly or its result was invalid,
  for example because the subject ID did not match.

**Answer coverage** (Answered): the worker's declaration, not a Verdict.
With [citations-v9](docs/decisions/ADR-0048-a-partial-research-answer-is-held-for-the-operator.md),
only `full` can pass; an otherwise passing partial answer is inconclusive.
Missing coverage or `none` fails. A citation pass is not confirmation of a
scientific conclusion.

**Already satisfied** (Satisfied): a check showed that an Item's condition
already held at the base commit. The Item counts as done without a merge.
Skipping a check is not evidence of this.

**Smoke test**: Checks critical behavior to decide whether to proceed.
**End-to-end test** (E2E): covers a complete user journey. Purpose and
scope differ: a CLI-to-Host test can be both. Name simulated services;
a fake Worker proves nothing about a live provider.
See ISTQB [smoke testing](https://glossary.istqb.org/en_US/term/smoke-testing)
and [end-to-end testing](https://glossary.istqb.org/en_US/term/end-to-end-testing).

**Test suites**: `pnpm smoke` runs core cases. `pnpm smoke:full` runs
**additional** `smoke-full` cases only. Neither implies live providers.
See [selector](scripts/test-sets.ts) and [tags](scripts/test-sets.json).

**Failure classification**: Use [structured fields](packages/work/src/failures.ts),
not a message's wording. A failure can be attributable to the change or to
other causes. `unknown` means the fields do not establish a cause;
`unrecorded` means no usable classification data was recorded.

- **External failure** (Outside failure): a condition outside the change,
  such as exhausted quota, a restart, a conflict or machine load. The
  reporting category also includes the `process` and `flaky` causes.
- **Pre-existing failure** (Base-broken, `base-broken`): matching failures
  on the change and its base, including both reruns, without timeouts.
- **Inconsistent check results** (Unstable, `unstable`): runs disagree or
  time out without evidence of excessive machine pressure.
- **Workflow or tooling failure** (Process failure, `process`): a problem
  in the task, workflow, verifier, adapter or setup, not necessarily an
  operating-system process crash.
- **Flaky check**: the same check both passed and failed on the same tree.
  Evidence can come from a rerun or a later pass on that tree. Inconsistent
  failures alone do not establish a pass.

**Escaped defect**: A defect discovered after a change passed its checks
and was accepted.

**Recurring failure**: A failure matching an earlier run's failure class,
such as the same check and first failing test. Approval-only holds are
counted separately, not as failures.

**Regression protection** (Guardrail): an enforced test, type constraint,
lint rule or other check shown to prevent a known defect from recurring.

**Unassisted Item**: A work item completed without caller or operator
intervention except approval of a gated change or release. System's
automatic retries do not count as manual intervention.

**Proposed verification features** (not implemented): **Triage**
would record a diagnosis without deciding acceptance. A **Model check**
would run in shadow until its precision was measured. It could later block
a result but could not grant a pass. Both are specified in
[ADR-0013](docs/decisions/ADR-0013-models-decide-what-to-try.md).

### Outside material

**Imported conversation** (Conversation): operator-supplied chat bytes,
not proof of origin or accuracy.

**Browser-based worker** (Website Worker): uses a signed-in web app,
rather than importing a conversation.

**Site**: Web app a Worker uses, distinct from its Provider.

**UI map**: Site configuration for finding elements, identifying page
states and performing operations.

**Browser operation** (Procedure): opens a chat, sends a prompt or reads
an answer, for example. Not a Workflow step.

**Browser session**: Chrome instance for one web Account. Attempts use
individual tabs. A virtual display does not imply headless mode.

**Chrome profile**: Data directory for one signed-in identity on one
Site. Web Accounts never share it. It differs from the System profile.
