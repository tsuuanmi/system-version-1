---
id: RES-0067
type: research
status: active
date: 2026-12-18
summary: Source-anchored study of SangGold97/agent-loop against Claude Projects as the operator's current coordinator and System's Work, Artifact, Verification and Effects contracts; distinguishes useful reliability mechanisms from redundant meta-agent scaffolding, with bounded evidence gates and no implementation proposal.
related: [ADR-0012, ADR-0013, ADR-0016, ADR-0020, ADR-0044, ADR-0049, ADR-0052, RES-0025, RES-0026, RES-0027, RES-0053, RES-0057, RES-0059, RES-0065, RES-0066]
---

# agent-loop versus a Claude Projects coordinator: what System should learn, not rebuild

**Research, 2026-12-18.** Documentation-only; neither a product adoption decision nor permission to implement.
This study follows [ADR-0044](../decisions/ADR-0044-build-for-a-smarter-model.md): a smarter model should
make model-weakness scaffolding unnecessary, while durable work state, exact-subject evidence,
authority, and effect reconciliation become more valuable. The operator already coordinates System
through Claude Projects and MCP and reports that this works well. That observation is specific to
the operator's workflow, **not** an independently verified product guarantee for Claude Projects.

**Question:** When Claude Projects already supplies a capable coordinator and System already owns
the durable Work lifecycle, which *mechanisms* of agent-loop would deliver a measured improvement
without building a second coordinator, scheduler, ledger, UI, sandbox or runtime?

**Short answer:** **Do not integrate agent-loop as a whole and do not implement its meta-agent.**
Investigate only narrower failure/recovery and context-handoff hypotheses where existing System
records cannot yet answer the operator's need. Most of the apparent advantages are already
implemented by System or are model-directed workflow scaffolding. No new package or Item is authorized.

## 1. Sources, snapshots, evidence levels

