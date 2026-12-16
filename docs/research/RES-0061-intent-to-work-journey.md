---
id: RES-0061
type: research
status: active
date: 2026-12-15
summary: The operator's journey from an idea to an admitted, verified Work as System runs it on dev e5b078a - who acts at each stage, what is automatic, which interventions are the operator's authority and which only make up for a missing mechanism - with a gap matrix that keeps architecture gaps, missing implementation and missing evidence apart; no autonomous Item admission or Intent-level acceptance is proposed.
related: [ADR-0012, ADR-0020, ADR-0029, ADR-0033, ADR-0036, ADR-0041, ADR-0042, ADR-0044, ADR-0045, ADR-0049, RES-0059, RES-0057]
---

# From Intent to Work: the operator's journey and its gaps (2026-12-15)

**Research as of `dev` e5b078a; evidence for a decision, not the decision.** It answers section 4 of the operator's
directive R6 of 2026-12-15 (pull request #1392, merged at f36961e, is the vocabulary it uses). It authorizes no Item,
no autonomous Item admission and no Intent-level acceptance. [RES-0059](RES-0059-user-needs-and-external-tools.md) N9
already rates "a vague idea to scoped, accepted work" as partial. This document describes the stages that N9 covers.

**How it was read.** Source and docs on `dev`, plus the git history of `.system/items/`. It was not read from a running
Host: a cloud session has no Host socket. So it has no Work records, no `work report` figures and no timings. Each
claim below is marked by its kind of evidence: **[S]** source, **[D]** an accepted decision or doc, **[H]** git
history, **[R]** another thread's recorded run. Where evidence is missing, the gap matrix says so.

## The journey in one picture

```text
idea ──(grilling, brainstorm/research Works)──> settled Intent (intent@1)
     ──(plan Work or caller)──> Item files (.system/items/i-<n>.yaml) committed on dev
     ──(caller or Scheduled session picks a Ready Item)──> Task (item@1 + intent@1 in context)
     ──(work.submit)──> admitted Work, pinned Workflow ──(Accounts with Headroom)──> Attempts
     ──> change ──(checks on the merge with the tip)──> Verdicts ──(publish Effect)──> merged into dev / held
     ──> Item done ──(operator: dev into main)──> released.   Outcome: not recorded.
```

## Answers

1. **What the operator gives.** Prose in a caller session: the idea, then answers to the caller's questions. The
   repository's agent guide sends plan stress-tests to an outside skill, `mattpocock-skills:grilling` ([D]
   `.agents/README.md`). This repository has no skill called "Grill with Docs": the grilling skill is a plugin and is
   not in this repository. System sees none of that conversation. It sees only what the caller stores: an Intent with
   `settledByOperator`, Item files, Tasks and Approvals ([D] Charter, headline measure).
2. **What is automatic.** Once an Item is on `dev`, the Scheduled session runs the whole path with no model in the
   caller's role ([D] ADR-0020; [S] `docs/operations/scheduled-session.md`, "A pass applies fixed rules"). It reads
   the Ready Items in file order, picks the Workflow from `(workflow:)`, stores the Task, claims the Item, then
   submits and waits. `task.new` builds the Task from the Item: the YAML as instructions, `item@1` and the `intent@1`
   in context, the base fetched fresh from `origin/dev`, and the results of done `after` Items ([S]
   `packages/host-protocol/src/operations.ts:409-412`). `work.submit` admits, pins the spec and starts the Work in
   one call ([S] `operations.ts:201-206`). Dispatch picks the Account with the most Headroom ([D] GLOSSARY). Then
   come the checks on the merge with the tip ([D] ADR-0027) and the merge into `dev` ([D] ADR-0008). A failed check
   reopens `implement` once ([S] `packages/workflows/develop.yaml`, `retry: { ... max: 1 }`).
3. **Where the caller decides.** It turns prose into an Intent and decides when the Intent is settled. It writes or
   rewrites Item files (the `item-line` skill is judgement no parser checks; [D] ADR-0029), and it chooses the
   Workflow and the split. In an interactive session it also picks which Item to run, and it decides what happens
   after a failed Work: rewrite the Item, retry, or land by hand.
