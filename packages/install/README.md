---
description: "Install and update: the scripts and library behind `system init`, `system update` and
`system release prepare`, for maintainers of the update path."
kind: "package-reference"
---

# @system/install

## Summary

`@system/install` is install and update, a library plus scripts with no Cordis entry
([ADR-0022](../../docs/decisions/ADR-0022-system-app-splits-into-purpose-named-packages.md)). It decides what needs no
DSH (the unit text, the Node choice, the release entry), holds the bodies of `system init`, `system update` and
`system release prepare`, the two records `system update` leaves in the install directory, and the Host's followers of
them. It does not parse arguments or find the code root (`bin.ts` of [`@system/cli`](../cli/README.md) does), and it
does not run the Host ([`@system/host`](../host/README.md) does).

## Table of Contents

- [Use this package](#use-this-package)
- [Understand the implementation](#understand-the-implementation)
- [Further Exploration](#further-exploration)
- [Model Experience](#model-experience)
- [Known Limitations and Deferred Work](#known-limitations-and-deferred-work)

-----

<a id="use-this-package"></a>
## Use this package

Its callers are `bin.ts` of `@system/cli` (the entry of `system`) and the Host. There is no Cordis row and no
configuration.

### Scripts

- [bin/service.mjs](bin/service.mjs), typed by [service.d.mts](bin/service.d.mts), and
  [bin/update.mjs](bin/update.mjs): plain JavaScript that needs no build, loaded by path by
  [`bin.ts` of `@system/cli`](../cli/README.md), the entry of `system`, through the exports `@system/install/service`
  and
  `@system/install/update`. They decide what needs no DSH: the unit text, the Node choice, `releaseEntry` (the `bin`
  field of the release's
  `packages/cli/package.json`; a release without one is refused, naming it), `installEntry`, the text of the launcher
  `<install>/bin/system`
  (it runs the same entry as `node <entry>`), `linkItemSkill` (the skill `item-line` in the user's skills, a link
  through `current`, so it follows every switch and revert), `releaseWorkflow`, the supervisor loop (`supervise`: it
  restarts on exit 75, the Host stopping to upgrade; after such an upgrade a Host that then exits with another
  non-zero status is tried again `UPGRADE_RETRIES` (3) times after 2, 4 and 8 s), the schedule unit texts, and
  `system update` ([install and update](../../docs/operations/install-and-update.md)).
- [bin/records.mjs](bin/records.mjs), typed by [records.d.mts](bin/records.d.mts) (export `@system/install/records`):
  the
  three records `system update` leaves in the install directory, the hold `upgrade-hold.json`, the Install record
  `pending-install-check.json` and the lock `update.lock` (the pid and commit of the live updater; a second update
  refuses while that process lives): names, shape (an unreadable record is reported, not taken for absent), read, write,
  remove and whether
  the writer lives (`isAlive`; the hold's `pid`, the Install record's `updatePid`). `update.mjs` and the two Host readers
  below use it. The updater publishes each Install record by same-directory rename. An open reader keeps the previous
  contents. The record keeps its old name and the shape of the previous release (N-1), so a Host of either
  release reads what the other writes; a new key in it follows the two-release rule of
  [AGENTS.md](../../AGENTS.md#product-invariants) (No petty failures).

### Library operations

-  `initInstall`, `runUpdate`, `finishPendingCheck` ([src/init.ts](src/init.ts),
  [src/update-command.ts](src/update-command.ts)): the bodies of `system init`,
  `system update` and `system update --finish-pending`, which `bin.ts` of `@system/cli` calls after it parsed the
  arguments and found the code root
  (`InstallContext`: repo, install, entry, home). `initInstall` takes `readSchedule` of `@system/schedule` as a
  dependency, because this package is below it.
  The Host of another release is probed by the path of that release's own `lib` on purpose (it reads the other release's
  code).
- `prepareRelease` ([src/release.ts](src/release.ts)): `system release prepare [--allow-pending]`, the branch and the
  report ([releases](../../docs/operations/releases.md)). The release and integration branches and the remote come from
  the repository's stored config (`repositoryConfig` of `@system/work/contract`; defaults `main`, `dev`, `origin`), not from
  names in this file. It refreshes both remote tips before resolving the commit and refuses a commit not on the
  integration branch's first-parent history, and, unless
  `--allow-pending`, another `release/*` branch of the remote not yet merged into the release branch.
- `completePendingInstallCheck` ([src/pending-install-check.ts](src/pending-install-check.ts)): what a Host
  that starts on a release with a pending install check in the Install record runs.
- `upgradeHoldFollower` ([src/upgrade-hold.ts](src/upgrade-hold.ts)): how the Host follows the hold `system update`
  asks while it builds and checks a release (Item inst-2): no new Worker attempt.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

### Source map

| File | Role |
|---|---|
| [`bin/service.mjs`](bin/service.mjs), [`bin/service.d.mts`](bin/service.d.mts) | The unit text, the Node choice, `releaseEntry`, `installEntry`, the launcher text, `releaseWorkflow` |
| [`bin/update.mjs`](bin/update.mjs), [`bin/update.d.mts`](bin/update.d.mts) | `system update` |
| [`bin/records.mjs`](bin/records.mjs), [`bin/records.d.mts`](bin/records.d.mts) | The hold and the Install record shared by the updater and the Host |
| [`bin/upgrade-rehearsal.mjs`](bin/upgrade-rehearsal.mjs) | The `upgrade` check of the stored config: an update from the last release to the commit under check in temporary homes |
| [`bin/build-lock.mjs`](bin/build-lock.mjs), [`bin/build-lock.d.mts`](bin/build-lock.d.mts) | The lock of the rehearsal's release cache (a waiter goes on while the builder's process lives) |
| [`src/init.ts`](src/init.ts) | `initInstall` |
| [`src/update-command.ts`](src/update-command.ts) | `runUpdate`, `finishPendingCheck` |
| [`src/release.ts`](src/release.ts) | `prepareRelease` |
| [`src/pending-install-check.ts`](src/pending-install-check.ts) | `completePendingInstallCheck` |
| [`src/upgrade-hold.ts`](src/upgrade-hold.ts) | `upgradeHoldFollower` |
| [`src/index.ts`](src/index.ts) | The public surface |

The scripts are described in [bin](bin/README.md); [src](src/README.md) holds the TypeScript.

### How `system update` waits and reverts

What it does step by step is the header of [bin/update.mjs](bin/update.mjs); the operator's view is
[install and update](../../docs/operations/install-and-update.md). What someone who changes it must keep:

- **`--wait <minutes>`** (default 75) is a backstop for no progress, not a total time (AGENTS.md, No petty failures).
  Waiting for a Work, it restarts whenever the Work records a new event. Waiting for the Host (`waitForHost`), it
  restarts whenever a Host of another release answers `UPGRADING` (`probeHost` in
  [src/update-command.ts](src/update-command.ts)): that Host is draining its attempts, and the wait counts from its
  exit. Any other refusal (`REFUSED`, `NOT_ALLOWED`), or a socket nobody answers, does not restart it; with a
  systemd unit, a unit that has failed ends the wait at once, with the end of its journal.
- **Exit status** is 0 when the install ends on the commit (or it is already current) and 1 for every failure, with
  `current` left where it was or switched back; a bad `--wait` or `--to` is an Error that `bin.ts` of `@system/cli`
  prints.
- **The branch** the update fetches is `main` of `origin`, written in `upgrade` of `bin/update.mjs`; unlike
  `prepareRelease` it does not read the repository's config.
- **Hold and Install record**: from its first step an update writes the hold and removes it however it ends; each
  step passed is kept in the Install record, so the same commit resumes. A revert writes no hold.
- **Build cache**: `build-cache/<commit>-<lockfile hash>` holds the last build only; a failed copy from it builds
  instead.
- **Releases kept**: after a successful update, every release but the new one and the one before is removed.
- **Revert** (`system update --to <release>`) takes a commit, or a unique prefix of at least 7 characters, of a
  directory in `releases/`; anything else is refused and nothing changes. It runs no fetch, build or release check,
  but the same switch, drain and `afterInstall` check as an update, and writes the launcher and the skill link first.
  The previous release is the one that runs afterwards, so it must still read what the newer release stored (the
  Install record above, and the Works the newer release's `afterInstall` check wrote). A stored record is not under
  the N-1 rule: its read path is not removed.

### The upgrade rehearsal

[bin/upgrade-rehearsal.mjs](bin/upgrade-rehearsal.mjs), the `upgrade` check, installs the last release (the
remote-tracking ref of the release branch of the repository's config (`--config <file>` or the Host's approved config), else its local ref; default `origin/main`, `main`;
`--release <ref>`), updates it to the commit under check (`--commit <ref>`, else the working tree) and
reverts. It passes when the update ends on the new commit with its `afterInstall` Verdict passed, the revert ends on the
last release, and the previous release's own `work show` reads the Work the new release's
`afterInstall` check wrote (a release that cannot read a record fails there, naming the Work). It also needs the new
release to write a `commands` row with `defect.add` and a commandId before the revert (i-52) and, when the last release
has `packages/work/src/tolerant.ts`, a Work carrying a key it does not know to make `update --to` refuse with `current`
unchanged (i-51). The temporary home's owned skill link is checked after revert. If both pins ship the skill,
the update must land on a nonempty `SKILL.md` matching the new Git blob; the same byte check runs after revert
whenever the previous release ships it. Other options:
`--repository <dir>` (rehearse another repository, as the test of configured branch names does),
`--add-check-key <name>` (a key the running release refuses), `--keep` (keep the scratch directory). With
`--release-cache <dir>` the last release is built once per commit: a rehearsal that finds the entry copies the built tree
and the pnpm store; one that finds another process building it waits while that process lives
([bin/build-lock.mjs](bin/build-lock.mjs); a lock whose builder is gone is taken over).

### Tests

[tests](tests/README.md) run with `node --test`, in temporary directories and git repositories, with no Host. The update through real Hosts is in the [smoke tests](../testing/smoke/README.md) (`pending-install-check`, `mcp-update`).

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [ADR-0022](../../docs/decisions/ADR-0022-system-app-splits-into-purpose-named-packages.md) - why install and update
  are their own package.
- [Install and update](../../docs/operations/install-and-update.md) - the operator's view of `system init` and
  `system update`.
- [Releases](../../docs/operations/releases.md) - `system release prepare`, the branch and the report.
- [`@system/cli`](../cli/README.md) - the caller that parses arguments and finds the code root.
- [`@system/host`](../host/README.md) - starts the pending install check and follows the hold.
- [script notes](bin/README.md) and [source notes](src/README.md).

-----

<a id="model-experience"></a>
## Model Experience

Indirect consumer: nothing directly; [@system/mcp](../mcp/README.md) owns what a session sees.

-----

<a id="known-limitations-and-deferred-work"></a>
## Known Limitations and Deferred Work

- **Plain scripts keep their own git calls** — the `.mjs` files of `bin` run before anything is built, so they do not go
  through `@system/git` (see its README).
- **The update fetches `main`** — `system update` does not read the release branch from the repository's config
  (`prepareRelease` does); a repository whose release branch has another name is not updated from it.
- **Probe of another release** — the updater probes the Host of another release by the path of that release's own
  `lib` (`loadHostApi` in `src/update-command.ts`). Pre-reshape release layouts are outside the N-1 support window.
