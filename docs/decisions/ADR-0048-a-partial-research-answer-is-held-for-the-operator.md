---
id: ADR-0048
type: decision
status: accepted
date: 2026-12-16
summary: "A new criteria version citations-v9 checks the quotes of a research answer that declares itself partial and, when they hold, gives an inconclusive Verdict (cause partial-answer) that holds the Work for the operator's approve or deny, never a pass; v7 and v8 keep failing a partial answer, and a Work keeps the criteria it was pinned with."
related: [ADR-0003, ADR-0004, ADR-0013, ADR-0028, ADR-0036, ADR-0045, RES-0057, RES-0059]
---

# A partial research answer is held for the operator

**Accepted by the operator 2026-12-16; point 3 amended the same day.** `citations-v9` is on `dev` (i-225, pull
request #1420), and so is its pin in `research.yaml` (i-226, pull request #1421). Neither is released yet. It answers D-01 of
[RES-0059](../research/RES-0059-user-needs-and-external-tools.md#verified-outcomes-reading-end-to-end-runs-against-the-needs-r6):
no Verdict changes until i-225 ships.

## Context

- The `sources` Artifact of a research Worker declares `"answered"`: `"full"`, `"partial"` or `"none"`
  (`packages/verifiers/src/citations.ts:115`). Since `citations-v4` anything but `"full"` is a problem of the sources
  file (`citations.ts:626-627`), and the check reads no source while there is a problem (`citations.ts:646`): the Verdict
  is `fail`, cause `sources-file`, and its check Artifact holds no result for any quote.
- A `fail` reopens `investigate` once (`packages/workflows/research.yaml:12`; a retry follows only a `fail`,
  `packages/work/src/next-move.ts:123-124`). The question has not changed, so an honest Worker answers in part again.
- E2E-2 (`work:b4a164e4`, reported from the operator's Host on pull request #1406, not reproduced here) is that case: a
  partial report, 9 sources stored and none checked, two `fail` Verdicts, about 0.75 USD, the retry about 0.42 USD of it.
  It pinned `citations-v7` because the Host runs the release of `main`, whose `research.yaml` (version 12) pins v7;
  `dev` pins `citations-v8` (version 13, i-219), which waits for the next release.
- `citations-v8` differs from v7 only in reading a PDF's text (`citations.ts:54-58`); it keeps the `"full"` rule, so
  pinning it changes nothing here. Pinning v7 again is no rollback for a Work already pinned to another version: a Work
  keeps the criteria Artifact it was pinned with.
- Tests today: no unit test of `"partial"`, `"none"` or a missing `"answered"` in
  `packages/verifiers/tests/citations.test.ts` (its helper adds `"full"`, line 110-111); the smoke test
  `packages/testing/smoke/verify.test.ts:895-913` checks, through a real Host with a fake Worker, that `"partial"` and a
  missing value fail twice and that `"full"` passes. `"none"` is not tested.
- An `inconclusive` Verdict already means "held for the operator": an accept step holds the Work on it
  (`next-move.ts:239-262`), only a human approves it (ADR-0004 decision 11; `system approve`, a terminal and one typed
  confirmation, `packages/cli/src/cli.ts:308-312`), and a model may give it but never accept (ADR-0013).
- **"Only a human approves" names a caller type, not a confirmation of each decision** (clarified 2026-12-16 at the
  operator's request; nothing below is changed by it). The same hold can also be decided by the `approval.decide` tool of
  `system mcp` (ADR-0036). The Host refuses an agent caller on an operation of the Operator's Authority
  (`packages/host-protocol/src/index.ts:464`) and records the decision as `caller.type: human` with
  `channel: mcp` and the client's name and version (`packages/work/src/record.ts:17-23`, the `decided` event at
  `:324-330`). Under ADR-0045, a profile with `approval.confirm: false` lists `approval.decide` without
  `anthropic/requiresUserInteraction` (`packages/mcp/src/mcp.ts:292-293`, `:595`). The calling session then decides
  with no per-call prompt, and the stored event does not say whether a prompt was shown. So a decision recorded as a
  human's is made by a caller the Host accepts as human; with `approval.confirm: false`, no person need have confirmed that
  particular decision.
- **Decided by the operator on 2026-12-16** (a decision card, option "the session may approve"): with
  `approval.confirm: false`, a session's `approval.decide` over `system mcp` (a human caller, channel `mcp`) is a valid
  approval or denial of a Work held on `partial-answer`, as of any other held Work. Nothing else changes: no code, no
  added check on the Host, no new key in a stored record. The operator turned down two other options:
  - refusing an approval over MCP for such a hold while `approval.confirm` is `false`;
  - recording whether the client showed a prompt.

  Turning the per-call prompt back on is ADR-0045 decision 4.
- **This is an exception to ADR-0013 decision 1, and it is stated here as one.** ADR-0013 says that a model "never
  accepts". With `approval.confirm: false`, the session that approves the hold is a model acting as a caller. It runs under
  the operator's standing delegation (ADR-0045), with no per-call human action. So the operator's choice above is an
  **operator-authorized caller delegation exception**:
  - It covers the approval of a held Work by a caller session over `system mcp`. ADR-0045 already allows that for every
    held Work, so this record does not widen it.
  - It is not a proof that a person confirmed the particular decision.
  - It does not let a model *verifier* return `pass`. `citations-v9` never passes a partial answer, and ADR-0013 still
    holds for every verifier and check.
  - It keeps every existing limit: the Operator socket, the `approval.clients` allowlist, and the other `approval`
    switches. The Host still refuses an agent caller.
  - It ends with ADR-0045's switch: with `approval.confirm` back to `true`, each such approval again has a per-call
    prompt.

## Decision

1. **A new criteria version, `citations-v9`** (verifier version 12), as v8 except for a sources file whose
   `"answered"` is `"partial"`:
   - `"partial"` is no longer a problem of the sources file, so the quotes are read and checked by v8's rule and every
     result is recorded in the check Artifact;
   - the checks run in v8's order and keep v8's outcome: a quote with no words found (`no-quote-words`) and a ratio
     below the threshold (`below-ratio`) are `fail`, and no readable source is `inconclusive` (`unreadable`);
   - only where v8 would give `pass`, v9 gives **`inconclusive`, cause `partial-answer`**, with a reason that says the
     report answers part of the question and how many quotes were confirmed. It is never `pass`.
   - `"none"`, a missing `"answered"` and any other problem stay `fail`, cause `sources-file`, as in v8.
2. **Nothing is accepted without the operator.** `research.yaml` has no `inconclusive: fail`, so the Work is held
   ("inconclusive verification needs an operator decision") and it is approved or denied through the existing paths
   (`system approve` or deny at a terminal, or `approval.decide`, with the limitation in Context). There is no new verdict value, no new approval channel, no new record kind and no change
   to the Work ledger. A retry does not follow `inconclusive`, so the repeated attempt of E2E-2 is not paid.
3. **v9 and its pin ship in one release** (amended by the operator on 2026-12-16 on a decision card, option "keep
   the pin, amend ADR-0048"; the first text put the pin in the release after). This follows the precedent of
   `citations-v4` and `citations-v5`. The Q0 test allows it through one N-1 line
   (`packages/verifiers/tests/criteria-pins.test.ts:103-105`), and that line is removed once the release that adds v9
   is the last release. Why it is taken as safe: the Q0 rule exists because `system update` checks a release with the
   running Host's verifiers (`packages/workflows/README.md`, the Q0 rule). That check uses the code checks of
   `verify.yaml`, not `research.citation-check`. On the previous release, a `research` Work uses that release's own
   bundled `research.yaml` (v7 or v8). This is an inference from the README and the tests; it was not run. v9 is pinned in `research.yaml` only, with a new Workflow version and `prompts/investigate.md` saying that a partial answer
   whose quotes hold is held for the operator. `research-lanes.yaml` and `synthesise.yaml` keep v8 until a held partial
   answer has been seen on the Host.
4. **History is unchanged.** v7 and v8 keep their rule; a stored Verdict and a Work pinned to them read as before. v9 is
   retired only as v2 to v6 were (i-220): after checking that no stored Work pins it.

## Tests that must fail first

- Unit, `citations.test.ts`:
  - v9, `"partial"`, every quote confirmed: `inconclusive`, cause `partial-answer`, and the check Artifact lists a
    result for each source;
  - v9, `"partial"`, one quote with no words: `fail`, cause `no-quote-words`;
  - v9, `"partial"`, below the ratio: `fail`, cause `below-ratio`;
  - v9, `"none"`, a missing `"answered"` and a value outside the enum: `fail`, cause `sources-file`;
  - v8, `"partial"`: `fail`, cause `sources-file`, no result recorded (the old rule pinned).
- Smoke, through a real Host with the fake Worker: a research Work pinned to v9 whose sources say `"partial"` ends held
  on `citations` with one Verdict (no automatic reopen); after `system approve` it is accepted with the decision
  recorded; after deny it fails. `"none"` fails, as `"partial"` and a missing value do under v8.

## Considered

- **Keep the rule (status quo).** Honest, but the operator gets no evidence on a partial answer and pays a retry that
  repeats it.
- **Check the quotes and still fail** (v9 without point 2). Keeps the evidence, changes no verdict meaning, but a
  partial answer can never be accepted and the retry is still paid: `retry` has no cause filter
  (`packages/work/src/workflow.ts:36`), and adding one is a new key in a public file (two releases).
- **A new verdict value or a qualified pass.** Rejected: the verdict enum is strict in stored records
  (`packages/work/src/kinds.ts:56`), every reader would change, and the operator rejected new verdict values in the
  verifier upgrade of 2026-12-15 (RES-0057).
- **Accept a partial answer automatically.** Rejected: an unverified or incomplete result is never accepted without a
  person (ADR-0004, ADR-0013).

## Consequences

- A partial answer whose quotes hold reaches the operator as a held Work with its evidence, instead of a failure with
  none. The operator decides whether the part answered is enough.
- `inconclusive` gains a second cause in research. The operator reads it by its cause (`partial-answer` against
  `unreadable`); a held Work waits until it is seen, which is K2 of RES-0059.
- ADR-0028 verifies a held `inconclusive` Work once more when the check environment changes; under v9 that gives the
  same result, so it changes nothing but costs one check.
- Rollback: pin v8 again in a new `research.yaml` version. A Work already pinned to v9 keeps it, and a Work held under
  v9 stays held until the operator decides.
