---
id: RES-0068
type: research
status: active
date: 2026-12-18
summary: The vision merged in PR #1535 (three Workflows, whole-task execution, provider portability) checked against code at dev 5ce01a06 and seven days of the Host's records; most of it is already implemented and used (one Worker per step, capability as eligibility, cross-provider failover, cross-client reads), the gaps are narrow (a `develop`-keyed check in the controller, no deploy effect or post-effect verifier, no recorded cost outside Claude Code, no explicit cross-provider retry or runtime-removal test), and no engineering.yaml, Professor service or router is justified yet.
related: [ADR-0012, ADR-0017, ADR-0020, ADR-0025, ADR-0044, RES-0057, RES-0059, RES-0064, RES-0065, RES-0067]
---

# From vision to verified execution: what System already does

**Research as of 2026-12-18; evidence for decisions, not the decisions.** Code at `origin/dev`
`5ce01a06` (PR #1535 merged). Real-Host evidence comes from the running Host, which runs release
`10e562c2` (`origin/main`, 109 commits behind `dev`): its store of 3158 Works, read read-only, and
`system work report --since 2026-12-11` (840 Works). A real-Host row therefore proves the release, not
`dev`. Nothing here changes code, a Workflow or an ADR. It does not repeat
[RES-0057](RES-0057-verification-research.md) (verification),
[RES-0059](RES-0059-user-needs-and-external-tools.md) (external tools),
[RES-0064](RES-0064-hybrid-research-runtime-r0.md) /
[RES-0065](RES-0065-api-versus-browser-research.md) (research runtimes) or the agent-loop study in
draft PR #1534.

## 1. Current state

D = documented, I = implemented, T = a test covers it, H = seen on the real Host, G = gap or unknown.

| Claim of the vision | State | Evidence |
| --- | --- | --- |
| One Worker can take a whole multi-step Task | D I T H | `develop`, `research`, `review`, `maintain` each have one Worker step (`packages/workflows/develop.yaml`, `review.yaml`). Seven days: 287 `develop` Works, 265 succeeded, 201 of them on their first attempt; 377 attempts in all (1.31 per Work); median 3.6 min, p90 38 min. |
| Decomposition is optional and must earn its place | D I H | ADR-0044 decision 6 trial ([PLAN.md](../../PLAN.md), "The trial of ADR-0044 decision 6"): one-Worker `review` and `maintain` matched or beat the four-Worker versions on 20 real Works, and the multi-Worker scaffolding was deleted (`review` v2, `maintain` v8). |
| Capabilities gate eligibility, not competence | D I T H | `packages/work/src/registry.ts:533` keeps a Worker only if it has every requested tag; ranking is quota headroom, then attempts that day, then order (`registry.ts:461-468`, `headroom.ts`). No score of quality exists. Each `dispatched` event lists every candidate and why it was passed over. |
| A Professor role is optional | D I H | `plan.yaml` (an Item proposal checked by `plan.items-check`) is that role today, as an Artifact, without authority to admit Work. Seven days: 15 `plan` Works, 8 succeeded. |
| `engineering` Workflow | D, G | Not bundled. The pieces exist: `code.required-checks` runs any `sh -c` command of the approved repository config in the Sandbox with the network kept (`packages/verifiers/src/confine.ts:1-6`, `check-run.ts`); `release.install-check` checks an installed system after the effect (`install-check.ts:1-10`; 14 of 14 on the Host in seven days). Missing: any effect but `git.publish` (`packages/effects/src/github.ts:663`), so no deploy, apply or rollback. |
| One controller, no domain branch | D, partly G | `registry.ts:3` routes by capability only, but `worker-attempt.ts:298` (`spec.workflow.id === 'develop'`, the donetest-1 entry-test check) and `anchors.ts:37` key on the Workflow name. A copy of `develop.yaml` under another id loses that check silently. |
| Work readable from another client | D I H, test G | MCP tools and CLI commands are rows of one operation table (`packages/mcp/src/mcp.ts:55,67`; `packages/host-protocol/src/operations.ts:337,416,865`). On the Host, a Work submitted through MCP reads back through the CLI with the same 10 events and criteria hash. No test submits through one client and reads through the other. |
| Retry on another provider | D I T H (automatic), H G (explicit) | Automatic: an Account or Runtime that failed a step for an Outside cause is tried last (`registry.ts:441-446,472-484`). Seven days: 38 steps in 31 Works moved to another Runtime (signed-out, process, adapter failures); 35 ended succeeded under the same pinned spec and criteria. Explicit: `work.retry` takes `worker` (`operations.ts:294-316`, `drive.ts:274`), used 0 times in seven days. No retry moves to another provider after a *quality* failure (a failed check). |
| Provider choice for `develop` | H, G | The Host profile grants `develop.implement` to Claude Code and Antigravity Accounts only; Codex Accounts have `repo.write` without it. A Codex `develop` attempt has never been qualified. |
| Past Work readable without the provider | I, test G | `packages/work` and `packages/artifacts` depend on no runtime package; the executor identity is in each attempt record (`record.ts:50-60`). No test disables a Runtime and reads its Works back. The record has no provider field: it is derived from the Account ref. |
| Unknown effects are never retried blindly | D I T H | `packages/work/src/effects-run.ts:45`, held on `unknown` (`packages/work/tests/effects.test.ts:524-526`). A held Work with an `applied`, `intended` or `unknown` effect cannot be cancelled, only decided (`drive.ts:231-234`, no test). |
| Partial results survive interruptions | I T, G | Cancel keeps partial output and retry hands it on (`controller.test.ts:544`). A `limited` or account-retryable Outside observation returns the step to pending before `partial` is folded (`record.ts:498-505`), and a lost attempt's worktree is removed (`packages/runtime-cli/src/agent.ts:143-158`); both were found in PR #1534. Exposure on this Host over all 3158 Works: 2 `limited` observations with a partial (last 2026-12-07; both Works later succeeded) and 10 lost attempts. |
| Cost per accepted outcome | I, G | `work report` prices only Claude Code attempts, as an API-equivalent estimate (its usage source says so), not cash paid. Seven days: $342 over 615 Claude Code attempts; Codex, Antigravity and web attempts have no cost; 345 of 710 accepted Works have a known cost. Redone attempts were $72 of the known spend. |

Seven-day outcome measures from the same report: verified success 84.6% (710 of 839 ended), escaped
defects 2.2% (6 of 276 merged Items), 276 Items merged for 49 operator acts. Recurring failures
still live on 2026-12-18 are research ones: `citations` (sources-file 34, below-ratio 31) and web
`process` (`invalid_request` 69), mostly in the `canary` Workflow (329 Works, 73 failed).

## 2. Gap analysis

Already provided, so not to be built:

- **Whole-task reasoning and planning** inside an attempt: the agent CLI (Claude Code, Antigravity,
  Codex) does it. System gives it one bounded Task, a worktree, the checks and a Verdict.
- **Decomposition when useful**: `plan.yaml` proposes Items; `research-lanes` and `brainstorm` fan out
  with `preferOtherProvider`. The caller still selects Items (ADR-0012).
- **Failover across providers** on Outside failures, with the spec and criteria unchanged.
- **One record across clients**: MCP and CLI read the same store through the same operations.
- **Operational verification after an effect**: the `release.install-check` pattern, for System's own
  install.

Missing, each narrow:

1. G1. The `develop` literal in `worker-attempt.ts:298` and `anchors.ts:37`: a behaviour tied to a
   Workflow's name rather than to its steps.
2. G2. No effect beyond `git.publish`, and no verifier that observes a target after an effect other
   than System's own install. This matters only for an Engineering Task that changes a live system.
3. G3. No recorded cost for three of the four Runtimes, so single- versus multi-provider cost cannot
   be compared yet.
4. G4. No test of the portability claims: MCP-to-CLI readback, explicit cross-provider retry, reading
   Works after their Runtime is disabled.
5. G5. Partial output lost on `limited`/Outside folds and on restart (PR #1534's finding); rare here.
6. G6. Research reliability: the recurring `citations` and web `process` classes above.

## 3. Engineering Workflow: options

Example task, safe and real: *integrate and verify a data pipeline on a disposable fixture*. One
Item in a pipeline repository already admitted to the Host; the pipeline runs end to end on a small
pinned input, and a check compares the output digests (and row counts or schema) with a pinned
expected set.

| Option | What it is | Verdict |
| --- | --- | --- |
| E0. No new Workflow | `develop` with the end-to-end fixture as a check of the repository config | **Recommended first.** One Worker writes the change and the check; `code.required-checks` runs it in the Sandbox; `git.publish` merges. Evidence: the change, the check's evidence Artifact, the Verdict. |
| E1. `engineering.yaml` as a renamed `develop` | Same steps, another id | No: it adds a name and loses donetest-1 (G1). |
| E2. `engineering.yaml` with a post-effect verifier | `develop` steps + a deploy effect + an observation check | Only when a real Task changes a live system. Needs a new effect capability (reconcile, unknown handling, rollback) and its ADR; the `release.install-check` shape is the precedent. |
| E3. Separate Engineering controller | | No (one controller; AGENTS.md). |

Answers for E0: (1) one Worker can write the pipeline change and its fixture check, as it does for
code today; (2) reused: `develop`, `integrate`, `code.required-checks`, `git.publish`; (3) outcome
Artifacts: the change, the check evidence, the Verdict, the merged commit; (4) evidence: the
fixture's output digests, exit codes and durations; (5) unverified after a pass: behaviour on real
data volumes, the production environment, scheduling, monitoring, rollback; (6) a new
`engineering.yaml` is not necessary for this task; (7) the gap in (5) is closed by an external tool
only when a target exists (a workflow engine's own dry run, a container's health check) and would be
run by an operator-approved check, not new code; (8) cancellation and unknown effects are those of
`develop`: a cancel stops the attempt and keeps its partial; a `git.publish` with an unknown outcome
is reconciled, never repeated; the fixture is disposable, so rollback is the revert of the merge.

## 4. One Worker or several: decision criteria

Default to one qualified Worker with the whole Task and its acceptance criteria. Split only when one
of these holds, judged on recorded Verdicts and the measures of `work report`, not on declared
capabilities:

- the parts are independent and each has its own Verifier (ADR-0044 decision 7);
- one Worker's accepted rate on matched Tasks is below the split's, at no greater operator time;
- independence of evidence is itself the requirement (two providers on one research question, where
  their disagreement is the output; the citation check still binds each lane);
- the work exceeds one attempt's limits (context, quota window) and a checkpoint Artifact exists.

The comparison already done (`review`, `maintain`) is the template: 20 real Works, the same
acceptance, kept only if no worse. Still uncompared: `research` against `research-lanes`; RES-0065
holds the protocol. Cost comparisons wait for G3.

## 5. Provider portability test plan

Each case passes only on the stated evidence; run it on a disposable repository on the real Host.

| Case | Pass | Fail |
| --- | --- | --- |
| P1. Submit through MCP, read through the CLI | Same events, `specId`, criteria and Artifact IDs (seen on the Host today; needs a test) | Any field differs or is missing |
| P2. Drop the first client, read with another | Work, Artifacts and Verdicts read with no state from the first client | A read needs the first session |
| P3. Explicit retry on another provider after a failed check | `work.retry` with `worker` of another provider runs a new attempt; spec and criteria hashes unchanged; the old attempt and its failure stay | Criteria change, history is rewritten, or the step is retried on the same Account |
| P4. Automatic failover on an Outside failure | Next attempt on another Runtime; failure class recorded; same criteria (31 Works this week) | Blind repeat on the failed Account |
| P5. Failure, partial and unknown stay distinct | `failed`, `cancelled`, `limited`, `attempt-lost` and an `unknown` effect each show as such, partials kept where recorded | A partial is lost silently (G5) or an unknown effect is repeated |
| P6. Remove a provider | Disable a Runtime in the profile; its past Works and Artifacts read in full | Any read fails or needs the Runtime |
| P7. Capability mismatch | A step needing `develop.implement` is refused on an Account without it, with the reason | It runs anyway |

P3 and P6 have never run; P1 has no automated test.

## 6. Prioritised work

| # | Work | Depends on | Done when | Risk |
| --- | --- | --- | --- | --- |
| P0-a | Replace the `develop` literal by a step property already in the spec (a Worker step with the `develop.implement` capability), so another Workflow keeps donetest-1 | none | A test with a non-`develop` id fails first, then passes; no new key (a new spec key takes two releases) | `maintain` also has `develop.implement`, so its Item Works would get the check too: decide that in the Item |
| P0-b | Portability tests P1, P6 (and P3 with stub Runtimes) through a real Host | none | The smoke fails when a read depends on the client or the Runtime | Test time in the check budget |
| P0-c | Engineering E0 pilot: one data-pipeline Item through `develop` with a fixture check | none | Merged, with the fixture evidence; the residual unverified list written in the Item result | The fixture may prove less than the operator needs; then E2 is the decision |
| P1-a | Keep partials on `limited`/Outside folds and before removing a lost attempt's worktree | PR #1534 | Failing-first tests on `record.ts` and `agent.ts` | Low frequency here (2 and 10 events) |
| P1-b | Recurring research failures (`citations` sources-file, web `invalid_request`) | none | The classes leave `recurringClasses` | Web drift |
| P1-c | Record usage for Codex and Antigravity where their CLIs report it | none | `usage.byRuntime` has known attempts for them | Vendors may not report it |
| P1-d | `research` against `research-lanes` on matched questions | P1-b, P1-c | 20 Works each, decided by accepted rate, operator time and cost | Sample size |
| P2 | Replacement effort: time and change to add or remove a Runtime, a verifier, a provider | P0-b | Measured on one real replacement | |

Housekeeping found on the way: draft PR #1534 names its file RES-0067, an ID `dev` already uses
for the T3 Code map.

## 7. What not to build

- An Engineering controller, an Engineering Work type, or an `engineering.yaml` that only renames
  `develop`.
- A deploy or apply effect before a real Task needs one, and then only with its ADR.
- A Professor service, a standing planner or a mandatory decomposition step: `plan.yaml` is the
  optional role.
- A model router, a competence ranking or a model-ranking store; routing stays capability plus
  headroom.
- A replay machine for benchmarks (ADR-0044 decision 6): recorded Works are the data.
- Automatic cross-provider retry after a failed check: a quality failure goes back to the caller,
  who may name another Worker.
- A cost router before costs are recorded for every Runtime.
- Any claim that System is cheaper than another platform: no comparable cost data exists.
