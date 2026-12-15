---
id: RES-0061
type: research
status: active
date: 2026-12-15
summary: The operator's journey from an idea to an admitted, verified Work as System runs it on dev e5b078a - who acts at each stage, what is automatic, which interventions are the operator's authority and which only make up for a missing mechanism - with a gap matrix that keeps architecture gaps, missing implementation and missing evidence apart; no autonomous Item admission or Intent-level acceptance is proposed.
related: [ADR-0012, ADR-0020, ADR-0029, ADR-0033, ADR-0036, ADR-0041, ADR-0042, ADR-0044, ADR-0045, RES-0059, RES-0057]
---

# From Intent to Work: the operator's journey and its gaps (2026-12-15)

**Research as of `dev` e5b078a; evidence for a decision, not the decision.** It answers section 4 of the operator's
directive R6 of 2026-12-15 (pull request #1392, merged at f36961e, is the vocabulary it uses). It authorizes no Item,
no autonomous Item admission and no Intent-level acceptance. [RES-0059](RES-0059-user-needs-and-external-tools.md) N9
already rates "a vague idea to scoped, accepted work" as partial. This document describes the stages that N9 covers.

**How it was read.** Source and docs on `dev`, plus the git history of `.system/items/`. It was not read from a running
Host: a cloud session has no Host socket. So it has no Work records, no `work report` figures and no timings. Each
claim below is marked by its kind of evidence: **[S]** source, **[D]** an accepted decision or doc, **[H]** git
history. Where evidence is missing, the gap matrix says so.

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
4. **Context supplied by hand.** For an Item, none: "the Worker needs nothing more; write no context pack for it"
   ([S] `packages/mcp/src/mcp.ts:121-124`). Everything the Worker needs must already be in the Item file: anchors,
   files, tests and doneWhen. For a Task without an Item, the caller writes a context pack (Goal, Files, Tests,
   Invariants, Out of scope, Done when; [S] `mcp.ts:125-129`). The real manual work is the Item file itself (answer 10a).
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
   operator agrees writes them" ([S] `plan.yaml` header).
7. **When Work is admitted and dispatched.** Admission happens in `work.submit`: the Workflow is checked (cycles, outputs, capabilities
   no enabled Worker or verifier provides) and the resolved spec is pinned. The Work runs unless `run: false`. After a
   restart the Host resumes every admitted Work ([D] ADR-0012 decision 1). Dispatch waits for an Account with room
   below its Ceiling. That is a Quota wait, not a hold ([D] GLOSSARY).
8. **What proves it was done correctly.** A Verdict on the exact merge of the change with the tip, for the pinned
   criteria. On a pass, the publish Effect merges that exact commit into `dev`, and the Item derives to `done` ([D]
   ADR-0003, ADR-0027; GLOSSARY Item). A Workflow with no effect step is done by its result Artifacts ([D] ADR-0042).
   A Satisfied Work is proved by the named tests on the base ([S] `develop.yaml` header). Nothing proves the
   Intent's Outcome (GLOSSARY Outcome), and [RES-0057](RES-0057-verification-research.md) says what a pass does not prove.
9. **Interventions for authority, not for technical reasons.** For authority: settling an Intent, and an Approval of a
   Work held on a Gate path or an inconclusive Verdict. Verifying again, approving a release and merging `dev` into
   `main` are also the operator's ([D] ADR-0008, ADR-0019, ADR-0044 "never a model's"; delegated only under ADR-0045).
   So is a credential at a terminal (ADR-0038). Technical ones: rewriting an Item whose line was wrong after a failed
   Work ([D] item-line "almost every Escaped defect started in a line written by the calling session"), fixing a stale
   Anchor ([H] `8bcc358`, "i-220's KNOWN_CRITERIA anchor names citations-v8"), moving an Item to another Workflow
   ([H] `3c37373`), signing an Account in again or rechecking it, and committing Item files by hand.
10. **Repeated manual operations that could go without changing an accepted ADR.** See the "Improvement" column
    below. In short:
    a. The caller's Item-file edits after a failed or stale Item (implementation: `items.query` already flags `stale`
       Anchors, [S] `operations.ts:582`, but nothing proposes the fix).
    b. Measuring the journey (evidence: no report gives the time from a settled Intent to its first admitted Work or
       to its last Item done, although `items.query` filters by `intent` and lists each Item's Works with `admittedAt`).
    c. Per-Item operator agreement on a verified `plan` output. This is a rule in the `plan` Workflow's header and in
       commit practice, not in an accepted ADR. Lifting it for Items of a settled Intent would be the operator's
       decision. Before anyone proposes it, measure how many agreed Items the operator changed (answer 9: Items are
       still the main source of Escaped defects).

## Gap matrix

Kind: **A** architecture gap (needs a new decision before any code), **I** missing implementation under accepted
decisions, **E** missing evidence (behaviour exists, its effect on the operator is unmeasured), **-** no gap.

| Stage | Current behaviour | Evidence | Operator intervention | Necessary? | Improvement | Kind |
|---|---|---|---|---|---|---|
| Explore the idea | Conversation in a caller session; optional `brainstorm`, `research`, `investigate` Works | [D] `.agents/README.md`, `mcp.ts:141-152` | answers questions | yes: the Intent is the operator's | none in the core; record the Works that informed the Intent as its context | E |
| Settle the Intent | `intent.new` stores `intent@1`, `settledByOperator` counts as an operator act; optional for an Item | [S] `operations.ts:454-470`; `mcp.ts:157-166`; [H] 228 of 249 Item files carry `intent:` | "chốt" / "yes" | yes (ADR-0044 level 1) | none | - |
| Research to proposal | Reports are Artifacts; a PROP, RES or ADR is a caller's pull request | [S] `plan.yaml`, Workflow files; [H] RES-0056 | reads and asks for the doc | partly: the content is the operator's decision, the transcription is not | a `synthesise` result already links its sources; turning it into a doc stays manual | E |
| Intent to Items | `plan` proposes `item@1` YAML checked for schema and Intent hex; the caller shows it and writes after agreement | [S] `plan.yaml`; `item.new` `operations.ts:652` | agrees to each batch of Items | for now: Items are the main source of Escaped defects | measure agreed-then-changed Items before deciding on 10c | E, then A |
| Item becomes eligible | No "authorized" state: file on `origin/dev`, Ready derived, Anchors checked at `task.new`; `.system/items/` is not a Gate path | [S] `operations.ts:412, 551`; [D] `.system/checks.yaml` | commits Item files (caller) | no for the commit itself; yes for the agreement | a caller helper that commits `item.new` output with the agreement note is caller tooling, not core | I (caller side) |
| Pick the Item | Interactive caller, or Scheduled session over every Ready `todo` Item; Claim | [D] ADR-0012, ADR-0020; PLAN "No Item caps" | none when scheduled | no | - | - |
| Build the Task | `task.new` from the Item: YAML, `item@1`, `intent@1` (refused unless exactly one stored), fresh base, `after` results | [S] `operations.ts:409-412` | none for an Item | no | - | - |
| Admit and dispatch | `work.submit` validates, pins, runs; Headroom routing; Quota wait | [S] `operations.ts:201-206`; [D] ADR-0012, ADR-0018 | none | no | - | - |
| Execute | Attempt in a Sandboxed worktree; Preflight; one automatic re-run on failed checks | [S] `develop.yaml`; [D] ADR-0016, ADR-0023, ADR-0027 | Account sign-in or recheck when locked | technical, not authority | - (ADR-0038, ADR-0045 already route it through MCP) | - |
| Verify | Verdict on the exact merge with the tip, pinned criteria; inconclusive holds | [D] ADR-0003, ADR-0027, ADR-0028 | resolve an inconclusive hold | yes (authority) | ADR-0028 already re-verifies once after an environment change | - |
| Publish | Merge into `dev`; a Gate path holds for Approval; PR on GitHub | [D] ADR-0008, ADR-0043; `.system/checks.yaml` `gates:` | Approval of a Gate-path change | yes (authority) | - | - |
| After a failed Work | Failure fields placed as Outside, Process or the change's; the caller rewrites or retries | [D] GLOSSARY Outside/Process failure; item-line | rewrites the Item, retries | technical: the line was wrong | propose the fix for a `stale` Anchor (10a); keep the rewrite the caller's | I |
| Item done | Derived from a merged Work, Satisfied, or an effect-less Work's result | [D] ADR-0042; GLOSSARY Item | none | no | - | - |
| Release | `dev` into `main` by the operator, or by a caller under an approved commit | [D] ADR-0008, ADR-0019 | approves the release | yes (authority) | - | - |
| Intent outcome | Not recorded or accepted; `items.query --intent` shows its Items and their Works | [S] `operations.ts:582`; GLOSSARY Outcome | judges by reading | yes | an Intent-level acceptance record needs its own ADR | A |
| Measure the journey | Headline measure per operator act; no Intent-to-first-Work or Intent-to-last-done time | [S] `work.report`, `items.query`; Charter headline | none | - | add those two durations to a report from `items.query`'s existing fields (no new record) | E |

## What this means

- **There is one architecture gap, and it is already named:** Intent-level acceptance (Outcome). Autonomous Item
  admission is a second possible gap, but per-Item agreement is a Workflow rule and a practice, not an ADR. Changing
  it is the operator's decision, and only after evidence (10c).
- **Missing implementation is small, and all of it is on the caller side:** committing `item.new` output, and proposing
  the fix for a `stale` Anchor. Neither changes who may do what.
- **Most of the gaps are missing evidence.** Nothing measures how long the journey takes or how often a caller
  rewrites an agreed Item. The Host already holds the data for the first measure (`items.query` gives each Item's
  `intent` and its Works' `admittedAt`). Measuring the journey on the real Host is the next step. Thread B's E2E-1 run
  is the natural place to do it.

## Open questions for the operator

1. Should a report give the time from a settled Intent to its first admitted Work and to its last Item done, computed
   from existing records (no new record kind)?
2. After measuring 10c, should Items from a verified `plan` output of a settled Intent still need your agreement per
   batch? This changes no ADR, only `plan.yaml`'s rule and the practice.
3. Should the caller tooling that commits `item.new` output (with the agreement in the message) be built? It is caller
   tooling, not part of the Host.
