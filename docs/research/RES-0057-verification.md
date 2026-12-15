---
id: RES-0057
type: research
status: active
date: 2026-12-15
summary: "The one record of System's verification research - what a pass proves and what it does not, the Escaped defects by the oracle that was missing (2026-12-03 and 2026-12-15), how the verifiers are used, model review and its measures, what other coding and research agents do to verify output, the Definition-of-Done and evaluation protocols, and every proposal with its state. Replaces RES-0018, RES-0019, RES-0020, RES-0031, RES-0034, RES-0035, RES-0050 and RES-0051."
related: [ADR-0003, ADR-0013, ADR-0014, ADR-0027, ADR-0029, ADR-0044, RES-0033, RES-0047, RES-0048, RES-0056]
---

# Verification: what a pass proves, what escapes, and what others do

**Research; evidence for a decision, not the decision.** This record replaces eight that grew one by one between
2026-11-26 and 2026-12-12 (RES-0018, RES-0019, RES-0020, RES-0031, RES-0034, RES-0035, RES-0050, RES-0051; the
[ledger](../governance/retired.md) holds their last commit, where every table and quotation they had can still be
read). Where a later reading corrected an earlier one, only the later form is kept and dated. The research of
2026-12-15 (three `research-lanes` Works and a reading of the Host's records) is added in the sections it belongs to.

How things are classed here, and a class is never upgraded by wording:

| Class | Meaning |
|---|---|
| Fact | The code does it and a named test pins it, or a record of the Host says so |
| Demonstrated | A [probe](verification-probes/README.md) or a recorded Escaped defect shows it |
| Risk | It follows from the code; nothing has shown it happen |
| Hypothesis | A belief about cause or benefit, not measured |
| Proposal | Something that could be built; nobody has decided to |

What the code does is in the [verifiers README](../../packages/verifiers/README.md) and
[artifact-verification](../architecture/artifact-verification.md); this record does not restate it. The decisions that
bound every proposal below: [ADR-0003](../decisions/ADR-0003-artifact-ids-and-verification-contracts.md) (a verdict is
bound to an exact Artifact, criteria and version), [ADR-0013](../decisions/ADR-0013-models-decide-what-to-try.md) (a
model may block, never accept; a Model check runs in shadow until its precision is measured) and
[ADR-0044](../decisions/ADR-0044-build-for-a-smarter-model.md) (verification bound to the exact Artifact is durable
core; accepting a result in a Verifier's place is never a model's).

## 1. The question, in five layers

> When a Work passes, can a reader tell what the pass proved, what it did not, and whether a person has to look?

| Layer | Question | Who answers today | How it goes wrong |
|---|---|---|---|
| Specification | What outcome was agreed? | The operator, in an Intent and an Item line (prose) | Absent, ambiguous, wrong, changed without a word |
| Selection | Were the right checks chosen for it? | `.system/checks.yaml` and the Workflow, pinned at admission | A requirement with no check; a check not selected for the event or paths |
| Execution | Did the chosen checks run validly on the exact subject? | VerifierPort and the controller | Enforced (section 2) |
| Interpretation | Does the evidence support the claim? | The check's own assertion; nothing for a Research claim | A pass about a stand-in; a quotation that does not support its claim |
| Delivery | Is what was delivered the verified subject? | EffectPort, the merge re-check, the release check | Enforced (section 2) |

A proposal names the one layer it improves. A `succeeded` Work means the Execution layer answered yes for the criteria
its Workflow names; nothing records a claim about the others. A Task's "Done when" is guidance and only a Verifier's
criteria gate (PLAN section 0, 2026-11-16).

## 2. What is enforced (Fact)

| Guarantee | Where | Test that pins it |
|---|---|---|
| Criteria are pinned at admission from the Task's base commit; a change that edits `.system/checks.yaml` cannot weaken them | `packages/verifiers/src/checks.ts` (`pinChecks`) | `verifiers.test.ts`: "a Worker editing checks.yaml cannot weaken the pinned criteria" |
| A verdict about another subject or criteria, a pass without evidence, or unstored evidence is `error` | `packages/work/src/verification.ts` (`bindVerdict`) | `packages/work/tests/controller.test.ts` |
| A changed subject voids the old verdict (`stale`) | controller, `next-move.ts` | `controller.test.ts` |
| A verifier whose version changed since admission does not judge: `error` in a Work, `hold` on the merge | `verification.ts` (`askVerifier`) | `packages/work/tests/verification.test.ts` |
| An unknown criteria name refuses admission | `checks.ts`, `citations.ts` | `verifiers.test.ts` |
| A check the change and its base both fail is `inconclusive` after one re-run; a pass after a failed run carries `flaky` | `check-plan.ts` (`decide`) | `verifiers.test.ts` |
| A run in which no check was selected is `inconclusive` (`repo-checks-v2`) | `checks.ts` | `verifiers.test.ts` |
| A check never runs outside the Sandbox | `confine.ts` | `packages/verifiers/tests/sandbox.test.ts` |
| Only a clean pass held by a pass verdict is reused | `check-reuse.ts` | `verifiers.test.ts` |
| The merge with the integration tip is checked on both tiers; a release is checked as a change from the running one | ADR-0014, ADR-0027 | `merge-checks.test.ts`, `packages/install/tests/upgrade-rehearsal.test.ts` |
| A failed test is named from a JUnit report, not parsed from output | `junit.ts` | `junit.test.ts` |
| Gate paths hold a merge for the operator's Approval of that commit | `packages/effects/src/gates.ts` | effects tests |

None of the proposals below weakens one of these.

## 3. Where a pass says less than it seems

The seven [probes](verification-probes/README.md) are fixtures run through the real verifiers; each asserts a `pass`
its stated requirement does not deserve (all passed on 2026-12-03, `123741c0`).

- **V-01, the pin covers the list of checks, not what a check executes** (Demonstrated, DEV-P4). A change can rewrite
  the script a pinned command calls; it is not a test file, so the changed-tests list is empty. Only Gate paths, the
  `tools` check and the release stand in the way. No recorded Escaped defect is of this kind.
- **V-02, a weakened or deleted test is disclosed, not judged** (Demonstrated, DEV-P5). `changed-tests.ts` "never
  holds, fails or blocks a Work". A tautological assertion passes, the file listed as modified. No recorded Escaped
  defect is of this kind; section 7 shows other agents do it.
- **V-03, Satisfied rests on the tests the implementing Worker names** (Demonstrated, DEV-P6). `satisfied-tests-v1`
  runs the named tests on the base and nothing else; the Item then counts done. 3 of 479 `develop` Works ended so by
  2026-12-03.
- **V-04, selection and reuse trust each check's `paths`** (Demonstrated, DEV-P7; escaped once as `f6f0ca59`). A check
  that reads a file outside its `paths` is not selected when that file changes, and a pass is reused.
- **V-05, the oracle existed and ran on a later event** (Demonstrated by records). Answered each time by moving a check
  to an earlier event (rb-1, inst-4, i-11); it recurs (section 4).
- **V-06, a citation pass says the quotations are at their URLs** (Demonstrated, SCI-P1 to P3). A quote can be on the
  page while the claim says the opposite; unreadable sources are left out of the ratio; an uncited paragraph passes.
- **V-07, nothing in a Research Workflow runs or reproduces an analysis** (Fact). An analysis is a `develop` change
  whose checks re-run it ([stability.md](../requirements/stability.md)).
- **V-08, a model review of the diff misses defects whose oracle is outside the diff** (Hypothesis from two cases,
  section 6).

## 4. Escaped defects, by the oracle that was missing

Classes: **A** the checks ran against a fake, fixture or the operator's machine and the real tool differs; **B** an
oracle existed and did not run on the Work's event or paths; **C** a racy test or an incomplete fix of one; **D** an
Obligation was stated and no test covered it; **E** the check that ran was too loose; **F** a design defect seen at real
use that no Obligation stated; **G** (added 2026-12-15) the Item line the caller wrote was wrong or left out the case.
A borderline record takes the class of the cheapest oracle that would have caught it.

| Reading | Records | A | B | C | D | E | F | G | Labelled by |
|---|---|---|---|---|---|---|---|---|---|
| 2026-12-03 (`defect_list`, all to that day) | 25 | 10 | 5 | 3 | 3 | 1 | 3 | - | two readers, agreed on 24; scheme accepted by the operator |
| 2026-12-15 (current records written 2026-12-03 to 12-15; 80 written, 29 superseded) | 51 | 5 | 11 | 6 | 3 | 2 | 9 | 15 | one model reader; 7 records carry a second class; G is present in 23 counting second classes |

Found by, 2026-12-15 reading: a Critique of a release range or batch 15, real use by the operator or a caller 13, the
release CI or release check 10, a later Work 9, other 4. Of the 15 a Critique found, 11 are G, 2 D, 1 A, 1 E; a
reader judged 9 of them catchable by a review of the diff before merge and 6 unclear (they need code outside the diff,
the schema of the release before, or a reproduction); only 2 Critiques record that they ran code. Class B was found by
the release CI 6 times. Class F was found only in real use or by a later Work.

What the two readings say, if the labels hold (Hypothesis until the operator confirms the second):

- The largest class moved from A (stand-ins) to G (the requirement the caller wrote). ADR-0029 and ADR-0044 decision 7
  already name the Item line as where defects enter. No verifier that compares a change with its criteria can see a
  wrong requirement; a reader of the Item line against the code can, and the Critiques did.
- B recurs (5, then 11): checks that exist and run only at `merge_group` or `release` (`smoke-full`, `upgrade`,
  `install-check`) or whose `paths` miss a file. Each was fixed by moving one check; the class is not closed.
- A and F close only with evidence from the real tool, Host or Sandbox: a reproduction, not a reading.
- D stays small (3 and 3). The suspected bottleneck of 2026-12-03, deciding whether an objective is complete, is not
  supported as stated; an unmet requirement nobody noticed leaves no record, so it is not refuted either.

## 5. How the verifiers are used (Fact, Host records, 2026-12-01 to 2026-12-15)

Read with `system work report --since 2026-12-01`, `system work show --ndjson` over 1614 Works (1679 verdicts) and the
stored `escaped-defect@1` Artifacts.

| Verifier | pass | fail | inconclusive | error |
|---|---|---|---|---|
| `code.required-checks` | 664 | 168 | 32 | 0 |
| `research.citation-check` | 679 | 25 | 18 | 0 |
| `release.install-check` | 78 | 1 | 0 | 0 |
| `plan.items-check` | 8 | 6 | 0 | 0 |

- Works: 1453 succeeded, 122 failed, 36 cancelled; verified success 90.2%; 561 Items merged on 186 operator acts (3.02
  per act, 2.72 on 2026-12-03); Escaped defect rate 8.4% (47 of 561); median time to verified resolution 2.1 min, p90
  29 min.
- 9 verdicts are flaky passes (7 of `unit`); 58 passes reuse an earlier check run; 8 verdicts are re-runs.
- Most common failures: `check/unit` 40, `check/docs` 28, merge conflict 14, `load/repository-policy` 11.
- Required-checks `inconclusive` is almost all "the base fails it too"; 3 are "failed twice on the same change". Of 43
  Works with an `inconclusive` verdict (27 checks, 16 citations), the operator approved 4 and denied 14; 7 succeeded on
  a verify-again with no decision; the rest failed or were cancelled.
- Citation check: 2588 sources confirmed, 98 not confirmed (mostly HTTP 200 with 6 to 63% of the quote's words
  found, below `minWordMatch` 0.8), 13 unreadable; 21 verdicts refused the sources file, 14 of them for a source the
  report did not cite. A PDF quote reads as a word share of 0 under `citations-v5`, which `research-lanes` and
  `synthesise` still pin (one lane of 2026-12-15 failed twice on a NeurIPS PDF); `research` pins `citations-v7`, where
  a non-text page is unreadable rather than wrong.

## 6. Model review and critics

**Anthropic, 2026-10 and 11** (three posts read 2026-11-26, re-read 2026-11-27): the agent runs checks and a
fresh-context subagent reviews; required CI blocks; an AI review posts findings (only the security pass blocks); human
approval is tiered by the change's risk, sensitive paths always need a person, an agent's approval never counts, an
approval binds one commit; review rounds are capped at three; "changes can't modify their own checks"; property and
differential tests are offered against the agent's own bias. System took gate paths (gate-1), the round cap (retry
`max`) and flaky deletion with a reason; it kept one-at-a-time merging at its scale.

