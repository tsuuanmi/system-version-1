---
type: operations
status: active
reviewed: 2026-11-29
summary: The scheduled session: the deterministic caller, Schedules, the check before a pass and the notifier.
covers: [packages/schedule/src/candidates.ts, packages/schedule/src/carry.ts, packages/schedule/src/check.ts, packages/schedule/src/docs-in-step.ts, packages/schedule/src/held.ts, packages/schedule/src/io.ts, packages/schedule/src/lock.ts, packages/schedule/src/notify.ts, packages/schedule/src/pass.ts, packages/schedule/src/report.ts, packages/schedule/src/repository.ts, packages/schedule/src/schedule.ts, packages/schedule/src/scheduled.ts, packages/schedule/src/work-schedule.ts, packages/schedule/src/workflow-choice.ts]
---

# The scheduled session

Part of the [runbook](README.md).

## The deterministic caller

The scheduled session is `system items carry`, a deterministic caller with no model in the caller's role
([ADR-0020](../decisions/ADR-0020-the-scheduled-session-is-a-deterministic-caller.md) decisions 1 to 7). It talks only
to the caller socket (`$DSH_HOME/system/host.sock`), runs outside the bubblewrap layer, and never approves, denies,
retries a verify step, releases, or writes Items.

- `system items carry <id> --repo <path>` carries one Item and prints one JSON record on stdout (exits 0 only when the
  Item ended merged or held). Unlike a pass, this explicit operator request may take an unconfirmed Item.
  It takes the same repository lock as a pass (below): when a pass or another
  `carry <id>` holds it, it writes the overlap line, carries nothing and exits 0.
- `system items carry --repo <path>... [--max-parallel <n>]` or `system items carry --schedule <file>` runs one pass
  over the repositories in order.

A pass applies fixed rules:

1. Read the Items of each repository in the order given (`status.items`, each Item's state as data, never the text of
   `status`) and take Ready Items in the order `status.items` lists them: by Item ID, and only an Item whose current version
   has a confirmation (`artifact.confirm`; ADR-0049 decision 6c): `status.items` marks one that waits with `awaitsConfirmation`,
   and a Pass skips it, naming the wait. An `item.update` makes a new version that needs a new confirmation.
2. For a stored Item, read `selection` from `status.items`: its Artifact ID, bare Workflow name (default `develop`)
   and declared paths. Missing or invalid selection data fails the Item; never infer it from the display line.
   Use `<repo>/workflows/<name>.yaml` when present, else the bundled Workflow. Store the Task, then claim the Item.
   The Host writes the selected Item's YAML into the Task. Both `task.new` and `work.submit` get the same
   `expectedItemArtifact` and refuse a changed or unconfirmed version, including when resuming a Claim.
   Only Git-backed Items use the line's `(workflow: <name>)` marker and `scripts/docs.py trace` hints for tracked paths.
   A failure in any of these is that Item's result (`failed` with the cause, in the report and the notifier line); the
   pass goes on with the next Item. A Host that stops answering still ends the pass.
3. Submit and wait (the Host admits and starts each Work in the one `work.submit` call, so a stopped pass leaves no Work nobody starts), running Works in parallel up to the free Accounts (`workers.list` `room`) that can do the Worker
   steps of a Ready Item's Workflow (their Runtime `abilities` with their `capabilities`, as dispatch joins them)
   and `maxParallel` when set. Adopted Works count toward that limit even if discovered after `status.items`.
   A Ready Item that shares a path with a running Work waits. Stored Items use declared paths, even for new files;
   Git-backed Items use words of the line tracked by `git ls-files`. After a merge, recheck waiting and newly unblocked
   Items against the updated paths; running Works keep their original snapshot.
4. Retry a change failure once with the failed Work's verdict Artifact in context. Read `status.items` again first:
   if another caller now holds the Claim, leave the Item to it. A missing, stale, replaced or unconfirmed stored
   version is not retried, even if its replacement was confirmed. When this status check rules out a retry, the
   pass keeps the failed Work ID in the report and gives the reason on stderr, in the report and in the notifier line.
   A retry the Host refuses, or a follow that rejects for another reason than a Host that is down, is that Item's `failed` result with the cause (the Works it had submitted stay listed); the pass goes on with the other Items. An Item that already
   has two failed Works, is blocked, has a running or held Work, or whose line breaks the Anchor rule (`task_new` refuses it; the reason is `needs Anchors: <problems>`, ADR-0029), or whose ID a merged Work already finished (`task_new` refuses it), or whose Work a newer release wrote (`<workId> needs a newer release`; the Pass does not read it) is skipped with the reason recorded. A read of one Item's Works or tracked files that fails (a Host that is down aside) is that Item's `failed` result, and the Pass goes on. Only a
   Work admitted in the last 7 days that failed for a cause of the change itself counts: one whose failures are all
   Outside failures (`packages/work/src/outside.ts`) does not, and a Pass does not spend its retry on it (the Item
   waits for the next Pass). A skipped Item is in the Pass report with its two Works; a Pass that only skipped still
   sends nothing (below).

