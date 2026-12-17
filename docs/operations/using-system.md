---
type: operations
status: active
reviewed: 2026-11-27
summary: Following a Work, the Item files of a project, and using System from an agent.
covers: [packages/cli/src/row.ts, packages/cli/src/client.ts]
---

# Using System

Part of the [runbook](README.md).

## Following a Work, and detaching

Commands that wait follow the Work; Ctrl-C detaches without touching it (exit 130,
was 0), a Host that does not answer is exit 69 (was 6), and
only `system work cancel` cancels ([cli README](../../packages/cli/README.md#commands)
has the exit codes). While attempts run, `work show` prints `live`; one quiet
for `stallMinutes` (10 by default, the `work` row's config) is `stalled: true`,
an observation, not a verdict.

`system doctor` also prints the CPU pressure the Host limits attempts by
(`cpu pressure: <n>%`, or `not available`). The `system-doctor` row (what `system doctor` reads), the `system-host` row
(the Host process) and the `system-app` row take no configuration; each `Config` is a Cordis schema,
so a config that is not an object is refused at activation.

Tests shorten the client's waits with `SYSTEM_WAIT_RECONNECT_MS` (a bound on one outage of `work wait`, which has none
otherwise), `SYSTEM_WAIT_RETRY_MS`,
`SYSTEM_CALL_TIMEOUT_MS` and `SYSTEM_CONNECT_RETRY_MS` (which bounds how long a command waits when no Host answers; while the Host answers `UPGRADING` a `system` command prints once on stderr and keeps waiting: [the Host](../architecture/host.md#the-protocol)), and the Host's upgrade
poll with `SYSTEM_UPGRADE_POLL_MS`, and a Scheduled pass's wait for the Host with
`SYSTEM_SCHEDULE_HOST_WAIT_MS` and `SYSTEM_SCHEDULE_HOST_WAIT_INTERVAL_MS`; unset, the defaults apply (the table of
the defaults is [`clocks.ts`](../../packages/work/src/clocks.ts)).

The client loads `system items` and the Schedule commands as an extension from the
`@system/schedule` package, so they exist wherever `system` hands that package to `main`.

## The status of a project

A repository lists its planned work as one Item each, with an id such
as `df-3`, stored in the Host (`item_new`, read with `items_show`; an `item@1` Artifact per version, ADR-0049; a repository with `.system/items/<id>.yaml` files is imported by `system items migrate`, and a new one is migrated by its first `item_new`) (Item and Blocked: [GLOSSARY](../../GLOSSARY.md)); `STATUS.md` is never read to decide
a live Item, whatever it holds. Live reads (`status`, `status.items`, `workers.list`, `task new`, `item.claim`, work
admission, Pass and `bootstrap check`) take the Items from the Host's store only; a repository that is not migrated has none, and when its tip still has
`.system/items/`, `status` says in one note that they are not read until `system items migrate` (`force` goes past a gate
refusal, never past a broken Anchor). `item.new` on a repository with no `.system/items/` migrates it (0 Items) and stores the
first Item, and is refused naming `system items migrate` when the directory is there. A stored Task or Work keeps working from its own record and Artifacts, never from
today's Item file or `STATUS.md`. Item YAML has `after`, `released`, `intent`, `workflow` and `branch` fields; `status` renders them as
markers. `after` makes the Item Blocked until each named Item is done;
`status` then reads `todo (blocked by <ids>)`, and a cycle or an ID with no line
is a problem (`cycle: a -> b -> a`, `unknown id`). `(released: id, id)` beside
it makes the Item Blocked (`todo (blocked until released: <ids>)`, refused by
`task.new` and `work.submit` without `force`, skipped by a Pass) until each
named Item is done and its merge commit is in the running release (an Item ticked
by hand with no merged Work has no merge commit, so it never counts as released;
one Satisfied with no change does, and so does one finished by a succeeded Work on a Workflow with no effect step, such as `investigate`, which `status` shows done with that Work and its result Artifacts), with the same unknown-ID and cycle checks. `(intent: <12 hex>)` beside it
(either order, each once) names the `intent@1` Artifact the Item carries out, by
the first 12 hex characters of its ID: `status` shows it, and `task new --item`
adds that Intent to the Task's `context` (refused when the prefix is not exactly
one stored `intent@1`). For an Item that comes after Items done by a Work that merges nothing (an `investigate` Item), `task new --item` also adds the Artifacts of those Works' results to `context` and names them in the instructions (`Item <id> (<title>) results: <step>.<output>: <Artifact ID>`), in `after` order, so one Item can merge their reports. `(branch: m/<name>)` beside them (ADR-0021 decision 4) makes
the Item's Work take its base from and merge into that Batch branch instead of `dev`:
`task new --item` creates the branch from `origin/dev` when the origin has none, and
records it in the Task; `status` shows it; any other branch name is refused. The Host checks every Item write (`item_new`, `item.update`) against `item@1`; no check reads `STATUS.md` or `.system/items/`.

**A milestone** (ADR-0021 decision 4) is opened by the first Item whose line ends `(branch: m/<name>)`: its `task
new` cuts `m/<name>` from `origin/dev`, and each Work of such an Item runs its `pull_request` checks and merges
into the branch with no full re-check. When the milestone is done, `system milestone merge m/<name> [--repo
<path>]` (or the MCP tool `milestone.merge`) submits one integration Work (the bundled `merge` Workflow): its
Task's base is the tip of `origin/dev`, a Worker merges the branch into that tree and resolves conflicts, the
checks of the `merge_group` event run on the result (every unit check, `smoke-full`, not the `pull_request`-only
ones such as `lint`) and System merges that exact commit into `dev` only when they pass. When the Work does not
succeed, `dev` is unchanged and, when it ends failed or cancelled (a held Work or a detached follow prints no list), the command prints the Items merged into `m/<name>` since it was cut (read from the
`Item:` trailers of its commits; `milestone.merge` returns them as `items`), so the Item that broke the checks is
among them. The merge lands on `dev` as one commit of the merged tree; `m/<name>` is not deleted by it.

**Landing a change** that already exists (a change Artifact whose Work ended without merging it: its publish was
refused, or it was repaired by hand): `system work submit --workflow integrate --input <change Artifact>` (or `work.submit`
with `workflow: integrate`). The bundled `integrate` Workflow, run on its own, runs no Worker: the checks run on that exact commit, with the
criteria read from its parent commit, and System merges it into the base only when they pass and the Gate allows it.
Do not push such a change by hand.

```
system milestone merge m/<name> [--repo .] [--worker <ref>] [--no-run]
system task new --text "..." --repo . --ref dev --item df-3   # prints the Task ID alone
system status [--repo <path>] [--state todo|doing|done] [--item <id>] [--json]
```

`status` derives each Item's state from git and the Work records ([cli
README](../../packages/cli/README.md#commands)). A program reads `status --json` (and `workers --json`,
`doctor --json`), never the lines: each Item is `{ id, state, blocked?, claimedBy?, workId?, since?, line }`.
While a Work for an Item runs or is held,
`work submit` for it is refused, naming that Work; `--force` allows parallel
work on purpose. `status` fetches `origin dev` first when the last fetch of the
repository is more than 3 minutes old (bounded to 20 s; a failed fetch is no
refusal: the `note:` line says it failed and how old the ref is). `task new --ref
<branch>` for a local branch with an `origin/<branch>` fetches it too and is
refused, naming both commits, when the branch lacks commits of the origin (use
`--ref origin/<branch>`); a failed fetch is reported on stderr as a `note:`. An
`origin/...` ref or a commit is not checked. `work report --since` with a date
that has no zone reads it as UTC and prints that instant (`sinceUtc`, and on
stderr). `task new --item` is refused when the repository has no such Item; it and `work submit` are refused for a Blocked Item unless
`--force`. Works do not edit Item files: done is derived.

## Preflight

`system checks preflight [--base <ref>]` runs, in the current directory, the checks
marked `preflight: true` that their `paths` select for the files changed against the base, and exits 1 if one
fails. The checks are the file `SYSTEM_CHECKS` names (an Attempt's Task pins
them), else the repository's approved config in the Host's store when a Host
runs, else `.system/checks.yaml`. It is not a Verdict and nothing is recorded; the checks step still runs
every check ([ADR-0027](../decisions/ADR-0027-a-work-checks-its-merge-with-the-integration-tip.md)
decision 4).

## Repository configuration

The Host uses the approved `repo-config@1` when a repository has a stored
configuration. It records the effective checks and their config source in
the Task's pinned criteria. A pending change to checks, gates or
`afterInstall` does not replace the approved version. Inspect the approved
version without changing it:

```sh
system repo config show <path> --approved
```

Use `system repo add <path>` for a repository without `.system/`. Review the
draft from its CI and confirm it at a terminal. For an existing repository
with valid tracked checks, `system repo import <path>` stores the first
approved version from the fetched integration tip. That does not import old
Item files; use `system items migrate --repo <path>` separately when needed.

The stored settings name the integration branch, release branch, Batch
prefix and remote (defaults: `dev`, `main`, `m/` and `origin`). In release N
an unconfigured repository still falls back to `.system/checks.yaml` and
optional `.system/repository.yaml`. Once a row is stored, file edits do not
change it. Keep the files and fallback until the N+1 cutover in
[ADR-0052](../decisions/ADR-0052-a-repository-needs-no-system-directory.md#the-order).

## Using System from an agent

`system mcp` lets an agent session such as Claude Code use System's agent
operations as MCP tools. It runs without DSH and talks to the running Host, so
start the Host first, then register the server once with the `claude mcp add`
command in [Install and update](install-and-update.md#install-and-start).

A session keeps `system mcp` for days: it follows the release `current` points to, so
`system update` reaches it without a restart ([Host](../architecture/host.md)).

The server's `instructions` tell a session in any repository when to use System
and the steps. A change uses the Workflow `develop`; a cleanup that keeps behaviour uses
`maintain`. `work.submit` and `system work submit --workflow` take a bundled Workflow by
its bare name (`develop`, the file `develop.yaml` of `packages/workflows` in the
installed release), a path or the contents; callers never name the install's layout. A name the bundled
Workflows had before wf-1 (`hygiene`, `integrate`, `plan-items`, `code-checks`, `checks`) is refused, naming the new one
(`maintain`, `merge`, `plan`, `verify`), wherever a Workflow is named: `--workflow`, `work.submit` and an Item's
`(workflow: <name>)` when the repository's `workflows/` has no file of that name.

A Workflow submitted through `work.submit` may use Sub-workflows without
sending them: the Host reads each from `workflows/` at the input Task's base
commit, else from its own bundled Workflows (`packages/workflows`).

`system approve` and `system deny` print, once the typed confirmation is accepted and the Host has recorded it, what was
decided (`approved ship of work:… (commit 1c2e7cda5f3b)`), then follow the Work with one line per event; Ctrl-C only
detaches. An Approval of a Gate path change is of that change's commit: a re-merge of it onto a newer `dev`
needs no new one (the merge checks still run), another commit or a `gates:` list widened since does.

The session is an agent: it may use every agent operation on every Work, store
Tasks and files, and list the Workers. A session outside every Sandbox whose client is named in the profile's `approval.clients`
(Claude Code by default) also sees the five approval tools (`approval.decide`, `work.verifyAgain`, `release.approve`, `workers.recheck`, `workers.loginRemote`), each
used after the client's own per-call prompt and each with its switch in the `work` row's config
([ADR-0036](../decisions/ADR-0036-an-approval-may-come-through-system-mcp.md); the table is in the
[`@system/mcp` README](../../packages/mcp/README.md#approval-tools); which clients show the prompt: [MCP clients](mcp-clients.md)).
Otherwise it cannot approve or deny, ask a verify step again, or approve a release commit (only the operator socket
serves them, and the session does not reach it:
[ADR-0016](../decisions/ADR-0016-the-gate-is-enforced-by-reachability.md)): a human runs `system approve`,
`system deny`, `system work retry <work> --step integrate.checks` for a check that failed outside the change
(`system work retry --held --repo <path> --step integrate.checks` does it for every Work of that repository held on that
step, after one typed confirmation of how many there are) or `system release approve <commit>`. In no case can it set
credentials, sign an account in, or merge into `main`. `system workers` shows an account whose quota read failed with an authentication error as
`unavailable` with the reason `signed out`; it takes no step until a later read succeeds (log in again, see
[accounts and workers](accounts-and-workers.md)). Each Work is also an MCP resource, `system://work/<id>`: read it, but
`system mcp` serves no subscriptions; to be woken when it ends, is held, waits for approval or stalls, run
`system work wait <id>` as a background command, then read `work.events` from your last `seq`.
