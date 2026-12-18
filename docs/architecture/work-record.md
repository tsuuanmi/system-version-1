---
type: architecture
status: active
reviewed: 2026-11-27
implements: [requirements/purpose]
decided-by: [ADR-0002, ADR-0003, ADR-0027, ADR-0028, ADR-0036]
covers: [packages/work/src/record.ts]
---

# The Work record: events and derived facts

One storage key holds each Work's events and folded state. Both change
atomically. `system work replay` folds the log and compares it with the
stored state. See [Workflow vocabulary](workflow-composition.md) and
[implementation](../../packages/work/README.md).

**Recovery and completion**

- `admitted` records `forced` for caller `force`. After `dispatched` without
  `observed`, record `attempt-lost` and retry with the same recorded inputs,
  never rerunning completed steps. The Host restarts eligible Worker
  attempts once the old process is confirmed gone; otherwise see
  [recovery and `system work run`](host.md#start-stop-and-recovery).
- `waiting` records a quota wait once, with reset time if known, until
  dispatch. CPU pressure uses `cause: cpu`, `reason: cpu pressure <n>%`.
  Neither means failure.
- `factsOf` (i-12) derives Item completion from events for a succeeded Work
  with no intended effect and no skipped step. Deriving this avoids a new key
  that would break readers after revert.
- When an accept step decides `terminal` (`succeeded` or `failed`), optional
  `accept` identifies it. `fold` sets that step to the outcome; held,
  cancelled, early-ended or older records without it leave the step
  `pending` (accstate-1).

**Derived facts.** `fold` reconstructs admission pins (`state.verifiers`),
latest reopening with caller reason (`reopening`), consecutive Outside
failures (`outside`), `changedTests` per change and the approved merge
(`effects[].approvedMerge`). Older records derive the same facts without
new required event fields.

**Failure classification (`failure@1`).** Producers may attach
[`failure`](../../packages/work/src/failure.ts) (`kind`, `check`, `test`,
`cause`, `resetsAt`) to `observed`, `verified`, `effect-observed`, `terminal`
and `verdict@1`. The controller records `noChange` on `observed` and `hold`
(`approval`, `inconclusive`) on `terminal`.

- `outside.ts` and `failureClass` (measures.ts) use fields, never reason
  text. For old records, `failures.ts` uses other typed fields, including
  retired `cause` and `rateLimited`. `unrecorded` means none classify it;
  `unknown` means present failure fields cannot be classified.
- A `toolchain` or `adapter` failure leaves the step `pending` for another
  Account. Success clears `partial` so a retry's `previous` is the latest
  change, not an older partial.

**Verification and caller fields**

| Field | Meaning and compatibility |
| --- | --- |
| `flaky` | Pass after failure on the same change. `verified` and `verdict@1` carry `firstRun` or the Verifier's rerun `checks`. `flaky()` reads legacy `rerunOf` as `flaky.firstRun` (removal planned next release). Old internal reruns count as non-flaky; never parse reasons. |
| `base` | For a tip conflict (`merge: true`, ADR-0027), `verified` records `fail` and the tip's git-tree Artifact. Automatic reopening copies this or refused publication's `detail.base` so the next Attempt starts at the tip. |
| `environment` | `verified` records check environment at judgment (reverify-1). Older missing values count as different; install and citation checks have none and omit the key for revert compatibility. `reopened` may name `host` for re-verification after change. |
| `channel` | Caller and `release-approval@1` may record `terminal` (CLI human and default when absent) or `mcp` with client name/version (ADR-0036 decision 4). |

**Attempt observations.** Older records without the optional fields below
still parse and fold.

- `worker.scope` (scope-1): permission mode, allowed/disallowed tools,
  sandbox mode and SHA-256 of staged settings, never tokens or env values.
- `finalResult` (finish-1): Codex and Antigravity may report
  `{ status: 'done' | 'blocked', reason }`. Blocked Attempts fail with the
  Worker's reason instead of “no change” or missing output.
- `usage` (usage-1): optional `reason`, `origin` (`stream`, `transcript`,
  `none`) and `outcome` (`known`: tokens and cost; `partial`: tokens
  missing cost or cache split; `unavailable`: neither). `usageOutcome`
  derives missing outcomes. `work report` counts them by Runtime
  (`costCoverage`), never treating unknown cost as zero.
  `work report --since` adds `usage` (`usageTotals`): tokens, cache-read
  share, cost and outcomes overall and by Runtime, Account and local
  admission day.
- `log` and optional `prompt` (alog-1): redacted Attempt log and redacted
  prompt Artifact ID. Only the spawner's 64 MiB limit truncates the log,
  marked on the last line.

## A record a newer release wrote (i-39)

For `system_work` tables `work`, `claims` and `item_ids`,
`readStored` (`@system/artifacts/contract`) tries strict parsing. While
only unknown keys fail, it drops them from a **copy** and retries.
A Work needing this is frozen. Any other issue (unknown event `type`,
enum, wrong type or missing field) yields `UnreadableRecord`. The Host
starts; writers remain strict.

- Both kinds are absent from `keys()`, `work list`, wake order and recovery.
  `get` (`work show`, `work run`, `work cancel`), `put` and `update` throw
  `NewerReleaseError` before writes. No appended event can erase unknown keys.
- `newer()` retains the Item from raw `admitted` (i-49). The gate refuses
  a second Work, naming the first and “needs a newer release”.
  `highestItemNumber` counts its `i-<n>`. `status` shows `doing`, the Work
  in `workId` and `line`, plus a `note:` without changing `status.items`
  keys or states.
- `system doctor --store` lists problem IDs (`unreadable` in `--json`).
  Upgrade forward to resume interrupted Work normally.

**Ship readers before writers.** Reverting the reader's own release still
hits the previous strict parser. Only a revert from the following release
is protected; wait until then to add stored keys or event types.
