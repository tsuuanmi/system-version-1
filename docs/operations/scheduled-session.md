---
type: operations
status: active
reviewed: 2026-11-29
summary: The scheduled session: the deterministic caller, Schedules, the check before a pass and the notifier.
covers: [packages/schedule/src/candidates.ts, packages/schedule/src/carry.ts, packages/schedule/src/check.ts, packages/schedule/src/docs-in-step.ts, packages/schedule/src/held.ts, packages/schedule/src/io.ts, packages/schedule/src/lock.ts, packages/schedule/src/notify.ts, packages/schedule/src/pass.ts, packages/schedule/src/report.ts, packages/schedule/src/repository.ts, packages/schedule/src/schedule.ts, packages/schedule/src/scheduled.ts, packages/schedule/src/work-schedule.ts, packages/schedule/src/workflow-choice.ts]
decided-by: [ADR-0020, ADR-0029, ADR-0049]
---

# The scheduled session

Part of the [runbook](README.md).

## The deterministic caller

`system items carry` is a deterministic caller, not a model
([ADR-0020](../decisions/ADR-0020-the-scheduled-session-is-a-deterministic-caller.md), decisions 1–7).
It runs outside bubblewrap using only `$DSH_HOME/system/host.sock`. It never
approves, denies, retries verification, releases or writes Items.

- **One Item:** `system items carry <id> --repo <path>` accepts an explicit
  Operator request even without confirmation. It prints one JSON record;
  exit 0 means merged or held, except on lock overlap.
- **One pass:** `system items carry --repo <path>... [--max-parallel <n>]`
  or `system items carry --schedule <file>` processes repositories in order.

**Lock and resume.** Both modes take per-repository locks under `$DSH_HOME/system`.
The kernel releases them at exit. Overlap skips only locked repositories, printing
`another pass is already running for <repo>` on stderr. If none remain, exit 0
without notifying or carrying anything.

A pass claims as `scheduled/<schedule name>` (`scheduled/pass` without a Schedule).
Only adopt Claims with matching `who`; report other owners as skipped. Resume
running Works without resubmission after interruption. For stored Items, verify
the Task context pins the selected Artifact; otherwise report failure and
start nothing else in that repository. If the Host refuses Work, release a
new Claim but keep an existing one.

**Pass rules:**

1. **Select** Ready Items in `status.items` ID order, never by parsing `status`.
   Skip `awaitsConfirmation` with a reason. Each `item.update` needs fresh
   `artifact.confirm` (ADR-0049 decision 6c).
2. **Pin** the stored Item's `selection`: Artifact ID, bare Workflow name
   (default `develop`) and declared paths. Missing or invalid data fails the Item.
   Prefer `<repo>/workflows/<name>.yaml` over bundled. Store the Task with the
   selected YAML before claiming. Both `task.new` and `work.submit` require the
   same `expectedItemArtifact` and refuse changed or unconfirmed versions, even
   on resume. Only Git-backed Items use `(workflow: <name>)`, `scripts/docs.py trace`
   hints and line words tracked by `git ls-files`.
3. **Submit and wait.** `work.submit` admits and starts atomically from the
   caller's perspective. Limit parallel Works by `maxParallel` and free
   `workers.list` `room` matching Workflow steps (Runtime `abilities` plus
   `capabilities`). Count late adoptions too. Defer shared paths, including
   declared new files. After a merge, recheck waiting and unblocked Items
   against refreshed paths; running snapshots stay fixed.
4. **Retry a change failure once** with the failed Work's verdict Artifact.
   Re-read `status.items` first. Don't retry another caller's Claim or a missing,
   stale, replaced or unconfirmed version, even after replacement confirmation.
   Retain the Work ID and explain on stderr, in the report and in the notification.
5. **Skip with reason:** blocked, running, held, already merged, two qualifying
   failures, broken Anchors (`task_new`: `needs Anchors: <problems>`, ADR-0029)
   or unreadable newer Work (`<workId> needs a newer release`). List both failed
   Works. Only change failures admitted in the last 7 days count. Outside-only
   failures (`packages/work/src/outside.ts`) wait for another pass without using
   the retry.

Item-specific failures (selection, reads, submission, retry or follow) record
`failed`, cause and submitted Works in the report, include the cause in the
notification and continue. A nonresponsive Host ends the pass.

## Schedules

Save `~/.system/schedules/<name>.yaml` (under `SYSTEM_INSTALL` if set;
[ADR-0020](../decisions/ADR-0020-the-scheduled-session-is-a-deterministic-caller.md), decision 6).
The name excludes `.yaml`. Only letters, digits, `.`, `_` and `-` are allowed;
invalid names fail before Item reads or Task writes, including `--check`.

