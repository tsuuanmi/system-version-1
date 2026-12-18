---
description: "The bundled Workflow files of System, the context-pack template for a Task that names no Item, and the small reader that finds the files; for callers and Workflow authors."
kind: "package-reference"
---

# @system/workflows

## Summary

Data plus a small reader, with no Cordis row. Workflow definitions are **data** (ADR-0002): `system.workflow/v1` YAML
files read at admission and pinned as a `workflow-spec@1` Artifact. Editing a file changes future admissions only.
`src/index.ts` is the one reader of them: `bundledWorkflowPath(name)`, `isWorkflowName` and the names an old Workflow
had; it finds the files beside itself, or under `SYSTEM_CODE` (an install's `current` link). It does not parse or
compile a Workflow: `readWorkflowFile` (a file or bundled name, with the Sub-workflow and instructions files it uses) is
`@system/work/workflow-files`, and the compiler and the controller are [work](../work/README.md). Governing documents:
[ADR-0002](../../docs/decisions/ADR-0002-work-primitive-configured-workflows.md) and
[workflow composition](../../docs/architecture/workflow-composition.md).

## Table of Contents

- [Use this package](#use-this-package)
- [Understand the implementation](#understand-the-implementation)
- [Further Exploration](#further-exploration)
- [Model Experience](#model-experience)
- [Known Limitations and Deferred Work](#known-limitations-and-deferred-work)

-----

<a id="use-this-package"></a>
## Use this package

A caller submits a Workflow by its bare name (`research`, the file `research.yaml` here) or by a path.

```sh
system work submit --workflow research --input <artifactId>
```

[`packages/runtime-web/bin/web-canary`](../runtime-web/bin/web-canary) runs `canary` on a fixed question for the `web`
Accounts ([accounts and workers](../../docs/operations/accounts-and-workers.md#the-web-canary)).

### The Item's line is the brief

The Task of an Item is the Item's line (ADR-0020 decision 2): the Item names its files, its tests and what shows it is
done. The default is `develop`; the Item’s `workflow` field selects another Workflow. A context pack is for a Task that
names no Item.

### Context pack

The context pack is scaffolding (ADR-0044).

This is the template the MCP `instructions` ([packages/mcp/src/mcp.ts](../mcp/src/mcp.ts)) tell callers to write for a
Task that names no Item. A develop Task that names no Item has instructions in prose under six headings, so the
Worker reads the named files first instead of exploring (no Task field; a Task without them works as before):

- `Goal`
- `Files to change and why`
- `Tests to add or update`
- `Invariants not to change`
- `Out of scope`
- `Done when`

`develop.yaml`'s `implement` reads the files named first, widens only when they are not enough, and says in its
result when the pack is wrong. An Item is split only where its parts are independent; a good Item is one whose requirement is clear, not one
that is small (ADR-0044 decision 7).

### Capabilities used

A Worker step requests an Ability (such as `repo.read`, `repo.write` or `web.search`), a Role, a model Tier,
or a combination. `repo.write` makes the working tree a step’s output. See the [glossary](../../GLOSSARY.md) and [runtime boundary](../runtime-cli/README.md#abilities-and-grants).
The Host checks effective capabilities at admission. These are
**eligibility and authority constraints**, not a score of intelligence
or a declaration that a Task must be broken into one step per skill.
One Worker may perform a complex, bounded, multi-step Task and
return one Artifact subject to exact-subject verification.
Decomposition and cross-provider execution should earn their
quality/cost benefit; a preference for another Provider does not
guarantee independent Providers or authorize publication.

### The bundled Workflows

**Product direction, not a shipped third config:** the operator
prioritizes `engineering`, `develop` (Development) and `research`
(Scientific Research) as three reusable Workflow choices sharing
one Work Controller. An `engineering.yaml` is not bundled yet:
it must be justified by an actual integration/operations Task
and its end-to-end, authorized verifier; no new controller is needed.
See [reuse-first architecture](../../docs/architecture/reuse-first-architecture.md#three-configurable-workflows-one-evidence-substrate).

Choose by the result you need. Each name links to the executable definition. **Scope** means
[in scope for stable-release qualification](../../docs/requirements/stability.md#frozen-scope), not proof of a
successful run. **Shared** means in scope as part of the development path, not separately qualified.
**Other** Workflows remain available outside that scope. Inputs describe what the caller supplies, not new schema fields.

| Workflow | Purpose and input | Output, check and external action | Scope |
|---|---|---|---|
| [develop](develop.yaml) | Implement a change from a Task with a repository base. | `change` → `integrate`; an already satisfied Item takes the test-only path below instead. | In |
| [merge](merge.yaml) | Merge a Batch branch via `system milestone merge m/<name>` or MCP `milestone.merge`, not an Item line. | A real merge `change` retaining both parents → `integrate` with `merge_group`. | Shared |
| [integrate](integrate.yaml) | Check and publish a `git-tree` change, including one made outside this Work. | `code.required-checks` → `git.publish` requesting a merge. No Worker. | Shared |
| [maintain](maintain.yaml) | Clean up code, docs and files without changing behaviour; give a Task with a repository base. | One `change` → `integrate`. | Other |
| [verify](verify.yaml) | Check a Task’s base commit as-is, or a supplied change. | `code.required-checks` Verdict only; no publish. | Other |
| [research](research.yaml) | Answer a question using web sources. | `report` and `sources`; `citations-v9` can hold a partial answer for the operator. | In |
| [canary](canary.yaml) | Probe the research path with a test question. | Uses `research`; an inconclusive citation Verdict fails the canary instead of holding it. | Other |
| [research-lanes](research-lanes.yaml) | Compare two answers to the same question. | Two `report`/`sources` pairs and one synthesis pair; all three require `citations-v8`. | Other |
| [investigate](investigate.yaml) | Gather one answer to a question for later synthesis. | Unchecked `report` and `sources`; no verifier. | Other |
| [synthesise](synthesise.yaml) | Combine existing reports and sources supplied in the Task’s context, without browsing. | Merged `report` and `sources` checked with `citations-v8`; no report in context fails the check. | Other |
| [plan](plan.yaml) | Propose Items from a Task with a base, Intent, schema and current Item snapshots; see [preparation](#preparing-a-plan-task). | `items`: a YAML stream of `item@1` documents; `plan.items-check` checks the schema and supplied Intent prefix. Only the caller stores agreed Items; the Scheduled session never runs `plan`. | Other |
| [review](review.yaml) | Assess a repository at a ref or a change against a named base, read-only. | `summary` of findings, gaps and next steps; no verifier. | Other |
| [brainstorm](brainstorm.yaml) | Compare alternative approaches to a brief. | Two `proposal` Artifacts and a `summary`; no verifier. | Other |

**Checks and publication.** At admission, [the verifier](../verifiers/src/checks.ts) pins the approved repository
config from the Host’s store. A stand-alone `integrate` input must name a parent commit for the comparison base;
the parent is not the source of policy. Use `system work submit --workflow integrate --input <change>`
or MCP `work.submit`. The default check event is `pull_request`; `develop` and `maintain` pass that event via
`with`, while `merge` passes `merge_group`. The shared steps `integrate.checks` and `integrate.publish` check the
candidate against the current base tip and request publication of the checked commit. A failing check does not
publish. [Gate paths](../../docs/decisions/ADR-0052-a-repository-needs-no-system-directory.md) may require
operator approval. An `accept` step is neither permission to publish nor a separate operator approval.

**Development exceptions.** [Implementation instructions](prompts/implement.md) require test-first work.
When the approved repo config declares Preflight checks, the Worker runs
`system checks preflight --base <base>`. This is feedback, not a Verdict. Only an attempt that started from the Task’s base and changed nothing can use
`satisfied`: `satisfied-check` runs the named existing tests there. A pass skips integration and acceptance,
publishing nothing. A new check failure or a rejected publish can reopen `implement` in `develop` and
`maintain`; `rerunUnchanged` permits rechecking the same change. `merge` retries a rejected publish via
`implement`, not a failed check. Unknown Effect outcomes are reconciled, never retried blindly.
For an explicit recheck see [recovery](../../docs/operations/recovery.md#a-check-the-base-fails-too).

**Research evidence.** [Investigation](prompts/investigate.md) and [synthesis](prompts/synthesise.md) produce
separate report and source Artifacts. `research.citation-check` checks `sources` with the exact `report` as input, not the truth
of every claim. A failing citation check can reopen the producing Worker once per trigger; an inconclusive Verdict does not
trigger that retry. A report needs [operator confirmation](../../docs/requirements/stability.md#s2-scientific-research)
on its own Artifact for qualification. A reproducible analysis uses `develop` and checks that rerun it against
a hashed input, not another Workflow.

#### Preparing a plan Task

1. Read the current `entryTests` with `system repo config show <path>` (without
   `--approved`), or `repo.config.show.config.entryTests`. Supply it in the Task
   instructions, including `[]` if empty. Do not treat a missing config as `[]`.
2. Export `system items schema` to a file on the caller's machine, store it
   with `system artifact put <file> --media-type application/schema+json`, and
   identify its Artifact ID in the Task instructions. Pass schema and Intent IDs
   in the context (repeat `--context` or set `task.new.context`).
3. Create the Task for the repository, without selecting an Item. The Host
   adds the current Item snapshots. Submit the Task to `plan`; the Worker
   reads context files, not Host operations. Only the caller stores approved Items.

### Authoring convention

For a new definition or a behavioural change, follow the [composition rules](../../docs/architecture/workflow-composition.md)
and [compiler](../work/src/workflow.ts). Key order below is a reading convention, not a new schema.

1. State the purpose and input, then write `schema`, `id`, `version`, `steps`. The caller or Schedule triggers a run.
   A verifier’s `event` selects checks; it is not a trigger.
2. Start each step with its stable `id`, then dependencies and conditions if applicable. Choose one operation.
   For a Worker, list `capabilities`, named `inputs`, `outputs`, optional outputs, retry policy and instructions.
   Bind inputs to `$work.input` or a declared dependency’s output. Reuse sequences with `uses` and explicit `with` parameters.
3. Name retryable failures in `retry.onFail` and bound retries with `max` per trigger. Distinguish `fail`,
   `error` and `inconclusive`. Bind verification to the subject and criteria. Gate effects on the required
   Verdicts for that subject; put any `accept` last. Acceptance does not authorize an effect.
4. Test the resolved graph and its failure paths before changing a definition. Do not reformat YAML in bulk:
   [submission](../host-protocol/src/operations.ts) hashes the original workflow text (`fileHash`), even if
   the compiled steps are identical. Preserve the submitted YAML and its referenced files for command replay.

Design references, not compatible file formats: [GitHub Actions](https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-syntax)
for explicit dependencies, [T3 Code Workflows (Labs)](https://github.com/pingdotgg/t3code/blob/7616aa9f3133e7a9d6cc16ab0225ee779e66805f/docs/user/workflows.md)
for checkpointed stages and [Orca orchestration (experimental)](https://github.com/stablyai/orca/blob/23c43daaad53cb495375d54b8d2f856b7acdc4bb/docs/site/content/docs/cli/orchestration.mdx)
for separating worker dispatch from decision gates.

**Q0 rule:** pin a new criteria version in a Workflow only in a release after the one that added it, because
`system update` checks a release with the running Host’s verifiers.

### Observable outcomes and failures

- If the bundled directory cannot be read, the reader reports the filesystem error and path.
- An unknown bare name is refused, naming the bundled names and the path alternative.
  Only regular files (including symlinks to them) with valid, non-retired bare names are offered.
  A leftover `research-source.yaml` does not restore the retired bare name.
- A bare old name (`hygiene`, `ship`, `land`, `plan-items`, `code-checks`, `checks`, `critique`) is refused, naming its new name (wf-4); `integrate` is a live Workflow.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

### Design concept

No other package knows the directory of the files; they reach them through `bundledWorkflowPath`.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | `isWorkflowName` (`^[a-z0-9][a-z0-9-]*$`), `bundledWorkflowsDir` (this package, or `SYSTEM_CODE`'s `packages/workflows`), `bundledWorkflowPath(name)` and the table of old names. |

### Compatibility policy

Criteria versions and Artifact kinds are not deleted (old records must replay), except `citations-v1`, removed on
2026-11-16 by the operator, `citations-v2` to `citations-v6`, removed on 2026-12-15 by the operator (no Workflow pinned
them any more, none was found outside the repository), and `classification@1`, removed on 2026-12-01 by the operator
with the Classifier (rm-1); a Work pinned to any of them cannot be retried, and `work replay` reads events only. A change across a release boundary is
expand then contract, with a registered removal Item (the Q0 rule above: a new criteria version is pinned only in a
later release). Nothing else keeps fallbacks or aliases.

### Guardrail rule

(operator, 2026-11-15, Q8): each Escaped defect or recurring failure ends in an enforced test, type, lint, API or
check that is proven to block it; prose is allowed only when that is impossible, with the reason.

### Tests

[tests/README.md](tests/README.md): `workflows.test.ts` covers the directory of the bundled Workflows, bare names and
the refusal of an unknown one. Workflow resolution and preflight refusals are tested in
[work](../work/tests/README.md) (`workflow.test.ts`). The Q0 rule is pinned by
`packages/verifiers/tests/criteria-pins.test.ts`.

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [ADR-0002](../../docs/decisions/ADR-0002-work-primitive-configured-workflows.md) — Work as the primitive, Workflows as configuration.
- [Workflow composition](../../docs/architecture/workflow-composition.md) — the vocabulary and preflight rules.
- [work](../work/README.md) — the compiler, `readWorkflowFile` and the controller.
- [Accounts and workers](../../docs/operations/accounts-and-workers.md#the-web-canary) — the web canary that runs `canary`.
- [Recovery](../../docs/operations/recovery.md#a-check-the-base-fails-too) — a check the base fails too.
- [GLOSSARY](../../GLOSSARY.md) — Ability, Role, Tier and Land.

-----

<a id="model-experience"></a>
## Model Experience

Direct consumer: a Worker reads its step's instructions from the pinned Workflow (for example `implement` in `develop.yaml`), and a caller session sees the context-pack headings through the MCP `instructions` of [mcp](../mcp/README.md); the template is above.

-----

<a id="known-limitations-and-deferred-work"></a>
## Known Limitations and Deferred Work

- **Removed criteria** — a Work pinned to `citations-v1` to `citations-v6` or `classification@1` cannot be retried.
- **New criteria versions wait one release** — see the Q0 rule above.
