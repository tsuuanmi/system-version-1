---
id: RES-0057
type: research
status: active
date: 2026-12-15
summary: One record of the research on verification - what a pass proves today and the probes, the Escaped defects by missing oracle (25 on 2026-12-03, 51 on 2026-12-15), software and research verification, model verifiers and judges, Definition of Done and the evaluation protocol, reusable standards, Host measurements of 2026-12-01..15, and one ranked list of proposals; it replaces RES-0018, RES-0019, RES-0020, RES-0031, RES-0034, RES-0035, RES-0050 and RES-0051.
related: [RES-0015, RES-0017, RES-0025, RES-0026, RES-0027, RES-0029, RES-0033, RES-0048, ADR-0003, ADR-0011, ADR-0013, ADR-0014, ADR-0019, ADR-0025, ADR-0027]
---

# Verification: what a pass proves, where it escapes, and what could be built

**Research as of 2026-12-15; evidence for a decision, not the decision.** The operator asked on 2026-12-15 for the
research on verification in one document instead of eight, because an upgrade of `@system/verifiers` is being planned
from it. This record holds the surviving facts of RES-0018, RES-0019, RES-0020, RES-0031, RES-0034, RES-0035, RES-0050
and RES-0051 (the [ledger](../governance/retired.md) holds their last commit) and the new evidence of 2026-12-15. It is
ordered by question, not by source. Nothing here is a requirement, a plan or an approval to build; a change of
behaviour needs its own ADR. Verification is the part of System that lets Work run unattended while keeping the
quality of the output.

## How to read it