4. **Context supplied by hand.** The caller guidance says none for an Item: "the Worker needs nothing more; write no
   context pack for it" ([S] `packages/mcp/src/mcp.ts:121-124`). That is an instruction, not proof that an Item's
   scope is enough. In E2E-1 of 2026-12-15, Item i-10 listed 4 files while 15 files on `dev` use the file it deletes,
   and two tests it did not name failed ([R] RES-0059 E2E-1, pull request #1406; [S] `.system/items/i-10.yaml`
   `files`). That under-scoping explains those fast failures, not the run's 1800 s unit timeout, which is still
   undiagnosed (#1406 review). So the Item file is where the hand-written context goes, and how reliable it is gets
   measured, not assumed (answer 10a). For a Task without an Item, the caller writes a context pack (Goal, Files,
   Tests, Invariants, Out of scope, Done when; [S] `mcp.ts:125-129`).
5. **When research becomes a proposal Artifact.** Research becomes an Artifact by itself only as a Work output.
   `research`, `research-lanes`, `investigate` and `synthesise` store report Artifacts, and `plan` stores an `items`
   Artifact checked by `plan.items-check` ([S] `packages/workflows/plan.yaml`, steps `check` and `accept`). Nothing
   turns a report into a PROP, RES or ADR document: that is a caller's pull request ([H] RES-0056's triage ledger, or
   this document).
6. **When an Item becomes authorized.** No record or state says "authorized". An Item can be carried once its file
   is on `origin/dev`, its state derives to Ready (no unfinished `after`, no unreleased `released`), and its Anchors
   hold at the tip ([S] `operations.ts:412`, refusals of `task.new`). `item.new` checks the schema and the Anchors and
   warns about overlapping files. It "commits and pushes nothing: the caller commits it" ([S] `operations.ts:652`),
   and the `items` check validates the result ([D] `.system/checks.yaml`). `.system/items/` is not a Gate path
   ([D] `.system/checks.yaml` `gates:`). In practice the caller commits Item files straight to `dev` and records the
   operator's agreement in the commit message, for example "items: verifier upgrade Items i-215..i-220 (operator
   approved 2026-12-15)" ([H] `4adb65c`, `4c22412`). The `plan` Workflow states the same rule: "only after the
   operator agrees writes them" ([S] `plan.yaml:1-5`). ADR-0012 asks for Items "written through reviewed changes"
   (decision 3, location since replaced by ADR-0033) and keeps picking a caller's act (decision 2). In practice,
   then, **pushing an Item file to `dev` is the step that authorizes it**: a Scheduled session carries every Ready
   Item it reads from `origin/dev` ([D] PLAN "No Item caps"). Whoever pushes Item files holds execution authority,
   whatever the tool.
7. **When Work is admitted and dispatched.** Admission happens in `work.submit`: the Workflow is checked (cycles, outputs, capabilities
   no enabled Worker or verifier provides) and the resolved spec is pinned. The Work runs unless `run: false`. After a
   restart the Host resumes every admitted Work ([D] ADR-0012 decision 1). Dispatch waits for an Account with room
   below its Ceiling. That is a Quota wait, not a hold ([D] GLOSSARY).
8. **What proves it was done correctly.** A Verdict on the exact merge of the change with the tip, for the pinned
   criteria. On a pass, the publish Effect merges that exact commit into `dev`, and the Item derives to `done` ([D]
   ADR-0003, ADR-0027; GLOSSARY Item). A Workflow with no effect step is done by its result Artifacts ([D] ADR-0042).
   A Satisfied Work is proved by the named tests on the base ([S] `develop.yaml` header). Nothing proves the
   Intent's Outcome (GLOSSARY Outcome), and [RES-0057](RES-0057-verification-research.md) says what a pass does not prove.
