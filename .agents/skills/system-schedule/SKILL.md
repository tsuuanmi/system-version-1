---
name: system-schedule
description: Use when the operator asks to add, move, pause or remove a scheduled run of System on this machine (a Schedule file in ~/.system/schedules, its system-schedule-* timers, or the web canary timer), or asks when something runs. It is the procedure and its traps; the keys of a Schedule file are in the scheduled session runbook. Loading it grants no permission to change the profile, release or restart the Host.
---

# Change when System runs

What a Schedule file may hold and what a firing does is in the
[scheduled session runbook](../../../docs/operations/scheduled-session.md#schedules) (`kind: items`, `kind: work`,
`at`, `checkAt`, the position file). Read it there; this skill is only how to change one safely.

## What runs on a timer

| Timer | Written by | Source |
| --- | --- | --- |
| `system-schedule-<name>.timer` (and `-check` when `checkAt` is set) | `system init`, one pair per file | `~/.system/schedules/<name>.yaml` |
| `system-web-canary.timer` | by hand, not `system init` | `packages/bundle/system-web-canary.timer` ([Accounts and Workers](../../../docs/operations/accounts-and-workers.md)) |

The Schedule files and `~/.system/schedule-state/` are machine state, not repository files: commit nothing for them.
Write why a time was chosen as a comment in the file, with who decided and the date.

## Before you change a time

1. **See what runs now.** `systemctl --user list-timers --all 'system-*'` and `grep OnCalendar ~/.config/systemd/user/system-*.timer`.
2. **Find which Accounts the run uses.** A `kind: work` firing runs its Workflow's steps on Accounts by capability:
   read the Workflow (`packages/workflows/<name>.yaml`), then `system workers` for which Accounts carry those
   capabilities. Read where a past firing really ran: `system work show <work>` (its file is `schedule-state/<name>.json`),
   field `selected` of each `dispatched` event. On 2026-12-14 both lanes of research-lanes ran on `web/chatgpt/1` and
   `web/chatgpt/2`, because only they carry `research.lane`, and the synthesis on `claude-code/1`.
3. **Keep web runs apart.** One attempt holds a web Account's Chrome profile, and the web canary runs on the web
   Accounts at `00/2` (up to `RandomizedDelaySec=15min` late). Put another run that uses web Accounts on other hours.
4. **Count the load.** A web Account has no quota reader (`quota: unreadable`), so count it yourself: firings per day
   times turns per firing (a step's `retry.max` adds one). Weigh it against the plan's limit of the site, read on the
   web that day, not from memory.
5. **Check the expression.** `systemd-analyze calendar '<expr>'` prints the next elapse.

## Change it

1. Edit `~/.system/schedules/<name>.yaml` (copy it to a scratch file first).
2. Run `system init` from the install with the `PATH` of the Host's unit, not your shell's: init also rewrites
   `system.service` with the `PATH` and Node it runs with.

   ```sh
   PATH="$(systemctl --user show system.service -p Environment --value | tr ' ' '\n' | sed -n 's/^PATH=//p')" \
     DSH_HOME=~/.dsh ~/.system/bin/system init
   ```

   It rewrites the changed units and runs `systemctl --user daemon-reload`. It does not restart the Host, and an
   enabled timer stays enabled; enable a new one with `systemctl --user enable --now system-schedule-<name>.timer`.
3. Verify: `grep OnCalendar` on the timer files and `list-timers` show the new times.

## Traps

- **A changed timer can fire at once.** On systemd 245 (tysud, 2026-12-14), the daemon-reload made
  `system-schedule-system-research.timer` fire immediately, `Persistent=false` notwithstanding: its new calendar had an
  elapse between its last trigger and now. A `kind: items` timer would start a Pass. Compare the last trigger in
  `list-timers` with the new calendar first and tell the operator when it will run once now (a way to avoid it is
  not yet tried).
- **A firing can be skipped, not queued.** A `kind: work` firing while its last Work is running or held prints
  `skipped` and exits 0; shortening the interval below a Work's duration adds no Works.
- **The check needs time before its pass.** `checkAt` is meant to run some hours before the first `at`, so a finding
  can be fixed before the pass.
- **The notifier lives in a drop-in, not in the unit.** `system init` rewrites `system-schedule-<name>.service` and
  never touches its drop-ins, so `SYSTEM_SCHEDULE_NOTIFY_URL` goes in a drop-in. One in
  `~/.config/systemd/user/system-schedule-.service.d/` applies to every Schedule, a new one included. Read what a unit
  really gets with `systemctl --user show system-schedule-<name>.service -p DropInPaths -p Environment`, not from the
  unit file alone (on 2026-12-14 a notifier set on 2026-11-28 was missed that way).
- **Pausing** is `systemctl --user disable --now system-schedule-<name>.timer`; removing the file and running
  `system init` removes its units.
