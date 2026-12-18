---
description: "Carrying Items (`system items carry`) and Schedule files: the deterministic caller of ADR-0020; read it to change a Pass or a Schedule."
kind: "package-reference"
---

# @system/schedule

## Summary

Carrying Items (`system items carry`) and Schedule files
([ADR-0020](../../docs/decisions/ADR-0020-the-scheduled-session-is-a-deterministic-caller.md),
[ADR-0022](../../docs/decisions/ADR-0022-system-app-splits-into-purpose-named-packages.md)): the deterministic caller
that carries Items of the Host's store through the [Host](../host-protocol/README.md). A library with no Cordis entry and
no DSH boot. The command line is `system items carry` in the
[command table of the cli README](../cli/README.md#commands); its commander wiring is `items-command.ts` of
[`@system/cli`](../cli/README.md), which depends on this package; this one does not depend on the CLI.

## Table of Contents

- [Use this package](#use-this-package)
- [Understand the implementation](#understand-the-implementation)
- [Further Exploration](#further-exploration)
- [Model Experience](#model-experience)
- [Known Limitations and Deferred Work](#known-limitations-and-deferred-work)

-----

<a id="use-this-package"></a>
## Use this package

`index.ts` exports `carryItem`, `carryPass`, `carrySchedule`, `parseSchedule`, `readSchedule` and the `ItemsSchedule` type (`carryCheck` is used inside the package). The importers are
`@system/cli` (`items-command.ts`) and `system init` (through the Schedule reader `bin.ts` hands to `@system/install`).
The package uses the Host client of `@system/host-protocol/client`.

### Schedule file

`~/.system/schedules/<name>.yaml`: `kind: items`, `repositories`, `at`, `maxParallel`, `checkAt` (`ItemsSchedule`; the
keys, the units `system init` writes for it and how to enable them are in the
[scheduled session runbook](../../docs/operations/scheduled-session.md#schedules)). `at` and `checkAt` are checked with
`systemd-analyze calendar` when it is on the `PATH`. `kind: work` (`workflow`, `repository`, `questions`, `at`; `WorkSchedule`) parses and gets its units from `at`; a firing
(`src/work-schedule.ts`) submits one Work for the next question and `--check` on it is refused.

### Item selection

A Pass and `--check` match Work records by the same `repositoryKey` as Item status, across checkouts. A Work with no
recorded Item repository does not belong to any of the Schedule's repositories.

For a migrated repository, `status.items` supplies one `selection` per stored Item: the immutable Artifact ID, Workflow
name and declared file paths. A Pass uses these paths even for new files and uses the same bare Workflow name for
Account checks and submission. It sends `expectedItemArtifact` on both `task.new` and `work.submit`. This applies to
resumed Claims and retries too: a newer confirmation never authorizes a retry of an earlier selection. On restart,
a running Work whose Task cannot establish the selected version prevents new starts in that repository for the Pass.
A missing or invalid selection cannot fall back to the displayed line. `--check` reports stale Anchors at the
integration tip; only the Host's check at the Task's actual base can refuse a start or retry for stale Anchors. Only Git-backed Items use Workflow markers
and tracked paths from the line. Explicit single-Item carry still permits an unconfirmed version
([ADR-0049](../../docs/decisions/ADR-0049-items-are-kept-as-artifacts-in-the-hosts-store.md)).

### Observable outcomes and failures

The rules of a Pass, `--check`, the report and the notifier (`SYSTEM_SCHEDULE_NOTIFY_URL`,
`SYSTEM_SCHEDULE_NOTIFY_COMMAND`) are in the [scheduled session runbook](../../docs/operations/scheduled-session.md#the-deterministic-caller).
`carrySchedule` waits for the Host up to `CLOCKS.scheduleHostWaitMs` (`SYSTEM_SCHEDULE_HOST_WAIT_MS` overrides it; a
plain `system items carry --repo` does not wait) and turns every failure on that path into stderr, one notifier line and
exit 1. `carryItem` prints one JSON record and exits 0 only when the Item ended merged or held.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

### Source map

| File | Role |
|---|---|
| [`src/carry.ts`](src/carry.ts) | One Item from claim to merged or failed (`carryItem`; `prepareWork`, `runAndMaybeRetry`, `skipReason` for the Pass) |
| [`src/docs-in-step.ts`](src/docs-in-step.ts) | The docs an Item's Task names to keep in step |
| [`src/workflow-choice.ts`](src/workflow-choice.ts) | The selected Workflow and the Accounts that can run it |
| [`src/candidates.ts`](src/candidates.ts) | Which Items a Pass may take, and the paths each names |
| [`src/pass.ts`](src/pass.ts) | `carryPass`, the loop over iterations with slots, the `work.show` cache and the Host wait |
| [`src/lock.ts`](src/lock.ts) | `acquirePassLock`, the one-Pass-per-repository lock; a Pass skips only the repositories another Pass holds |
| [`src/report.ts`](src/report.ts) | The pass report Markdown and the notifier line |
| [`src/held.ts`](src/held.ts) | Held Works and how they are worded |
| [`src/notify.ts`](src/notify.ts) | `notifyPass` |
| [`src/scheduled.ts`](src/scheduled.ts) | `carrySchedule`, a Schedule file run as a Pass |
| [`src/work-schedule.ts`](src/work-schedule.ts) | `fireWorkSchedule`, a `kind: work` firing: the position file, the skip while the last Work runs, `task.new` and `work.submit` |
| [`src/check.ts`](src/check.ts) | `carryCheck` (`--check`) |
| [`src/schedule.ts`](src/schedule.ts) | `parseSchedule`, `readSchedule` (the Schedule file) |
| [`src/repository.ts`](src/repository.ts) | A repository's canonical path and whether a Work belongs to it |

### Tests

[tests](tests) ([tests README](tests/README.md)). The carrying functions are tested through the command, over fake
hosts, in the tests of [`@system/cli`](../cli/tests/README.md); a Pass through a real Host is the smoke tests
`schedule-carry.test.ts` and `schedule-init.test.ts` of [`packages/testing/smoke`](../testing/smoke).

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [ADR-0020](../../docs/decisions/ADR-0020-the-scheduled-session-is-a-deterministic-caller.md) — the scheduled session
  is a deterministic caller.
- [Scheduled session runbook](../../docs/operations/scheduled-session.md#schedules) — Schedule files and their units.
- [system-schedule skill](../../.agents/skills/system-schedule/SKILL.md) — changing when a Schedule runs on a machine.
- [`@system/cli`](../cli/README.md#commands) — `system items carry` and `system init`, which writes the Schedule units.
- [`@system/work`](../work/README.md#scheduling-and-slots) — slots and Account room.

-----

<a id="model-experience"></a>
## Model Experience

Indirect consumer: nothing directly; a Pass asks the Host to store the Task from the chosen Item, which the Workflows and Workers read, and the report and notifier line are for the operator.

-----

<a id="known-limitations-and-deferred-work"></a>
## Known Limitations and Deferred Work

- **Schedule `kind: work`** — a firing submits one Work and does not wait for it; turning a report into an Item is not built.