9. **Interventions for authority, and those that are only technical.** Three groups:
   - **Authority:** settling an Intent; agreeing to a batch of Items (the consent boundary `plan.yaml:1-5` states,
     enforced by practice); an Approval of a Work held on a Gate path or an inconclusive Verdict; verifying again;
     approving a release; merging `dev` into `main` ([D] ADR-0008, ADR-0019, ADR-0044 "never a model's"; delegated
     only under ADR-0045). A rewrite that changes an Item's scope or goal is also the operator's: "Changing the Item
     needs the operator, who already holds 'rewrite or delete i-10'" ([R] #1406 E2E-1).
   - **Security-sensitive, not freely automatable:** signing an Account in, rechecking it and storing a credential.
     ADR-0045 decision 2 keeps the prompt on `workers.recheck` and `workers.loginRemote`, and ADR-0038 keeps secrets at
     a terminal. The cause is technical (a locked Account); the act is about identity.
   - **Technical or operational:** generating a proposed Item (`plan`), detecting stale Anchors (`items.query`),
     computing durations from stored timestamps, showing a proposed change for review, collecting Work evidence, and
     formatting a change already authorized. None of them may grant the authority above: a helper that commits
     `item.new` output must carry an explicit agreement and go through reviewed mutation and push (10d), and the
     Scheduled session carries Ready Items but is never a planner or an approval authority (ADR-0020). Fixing a stale
     Anchor's excerpt is technical when the scope is unchanged ([H] `8bcc358`, "i-220's
     KNOWN_CRITERIA anchor names citations-v8"), and so are the mechanics of committing an Item file the operator agreed
     to, through reviewed push.
     Moving an Item to another Workflow ([H] `3c37373`) is in between: it changes how the Item is checked.
10. **Repeated manual operations that could go without changing an accepted ADR.** See the "Improvement" column
    below. In short:
    a. Proposing the fix for a `stale` Anchor whose scope is unchanged (`items.query` already flags `stale`, [S]
       `operations.ts:582`). The proposal is a reviewed change, never a silent rewrite. A rewrite that changes scope
       stays the operator's (answer 9).
    b. Reporting the journey's durations. This is a small reporting feature that is not built, and the inputs must be
       specified first. The start is the `intent@1` Artifact's `createdAt` (its store time, [S]
       `operator-records.ts:161`; the schema itself has no settled time, `:30-42`), so "settled" means "stored". The
       first admitted Work is the earliest `admittedAt` over the Works of the Items that carry the Intent. The last
       Item done is the time of the merged or effect-less Work that made the last Item done. An Intent with any Item
       not done has no end time, and a superseded Intent is counted under its newest revision. None of this is
       computed today.
    c. Per-batch operator agreement on a verified `plan` output. It is a Workflow rule and a practice, not an accepted
       ADR, but it is a real consent boundary (answer 6). Changing `plan.yaml` needs a recorded operator decision with
       evidence first: how many agreed Items were later rewritten, and why. ADR-0012's caller-owned choice stays
       either way.
    d. Committing `item.new` output. This is **implementation conditional on explicit authorization and reviewed
       push semantics**, not friction removal. Pushing an Item file authorizes it in practice (answer 6), so a helper
       that pushes Items confers execution authority. It may only carry an agreement the operator gave, and it needs
       the same review that ADR-0012 asks for.

## Gap matrix

Kind: **A** architecture decision required (a new ADR before any code); **I** missing implementation under an
accepted decision; **E** missing evidence (the behaviour exists, its effect on the operator is unmeasured); **P** a
policy or Workflow rule that needs the operator's authorization to change; **-** no actual gap.