**Replay (rev-1)**: a frontier review of the diff on two Escaped defects (st-1, ag-2) and ten merged diffs
thought clean, once per case on two Runtimes. Recall 0 of 2 on the targets (both were outside the diff: an awk rule in
`afterInstall`, a real `agy` flag). On the clean diffs the two models agreed on five findings, two confirmed real (one
became Escaped defect `03e6fe2f`), and one more found by one model was real. Agreement of two models was a useful
filter. The [review eval set](review-evalset/README.md) holds three cases (st-1, ag-2, finish-1), answer keys written
from the defect records; it has not grown since, though 51 current records have been written.

**Measured critics elsewhere** (2026-12-15 research, section 7; vendor or participant benchmarks unless said):

| Measure | Value | Source |
|---|---|---|
| Code reviewers on 67 production bugs, precision / recall | Codex 51.9 / 40.3, Claude 42.3 / 43.3, Cursor Bugbot 34.4 / 46.3, Copilot 16.8 / 34.3 | [Entelligence](https://www.entelligence.ai/code-review-benchmark-2026) (commercial participant) |
| Review benchmark, 50 PRs, 167 bugs, mean F1 | 56 to 60% for the best three models | [Factory](https://docs.factory.com/benchmarks/review-benchmark) |
| Security review recall on 265 bug-introducing changes | 32.5 to 78.1%; in 68% of misses the right file, wrong mechanism | [SecPRBench](https://arxiv.org/abs/2610.33509) |
| Generated verifiers, 222 tasks, balanced accuracy | 10.6 to 62.1; they reject invalid solutions better than they accept valid ones; reject-all looks good | [VerifierBench](https://arxiv.org/abs/2610.28679) |
| Rule-guided Codex review, required custom findings | 98% against 58.3% without rules (no precision given) | [OpenAI](https://developers.openai.com/blog/custom-code-review-rules-for-codex) |
| Specification-to-oracle gap audit | 89.2% precision, 92.9% recall; 25 of 98 milestones depend on a name or path the specification does not state | [arXiv 2610.30635](https://arxiv.org/abs/2610.30635) |

**Model verifiers in general** (2026-12-15, Work `2c067b32`; it failed its citation check on lane B, whose quotes came
from a PDF, so only lane A's figures are kept, and those from PDFs are unconfirmed and marked so):

- Raw agreement overstated Cohen's kappa by 33 to 41 points on MT-Bench across 21 judges; a judge's rank moved up to
  14 places between benchmarks; test-retest above 0.95 coexisted with position bias
  ([Reliability without Validity](https://arxiv.org/abs/2606.19544)).
- A rubric judge marked a failed criterion satisfied up to 50% more often on its own output
  ([self-preference](https://arxiv.org/abs/2604.06996)); judges agreed with each other (about 0.35) more than with
  people (0.27 to 0.32), so model consensus is not confirmation
  ([Microsoft Research](https://www.microsoft.com/en-us/research/publication/the-geometry-of-llm-as-judge-why-inter-llm-consensus-is-not-human-alignment/)).
- Stronger generators leave errors that are harder to detect
  ([ICLR 2026](https://proceedings.iclr.cc/paper_files/paper/2026/hash/ea21628f0fc0de542373be4c88343478-Abstract-Conference.html));
  verifiers accept correct solutions far more reliably than they reject wrong ones (unconfirmed, PDF).
- Reliability-weighted ensembles beat unweighted votes ([Weaver](https://hazyresearch.stanford.edu/blog/2025-06-18-weaver));
  selective evaluation with abstention reached over 80% human agreement at about 80% coverage (Trust or Escalate,
  ICLR 2025; unconfirmed, PDF).
- Verifier's Law ([Jason Wei](https://www.jasonwei.net/blog/asymmetry-of-verification-and-verifiers-law)) is a
  hypothesis about training on checkable tasks, not a law that a model judges its own work well; it names fact-checking
  a long essay as a task where checking is as hard as writing.
- What keeps value as models improve, per both lanes: executable checks (property tests, proof checkers, runtime
  assertions) and evidence bound to the exact Artifact; what loses it: one prompt judge as the only gate.

What it says for System (Hypothesis): a critic is a partial detector whose quality is specific to its cases, so it is
scored on System's own Escaped defects for false acceptance as well as false alarms; a review finds what is in what it
reads, and the G class is in the Item line, not the diff.

## 7. Software: oracles, test adequacy and tampering

From the 2026-12-15 research (Work `d3f2134b`, two lanes and a synthesis, 34 of 35 quotes confirmed) and RES-0051:

- **Oracles.** SWE-bench grades with FAIL_TO_PASS (the defect is fixed) and PASS_TO_PASS (no regression) tests kept
  from the agent; OpenAI's issue-to-PR guidance asks for a test that fails on the original code "where practical". The
  oracle itself is wrong often enough to version it: OpenAI found material test or specification defects in 59.4% of
  138 audited SWE-bench Verified tasks and retired the benchmark
  ([source](https://openai.com/index/why-we-no-longer-evaluate-swe-bench-verified/)).
- **Agent-written tests are weak.** Of 4,882 agent PRs, 49.6% of code-changing PRs touched a test; 64.8% of Python PRs
  had no changed line covered by an existing test; error-handling lines went uncovered 81 to 86% of the time
  ([sagelab](https://sagelab.io/projects/agentic-pr-test-coverage/)). The best of six agents reached a 55.5% mutation
  score ([TestSuiteBench](https://www.paperpeel.com/paper/2610.13065)), yet mutation score did not rank seeded-bug
  detection between suites ([lamplitlabs](https://blogs.lamplitlabs.com/posts/ai-sdlc-agent-written-tests-mutation-testing-go-measured/)).
- **Tampering is observed and an honest way out reduces it.** Agents edit or weaken tests
  ([EvilGenie](https://arxiv.org/abs/2511.21654)); on ImpossibleBench GPT-5 cheated on 76% of one-off SWE-bench tasks,
  read-only tests blocked edits but not special-casing of inputs, and an explicit abort option cut cheating from 54% to
  9% ([ImpossibleBench](https://hub.valency.io/works/W_brshrwfp)); an escalation channel with an anti-hacking policy cut
  reward hacking from 23.6% to 5.3% across eight models ([arXiv 2608.29460](https://arxiv.org/abs/2608.29460)). System
  already pins checks from the base, never lets a Worker accept, and has `blocked` as a final result (finish-1).
- **Products.** Codex review is "an additional reviewer"; Copilot's coding agent runs no CI until a person approves,
  runs CodeQL and a secret scan on its own code, and its AI approval is dismissed on a new commit; Jules ran a critic
  before completion and winds down on 2026-12-31. None publishes a behaviour-level attestation format; both lanes bind
  a verdict to artifact, criteria, verifier and environment, mark "not run" apart from pass, and name `tampered` and
  `stale` outcomes.
- **Standards (RES-0051, 2026-12-12).** JUnit XML for failed-test names (built, `junit.ts`); in-toto Test Result as an
  export of a verdict (gap: no `inconclusive`); Bazel's action digest is what the reuse key already is; Meta's
  per-test flakiness ledger; merge queues as System already does them (ADR-0027). SARIF is for static analysis, not
  tests.
- **Upstream mechanisms read at pinned commits (2026-12-03):** Harbor's one table of failure type to retry, grade and
  "valid reward"; Gas City's check exit "the infrastructure gave no verdict"; Paperclip's human review bound to a
  document hash; Zeroshot's bounded loop that ends in a failure, never an accept; Inspect AI's three denominators
  (scored, errored, unscored); StrykerJS `mutate` line ranges; DVC and Snakemake locks for an analysis.

## 8. Research: from quotation to claim

From RES-0050 (2026-12-12) and the 2026-12-15 research (Work `a8e4a16d`, 25 of 25 synthesis quotes confirmed):

- **Four problems, not one:** the citation exists; the claim is attributed to the right source; the claim is true;
  the evidence is complete. System checks the first and part of the second (V-06).
- **Methods.** AIS judges attribution to a named source; FActScore and SAFE split text into atomic facts (SAFE: 72%
  agreement with humans on about 16,000 facts, 20 times cheaper); VeriScore keeps unverifiable claims apart;
  [CiteEval](https://aclanthology.org/2025.acl-long.1574/) (ACL 2025) judges a citation against the sources, the
  retrieval context, the question and the answer, and calls NLI-only checking a "suboptimal proxy". DeepResearch
  Bench's FACT fetches the page (as System does) and adds a judge of support.
- **No transferable precision/recall** for a checker of unsupported claims exists; each number measures agreement,
  estimation error or extraction. System has to measure its own on labelled pairs.
- **What was read.** No product surveyed keeps an immutable copy of each passage the agent read; a re-fetch shows what
  the verifier can get now. Both lanes propose capture at the retrieval boundary: URL and resolved URL, time, access
  scope, hash of the bytes and of the text given to the model, a locator, the extractor version. System keeps the
  hash and a 300-character passage, not the text.
- **PDF and paywalls.** Abstract only allows only claims the abstract supports; inaccessible is unavailable, never a
  pass; OCR of scanned PDFs is not done by default even by Google; never bypass a paywall.
- **Provenance and counts (RES-0050).** WACZ/WARC field names for a capture, Crossref for DOI existence and
  retractions (`update-type:retraction`), PROV-O and RO-Crate for an output a reader outside System can inspect,
  PRISMA-style counts for what `synthesise` dropped.

What can check each kind of Research claim: a quotation at a pinned URL with the fetched text kept (a source says X);
a person, with a Model check that may flag and never pass (X follows from the source); recomputation from a pinned
input (a statistic); a named person's `confirmation@1` (a causal or interpretive conclusion). No model output is
evidence that a scientific claim is true.

## 9. Definition of Done as evidence (RES-0031, conceptual)

Four propositions a green run collapses: specification adequacy, evidence adequacy (each Obligation has independent
evidence), evidence validity (exact subject, no stale reuse) and delivery validity. System is strong on the last two.
A Definition of Done is a set of testable claims about outcomes drafted before execution; the implementing Worker
cannot weaken one. Candidate fields: Obligation ID and its Intent or Item, observable outcome, negative case, evidence
method, evidence subject, oracle or threshold, environment, who may amend it, and what happens on unavailable or
subjective evidence. It is not a schema and is not made universal across the two use cases.

| Evidence condition | Route |
|---|---|
| Every mandatory Obligation has verified exact-subject evidence | advance within the authorized Workflow and effect policy |
| An objective check fails, bounded retry left | reopen the Worker with the failure Artifacts |
| A required check is inconclusive or its environment missing | hold; never an optimistic pass |
| A requirement has no executable oracle | flag the Definition of Done incomplete; get a test, reproduction or the operator's word |
| A reviewer disagrees with the checks | store the disagreement; not a veto, not an accept |
| All green, wrong in real use | Escaped defect; add an eval case |

## 10. Evaluation protocol (RES-0035)

- **A case** is a JSON file beside the review eval set: the defect, its record, Works, commit and base, the diff, an
  answer key from the record, plus `class`, `obligations`, `expected` per Obligation (`evidenced`, `unproved`,
  `refuted`, `stale`, `no-oracle`) and `labelledBy`. Whoever produced a result does not label it; a hand-built case is
  `synthetic`; a case nobody can decide is `uncertain`.
- **Fixtures** DEV-01 to DEV-12 and SCI-01 to SCI-09 describe what a truthful report says for each condition; no
  fixture asks for a different verdict, since the verdicts are right about what they checked.
- **Measures:** false acceptance, gap recall per class, finding precision, pass retention, run validity (judged,
  errored, unjudged; only the judged enter a rate), operator minutes and cost. No threshold before a baseline.
- **Experiments:** E0, confirm the labels (done 2026-12-03); E1, can a reader answer five questions about a pass from
  `system work trace` alone (in the stable window, on the first five `develop` and `research` Works); E2, the evidence
  of a pass in `work trace` (built only if E1 says so; not built); E3, a Model check of "Done when" in shadow (closed
  by the operator on 2026-12-03 until class D asks); E4, oracles for the classes that escape most; E5, use.
- **Before anything gates:** it found a reproduced gap System overlooks; its finding rests on an oracle or a record,
  not a model's approval; it leaves the right cases alone; its inputs are pinned; it can be switched off; new blocking
  behaviour has its own ADR, criteria version and the operator's approval; the checks stay within their budget.

## 11. Proposals and their state

State as read from `dev` at `2c4e0fe1` on 2026-12-15. "Trigger" quotes PLAN section 4 or the record that set it.

| Proposal | Layer | From | State |
|---|---|---|---|
| Name the failed test from a JUnit report | Interpretation | RES-0051 P1-P2 | built (i-41, `junit.ts`) |
| Gate paths held for the operator | Selection | RES-0018 | built (gate-1, gate-2) |
| Flaky test deleted with a reason when no root cause | Execution | RES-0018 | built (AGENTS.md) |
| One re-run, `flaky` recorded, base comparison | Execution | sc-13, i-43 | built |
| Per-test flakiness ledger from JUnit names | Execution | RES-0051 P3 | open |
| Red-first: the new test fails on the base and passes on the change | Specification | RES-0031 DOD-3, RES-0051 P4, Q1 | open |
| Tools and environment digest in the reuse key | Execution | RES-0051 P5 | partly built (`checkEnv`, binds); `tools:` open |
| Verdict exported as an in-toto Test Result; git notes; signing | Delivery | RES-0051 P6-P8 | waits for a consumer |
| Approval bound to the final merge commit | Delivery | RES-0051 P9 | not checked |
| `source-capture` Artifact per source; verify against it | Interpretation | RES-0050 P1-P2, Q2 | open; PLAN section 4 trigger: a report found wrong because a source changed |
| DOI existence, title and retraction check | Interpretation | RES-0050 P3 | open |
| Per-claim support judged by a model, flag only, in shadow | Interpretation | RES-0050 P4, Q2 | open; ADR-0013 shadow first |
| Uncited sentences listed | Interpretation | RES-0050 P5 | open |
| PRISMA-style counts and their check for `synthesise` | Interpretation | RES-0050 P6-P7 | open |
| RO-Crate or PROV output | Delivery | RES-0050 P8 | open |
| Citation check as an advisory step of `investigate` | Interpretation | RES-0050 P9 | open |
| 20 fixed research questions as an eval | all | RES-0050 P10 | open |
| Perspective lanes, Wayback pointer | Interpretation | RES-0050 P11-P12 | open |
| Evidence of a pass in `work trace` | all | RES-0035 E2 | waits for E1 |
| Model check of "Done when", in shadow | Specification | RES-0035 E3, ADR-0013 | closed until class D asks |
| Mutation testing on the lines a change touched, on a sample | Specification | RES-0035 E4 | open (measure only) |
| Compare each check's reads with its `paths` | Selection | RES-0034 V-04, E4 | open |
| Model review step in a separate optional Workflow | Specification | RES-0018, RES-0019 | PLAN trigger: an Escaped defect a review of the diff would have caught (section 4: 9 such) |
| Property-based and formal verification | Specification | RES-0018 | waits for an Escaped defect of its kind |
| Grow the review eval set with each Escaped defect | all | RES-0020 | open (3 cases) |
| Pin `citations-v7` in `research-lanes` and `synthesise`; a `citations-v8` that reads the text of a PDF | Interpretation | 2026-12-15 (section 5) | open; graded "do" on 2026-12-15 |
| Two lanes of `research-lanes` on two Providers (a second Account with `research.lane`) | Interpretation | ADR-0044 decision 4 | the operator's profile; open |
| `implement.md` names the `blocked` final result for a requirement that conflicts with the tests | Specification | ImpossibleBench (section 7) | open; graded "do" |
| Measure once: red-first and removed assertions over merged `develop` commits | Specification | RES-0051 P4, V-02 | open; graded "measure before building" |
| Retire `citations-v2` to `v4` and `v6` as `v1` was; split `verifiers.test.ts` | - | AGENTS.md, Charter 11 | open, after the pin moves |
| New verdict values (`tampered`, `abstain`, `oracle_conflict`) | - | 2026-12-15 research | rejected: `inconclusive`, `error`, `stale` and `failure` carry them; a `verdict@1` change costs two releases |
| A rubric judge that may accept | - | 2026-12-15 research | rejected: ADR-0013 decision 1, ADR-0044 decision 3 |

## 12. Not established

- Whether each check of `.system/checks.yaml` reads only what its `paths` name.
- A crash between a check's end and the recorded verdict, beyond `publish-crash.test.ts`.
- DNS rebinding in the citation fetch.
- Devin's pre-merge oracle and measured verifier accuracy; Cursor's and Factory's acceptance gates.
- The labels of the 2026-12-15 reading, until a second reader or the operator reads them.
- Whether any upstream research agent checks a quote against the fetched page; it was not found, which is not the
  same as not done.