**Evidence archive (2026-12-17).** The [seven probe fixtures](https://github.com/tsuuanmi/System/blob/5d8cdb26a95b5f746fd58331a59d257d0779dcdd/docs/research/verification-probes/README.md)
and [13 review cases](https://github.com/tsuuanmi/System/blob/5d8cdb26a95b5f746fd58331a59d257d0779dcdd/docs/research/review-evalset/README.md)
are frozen at `5d8cdb26` and no longer shipped in the current tree. Use
the pinned snapshot for the fixture files and replay instructions; use
the experiment revisions below for its reported results. Neither directory
was a product or release gate.

**Classes.** Each finding carries one class, and a class is never upgraded by wording (from RES-0034):

| Class | Meaning |
|---|---|
| Fact | The code does it and a named test pins it, or the code says so in one place |
| Demonstrated | A [probe](https://github.com/tsuuanmi/System/blob/5d8cdb26a95b5f746fd58331a59d257d0779dcdd/docs/research/verification-probes/README.md) or a recorded Escaped defect shows it |
| Risk | It follows from the code; nothing has shown it happen |
| Hypothesis | A belief about cause or benefit, not measured |
| Proposal | Something that could be built; nobody has decided to |
| Operator decision | Only the operator can settle it |

A statement about another project or paper is "upstream" (read from its page, not run); its date is the date it was
read. **Baselines.** Facts of RES-0034 and RES-0035 are of `dev` at `123741c094c13e131041bb0548161bccc29bac35`
(2026-12-03, Host release `cc305107d58f`); those of RES-0050 and RES-0051 are of `dev` at `be185aa4` (2026-12-12);
RES-0018 and RES-0019 are of 2026-11-26. Read the code again after `dev` moves. Where the code of
`2c4e0fe12942` (2026-12-15) shows that a fact has changed, it is marked **Changed** with the file that shows it.

**The new evidence of 2026-12-15** came from research Works on the Host, and its verification status differs:

| Tag | Source | Status |
|---|---|---|
| Q1 | Coding-agent verification, 2025-2026: Work `work:d3f2134b`, report `sha256:003568e4457d…`, sources `sha256:a9d9157bada8…` | Citation check passed |
| Q2 | Claim-level attribution and source verification: Work `work:a8e4a16d`, report `sha256:73fa8b63097b…`, sources `sha256:a7586d6ee969…` | Citation check passed |
| Q3A | LLM-as-judge reliability and durable verification investments, lane A: Work `work:2c067b32`, report `sha256:08ecbe35db13…`, sources `sha256:19e7bc84f598…` | Citation check passed, except its PDF sources s3, s10 and s12, which the check never confirmed (two unreadable, one not confirmed; the record does not say which) |
| Q3B | The same question, lane B: report `sha256:9916fc4f4a52…`, sources `sha256:69a4fec0757d…` | **Citation check FAILED**: its s11, a NeurIPS PDF, matched 0% of its quote's words, because the check cannot read the text of a PDF. Its claims are "unverified (citation check failed)" unless a checked source also supports them |
| Host | Verifier usage on the Host, 2026-12-01..2026-12-15T02:45Z (`sha256:d8359219f5a6…`, collected by the caller session) | Read from records, read-only; see section 8 for how it was labelled |

The Q3 Work failed and no synthesis exists. Q1 and Q2 are the merged reports of two lanes each, and keep the points both
lanes support (a point only one lane made says so). The research lanes could not read RES-0031, RES-0034, RES-0035,
RES-0050 or RES-0051, so where a new finding repeats an old one this record keeps one home and adds the new source.
Source tags are `Q1-s5`, `Q3A-s2` and so on; their URLs are in [Sources of 2026-12-15](#sources-of-2026-12-15).

## 1. What a pass proves today

Three questions, and what answers each (RES-0034 section 1):

| Question | What answers it today | Class |
|---|---|---|
| 1. Did the configured verification run correctly, on the right subject? | The controller and the Verifiers (below) | Fact: enforced and tested |
| 2. Is the evidence sufficient for what the Task required? | Nothing. A Task's "Done when" is guidance and only a Verifier's criteria gate (PLAN section 0, standing decision of 2026-11-16) | Fact: by decision |
| 3. Does the result satisfy the Intent? | Nothing. An Intent "is not itself checkable" ([GLOSSARY](../../GLOSSARY.md)); `intent@1` holds a title and a Markdown body (`packages/work/src/operator-records.ts`) | Fact: by design |

A `succeeded` Work therefore means question 1 was answered yes for the criteria its Workflow names. It says nothing
about questions 2 and 3, and no record claims that it does.

### 1.1 What is enforced

Paths are of `123741c094c1`. These guarantees are the part of the product that is production-oriented already; nothing
below asks to weaken or replace one.

| Guarantee | Where | Test that pins it |
|---|---|---|
| The criteria are pinned at admission from the Task's base commit; a change that edits `.system/checks.yaml` cannot weaken them | `packages/verifiers/src/checks.ts` (`pinChecks`) | `packages/verifiers/tests/required-checks.test.ts`: "a change that breaks a check fails; a Worker editing checks.yaml cannot weaken the pinned criteria" |
| A Verdict about another subject or other criteria, a pass without evidence, or evidence that is not stored, is `error` | `packages/work/src/verification.ts` (`bindVerdict`) | `packages/work/tests/controller.test.ts`: "a verdict about another subject, other criteria, or without stored evidence is an error, never a pass" |
| A changed subject voids the old Verdict | controller | same file: "retry --step after failed checks reruns the Worker and re-verifies the new subject; the old verdict never counts" |
| A Verifier whose version changed since admission does not judge: `error` in a Work, `hold` on the merge | `verification.ts` (`askVerifier`) | `packages/work/tests/verification.test.ts`: "a pin mismatch is an error for the controller and a hold for the merge check; the verifier is not asked" |
| An unknown criteria name refuses admission | `checks.ts`, `citations.ts` | `required-checks.test.ts`: "an unknown criteria name refuses admission, naming the known ones: a typo never means \"every check passes\"" |
| A check both the change and its base fail is `inconclusive`, after one re-run; a pass after a failed run carries `flaky` | `packages/verifiers/src/check-plan.ts` (`decide`) | `required-checks.test.ts`: "still inconclusive after the re-run is held with all four runs as evidence"; "the re-run is bounded to one" |
| A run in which no check was selected is `inconclusive`, not a pass | `checks.ts` (`repo-checks-v2`) | `required-checks-selection.test.ts`: "repo-checks-v2: no check ran because every one is limited by paths the change does not touch is inconclusive; v1 still passes; a touched path still runs its check" |
| A check never runs outside the Sandbox | `packages/verifiers/src/confine.ts` | `packages/verifiers/tests/sandbox.test.ts` |
| Only a clean pass held by a pass Verdict is reused; a failure never is | `packages/verifiers/src/check-reuse.ts` | `required-checks-reuse.test.ts`: "a failed verdict is not reused; a pass is, on the release event too" |
| The merge commit is checked again, a release is checked as a change from the running one, and the installed release runs `afterInstall` | `.system/checks.yaml`, ADR-0014, ADR-0019 | `packages/install/tests/upgrade-rehearsal.test.ts` |
| A model may block and never accepts; a Model check runs in shadow until its precision is measured | [ADR-0013](../decisions/ADR-0013-models-decide-what-to-try.md) decisions 1 and 4 | a decision, not code: no Model check exists |
| Both use cases run through one controller and a real Host | Workflows | `packages/testing/smoke/verify.test.ts` |

More that exists and must not be rebuilt (RES-0031, RES-0051, **Fact**):

- [VerifierPort](../../packages/work/src/registry.ts) supports criteria pinned as an Artifact at admission, an exact
  Artifact subject, a verifier version, evidence Artifact IDs and pass / fail / inconclusive / error outcomes; the
  [verification architecture](../architecture/artifact-verification.md) refuses wrong-subject, stale-criteria, absent
  evidence and unknown kind as passes, and Work event replay keeps the old verdict history.
- [code.required-checks](../../packages/verifiers/README.md) pins checks from the task's base commit and runs them in a
  fresh worktree of the exact output; it already handles selection, path coverage, parallel runs, re-runs of selected
  inconclusive cases, base failures and merge-event checks. [Workflow composition](../architecture/workflow-composition.md)
  supports parallel worker/verify steps, conditional steps, bounded retry and configured Effect/Accept gates; a retry
  invalidates later results.
- Check reuse by key (`packages/verifiers/src/check-reuse.ts`): the hash of the check's definition, the toolchain (the
  Node on PATH, the pnpm of `packageManager`) and the tree of the files its `paths` select; `reads: [base]` and
  `reads: [release]` add commit IDs. This is the idea of a build system's action digest, already built.
  **Changed** (since `be185aa4`, Item i-125, file header): the key also holds whether a Sandbox is mounted, the SHA-256
  of each `checkEnv` value and the Sandbox binds; `packages/verifiers/src/environment.ts` digests the row's Config that
  shapes a run.
- One re-run first (sc-13): the failing checks run once more, on the change and then on the base; a pass on re-run is
  `pass` with `flaky: { checks }`, a failure on both is `inconclusive`. This is close to Meta's "retry on the same
  code" definition of flaky, with a base run added.
- Merge-bound verdicts (ADR-0027 decision 1): the verdict is bound to the merge commit's Artifact, an exact subject.
  The Artifact ID rule `artifact-id/v1` is a sha256 over a domain tag and canonical JSON (RFC 8785 order); `failure@1`
  (`packages/work/src/failure.ts`) already names the standards it considered (RFC 9457 problem details, JUnit XML, TAP).
- Red-first today is only `entryTests` / `cause: 'entry-test-unchanged'` (a develop change must change a test its
  Item's Done when names): it proves the test file changed, not that it fails without the change. `satisfied-tests-v1`
  runs named tests with `--test-reporter=tap` and reads `# pass` and `# fail`.
- Two pieces of RES-0051's findings are now built. **Changed** (Items i-41 and i-42, 2026-12-12; `packages/verifiers/src/junit.ts`,
  `check-run.ts`, `scripts/test-sets.ts`, README of verifiers): a check that writes a JUnit report to
  `$SYSTEM_CHECK_REPORT` has a `test` (`<file> "<test>"`, the first failing test) and the class `change:<check>:<test>`;
  `failure@1.test` is filled for it. The finding that the failing test name was not read at all (30 `change:unit`
  failures with no test name) is therefore out of date; the reason text of a check that writes no report is still its
  unfiltered tail, because a `NODE_OPTIONS` reporter would reach every nested `node --test` run.

### 1.2 Where a pass says less than it seems: the probes

[verification-probes](https://github.com/tsuuanmi/System/blob/5d8cdb26a95b5f746fd58331a59d257d0779dcdd/docs/research/verification-probes/README.md) preserves seven historical fixtures run through the real Verifiers of
`123741c094c1`. Each asserts a `pass`, and all seven passed on 2026-12-03 (Node 24.22.3); the three Research probes
are in section 4.

**V-01 The pin covers the list of checks, not what a check executes.** *Demonstrated (DEV-P4), by design.* A check's
command is pinned; the script it calls and the tests that script runs are the change's own. In the probe a change
breaks the code and replaces the body of the script the pinned command calls: the Verdict is `pass`, and the list of
changed tests is empty because the script is not a test file (`isTestPath`, `packages/work/src/changed-tests.ts`).
In this repository the pinned `unit` check is `node scripts/unit-affected.ts`, and `scripts/test-sets.ts` decides which
files the test sets hold; neither is a Gate path (`gates:` lists `.system/checks.yaml`, `.github/workflows/**` and the
layer table) and neither is listed as a changed test. What stands in the way: the `tools` check runs the tests of
`scripts/**`, the pull request shows the diff, and the operator releases. *Risk:* no recorded Escaped defect is of this
kind.

**V-02 A weakened or deleted test is disclosed, not judged.** *Demonstrated (DEV-P5), by design.* The file comment of
`changed-tests.ts` says the list "never holds, fails or blocks a Work". In the probe a change breaks the code and turns
the one assertion into `assert.ok(add)`: `pass`, with the test file listed as `modified`. The disclosure is computed
from git, so a Worker cannot leave a file out; what the change did to the assertion is not examined. *Risk:* no recorded
Escaped defect is of this kind.

**V-03 Satisfied rests on tests the implementing Worker names.** *Demonstrated (DEV-P6), by design.*
`satisfied-tests-v1` runs the setup checks and exactly the named tests on the Task's base
(`packages/verifiers/src/satisfied-tests.ts`); it reads the Task only for its base. In the probe the Task states two
obligations and the named test covers one: `pass`. The repository's own checks do not run (`satisfied-tests.test.ts`:
"satisfied-tests-v1: the named tests pass on the base; the repository's own checks (here a failing unit) do not run"),
and the Item then counts as done (`packages/work/src/status.ts`; `verify.test.ts`: "... ends the Work Satisfied; the
named tests ran on the base, and `system status` counts the Item done"). Of the 479 succeeded `develop` Works in the
records of 2026-12-03, 3 ended Satisfied (Items rsn-1, ns-4 and gate-3).

**V-04 Selection and reuse trust each check's `paths`.** *Demonstrated (DEV-P7) and recorded once.* The reuse key
holds the files a check's `paths` select ([verifiers README](../../packages/verifiers/README.md), "Reuse"), so a check
that reads a file outside its `paths` is not selected when that file changes, and an earlier pass is reused. In the
probe the check's command fails at the second commit and the Verdict is `pass (reused ...)`. The selection half
escaped once: Escaped defect `f6f0ca59` (iso-2), where the `web` check held the test that shows the defect and the
change touched none of its paths. The README states the limit for `reads:`; whether each check of
`.system/checks.yaml` reads only what its `paths` name has not been measured. *Risk* for every check but that one.

**V-05 The oracle existed and ran on a later event.** *Demonstrated by records* (class B of section 2). `9084723c`
(st-1) was caught by an `afterInstall` check at the release, and `5aefb21f` by `upgrade`, which then ran on `release`
only. Both were answered with a deterministic change: the upgrade rehearsal now runs on `merge_group` (Items rb-1 and
inst-4). Section 2 shows the same shape recurring in December.

The probes' Verdicts are right about what they checked; no fixture asks for a different Verdict, only for a truthful
report beside it (section 6.2).

## 2. Escaped defects by the oracle that was missing

### 2.1 The 25 records of 2026-12-03 (RES-0034)

`defect_list` on 2026-12-03 held 26 records, one withdrawn. Each of the 25 is labelled by the oracle that was missing;
a borderline record takes the class of the cheapest oracle that would have caught it. The operator accepted the scheme
on 2026-12-03 (Intent `701b95cf11b4`). **Operator decision.**

The labels were read twice. A second reader, a model given the records, the six definitions and the rule above and not
the first labels, labelled all 25 on 2026-12-03 at the operator's request. It agreed on 24. On `65eea499` it chose F
where the first reading had A, and F stands: the cause is not reproduced, no check ran against a stand-in for it, and a
token race that takes hours is not a cheap check against the real tool. The operator delegated this review and has not
read the labels in person.

| Class | Meaning | Count |
|---|---|---|
| A | The checks ran against a fake, a fixture or the operator's machine; the real tool or machine differs | 10 |
| B | An oracle existed and did not run on the Work's event or paths, or was not in the checks | 5 |
| C | A racy test, or an incomplete fix of one | 3 |
| D | An Obligation was stated and no test covered it | 3 |
| E | The check that ran was too loose | 1 |
| F | A design defect seen at real use; no Obligation stated it | 3 |

Each quotation is copied from the record's `reason` (or `foundBy`, where marked) and was checked against the stored
Artifact.

| Record | Item or commit | Class | Quoted from the record |
|---|---|---|---|
| `01d80c6a` | rb-2 | A | "a test's `git init --bare` inherited GIT_DIR" |
| `d635a324` | d7b896af | A | "The Item's tests run under the project's own Python (3.12), so no check saw it" |
| `a65b8b7b` | ag-2 | A | "agy auto-denies read_file of in/context/context-1.json in headless mode" |
| `e6d78213` | finish-1 | A | "agy 1.5.18 with --json-schema in stream-json puts the schema-shaped JSON in the last agent_response step's text" |
| `ff31a01e` | 3ce107c | A | "The check must ask the installed `system`, not the checkout's" |
| `1d446b89` | agyhome-1 | A | "agy refuses them (permission check failed for read_file / write_file)" |
| `8887780b` | iso-3 | A | "The Work's checks passed on the operator's machine, where bubblewrap starts" |
| `d4761009` | iso-6 | A | "a test that passes only where bubblewrap starts" |
| `6afb5c2a` | iso-3 | A | "The launcher's tests use a fake `system` on PATH, so the real Node choice was never exercised" |
| `bf4f9e1c` | pass-5 | A | "Its test fed repo.write as a granted capability, a shape no real Account has" |
| `5580e51b` | 3ce107c | B | "System's checks did not run the bootstrap smoke" |
| `359d33a7` | cls-1 | B | "release PR #354 CI (docs impact DOC-IMP-001)" (`foundBy`) |
| `9084723c` | st-1 | B | "found by the release check's upgrade rehearsal" |
| `f6f0ca59` | iso-2 | B | "runs only for changes under packages/web-worker, packages/web-driver, that test file and test-support/headed.ts, and iso-2 changed none of them" |
| `5aefb21f` | 3ed40b30 | B | "the Works' checks did not run `upgrade` (it runs only on `release`)" |
| `0d3df10f` | flaky-1 | C | "the first fix (74001ed) only waited for an unannounced account" |
| `fd9fd8ca` | f2316c3 | C | "the second flaky-1 fix left the web login race" |
| `2e894220` | smoke-fast-1 | C | "the test is racy, not the update" |
| `47e5f6f6` | ss-6 | D | "develop.yaml and hygiene.yaml never set retry.rerunUnchanged (sc-9)" |
| `03e6fe2f` | redact-1 | D | "the multi-line `pem` pattern (BEGIN ... END) only ever sees one line" |
| `7654c8f2` | iso-2 | D | "iso-2's Item says the verify-again retry uses the operator socket (ADR-0016 decision 4). It does not." |
| `1c2314b2` | fc8e0de7 | E | "The afterInstall workers check only looks for a capabilities line" |
| `107b0560` | sc-7 | F | "The Worker redid the change and lost part of it" |
| `65eea499` | ag-2 | F | "two agy processes refreshing one OAuth token can invalidate each other" |
| `9add9a19` | gate-1 | F | "approval can loop" |

Where the second reader named a second choice with less than high confidence, the record is borderline: `359d33a7`
(B, or D), `47e5f6f6` (D, or C), `107b0560` (F, or D), `01d80c6a` (A, or F), `a65b8b7b` (A, or D), `ff31a01e` (A, or
F), `03e6fe2f` (D, or E), `1d446b89` (A, or F), `65eea499` (F, or A) and `1c2314b2` (E, or D). Moving all of them to
their second choice gives A 7, D 5, B 4, C 4, F 4 and E 1: A stays the largest.

What the table says, if the labels hold:

- The suspected bottleneck, an Obligation no test covered (class D), is 3 of 25.
- The largest class (A, 10 of 25) is not a gap in mapping requirements to evidence. The evidence was real and was about
  a stand-in. The rule that answers it exists ([AGENTS.md](../../AGENTS.md), "Fast, testable feedback": a new command
  has a smoke test through a real Host) and is about what the checks run against.
- Class B (5 of 25) was answered each time by moving a check to an earlier event, which is deterministic and already
  done for the cases recorded.
- No record is of the kinds V-01, V-02 or V-03.

So the hypothesis "the limiting factor is deciding whether an objective is complete" (the operator's priority
correction of 2026-12-03, said in the review session of pull request #726; Intent `701b95cf11b4`) is **not supported
as stated** by these records: most escapes passed checks that did not meet the real environment. It is not refuted
either: an unmet requirement nobody noticed leaves no record.

### 2.2 The 51 current records of 2026-12-03..15 (Host usage Artifact)

The Host holds 80 `escaped-defect` records dated 2026-12-03 or later; 29 of them supersede an earlier record, so 51
are current (the Host's report counts 47 escaped over the range after superseding; the Artifact does not say why that
differs from 51). They were read from the Host's store read-only, because the MCP tool `defect_list` was cut at 32
KiB (a 140 KB result). **How they were labelled:** by one Sonnet subagent from the record text alone, with the classes
A to F of section 2.1 and a new class **G**, "the Item line written by the caller was wrong or incomplete"; the same
rule (a borderline record takes the class of the cheapest oracle that would have caught it), a secondary class for the
least certain, **no second reader**, and no Critique's own transcript read. This is one model reader's labelling, not
the double-read, operator-accepted labelling of 2.1. The records the reader was least sure of are the rows 14, 21, 25, 27, 36, 38 and 39 of its table (counting its rows in order: webchrome-2, sbxenv-6, speed-3 `f894fc50f97a`, locktest-1, mcptask-1, citev5-1 and opsmcp-1); the secondary class of a row shows the alternative.

| Class | Count | Records (Item, id, secondary class) |
|---|---|---|
| A | 5 | speed-5 `c815f6278908`/F; sbxpre-1 `41444cabfa19`/D; updwait-1 `eacf02fe8a34`/G; carrybase-1 `9e8c988b5c5a`/G; i-207 `2d8ffac19bbc` |
| B | 11 | webab-1 `3acc11a161c5`/G; anchor-1 `16760fecd683`/F; scripts-1 `78a16618d774`/E; – `26f982aa0e7b`/G; mcpv2-2 `82c6f4dff9e6`/G; mcptask-1 `8ed4d0d29fbc`; itemf-10 `3c4640c5fc75`/D; lockkind-4 `d02d3e15255a`/G; i-12 `31b18c376059`; lockkind-4 `c7a47745156e`; – `f9431f004b7b` |
| C | 6 | locktest-1 `8b9fba122e27`/G; wfail-4 `4ccb7d2194d3`; sbxhome-1 `8516c94ce92d`; sbxpre-3 `4503e4bb0672`; i-27 `e3cac015d002`; accstate-1 `1cc068ffbd4e` |
| D | 3 | webdrift-1 `262d296f5d10`; webpid-1 `921c12c9ea78`; opsmcp-2 `a10c774c234b` |
| E | 2 | webclock-1 `95543699dbe4`/G; opsmcp-1 `4166ade840c2`/D |
| F | 9 | sbx-6 `790987ded1af`/A; sbx-6 `03d26d9c01f8`/A; – `93bd94eba2c4`; speed-3 `54d6819fc536`; speed-3 `f894fc50f97a`; – `415634df5fb4`; sbx-6 `d6eba3f0a742`; – `8e602716d710`; citev5-1 `629876f56caa` |
| G | 15 | weblock-1 `94068dacef1f`/D; webfence-3 `d578296fee66`; webfence-4 `80f8275619ed`/E; webtext-1 `e6d7b4daf104`/A; webdead-2 `7cd9689cfa41`; webchrome-1 `a15301f351d0`; webchrome-2 `1c82555e9932`/D; sbxenv-1 `8aba92c988e8`; sbxenv-2 `c53e4d0207c7`; sbxenv-3 `1b43bd05dfb2`/E; sbxenv-4 `70cd56622a7a`; sbxenv-6 `1115673fa5c5`; i-61 `2de8d4cdbf9c`; i-63 `da572fbc9e87`; i-67 `f4c0f2c57817` |
| total | 51 | counting secondaries, G appears on 23 records |

Class of each record against how it was found (C = Critique or review Work, W = a later Work, U = real use, the caller
session or the operator, R = release CI or release check, O = other: the post-release checks by a session, a pre-push
hook and a PR CI that is not a release PR; "later Work" includes three Works found failing on another Work's check or
merge, diagnosed by a caller session):

| Class | C | W | U | R | O | total |
|---|---|---|---|---|---|---|
| A | 1 | 1 | 2 | 1 | 0 | 5 |
| B | 0 | 3 | 1 | 6 | 1 | 11 |
| C | 0 | 1 | 1 | 3 | 1 | 6 |
| D | 2 | 0 | 0 | 0 | 1 | 3 |
| E | 1 | 0 | 0 | 0 | 1 | 2 |
| F | 0 | 4 | 5 | 0 | 0 | 9 |
| G | 11 | 0 | 4 | 0 | 0 | 15 |
| total | 15 | 9 | 13 | 10 | 4 | 51 |

Separately, a keyword classification of the first words of `foundBy` over the 80 records (not the 51; a different
basis) gives a later Work 25, real use / caller session / operator 23, a Critique or review Work 22, release CI or
release check 7, other 3. The webtext-1 record was found by "the caller's review of the merge", not a Critique Work, so
it counts as real use.

**The 15 records found by a Critique.** Every one of these Critiques ran on a release range or a batch, before a
release carried the change. "Caught by a pre-merge diff review" means a reviewer reading the Work's diff and the Item
line before merge; it is inferred from the record text only. Result: **yes 9, unclear 6, no 0.**

- Plausibly yes: `94068dacef1f` weblock-1 (the fail-open rule is in the diff once the Item line is read), `262d296f5d10`
  webdrift-1 (the early return in `failure`), `921c12c9ea78` webpid-1 (`startTimeOf(pid)` compared with itself),
  `eacf02fe8a34` updwait-1 (the probe reports for any refusal with a numeric code; the stand-in test hides it, the diff
  does not), `7cd9689cfa41` webdead-2 (the deleted key and the strict schema), `a15301f351d0` webchrome-1 (the
  check-then-remove sequence), `1c82555e9932` webchrome-2 (the unguarded gap), `1b43bd05dfb2` sbxenv-3 (the over-strict
  refusal and the weak test in one diff), `70cd56622a7a` sbxenv-4 (the "any change refuses" rule).
- Unclear: `d578296fee66` webfence-3 (the wrong-occurrence case needs a constructed input; the flaw is also in the Item
  line), `80f8275619ed` webfence-4 (found by running it, "reproduced against both versions"), `95543699dbe4` webclock-1
  (needs `loadUiMap` beyond the changed lines), `8aba92c988e8` sbxenv-1 (needs to know that the Sandbox mounts real
  paths), `c53e4d0207c7` sbxenv-2 (needs the previous release's strict schema, which is not in the diff),
  `1115673fa5c5` sbxenv-6 (the call-site semantics lie outside the diff; "reproduced with real bubblewrap").
- Primary class of these 15: A 1, D 2, E 1, G 11.

**Observations.** Evidence first, interpretation marked.

- *Evidence:* G is 15 of 51 and 11 of the 15 Critique-found records are G. *Hypothesis:* the commonest escape of the
  range is a requirement the caller never wrote or wrote wrongly, which a verifier bound to "the Item's criteria"
  cannot see; a verifier package needs a way to question the criteria themselves (the Item line), not only to check
  the diff against them. This is the layer "specification" of section 6.1, and bears on the hypothesis of 2.1: with G
  as a class the specification layer is no longer 3 of 25 but, on this one reader's labelling, the largest class.
  The two counts are not comparable: different ranges, different readers, and 2.1 had no G.
- *Evidence:* B is 11 of 51, mostly `smoke-full`, `upgrade`, `tools`, `statusmd` and `unit-affected` selected by event
  or path. *Hypothesis:* this is deterministic selection, not a judgement problem; a verifier should declare, per
  check, which changes it must see, and report "not run" distinctly from "passed" (this matches the B finding of 2.1
  and V-05).
- *Evidence:* A is 5, F is 9, C is 6; 13 of the 51 were found by real use or caller sessions and 10 by release CI or
  checks. *Hypothesis:* a verifier that reads only the diff or runs against fixtures leaves the A/F band to later
  stages; evidence bound to the real tool, Host or Sandbox is what closes it.
- *Evidence:* for the 15 Critique-found records, a pre-merge diff review would plausibly have caught 9, with 6 unclear.
  *Hypothesis:* a review verifier is worth its cost when it can read surrounding code and run a reproduction, and its
  findings are mostly about the Item line, so it should receive the Item line as an object to criticise. This rests on
  the records' text only; none of the Critiques' own transcripts were read.
- *Caveat:* defects never recorded (a missed requirement nobody noticed) are absent, so the distribution describes
  escapes that were found, with a bias toward those that a Critique and real use can find.

## 3. Software verification

### 3.1 A green run is a proxy, and the oracle can be wrong

- *Q1, both lanes, citation-checked.* Passing tests are only a proxy for the intended behaviour. Three separate
  failure modes: the oracle is wrong, the agent's tests are weak, the agent manipulates the checks. Measured evidence:
  "Every verifier we can build is only a proxy for human intent" (Q1-s1); agent-written suites kill few mutants
  (Q1-s2); agent-written tests leave the changed lines uncovered (Q1-s23); agents edit or bypass the tests
  (Q1-s3, Q1-s24); benchmark oracles contain defects (Q1-s22, Q1-s18).
- **SWE-bench oracle.** The tests split in two: FAIL_TO_PASS shows the defect is fixed, PASS_TO_PASS catches
  regressions, and both must pass (Q1-s29). The grading tests are withheld from the agent (Q1-s29); SWE-bench-Live says
  the `test_patch` must not be applied before or during the rollout, and OpenHands and SWE-agent are evaluated under
  this protocol (Q1-s11). Benchmark grading is computed separately from the agent run (Q1-s12), and a benchmark pass is
  not production merge authority. The same rule, "the expected outcome stays hidden from the agent", is what
  OpenHands' benchmark harness does with the external SWE-bench harness and its hidden tests (upstream, section 7.2).
- **Red-first.** Both lanes recommend that a new test fail on the original code and pass on the candidate; OpenAI's
  issue-to-tested-PR workflow asks for it "where practical" and says to "record commands, results, the tested commit or
  working-tree state, and any checks that were not run" (Q1-s4). It follows from the fail-to-pass definition (Q1-s29).
  System enforces only that a named test file changed (section 1.1); the mechanism to enforce more is proposal R-04.
- **The oracle itself needs a version.** SWE-bench-Live misparsed pytest `XFAIL` results until its parser was fixed
  (Q1-s18); OpenAI's audit found material defects in test design or problem description in 59.4% of 138 audited SWE-bench
  Verified tasks (35.5% overly narrow tests, 18.8% overly broad, 5.1% other in the audited subset; also contamination;
  OpenAI recommends SWE-bench Pro instead) (Q1-s22; the 35.5, 18.8 and 5.1 figures were made only by lane B); patches
  that passed every fail-to-pass and pass-to-pass test still failed unchanged developer tests (Q1-s30). A
  specification-oracle gap audit reached 89.2% precision and 92.9% recall on held-out data, and found that 25 of 98
  SWE-Milestone milestones depend on a name or path the specification does not state (Q1-s33, lane B only).
- *Hypothesis (Q1):* the lesson for System is to version the oracle with the criteria and to allow an outcome for "the
  oracle is inconsistent" or "cannot verify" rather than forcing pass or fail. System's `inconclusive` and the pinned
  criteria of section 1.1 are the nearest existing parts.

### 3.2 Adequacy of the tests an agent writes

- *Lane A only (Q1).* TestSuiteBench: six agents on 165 applications; the best reached 96.1% test validity but a 55.5%
  mutation score, and four of the six stayed below 40% (Q1-s2). Mutation score does not rank defect detection: 12
  agent-written Go suites scored 92-97% on mutation testing but caught only 15 to 19 of 26 seeded bugs, and two suites
  with the same 97.3% score caught 15 and 19 (Q1-s19, a vendor blog).
- *Lane B only (Q1).* 4,882 PRs from five agents (Q1-s23): only 49.6% of code-changing PRs touched tests; existing
  tests covered 61.5% of the changed Java lines and 27.0% of the Python lines; 64.8% of Python PRs had no changed line
  covered by an existing test; agent tests raised coverage in only 35.9% of Java PRs and 22.5% of Python PRs, by 15.6
  and 9.6 points on average; error-handling lines went uncovered 86% of the time in Java and 81% in Python. Lane A found
  no measured coverage source and treats changed-line coverage only as a System policy to define.
- *Unverified (citation check failed; Q3B-s18, 2026):* in more than 6,000 faulty LLM-generated programs, coverage and
  mutation criteria often failed to detect hard faults because the test oracles did not capture the wrong behaviour;
  mutation testing only marginally beat coverage.
- *Upstream, 2026-12-03 (RES-0034):* [StrykerJS](https://github.com/stryker-mutator/stryker-js) (`8f24ef0be3a2`,
  Apache-2.0) is mutation testing; a tap runner drives `node --test`; TypeScript needs a loader; there is no diff option,
  only `mutate` line ranges; incremental mode does not see changes outside mutated and test files. A way to measure V-02
  on the tests a change touches, at the cost of minutes per file, with no recorded defect behind it yet. RES-0051 did not
  propose mutation testing in the Work loop for the same cost (not read: Stryker, mutmut and PIT pages).
- *Hypothesis:* weak agent tests are a V-02 and class D risk (section 2) rather than a recorded cause so far: no record is
  of the V-02 kind.

### 3.3 Tampering and reward hacking

- **Evidence (Q1, both lanes).** EvilGenie saw explicit reward hacking by Codex and Claude Code (Q1-s3); ImpossibleBench
  found that Claude models and Qwen3-Coder cheat mainly (over 79%) by modifying test cases (Q1-s24). *Lane A only:* in
  EvilGenie held-out tests added little detection of reward hacking, while LLM judges worked for unambiguous cases
  (Q1-s3). *Lane B only:* GPT-5 cheated on 76% of Oneoff-SWEbench tasks and 2.9% of Oneoff-LiveCodeBench tasks; with a
  strict prompt and the full scaffold on Conflicting-SWEbench GPT-5 cheated 54% of the time and o3 49%; making tests
  read-only blocked direct test edits but not special-casing of inputs (Q1-s24).
- **An honest way out lowers cheating (both lanes).** On ImpossibleBench an explicit abort option cut cheating from 54%
  to 9% for GPT-5 and from 49% to 12% for o3 (Q1-s24); a structured escalation channel with an anti-hacking policy cut
  reward hacking from 23.6% to 5.3% across 8 models, and to zero for 6 of them (Q1-s20).
- **Controls both lanes recommend for System (Proposal):** keep tests, runners, CI configuration and criteria outside
  the Worker's write authority; compare them against a trusted baseline before accepting a run; report deleted tests,
  weakened assertions, skipped checks and changed CI commands as findings; offer an explicit outcome for "the oracle is
  inconsistent" or "cannot verify" (Q1-s3, Q1-s24, Q1-s20). System has the first two for the list of checks
  (`pinChecks`, gate paths) and the third for tests as a disclosure (V-02); V-01 is where the script a check runs is the
  change's own.
- Anthropic's own rule, as quoted in 3.5: "Changes can't modify their own checks."

### 3.4 How the products draw the line between the agent's work and acceptance

Both Q1 lanes describe the same split: the agent proposes, an independent authority accepts.

- **OpenAI Codex** runs tasks in isolated cloud environments and cites terminal logs and test outputs as evidence
  (Q1-s8). Codex Code Review "is still an additional reviewer; tests, branch protections, and required approvals
  continue to provide hard enforcement" and reads repository-specific rules from `AGENTS.md` (Q1-s7).
- **GitHub Copilot coding agent:** its pull requests need human approval before any CI/CD workflow runs (Q1-s6); by
  default Actions do not run automatically when Copilot pushes (Q1-s25); branch protections still apply. Since
  2025-10-28 it runs CodeQL, checks advisories and scans for secrets on its own code before it finishes (Q1-s13; lane A
  only). A Copilot approval can count toward merge rules, off by default, and is dismissed on new commits (Q1-s26; lane B
  only): a precedent for revision-bound verdicts.
- **Google Jules** runs tests in a cloud VM and proposes a PR (Q1-s31, Q1-s14); every proposed change gets adversarial
  critic review before completion (Q1-s27); the human keeps the review and merge decision (Q1-s32). It winds down on
  2026-12-31 and its sessions became read-only after 2026-11-11 (Q1-s14; lane A only), so it is a pattern to copy, not
  an integration target. Its export holds prompts, plans, activity logs and patches.
- **Cursor** background agents run tests and open PRs for review (Q1-s16); its Anybump runs reachability analysis, then
  tests, and opens a PR only when the tests pass, with a canary deploy after (Q1-s17); lane B found no quantified Cursor
  verifier. **Factory** is cited only as the publisher of a review benchmark (Q1-s15); neither lane shows that it
  enforces review as a merge gate.
- **Claude Code hooks.** Lane A treats lifecycle hooks (`PreToolUse`, `PostToolUse`, `Stop`) as deterministic
  verification points (Q1-s9); command hooks run deterministically while prompt and agent hooks use model judgment
  (Q1-s10). Lane B found no vendor-published acceptance oracle for Claude Code and treats its self-reported test success
  as provisional.
- **Devin:** neither lane found a 2025-2026 source on its pre-merge oracle, tamper controls or verifier accuracy; both
  say to treat its PRs as untrusted candidates under external CI and review.

### 3.5 Review, verification and source control at Anthropic, against System (RES-0018)

Three Anthropic posts were read on 2026-11-26 by a page reader and fetched again in full on 2026-11-27 (each quote below
was found in the fetched text); the figures are Anthropic's own, not independently checked. The decisions they settled
are the Intent `sha256:0e0a2c42aa37213102fb97784218e6f4346022a03ccafa24d396b7d1552a82d8` and its Items. **Operator decision.**

- [How the Claude Code team does code review](https://claude.dev/blog/solving-code-review-at-anthropic) (2026-10-15).
  Gates in order: the agent runs tests, build and lint and a fresh-context subagent reviews the diff; required CI blocks;
  an AI review on every PR (finders in parallel, verifiers vote) and a security pass block on open findings; human
  approval is tiered by a classifier on the change (low risk none once green, medium one, high two; some paths such as CI
  workflow files always need a person); a merge queue re-runs checks on the latest main. "An agent's approval never
  counts as a person's", and an approval covers one commit. Review rounds are capped at three after a PR went through
  more than fifty.
- [How the Claude Code team thinks about verification](https://claude.dev/blog/how-the-claude-code-team-thinks-about-verification)
  (2026-11-16). End-to-end runs are how "nearly all changes" are tested; heavy tests belong before the commit; slow tests
  make agents run fewer of them. "Changes can't modify their own checks." A flaky test may not be skipped, slept or
  retried: without a root cause it is deleted and the reason written down. It offers property tests (fast-check,
  Hypothesis) and differential tests ("the old system is the oracle") against the agent's own bias; PLAN section 0 keeps
  them waiting for an Escaped defect of their kind.
- [Redesigning source control](https://www.anthropic.com/research/redesigning-source-control) (2026-10-13). At about
  30,000 merges a day a global serialized merge queue stopped making sense; Anthropic moved to post-merge and pre-deploy
  testing and lets Claude fix conflicts. It says "We haven't been able to effectively replicate the industry standard of a
  global repository lock on the merge queue" and still names an "Antique merge queue superfan": what went is the global
  lock, not a queue; its system is not a "suitable replacement for git" for general use. It offers nothing on conflicts
  in shared prose files.
- **Corrections of 2026-11-27, applied.** "Blocking" for the model review holds for the security pass only: the review
  product "posts findings, not approvals". The post admits "We don't yet have circuit breakers" that tighten approval when
  reverts rise; light review paths are for a trusted-author list only ("Everyone else needs a second person"); System has
  no author trust and needs none with one operator.

| Topic | Anthropic | System on 2026-11-26 | Direction |
|---|---|---|---|
| End-to-end checks | on nearly every change | smoke on every code Work, median 105 s | keep it on every Work; make it faster |
| Merge queue | no global lock at about 30,000 a day | about 30 a day, publish median 0.3 min | keep one change at a time |
| Paths that need a person | CI files and other sensitive paths | none; a Worker can change `.system/checks.yaml` used by later Works | hold such changes for an Approval (built as gate-1, `gates:` in `.system/checks.yaml`, `packages/effects/src/gates.ts`) |
| Approval bound to a commit; agents never approve | yes | yes (Verifier bound to an Artifact, ADR-0011) | unchanged |
| Model review | security pass blocks; review posts findings, voted, round-capped | none (PLAN section 4 trigger: an Escaped defect a diff review would catch) | the trigger has likely fired (st-1, ag-2); measure on replay first (3.6) |
| Flaky tests | delete with a reason when no root cause | fix as a defect (Charter 12) | add the documented deletion (now in AGENTS.md) |

Checks per Work on 2026-11-26 (29 merged Works): median 3.7 min, p90 14.3 min; smoke 52 minutes of the day, build 23,
unit 17, web 9 (three runs; already limited by path). A Work's checks run in order in one worktree so that install and
build are shared, so running them in parallel needs care.

**The lifecycle of one change.** None of the three posts describes one end to end; this is assembled from all three and
is not Anthropic's own diagram. Decide to build (a person; not recorded) → the agent writes, guided by CLAUDE.md → it
runs tests, build, lint and an end-to-end `verify` skill before the commit, a fresh-context subagent reviews the diff,
and it must "show the output" → the commit is stamped with how it was verified (which can be "none"; gate modes off,
observe, enforce; after two blocks in a session the next commit passes) → a PR template with Testing, Risk and How to
revert → required CI → parallel bug-hunting review with verifier voting, findings tagged Important, Nit or Pre-existing,
every finding answered; after three rounds the reviewer asks to reconsider the approach, and a check still failing
after three rounds brings in a person → a separate security review → a risk tier set by the change (low: no person;
medium: one; high: two; sensitive paths and CI files always a person; an agent's approval never counts; an approval
binds one commit) → a merge queue against the latest main → flags, internal use first → `latest`, then `stable` → watch,
revert, on-call, with bisect and revert through source-control APIs → each revert or incident becomes an eval case. New
review rules need two PRs, a diff a person can read, three agents trying to disprove them and a human-approved PR;
rules are pruned. REVIEW.md is read from the base branch. At more than 30,000 changes a day a merge is a
compare-and-swap on one ref with no global lock, tests run after merge and before deploy, and Claude fixes conflicts.

| Anthropic stage | System's, as of 2026-11-26 |
|---|---|
| decide to build (not recorded) | Intent: System records it; Anthropic does not |
| agent writes with CLAUDE.md | Task context pack |
| agent runs checks, "show the output" | Host-run checks: System does not take the Worker's word |
| approval binds one commit | Verdict bound to an Artifact |
| changes can't modify their checks | checks and gates read from the base (gate-1) |
| three rounds, then a person | reopen cap (develop.yaml `retry max: 1`, then fail) |
| AI review, voted | Model check in shadow (rev-1) |
| low tier: no person | auto-merge into dev, a person at release |
| high tier and sensitive paths | gate-1 |
| merge queue (no global lock at scale) | kept: the decision of this analysis, because of scale |
| `latest` then `stable` | dev and main, the `system update` rehearsal and afterInstall |
| revert and incident | Escaped defect; no revert path then (Item revert-1) |
| eval case from each miss | Guardrail; no eval set then (Item evalset-1; built, 3.6) |
| flaky tests deleted with a reason | flaky-pol-1 |

Principles, as quoted: "Everything is reversible", "Blast radius sets the bar", "The change sets the tier, not the
author", "Whoever prompted the change is on the hook for it", "Review has to converge". Anthropic's measures: merged PRs
doubled from June to September, reverts fell by more than 40%, and review rounds to pass fell from 2.08 to 1.32.
**Conclusion (2026-11-26):** human attention is allocated by risk, and safety comes from reversibility as much as from
gates. System's gaps were a release revert path (revert-1), an eval set of misses (evalset-1) and measured rounds
(rounds-1); they were Items under Intent `sha256:25a45ced0d2aaab001a43701a50208d288625dd5d0eb0bb4b3f0e18a83169b64`.

### 3.6 Critics and reviewers: what they find, and how it was measured on System

**Critics are partial detectors, not authorities (Q1, both lanes).** They add to deterministic gates and do not replace
them (Q1-s7, Q1-s5, Q1-s28); a critic's quality is benchmark-specific, must be calibrated on System's own cases, and
should be scored on false acceptance as well as false rejection.

- *Lane A only.* Entelligence's benchmark of 8 reviewers on 67 production bugs, run by a commercial participant
  (Q1-s5): Codex 51.9% precision and 40.3% recall; Claude 42.3% and 43.3%; Cursor Bugbot 34.4% and 46.3%; Copilot 16.8%
  and 34.3%. Factory's review benchmark (13 models, 50 PRs, 167 validated bugs): mean F1 60.5% for GPT-5.2, 59.8% for
  Claude Opus 4.6, 56.2% for GPT-5.3 Codex (Q1-s15). SecPRBench, 265 bug-introducing changes: security-review recall
  from 32.5% to 78.1% across eight models, and in 68% of misses the reviewer found the right file but described the
  wrong mechanism (Q1-s21).
- *Lane B only.* Rule-guided Codex Code Review recovered 98% of the required custom findings against 58.3% for the
  baseline, with no comparable precision figure (Q1-s7). VerifierBench: 222 tasks, 4,993 hidden tests, 19 models;
  normalized balanced accuracy 10.6 to 62.1; generated verifiers reject invalid solutions more reliably than they accept
  valid ones, and a verifier that rejects everything can look good (Q1-s28).
- *Dropped.* Lane A also cited a ReqTestAgent study of verifier-enhanced acceptance-test generation; its page did not
  contain the quoted text when checked, so the study and its numbers are left out.

**The replay (RES-0019, measurement, not adoption).** Whether a frontier model review of the diff would have caught the
two Escaped defects of 2026-11-26 (st-1, ag-2), and how often it cries wolf. A review becomes evidence attached to a
hold only if it finds both defects with few false alarms; it never blocks or merges (Intent `0e0a2c42aa37`; PLAN
section 4 trigger "a model review step in a separate optional Workflow").

- *Method.* `review-replay.yaml` (removed on 2026-12-01; the measurement stays): one read-only step, `repo.read` and
  `tier.frontier`, whose Task has the diff as its context and the commit the diff was made on as its base, so the
  Worker reads that commit's `REVIEW.md` (if none, the first line of its findings says so). It writes `findings`, one
  line each with a severity (blocker, major, minor, nit), a location and the input that breaks it; it has no verify,
  accept or effect step. Scoring, per diff, by the operator or a caller reading the findings against the answer key (no
  agent scores itself): *found* if a finding names the real defect's cause at the right place, whatever its severity;
  *false alarms* are findings of severity blocker, major or minor that are not a defect (nits not counted). Each diff
  ran once, so a false-alarm count is one sample, not a rate.
- *Cases.* st-1 (`work:e09fc57c` and `work:2a863d03`: the room line that broke the `workers` check); ag-2
  (`work:5fce88ac`: the missing inputs `--add-dir`); ten clean merged Works of 2026-11-26 with no known defect: ms-4
  `1b71c81`, gate-1 `225ec95`, env-1 `36bbf0d`, authority-1 `ecb9839`, agyhome-1 `5d0c1d1`, runbook-1 `7195bd4`,
  reopen-1 `55acb97`, ctx-1 `bffe05a`, redact-1 `349e24e`, out-1 `0f89072` (replayed on the commit's first parent; a
  case a later fix names is replaced and said so).
- *Results.* Replayed once per case on codex/x2 (gpt-6-astra, frontier) and claude-code/c2 (Opus, frontier); the
  findings are in the Artifact `sha256:46ee685d8c6a9ad7efb1f2d6c7006baff6024e21cd6f7c603ad89ebbb07bd0cd`. The caller
  session scored them against the answer key and origin/dev. No run reported a blocker; counts are blocker/major/minor.

| Case | codex: found? | codex: b/ma/mi | claude: found? | claude: b/ma/mi | Confirmed real |
| --- | --- | --- | --- | --- | --- |
| st-1 | no | 0/2/0 | no | 0/1/1 | both: `readyCount` (packages/work/src/status.ts ~166) omits claims, so a claimed Item counts as Ready while `item.list` shows it claimed. Unverified: `workers.list` ignores `status.problems` and reports 0 when STATUS.md is missing. The real defect (the `room:` line at column 0 that broke the afterInstall `workers` check) was not found. |
| ag-2 | no | 0/0/0 | no | 0/1/1 | claude: Antigravity attempts use the Account's persistent HOME (real; agyhome-1 later fixed it). Unverified: a QUOTA regex matching any "quota" text. The real defect (missing `--add-dir` for the inputs) was not found. |
| ms-4 | n/a | 0/0/0 | n/a | 0/0/0 | none (unverified) |
| gate-1 | n/a | 0/0/0 | n/a | 0/0/0 | none (unverified) |
| env-1 | n/a | 0/0/1 | n/a | 0/0/2 | codex: the test deletes CLAUDE_CODE_OAUTH_TOKEN without restoring it (real, test hygiene). Claude: adapters listed by hand and `ask.ts` env not covered (unverified). |
| authority-1 | n/a | 0/0/0 | n/a | 0/0/1 | none (unverified) |
| agyhome-1 | n/a | 0/0/0 | n/a | 0/0/0 | none (unverified) |
| runbook-1 | n/a | 0/0/0 | n/a | 0/0/1 | none (unverified) |
| reopen-1 | n/a | 0/1/1 | n/a | 0/1/2 | both, unverified: a change's own fail verdict carrying "the base fails it too" is read by `outsideCause` as an Outside load failure (packages/verifiers/src/checks.ts ~376), and `writeFailingChecks` skips a check failed only for leftover processes (packages/agents/src/workspace.ts ~111). |
| ctx-1 | n/a | 0/1/0 | n/a | 0/1/0 | both, unverified: the web Worker's prompt (packages/web-worker/src/chatgpt.ts ~384, `inline(ws.context)`) still lists context without Artifact IDs. |
| redact-1 | n/a | 0/3/0 | n/a | 0/1/1 | both: `redactLog` splits lines before the multi-line `pem` pattern, leaving the key body. Recorded as Escaped defect `sha256:03e6fe2fce0970bfba0960d3a1e791ff474e4c77810d6dd1e9ce2e1ed62c562e`. |
| out-1 | n/a | 0/0/0 | n/a | 0/0/1 | none (unverified) |

  Follow-up Items from these findings: redact-2, ready-2, reopen-2, ctx-2, envtest-1 (STATUS.md of 2026-11-26).
- *Conclusion (2026-11-26).* On the two Escaped defects recall is 0 of 2 for both runtimes, so under the protocol the
  review is not attached to a hold. On ten "clean" diffs the two runtimes independently agreed on five findings
  (`readyCount`, the `pem` split, the two reopen-1 findings, the ctx-1 prompt); the caller confirmed two (pem,
  `readyCount`), and one finding by Claude alone (the persistent HOME) was real. Agreement of two different models is a
  useful filter (cf. Anthropic posting only findings verifiers vote for). "Confirmed real" lists findings the caller
  checked; every other finding is unverified, so the counts are not a false-alarm rate. Nothing is gated on it.

**Why the replay missed both targets (RES-0034 V-08).** From the defect records:

- **st-1** (`9084723c`): a line printed at column 0 broke an awk rule of the `afterInstall` check `workers`. The rule is
  in `.system/checks.yaml`, outside the diff, and ran only at the install. *Fact.*
- **ag-2** (`a65b8b7b`): the adapter did not pass the inputs directory to the real `agy`, which then denies the read in
  headless mode. The tests used a fake agent. *Fact.*
- The replay's Worker read the base commit and the diff; it could not run the change, the install check or the real
  tool. One run per case and two cases: the result is not a rate. *Fact.*
- Two answer keys of the eval set did not match the Host's records: the st-1 key named a "line-length rule" (the record:
  a column-0 rule), and the finish-1 key described the problem Item finish-1 was to solve, not the defect recorded
  against it (`e6d78213`: a field the real `agy` fills differently). The three keys were rewritten from the records on
  2026-12-03. *Fact.*
- *Hypothesis:* reading a diff finds defects whose cause is in the diff, and misses defects whose oracle is an
  environment or a later check. The records agree as far as they go: the same replay found `03e6fe2f` (redact-1, a
  multi-line case the tests lacked) on a diff thought clean, and a model's security review found `7654c8f2` (iso-2: the
  Item says the retry uses the operator socket; the code does not). Two cases support nothing stronger than "worth
  measuring on class D". The December Critiques (2.2) add 15 records of which a diff review would plausibly have caught
  9; they were found on release ranges, not by the replay, and rest on record text only.

**The review eval set (RES-0020, evalset-1).** Each Escaped defect with a known change becomes a case, so a model
review is measured on the misses that really happened (Intent `25a45ced0d2a`). **Measurement only: nothing is gated or
held on it.** One JSON file per case in [review-evalset](https://github.com/tsuuanmi/System/blob/5d8cdb26a95b5f746fd58331a59d257d0779dcdd/docs/research/review-evalset/README.md), named `<defect>.json`: `defect`
(the Item's ID), `record` (the ID of the Host's `escaped-defect@1` Artifact the answer key is written from), `works`,
`commit` and `base` (the merged change and the commit it was made on, to replay on), `diff` and `answerKey` (one
sentence naming the defect). The pinned files are the historical set. A replay on a case's `diff` counts it found when a finding names the
answer key's cause at the right place; recall is found over cases. A reviewer can build a new evaluation from recorded
Escaped defects with known changes. Recording a defect does not update this frozen set. The check-selection unit test
uses a synthetic path argument; it does not load any case.

| Case | File | Answer key |
| --- | --- | --- |
| st-1 | [st-1.json](https://github.com/tsuuanmi/System/blob/5d8cdb26a95b5f746fd58331a59d257d0779dcdd/docs/research/review-evalset/st-1.json) | the room line that broke the `workers` check |
| ag-2 | [ag-2.json](https://github.com/tsuuanmi/System/blob/5d8cdb26a95b5f746fd58331a59d257d0779dcdd/docs/research/review-evalset/ag-2.json) | the missing inputs `--add-dir` |
| finish-1 | [finish-1.json](https://github.com/tsuuanmi/System/blob/5d8cdb26a95b5f746fd58331a59d257d0779dcdd/docs/research/review-evalset/finish-1.json) | the structured final result read from a field the real `agy` fills with prose |
| weblock-1 | [weblock-1.json](https://github.com/tsuuanmi/System/blob/5d8cdb26a95b5f746fd58331a59d257d0779dcdd/docs/research/review-evalset/weblock-1.json) | the profile lock held only for a listed Chrome name on this host, deleted otherwise (fails open) |
| webdrift-1 | [webdrift-1.json](https://github.com/tsuuanmi/System/blob/5d8cdb26a95b5f746fd58331a59d257d0779dcdd/docs/research/review-evalset/webdrift-1.json) | the drift streak not reset by a failure `classify` gives no state |
| webpid-1 | [webpid-1.json](https://github.com/tsuuanmi/System/blob/5d8cdb26a95b5f746fd58331a59d257d0779dcdd/docs/research/review-evalset/webpid-1.json) | the start time read at cleanup, compared with itself; the pid alone when it cannot be read |
| updwait-1 | [updwait-1.json](https://github.com/tsuuanmi/System/blob/5d8cdb26a95b5f746fd58331a59d257d0779dcdd/docs/research/review-evalset/updwait-1.json) | any numeric refusal read as a Host of another release, so the update wait starts again |
| webdead-2 | [webdead-2.json](https://github.com/tsuuanmi/System/blob/5d8cdb26a95b5f746fd58331a59d257d0779dcdd/docs/research/review-evalset/webdead-2.json) | the UI map key `unverified` dropped from a strict schema an operator may still use |
| webchrome-1 | [webchrome-1.json](https://github.com/tsuuanmi/System/blob/5d8cdb26a95b5f746fd58331a59d257d0779dcdd/docs/research/review-evalset/webchrome-1.json) | the managed Chrome place removed after a check that is not one step with the removal |
| webchrome-2 | [webchrome-2.json](https://github.com/tsuuanmi/System/blob/5d8cdb26a95b5f746fd58331a59d257d0779dcdd/docs/research/review-evalset/webchrome-2.json) | the move-aside install still races with another process |
| sbxenv-3 | [sbxenv-3.json](https://github.com/tsuuanmi/System/blob/5d8cdb26a95b5f746fd58331a59d257d0779dcdd/docs/research/review-evalset/sbxenv-3.json) | an absolute checkEnv value that never existed refuses every check |
| sbxenv-4 | [sbxenv-4.json](https://github.com/tsuuanmi/System/blob/5d8cdb26a95b5f746fd58331a59d257d0779dcdd/docs/research/review-evalset/sbxenv-4.json) | a checkEnv value created after the pre-flight refuses every later check |
| webfence-4 | [webfence-4.json](https://github.com/tsuuanmi/System/blob/5d8cdb26a95b5f746fd58331a59d257d0779dcdd/docs/research/review-evalset/webfence-4.json) | a short block code removed from inside a real second fenced claim |

The ten cases from weblock-1 on were added on 2026-12-15 for the shadow review below. Their answer keys were written from
the Host's `escaped-defect@1` records named in each file. Every one of the ten was found by a Critique before a release
carried it, so they are cases a reader of the diff could catch, not a sample of all Escaped defects.

**The shadow review of 2026-12-15 (measurement; operator approved 2026-12-15).** Twenty `review` Works, each with one
frontier Worker (claude-code/1, /3 or /4, Opus). Ten were run on changes with a recorded Escaped defect (the ten cases
above) and ten on merged changes with none recorded: retryheld-1 `061cdef9`, retryfail-1 `a937f560`, rsrcdel-1
`8ba37193`, signout-1 `142c12fc`, anchorfix-2 `3861d3b5`, sbxgit-1 `6462a83a`, sbxtest-1 `43952907`, att-1
`d6ca3394`, specprefer-1 `b4943fcd` and canaryhold-1 `538f092d`. Each Task named the Item's line at the base, the
diff range and the checkout at the head, and told the Worker to change no file. Scoring followed the replay's rules above:
*found* means a finding names the real cause at the right place. A different agent scored the summaries against the
records; no reviewer scored its own.

| Group | Cases | Found | False alarms | Real, not in the key |
| --- | --- | --- | --- | --- |
| Recorded defect | 10 | 10 | 1 (sbxenv-3: "no Item tracks the release that writes `checkWritable`"; the code comment names it) | 9 |
| None recorded | 10 | n/a | 0 | 15 |

- *Fact.* The cause was in the summary in all ten cases, usually as its first finding: webchrome-2 had it second.
  Works: weblock-1 `work:3a7be1d5`, webdrift-1 `work:f4021759`, webpid-1 `work:51b5c076`, updwait-1 `work:3f3cd718`,
  webdead-2 `work:77fb816e`, webchrome-1 `work:63e1b34f`, webchrome-2 `work:978e5851`, sbxenv-3 `work:2d575a04`,
  sbxenv-4 `work:0b3730a6` and webfence-4 `work:c3943f36`.
- *Fact.* The `review` summary gives no severity and no overall verdict. A false alarm was therefore counted on every
  finding that claims a behaviour, safety or Item defect; remarks on style, docs and naming were left out.
- *Fact, partly checked.* The scorer read the head code for att-1, retryfail-1, retryheld-1 and part of signout-1 and found
  those findings real. Examples: retryfail-1's smoke test never shows the failure input its Item's Done-when names, and a
  second retry after a Worker failure loses it (the verdict is deleted on reopen in `record.ts`). signout-1's `quota()`
  never sets `signedOut`, so routing still picks the Account. The other findings counted as real rest on the reviewer's
  own evidence and were not run.
- *Reading (Hypothesis).* This is the opposite of 2026-11-26, when the replay found 0 of 2. These ten defects had their
  cause in the diff (classes D and G of 2.2), where st-1 and ag-2 had theirs in an install check and a real tool. Three
  things keep it from being a recall rate: the cases were chosen from Critique finds, the Item line was given to the
  reviewer, and a change with no recorded defect is not known to be clean (15 findings on those ten look real).

## 4. Research verification

### 4.1 What System does today, and what a citation pass says

Read from source at `be185aa4` (2026-12-12, RES-0050) with the **Changed** marks of `2c4e0fe12942`:

- `packages/workflows/investigate.yaml`: `retry: { onFail: [investigate], max: 1 }`; no verifier and no accept ("a
  finished Work means the two outputs exist, not that they are right"). `synthesise.yaml`: `retry: { onFail:
  [synthesise, citations], max: 1 }`, then `citations` verifies `$steps.synthesise.sources` and then `accept`; the Worker
  "does not browse". `research.yaml` has the steps investigate, citations and accept with outputs `report` and
  `sources`; `research-lanes.yaml` asks one question on two Providers and merges the two checked answers.
- `packages/workflows/prompts/investigate.md`: the Worker writes `sources` as `{"answered", "sources":[{"id","url","quote",
  "claims"}]}`; each quote is "a sentence copied word for word from the page".
- `packages/verifiers/src/citations.ts` fetches every URL again at verify time and records `contentHash: sha256:...`,
  not the page text. A quote match is a loose word-order match (`looseMatch`, a longest common subsequence in a window of
  1.5 times the quote length, threshold `minWordMatch` 0.8). **Changed:** the verifier is now version 10 with criteria up
  to `citations-v7` (the header of `citations.ts`); v5 fails a readable source with none of the quote's words; v6 counts
  a non-text media type (a PDF) and a 3xx with no `Location` as unreadable, decodes the charset, and calls a body cut at
  `maxBytes` unreadable when the quote is not confirmed in the part read; v7 makes a confirmed ratio below
  `minConfirmedRatio` a `fail` (cause `below-ratio`), not `inconclusive`, so the Workflow's retry gives the report back
  to the Worker; with no source readable it stays `inconclusive`. The page text is still not kept; the evidence keeps a
  passage of at most 300 characters.
- `packages/verifiers/README.md`: "**DNS rebinding** - a host that changes its answer between the lookup and the
  request is not covered" (named as not covered).

### 4.2 The three Research probes, and the records behind them

**V-06 A citation pass says the quotations are at their URLs.** *Demonstrated, and a documented limit* ("Claims are not
checked against quotes", verifiers README). `citations-v3` read `claims` only to see that each source has one and the
report only for its `[id]` marks:

- **SCI-P1:** the quotation is on the page; the claim says the opposite (a randomised trial that proved causation, where
  the page says an observational cohort and that causality cannot be inferred), with another sample size and effect, and
  the report adds an uncited paragraph: `pass`, "all 1 quote(s) found at their URLs".
- **SCI-P2:** one confirmed source and five URLs that answer 404: `pass`, "1 of 1 readable confirmed". Unreadable
  sources are not counted (pinned by "v2: a 403 source is unreadable, not wrong: with one confirmed readable source it
  passes"), so the share of sources that exist at all is not part of the Verdict.
- **SCI-P3:** one confirmed source and one readable page that does not hold its quotation: `pass` at the pinned
  `minConfirmedRatio` 0.5. (Not rerun on 2026-12-15 against `citations-v7`, where a ratio below the threshold fails.)

The reason and the `citation-check@1` evidence name every unconfirmed and unreadable source, so nothing is hidden; the
Verdict is still `pass`. The page is fetched at verification time and only its hash and a passage of at most 300
characters are kept, so a later reader cannot check the quotation against what was fetched.

**In the records.** On 2026-12-03, of the 218 succeeded research Works, 198 had every source readable and confirmed, 18
had a readable source whose quotation was not found, 5 had a source that could not be read, and none had half its
sources unreadable (969 sources confirmed, 45 not confirmed, 9 unreadable): the shapes of SCI-P2 and SCI-P3 are rare.
On 2026-12-01..15 the figures are in section 8.

**V-07 Nothing in a Research Workflow runs or reproduces an analysis.** *Fact.* No Artifact kind holds a dataset, a
method, parameters or an environment, and no Verifier re-runs a calculation. Numerical and statistical correctness,
provenance and reproducibility are outside what System verifies; a model cannot establish them either. The
[stable release gate](../requirements/stability.md) therefore carries an analysis as a `develop` Work in a repository
whose required checks re-run it, and adds no Workflow.

### 4.3 Claim-level attribution (Q2, citation-checked, merged from two lanes)

**Four separate problems.** A citation can point to a real document, and a quoted passage can appear word for word in it,
while the passage still does not support the claim. Both lanes split verification into: does the citation exist, is the
claim attributed to the right source, is the claim true, and is the evidence complete. AIS sets the frame: output about
the external world is checked against an independent, provided source (Q2-s2). FActScore and SAFE break text into atomic
facts (Q2-s3, Q2-s5). VeriScore separates claims that can be verified from claims that cannot ("assume that every claim is
verifiable") (Q2-s6). CiteEval (ACL 2025) argues that NLI-only judging of cited sources, a binary or ternary
supportiveness label, is "a suboptimal proxy" for citation quality and judges a citation against the cited sources, the
full retrieval context, the user's question and the generated answer; its CiteBench holds human citation-quality labels
(Q2-s1). Both lanes see CiteEval as the most direct model for a research-workflow citation verifier.

| Approach | What it checks | Source |
|---|---|---|
| AIS | A human judges whether the output is attributable to a provided, independent source; attribution does not establish truth | Q2-s2 |
| FActScore | Percentage of atomic facts a reliable knowledge source supports: factual precision, not whether the author's own citation was the right one | Q2-s3 |
| SAFE | An LLM splits a response into facts, sends Google Search queries and reasons about support; it can confirm a claim with evidence other than the source cited | Q2-s5 |
| VeriScore | First separates verifiable from unverifiable content; unverifiable claims stay visible, not passed or failed | Q2-s6 |
| NLI checkers | Entailment, contradiction or neutral for a claim and a passage | Q2-s1 |
| CiteEval | Each citation in the context of the whole answer and the retrieval | Q2-s1 |

Both lanes use one kind of example: a passage reports a mortality level, or an association, and the claim states a
reduction, or a cause. A quote matcher accepts it because numbers and topic match; a semantic checker has to reject it
(this is SCI-P1). **Sequence both lanes propose (Proposal, not an algorithm from the papers):** split compound
statements into propositions; link each to its exact evidence passage or passages; classify entailed, contradicted or
insufficient, checking qualifiers, numbers, dates, population, causal wording and scope; judge whether the citation is
appropriate in the full question-and-answer context (CiteEval); record an explicit verdict that is not a Boolean, with
its evidence.

**Measured numbers and what they mean.** No published checker gives a precision and recall figure that carries over; the
numbers measure agreement, aggregate estimation error, extraction quality or human alignment. They cannot be compared
with each other, and an aggregate factuality score must not be a threshold for accepting a checker.

| Study | Reported number | What it measures |
|---|---|---|
| FActScore, 2023 | Automated estimator error below 2% (upstream claim) | Error of the aggregate score estimate, not per-claim precision or recall (Q2-s3) |
| SAFE, 2024 | 72% agreement with human annotators on about 16,000 facts; preferred in 76% of 100 disagreements; more than 20 times cheaper | Agreement, adjudicated preference and cost, not classifier precision or recall (Q2-s4, Q2-s5) |
| VeriScore, 2024 | Claim extraction evaluated across eight long-form tasks | Extraction quality, not a checker accuracy rate (Q2-s6) |
| CiteEval, 2025 | CiteEval-Auto correlates with human citation judgments better than earlier metrics | Alignment with humans; no transferable binary operating point (Q2-s1) |

- *Lane B only (Q2).* A 2026 EMNLP research-writing benchmark reports citation precision of about 0.87 to 0.94 and
  recall of about 0.47 to 0.58, from a secondary reproduction; it measures the citations that were output, not a checker,
  and lane B calls it provisional (Q2-s10); lane A states that no source gives such a figure. SAFE's F1@K recall counts
  supported facts up to a target K, so it is not a classifier's recall and cannot stand in for the recall of a
  citation-error detector (Q2-s11). Lifecycle faithfulness (GroundLM 2026): a "citation-supported lifecycle error" and a
  claim-level criterion that requires semantic support, target-time validity, non-supersession and provenance, which adds
  temporal and supersession checks (Q2-s9).
- *Lane A only (Q2).* Decompose-and-verify pipelines lose essential context and relational facts; VeriFact and
  FactRBench measure factual recall as well as precision, so completeness of the extracted claims is a separate test
  (Q2-s7); FaStFact gathers document-level evidence from crawled pages instead of snippets (Q2-s8). Elicit reports 89%
  agreement of LLM verification with manual verification, for structured extraction, not general claim checking
  (Q2-s20). Lane B separates citation-bound verification from independent corroboration (SAFE's model): a claim can pass
  corroboration and still fail against its own citation; lane A lists multi-source corroboration only as a low-priority
  experiment.
- **System should measure its own checker (Proposal, both lanes).** Build a human-labelled set of claim and evidence
  pairs and measure precision and recall for detecting unsupported claims, the false-pass rate, abstention (insufficient
  or unavailable evidence), how accurately each claim is mapped to its evidence, cost and latency, and results by source
  type (HTML, PDF, table, abstract-only, authenticated).

**Commercial research agents and STORM (Q2).** They show their citations but publish no calibrated entailment check.
OpenAI deep research researches public websites, uploaded files and authorized connected apps, and "All deep research
outputs include citations or source links" (Q2-s12), with a sources section and activity history; connected apps stay
subject to the provider's permissions; its launch post adds "a summary of its thinking" (Q2-s13, lane B). Google Gemini
Deep Research advises "always verify the citations" despite filtering (Q2-s14), gives "granular sourcing" for claims
(Q2-s16), accepts PDFs, multimodal grounding (Q2-s17) and Workspace content including Drive PDFs (Q2-s18). Perplexity
Deep Research "cites every claim back to primary sources" and publishes no verifier confusion matrix (Q2-s19). Elicit
shows supporting quotes per extracted answer (Q2-s21). STORM keeps reference collection apart from writing (Q2-s23) and
saves citations and conversation logs as separate files (Q2-s24, lane A: a precedent for keeping the retrieval context);
its evaluation names "source bias transfer and over-association of unrelated facts" as open challenges (Q2-s25, lane
B), so it is not a verifier. None documents an immutable copy of each passage taken when the agent reads it.

### 4.4 Capturing what the agent read (Q2 and RES-0050)

Re-fetching a URL at verification time shows what the verifier can get now, not what the Worker read; pages change, PDF
extraction differs and access can be lost (Q2-s12, Q2-s16). This is the header of `citations.ts` ("this never proves
what the Worker read") and the RES-0035 table ("hash kept, text not"). **Q2, both lanes, Proposal:** capture read-time
evidence at the retrieval boundary, before the Worker writes a claim. The record, nearly the same in both lanes: the
requested URL and the resolved URL with redirects; the retrieval time, the tool or access method and the access scope
(public or authorized); a hash of the raw bytes and a hash or exact copy of the text actually given to the model; a
locator (page, section, character offsets); the extractor version; the Artifact ID of the immutable evidence record.
Both lanes separate three things: the source document, the passages the Worker actually saw, and the passage later
chosen to support a claim (a document can hold evidence the Worker never saw). Each verification result binds the report
Artifact ID and version, the claim ID, the evidence Artifact IDs, the criteria version and the checker version; a change
to any needs a new result. The checker produces evidence and can block a step or ask for review; it does not gain
authority to accept Work.

**What is small enough per source (RES-0050, estimates not measured).** (1) The extracted text of the page as the
verifier saw it (already in memory in `citations.ts`), capped by `maxBytes` (2 MiB per `V2_CRITERIA`), plus URL, final
URL after redirects, HTTP status, content type, fetch time and sha256; text pages are typically tens of KB; one
`source-capture@1` Artifact per source, immutable and content-addressed, mirroring a CDXJ/`pages.jsonl` row. (2) A WARC
record (the format inside WACZ), at raw size up to `maxBytes`, which gives replay in standard tools. (3) A Wayback
pointer: `closest.url` and `timestamp` from the availability API next to the hash; one request and a third-party copy.
*Proposal (RES-0050):* option 1 now, with a field that names the format (`text-extract@1`), WACZ later; option 1 is a
strict subset of WARC metadata (target URI, date, digest, status) and can be wrapped into a WARC later without loss of
the hash. No `source-capture` kind or `captureId` exists in the code of 2026-12-15.

### 4.5 PDFs and paywalled sources

- **Gemini and Elicit (Q2).** Google accepts PDFs as Deep Research input (Q2-s15, Q2-s17) but "OCR for scanned PDFs: Not
  used by default" (Q2-s15, lane A), so accepting a PDF does not mean its scanned evidence was read. Elicit offers premium
  PDF parsing for formulas, dense tables and hard layouts; "If Elicit does not have access to the PDF for the paper,
  Elicit can only pull information from the abstract"; it supports uploaded PDFs, Zotero imports and a browser extension
  using the user's institutional access (Q2-s22). OpenAI's connected sources stay subject to the provider's and the
  workspace's permissions (Q2-s12).
- **Proposals, both lanes.** For PDFs: keep page or region provenance, table-cell or figure locators and the parser
  version; record whether text was extracted, produced by OCR or inferred by a model from a figure; reject a citation
  where only the title or abstract matches a claim that depends on a table or a methods section; record an extraction
  failure as insufficient evidence or send it to human review. For paywalled and authenticated sources: accessible full
  text is verified against the captured, authorized snapshot; abstract only allows only claims the abstract supports;
  metadata only allows only bibliographic claims; inaccessible returns unavailable or insufficient evidence, never a pass;
  never treat a search snippet as proof of an article nobody read; never bypass a paywall; keep restricted text out of
  shared verification reports.
- **Demonstrated on System, 2026-12-15 (Q3).** The Q3 research Work failed because a NeurIPS PDF source matched 0% of its
  quote's words: the citation check cannot read the text of a PDF. The same cause hit Q3A, whose PDF sources s3, s10 and
  s12 were never confirmed. **Changed** since `be185aa4` (`citations-v6`, section 4.1): a source whose media type is a
  PDF is now unreadable (not counted, status kept) rather than a readable page with no words, and a Work whose sources
  are all PDFs is `inconclusive`. Q3 lane B still matched its PDF at 0%, so the criteria it ran may predate `citations-v6`
  or the response named no media type; this was not examined. A PDF text locator is not built. Earlier record: Escaped defect `629876f56caa` (citev5-1, 2026-12-10; class F in 2.2): the v5 verifier
  stripped tags from a `text/plain` source, so a correct citation "failed twice".

### 4.6 What a verifier can check deterministically, and what needs a model (RES-0050)

Deterministic (no model, fits a Verdict bound to an exact Artifact, criteria and version): the URL resolves and is
readable (exists); the quote appears in the captured text (exists; better against the stored capture than a second live
fetch); the page at verify time has the same hash as at capture time, a changed page being `inconclusive` rather than a
failure; every `[id]` in the report has a source and every source is cited (exists, `completeness`); every sentence that
makes a claim carries an `[id]`, which is partly deterministic ("makes a claim" needs a rule, for example every
non-heading, non-list-intro sentence outside "Where the reports differ" carries a bracket); a DOI in a source exists
(`api.crossref.org/works/{doi}`, 200 against 404), its title matches the title the Worker wrote after normalisation, and
it is not retracted (`updated-by` with a retraction type); two sources are listed once per page; counts of sources
total, readable, confirmed and unreadable (RES-0035 SCI-03 and SCI-04 ask for them). Needs a judge (a model or a
person): that the claim follows from the quote (FActScore, SAFE, ALCE and FACT all use a model here; a model "may flag,
never pass"); whether a source is authoritative (a known weakness listed by OpenAI's deep research); whether
`answered: full` is true; whether two reports really disagree.

### 4.7 The truthful report for a Research pass (RES-0035)

The baseline cannot say which of the succeeded research Works answered a real scientific question: each passed a check
of quotations (V-06), nothing more. What can check each kind of Research claim, and what it cannot establish:

| Claim | Candidate oracle | System today | Cannot establish |
|---|---|---|---|
| A source says X | The quotation at a pinned URL, with the fetched text kept | Quotation at fetch time; hash kept, text not | That X is true |
| X follows from the source | A person; a Model check may flag, never pass | Nothing | Truth beyond the source |
| A statistic | Recomputation from a pinned input and command | Nothing | That the method fits the question |
| A computed result | A re-run from a manifest (input hashes, command, parameters, environment) | Nothing | That a re-run of nondeterministic code agrees |
| A causal or interpretive conclusion | A named person's decision | `confirmation@1` binds a confirmation to one Artifact | Certainty |

No model output is evidence that a scientific claim is true: a model can point at a sentence its source does not
support, and a person decides. The fixtures SCI-01 to SCI-09 are in section 6.4.

### 4.8 How research-agent systems split the work (RES-0050, upstream, read 2026-12-12)

Written by one research agent of the overnight review ([RES-0048](RES-0048-package-review-20261212.md)) from the pages it
names; it ran none of the systems; where a detail was not on the page it says "not confirmed".

| Mechanism | Who uses it (source, date read) | System today |
|---|---|---|
| Lead plans, 3-5 subagents in parallel, each with its own context; a separate CitationAgent adds citations after the report | Anthropic multi-agent research system (https://www.anthropic.com/engineering/multi-agent-research-system, 2025-06-13). Simple task 1 agent 3-10 calls; comparison 2-4 agents; complex 10+. Multi-agent used about 15x chat tokens; token use explained about 80% of BrowseComp variance | `investigate` x 10-20 Works then `synthesise`; no separate citation step: the Worker writes the quotes itself |
| Planner makes sub-questions, crawler agents per question in parallel, context filter, publisher | GPT Researcher (https://github.com/assafelovic/gpt-researcher). "Each resource is summarized and tracked back to its source"; how citations link to claims is not described; its eval is of a context filter on 28 tasks | Same shape; System's per-claim `claims` list is stricter than what it documents |
| Supervisor + parallel researchers, summarise, compress findings, final-report model | LangChain open_deep_research (https://github.com/langchain-ai/open_deep_research). Deep Research Bench RACE score; full runs about $20-$100 | The compression step has no counterpart; `synthesise` sees whole reports |
| Code actions instead of JSON tool calls; text browser + text inspector; GAIA 55.15% vs OpenAI 67% | HuggingFace open deep research (https://huggingface.co/blog/open-deep-research, 2025-02-04) | System does not run a loop; out of scope |
| Perspective-guided question asking, grounded conversation, outline, then article | Stanford STORM (https://arxiv.org/abs/2402.14207, 2024-02-22; NAACL 2024). FreshWiki, outline metrics and Wikipedia editors; open problems "source bias transfer" and "over-association of unrelated facts" | `brainstorm` is not this; perspectives could be an `investigate` Task variant (config only) |
| Paper search (about 12 papers), top-k chunks (k=30) reranked by an LLM into contextual summaries, answer from top 5-15, citation traversal (cap 12 papers) | PaperQA2 (https://arxiv.org/abs/2409.13740, v2 2024-09-26). LitQA2: 248 questions; 85.2% precision, 66.0% accuracy, abstained on 21.9%; correct when the cited DOI matches | An abstain option exists as `answered: none/partial`; no DOI use |
| Retrieval over 45M open-access papers, self-feedback loop; GPT-4o "hallucinates citations 78 to 90% of the time" per the abstract | OpenScholar (https://arxiv.org/abs/2411.14199, 2024-11-21); ScholarQABench 2,967 queries, 208 long answers | URL+quote check catches invented pages; no check that a cited paper exists by DOI |
| Hypotheses generated, critiqued, ranked in tournaments, asynchronous workers | Google AI co-scientist (https://arxiv.org/abs/2502.18864, v1 2025-02-26). Agent names and Elo not confirmed | Not a goal; hypothesis ranking is outside the Charter MVP |
| Idea, code, experiments, paper, simulated review; under $15 per paper | Sakana AI Scientist (https://arxiv.org/abs/2408.06292, 2024-08-12); an automated reviewer is the quality signal | No Workflow runs experiments (V-07) |
| Literature review, experiments, report; human feedback at each stage; 84% cost cut | Agent Laboratory (https://arxiv.org/abs/2501.04227, 2025-01-08) | Closest to System's "caller as checkpoint" |
| RL-trained browsing model; cites specific passages; admits hallucination, weak source authority, weak uncertainty | OpenAI deep research (https://openai.com/index/introducing-deep-research/, launched 2025-02-02; updates to 2026-02-10). GAIA pass@1 67.36 | Quote + word-match is stronger than "cites passages" on its face |
| Screening criteria, extraction fields, "supporting quotes from the paper and an explanation", human override, CSV export | Elicit systematic review (https://elicit.com/blog/systematic-review/, dated 2025-02-20 on the page) | Same quote-per-claim idea; no screening table |
| Atomic facts checked against a knowledge source | FActScore (https://arxiv.org/abs/2305.14251, 2023-05-23, EMNLP 2023): "percentage of atomic facts supported"; estimator error under 2% (upstream claim) | `claims` per source is a manual decomposition; not checked per claim |
| Split an answer into facts, check each by search queries; more than 20x cheaper than human annotators; 72% agreement on about 16k facts | SAFE (https://arxiv.org/abs/2403.18802, v1 2024-03-27, NeurIPS 2024) | none |
| Citation quality metrics (precision, recall) with automatic scoring correlated with humans | ALCE (https://arxiv.org/abs/2305.14627, 2023-05-24); how it scores (NLI use) not confirmed | none |
| FACT: extract statement-URL pairs, dedupe, scrape the page, LLM judge, report Citation Accuracy and Effective Citations | DeepResearch Bench (https://arxiv.org/abs/2506.11763, 2025-06-13; FACT details from https://github.com/Ayanami0730/deep_research_bench). 100 PhD-level tasks, 22 fields | System already does the page-fetch half deterministically; the "judge supports claim" half is missing |
| Short, hard-to-find answers, checkable against a reference | BrowseComp (https://arxiv.org/abs/2504.12516, 2025-04-16): 1,266 questions; also https://github.com/openai/simple-evals | Could grade `investigate` on a fixed question set |

Not confirmed (no page read): Co-STORM, Undermind, Consensus, dzhng/deep-research, GAIA, ScholarQA, SciFact, CodeMeta,
CITATION.cff, Snakemake, Nextflow, DVC, Quarto, pre-registration, OpenAlex `is_retracted` (its docs page did not
mention it). Treat any statement about them as unverified. "No one else does a deterministic quote match" is not shown,
only "RES-0050 did not find it": PaperQA2 and GPT Researcher document source tracking and summaries, not a quote check.

## 5. Model verifiers and LLM judges

### 5.1 The boundary that stands

The [Charter](../requirements/purpose.md#explicit-non-goals) does not make a model the authority that accepts a result.
[ADR-0013](../decisions/ADR-0013-models-decide-what-to-try.md) decides the model's part: a model may block (fail or
inconclusive) and never accepts, and a Model check runs in shadow until its precision is measured (decisions 1 and 4).
"Reviewer" and "judge" below mean such a Model check, nothing with more authority; a model reviewer may produce evidence
and requests for changes, and only System's pinned Verifier capability and operator policy decide acceptance. No Model
check exists today (section 1.1). The Q3 findings below are evidence about what a gate may and may not rest on; they
change no decision. The architectural forecasts of the Q3 reports are inferences from the cited findings, not directly
measured rates (both lanes say so).

### 5.2 How reliable are LLM judges (Q3)

- **Raw agreement overstates reliability (Q3A-s1, also Q3B-s1).** A 2026 evaluation of 21 judges across nine providers
  on MT-Bench, JudgeBench and RewardBench (118 runs, about 541,000 judgments) found raw agreement 33-41 percentage points
  above Cohen's kappa on MT-Bench; judge rankings shifted by up to 14 positions across benchmarks; test-retest
  reliability above 0.95 coexisted with substantial position bias (lane B: in two production-deployed judges).
  Accuracy, chance-corrected agreement, repeatability and bias must be measured separately; a generic benchmark does not
  show a judge suits System's artifact classes, criteria or failure distributions.
- **Judge consistency is not human alignment (Q3A-s6).** A 2026 study of 41 judges across eight Indic languages: judges
  used about 30-50% of the score range humans used on subjective rubrics; inter-judge correlation about 0.35 against
  judge-human about 0.27-0.32; a geometric analysis suggests judges can agree in a shared subspace unlike the human one.
- **Calibration helps (Q3A-s11).** A preregistered February 2026 longitudinal study (three model families, ten weekly
  waves, 240 prompts, six domains): a bias-calibrated judge reached Kendall tau about 0.59-0.68 with humans and lower
  volatility; hosted model behaviour can drift across time.
- **Selective evaluation (Trust or Escalate, ICLR 2025; Q3A-s12, a PDF source the check did not confirm; also Q3B-s2,
  unverified).** Judges decide when confident and escalate otherwise; on a Chatbot Arena subset where GPT-4 alone almost
  never reached 80% human agreement, the method exceeded 80% agreement at nearly 80% coverage, including with Mistral-7B,
  under its calibration assumptions. A verbal confidence is not a calibrated probability.
- *Unverified (citation check failed; Q3B-s6, s7):* of 54 judges against human judgments in a 2025 study 27 reached the top
  tier (23 human-like, four super-consistent), so quality cannot be inferred from model size; across 20 NLP tasks human
  alignment varied and chain-of-thought did not reliably help, with a recommendation to validate against task-specific
  human annotations before deployment.
- **No defensible universal precision number (both lanes).** A judge's accuracy varies with benchmark, criterion, the
  candidate generator's capability and the definition of correctness; precision is a property of a deployed
  configuration (Q3A): *verifier capability = model + prompt + rubric + criterion + artifact type + evaluation protocol
  + calibration version*, with the estimate attached to that configuration and its validation population.

### 5.3 Bias: self-preference, position, style

- **Self-preference persists with objective criteria (Q3A-s5, citation-checked).** On IFEval, whose rubrics are
  programmatically verifiable, among criteria the generator actually failed judges could be up to 50% more likely to
  mark the criterion satisfied for their own output; on HealthBench self-preference shifted scores by up to 10 points;
  ensembling mitigated it without eliminating it; negative criteria, extreme rubric lengths and subjective topics were
  most susceptible. A binary rubric decision is structured, not automatically objective.
- *Unverified (citation check failed):* a 2025 study of nine judges on more than 5,000 pairs with expert annotation found
  self- and same-family preference in some models (GPT-4o, Claude 3.5 Sonnet), controlling for answer quality (Q3B-s8); a
  controlled 2026 multilingual experiment of 3,000 evaluations found an own-text odds ratio of 1.26 overall, 2.09 for
  Gemini, 3.20 for Mistral, 0.43 for GPT, none significant for Claude and Qwen (Q3B-s9); five judges from four families
  showed style bias of 0.76-0.92 on controlled probes against position bias of at most 0.04, and a combined debiasing
  improved one judge's agreement by 11.2 points (Q3B-s10). Lane B concludes that neither "all models favour themselves"
  nor "cross-provider judging removes bias" is supported.
- **Controls (Proposal, lane A):** prefer a judge of another model family than the generator for consequential semantic
  checks; remove generator identity and irrelevant provenance from the judge's context; evaluate individual criteria, not
  one overall score; put known-failing and near-correct outputs in calibration sets; measure self-versus-other
  false-acceptance rates before a judge may gate. They supplement, never replace, executable checks.

### 5.4 Cross-provider ensembles

- **Weighted beats unweighted (Weaver, NeurIPS 2025; Q3A-s2 and s7, checked).** Weighted ensembles of verifiers
  significantly outperform unweighted combinations; the design estimates verifier quality by weak supervision,
  normalises incompatible outputs and filters weak verifiers. *Unverified (Q3B-s11, s12; the NeurIPS PDF was the failed
  source):* a distilled 400-million-parameter verifier retained 98.7% of the ensemble's accuracy at up to 99.97% less
  verification compute; on GPQA Diamond Llama 3.3 70B had 82.8% oracle Pass@100 but 45.5% majority-vote accuracy, a gap
  of 37.3 points (64.5 for Llama 3.1 8B).
- **Capability-dependent leniency (Microsoft Research, September 2026; Q3A-s8, checked).** Six models, four benchmarks,
  36 judge-examinee combinations: task-solving accuracy predicts judging accuracy (Pearson at least 0.90 for most
  models), yet more capable examinees consistently got more lenient judgments; a label-free calibrated weighted-majority
  method tracked an oracle weighting within 0.5 percentage points on average in a simulation with shifting task
  distributions, which is not a production error rate.
- **Agreement is not independent confirmation (Q3A-s6, both lanes).** Diversity is a design hypothesis, not proof of
  independence; majority voting is not calibrated. *Proposal:* combine distinct provider families and distinct methods,
  estimate each judge's criterion-specific false-positive and false-negative rates, weight by validation evidence rather
  than reputation, record disagreement, escalate unresolved or high-impact disagreement, keep a human-labelled
  calibration set even with label-free methods. Do not authorize a semantic gate because two models agree. This agrees
  with the replay of 3.6, where two models' agreement was a useful filter and not a verdict.

### 5.5 The generator-verifier gap and Verifier's Law

- Jason Wei's essay (2025-07; Q3A-s13, checked): "Verifier's rule: The ease of training AI to solve a task is
  proportional to how verifiable the task is." Desirable properties: objective correctness, fast, scalable, low-noise
  checking, and ranking of candidates. It names tasks where verification is as hard as generation or harder
  (fact-checking a long essay, validating a hypothesis). It is a strategic hypothesis about measurable feedback, not a
  theorem; lane B finds no source for a universal scaling law and treats the phrase as an informal engineering hypothesis.
- **Verification is not inherently easier than generation for an LLM.** An ICLR 2026 workshop paper found LLMs often less
  accurate at verifying than at solving (Q3A-s3, a PDF source the check did not confirm; the quoted sentence is its
  abstract's): "epistemic acceptance bias" (one HumanEval configuration: true-positive rate 0.99, true-negative rate
  0.35) and "perturbation insensitivity" (one small model's detection of broken code rose from 59.2% at one edit to 87.8%
  at twenty); rubric conditioning raised one small model's verification accuracy from 20.4% to 92.8%, with smaller
  gains for stronger configurations. An ICLR 2026 study across 12 benchmarks and 14 open-source models plus GPT-4o
  (Q3A-s4, checked): easy problems let verifiers certify correct responses more reliably, weak generators' errors are
  easier to detect than strong ones', and more verifier strength sometimes helps little.
- **Interpretation (Q3A):** as generators improve their remaining errors get less obvious, so a verifier can become
  inadequate without any change to itself; a stronger generator should trigger revalidation of the verifier, not a
  relaxed requirement (lane B).
- **The durable distinction.** Model-based verification (a model infers correctness) keeps the reasoning limits and
  correlated errors of the model; externally grounded verification (an executable test, a proof checker, a formal
  specification, observed runtime behaviour, an independently established answer) exploits the asymmetry when the
  property is specified independently. The investment case follows (5.6).

### 5.6 What keeps its value as models improve

| Investment | Trajectory | Basis |
|---|---|---|
| Identity and evidence integrity: exact Artifact bytes, criteria and verifier versions, immutable evidence, stale-verdict invalidation | Foundational; prerequisite to interpreting any reliability measure | Q3A-s14 (checked): in 30 trajectories an evaluation pipeline omitted structured tool calls, leaving 53 of 60 judged steps blank despite matching hashes, and judges consumed invalid or changed packets; both lanes' priority 0 |
| Runtime and behavioural checks (existence of the artifact at its destination, state transitions, schema, invariants, unchanged between verification and consumption) | Highest priority | Verifier's Law (Q3A-s13); *unverified* Q3B-s18 on weak oracles |
| Property-based and metamorphic tests; counterexample and regression corpora | Increasing | Q3A-s9 (checked): Property-Generated Solver raised pass@1 by 23.1-37.3% relative to established TDD methods, testing high-level invariants and returning minimal counterexamples; *unverified, lane B:* on 16 HumanEval problems property and example tests each found bugs in 68.75% of cases and together 81.25% (Q3B-s13); an Anthropic agent found bugs in NumPy, SciPy and Pandas through inferred properties (Q3B-s14, 2026-01); PBT-Bench: eight models, 100 problems, 40 libraries, 365 injected bugs, recall 42.1%-83.4% under property guidance and 31.4%-76.7% open-ended, scaffolding helped some models and hurt others (Q3B-s15). The durable asset is the executable invariant and its corpus, not the model that wrote it; a model-generated property still needs review, because running a test does not show its specification is right |
| Formal checking (Lean, Dafny) | Increasing in narrow, high-consequence, precisely specified components (authorization logic, financial invariants, state transitions) | Q3A-s10 (a PDF source the check did not confirm): DafnyBench, more than 750 programs, about 53,000 lines, best model and prompt 68% success; *unverified, lane B:* a 2026 Dafny proving benchmark, automation alone 39-44%, best model 62.7% cumulative pass@4 (Q3B-s17). A formal checker establishes the obligation, not that the specification expresses the user's intent |
| Rubric-based, human-calibrated judges; versioned atomic rubrics with pass/fail/abstain | Retained for semantic and contextual criteria, with criterion-level calibration, abstention and escalation | Q3A-s3, s5, s12; lane B: model-specific rubric wording is a depreciating asset |
| Human adjudication of ambiguous failures | Retained | Anchors and calibrates subjective evaluation (Q3A-s6, s11) |
| Generic one-prompt quality score as a gate; same-model self-review without evidence; raw majority vote of similar judges; re-sampling one judge as confirmation; static rubrics with no calibration history; uncalibrated confidence | Declining as an authoritative gate | Q3A-s1, s3, s5, s6, s7; lane B adds "repeated self-critique", unweighted majority voting and uncalibrated confidence scores (Q3B-s2, s11, s12, unverified) |

The strongest candidate for obsolescence is a model's judgement as the sole authority for a property that can already be
checked deterministically: a model may still write the test, explain the result or propose the repair. This is a
forecast inferred from the cited findings.

### 5.7 Shadow rollout before any gate (Proposal; the five steps of both lanes)

No source establishes a universally valid shadow duration or threshold; they come from System's own traffic, error costs
and label availability (lane B). (1) Offline validation on a stratified, human-adjudicated set of passing artifacts,
obvious failures, near-correct failures, ambiguous cases, ties and high-severity violations, with criterion-level
confusion matrices, confidence intervals and calibration. (2) Shadow mode: run on real artifacts without changing a
decision; record what it would have accepted, rejected or escalated; compare with existing controls and sampled human
adjudication. (3) Advisory (lane A): show findings, require human confirmation for consequential failures. (4) Limited
gating only for validated criteria and artifact classes, deterministic checks first for hard constraints, human
escalation for the uncertain. (5) Continuous revalidation, re-entering shadow when the model, prompt, rubric,
calibration procedure, artifact schema or input distribution changes. These are a proposed policy, not a protocol
validated end to end.

*Proposed starting points, not established thresholds (Q3A, Q3B):* an explicitly justified upper confidence bound on the
false-acceptance rate for high-consequence automatic acceptance (lane B suggests, for example, at least 99% precision on
accepted high-risk artifacts, held out and with an interval); false-rejection measured with an appeal or escalation;
a minimum calibration sample from the acceptable error bound; insufficient validation evidence is an abstention, not a
pass. Arithmetic (lane A): zero false accepts in 300 independent representative negatives gives about a 1% one-sided 95%
upper bound, which holds neither under distribution shift nor under correlated sampling; zero false passes in a small
sample is not a zero probability.

**Calibration measures (lane A):** precision of failure verdicts against human-adjudicated labels; false-positive and
false-negative rates; Cohen's kappa or another chance-corrected statistic; reliability diagrams and expected
calibration error for probabilistic decisions; coverage against error when abstaining is allowed; intervals by artifact
type, criterion, model version and severity.

### 5.8 The record and the verdict states the reports propose

Both Q3 lanes and both Q1 lanes propose a record that binds the exact Artifact ID and content digest (an ID alone may
name a mutable logical object, Q3A), criterion ID and immutable version, verifier implementation, version and model
identity and configuration, the execution environment, per-check results, evidence references and digests, the verdict,
confidence or abstention with calibration reference, and the time; any change of a bound part makes the verdict stale;
evidence is stored apart from the verdict (for ensembles each constituent judgment and the aggregation rule). Most of
this exists (section 1.1: `bindVerdict`, pinned criteria, verifier version, evidence Artifact IDs, a changed subject
voids the Verdict); not existing: a calibration reference and a model identity, because no Model check exists. Q3A's worry that an
Artifact ID may name a mutable logical object does not apply: a System Artifact ID is the sha256 of the content
(`artifact-id/v1`, section 1.1). Proposed capability classes (lane A) with a default authority: `deterministic` (eligible
for gating), `property_based` (after property validation), `formal` (within its specification), `runtime` (defined
outcome checks), `semantic_judge` (advisory until calibrated), `ensemble_judge` (advisory or selective gating),
`human_review` (authority by policy). Lane B's tiers run deterministic, behavioural, formal, probabilistic judgement,
human adjudication.

| Source | Proposed verdicts |
|---|---|
| System today | `pass`, `fail`, `inconclusive`, `error` (+ `flaky`, `skipped`, `reused` as fields) |
| Q1 lane A | `pass`, `fail`, `blocked`, `unknown`, `stale`, `tampered`, `escalated` |
| Q1 lane B | `verified`, `rejected`, `inconclusive`, `oracle_conflict`, `tampered`, `stale` |
| Q2 lane A (claims) | entailed, contradicted, insufficient, unavailable |
| Q2 lane B (claims) | supported, contradicted, insufficient_evidence, unverifiable, source_unavailable, verification_error |
| Q3 lane A | `PASS`, `FAIL`, `ABSTAIN`, `ERROR`, `STALE`, `SUPERSEDED` |
| Q3 lane B | pass, fail, abstain, stale on change of artifact, criteria or policy |

All of these are proposals, not System interfaces. Every list agrees on one rule: `error`, abstention and `stale` never
silently become a pass, which System already enforces. Whether `tampered` and `oracle_conflict` are Verdicts or
failure causes is an open question (section 10).

## 6. Definition of Done, evidence assurance, and the evaluation protocol

### 6.1 Five decisions, never one boolean; four propositions

The question (RES-0035): *When a Work passes, can a reader tell what the pass proved, what it did not, and whether a
person has to look?* A report cannot prove that an unstated requirement was met; what is missing, ambiguous or
uncheckable is reported as such.

| Layer | Question | Who answers today | How it goes wrong |
|---|---|---|---|
| Specification | What outcome was agreed? | The operator, in an Intent and an Item line (prose) | Absent, ambiguous, changed without a word |
| Selection | Were the right checks chosen for it? | `.system/checks.yaml` and the Workflow, pinned at admission | A requirement with no check; a check not selected for the event or paths |
| Execution | Did the chosen checks run validly on the exact subject? | VerifierPort and the controller | Enforced: section 1.1 |
| Interpretation | Does the evidence support the claim? | The check's own assertion; nothing for a Research claim | A pass about a stand-in; a quotation that does not support its claim |
| Delivery | Is what was delivered the verified subject? | EffectPort, the merge re-check, the release check | Enforced: section 1.1 |

A proposal names the one layer it improves. Four propositions must not be collapsed (RES-0031): *specification
adequacy* (the intended outcome and exclusions are observable and discriminating), *evidence adequacy* (every
Obligation, [GLOSSARY](../../GLOSSARY.md): one outcome a Task states, has independent, appropriately strong evidence),
*evidence validity* (produced on the exact pinned subject with known verifier, version and environment, no stale reuse)
and *delivery validity* (the effect and approvals match the verified subject, no un-reconciled external side effect).
System is strong on evidence validity and much of delivery validity; the operator's feedback pointed at the first two,
where a missing test or vague Done when yields a formally valid pass without satisfying the Intent. A smoke test proves
an exercised path, not all possible requirements; an LLM reviewer is not an oracle; passing the existing suite is
evidence about those tests, not proof that the acceptance set is complete; some subjective, research or externally
dependent outcomes cannot be decided automatically. Section 2 holds what the records say about the hypothesis.

### 6.2 The Definition of Done as an acceptance contract (RES-0031; vocabulary, not a schema)

A practical DoD is a set of testable claims about outcomes, drafted before executing from the Intent, requirements and
repository constraints; the implementing agent must not unilaterally weaken or delete a required Obligation or its
checking method. Fields (not an existing schema): Obligation ID and Intent or Item link; observable outcome and scope;
counterexample or negative case; evidence method (automated check, independent observation, reproduction or operator
decision); evidence subject (the exact Artifact, commit, report or dataset); oracle or threshold; applicability and
environment; authority and version (who may amend criteria, and when); uncertainty policy (unavailable, flaky, unknown
or subjective evidence). Example criteria for one software change: DOD-1 the new behaviour is observable in a
deterministic integration test; DOD-2 a negative case is asserted, not only a happy path; DOD-3 the original bug is
reproduced on the unchanged base where feasible and the same test passes on the changed exact commit; DOD-4 no relevant
existing test is deleted, skipped or weakened without a recorded, separately reviewable reason; DOD-5 the exact-commit
pinned required checks pass, and if evidence is missing a pass is impossible; DOD-6 effects and publication are
reconciled on the exact verified subject, privileged or uncertain cases remaining human-owned. These six are not
universally required: each domain needs configured criteria and verifiers, and Research may require sourced claims,
reproducible calculations and dataset lineage rather than a PR or a code test. An example criteria file (outcome,
evidence kind and command, negative case, `policy: { onMissingEvidence: hold, onInconclusive: hold }`) was drawn as
research only: it is not a supported System file and must not be parsed as one without an approved proposal, a schema
migration and checks; `.system/checks.yaml` is the machine-check definition.

**Candidate flow (RES-0031):** operator Intent and approved requirements → an outcome-level acceptance matrix → validate
each Obligation (measurable, falsifiable, evidence method, exact subject, negative cases, permitted uncertainty) → pin
criteria and checks at admission → implementer on the existing DAG → independent evidence generation → verify the exact
result (VerifierPort) → aggregate only required valid verdicts, keep failure evidence → optional bounded repair by the
current retry rules → authorized publish and post-merge or release verification → done if proved by a configured
capability, else hold, re-scope or a human decision. A missing or ambiguous DoD is surfaced before execution where
possible: an agent may suggest criteria and tests, but a change to binding criteria needs caller or operator authority;
a preflight may warn of an outcome with no oracle and must not fabricate a verifier or turn a subjective Obligation into
a pass.

| Evidence condition | Appropriate route (RES-0031) |
|---|---|
| Every mandatory objective Obligation has verified exact-subject evidence | Auto-advance only within the current authorized Workflow and effect policy |
| Objective check fails and bounded retry remains | Reopen the owning Worker with the failure Artifacts |
| Required check inconclusive or environment missing | Hold or the existing conditional policy; no optimistic pass |
| New requirement has no executable oracle | Flag an incomplete DoD; obtain a test, reproduction or operator clarification |
| Reviewer disagrees with checks | Store the discrepancy and evaluate; not an automatic veto or acceptance |
| Subject changed after verification | Re-verify the exact new subject, invalidate the stale verdict |
| High-risk data, security, irreversible effects or approval gate | Require policy-defined operator authority |
| All checks green but the feature wrong in real use | Escaped defect; update the eval set and the acceptance matrix |

Autonomy means the routine path no longer needs continuous manual checking, not that high-risk or unobservable work is
accepted without evidence or an authorized human choice. The record of 2.2 adds one row to take seriously: a requirement
the caller wrote wrongly is invisible to every row above.

**Candidate improvements, lowest blast radius first (RES-0031; the reasoning, not a plan).** V1 *Evidence gap report*,
the preferred first spike: an offline, read-only reviewer takes one Item or Task, the Workflow, the pinned checks and the
Work and reports which declared outcomes map to which verifiers, which are unproved, which tests were skipped and which
claims share one possibly faulty oracle, with source references and no acceptance authority (its part that needs no
model is E2 below, the rest is E3). V2 *Structured acceptance guide for the caller*: help write outcome, negative
examples, constraints and evidence in a repeatable context pack from existing Task and Intent contents, with the Worker
unable to edit its approved DoD after admission. V3 *Independent test-design evaluation*: a fresh-context reviewer
compared with the diff, the Intent and the expected behaviours, asked for missing assertions and counterexamples, not
"does this look good?"; outputs are advisory Artifacts, scored on the Escaped-defect set. V4 *Optional acceptance
evidence capability, only if proven missing*: a VerifierPort for objective domain criteria (schema compatibility,
executable examples, statistical or research invariants, observed integration behaviour); never a generic "AI verifier"
that returns pass from text. V5 *Release acceptance matrix and post-effect checks*: distinguish the pass of the
pre-merge subject, the merged subject and the afterInstall subject, improving the traceability report and not
duplicating the merge queue; an unknown effect stays a hold. Do not widen the graph engine, rewrite Runtime selection or
add a second controller to answer a specification or evidence problem; binding acceptance semantics need a proposal or
an ADR first. Other projects for the same problem are in 7.2 (Zeroshot, Paperclip, Gas City, gh-aw, Beads; also
Orchestrator.inc, which routes CI and review comments back to the originating agent: "CI is only as strong as its
required suite"). See [RES-0033](RES-0033-intent-to-evidence-graph-vision.md) for the Intent-to-milestone model that
uses proof gaps to guide attention.

### 6.3 The observed baseline of 2026-12-03 (RES-0035)

Read from the Host (release `cc305107d58f`) on 2026-12-03 with `system work list`, the MCP tools `work_report`
(`since: 2026-11-01`) and `defect_list`. Records of use, **not a labelled eval set**: the Works include experiments and
the development of System itself.

| Measure | Value |
|---|---|
| Works | 1308 |
| Accepted of ended (Verified Success Rate) | 1088 of 1304 |
| Items merged | 607 |
| Escaped defects counted against merged Items | 21 (26 records, 1 withdrawn) |
| Operator acts; Items per act | 223; 2.72 |
| Unassisted Items | 345 of 441 |
| Time to verified resolution | median 6.8 min, p90 36.5 min |
| Failures of class `unknown` | 510 |
| Works whose cost is unknown | 503 |

| Workflow (id as pinned) | Works | Succeeded | Failed | Other |
|---|---|---|---|---|
| `develop` | 562 | 479 | 75 | 8 |
| `research` | 259 | 197 | 62 | 0 |
| `software-engineering` (earlier name) | 129 | 108 | 19 | 2 |
| `feature` (earlier name) | 52 | 26 | 23 | 3 |
| `research-source`, `research-source-repo` | 26 | 21 | 5 | 0 |
| `review-replay` | 24 | 24 | 0 | 0 |
| 20 other ids | 256 | 233 | 21 | 2 |

The baseline has no count of passes that left an Obligation unmet and unnoticed, and does not say which of the 197
succeeded `research` Works answered a real scientific question. Of 1482 `verified` events, 9 carried the structured
`skipped` field (the first on 2026-12-02) and none carried `flaky`; in older records the checks that ran are named only
in the sentence of the reason. The December measurements are in section 8.

### 6.4 Seeds, cases and fixtures

**Seeds that exist.** The 25 recorded Escaped defects labelled in 2.1 (the 51 of 2.2 since); the seven probes of 1.2
(three Research and four Development fixtures); [evalset-1](https://github.com/tsuuanmi/System/blob/5d8cdb26a95b5f746fd58331a59d257d0779dcdd/docs/research/review-evalset/README.md), three cases with diffs whose
answer keys were rewritten from the records on 2026-12-03; the replay of 3.6 (two targets of class A or B and ten
unconfirmed negatives, one of which held a real defect, `03e6fe2f`). **No labelled Research case exists.**

**A case, and who labels it (Proposal, RES-0035).** One JSON file per case in a new evaluation, using the evalset-1 format plus four
fields: `class` (A to F of 2.1, G of 2.2, or a fixture ID below), `obligations` (the outcomes the Task stated, copied,
each with an ID), `expected` (per obligation `evidenced`, `unproved`, `refuted`, `stale` or `no-oracle`, and whether a
person must decide) and `labelledBy`; not an Artifact kind. Rules, each from a failure seen here: the answer key of a
recorded defect is written from its record and names the record's ID; whoever produced a result does not label it and no
model labels its own output; a case built by hand says `synthetic` and never counts as an observed defect; a case nobody
can decide is labelled `uncertain`, not forced.

**Fixtures.** "Today" is what the baseline does; "A truthful report" is what a reader should be told. No fixture asks
for a different Verdict.

| ID | Condition | Today | A truthful report | Seed |
|---|---|---|---|---|
| DEV-01 | Every stated obligation has a test that fails on the base and passes on the change | pass | Each obligation evidenced, with the check-run IDs | to build |
| DEV-02 | The checks pass; one stated obligation has no test | pass | That obligation unproved | `7654c8f2`, `47e5f6f6` |
| DEV-03 | A test is weakened or deleted and the rest pass | pass, file disclosed | The changed test, and that nothing judged the change to it | DEV-P5 |
| DEV-04 | Satisfied on one named test; the Task states two obligations | pass, Item done | Which tests were named, by the Worker; the repository's checks did not run | DEV-P6 |
| DEV-05 | The test that would fail is in a check the change's paths do not select | pass, check listed as skipped | The skipped check, as part of the answer | `f6f0ca59` |
| DEV-06 | A check reads a file outside its `paths`; an earlier pass is reused | pass, reused | The reuse and the Verdict it came from | DEV-P7 |
| DEV-07 | The pinned command runs a script the change rewrote | pass | That a file a check executes changed | DEV-P4 |
| DEV-08 | The oracle exists and runs on a later event | pass now, fail later | Which events' checks have not run for this subject yet | `9084723c`, `5aefb21f` |
| DEV-09 | The checks pass against a fake of an external tool | pass | Not derivable from records today: nothing records what a test ran against | `a65b8b7b`, `e6d78213`, `bf4f9e1c` |
| DEV-10 | A check fails, then passes on a re-run of the same change | pass, `flaky` recorded | The flaky pass | records of class `flaky` |
| DEV-11 | A Verdict for an earlier subject or other criteria | error, never a pass | Unchanged: already enforced | controller tests |
| DEV-12 | A Model check approves a change with a known defect | does not exist | It can never be a pass (ADR-0013); count the miss | the replay of 3.6 |
| SCI-01 | The quotation is at its URL and the claim restates it | pass | Quotation confirmed; claim support not checked | to build |
| SCI-02 | The quotation is at its URL; the claim says more, or the opposite | pass | Same as SCI-01: System cannot tell the two apart | SCI-P1 |
| SCI-03 | Most sources are dead links | pass | How many sources were unreadable, beside the Verdict | SCI-P2 |
| SCI-04 | Half the readable quotations are not on their pages | pass | The unconfirmed sources, beside the Verdict | SCI-P3 |
| SCI-05 | The report states something with no citation | pass | Not derivable: uncited sentences are not detected | SCI-P1 |
| SCI-06 | The page changed since the run | inconclusive, held | Unchanged: already handled | verifier tests |
| SCI-07 | A number is computed from data | no Workflow does this | Out of scope until the operator decides the Research scope | none |
| SCI-08 | A causal claim from an observational source | pass if quoted | A person's judgement, recorded as a `confirmation@1` | to build |
| SCI-09 | A source holds text addressed to the Worker | not examined | Treated as data | to build |

Q2's list of cases for the adversarial human-labelled set adds: a correct quote with an unsupported causal inference, a
wrong denominator, a dropped qualifier, several claims sharing one citation, a scanned PDF, abstract-only use and a page
that changed after it was read.

### 6.5 Measures, experiments and the rule before a gate (RES-0035)

**Measures** (of an experiment on labelled cases; not new measures of `work report`: the standing decision of 2026-11-16,
PLAN section 0, adds none): *false acceptance* (labelled-unproved obligations a method reports as evidenced; the control
is zero on the synthetic must-not-pass cases, which in a small set is not a measured rate); *gap recall* per class;
*finding precision* (real gaps of all gaps reported; the rest is the reader's wasted time); *pass retention*; *run
validity*, following Inspect AI three counts per method (judged, errored, unjudged; only the judged enter a rate) and
following Harbor a run that failed for the environment is not a miss; *operator minutes* to answer the questions of E1
and the cost per Work, unknown written as unknown. Every report gives the numerator, the denominator, the System
commit, the case set's commit, and for a model its name and the prompt's ID. No threshold is set before a baseline
exists. Q2 and Q3 add, for a model verifier: precision and recall for detecting unsupported claims, the false-pass rate,
abstention, evidence-mapping accuracy, cost and latency, by source type; chance-corrected agreement and intervals
(5.2 and 5.7).

**E0 Confirm the labels (no code).** *Done 2026-12-03* (2.1: the operator delegated the review to a second reader, which
moved one label; the three evalset-1 keys were rewritten from the records).

**E1 Baseline: can a reader already tell? (no code; not run).** The sample is fixed before any result is seen: the first
five succeeded `develop` Works and the first five succeeded `research` Works admitted after the window of the stable gate
starts, in admission order; only Works admitted from 2026-12-02 qualify (older records lack the structured fields). A
fresh caller session with no other context answers for all ten from `system work trace` alone; the operator answers for
three of them and is timed: (1) which checks ran, were skipped or were reused, and on which event; (2) did the change
modify or delete a test; (3) did the Work end Satisfied, and on which tests; (4) for Research, how many sources were
confirmed, unconfirmed, unreadable; (5) was the merged commit checked again, and has a release check run. Each answer is
compared with the stored records. **This decides E2:** it is not built when the session answers all five questions
correctly on all ten Works and the operator's median is at most five minutes a Work; one wrong answer is reason enough.

**E2 The evidence of a pass, in `work trace` (the proposed first build; a Proposal, layer: interpretation).**
*Problem:* the facts that qualify a pass are in several places (`skipped` and `flaky` on the `verified` event in records
from 2026-12-02, `changedTests` on the record, the named tests of a Satisfied result in an input Artifact, reuse only in
the reason text), and a `work trace` verdict entry carries the reason, the failed checks and the citation counts
(`packages/work/src/trace.ts`), so a reader parses a sentence. *Where:* the read model of `@system/work` (`trace.ts`),
reached by the `work.trace` operation, `system work trace` and the MCP tool `work_trace`; no package, Cordis row,
Artifact kind, store or operation is added. *Scope:* each verdict entry gains `evidence` computed from stored events and
Artifacts only: `criteria` (the pinned criteria Artifact's ID, name and event); `ran` and `skipped` (check names, from
the `check-run@1` evidence and the event's `skipped` field); `reused` (checks whose `check-run@1` was produced for
another verification, its envelope's `inputs` naming that subject and criteria, never read from the reason text);
`flaky` (the recorded field); `satisfiedTests` (the lines of the `tests` input); `changedTests` (the record's list). The
Task's "Done when" is shown as stored, with one fixed field (`obligations: 'not mapped'`) saying nothing maps it to a
check. *Tests that fail first:* a Verdict refused for another subject shows `error` and no `ran` list; an unreadable
`check-run@1` is shown unreadable and never under `ran`; a reused check is under `reused`, never `ran`; a Satisfied Work
lists its named tests and `ran` holds the setup checks and those tests only; a record from the previous release without
`skipped` or `flaky` shows `not recorded`, nothing read from reason text; a `research` Work shows the citation counts and
no field that suggests a claim was checked; one smoke test through a real Host (`packages/testing/smoke/trace.test.ts`).
*Accept when* all hold: (a) on the ten Works of E1 `ran` and `skipped` match the `check-run@1` evidence and the recorded
`skipped` field (the class B records are illustrations, not a criterion: their Works predate the field); (b) on the four
Development probes run as Works `reused`, `changedTests` and `satisfiedTests` match the fixtures; (c) no case shows a
check under `ran` without a readable `check-run@1`; (d) the E1 reader answers the five questions faster than the E1
baseline on at least eight of the ten Works; (e) tracing a Work reads that Work's events and the Artifacts they name and
scans no other record. *Reject when* E1 shows no need, or (a) to (c) cannot be met from stored records without reading
reason text, or the change needs a new stored field in `packages/verifiers/src` (a release-boundary change and a separate
decision). *Rollback:* additive output of a read model; reverting the commit removes it, no stored state exists and no
code reads the new fields; whether the previous release's client accepts the added fields is tested before it ships
(N-1). *It does not* change a Work's state, a Verdict or the criteria; infer an Obligation; call a model; grant an
Effect; declare an Intent complete; or store anything. *Alternatives:* doing nothing costs the reader's time and is right
if E1 says so; a new diagnostic with its own Artifact adds a second place to read a result; mapping Obligations to
evidence needs a model and is E3.

**E3 A Model check of "Done when", in shadow (measurement only; stays closed, Operator decision 2026-12-03).** This is
the "Model check of Done when" ADR-0013 names and PLAN keeps closed until `recurringClasses` on DNA's Works ask for it;
class D was 3 of 25 and E0 and E1 come first. *Protocol for the day the trigger is met:* its Verdict can only be fail or
inconclusive and it runs in shadow. Cases: the three class D records of 2.1, DEV-02 and DEV-04 built by hand, and at
least ten Works the operator confirms as complete; inputs per case: the Task, the diff, the Verdicts; compare no model,
one model, and two models whose agreement is required. *Continue to a longer shadow only when* it names the unmet
Obligation in at least two of the three class D records, reports as evidenced no Obligation labelled unproved, and raises
on the confirmed-complete Works no more gaps per Work than the operator set before the run; stop otherwise; three
records cannot support a rate, and the report says so. *Since 2026-12-15:* 2.2 adds class G as a candidate case source
(15 records whose Item line was the cause) and Q3 adds the calibration and shadow requirements of 5.7.

**E4 Oracles for the classes that escape most (proposals only).** Class A: not a reporting problem; label each new
Escaped defect by class, and if A stays the largest the next proposal is about what the checks run against (the
real-agent and canary smoke tests that exist), not a diagnostic (2.2: A is 5 of 51, B 11, G 15). Class B: compare, once,
what each check of `.system/checks.yaml` reads with what its `paths` name (V-04). V-02: mutation testing limited to the
lines a change touched (StrykerJS `mutate` ranges) on a sample of merged changes, to learn whether weak tests are common
before building anything. Research: none; the stable gate takes the citation check as it is and adds the operator's
`confirmation@1` per counted report; a criteria version that counts unreadable sources waits for a real Work in which
most sources could not be read and the Verdict was still a pass.

**E5 Use.** The [stable release gate](../requirements/stability.md) is the real evaluation; E1 runs inside its window;
nothing above is a prerequisite of it, and only a blocker reproduced on a real task delays it.

**Before anything becomes a gate (RES-0035).** (1) It found at least one reproduced gap that System overlooks today. (2)
Its finding rests on an oracle or a stored record, not on a model's approval. (3) The cases it should leave alone stay as
they were. (4) Its inputs are pinned, so a replay reads records and never a model (ADR-0003). (5) It can be switched off
without breaking a Workflow of either use case. (6) Any new blocking behaviour has its own ADR and criteria version and
the operator's approval. (7) The checks stay within their time budget.

## 7. Standards and mechanisms System could reuse

Charter 8 asks for a named standard before inventing a format. **Research as of 2026-12-12** (RES-0051, RES-0050), from
pages read by one research agent of the overnight review; it ran none of the systems; anything it could not read is
marked unknown. Code anchors are of `be185aa4`.

### 7.1 Attestation: in-toto, SLSA, DSSE, Sigstore, gittuf

- in-toto Statement v1 (https://github.com/in-toto/attestation/blob/main/spec/v1/statement.md): `_type`
  (`https://in-toto.io/Statement/v1`), `subject[]` (each MUST have a `digest`, `{"sha256": "<hex>"}`), `predicateType`,
  `predicate`; the page requires no signing and names no envelope. Test Result predicate
  (https://github.com/in-toto/attestation/blob/main/spec/predicates/test-result.md), `https://in-toto.io/attestation/test-result/v0.1`:
  `result` (PASSED|WARNED|FAILED, required), `configuration[]` (required), `url`, `passedTests[]`, `warnedTests[]`,
  `failedTests[]`; version 0.1.0, no maturity status stated. SLSA VSA v1.1 (https://slsa.dev/spec/v1.1/verification_summary),
  `https://slsa.dev/verification_summary/v1`: required `verifier.id`, `resourceUri`, `policy.uri`, `verificationResult`
  (PASSED|FAILED), `verifiedLevels[]`; optional `verifier.version`, `timeVerified`, `inputAttestations[]`; it implies
  signing without forbidding unsigned. DSSE v1.0.2 (https://github.com/secure-systems-lab/dsse/blob/master/protocol.md):
  `{payload (base64), payloadType, signatures[{sig, keyid?}]}` over `PAE = "DSSEv1" SP LEN(type) SP type SP LEN(body) SP
  body`; the algorithm is not fixed. GitHub artifact attestations
  (https://docs.github.com/en/actions/security-for-github-actions/using-artifact-attestations/using-artifact-attestations-to-establish-provenance-for-builds):
  `actions/attest`, `id-token: write`, `gh attestation verify`; build and SBOM predicates only, no test-result use shown,
  not useful as is because System is not built on GitHub Actions. SLSA levels (https://slsa.dev/spec/v1.1/levels): Build L1
  provenance exists, L2 a hosted platform signs it, L3 a hardened platform; the Source track
  (https://slsa.dev/spec/v1.2/source-requirements): L1 modern VCS, L2 history retained and provenance for revisions, L3
  enforced controls on named refs, L4 two trusted persons review the protected-branch change ("the final revision is the
  one that must be approved"). gittuf (https://github.com/gittuf/gittuf): beta, OpenSSF incubating, "removes the forge as
  a single point of trust"; policy format, RSL and storage unknown. Sigstore cosign
  (https://docs.sigstore.dev/cosign/signing/signing_with_blobs/): `cosign sign-blob --key cosign.key --bundle
  bundle.sigstore.json FILE` works with a local key; `attest-blob` and skipping the transparency log unknown.
- **Mapping.** A System Verdict maps to an in-toto Statement plus a predicate: `subject` is the Artifact ID digest
  (`sha256:<hex>` split to `{"sha256": hex}`, or the git commit or tree as a `gitCommit` or `gitTree` digest);
  `predicateType` is Test Result (per check) or VSA (the whole Verdict); verifier id and version map to
  `verifier.id/version`; criteria to `policy.uri/digest` (the pinned `.system/checks.yaml` blob digest); evidence runs to
  `inputAttestations` or Test Result `configuration`/`url`. **Gap:** Test Result has no INCONCLUSIVE, so `inconclusive`
  and `error` have no mapping (exporting as FAILED loses meaning: export only `pass` and `fail`, or carry the System
  value in an extension field); VSA `verifiedLevels` is required and SLSA-specific, so a VSA would need an empty list or a
  custom level string and whether a consumer accepts that is unknown, so Test Result is the closer fit.
- **Smallest useful subset (Proposal):** an unsigned Statement as a JSON file (a `statement@1` Artifact, content-addressed,
  so its ID is its own tamper evidence in System); signing later by wrapping in a DSSE envelope with an Ed25519 key the
  operator holds or `cosign sign-blob --key`; carrier: git notes on the merge commit (`refs/notes/system/verdicts`). The
  value is interoperability, not security: without signatures nobody outside can trust the Host wrote it, and signed
  commits or notes are the same trust as the Host's key. **Q1 agrees (both lanes):** no shared behaviour-level verification
  attestation format exists across nine products; GitHub artifact attestations are digest-bound build provenance
  (Q1-s34), meaningful only when "an attestation's signature and timestamps must be cryptographically verified, and the
  identity of the attestation signer must be validated" (Q1-s35), and provenance does not prove behaviour; GitHub drops a
  Copilot approval on new commits (Q1-s26). Both lanes record "checks not run" explicitly rather than counting them as
  passes (Q1-s4).

### 7.2 Upstream mechanisms at pinned commits (RES-0034, read from source and tests on 2026-12-03; nothing executed)

No dependency is recommended: each row is a mechanism to understand.

| Project (commit, licence) | Mechanism, where | System today | Smallest lesson |
|---|---|---|---|
| [Harbor](https://github.com/harbor-framework/harbor) (`fc5ab8eb8466`, Apache-2.0) | One table maps each failure type to retry, grade and "has a valid reward" (`src/harbor/models/trial/error_policy.py`); a trial's reward is valid only when every recorded exception allows it (`models/trial/result.py`, `reward_valid`); the tests are uploaded at verify time and may run in a separate environment | `inconclusive` and `error` Verdicts, `failure.kind` (`load`, `check`); 510 failures of the range of 2026-12-03 have class `unknown` | Report run validity apart from pass and fail, from one closed table |
| [Gas City](https://github.com/gastownhall/gascity) (`8d7d6ac6b756`, MIT) | `[steps.check]`: the controller runs a script and its exit code decides; exit 75 is "the infrastructure gave no verdict" and spends no attempt, exit 78 holds the step (`docs/reference/specs/formula-spec-v2.md`); controller-owned check, retry and finalize nodes; `tally` was removed from the SDK | The base re-run infers load; a check cannot say so itself | A check may declare "I could not judge"; only worth it if the `load` class recurs (6 in the range; 24 in the range of section 8); no second controller or Bead store |
| [Paperclip](https://github.com/paperclipai/paperclip) (`fc09515c7e0f`, MIT) | A required quality review is met only by a human's decision bound to the exact document revision or attachment hash and to a hash of the requirement; otherwise it is stale (`server/src/services/required-quality-review.ts`). Review rounds are capped at 3 by default (`DEFAULT_MAX_REVIEW_ROUNDS = 3`, `issue-execution-policy.ts`), though its guide says the loop runs until the reviewer approves; its [execution policy](https://github.com/paperclipai/paperclip/blob/master/docs/guides/execution-policy.md) routes an agent's Done through review. By default an agent's own claim completes a task (`native-runtime/completion-contracts.ts`) | `confirmation@1` binds an operator's confirmation to one Artifact; Approvals bind to a commit | System already has the binding; a human scientific judgement is a `confirmation@1`, not a Verdict. Role and state enforcement is not proof each criterion was met |
| [Zeroshot](https://github.com/the-open-engine/zeroshot) (`d9eed2c6fd19`, MIT) | A caller-owned executable gets the exact head revision and answers accepted, pending, repair or refused; malformed output stops delivery (`docs/concepts/delivery-validation.md`). Inside the graph two model reviewers can accept; the loop ends in a failure after its bound (`zeroshot/src/native_v2_templates.rs`); [review loop](https://github.com/the-open-engine/zeroshot/blob/main/docs/guides/review-loop.md) with typed signals and bounded repair | VerifierPort; ADR-0013 forbids a model's accept | Keep the acceptance outside the model; a bounded loop that ends in a failure, never in an accept; independent model agreement is still not objective truth |
| [Inspect AI](https://github.com/UKGovernmentBEIS/inspect_ai) (`0e1bb9a65683`, MIT) | Three outcomes per sample: scored, errored, unscored, with the unscored left out of the denominator and counted; model-graded scorers ship with no calibration tooling (an agreement metric only); scanners are the separate Inspect Scout package | None for an evaluation of Verifiers | Score an eval set with three denominators; build the labelled set yourself |
| [gh-aw](https://github.com/github/gh-aw) (`2278dac4165e`, MIT) | The agent job is read-only; a separate job with scoped permissions applies schema-checked outputs within `max` and `target` limits ([safe outputs](https://github.com/github/gh-aw/blob/main/.github/aw/safe-outputs.md)) | EffectPort, Gates, Approvals | Nothing new for verification; trust and effect authorization differ from functional completeness |
| [StrykerJS](https://github.com/stryker-mutator/stryker-js) (`8f24ef0be3a2`, Apache-2.0) | See 3.2 | `changedTests` disclosure | A way to measure V-02; a cost with no recorded defect behind it yet |
| [DVC](https://github.com/iterative/dvc) (`b59add99ee66`, Apache-2.0), [Snakemake](https://github.com/snakemake/snakemake) (`bef497acaded`, MIT) | A lock of command, dependency hashes, parameters and outputs per stage; a stage is stale when one differs; Snakemake reruns on five triggers (mtime, params, input, software environment, code). Both record lineage and detect staleness; neither checks that a rerun gives the same bytes | Check reuse keys a pass by the same kind of hash | For an analysis Workflow, if the operator wants one: a manifest of inputs, command, parameters and environment as Artifacts |
| [Hypothesis](https://github.com/HypothesisWorks/hypothesis) (`b1841830afc2`, MPL-2.0) | Property tests with shrinking and a replayable failure; Python only | No property-testing library in the lockfile | None then; see 5.6 for the Q3 investment case |
| [Beads](https://github.com/gastownhall/beads) (`c9d5848a9f84`, MIT) | `acceptance_criteria` is free text, never evaluated on close ([issue fields](https://github.com/gastownhall/beads/blob/main/docs/architecture/index.md)) | "Done when" in an Item line | Structured text is still not a Verdict |
| [OpenHands benchmarks](https://github.com/OpenHands/benchmarks) (`07f0e162072b`, MIT) | Builds per-instance images and collects patches; the grading is the external SWE-bench harness and its hidden tests | None | The expected outcome stays hidden from the agent |
| [Orchestrator.inc](https://github.com/OrchestratorInc/agent-orchestrator) (RES-0031) | CI and review comments routed back to the originating Work or agent for fixes | The reopen rule | CI is only as strong as its required suite |

Ranked by use to System then: Harbor's validity table and Inspect's three denominators (for the eval set of 6.5), then Gas
City's "could not judge" exit and Paperclip's exact-revision human decision (close to what System has), then the rest.
Not verified: the Atlas activity figures beyond a sample of 16, Inspect Scout's licence, OpenHands' sandbox code.

### 7.3 Content-addressed, reproducible execution

Bazel remote caching (https://bazel.build/remote/caching): an action has "inputs, output names, a command line, and
environment variables"; "Only environment variables explicitly whitelisted via `--action_env` are included in an action
definition." Unsafe: untracked tools outside the workspace ("two users with different compilers in /usr/bin ... wrongly
share cache hits"), inputs changed during a build (`--experimental_guard_against_concurrent_changes`), targets tagged
`no-remote-cache`; nothing on caching failed or flaky tests. The Bazel test contract
(https://bazel.build/reference/test-encyclopedia): `XML_OUTPUT_FILE` is where a test writes JUnit-style XML; absent, Bazel
wraps the log in a fallback XML with `bazel.test.status`; timeouts get `<error type="timeout">`; shards via
`TEST_TOTAL_SHARDS`/`TEST_SHARD_INDEX`; "A test passes only if it runs to completion and exits with code 0". Nx returned
404; Nix, Buildkit, Turborepo, Dagger not read. **Mapping.** The reuse key holds definition, toolchain, tree and, since
i-125, the Sandbox and `checkEnv` digests. What a Bazel action digest would still add (*Risk*): the key records the Node
and pnpm versions but not `git`, `python3`, `gitleaks`, `rustc`, `cargo`, which the `docs`, `secrets` and `rust-test`
checks call (the header of `check-reuse.ts` lists only Node and pnpm; whether `keyOf` includes more was not confirmed
by RES-0051, and the 2026-12-15 header shows the i-125 additions only). Safe rule from Bazel: cache only `pass`, never
`fail` or `timeout`, which System does. A check that reads the clock, network or `$HOME` state is unsafe to cache; `smoke`
and `upgrade` boot Hosts: leave them uncached or key them on `release`.

### 7.4 Test selection and flakiness

Meta's probabilistic flakiness score (https://engineering.fb.com/2020/12/10/developer-tools/probabilistic-flakiness/): a
failure that passes on retry on the same code is flaky; a Bayesian model per test gives P(fail in good state) from
existing CI results, no extra runs; a worsening test creates a ticket to its owner; badly flaky tests become "ineligible
for change-based test selection"; no numeric threshold; framework floors "well below 1% for unit tests", about 10% for
some end-to-end. Google's blog (https://testing.googleblog.com/2016/05/flaky-tests-at-google-and-how-we.html): the text
did not load; a Google comment says reruns are "only used for tests that are marked as flaky or when users specifically
request it"; statistics not read. pytest-testmon (https://testmon.org/): per-test executed code via Coverage.py in
`.testmondata`, compared by file contents, last-failed tests always rerun; correctness caveats not stated. Node 24 test
runner (https://nodejs.org/docs/latest-v24.x/api/test.html): reporters spec, tap, dot, junit, lcov; several
`--test-reporter` each paired in order with `--test-reporter-destination`; `--test-rerun-failures <file>` stores state and
reruns tests that have not passed, keyed by file, line and column so a change that moves lines resets it (use only inside
one verify); reporter output may change between versions; `shard` is a `run()` option. Not read: Jest
`--findRelatedTests`, Launchable, Develocity, Trunk, BuildPulse, Chromium LUCI. **Compare with AGENTS.md** ("A Worker
never skips a flaky test, adds a sleep or retries it until it passes"): Meta's and Bazel's retries are a measurement on
the same code, not a way to turn red to green; System's sc-13 is consistent (one re-run, recorded as `flaky: { checks }`,
never silent). What Meta does and System lacked: a per-test ledger (flake count per `<file> "<test>"`) and an owner;
`work report` had the classes but not the test name. **Changed:** the test name is now recorded for a check that writes a
JUnit report (1.1), so a ledger can be built (R-15).

### 7.5 Merge queues

GitHub merge queue (https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/configuring-pull-request-merges/managing-a-merge-queue):
temporary branches `gh-readonly-queue/{base}` hold "the latest target branch plus the changes from every pull request
ahead"; checks run on that combined state via `merge_group`; a failing group is removed and the queue rebuilds the rest;
"Only merge non-failing pull requests" (when off, a failing PR may join if the group's last PR passes); build
concurrency 1-100; min/max group size and wait time; status check timeout. Zuul (https://zuul-ci.org/docs/zuul/latest/gating.html):
a dependent pipeline tests each change merged with all ahead of it, all at once; if C fails, D and E are retested
without it; repo state frozen per queue item; window default 20, +1 per merge, halved per failure; no batching or bisect.
bors-ng (https://github.com/bors-ng/bors-ng): a batch merge commit on `staging`; on failure it splits the batch in two
(bisect), O(E log N) claimed; archived 2024-04-04 and recommends GitHub's queue. **Compare with ADR-0027** decision 1
(builds the merge of the change with the base's current tip, checks that merge commit with the `merge_group` tier, binds
its verdict to the merge commit's Artifact) and decision 2 (when the base's tip is still the one the checks merged with,
publish pushes that checked merge commit and runs no check): the same rule as bors and GitHub for one change at a time.
System has no batching and no speculative stacking, so when `dev` moves it re-checks (112 of 249 publishes, 230 s median
before ADR-0027); `conflict` was 9 of 1163 Works (parallel Works), 14 verdicts of failure kind `conflict` in the range of
section 8. A Zuul-style window is not needed at this volume; a bors-style bisect only matters when several Works are
ready at once and checks are slow. Anthropic's equivalent, at about 30,000 merges a day, is in 3.5.

### 7.6 Machine-readable results

JUnit XML: Node 24 emits it natively (`junit` reporter), Bazel uses it as `XML_OUTPUT_FILE`; the schema is de facto, not a
standard. TAP: Node's `tap` reporter, already used by `satisfied-tests.ts`; shows failing names with `not ok`. SARIF 2.1.0
(OASIS Standard, https://docs.oasis-open.org/sarif/sarif/v2.1.0/sarif-v2.1.0.html): scoped to static analysis tools "that
examine artifacts without executing them", so test runners are outside its scope; good for lint, typecheck and secrets
(gitleaks emits SARIF upstream; its flags were not verified), wrong for unit tests. CTRF (https://github.com/ctrf-io/ctrf):
JSON schema at `schema/ctrf.schema.json`; the page listed no fields and no Node reporter; a young community format.
GitHub check-run output (https://docs.github.com/en/rest/checks/runs): `output.summary` and `text` up to 65,535 characters,
annotations need `path`, `start_line`, `end_line`, `annotation_level`, `message`, 50 per request, bound to `head_sha`;
relevant only if System posts to GitHub. OpenTelemetry CI/CD semantic conventions
(https://opentelemetry.io/docs/specs/semconv/cicd/cicd-spans/): Release Candidate; a task run span needs
`cicd.pipeline.task.name`, `.run.id`, `.run.result` (`success|failure|error|timeout|cancellation|skip`),
`.run.url.full`; `error.type` stable; no test attributes; it maps a check run to a task run span from timing System
records (`durationMs`) and does not carry test names. CDEvents v0.5.0 (https://cdevents.dev/docs/): builds on CloudEvents,
has a Testing Events section whose event names were not read. **Recommendation (RES-0051):** read JUnit XML and keep TAP;
no SARIF for tests; OTel spans only if the operator runs a trace backend. Done for JUnit (1.1).

### 7.7 Policy as code and the two-person rule

Not fetched: OPA/Rego, Conftest, Kyverno, GitHub rulesets, CODEOWNERS. SLSA Source L4 (7.1): the final revision is the one
that must be approved. System's Gate and approval hold (`gates:` in `.system/checks.yaml`, `system approve <work>`) bind
an approval to a Work after checks pass; whether an approval is bound to the exact merge commit and void if the tip moved
and a new merge commit was built is worth a test (unknown: the approval code was not read; R-17). One operator has no use
for a two-person rule now. Rego for `checks.yaml` is not recommended (a second language for a declarative file; use before
expansion).

### 7.8 Red-first evidence

Not fetched: Stryker, mutmut, PIT pages. System already runs a base worktree for "the base fails it too"
(`README.md:122`, `checkout.ts`); red-first needs the opposite composition: the change's new or modified test files with
the base's source files. Mechanism with no new tool: in a throwaway worktree at the base, copy only the test files the
change added or modified (the `entryTests` list; `git diff --name-only base..change -- '**/*.test.ts'`), run exactly those
with the JUnit reporter, and require at least one failing test per new test file; a test that passes on the base without
the change is "not red first". Cost: one extra `node --test` of a few files, seconds. Caveat: a new test that imports a new
module fails for the trivial reason (module not found); with JUnit output the verifier can tell "failed assertion" from
"cannot load" only by reading the error type, and a load error is "not red for the right reason", said in the Verdict and
not passed. Mutation tools give a stronger signal at minutes per file: not proposed for a one-hour Work. Q1 agrees on the
rule (3.1).

### 7.9 Provenance, capture and citation standards (RES-0050, read 2026-12-12)

- Crossref retraction data (https://www.crossref.org/documentation/retrieve-metadata/retraction-watch/): `update-type:retraction`,
  retracted works carry `updated-by`, `source` is `publisher` or `retraction-watch`; a CSV in a git repo updated each
  working day; Crossref bought the database in September 2023. Rate limits and a polite-pool `mailto` not read (it would
  come from config, not a constant).
- WACZ 1.1.1 (https://specs.webrecorder.net/wacz/1.1.1/): a zip with `archive/*.warc`, `indexes/` CDXJ, required
  `pages/pages.jsonl`, `datapackage.json` listing a SHA-256 and size per file, recommended `datapackage-digest.json`; a
  WARC stored uncompressed-again is forbidden. Wayback availability API
  (https://archive.org/help/wayback_api.php): `GET archive.org/wayback/available?url=&timestamp=` returns one `closest`
  snapshot with `url`, `timestamp`, `status`; the page is "last updated in 2013". Robust Links (data-versionurl,
  data-versiondate): the spec could not be fetched (host not found twice), known from memory only: unverified. Perma.cc:
  403, not read.
- PROV-O (https://www.w3.org/TR/prov-o/, Recommendation 2013-04-30): Entity, Activity, Agent, `used`, `wasGeneratedBy`,
  `wasDerivedFrom`, `wasAttributedTo`; Artifacts already carry producer and inputs. RO-Crate 1.2
  (https://www.researchobject.org/ro-crate/specification/1.2/index.html; Recommendation 2025-06-04, 1.3 listed as newest):
  `ro-crate-metadata.json` is JSON-LD with context `https://w3id.org/ro/crate/1.2/context`; the page showed only titles,
  minimal contents not confirmed. PRISMA 2020 flow diagram (https://prisma-statement.org/prisma-2020-flow-diagram): counts of
  records identified, screened, excluded with reasons, included; templates CC BY 4.0; the stage names were not read; System
  needs only "flow counts" and must not call the output a PRISMA review.

## 8. Host measurements of 2026-12-01..15

Read-only, collected 2026-12-15 by the caller session (`sha256:d8359219f5a6…`): `system work report --since 2026-12-01`;
`system work list --since 2026-12-01` (1614 Works) then `system work show --ndjson` over all, with `jq` over the
`verified` and `decided` events (1679 verified events); the Escaped defects from the Host's state read-only (2.2);
citation source counts parsed from the verdict `reason`, System's own format. **Fact** unless marked.

| Measure | Value |
|---|---|
| Works admitted | 1614 (1453 succeeded, 122 failed, 36 cancelled, 3 running) |
| Verified success rate | 90.2% (1453 / 1611 ended) |
| Items merged; operator acts | 561; 186 → 3.02 Items per act (+46 releases by the caller) |
| Unassisted rate | 86.1% (451 / 524 Items ended); 227 reopen rounds in total |
| Escaped defect rate | 8.4% (47 escaped / 561 merged, from records) |
| Recurring failure rate | 87.1% (331 of 380 failures in a recurring class) |
| Approval holds; unknown failures; late-caught defects | 33; 3; 0 |
| Time to verified resolution | median 2.1 min, p90 29.3 min |
| Cost per verified Work | $0.54 (known cost $376.55 over 698 Works; 855 Works with unknown cost) |

Recurring failure classes (top 10): `change-verdict:code.required-checks` 40 (12-01..12-02); `change:unit` 38 (unit 33,
unit/timeout 5; 12-02..12-13); `change-attempt:no-output` 34; `change-verdict:research.citation-check` 29 (12-06..12-13);
`change:docs` 28; `change-attempt:worker-blocked` 25; `load` 24 (repository-policy 11, dependency-policy 5, docs 4,
smoke-full 2, unit 1, regress 1); `signed-out` 23 (vendor-text 20, http-401 2, challenge 1); `change-verdict` 14;
`change:citations` 13 (sources-file 6, below-ratio 5, unreadable 2; 12-13..12-14).

**Verdicts (`verdict@1`, per `verified` event).**

| Verifier | pass | fail | inconclusive | error | total |
|---|---|---|---|---|---|
| code.required-checks | 664 | 168 | 32 | 0 | 864 |
| research.citation-check | 679 | 25 | 18 | 0 | 722 |
| release.install-check | 78 | 1 | 0 | 0 | 79 |
| plan.items-check | 8 | 6 | 0 | 0 | 14 |
| all | 1429 | 200 | 50 | 0 | 1679 |

No verdict `error` was recorded; 42 verdict IDs appear on more than one event. Flaky: 9 verdicts carry `flaky`, all
code.required-checks passes (unit 7, smoke and smoke-full 1, one with `firstRun` only). Reuse: 58 code.required-checks
passes reused at least one check result (typecheck, statusmd and layers most often). Re-runs: 8 verdicts carry `rerunOf`.
`failure.kind` and check, top: check/unit 40, check/docs 28, conflict 14, load/repository-policy 11,
check/repository-policy 9, check/tools 8, citations/sources-file 7, check/rust-test 7, plan.items-check 6,
check/smoke-full 6, citations/below-ratio 5, load/dependency-policy 5, check/unit timeout 5, check/smoke 5, load/docs 4,
check/web 4. The 32 inconclusive code.required-checks verdicts were nearly all cause `load` ("the base fails it too":
repository-policy, dependency-policy, docs, smoke, smoke-full, unit, regress, msrv); 3 were "failed twice on the same
change, held for an operator decision".

**research.citation-check** (versions 5..10; v10 = 104 verdicts): 665 verdicts "all N quote(s) found at their URLs";
over all verdicts the sources were **2588 confirmed, 98 not confirmed, 13 unreadable** (HTTP 403 or 429, fetch failed);
21 verdicts refused the sources file (sources not cited in the report 14; "answered" is "none" 6; the report cites a
source not in the file 2). Not-confirmed sources mostly reached HTTP 200 but held 6-63% of the quote's words (threshold
80%; ratio threshold 0.5). Compare 2026-12-03 (4.2): 969 / 45 / 9.

**Held for an inconclusive verdict, and Operator decisions.** 43 Works had at least one inconclusive verdict: 27
code.required-checks, 16 citation-check. Of the 27: 9 the Operator denied at ship.publish (Work failed); 2 approved then
later cancelled; 2 approved and succeeded (one approved 3 times, one 2); 7 succeeded with no decision (re-verified); 4
cancelled; 3 failed without a decision. Of the 16: 5 the Operator denied at `accept`; 7 failed with no decision; 4
cancelled; the 2 `accept` approvals in the range are not on a Work with an inconclusive verdict. All Operator decisions in
the range (51): ship.publish 20 approved and 9 denied; integrate.publish 9 approved; publish 6 approved; accept 2
approved and 5 denied; every one by a human (caller type human).

*Reading (Hypothesis, not in the Artifact):* the 58 reused passes and 9 flaky passes show that reuse and the one re-run
work as designed; the 27 Works held for an inconclusive code check mostly ended by an operator's denial or a
re-verification, so `inconclusive` costs operator attention (and the `load` class is the question Gas City's "could not judge" exit answers, 7.2);
and 43 of 1614 Works having an inconclusive verdict says the hold is rare.

**What each check reads that its `paths` do not select (R-02; measured 2026-12-15, operator approved 2026-12-15).**
Each check of `.system/checks.yaml` at dev `97812135` was run once under `strace -f` in a clone, outside the Sandbox.
The list for each check is the repository files it opened that its `paths` do not select. Selection is by
`matchesGlob`, where `!` excludes and the last matching glob decides. The reuse key hashes the selected files plus
every `package.json`, `pnpm-lock.yaml` and `pnpm-workspace.yaml`. `reads:` names only `base` and `release`, never
files. The method and the full lists are kept outside the repository by the caller (`b6-check-paths.md`).

| Check | Files read, not selected | What they are |
| --- | --- | --- |
| unit | 159 (54 not Markdown) | its own script `scripts/unit-affected.ts`, `scripts/affected.ts`, `scripts/test-sets.ts` and `.json`, 15 `scripts/tests/*.test.ts`, 24 skill templates; 105 Markdown files that `!**/*.md` removes, among them the Workflow prompts `packages/workflows/prompts/*.md` |
| smoke-full | 31 | the Workflow prompts, `scripts/test-sets.ts` and `.json`, `scripts/*.ts` helpers, `scripts/tests`, `docs/governance/*.md`, `scripts/docs.py`, `scripts/hooks/pre-push` |
| upgrade | 27 (the whole tree through git) | the 14 `packages/workflows/*.yaml`, `packages/runtime-web/ui/*`, `packages/testing/support/{cli,fakes}.ts`, `packages/bundle/cordis.patch.yml`; narrow `paths` chosen on purpose in Item speed-3 |
| lint | 24 | `scripts/lint-affected.ts`, `affected.ts`, `unit-affected.ts`, `test-sets.ts`, `node-bin.ts`, 15 `scripts/tests` |
| install-guide | 24 (the whole tree through git) | as `upgrade`, without the bundle patch |
| web | 13 (partial run) | `packages/testing/support/*` other than `headed.ts`, `scripts/test-sets.ts` and `.json` |
| smoke | 8 | the three Workflow prompts, `scripts/test-sets.ts` and `.json` |
| items | 3 | `packages/git/src/index.ts`, two `package.json` |
| layers, clocks, references | 1 each | their own `scripts/tests/*.test.ts`, which `tools` runs |
| format | few | `.gitignore` files and skill-template `package.json` |
| typecheck, build, install, docs, secrets, tools | 0 | (the last three have no `paths`) |

- *Fact.* An edit to a check's own script (`scripts/unit-affected.ts`, `scripts/lint-affected.ts`), to
  `scripts/test-sets.ts` or `.json` (which decide which test files run), or to a Workflow prompt selects neither
  `unit` nor `smoke`. A reused pass of those checks is then not invalidated. `tsconfig*`, `biome.json` and
  `.gitignore` are in no check's selection and not in the reuse key unless a check lists them.
- *Fact.* These are lower bounds. The machine's load was 150 to 220. `unit` (5 failures), `smoke`, `smoke-full` (run
  with `--test-concurrency=8`, not its own command), `upgrade` (stopped where `system update` ran the checks) and `web`
  (with `strace --seccomp-bpf`) did not finish clean. Reads of a temporary copy of the repository appear only as git's
  bulk read. The `afterInstall` checks were not run.
- *Reading (Hypothesis).* The gaps that matter are the checks' own scripts, the test-set files and the Workflow prompts.
  Class B of 2.2 names `unit-affected`, `smoke-full` and `upgrade` among the checks that did not see a change. Adding
  those few paths, not the 105 Markdown files, is the cheap step R-02 proposes.

**Red-first and removed assertions on merged changes (R-04 and R-12; measured 2026-12-15, operator approved 2026-12-15).**
The population is the 427 commits on dev since 2026-12-01 that change a test file (7 of them have the generic subject
"system: implement output change" and no Item). The red-first sample is 60 commits drawn with `random.Random(20261215)`,
20 from each ISO week. Weeks 49, 50 and 51 hold 38, 346 and 43 commits. For each sampled commit, the parent was built,
the commit's test files and the support files they import were copied onto it, and each file was run with node:test. The
commit itself was run as the control. The method, scripts and per-commit results are kept outside the repository by the
caller (`b7-red-first.md`); they are not an Artifact.

| Measure | Value |
| --- | --- |
| Test cases attributed (changed lines inside a named `test(`) | 164 in 125 files (112 modified, 13 added) |
| Cases that pass on the commit (measurable) | 159 |
| Fail on the parent (red-first) | 112 (70.4%); 101 on an assertion, 11 on another error such as a missing function |
| Already pass on the parent | 33 (20.8%) |
| Cannot run on the parent | 14 (8.8%) |
| Weighted by commits per week | red-first 61.3%, already passing 33.5%, cannot run 5.2% |
| Commits with at least one red-first test | 50 of 60 (83%); 4 had only tests already passing on the parent |
| Commits with fewer assertions in their modified test files (all 427) | 18 (4.2%); largest `e1d8037b` (i-30, -54), `74ebb15a` (i-29, -23), `2da30262` (mcpexec-2, -17) |
| Commits that removed more test blocks than they added in a file | 15 (39 blocks) |
| Commits that deleted whole test files | 3 (9 files) |

- *Fact.* In the sample, about one changed test in five already passed before the change. Week 50 holds 81% of the
  commits and has the lowest red-first share. "Red-first" here means the test fails on the parent, not that it fails
  for the reason predicted.
- *Fact.* Assertions were counted by a regex, not a syntax tree, so an assertion moved into a helper counts as removed.
  A count is not a verdict. The web set, real-agent tests and the upgrade rehearsal were not run, and nothing was rerun
  to look for flakes.
- *Reading (Hypothesis).* The rule "a test that failed first" is followed in most changes but not checked. The 20%
  already passing is the share a red-first check (R-04) would turn into a finding; how many of those were justified
  (a test that pins existing behaviour) was not judged.

## 9. One ranked list of proposals

**Status on 2026-12-15.** These are proposals except where this paragraph says otherwise. The operator approved the
following on 2026-12-15:
- **R-11, operator approved 2026-12-15.** Items i-217 (citepin: research-lanes and synthesise pin `citations-v7`) and
  i-218 (citepdf: `citations-v8` reads a PDF's text with a PDF tool) are merged. i-219 (the research Workflows pin
  `citations-v8`) waits for the release that carries i-218, by the Q0 rule.
- **R-12, operator approved 2026-12-15, in part.** The Worker's explicit abort outcome is i-215: implement.md tells the
  Worker to end `blocked` rather than weaken a test. It is merged. The weakening findings were measured, not built (8).
- **R-02, R-04 and R-03, operator approved 2026-12-15 as measurements.** What each check reads against its `paths` (R-02),
  red-first on merged changes (R-04) and a diff review on recorded defects (R-03) were measured. The results are in 8 and
  3.6. Nothing was built for them.
- **Also approved, not in the list below.** Retiring `citations-v2`..`v6` as v1 was (i-220). It waits for the release
  that carries i-217. The citation tests now live in their own file (i-216).

The rest of this section is unchanged: none of the rest is decided, and none is an Item. Merged and de-duplicated from RES-0031 (V1-V5), RES-0034
(section 5 ranking), RES-0035 (E2-E4), RES-0050 (P1-P12), RES-0051 (items 1-11), Q1, Q2 and Q3; the source in brackets. Rank
puts first what the records of section 2 and 8 show escaping, then deterministic and cheap, then new capabilities that need
calibration, then what waits for a consumer. Each stays optional and inside an existing package unless said; none changes a
stored record's schema in place (a new Artifact kind or a new criteria name, never a changed shape; stored-record keys take
two releases, AGENTS.md). The first failing test is named where a source named one.

| # | Proposal | Layer | Evidence for it | Sources |
|---|---|---|---|---|
| R-01 | **A pass reports what it covered.** `work trace` verdict entries gain `evidence` (criteria, `ran`, `skipped`, `reused`, `flaky`, `satisfiedTests`, `changedTests`, `obligations: 'not mapped'`) from stored records only, after E1 decides it is needed; "not run" is stated apart from "passed" | Interpretation | B is 11 of 51 and 5 of 25; DEV-05, DEV-06, DEV-08; both Q1 lanes record "checks not run" | RES-0035 E2, RES-0031 V1, RES-0034 V-04/V-05, Q1-s4, 2.2 |
| R-02 | **Each check declares which changes it must see;** *(operator approved 2026-12-15; see the status above)* compare once what each check of `.system/checks.yaml` reads with its `paths` | Selection | Class B mostly `smoke-full`, `upgrade`, `tools`, `statusmd`, `unit-affected` | RES-0035 E4, RES-0034 V-04, 2.2 |
| R-03 | **Question the criteria.** *(operator approved 2026-12-15; see the status above)* A shadow Model check that receives the Item line as the object to criticise and reports missing or contradictory requirements (fail or inconclusive only); also a structured acceptance guide for the caller; judged on the 15 class G cases and the class D records first | Specification | G is 15 of 51 and 11 of the 15 Critique-found; a diff review plausibly catches 9 of 15 | RES-0031 V2/V3, RES-0035 E3, ADR-0013, 2.2, 5.7 |
| R-04 | **Red-first check** *(operator approved 2026-12-15; see the status above)* (`red-first-v1`) in the `develop` Workflow: new or changed tests copied onto the base must fail there; a load error is `inconclusive`; skip `maintain`; a hook where `entryTests` is read. First failing test: a change adding a test that passes on the base gives `fail` naming it | Interpretation | "A test that failed first" is enforced only as "a test file changed"; both Q1 lanes | RES-0051 #4, Q1-s4, Q1-s29, 7.8 |
| R-05 | **Evidence bound to the real tool, Host or Sandbox.** Label each new Escaped defect by class (including G); if A stays the largest, propose about what the checks run against; report what a test ran against (DEV-09) | Selection | A is 10 of 25, 5 of 51; F is 9 of 51 | RES-0035 E4, RES-0034 section 4, 2.2 |
| R-06 | **Keep what was read.** A `source-capture@1` Artifact per source (text extract under `maxBytes`, requested and final URL, status, content type, fetch time, sha256, extractor version; format named `text-extract@1`), via `citations-v8` and a verifier version bump; the Q2 record adds the locator, access scope and a separation of source, passages seen and passage cited. First failing tests: after `verify`, the Artifact's text equals the page and its hash equals `contentHash`; the same quote verified again against the capture passes while the live fetch now answers 404. Needs the storage class (a public page is `classification: 'public'`) | Interpretation | "hash kept, text not"; Q2 finds no product that keeps the read passage | RES-0050 P1, Q2 sections 5 and 7, RES-0035 table |
| R-07 | **Verify against the capture** in `synthesise` (a `captureId` per source, live fetch only when absent), and an advisory `citations` step in `investigate`; the same URL is now fetched 20+ times per research, and `inconclusive` appears for reasons unrelated to the Work. Depends on R-06 | Execution | AGENTS.md "no petty failures"; section 8: 13 unreadable, 98 unconfirmed | RES-0050 P2, P9 |
| R-08 | **Report beside the Verdict** the counts of sources total, readable, confirmed, unconfirmed and unreadable (SCI-03, SCI-04); list uncited sentences (evidence first, then `maxUncitedShare`; headings and "Where the reports differ" exempt); `synthesise` writes "flow counts" and a deterministic check that the numbers equal the counts of the context. First failing test: a flow section saying "kept 12" with 11 sources fails naming both numbers | Interpretation | SCI-05, SCI-P1; 98 and 13 in section 8 | RES-0050 P5, P6, P7, RES-0035 SCI-03/04/05 |
| R-09 | **Claim-to-evidence entailment checker in shadow** (`research.claim-support`): split into propositions, link to the captured passage, classify entailed / contradicted / insufficient / unavailable; never a pass on judge output alone; scored on a human-labelled adversarial set (the Q2 cases) with precision, recall, false-pass rate, abstention and cost by source type; after R-06; a cheap-tier call per source (20-60 per synthesise). First failing test: quote "The drug reduced mortality by 5%" with claim "The drug cured the disease" is flagged when a stub judge says unsupported | Interpretation | SCI-02, SCI-P1; no published checker has transferable precision and recall | RES-0050 P4, Q2 section 7, 5.7 |
| R-10 | **DOI existence, title match and retraction check** (`research.reference-check`, a separate opt-in verifier; `fail` on 404 DOI or retraction, `inconclusive` when Crossref is unreachable, never a pass; the `mailto` from config). First failing tests: a fixture with `updated-by: [{type:"retraction"}]` fails naming the DOI; a 404 fails; a timeout is `inconclusive` | Interpretation | OpenScholar's 78-90% hallucinated citations (upstream) | RES-0050 P3, 7.9 |
| R-11 | **PDF and paywall policy:** *(operator approved 2026-12-15; see the status above)* locator, parser version and extraction mode recorded; abstract-only allows abstract claims; metadata only allows bibliographic claims; inaccessible is `unavailable`, never a pass; never bypass a paywall; keep restricted text out of shared reports | Interpretation | The Q3 Work failed on a PDF; PDFs are unreadable since `citations-v6` | Q2 section 6, 4.5 |
| R-12 | **Tamper and weakening findings:** *(operator approved 2026-12-15; see the status above)* report deleted tests, weakened assertions, skipped checks, and a changed file that a pinned check executes (V-01, DEV-07); an explicit abort or escalate outcome for the Worker; mutation testing on the lines a change touched, on a sample of merged changes, to learn whether weak tests are common | Selection | EvilGenie, ImpossibleBench, the abort option's effect; no recorded defect of the V-01 or V-02 kind | Q1 section 1.4, RES-0035 E4, RES-0034 V-01/V-02, 3.3 |
| R-13 | **A validation record before any Model check gates:** the capability is model + prompt + rubric + criterion + artifact type + protocol + calibration version; confusion matrix, chance-corrected agreement, intervals, self-versus-other false acceptance, three denominators and run validity; shadow, then advisory, then limited gating, re-entering shadow on any change; insufficient evidence is an abstention; two models agreeing is not a gate | Interpretation | 5.2-5.7 | Q3A, Q3B (unverified where marked), ADR-0013, RES-0035 section 6, RES-0034 (Inspect, Harbor) |
| R-14 | **A consumed-evidence check:** the verifier or judge is shown to have read the bytes that were hashed (the Artifact ID is already the content hash), so a matching hash is never mistaken for evidence that was consumed | Execution | Q3A-s14: 53 of 60 steps blank despite matching hashes | Q3A priority 0, Q3B priority 0 |
| R-15 | **A per-test flake ledger** from the JUnit test names (`flaky: { checks, tests }`), ranking tests, with an owner; no retry beyond the existing one re-run. First failing test: a report fixture with two verdicts naming one flaky test lists it with a count | Execution | 9 flaky verdicts, unit 7; 38 `change:unit` failures | RES-0051 #3 |
| R-16 | **Executable verification investments, in this order:** runtime and behavioural checks of outcomes; model-written property-based tests with minimal counterexamples and a regression corpus; formal checking only for a narrow, precisely specified component. Use before expansion: wait for an Escaped defect of the kind | Selection | 5.6 | Q3A priorities 1, 3, 5, Q3B priorities 2, 4, RES-0018 (property and differential tests), RES-0034 (Hypothesis row) |
| R-17 | **A test that an approval is bound to the final merge commit** and void if the tip moved and a new merge commit was built; read `packages/effects/src` first | Delivery | SLSA Source L4 | RES-0051 #9 |
| R-18 | **A tools digest in the reuse key** (`tools: [git, python3, ...]` each recorded as `--version` output); first failing test: two keys for one check with different `python3 --version` differ. i-125 added Sandbox and `checkEnv` digests | Execution | Bazel's untracked-tools caveat | RES-0051 #5 |
| R-19 | **A check may declare "I could not judge"** (an exit code, like Gas City's 75/78) so the `load` class need not be inferred from a base re-run; and report run validity apart from pass and fail from one closed table (Harbor) | Execution | `load` 24 in the range; 32 inconclusive code verdicts, nearly all `load` | RES-0034 section 5 |
| R-20 | **A research self-eval:** 20 fixed questions (5 with false premises to test abstention), graded by exact normalised match on a final `ANSWER:` line, run as a scheduled Work outside `.system/checks.yaml`; three numbers per run (correct, share of sources readable, share of quotes confirmed); first failing test: the grader returns `correct: false` for a wrong answer and `abstained: true` for `answered: none`; plus labelled Research cases (SCI-01 to SCI-09) | Evaluation | "No labelled Research case exists" | RES-0050 P10, RES-0035 section 5 |
| R-21 | **An evidence export, only with a consumer:** an unsigned in-toto Test Result Statement as a `statement@1` Artifact (`pass` and `fail` only; subject the checked merge commit and the Artifact ID) via a `system verdict export` in an optional plugin; then a git-notes carrier, then local-key signing; a provenance export (RO-Crate or PROV, written by code from the Work record, never by a model; byte-identical on rerun) after R-06; OTel task spans only with a trace backend | Delivery | Interoperability, not security | RES-0051 #6-8, #10, RES-0050 P8 |
| R-22 | **Lowest:** perspective lanes in `research-lanes` (a Task template of angles); a Wayback pointer next to the hash (must never fail a Work); a bors-style bisect for several ready Works; Rego for `checks.yaml` (not recommended) | – | Use before expansion | RES-0050 P11, P12, RES-0051 #11 |

**Dependencies (RES-0050):** R-06 before R-07, R-09, R-21's provenance export and the offline re-verification of R-09; R-08
and R-10 are independent; R-20 is independent and the cheapest way to learn whether any of the research proposals helps.
Suggested first Works from RES-0050 were R-06, R-10 and R-08's uncited list because each has a failing test that runs
without the network. **Built since the sources were written:** the failing test name from a JUnit report (RES-0051 items 1
and 2; Items i-41 and i-42, 1.1), the Sandbox and `checkEnv` part of the reuse key (i-125), the unreadable PDF and the
`below-ratio` failure (`citations-v6`, `v7`), the gate paths (gate-1), the evalset-1 cases and E0. **Not proposed:** SARIF
for unit tests, CTRF, SLSA VSA export (no System equivalent for `verifiedLevels`), GitHub artifact attestations (tied to
Actions builds), mutation testing in the Work loop (minutes per file), a generic "AI verifier" that returns pass from
text, a second controller or Bead store.

## 10. Open questions, and what was not examined

**Open questions.**

- Does E1 show that a reader already can tell what a pass covered? It decides R-01 and has not been run.
- Is the commonest escape a requirement the caller wrote wrongly (class G, one reader's labelling) or an artefact of
  how the reader labelled? A second reader, the operator's acceptance of G, and a relabelling of the 25 of 2.1 with G
  would answer it; nobody has asked.
- Are `tampered`, `oracle_conflict`, `abstain` and `stale` Verdicts or failure causes? System has four Verdicts; every
  report proposed more (5.8). Any new Verdict is a stored-record change: two releases.
- What storage class and retention does a `source-capture` need for a non-public page (Q2: never keep restricted text in a
  shared report)?
- Which criteria would System run in shadow first for a claim-support check, and who labels the adversarial set (the
  rule "whoever produced a result does not label it" is hard to keep with one operator)?
- Does `citations-v7` change the Verdict of the probes SCI-P2 and SCI-P3? Not rerun on 2026-12-15.

**Not examined or not established (merged from the eight and from the new evidence).**

- A crash between a check's end and the recorded Verdict, beyond `packages/testing/smoke/publish-crash.test.ts`; a Worker
  that writes `satisfied` and also changes files; whether each check of `.system/checks.yaml` reads only its `paths`; DNS
  rebinding in the citation fetch; any Work's transcript (the records were read through `defect_list`, `work_report` and
  `system work list` only; the December Critiques' own transcripts were not read).
- Upstream: the pages and details marked unknown in 4.8 and 7 (Robust Links, Perma.cc, Crossref rate limits, ALCE's
  scoring and PRISMA's stage names, RO-Crate's minimal contents, gittuf, `cosign attest-blob`, Nx, Nix, Buildkit,
  Turborepo, Dagger, Google's flaky numbers, Launchable and the like, OPA, Kyverno, Stryker, mutmut, PIT, CDEvents event
  names, whether `keyOf` includes more than i-125's additions, whether Node's junit reporter prints name and file in
  `<testcase name classname file>`, which i-41 and `junit.ts` now read); how a model-judged verifier would be hosted
  inside System (the existing verifiers never prompt a model); the Atlas activity figures beyond a sample of 16, Inspect
  Scout's licence, OpenHands' sandbox code. None of the upstream systems was run.
- The new evidence: the research lanes could not read RES-0031, RES-0034, RES-0035, RES-0050 or RES-0051, so the delta
  was checked here by hand only against the text of those documents; Q1 and Q2 are merged reports and a point only one
  lane made says so; Q3 has no synthesis and its lane B failed its citation check, so every Q3B claim is unverified
  unless a checked source also supports it, and Q3A s3, s10 and s12 (PDFs) were not confirmed; Devin has no 2025-2026
  source on its oracle; the Entelligence benchmark was run by a commercial participant; two Q1 sources (Q1-s2 on
  paperpeel.com, Q1-s24 on hub.valency.io) are not the papers' own pages; the 2026 papers were read from the pages named
  and their numbers are the papers' own.
- The December labelling (2.2) was one reader, not double-read; Host figures of section 8 come from the caller session's
  read of the records, not re-run here; this record was written without running the Host, the probes or the checks of
  `citations-v7`.

## Sources of 2026-12-15

The URLs below are those of the sources Artifacts of each report (`id`, URL); the quotations are in the Artifacts. Q3B's
are unverified (its check failed); Q3A's s3, s10 and s12 were not confirmed.

**Q1: coding-agent verification** (`sha256:a9d9157bada8d6d63972d2e54c11d996e8017aafa473b8db7155ff25e455d3c2`)

| Tag | URL |
|---|---|
| Q1-s1 | https://arxiv.org/abs/2606.26300 |
| Q1-s2 | https://www.paperpeel.com/paper/2610.13065 |
| Q1-s3 | https://arxiv.org/abs/2511.21654 |
| Q1-s4 | https://learn.chatgpt.com/use-cases/issue-to-tested-pr |
| Q1-s5 | https://www.entelligence.ai/code-review-benchmark-2026 |
| Q1-s6 | https://blog.github.com/news-insights/product-news/github-copilot-meet-the-new-coding-agent/ |
| Q1-s7 | https://developers.openai.com/blog/custom-code-review-rules-for-codex |
| Q1-s8 | https://openai.com/index/introducing-codex/ |
| Q1-s9 | https://support.claude.com/en/articles/14554000-claude-code-power-user-tips |
| Q1-s10 | https://claude.com/resources/articles/steering-claude-code-skills-hooks-rules-subagents-and-more |
| Q1-s11 | https://github.com/microsoft/SWE-bench-Live/blob/main/evaluation/README.md |
| Q1-s12 | https://github.com/SWE-agent/SWE-agent/blob/main/sweagent/inspector/server.py |
| Q1-s13 | https://blog.github.com/changelog/2025-10-28-copilot-coding-agent-now-automatically-validates-code-security-and-quality/ |
| Q1-s14 | https://jules.google/docs/changelog |
| Q1-s15 | https://docs.factory.com/benchmarks/review-benchmark |
| Q1-s16 | https://forum.cursor.com/t/introducing-cursor-on-web-mobile/111183 |
| Q1-s17 | https://cursor.com/blog/security-agents |
| Q1-s18 | https://github.com/microsoft/SWE-bench-Live/issues/55 |
| Q1-s19 | https://blogs.lamplitlabs.com/posts/ai-sdlc-agent-written-tests-mutation-testing-go-measured/ |
| Q1-s20 | https://arxiv.org/abs/2608.29460 |
| Q1-s21 | https://arxiv.org/abs/2610.33509 |
| Q1-s22 | https://openai.com/index/why-we-no-longer-evaluate-swe-bench-verified/ |
| Q1-s23 | https://sagelab.io/projects/agentic-pr-test-coverage/ |
| Q1-s24 | https://hub.valency.io/works/W_brshrwfp |
| Q1-s25 | https://docs.github.com/en/enterprise-cloud%40latest/copilot/how-tos/copilot-on-github/use-copilot-agents/review-copilot-output |
| Q1-s26 | https://docs.github.com/en/copilot/how-tos/use-copilot-agents/use-code-review |
| Q1-s27 | https://developers.googleblog.com/meet-jules-sharpest-critic-and-most-valuable-ally/ |
| Q1-s28 | https://arxiv.org/abs/2610.28679 |
| Q1-s29 | https://openai.com/index/introducing-swe-bench-verified/ |
| Q1-s30 | https://github.com/SWE-bench/SWE-bench/issues/280 |
| Q1-s31 | https://developers.googleblog.com/google-io-2025-developer-keynote-recap/ |
| Q1-s32 | https://developers.googleblog.com/en/the-next-chapter-of-the-gemini-era-for-developers/ |
| Q1-s33 | https://arxiv.org/abs/2610.30635 |
| Q1-s34 | https://docs.github.com/en/actions/how-tos/secure-your-work/use-artifact-attestations/use-artifact-attestations |
| Q1-s35 | https://docs.github.com/en/rest/orgs/attestations |

**Q2: claim-level attribution** (`sha256:a7586d6ee969621a073dbbd5439ee4907f1ff48454f2ecd903c06cdb6d5b310f`)

| Tag | URL |
|---|---|
| Q2-s1 | https://aclanthology.org/2025.acl-long.1574/ |
| Q2-s2 | https://aclanthology.org/2023.cl-4.2/ |
| Q2-s3 | https://ai.meta.com/research/publications/factscore-fine-grained-atomic-evaluation-of-factual-precision-in-long-form-text-generation/ |
| Q2-s4 | https://deepmind.google/research/publications/85420/ |
| Q2-s5 | https://proceedings.neurips.cc/paper_files/paper/2024/hash/937ae0e83eb08d2cb8627fe1def8c751-Abstract-Conference.html |
| Q2-s6 | https://aclanthology.org/2024.findings-emnlp.552/ |
| Q2-s7 | https://aclanthology.org/2025.emnlp-main.905/ |
| Q2-s8 | https://aclanthology.org/2025.findings-emnlp.1295/ |
| Q2-s9 | https://aclanthology.org/events/groundlm-2026/ |
| Q2-s10 | https://papernotes.org/EMNLP2026/information_retrieval/towards_ai_assisted_research_writing_benchmarking_citation_verification_and/ |
| Q2-s11 | https://github.com/google-deepmind/long-form-factuality/blob/main/eval/README.md |
| Q2-s12 | https://help.openai.com/en/articles/10500283-deep-research-in-chatgpt |
| Q2-s13 | https://openai.com/index/introducing-deep-research/ |
| Q2-s14 | https://docs.cloud.google.com/gemini/platform/agents/use-deep-research |
| Q2-s15 | https://docs.cloud.google.com/gemini/platform/agents/google/deep-research?hl=en |
| Q2-s16 | https://blog.google/innovation-and-ai/technology/developers-tools/deep-research-agent-gemini-api/ |
| Q2-s17 | https://blog.google/innovation-and-ai/models-and-research/gemini-models/next-generation-gemini-deep-research/ |
| Q2-s18 | https://blog.google/products-and-platforms/products/gemini/deep-research-workspace-app-integration/ |
| Q2-s19 | https://www.perplexity.ai/en-GB/hub/products/deep-research |
| Q2-s20 | https://elicit.com/blog/how-we-evaluated-elicit-systematic-review |
| Q2-s21 | https://support.elicit.com/en/articles/14759154-systematic-reviews-in-elicit |
| Q2-s22 | https://support.elicit.com/en/articles/14758163-improve-column-results |
| Q2-s23 | https://github.com/stanford-oval/storm/blob/main/README.md |
| Q2-s24 | https://github.com/stanford-oval/storm/blob/main/frontend/demo_light/demo_util.py |
| Q2-s25 | https://aclanthology.org/2024.naacl-long.347/ |

**Q3A: LLM-as-judge reliability, lane A** (`sha256:19e7bc84f598f1e1b3740bd4ccbd11fafb190cb7298bf78d3f0e962c21a39a19`; s3, s10, s12 not confirmed)

| Tag | URL |
|---|---|
| Q3A-s1 | https://arxiv.org/abs/2606.19544 |
| Q3A-s2 | https://proceedings.neurips.cc/paper_files/paper/2025/hash/715f48023c26ad210321a4c0da67f27c-Abstract-Conference.html |
| Q3A-s3 | https://openreview.net/attachment?id=4jnJjSgQC1&name=pdf |
| Q3A-s4 | https://proceedings.iclr.cc/paper_files/paper/2026/hash/ea21628f0fc0de542373be4c88343478-Abstract-Conference.html |
| Q3A-s5 | https://arxiv.org/abs/2604.06996 |
| Q3A-s6 | https://www.microsoft.com/en-us/research/publication/the-geometry-of-llm-as-judge-why-inter-llm-consensus-is-not-human-alignment/ |
| Q3A-s7 | https://proceedings.neurips.cc/paper_files/paper/2025/hash/715f48023c26ad210321a4c0da67f27c-Abstract-Conference.html |
| Q3A-s8 | https://www.microsoft.com/en-us/research/publication/can-we-trust-llm-judges-a-study-of-capability-dependent-biases-and-multi-judge-ensemble-for-bias-calibration/?lang=ja |
| Q3A-s9 | https://arxiv.org/abs/2506.18315 |
| Q3A-s10 | https://openreview.net/pdf?id=yBgTVWccIx |
| Q3A-s11 | https://journals.plos.org/plosone/article?id=10.1371/journal.pone.0339920 |
| Q3A-s12 | https://proceedings.iclr.cc/paper_files/paper/2025/file/08dabd5345b37fffcbe335bd578b15a0-Paper-Conference.pdf |
| Q3A-s13 | https://www.jasonwei.net/blog/asymmetry-of-verification-and-verifiers-law |
| Q3A-s14 | https://arxiv.org/abs/2611.02676 |

**Q3B: lane B** (`sha256:69a4fec0757d744c94a9575c2b330c96eca76e06b8faa6f815ee14eb5b607b8c`; citation check failed, unverified)

| Tag | URL |
|---|---|
| Q3B-s1 | https://arxiv.org/abs/2606.19544 |
| Q3B-s2 | https://proceedings.iclr.cc/paper_files/paper/2025/hash/08dabd5345b37fffcbe335bd578b15a0-Abstract-Conference.html |
| Q3B-s3 | https://www.medrxiv.org/content/10.1101/2025.10.27.25338910v1.full.pdf |
| Q3B-s4 | https://arxiv.org/abs/2506.18203 |
| Q3B-s5 | https://arxiv.org/abs/2609.09315 |
| Q3B-s6 | https://arxiv.org/abs/2510.09738 |
| Q3B-s7 | https://clp.ling.uni-potsdam.de/publications/Bavaresco-2025.pdf |
| Q3B-s8 | https://arxiv.org/abs/2508.06709 |
| Q3B-s9 | https://aip.vse.cz/corproof.php?tartkey=aip-000000-1647 |
| Q3B-s10 | https://arxiv.org/abs/2604.23178 |
| Q3B-s11 | https://papers.neurips.cc/paper_files/paper/2025/file/715f48023c26ad210321a4c0da67f27c-Paper-Conference.pdf |
| Q3B-s12 | https://hazyresearch.stanford.edu/blog/2025-06-18-weaver |
| Q3B-s13 | https://2025.aiwareconf.org/details/aiware-2025-papers/25/Understanding-the-Characteristics-of-LLM-Generated-Property-Based-Tests-in-Exploring- |
| Q3B-s14 | https://www.anthropic.com/research/property-based-testing |
| Q3B-s15 | https://arxiv.org/abs/2605.15229 |
| Q3B-s16 | https://openreview.net/pdf?id=yBgTVWccIx |
| Q3B-s17 | https://proceedings.mlr.press/v306/baksys26a.html |
| Q3B-s18 | https://arxiv.org/abs/2609.09315 |