| Stage | Current behaviour | Evidence | Operator intervention | Necessary? | Improvement | Kind |
|---|---|---|---|---|---|---|
| Explore the idea | Conversation in a caller session; optional `brainstorm`, `research`, `investigate` Works | [D] `.agents/README.md`, `mcp.ts:141-152` | answers questions | yes: the Intent is the operator's | none in the core; record the Works that informed the Intent as its context | E |
| Settle the Intent | `intent.new` stores `intent@1`, `settledByOperator` counts as an operator act; optional for an Item | [S] `operations.ts:454-470`; `mcp.ts:157-166`; [H] 228 of 249 Item files carry `intent:` | "chốt" / "yes" | yes (ADR-0044 level 1) | none | - |
| Research to proposal | Reports are Artifacts; a PROP, RES or ADR is a caller's pull request | [S] `plan.yaml`, Workflow files; [H] RES-0056 | reads and asks for the doc | partly: the content is the operator's decision, the transcription is not | a `synthesise` result already links its sources; turning it into a doc stays manual | E |
| Intent to Items | `plan` proposes `item@1` YAML checked for schema and Intent hex; the caller shows it and writes after agreement | [S] `plan.yaml`; `item.new` `operations.ts:652` | agrees to each batch of Items | yes: a consent boundary (`plan.yaml:1-5`), not an ADR | record agreed-then-rewritten Items; decide 10c with that evidence | P, E |
| Item becomes eligible | No "authorized" state: pushing the file to `origin/dev` is what authorizes it in practice; Ready derived; Anchors checked at `task.new`; `.system/items/` is not a Gate path | [S] `operations.ts:412, 551, 652`; [D] ADR-0012 decisions 2-3, `.system/checks.yaml`; [H] `4adb65c` | agrees; the caller commits | yes: the push confers execution authority | a commit helper only under explicit authorization and reviewed push semantics (10d) | P, then I |
| Pick the Item | Interactive caller, or Scheduled session over every Ready `todo` Item; Claim | [D] ADR-0012, ADR-0020; PLAN "No Item caps" | none when scheduled | no | - | - |
| Build the Task | `task.new` from the Item: YAML, `item@1`, `intent@1` (refused unless exactly one stored), fresh base, `after` results | [S] `operations.ts:409-412` | none for an Item | no | - | - |
| Admit and dispatch | `work.submit` validates, pins, runs; Headroom routing; Quota wait | [S] `operations.ts:201-206`; [D] ADR-0012, ADR-0018 | none | no | - | - |
| Execute | Attempt in a Sandboxed worktree; Preflight; one automatic re-run on failed checks | [S] `develop.yaml`; [D] ADR-0016, ADR-0023, ADR-0027 | Account sign-in or recheck when locked | yes: identity is security-sensitive (ADR-0045 decision 2 keeps the prompt) | - | - |
| Verify | Verdict on the exact merge with the tip, pinned criteria; inconclusive holds | [D] ADR-0003, ADR-0027, ADR-0028 | resolve an inconclusive hold | yes (authority) | ADR-0028 already re-verifies once after an environment change | - |
| Publish | Merge into `dev`; a Gate path holds for Approval; PR on GitHub | [D] ADR-0008, ADR-0043; `.system/checks.yaml` `gates:` | Approval of a Gate-path change | yes (authority) | - | - |
| After a failed Work | Failure fields placed as Outside, Process or the change's; the caller rewrites or retries | [D] GLOSSARY Outside/Process failure; item-line; [R] #1406 E2E-1 (i-10 under-scoped) | rewrites the Item, retries | a scope change: yes (operator); a stale excerpt only: no | propose the excerpt fix as a reviewed change (10a) | I |
| Item done | Derived from a merged Work, Satisfied, or an effect-less Work's result | [D] ADR-0042; GLOSSARY Item | none | no | - | - |
| Release | `dev` into `main` by the operator, or by a caller under an approved commit | [D] ADR-0008, ADR-0019 | approves the release | yes (authority) | - | - |
| Intent outcome | Not recorded or accepted; `items.query --intent` shows its Items and their Works | [S] `operations.ts:582`; GLOSSARY Outcome | judges by reading | yes | an Intent-level acceptance record needs its own ADR | A |
| Measure the journey | Headline measure per operator act; no Intent-to-first-Work or Intent-to-last-done time | [S] `work.report`, `items.query`, `operator-records.ts:30-42, 161`; Charter headline | none | - | a small reporting feature, not built, with its inputs specified first (10b) | E, I |

## Under ADR-0049: what the push boundary becomes (accepted, not built)

[ADR-0049](../decisions/ADR-0049-items-are-kept-as-artifacts-in-the-hosts-store.md) was accepted on 2026-12-16,
after this document was first written. It changes where Items live, not who may decide them. This section keeps the
two states apart. Nothing in it is shipped, and it decides nothing: the authority questions below are for the
implementation's readiness review and, where they need it, an operator decision.

**Implemented today (`dev`).** An Item is `.system/items/<id>.yaml`, read only at the fetched tip of the integration
branch ([S] `packages/work/src/gate.ts:73` `readItemFiles`). `item.new` writes the file into a checkout and "commits
and pushes nothing" ([S] `packages/host-protocol/src/operations.ts:647-656`). An Item is invisible to the Host, and so
to a Scheduled session, until someone commits and pushes it. That commit and push is the practical authorization
boundary of answer 6: it is a separate step, visible in git history, and it is where the operator's agreement is
written today ([H] `4adb65c`). It is a practice, not a technical guard: no check tells an agreed Item from any other
pushed file.

**Accepted, not built (ADR-0049 decisions 2 to 4 and 7).** Each `item.new` and `item.update` stores an immutable
`item@1` Artifact with the caller as its producer, and one row per repository and Item names the current version. A
write takes effect at once: the Item is Ready as soon as `item.new` returns, with no commit, push or fetch. Release N
migrates System and DNA; release N+1 deletes `.system/items/`. Until release N is installed, the behaviour above holds.