Each pass is independent and re-enterable. A pass holds a per-repository lock under `$DSH_HOME/system` (released by the
kernel when the process exits), so an overlapping start is not a failure: a pass leaves out each repository another pass
holds (one stderr line `another pass is already running for <repo>` each) and carries the free ones; when it holds none
it exits 0 at once and sends nothing to the notifier. After a killed pass, the next pass adopts running Works without
resubmitting them. For a stored Item, the running Task must pin the selected Artifact in its context. If the pass
cannot verify that version, it reports the failure and starts nothing else for that repository in this pass.
A pass claims as `scheduled/<schedule name>` (`scheduled/pass` without a Schedule) and adopts
only Claims with that `who`; an Item claimed by anyone else is skipped, saying so. A Claim the pass took is released when the Host refuses the Item's Work; a Claim already held stays.
The schedule name is the file name without `.yaml`; one with a character outside letters, digits, `.`, `_` and `-` fails the Schedule (a Pass and `--check`) before any Item is read or Task stored.

## Schedules

A Schedule ([ADR-0020](../decisions/ADR-0020-the-scheduled-session-is-a-deterministic-caller.md) decision 6; GLOSSARY
Schedule) is a file `~/.system/schedules/<name>.yaml` (under `SYSTEM_INSTALL` when that is set):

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

`system init` (default home `~/.dsh` on Linux) writes, for each Schedule file, the user units
`system-schedule-<name>.service` (runs the install's `system items carry --schedule <file>`, with no `ExecStartPre` and
no start timeout; the command itself asks the Host for up to 5 minutes without a sign of life before giving up) and
`system-schedule-<name>.timer` (one `OnCalendar=` for each `at`, `Persistent=false`, so a start missed while the machine
was off is not run late) under `~/.config/systemd/user`. It enables none, rewrites a unit when its file or template
changed, and removes the units of a file that is gone. A file that does not parse is named on stderr, fails `init`, and
keeps its earlier units.

To change when a Schedule runs on a machine (the order of the steps and their traps), follow the skill
[system-schedule](../../.agents/skills/system-schedule/SKILL.md).

Enable a timer with `systemctl --user enable --now system-schedule-<name>.timer`, inspect it with
`systemctl --user list-timers 'system-schedule-*'` and `journalctl --user -u system-schedule-<name>`, and stop it with
`systemctl --user disable --now system-schedule-<name>.timer`.

<a id="kind-work"></a>
### kind: work

`system items carry --schedule <file>` on a work Schedule fires once: it takes `questions[next % length]`, stores a Task whose
instructions are that question as written (with `repository` when the Schedule names one; every `{base}` in a question is
replaced by the full SHA of the Task's base, the fetched tip of the repository's integration branch, so a report's quotes name
a commit; a Schedule that uses `{base}` without `repository` is refused when the file is parsed; the firing asks `task.new`
once for the base, then stores the Task with that commit as `ref`, so the base and the text hold the same commit), submits one Work of the bundled
`workflow` on it and runs it, then prints `{ schedule, question, work }` and exits 0. It does not wait for the Work, claims no
Item and merges nothing; read the report with `system work show <id>`.

The position is `<install>/schedule-state/<name>.json` (`SYSTEM_INSTALL` or `~/.system`). Before sending `work.submit`, the
caller atomically adds one `pending` command to `{ next, work? }`. Only a matching Work receipt and admission advance `next`,
replace `work` and clear `pending`. A lost reply, a refusal or an interrupted firing leaves the command to retry: the next
firing sends the same command ID, Task ID and Workflow files, even if the Schedule or the bundled files have changed.
Edits apply to the next **new** question.

Retry with the same Host home, operator and caller type (normally the same timer). If the failure persists, pause the timer
and reconcile the pending command with the Host's Work records before changing anything. Do not delete or reset the file:
it could duplicate a Work. Resolve `pending` before rollback; an older release refuses a position containing it.

