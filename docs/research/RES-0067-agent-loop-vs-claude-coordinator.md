---
id: RES-0067
type: research
status: active
date: 2026-12-18
summary: Source-anchored review of SangGold97/agent-loop at b77cc1a0 against the Claude coordinator over System MCP on dev 39c4ed09 - no meta-agent, inbox, session resume or mid-turn channel; one code-level gap (a quota-limited or restart-lost Worker attempt's partial output is not handed to the next attempt) to measure on the Host before any change; context handoff and criticism already have owners.
related: [ADR-0007, ADR-0012, ADR-0013, ADR-0016, ADR-0020, ADR-0044, ADR-0049, RES-0017, RES-0026, RES-0027, RES-0053, RES-0055, RES-0056, RES-0057, RES-0059, RES-0066]
---

# agent-loop versus the Claude coordinator over System: what System should learn

**Research, 2026-12-18 (revised the same day after an independent review).** Documentation only: no Item,
package, MCP tool, ADR change or implementation is proposed or authorised here.

**Question.** The operator coordinates System from Claude Projects over System MCP and reports that this works
(operator observation, not a tested guarantee of Claude Projects). agent-loop puts a second, model-driven
coordinator (its *meta-work*) between the human and the Workers. Which of its *mechanisms*, if any, would make
the existing path more reliable, efficient, observable or verifiable, under
[ADR-0044](../decisions/ADR-0044-build-for-a-smarter-model.md)'s test: would a model twice as capable make the
mechanism unnecessary, or more valuable?

**Answer.**

1. **Keep architecture A (human → Claude coordinator → System MCP → Work/Attempt → Workers → Artifacts →
   Verifiers).** agent-loop's meta-work, advisor, `plan.md` handoff and pursue hook are model-reasoning
   scaffolding that a better coordinator makes less necessary; System already owns the durable half (ledger,
   Artifacts, Verdicts, Effects) and owns it with stronger contracts than agent-loop (section 4).
2. **One code-level gap was found, not yet a demonstrated problem.** When a Worker attempt ends `limited`
   (quota) or is lost to a Host restart, the work it already did is not handed to the next attempt, which
   starts from the original inputs (section 5.1). agent-loop keeps a cut-off Worker's uncommitted work and
   tells it to continue. Whether this costs System anything real is unmeasured: the next step is a read-only
   query of Host records (opportunity L1), not code.
3. Everything else is already implemented, already owned by another record, rejected by an accepted ADR, or
   unverified with no observed need (section 6).

## 1. Sources and evidence levels

- **Upstream:** [SangGold97/agent-loop at `b77cc1a0`](https://github.com/SangGold97/agent-loop/tree/b77cc1a0bf1d56f11c4aaa419a1cf2bd3e2bbdb1)
  (MIT, `pyproject.toml` v0.1.0), cloned and read file by file; tests read, **not executed**. Below, `U:` is
  `https://github.com/SangGold97/agent-loop/blob/b77cc1a0bf1d56f11c4aaa419a1cf2bd3e2bbdb1/`.
- **System:** `dev` at `39c4ed09`, the PR's merge base and still the tip of `dev` when this revision was
  written. System anchors are `path:line` at that commit.
- Tags: **[UR]** upstream README/AGENTS.md claim only; **[UC]** upstream code read; **[UT]** upstream test read;
  **[SC]** System code read; **[ST]** System test read (name quoted); **[X]** observed on a real Host or
  provider. **This study has no [X] evidence.** No Host store, Work record, Account or provider was accessed,
  and neither project's tests were run here; CI results on the PR are for the documentation change only.

## 2. Review of the first draft

The first draft (`fccd677`) reached the right top-level conclusion; its evidence needed these corrections.

| First-draft claim | Verdict | What the source shows |
| --- | --- | --- |
| Inbox states `0/2/1` live in `db.py` | Correct meaning, wrong place | `db.py:27-29` only defaults `consumed` to 0; state 2 exists only in `engine.py` (`500`, `1292`, `1362-1364`, `1662`, `1672`) [UC]. A separate `deferred` axis was omitted. |
| `engine.py:L1633-L1790` covers interruption and recovery | Partly | That is the meta loop and its retry/backoff. Restart recovery is `engine.py:494-550` [UC] and has no test. |
| Upstream "distinguishes a refusal before tokens from a cut-off after tokens" | Qualify | Only for the meta-work (`engine.py:1738-1755`) [UC][UT `test_meta_turn_cut_off_by_usage_limit_is_not_repeated`]. Workers and advisors resume the same vendor session either way (`engine.py:129-135`, `2469-2478`). Detection is an English regex over the error **and the model's own final text** (`adapters/base.py:110-143`, `runner.py:286`); Claude's structured `rate_limit_event` is turned back into a string for that regex (`adapters/claude.py:84-88`). AGENTS.md forbids this pattern for System. |
| "Nothing is lost" style resilience | Contradicted | README says nothing is lost on a crash [UR] (`README.md:66-68`); startup drops all pending mail (`engine.py:502-504`) and a Worker's digest can be lost between `engine.py:1509-1513` and `2434` [UC]. |
| Context handoff "possibly reuse a bounded view" | Sharpen | Upstream rotation resumes **provider sessions** and a model-written `plan.md` (`engine.py:1683-1700`, `1792-1823`). [ADR-0020](../decisions/ADR-0020-the-scheduled-session-is-a-deterministic-caller.md) already decided a Worker's session is never resumed; the draft did not cite it. |
| Quota/refusal: "audit narrowly" | Done | Section 5.1 names the gap at `path:line`. |
| `Engine.done` success can close with no `verify:` line | Confirmed | `engine.py:2582-2610` [UC]; `test_meta_work_rotates_after_its_compactions` closes `success` on a goal with no verify line (`tests/test_e2e.py:1164-1177`) [UT]. |
| PR body: checks not run, cloud could not reach the remote | Outdated | The checks were run for this revision; results are on the PR. |
| Section 5 "review tasks for the coordinator" | Removed | Carried out in this revision. |

## 3. Architectures A, B and C

**A** (current): human → Claude coordinator → System MCP → Work/Attempt → Workers → Artifacts → Verifiers.
**B** (agent-loop): human → meta-work → Workers → digests → integration branch → `verify:` → report.
**C**: A, with a mechanism from B only where a measured gap in an existing package justifies it.

1. **Does B have what A lacks?** Of the durable capabilities, only two: a cut-off Worker continues from its
   own work (5.1), and a running Worker can be messaged mid-turn (`runner.py:208-248`, `mailbox.py`) [UC][UT].
   System has no mid-turn channel (`packages/attempt/src/spawner.ts:19` opens stdin `ignore`) [SC].
   Everything else in B is reasoning (planning, advice, pursuit) that A's coordinator already does.
2. **Reasoning vs platform.** Reasoning: meta-work turns, advisor, inverse-check, pursue texts, `plan.md`,
   memory curation. Platform: inbox, turn outcome classification, worktrees and merge, resource pool, `done`
   gate. System is the platform half; ADR-0012 keeps selection with the caller.
3. **What fades with better models:** pursue (a model that stops early is the weakness it compensates),
   challenge, the advisor's "form your own view first" prompt, `plan.md` rotation (larger context and better
   compaction), the regex guard's nudges.
4. **What stays valuable:** keeping work done before an interruption, typed outcomes, exact-subject
   verification, effect reconciliation, resource admission. All have an owner in System already.
5. **A second meta-agent would duplicate** planning (with the coordinator), state (`inbox`, `plan.md` and
   SQLite beside the Work ledger), scheduling (its retry/backoff loop beside routing and Schedules) and
   authority (its `done` beside Verdicts and Approvals). Rejected.
6. **Existing packages suffice** for every candidate in section 6; none needs a new package.
7. **Claude Projects is needed only for reasoning.** L1, L4 and L5 are Host behaviour and need no coordinator.
   L2 is the coordinator's own practice over existing MCP reads. L3 is a coordinator/Worker prompt practice.

## 4. Completion and verification: B is weaker, not different in kind

Upstream `success` requires a non-empty report and runs the goal's `verify:` lines on the integration tree
(`engine.py:2548-2610`, parser `digest.py:66-75`) [UC]; with no such line it closes unverified [UT]. The
report's mapping of criteria to evidence is an instruction to the model only (`templates/workspace/meta/AGENTS.md:96-98`) [UR].
The advisor's output is an inbox event that gates nothing (`engine.py:2218-2228`), and the inverse-check nudge
proceeds on the second call (`guard.py:329-386`) [UC]. A human then accepts the report.

System binds each Verdict to a subject content ID, criteria, verifier ref and version
(`packages/work/src/record.ts:199-228`), counts it only while the subject is the current output
(`next-move.ts:45-50`), holds on `inconclusive` and fails on `fail`/`error` (`next-move.ts:177-179`, `207-233`)
[SC]. There is nothing to import; [RES-0057](RES-0057-verification-research.md) owns verification.

## 5. The three priorities

### 5.1 Priority A: interruption and recovery

| Case | agent-loop [UC] | System on `dev` [SC][ST] |
| --- | --- | --- |
| Refused before work (quota, auth) | Meta: `limited_until` with zero tokens requeues the events, no turn spent (`engine.py:1746-1755`). Workers: same path as below. | Typed: `api_error_status` 429/401 (`runtime-cli/src/adapters/claude-code.ts:148-161`), Antigravity `RESOURCE_EXHAUSTED`/`UNAUTHENTICATED`, vendor text only at `vendor-text.ts` as fallback. A quota failure becomes `limited`: the Account is out until `resetsAt` (5 h default), the step returns to `pending` without spending a retry (`work/src/worker-attempt.ts:340-351`, `record.ts:498-500`). Test: "an attempt that failed on a quota limit is recorded as limited…" (`work/tests/controller.test.ts:984`). |
| Interrupted after progress | Meta: events acked, told to go on (`engine.py:1738-1745`). Worker: work kept on its branch and the session resumed with "Continue the same task… your uncommitted work was saved on your branch" (`engine.py:129-135`, `2469-2478`) [UT `test_worker_cut_off_by_usage_limit_resumes_at_reset`]. | **Not distinguished from refused.** The adapter keeps the partial output and the `observed` event records it (`worker-attempt.ts:326`, `360`), but the fold returns before `s.partial` is set (`record.ts:498-500`; the same for Outside-retryable failures at `502-504`), and the next dispatch reads only `reopening` (`worker-attempt.ts:25-26`), so it starts from the original inputs. No test covers a limited attempt's partial. |
| Operator cancel | `stopped`: events kept, deferred (`engine.py:1767`). | `cancelled` wins over every other end (`attempt/src/lifecycle.ts:271`); partial kept and handed on as `previous` by `work.retry` (`drive.ts:298-316`). Tests: "a cancel during an attempt keeps its partial output, and retry hands it on as previous" (`controller.test.ts:544`); "Codex takes over cancelled Claude work from the partial Artifact… with no transcript" (`runtime-cli/tests/agent.test.ts:909`). |
| Unknown outcome | None: error, timeout and nonzero exit all count as a failure and redeliver (`engine.py:1769-1788`). | A Worker prompt is an attempt, not an Effect (AGENTS.md), so it is redone, not reconciled. Effects record intent before apply and reconcile `intended`/`unknown` on start, never re-applying blindly (`work/src/effects-run.ts:42-52`, `208-213`; `effects/src/github.ts:706-738`) [ST `effects.test.ts`, `host.test.ts`]. Upstream has no Effect concept; its push is a human request (`engine.py:1948-1959`). |
| Stall | Whole-turn `turn_timeout_min` (`runner.py:253-263`), a fixed limit. | No progress for N (output growth), per Account (`runtime-cli/src/agent.ts:313-325`, `index.ts:121-130`), as AGENTS.md asks. |
| Context rotation | Compaction count (`engine.py:1683-1700`), default off. | Not applicable: each attempt is one CLI run; sessions are never resumed (ADR-0020). |
| Restart with work in flight | Turn scopes killed, no reattach; interrupted Workers listed in a notice, not resumed; worktrees kept (`engine.py:494-550`). No restart test. | `attempt-lost` on start; a live process that is verifiably its own is ended, then the step is dispatched again (`work/src/host.ts:198-244`, `slots.ts:113-148`) [ST "…live process is verified as its own is ended at start and dispatched again as a restart", `host.test.ts:574`]. Ending it removes the attempt directory and worktree with no capture (`runtime-cli/src/agent.ts:158-187`): **the work is discarded**. |

**Conclusion.** System's classification is typed and its Effects are reconciled; agent-loop's is an English
regex, it has no unknown-outcome state, and its inbox is at-least-once with no idempotency key. agent-loop is
weaker on every recovery contract except one: it does not throw away a cut-off Worker's work. In System that
loss is confirmed in source for `limited` attempts, Outside-retryable failures and restart-lost attempts; how
often it happens and what it costs is not known (no [X]). The transferable idea is *hand the captured partial
on as `previous`*, which System already does for a cancel. Resuming the provider session, agent-loop's way,
stays rejected by ADR-0020.

### 5.2 Priority B: context handoff and continuity

What must survive a coordinator or Worker session, and where it already lives:

| Information | Home in System | Rebuildable through MCP |
| --- | --- | --- |
| What was asked and why | Item (`item@1` Artifact, ADR-0049), Intent | `items.show`, `items.history` |
| What happened | Work events: dispatched, observed, verified, reopened, effects | `work.show`, `work.events`, `work.trace`, `work.report` |
| What was produced | Immutable Artifacts, partials included | `artifact.show`, `artifact.cat` |
| Whether it is accepted | Verdicts bound to subject and criteria | `work.show` |
| What remains | Item state, held Works, Approvals | `status.items`, `work.list` |

(Operations at `packages/host-protocol/src/operations.ts`; MCP tools mirror them, `packages/mcp/README.md:64-70`.)
agent-loop's handoff is the old session rewriting `plan.md` and the new one reading it plus `loop ls`
(`engine.py:1529-1550`, `1792-1823`): a mutable, model-written summary with no provenance, the thing the
Artifact-first invariant rules out as authority. A Worker in System receives Artifacts (`previous`, `failure`,
`base`) and never a transcript (`next-move.ts:98-165`, `drive.ts:298-316`). **No memory subsystem or handoff
brief is justified.** The open question is only whether coordinators actually use these reads after a session
change; that is measured by L2.

### 5.3 Priority C: independent criticism

agent-loop's advisor is a second session, on its own worktree, told to form a view before reading the
meta-work's account, with a one-time reminder, not a block (`guard.py:333-363`) [UC][UT]. Its advice is
data. The inverse-check skill is prose plus a nudge [UR][UC]. Neither is a Verdict, which agrees with
[ADR-0013](../decisions/ADR-0013-models-decide-what-to-try.md) (a model may block, never accept; a Model check runs in shadow until
measured). The measurement already exists: RES-0057's shadow review of 2026-12-15 (one frontier Worker, ten
recorded Escaped defects found, one false alarm, with the biases RES-0057 lists). An advisor is the same
measurement with a second model. **No runtime change.** Inverse-check may be tried as a prompt practice
(L3) only inside RES-0057's protocol, scored on Escaped defects and false alarms, never on reasoning volume.