**Assumptions to revalidate when the implementation lands.** Each holds today only because of the push step.

| # | Assumption today | Evidence on `dev` | What changes under ADR-0049 |
|---|---|---|---|
| 1 | Writing an Item does not make it executable; the push does | `item.new` writes a checkout file; the Host reads the tip only | the write itself makes the Item Ready |
| 2 | Any caller may call `item.new` because the call grants nothing | `item.new` and `item.update` are `authority: 'caller'`: an agent caller is served, with no human-caller check ([S] `operations.ts:647-660`) | the same callers would grant execution eligibility |
| 3 | The operator's agreement is recorded somewhere reviewable | the commit message of the push ([H] `4adb65c`, `4c22412`) | the `item@1` producer and the command receipt carry the connection's operator ID ([S] `operations.ts:655`), not the caller type, a channel or an agreement; producer metadata alone is not proof of consent |
| 4 | Items need no client prompt | MCP lists `item_new` without `anthropic/requiresUserInteraction`; only the approval tools carry it ([S] `packages/mcp/src/mcp.ts:286-293`) | no prompt and no push would stand between an agent's call and a Ready Item |
| 5 | A Scheduled session runs only Items someone pushed | it carries every listed Ready Item of `status.items` ([S] `packages/schedule/src/candidates.ts:33-45`) and never writes Items ([D] ADR-0020 decision 9) | it would carry an Item that a delegated or agent caller wrote a moment earlier |
| 6 | A scope change is reviewed like a creation | `item.update` rewrites the checkout file; the change still needs a push | `item.update` takes effect at once; `versions[]` keeps the history, but nobody reviews it before the next Pass |
| 7 | Authority-sensitive fields (`files`, `tests`, `doneWhen`, `released`) change only through review | the `items` repository check validates schema, cycles and Anchors, not who changed what ([D] `.system/checks.yaml`) | the Host's write check replaces the repository check (ADR-0049, table of places); it checks shape, not consent |

None of this reopens ADR-0049: the operator accepted the move. It does mean that the boundary of answer 6 moves from
"pushed to `dev`" to "written through `item.new`", so the per-batch agreement of `plan.yaml:1-5` (kind P) loses the
separate step it lives in today. Whether a write needs a human caller, a client prompt or a recorded agreement before
a Scheduled session may carry the Item is an authority question (kind A or P, not I). It must be settled before
release N reaches a Host that runs Scheduled sessions.

## What this means

- **There is one architecture gap (A), and it is already named:** Intent-level acceptance (Outcome). Autonomous Item
  admission is not proposed.
- **Two policy rules (P) guard the operator's consent:** per-batch agreement to Items, and pushing Item files to
  `dev`. Changing either is a product and policy decision for the operator, not code cleanup, and comes only after
  evidence (10c, 10d).
- **Missing implementation is small, but not all of it is free of authority.** Proposing a stale-excerpt fix and a
  duration report (10a, 10b) change nothing about who may do what. A helper that commits `item.new` output (10d) does,
  because pushing an Item authorizes it. It is conditional on the operator's explicit authorization and reviewed push
  semantics.
- **Most of the gaps are missing evidence.** Nothing measures how long the journey takes, how often an agreed Item is
  rewritten, or how often an Item's scope is enough. E2E-1 (#1406) gave one data point: Item i-10 was under-scoped.
  After its scope was revised (#1413), the rerun was reported verified by the Host and merged as #1415 (`839120c`).
  The duration report needs its inputs specified (10b) before it is built.

## Open questions for the operator

1. Should the duration report of 10b be built, with "settled" read as the Intent's store time and an Intent with open
   Items having no end?
2. After measuring 10c, should Items from a verified `plan` output of a settled Intent still need your agreement per
   batch? This changes no ADR, only `plan.yaml`'s rule and the practice.
3. Should a helper that commits `item.new` output be built? It would confer execution authority (10d), so it needs your
   explicit authorization and a reviewed push path.
4. When ADR-0049 lands, what replaces the push as the point where you agree to an Item before a Scheduled session may
   carry it (assumptions 1 to 7 above)? This belongs to the implementation's readiness review; ADR-0049 itself stands.
