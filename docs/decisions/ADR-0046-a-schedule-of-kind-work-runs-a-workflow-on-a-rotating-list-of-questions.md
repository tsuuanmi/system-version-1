---
id: ADR-0046
type: decision
status: accepted
date: 2026-12-14
summary: "A Schedule of `kind: work` names a bundled Workflow and a non-empty list of questions; each firing submits one Work with the next question (in order, wrapping) as the Task's instructions and ends without waiting; the position and the last Work's ID live in a state file under the install, a firing whose previous Work is still running skips, a failure is stderr and exit 1, and a report is an Artifact, never an Item."
related: [ADR-0020, ADR-0029, ADR-0042]
---

# A Schedule of kind work runs a Workflow on a rotating list of questions

Accepted 2026-12-14 by the operator (Intent `c8daab689223`). It builds the `kind: work` that decision 6 of
[ADR-0020](ADR-0020-the-scheduled-session-is-a-deterministic-caller.md) left refused until a first real use existed. The
first real use is scheduled research on System itself.

## Context

`packages/schedule/src/schedule.ts` throws "kind: work is not built yet" for a Schedule that is not `kind: items`. The
operator now wants a research Workflow to run on a recurring clock over a list of questions.

## Decision

1. **Shape.** `~/.system/schedules/<name>.yaml` with `kind: work`, `workflow` (the name of a bundled Workflow, for
   example `research`), `repository` (optional: where the Task's base comes from; a research Task needs none),
   `questions` (a non-empty list of strings) and `at` (as for `kind: items`). The schema is strict: no other key. The
   previous release refuses `kind: work` outright, so reading it is one step and no two-release path is needed; no
   stored record or public file gains a key.
2. **One Work per firing.** A firing calls `task.new` with the next question as the instructions, then `work.submit`
   with the Workflow and run, and ends without waiting for the Work.
3. **The position.** Each firing takes the next question in order, wrapping at the end. The position and the ID of the
   Schedule's last Work are kept in a state file `schedule-state/<name>.json` under the install (`SYSTEM_INSTALL`,
   default `~/.system`), written after the Work is submitted. It is not a key of a public `.system/*` file and not an
   Item. Editing `questions` keeps the position modulo the new length; losing the file restarts at the first question.
4. **Skipping.** A firing whose previous Work is still running (a held Work counts as running) skips: it submits
   nothing, advances nothing and exits 0 with one stdout line. A previous Work that ended in any state, or that the
   Host does not know, does not skip.
5. **Reports.** A report is an Artifact that a caller reads (`work show`, `artifact cat`). A Schedule never turns a
   report into an Item; [ADR-0029](ADR-0029-an-item-line-rests-on-checked-anchors.md) is how an Item is written, and an
   Item that needs no merge is [ADR-0042](ADR-0042-an-item-is-done-by-a-work-that-merges-nothing.md).
6. **Failure.** A failure (the Host not answering, an unknown Workflow) is stderr, the notifier line and exit 1, as for
   a Pass.

## Standards considered

- **systemd timers** stay the only clock: `OnCalendar`, `Persistent=false`, as for `kind: items`.
- **cron** has no per-firing state and not the calendar check of `systemd-analyze`.
- Neither carries a rotating list, so the position is a small state file, not a new scheduler.

## Consequences

- `system init` writes the same units for a `kind: work` Schedule from its `at`.
- `checkAt` is not part of this kind.
- The parser, the firing and the Schedule docs of operations follow in their own Items.