## 6. Findings matrix

Class: **I** implemented in System · **G** implemented with a code-level gap · **U** potentially useful,
unverified · **R** redundant or incompatible.

| Mechanism | Upstream [UC/UT] | System [SC/ST] | Class | Recommendation |
| --- | --- | --- | --- | --- |
| Meta-work coordinator | `engine.py:1633-1790` | Caller selects (ADR-0012); Claude coordinator | R | Reject |
| Goal inbox, retry/backoff | `engine.py:494-550`, `1633-1790`; `db.py` | One Work ledger (`record.ts`), routing, Schedule | R | Reject (second ledger) |
| Refused vs cut-off, typed | `engine.py:1738-1755` (regex `base.py:110-143`) | Typed fields `failure.ts:39-65`, adapters | I (typing) | Keep System's |
| Cut-off Worker keeps its work | `engine.py:129-135`, `2469-2478` | `record.ts:498-504`, `worker-attempt.ts:25-26` | **G** | Research: L1 |
| Restart keeps worktrees | `engine.py:494-550` | `agent.ts:158-187`, `host.ts:198-244` | **G** | Research: L1 |
| Provider session resume / rotation | `engine.py:1683-1823` | Rejected by ADR-0020 | R | Reject |
| `plan.md` handoff, memory curation | `engine.py:1529-1550`, meta skills | Artifacts + MCP reads (5.2) | R | Reject; measure use (L2) |
| Mid-turn delivery | `runner.py:208-248`, `mailbox.py` | None (`spawner.ts:19`); cancel + retry with `previous` | U | Defer (below) |
| Advisor / challenge | `engine.py:1901-1916`, `2134-2316` | RES-0057 shadow review, ADR-0013 | I (as measurement) | No change |
| Inverse-check skill | `skills/inverse-check/SKILL.md`, `guard.py:329-386` | None as a prompt | U | Optional practice in RES-0057 (L3) |
| Pursue Stop hook | `pursue.py`, `engine.py:1871-1899` | None, by design | R | Reject (model-weakness scaffolding) |
| Per-call token count of a stopped turn | `adapters/claude.py:107-114` | Recorded as `usageGap` (`claude-code.ts:121-128`) | U | Defer (L4) |
| RAM/GPU pool, OOM kill order | `engine.py:725-1039`, `runner.py:166-195`, `infra.py:87-98` | CPU PSI admission only (`work/src/pressure.ts`); memory in RES-0055 | U | Defer (L5) |
| Worktrees, merge, push | `gitops.py` (`--no-verify` snapshots, stderr regex at `270`) | `@system/git`, merge queue in `git.publish` with lease (`effects/src/github.ts:14-36`) | I (stronger) | Keep System's |
| PreToolUse guard | `guard.py` (regex, fails open `395-396`) | DSH Sandbox, ADR-0016 Gate | R | Reject as a boundary |
| `done` + `verify:` | `engine.py:2548-2610` | Exact-subject Verdicts (section 4) | I (stronger) | Keep System's |
| Retro report | `retro.py` | `work.report`, `work.trace`, Outside measure | I | No change |
| Web UI | `server.py`, `web/` | Claude client over MCP; RES-0066 | R | Reject |

