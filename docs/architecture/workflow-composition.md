---
type: architecture
status: active
reviewed: 2026-11-30
implements: [requirements/purpose]
decided-by: [ADR-0002, ADR-0003, ADR-0004, ADR-0006, ADR-0008, ADR-0020, ADR-0027, ADR-0028, ADR-0049]
covers: [packages/work/src/workflow.ts, packages/workflows/*.yaml]
---

# Work primitive and declarative Workflow composition

One controller runs direct Tasks and versioned Workflow files, including
[Brainstorm](brainstorm-composition.md). See [ADR-0002](../decisions/ADR-0002-work-primitive-configured-workflows.md).
For implemented `system.workflow/v1` syntax use the
[compiler](../../packages/work/README.md) and [executable configs](../../packages/workflows/README.md),
not the sketches below.

Only the Operator's caller session runs [`plan`](../../packages/workflows/README.md#preparing-a-plan-task),
never the [Scheduled session](../decisions/ADR-0020-the-scheduled-session-is-a-deterministic-caller.md).
Caller: Intent, schema and entry-test settings. Host: current Items
(ADR-0049). `plan.items-check` verifies proposed `item@1` YAML, not storage
approval (ADR-0033 decision 6).

## Ownership and lifecycle

| Concept | Responsibility |
|---|---|
| Work/Task | durable identity, objective, outcome, current status, artifact refs |
| Attempt | one Worker execution against frozen input references |
| Workflow definition | ordered/dependent steps, capability requirements, artifact mappings, verification policies; external data |
| Admitted workflow snapshot | canonical resolved config and its hash/Artifact ID used by one run |
| Worker adapter | obtains authorized artifact inputs, executes a step, returns Artifact IDs and observations |
| Verifier capability | checks an exact artifact against versioned criteria and records verdict |
| DSH composition | decides which plugins/services/Worker adapters are actually enabled |

Direct Tasks need no YAML or DAG. For dependent steps, admission pins
one validated, canonical config for all Attempts in the Work.

## Authoring vocabulary

Select by capability, not vendor. Worker IDs can hint. Bound time,
retries and concurrency where needed.

## The implemented vocabulary: `system.workflow/v1`

Top level: `schema: system.workflow/v1`, `id`, a positive integer `version`,
and 1 to 32 `steps`. Each step has an `id`, optional `dependsOn`, and exactly
one form:

| Form | Fields | Meaning |
|---|---|---|
| Worker | `capabilities`, `outputs`; options below | One Attempt. Each output slot names a stored Artifact. |
| Verify | `verify: {capability, subject, criteria, inputs?, event?, merge?}` | Check the exact subject Artifact. |
| Effect | `effect: {capability, subject, requires: [verify steps], params?}` | Apply only after all required Verdicts pass on that subject. |
| Accept | `accept: {requires: [verify steps], approval?: operator, inconclusive?: fail}` | Terminal decision. At most one, last. |
| Uses | `uses: <file>`, optional `inputs`, `outputs`, `with` | Join a sibling [Sub-workflow](../decisions/ADR-0002-work-primitive-configured-workflows.md) at admission. |

**References and options**

- Worker and verify `inputs` map names to `$work.input` or
  `$steps.<step>.<slot>`. Worker `instructions` (≤8 KiB) take text or
  `{ file: <path> }` beside the Workflow, pinned at admission. A missing
  file refuses admission by name (ADR-0027).
- Workers may specify `retry`, `mayBeEmpty` and `optionalOutputs`.
  Only a step gated by `when` on an optional output may read it.
  Where the first output is judged, optional outputs count only if the
  Attempt starts at the Task base without `previous` and changes nothing.
  Otherwise drop them and record why.
- `preferOtherProvider` lists peer Worker steps. Prefer exclusively
  eligible Accounts from Providers unused by those peers if available
  now. Otherwise record why in the selected Account's reason.
- Non-Worker steps may test optional output presence
  (`when: $steps.<step>.<slot>`) or absence (`unless:`). An unmet
  condition means `skipped` and done. A `uses` condition covers all
  joined steps. A passing verify step with `result: satisfied` ends
  Work successfully with that result (ro-15).
- `verify.event` selects `on:` checks for `pull_request`, `merge_group`
  (used by `merge`, ckt-8) or `release`. With `merge: true` test the
  merge with the current base tip for the step event and `merge_group`.
  A conflict fails and reopens the Worker on that tip
  ([verifiers](../../packages/verifiers/README.md), ADR-0027).

**Model tiers are capabilities.** A step asks for `tier.economy`,
`tier.standard` or `tier.frontier` beside its other capabilities; an agent
account offers the tiers it has a model for. Routing never names a model.

**Sub-workflows.** Before preflight, replace each `uses` with its steps.
Prefix IDs, references and requirements (`checks.checks`). A dependency
on the wrapper covers all joined steps. Use full IDs in `requires`.

- `inputs: {input: <ref>}` supplies `$work.input` (default: parent input).
  `outputs: {<slot>: $steps.<step>.<slot>}` exports
  `$steps.<uses step>.<slot>`.
- `with: {<name>: <scalar>}` substitutes `$with.<name>` in `verify.event`,
  `verify.criteria` and effect `params`. Events must remain supported,
  criteria nonempty strings. Refuse missing or unused keys by name.
- Drop a child's accept step; refuse one with `approval: operator`.
  The parent can accept on joined verify steps. Reject recursion, excess
  depth, authored IDs containing `.` and >32 steps after expansion and
  accept removal (`workflow.ts`). No `uses` survives into execution:
  ordinary replay, retry, slots and budgets apply.

**Shared tail.** `develop.yaml`, `maintain.yaml` and `merge.yaml` join
[`integrate.yaml`](../../packages/workflows/integrate.yaml) as
`integrate.checks` then `integrate.publish`, pass `with: { event: ... }`
and keep their own accept. Standalone Land runs no Worker, accepts on
`checks` and omits unbound `$with.event` (default `pull_request`).
Other unbound parameters still fail. The CLI sends sibling files it
finds; the [Host](../operations/using-system.md#using-system-from-an-agent)
reads the rest.

`merge.yaml` uses `git merge --no-commit --no-ff` on a Batch branch.
`captureTree` keeps `MERGE_HEAD` as second parent. Commits become ancestors
of `dev` and release, so `Docs-Unchanged:` trailers count in integration
and Items release with the branch.

**Preflight refuses before any Worker runs:**

- Unknown fields, duplicate YAML keys, wrong schema or duplicate step
  IDs (including pre-expansion `uses`).
- Unknown/self dependencies, cycles (with path), `preferOtherProvider`
  targeting anything but another Worker step, references outside dependencies or to
  undeclared outputs.
- Multiple accepts, accept requiring a non-verify step, or missing Worker
  or verifier capabilities in the effective composition.

The [bundled Workflow catalog](../../packages/workflows/README.md#use-this-package)
owns the list of shipped Workflows, Role and Ability requirements, and their
inputs and outputs. The [Brainstorm composition](brainstorm-composition.md)
describes the independent proposals and provider preference as an example.

Before finishing, `implement` in `develop.yaml` and `maintain.yaml` asks
the Worker to run `system checks preflight --base <base>` and fix failures
(`preflight: true`, including docs; ADR-0027 decision 4). Use a
`Docs-Unchanged: <path> — <reason>` commit trailer, not a waivers file
(ADR-0019). `approval: operator` gates a decision, not a merge.
[Integrate](../../packages/workflows/integrate.yaml) verifies against the
tip before [policy-governed publication](../decisions/ADR-0008-dev-integration-branch.md).

**Admission pins** the `workflow-spec@1` Artifact ID (spec hash) and each
verifier's criteria Artifact or refuses Work. Order steps by dependency,
breaking ready ties by file order; sort and deduplicate `dependsOn`.
A direct Task has implicit step `task`, output `result`.

**Manual retry.** `system work retry --step <id>` on failed, cancelled
or held Work reruns a Worker and resets later steps. On a verify step,
judge the same subject against the same pinned criteria. Keep the old
Verdict as history only. Operator only, unless delegated under ADR-0045
([retired PROP-0006](../governance/retired.md)). No picking the best run.

**Host re-verification.** On startup, retry a held `inconclusive` once
if `VerifierPort.environment` differs from recorded `environment`
(ADR-0028). A missing legacy value counts as different. Record caller
`host`, reason and new environment so unchanged restarts do nothing.

**Automatic retry** (df-7):
`retry: { onFail: [<step>...], max: n, rerunUnchanged?: true }` on a Worker.
Record `reopened` with `automatic: true`, no caller or operator touch in
`work report`. Count `max` per trigger from events across restarts and
Account changes. Reopen the latest eligible Worker in dependency order
with budget left, then rerun downstream steps. Otherwise use manual retry.

| `onFail` trigger | Inputs to the next Attempt |
| --- | --- |
| Verify judging this output or downstream dependency: `fail`, not `error` or `inconclusive` | Verdict Artifact with reason and evidence IDs as `failure`; change as `previous`. |
| Worker itself: explicitly `retryable` before any non-repeatable send, or Account no longer offers capabilities (ro-12) | Fresh, neither input. Route elsewhere for lost capability. |
| Later effect: observed `rejected` for base conflict or failing merge check ([sc-7](../../packages/effects/README.md)) | Reason as `fail` Verdict in `failure`, prior change as `previous`, current tip as starting `base`. Rerun publication. Unknown or reconciled outcomes never carry `rejected`. |

**No edits on retry.** With `rerunUnchanged: true` (sc-9), if a Worker
reopened after a failing check changes nothing, rerun the check once.
`observed.unchangedAfter` identifies the first Verdict. A pass carries
`flaky: { firstRun }` on Verdict and `verified` (read legacy `rerunOf`
equivalently, never parse reason text). A second failure becomes
`inconclusive` with both runs' evidence for operator approval, denial
or retry. Other unchanged reopens reuse `previous` for checks (sysfix-9).
Only without `previous` can “no change” fail the Attempt.

**Effects** (ADR-0004 decision 10). Validate `params` at admission.
Record `effect-intended` before `apply` with stable `operationId` per
Work, step and subject, then `effect-observed`. After Host loss or failed
`apply`, read-only `reconcile` determines whether to record `applied`,
reapply on `absent`, or hold on `unknown` until definite. Never retry
blindly. A rejected publication retried on a new change is a new operation.

**Operator decisions.** Held Work records the awaited step.
`system approve` / `system deny` append `decided` and continue or fail
Work. Use terminal (ADR-0004 decision 3), `system mcp` per-call prompt
(ADR-0036) or ADR-0045 delegation. ADR-0039 form elicitation is accepted,
not built.

**Terminal states**

- `succeeded`: all steps done and required Verdicts pass, or the explicit
  satisfied result above. Missing evidence never passes.
- `failed`: failed step, missing Worker at runtime or unretried `fail` /
  `error`. Start no downstream steps after such a Verdict (df-26).
- `held`: pending approval or `inconclusive`. The latter permits later
  steps but cannot satisfy a required pass; `inconclusive: fail` fails
  instead.

## Deterministic admission and replay boundary

Resolve against effective DSH composition. Persist the spec ID before
dispatch, then exact Artifact references, Worker choice and reason
before effects ([ADR-0002](../decisions/ADR-0002-work-primitive-configured-workflows.md)
decision 5). [Replay](artifact-verification.md#determinism-three-separate-questions)
uses the [Work record](work-record.md), not fresh Worker reasoning.

Editing or removing YAML affects new admissions only. Rebinding live
Work requires explicit migration or decision and invalidates affected
downstream verification. A DAG from `dependsOn` alone cannot guarantee
exactly-once effects.

## Config is not capability installation

Workflow YAML only requests capabilities DSH profile/bundle config has
already activated; it cannot enable an untrusted Worker, install a package,
grant egress or approve an effect. A capability disabled in DSH config makes
dependent admission fail with a clear missing-capability reason
([control plane](control-plane.md#kernel--active-composition-rule)).

See [Artifact-ID handoff](artifact-verification.md),
and [Product Charter](../requirements/purpose.md#success-means).