While the Work in `work` is running, a firing prints `<date> <name>: skipped, Work <id> still running`.
For a held Work it points to `system work show <id>` to inspect the current record, not to approve it.
Both skips exit 0 without changing the position or sending a notification (as does a firing while another one holds the lock).
A Work that ended in any state does not block the next question. The Schedule also proceeds if the Host explicitly reports that the previous Work ID is missing. Other refusals fail the firing without advancing the cursor.
A Host that does not answer within the Pass's wait, an unknown Workflow or a state file that is not JSON of that shape fails the
firing as a Pass fails (stderr, one notifier line, exit 1); a corrupt state file is kept, never reset.

## The check before a pass

`system items carry --schedule <file> --check` starts nothing. It asks `workers.list` once, for each repository of the Schedule once (by canonical path, in the order first named).
It checks Ready Items and Claims the Pass would resume (only its own `scheduled/<name>`), and reports any of:

- the Host does not answer;
- a repository's status cannot be read;
- Items are Ready and no Account can run the Worker steps of any of their Workflows, a capable Account is unavailable
  (for example signed out), or no Account is free (under its Ceiling, with a slot). Items awaiting confirmation do not
  count as Ready (ADR-0049 decision 6c);
- an available Account whose sign-in the Runtime says ends within 3 days (`credentialExpiresAt` of the Account, when
  the Host reports it);
- a Ready stored Item with a missing, stale or invalid selection;
- an Item the two-failed-Works rule makes a Pass skip, named with its two Works, even when that leaves the
  repository with zero Ready Items. Skipped Items do not count when matching Accounts to Ready Items;
- a Work of the Schedule's repositories that has been held (awaiting approval or a decision) for more than 12 hours.

A hold younger than 12 hours is not a finding, but `--check` still lists it on stderr. Every held Work is named with
its Item, the Work ID, since when, and the read-only command `system work show <work>`, in `--check` and in a Pass
report's `## Held Works` section (a Pass with a held Work stores a report even when it took no Item).
Inspect the current record for the options, if any, before acting. The notice does not recommend approval.

When all is well it prints nothing and exits 0 (no Ready Item is not a finding). Otherwise it writes each finding to
stderr, sends one line to the notifier (below), and exits 1. With `checkAt`, `system init` also writes
`system-schedule-<name>-check.service` (no wait for the Host: a Host that is down is what it reports) and
`system-schedule-<name>-check.timer`; enable it like the pass timer.

## The pass report and its notifier

When a pass takes an Item or hits an error, it generates a Markdown report from the Works' records (per Item its Works,
outcome, Account, tokens, cache-read share and cost, then skipped Items and errors), stores it as a `local-private`
Artifact and prints its ID on stdout. Read it with `system artifact cat <id>`.

A pass exits non-zero when the Host does not answer, a repository's status cannot be read, no free Account is
available, an Item it took ended failed, or following a Work was interrupted. The notifier reports detaching or stopping
a follow as `interrupted`, not as a failed Work; follow the Work ID to learn its outcome. A Work with a recorded success
but no merge is counted as `succeeded without merge`; this does not imply the Item is done or the Pass exited zero.
On the `--schedule` path, the pass asks the Host for up to 5 minutes before
giving up (a Host that answers "upgrading" is alive: the 5 minutes start again), and every failure
(the Host does not answer, the Schedule file does not parse, or an uncaught error) sends
one notifier line with the cause and exits 1. A pass that finds an earlier pass still running is not a failure (exits 0)
and sends nothing.

To receive the one-line verdict (date, repositories, counts of merged, held, failed and skipped, report ID, and any
cause) on your phone or elsewhere, set one of these in the service's environment (for a systemd unit, an `Environment=`
or `EnvironmentFile=` drop-in via `systemctl --user edit system-schedule-<name>`, kept outside the repository; they are
the only place a secret may live):

- `SYSTEM_SCHEDULE_NOTIFY_URL`: an ntfy-style URL; the pass POSTs the one-line verdict to it (`text/plain`).
- `SYSTEM_SCHEDULE_NOTIFY_COMMAND`: a shell command run with the one-line verdict as `$1`.

The notifier runs for every pass that took an Item or failed, and for a failed `--check`, never for a pass that found
nothing Ready. A notifier that fails is reported on stderr and does not change the exit code. Without a notifier, the
report ID and errors still go to the journal.