Mid-turn delivery is deferred, not adopted: a message injected into a running Worker is an input that is not an
Artifact, so the Work could no longer be replayed from recorded inputs; cancel plus retry with `previous`
already redirects a Worker without losing its work (tested above). Reopen only if Host records show cancels made
solely to redirect, and then as a recorded input, not a side channel.

## 7. Ranked learning opportunities

Each needs a measured need before an Item; a no-change outcome closes it.

| # | Opportunity | Minimum next step | Benefit if real | Risk | Test strategy if built | Adoption gate | Removal condition |
| --- | --- | --- | --- | --- | --- | --- | --- |
| L1 | Hand a `limited`, Outside-retried or restart-lost attempt's captured partial to the next attempt as `previous` | Read-only query of the Host store over the last 30 days: `observed` events with `limited: true` or an Outside cause **and** a non-empty `partial`, `attempt-lost` events, and for each the next attempt's outcome, duration and tokens | Less repeated Worker time on long steps; fewer Works redone after a release restart | A partial cut mid-edit may mislead the next Worker (same contract as cancel: unaccepted input, verified anyway); restart capture adds work to Host start | Red first in `packages/work/tests/controller.test.ts`: "a limited attempt's partial is handed to the next attempt as previous"; restart case in `host.test.ts` | At least 5 such attempts with a non-empty partial in 30 days, or one Work whose redo changed its outcome; then a `packages/work` change (no new package, no new event kind), documented in `docs/architecture/host.md:228-234` | Providers stop cutting attempts mid-run (no limited partial in a release window) |
| L2 | Coordinator rehydration through existing MCP reads | On the next 10 coordinator session changes, record whether state was rebuilt from `work.*`/`items.*` reads alone or the operator had to re-explain | Confirms no handoff feature is needed | None (observation) | n/a | Build nothing unless at least 3 of 10 need re-explanation that a recorded Artifact would have answered; then improve MCP server instructions first (`packages/mcp`) | Closed by the observation |
| L3 | Inverse-check as a prompt practice for reviewers and the coordinator | Add it as an arm of RES-0057's shadow review only if that review is re-run | Fewer false acceptances | More tokens and time for no gain | Matched cases from `docs/research/review-evalset/` | Better recall at equal or fewer false alarms on the same cases; otherwise drop | Next model change per ADR-0044 (try without) |
| L4 | Count tokens of a stopped/stalled Claude attempt from per-call stream events | Only if `work.report` cost questions need it: count `usageGap` attempts in Host records | Complete cost accounting | Needs `--include-partial-messages`; more stream parsing | Adapter fixture in `runtime-cli/tests` | `usageGap` on more than 10% of attempts in a release window | The CLI reports usage on a killed run |
| L5 | Memory/GPU admission for research workloads | Wait for a Scientific Research Work that runs GPU or memory-heavy jobs; RES-0055 owns host memory | Fewer OOM kills | Platform coupling (NVIDIA, systemd) | n/a | A recorded OOM or GPU contention that `admission.maxCpuPressure` and slots did not prevent | n/a |

## 8. Not verified

- Every L1-L5 frequency: no Host record was read. L1 may find the gap never happens in practice.
- Upstream behaviour beyond its fake-agent tests: no live provider, no restart, no measured success rate.
- Claude Projects' own continuity (threads, memory, project files): operator-observed only.
- `claude-code.ts:153` falls back to vendor text over `result.result`, which can be the model's final text, when
  no `api_error_status` is present; whether a real failure takes that path was not checked.
- [RES-0053](RES-0053-parallel-coding-agent-mechanisms.md) line 148 says System resumes a Worker's CLI session
  where the Runtime supports it; ADR-0020 and the adapters (no session ID is parsed) say otherwise. That record,
  not this one, should be corrected.