- **Upstream snapshot [US]:** [SangGold97/agent-loop at b77cc1a0](https://github.com/SangGold97/agent-loop/tree/b77cc1a0bf1d56f11c4aaa419a1cf2bd3e2bbdb1)
  (2026-12-18 UTC; MIT; `pyproject.toml` declares v0.1.0). Read repository tree, README,
  AGENTS.md and named source/test files, not just project descriptions.
- **System snapshot [SS]:** `dev` at `39c4ed09c1a6dee3edc7cd2a5b5089c989d270cc`
  (2026-12-18); AGENTS.md, ADR-0044, RES-0059/0057/0066 and source-tree paths.
- **[UD]** Upstream README claim; **[US]** inspected upstream code; **[UT]** upstream test
  inspected, **not executed**; **[SS]** System source/doc inspected; **[X]** measured comparison
  on a real System Host or live provider. **There is no [X] evidence in this study.**
- The public repository and test files were read via GitHub; neither project was installed or
  executed here. Actual Claude Projects beta thread scheduling, context carryover, provider
  quota/account settings and local System MCP tool behavior were not reproduced. Their parity
  must not be inferred from a feature name. No operator Accounts, Host store or Work evidence
  were accessed.

Primary upstream code anchors (all pinned to the snapshot):

| Mechanism | Source | What source establishes |
| --- | --- | --- |
| Goal inbox / retry / interruption | [engine.py:L1633-L1790](https://github.com/SangGold97/agent-loop/blob/b77cc1a0bf1d56f11c4aaa419a1cf2bd3e2bbdb1/agentloop/engine.py#L1633-L1790), [db.py](https://github.com/SangGold97/agent-loop/blob/b77cc1a0bf1d56f11c4aaa419a1cf2bd3e2bbdb1/agentloop/db.py) | SQLite inbox states `consumed=0` (queued), `2` (in-flight), `1` (consumed); different paths for refused vs token-consuming limited turns |
| Session rotation / context handoff | [engine.py:L1677-L1824](https://github.com/SangGold97/agent-loop/blob/b77cc1a0bf1d56f11c4aaa419a1cf2bd3e2bbdb1/agentloop/engine.py#L1677-L1824) | New meta-work session after compaction threshold; prior session updates `plan.md` |
| Role prompts and independent advice | [meta/AGENTS.md](https://github.com/SangGold97/agent-loop/blob/b77cc1a0bf1d56f11c4aaa419a1cf2bd3e2bbdb1/templates/workspace/meta/AGENTS.md), [engine.py:L2134-L2318](https://github.com/SangGold97/agent-loop/blob/b77cc1a0bf1d56f11c4aaa419a1cf2bd3e2bbdb1/agentloop/engine.py#L2134-L2318) | Meta-work / advisor / chat separation; advisor can form a view before seeing the meta plan |
| CLI normalization / middle-of-turn delivery | [adapters/base.py](https://github.com/SangGold97/agent-loop/blob/b77cc1a0bf1d56f11c4aaa419a1cf2bd3e2bbdb1/agentloop/adapters/base.py), [mailbox.py](https://github.com/SangGold97/agent-loop/blob/b77cc1a0bf1d56f11c4aaa419a1cf2bd3e2bbdb1/agentloop/mailbox.py) | Normalized streamed events, optional live input or hook mailbox by CLI |
| Verification and completion | [engine.py:L2548-L2612](https://github.com/SangGold97/agent-loop/blob/b77cc1a0bf1d56f11c4aaa419a1cf2bd3e2bbdb1/agentloop/engine.py#L2548-L2612), [test_e2e.py](https://github.com/SangGold97/agent-loop/blob/b77cc1a0bf1d56f11c4aaa419a1cf2bd3e2bbdb1/tests/test_e2e.py) | `verify:` commands run on integration tree for `success`; tests cover edited verify output and full fake-agent goal |
| Git, guard and host resources | [gitops.py](https://github.com/SangGold97/agent-loop/blob/b77cc1a0bf1d56f11c4aaa419a1cf2bd3e2bbdb1/agentloop/gitops.py), [guard.py](https://github.com/SangGold97/agent-loop/blob/b77cc1a0bf1d56f11c4aaa419a1cf2bd3e2bbdb1/agentloop/guard.py), [runner.py](https://github.com/SangGold97/agent-loop/blob/b77cc1a0bf1d56f11c4aaa419a1cf2bd3e2bbdb1/agentloop/runner.py), [infra.py](https://github.com/SangGold97/agent-loop/blob/b77cc1a0bf1d56f11c4aaa419a1cf2bd3e2bbdb1/agentloop/infra.py) | Branch/worktree isolation, mistake-oriented hook, per-turn systemd scopes, NVIDIA sampling and resource pool |
| Pursue / challenge | [engine.py:L1871-L1917](https://github.com/SangGold97/agent-loop/blob/b77cc1a0bf1d56f11c4aaa419a1cf2bd3e2bbdb1/agentloop/engine.py#L1871-L1917), [pursue.py](https://github.com/SangGold97/agent-loop/blob/b77cc1a0bf1d56f11c4aaa419a1cf2bd3e2bbdb1/agentloop/pursue.py) | Claude-only Stop hook prompts more work while work remains; quick termination can trigger advisor |

## 2. The overlap is the meta-agent, not the durable guarantees

| Responsibility | Current operator path | agent-loop path | System ownership rule |
| --- | --- | --- | --- |
| Reason about a goal, choose next question | Claude Projects coordinator (operator-observed) | One `meta-work` owns a goal | Caller/model chooses; Host does not pick an Item (ADR-0012) |
| Delegate work / ask for independent view | Claude threads and System MCP | `loop spawn/send/advise` | Reuse caller decisions and registered Workers; do not make a new planner or graph |
| Continue between chat sessions | Claude context plus persisted System Work/Artifacts | `plan.md`, memory, rotation and inbox | Session is replaceable; Work/Artifact remain authoritative |
| Survive failure and quota reset | System Work/Attempt recovery, quota routing and effects | Goal inbox and retry loop | Only System records Work status and reconciles unknown effects |
| Judge code/research completion | System verifier bound to exact subject/criteria/version | Meta `done` plus configured `verify:` command | Agent assertions are claims, not a Verdict |
| See status on phone/desktop | Existing Claude client over System MCP | Bundled FastAPI web UI | Do not add another UI or daemon to System |

This comparison is **responsibility-level**, not a claim that all Claude Projects beta behaviors
are implemented or equivalent to the upstream systemd/CLI runner. See
[RES-0059](RES-0059-user-needs-and-external-tools.md) for measured operator needs and
[RES-0066](RES-0066-agent-operator-attention-and-feedback.md) for attention/feedback mechanisms.

The product test from ADR-0044: **if tomorrow's model were twice as capable, would the feature
be deleted or become more valuable?** A new meta-agent's prompt loop, required `plan.md` memory
layer or mandatory pursue nudges likely becomes disposable scaffolding. The typed status,
artifact lineage, verification subject, approval and effect reconciliation do not.

## 3. Mechanism assessment: reuse / test / reject

| Candidate | System seam and what is already held | Disposition | Missing observation that could change it |
| --- | --- | --- | --- |
| Meta-work orchestration, advisor/challenge as new runtime | Caller owns selection (ADR-0012); one Work ledger; existing Worker registry | **Reject** as parallel coordinator; optional human-invoked second opinion already fits current workflows | Evidence Claude+MCP cannot route an authorized Work, not just a model mistake |
| SQLite goal inbox, jobs, independent scheduler | `packages/work`, `packages/effects`, existing schedule and MCP Tasks (ADR-0020, ADR-0037) | **Do not port**; inspect specific event-loss/recovery cases instead | A reproduced loss or bad replay not covered by current records |
| Quota-aware refused vs interrupted turns | `packages/runtime-cli/src/adapters/`, `packages/work/src/headroom.ts` and recovery; [RES-0059](RES-0059-user-needs-and-external-tools.md) | **Audit narrowly** for typed completion/unknown-outcome distinctions | Real trace where a token-consuming cut-off is wrongly handled as pre-execution refusal or vice versa |
| Context handoff on compaction | Work and Artifact IDs, caller notes, session-disposable rule; [ADR-0044](../decisions/ADR-0044-build-for-a-smarter-model.md) | **Measure first**; possibly reuse existing bounded Artifact/context view | Recorded Work where losing critical context causes retry or wrong decision; a prompt summary is not evidence |
| Worker digests / streamed normalized CLI events | `packages/runtime-cli` adapters, Attempt outputs, [RES-0053](RES-0053-parallel-coding-agent-mechanisms.md) | **Audit existing fields**, not another event protocol | Provider emits a useful typed signal System discards and a real failure follows |
| Git worktree merge / success gate | `packages/attempt`, `packages/git`, `packages/verifiers` and exact-subject Verdicts (RES-0057) | **Keep System**; upstream weaker as a verification contract | A reproducible merge defect in System's already pinned checks |
| Inverse-check prompt/skill | Existing research/review and verifiers; [ADR-0013](../decisions/ADR-0013-models-decide-what-to-try.md) | **Optional skill experiment**, never an accepting oracle | Fewer false negatives / Escaped defects with no corresponding time and token harm |
| Pursue Stop-hook / mid-turn notes | Claude coordinator and Work status; no model-loop ownership in System | **Defer**; Claude-only pursue is scaffolding, hook-specific | Measured avoidable early stops in real Works after controlling for model capability |
| RAM/VRAM budgeted detached jobs | Existing host/Attempt execution and [RES-0055](RES-0055-host-memory-and-spawn-cost.md) | **Conditional Linux-host study**, not a new runner/scheduler | OOM/contention on a real operator workload that existing host mechanisms cannot resolve |
| PreToolUse regex guard and no-agent-push policy | System Sandbox, authorization and Effects (ADR-0016); no regex over CLI English output (AGENTS.md) | **Do not copy as a security boundary** | None: upstream explicitly designs for mistakes rather than adversaries |

**Verification difference (source-confirmed [US]):** `Engine.done` requires a nonempty report
and runs parsed `verify:` commands only for `success`. If no commands were declared, its
loop over verify commands is empty; a success path can still close. The agent writes the
criterion-to-evidence narrative. This is not equivalent to System's exact Artifact-ID,
pinned criteria, verifier-version and evidence checks ([RES-0057](RES-0057-verification-research.md)).
Upstream tests with fake agents [UT] do not show live-provider correctness or longitudinal ROI.

**Recovery difference (source-confirmed [US], not parity-proven):** upstream distinguishes a
quota refusal before any tokens from a cut-off after tokens; retries and in-flight inbox
marking are visible. That alone is **not** proof of exactly-once effects, atomic
commit-and-ack, or correct post-crash replay. System's rule stays: an unknown Effect
outcome is never blindly retried (AGENTS.md).

**Security and portability:** upstream says its PreToolUse guard stops common mistakes,
not malicious execution; full sandboxing, macOS and multi-host workers are roadmap items.
It runs scoped CLI turns via systemd, and tracks GPU resources via NVIDIA tooling.
Neither that guard nor host-resource policy should bypass System's own sandbox and gate.

## 4. Bounded research / evaluation protocol (no implementation now)

These checks are **questions**, not a new feature roadmap. Use existing Work, Artifact,
Attempt, Verdict and real-Host observations; never create a second event store or a
replay framework to answer them.

| Gate | Comparison / evidence to collect | Success condition for a follow-up proposal | Stop / rollback |
| --- | --- | --- | --- |
| G0: overlap | Read the current System adapter/recovery paths, tests and a real failure record; label Documented / Implemented / Tested / Verified on Host | One concrete missing behavior, exact `path:line` and a failing scenario | If already held, link to the existing owner and close as duplicate |
| G1: interruption | Classify a small set of real stopped/limited CLI Attempts: refused-before-work, interrupted-after-progress, unknown effect, reconnect | A distinct misclassification with evidence showing wrong Work outcome or repeat | No new parser of provider English by default; prefer structured signals; honor AGENTS.md exceptions |
| G2: handoff | Compare current Claude+MCP continuation with an optional Artifact-backed, bounded state brief using actual interrupted Works | Lower operator re-explanation or retry count **without** new unverifiable acceptance or duplicate authority | Remove brief if neutral/worse, as ADR-0044 requires; do not persist raw chats as canonical facts |
| G3: inverse-check | Optional skill on a matched Work sample, with control; compare independent evidence and false-negative decisions | Quality improvement measured by verifier outcomes / Escaped defects, not more tokens or longer answers alone | Disable if operator effort, elapsed time or token use grows without verified gain |
| G4: resource pressure | Only if Linux workstation jobs actually contend: inspect RAM/VRAM and child-process terminations before/after an existing host control | Fewer reproduced OOM/lost jobs with unchanged authorization, cancellation and provenance | No GPU provider dependency or background service just for the study |

Prefer ADR-0044's **next 20 real Works** to a synthetic claim of superiority. Record
first-Work merges, Escaped defects, repeated operator interventions, resumptions that
needed human re-explanation, and time to reach an exact-subject Verdict. Denominators,
model/version, workspace, configuration and censored/held Works matter. A paired
experiment requires comparable Work difficulty and evidence; otherwise report it as
observational. Do not assert effect sizes or promise improved success from source inspection.

A result may be promoted from **Research** to a proposal only with: the failing real
Work/Attempt or explicit operator need; why an existing package cannot solve it; exact
source/test anchors; the smallest modification to that existing seam; a red-first
regression test, security/authority treatment, rollback and an ADR-0044 removal trigger.
Any accepted behavior change needs its normal separate PR and governance.

## 5. Review tasks for the System coordinator

1. Re-read this pinned upstream snapshot and verify each [US] finding against the linked
   source; flag README-only claims and review any HEAD drift since `b77cc1a0`.
2. Read current `packages/runtime-cli`, `packages/work`, `packages/attempt`,
   `packages/effects` and `packages/verifiers` source/tests before calling anything missing.
   Avoid relying on old research snapshots as current implementation evidence.
3. Check [RES-0053](RES-0053-parallel-coding-agent-mechanisms.md),
   [RES-0057](RES-0057-verification-research.md),
   [RES-0059](RES-0059-user-needs-and-external-tools.md) and
   [RES-0066](RES-0066-agent-operator-attention-and-feedback.md) for duplication.
4. Return a concise candidate matrix (`already held` / `measured gap` / `unverified` /
   `rejected`), and request real-Host observations only where G0 passes.
5. Recommend **no implementation** unless the operator explicitly settles a
   measured, bounded need. Do not create Items, packages, new MCP tools, a scheduler,
   UI, coordinator, plan graph or a second ledger from this document alone.

## 6. Not verified

- Upstream's claimed self-driving goal completion, user-facing success rate, multi-day
  stability or superiority to Claude Projects; none has been independently measured.
- Equivalence of Claude Projects beta threading/mid-turn control with agent-loop's
  CLI/Stop-hook mechanics; no controlled comparison was run.
- Real-Host quota traces or memory/GPU measurements for this study; no provider or
  account was exercised, and no local code/test suite was executed.
- Whether a current System build already exposes every quota/handoff signal described
  here: G0 must verify at today's source/test state before proposing a change.
