---
type: operations
status: active
reviewed: 2026-11-27
summary: Following a Work, viewing a project's stored Items, and using System from an agent.
covers: [packages/cli/src/row.ts, packages/cli/src/client.ts]
decided-by: [ADR-0016, ADR-0021, ADR-0027, ADR-0035, ADR-0036, ADR-0049, ADR-0052]
---

# Using System

Part of the [runbook](README.md).

## Following a Work, and detaching

**Ctrl-C normally detaches** (exit 130); Work continues. Use `system work cancel`
to cancel, or opt into `--cancel-on-interrupt` where supported. An unreachable
Host exits 69 for waiting commands ([exit codes](../../packages/cli/README.md#commands)).
`work show` reports `live`; `stalled: true` means silence for `stallMinutes`
(default 10 on the `work` row), not a Verdict.

`system doctor` reports the Host's attempt limiter (`cpu pressure: <n>%` or
`not available`). The `system-doctor`, `system-host` and `system-app` rows take
no settings; their Cordis `Config` schemas reject non-objects. `system items`
and Schedule commands require the `@system/schedule` extension in `main`.

Tests can shorten [default waits](../../packages/work/src/clocks.ts):

- Client: `SYSTEM_WAIT_RECONNECT_MS` (otherwise unbounded per `work wait` outage),
  `SYSTEM_WAIT_RETRY_MS`, `SYSTEM_CALL_TIMEOUT_MS`, `SYSTEM_CONNECT_RETRY_MS`
  (no Host response). On [`UPGRADING`](../architecture/host.md#commands),
  `system` warns once on stderr and keeps waiting.
- Host: `SYSTEM_UPGRADE_POLL_MS`.
- Pass: `SYSTEM_SCHEDULE_HOST_WAIT_MS` and `SYSTEM_SCHEDULE_HOST_WAIT_INTERVAL_MS`.

## The status of a project

**The Host store is authoritative.** [Items](../../GLOSSARY.md) (e.g. `df-3`)
are versioned `item@1` Artifacts (ADR-0049). The Host validates `item_new` and
`item.update`; read with `items_show`. Live status, dispatch, claims, admission,
Pass and `bootstrap check` never select Items from `STATUS.md` or checkout files.
Tasks and Works keep their pinned records and Artifacts.

- Existing `.system/items/<id>.yaml`: run `system items migrate`. Until then
  `status` reports no live Items and notes the directory; `item.new` refuses.
  `force` can override a gate refusal, never a broken Anchor.
- No `.system/items/`: first `item.new` migrates the empty repository automatically.

`status` renders the YAML fields `after`, `released`, `intent`, `workflow` and
`branch` as markers. Each marker appears once, in either order where combined.

- `after`: `todo (blocked by <ids>)` until all dependencies finish. For
  non-merging predecessors such as `investigate`, `task new --item` adds their
  results to `context` in dependency order and lists
  `Item <id> (<title>) results: <step>.<output>: <Artifact ID>` in instructions.
- `(released: id, id)`: `todo (blocked until released: <ids>)` until done and
  merged into the running release. A hand-ticked Item without a merged Work
  never qualifies. Satisfied without a change and successful effect-free
  Workflows count; `status` shows the latter's Work and results. Both dependency
  types reject cycles (`cycle: a -> b -> a`) and missing Items (`unknown id`).
- `(intent: <12 hex>)`: `task new --item` adds the uniquely matching `intent@1`
  Artifact to `context`. Missing or ambiguous prefixes fail.

**Milestones** (ADR-0021 decision 4):

1. `(branch: m/<name>)` targets a Batch branch instead of `dev`. Other names
   fail. `task new --item` records it and creates it from `origin/dev` if missing
   on the remote. Each Work runs `pull_request` checks and merges there without
   a full recheck.
2. `system milestone merge m/<name> [--repo <path>]` or MCP `milestone.merge`
   submits one `merge` Work. A Worker resolves conflicts against `origin/dev`.
   `merge_group` checks run on the result (all unit checks and `smoke-full`,
   not `pull_request`-only `lint`). Only a pass can land the exact merge commit
   on `dev`. The Batch branch stays.
3. Otherwise `dev` stays unchanged. Failure or cancellation lists candidate
   Items from `Item:` trailers since the cut (MCP `items`). Holds and detached
   follows print no list.

**Existing change Artifact:** after refused publication or manual repair, use
`system work submit --workflow integrate --input <change Artifact>` or
`work.submit` with `workflow: integrate`. Don't push by hand. No Worker runs.
The parent provides the comparison base, not policy. Approved checks verify
the merge with the current tip; publication requires passing checks and Gate clearance.

```
system milestone merge m/<name> [--repo .] [--worker <ref>] [--no-run]
system task new --text "..." --repo . --ref dev --item df-3   # prints the Task ID alone
system status [--repo <path>] [--state todo|doing|done] [--item <id>] [--json]
```

`status` derives progress from git and Work records, never by editing Item
files. Parse [CLI](../../packages/cli/README.md#commands) `status --json`,
`workers --json` or `doctor --json`, not display text. Each Item:
`{ id, state, blocked?, claimedBy?, workId?, since?, line }`.

- `task new --item` rejects missing Items. Both it and `work submit` reject
  Blocked Items; Pass skips them. Submission also names and rejects running or
  held duplicates. Use `--force` only for intentional overrides.
- `status` fetches `origin dev` after 3 minutes (20 s limit). Failure adds a
  `note:` with ref age, not a refusal.
- `task new --ref <branch>` fetches existing `origin/<branch>` and rejects
  local branches missing remote commits, naming both tips. Fetch errors
  print a `note:` on stderr. `--ref origin/<branch>` and commit IDs skip this check.
- `work report --since` treats unzoned dates as UTC (`sinceUtc` and stderr).

## Preflight

`system checks preflight [--base <ref>]` runs local `preflight: true` checks
whose `paths` match the diff. Failure exits 1. It uses `SYSTEM_CHECKS` (pinned
for an Attempt), else asks the Host for approved config. Missing Host or row
points to `system repo add`. No record or Verdict; the full checks step still
runs ([ADR-0027](../decisions/ADR-0027-a-work-checks-its-merge-with-the-integration-tip.md), decision 4).

## Repository configuration

Tasks pin effective checks and source from approved `repo-config@1`. Pending
checks, gates or `afterInstall` changes don't override it. Inspect without mutation:

```sh
system repo config show <path> --approved
```

- `system repo add <path>`: review the CI-derived draft and confirm at a terminal.
- `system repo import <path>`: seed the first approval from valid tracked checks
  at the fetched integration tip. Import Items separately with `system items migrate --repo <path>`.
- Defaults: integration `dev`, release `main`, Batch prefix `m/`, remote `origin`.
  Without a row, admission returns `RepoConfigRequired` and names `system repo add`;
  no `.system/` file is read ([ADR-0052](../decisions/ADR-0052-a-repository-needs-no-system-directory.md#the-order)).

## Using System from an agent

Start the [Host](../architecture/host.md), then register `system mcp` once
with [`claude mcp add`](install-and-update.md#install-and-start). The server
runs without DSH and follows `current` across `system update`. See its
`instructions` for when to use System.

- Use `develop` for changes, `maintain` for behavior-preserving cleanup and
  `integrate` for existing changes. `work.submit` and `system work submit --workflow`
  accept a bare bundled name, path or contents. Don't hardcode install paths.
  Former names are refused with replacements (`hygiene` → `maintain`,
  `plan-items` → `plan`, `code-checks`/`checks` → `verify`).
- The Host resolves Sub-workflows from `workflows/` at the input Task's base
  before bundled `packages/workflows`. An Item's `(workflow: <name>)` likewise
  prefers its repository file.

**Approvals.** After typed confirmation and recording, `system approve` and
`system deny` print the decision (`approved ship of work:… (commit 1c2e7cda5f3b)`)
and follow events. Ctrl-C detaches. Gate approval follows the same commit
through re-merge onto newer `dev` (checks still run). A different commit or
wider `gates:` list needs new approval.

Agents may operate on Works, store Tasks and files, and list Workers. Only
outside all Sandboxes can clients in `approval.clients` (default Claude Code)
reach configured approval tools: `approval.decide`, `work.verifyAgain`,
`release.approve`, `workers.recheck` and `workers.loginRemote`. See
[ADR-0036](../decisions/ADR-0036-an-approval-may-come-through-system-mcp.md),
[tool switches](../../packages/mcp/README.md#approval-tools) and
[client prompts](mcp-clients.md). Otherwise the [operator socket](../decisions/ADR-0016-the-gate-is-enforced-by-reachability.md)
requires human action:

- Decide: `system approve`, `system deny` or `system release approve <commit>`.
- Retry an external check failure: `system work retry <work> --step integrate.checks`
  or `system work retry --held --repo <path> --step integrate.checks` for all
  Works held there, after typing one count confirmation.

Agents can't set credentials, complete sign-in or merge to `main`.
A quota authentication error marks `system workers` `unavailable` (`signed out`)
until a later read succeeds. [Sign in again](accounts-and-workers.md).

Read `system://work/<id>` directly. No subscriptions: run `system work wait <id>`
in the background for completion, hold or approval, then read `work.events`
from the last `seq`. Check `live` separately for stalls.