| Key | Meaning |
| --- | --- |
| `kind` | `items`: carry the Ready Items of `repositories`. `work`: ask `questions` of one `workflow` (see [kind: work](#kind-work); `--check` is refused, a work Schedule has no check). |
| `repositories` | Absolute paths (or `~/...`), in the order the pass reads them. |
| `at` | One or more systemd calendar expressions (a string or a list); both `at` and `checkAt` pass each expression as a positional argument to `systemd-analyze calendar -- <expression>`. A missing checker (`ENOENT`) skips validation; other launch errors fail the Schedule. |
| `workflow` | `kind: work` only, required: a bare bundled Workflow name such as `research`. The parser rejects paths and `.yaml` suffixes; a new firing checks that the Workflow exists. |
| `repository` | `kind: work` only, optional: an absolute path (or `~/...`). |
| `questions` | `kind: work` only, required: a non-empty list of non-empty strings; `{base}` needs `repository`. |
| `maxParallel` | Optional: the most Works the pass runs at once. |
| `checkAt` | Optional: one calendar expression, the time of the check before a pass (below). |

Example `~/.system/schedules/daily.yaml` (System and DNA at 01:00, then hourly to 07:00):

```yaml
kind: items
repositories:
  - ~/workspaces/System
  - ~/workspaces/DNA
at:
  - "*-*-* 01:00"
  - "*-*-* 02..07:00"
```

On Linux with default home `~/.dsh`, `system init` writes, but never enables,
units in `~/.config/systemd/user`:

- `system-schedule-<name>.service` runs `system items carry --schedule <file>`
  without `ExecStartPre` or start timeout. The command handles Host waits.
- `system-schedule-<name>.timer` has one `OnCalendar=` per `at`.
  `Persistent=false` skips starts missed while powered off.

Changed files or templates rewrite units; removed files remove units. Invalid
files fail `init` with their names on stderr and preserve earlier units.
For timing changes see [system-schedule](../../.agents/skills/system-schedule/SKILL.md).

- Enable: `systemctl --user enable --now system-schedule-<name>.timer`.
- Inspect: `systemctl --user list-timers 'system-schedule-*'` and
  `journalctl --user -u system-schedule-<name>`.
- Stop: `systemctl --user disable --now system-schedule-<name>.timer`.

<a id="kind-work"></a>
### kind: work

`system items carry --schedule <file>` stores `questions[next % length]`
as Task instructions with optional `repository`. If the question uses `{base}`,
`task.new` fetches the integration tip once. Its full SHA replaces every
placeholder and becomes the Task `ref`. The caller starts one bundled
`workflow` Work, prints `{ schedule, question, work }` and exits 0 without
waiting, claiming Items or merging. Read `system work show <id>`.

**Retry safely.** In `<install>/schedule-state/<name>.json` (`SYSTEM_INSTALL`
or `~/.system`), the caller atomically adds `pending` to `{ next, work? }`
before `work.submit`. Only matching receipt and admission advance `next`,
replace `work` and clear `pending`.

- Lost reply, refusal or interruption: retry with the same Host home, operator
  and caller type (normally the same timer). The next firing reuses command ID,
  Task ID and Workflow files. Edits affect only **new** questions.
- Persistent failure: pause the timer and reconcile with Host Work records.
  **Never delete or reset state**: this risks duplicate Work. Resolve `pending`
  before rollback; older releases refuse it.
- Overlap, running or held Work: no change, exit 0. Work skips print
  `<date> <name>: skipped, Work <id> still running` or
  `<date> <name>: skipped, Work <id> held, needs the operator`.
- Terminal or explicitly missing Work allows the next question. Other refusals
  don't advance the cursor. Host timeout, unknown Workflow or malformed state
  fail with stderr, one notification and exit 1. Corrupt state stays intact.

## The check before a pass

`system items carry --schedule <file> --check` starts nothing. It calls
`workers.list` once, checks each canonical repository once in first-seen
order and includes only Ready Items and its own `scheduled/<name>` Claims.

Findings:

- Unresponsive Host or unreadable repository status.
- Ready Items but no capable Account, a capable Account unavailable or no
  free slot below Ceiling. Unconfirmed and skipped Items don't count.
- Available Account expiring within 3 days (if `credentialExpiresAt` is known).
- Ready stored Item missing valid, current selection.
- Item skipped for two failures (list both Works, even with no Ready Items).
- Work held over 12 hours awaiting approval or a decision.

Younger holds still appear on stderr. Both `--check` and the report's
`## Held Works` name Item, Work ID, start time and `system approve <work>`.
Any hold produces a pass report even without new Items.

No findings: exit 0, normally silent. No Ready Items alone isn't a finding.
Otherwise: each finding on stderr, one notification, exit 1. With `checkAt`,
`system init` writes `system-schedule-<name>-check.service` (reports Host
outages without waiting) and `system-schedule-<name>-check.timer`. Enable
the timer like the pass timer.

## The pass report and its notifier

When a pass takes an Item or encounters an error, stdout names the
`local-private` Markdown Artifact. Read `system artifact cat <id>` for Works,
outcomes, Accounts, tokens, cache-read share, cost, skips and errors.

- **Nonzero:** unreachable Host, unreadable status, no free Account, failed
  Item or interrupted follow. `interrupted` includes detachment; follow the
  Work ID to learn its outcome. `succeeded without merge` doesn't prove Item
  completion or pass success.
- **`--schedule`:** wait up to 5 minutes for the Host. An "upgrading" response
  resets the wait. Failure (including parse and uncaught errors) notifies once
  with the cause and exits 1.

Notifications include date, repositories, merged/held/failed/skipped counts,
report ID and any cause. Set one variable in the service environment. Keep
secrets **only** in an `Environment=` or `EnvironmentFile=` drop-in outside
git (`systemctl --user edit system-schedule-<name>`):

- `SYSTEM_SCHEDULE_NOTIFY_URL`: an ntfy-style URL; the pass POSTs the one-line verdict to it (`text/plain`).
- `SYSTEM_SCHEDULE_NOTIFY_COMMAND`: a shell command run with the one-line verdict as `$1`.

Notify on accepted Items, failed passes or failed `--check`, not empty or
skip-only passes. Notification failure logs to stderr without changing exit
status. Without a notifier, report IDs and errors still reach the journal.
