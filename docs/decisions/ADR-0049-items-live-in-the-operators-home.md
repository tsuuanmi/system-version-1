---
id: ADR-0049
type: decision
status: proposed
date: 2026-12-16
summary: "Proposed, not accepted: System's whole store (Works, Artifacts, Claims, attachments) moves from `~/.dsh` into `~/.system`, and Items move out of each repository's `.system/items/` into that store the way Artifacts are kept: each version of an Item is an immutable `item@1` Artifact and one row per Item names its current version; `item.new` and `item.update` take effect at once with no project commit; the schema, the IDs, computed state and the Anchor rule at the integration tip stay; the move takes two releases."
related: [ADR-0003, ADR-0012, ADR-0016, ADR-0029, ADR-0033, ADR-0041, ADR-0042, RES-0015]
---

# Items live in the operator's home

**Proposed 2026-12-16; not accepted, not implemented.** The operator asked on 2026-12-16 that adding or changing an
Item no longer cost a commit and no longer be tracked in the project's git, and that Items go to `.system` in the home
directory. On the first draft of this record the operator chose (2026-12-16) to keep Items the way Artifacts are kept,
not in a git repository of their own, and to keep the Artifacts under `~/.system` too; they asked to compare how Orca
and T3 Code keep their tasks. This record lists what assumes Items are in git today, what moving them loses and how
each loss is made up, and the order of the change, so the operator can accept, change or reject it.

## Context

- An Item is `.system/items/<id>.yaml` in its repository ([ADR-0033](ADR-0033-items-are-schema-files.md) decision 1).
  On `origin/dev` at `839120c` there are 249 Item files; since 2026-12-01, 45 of the 856 commits on `dev` touched
  Items, most of them commits made only so that an Item could be read before a Work starts. `item.new` writes the file
  into a checkout and commits nothing; the Host reads Items only at the fetched tip of the integration branch, so an
  Item is invisible until someone commits and pushes it.
- ADR-0033 rejected "Item records in the Artifact store only" because they lose git history and review in pull
  requests, and the Anchor rule could no longer be checked at the commit that wrote the Item. ADR-0012 rejected a
  database because it loses review in pull requests and makes two homes for intent. Each reason is answered below.
- The repository is public: every Item's goal, operator note and approval is published with it.
- System keeps two homes today:
  - `~/.system` (`installDir()`, `packages/work/src/home.ts`): the releases, the `current` link, the launcher, the
    `profile.yml` and the Schedules (`~/.system/schedules/`, ADR-0020 decision 6);
  - `$DSH_HOME` (`~/.dsh` by default, `dshHomeFromEnv`): the store. `packages/bundle/cordis.patch.yml` opens one SQLite
    file, `dshHomePath('system', 'state.sqlite')`, for the storage domains `system_work` (tables `work`, `claims`,
    `item_ids`, `commands`) and `system_artifacts`; DSH's `dsh-attachment-local` keeps blob bytes under
    `$DSH_HOME/attachments/v1` (a root it derives itself, not a setting); the profile patch is
    `$DSH_HOME/profiles/system/cordis.patch.yml`.
- The Sandbox hides the passwd home, `$DSH_HOME/system` and the install directory from a Worker
  ([ADR-0016](ADR-0016-the-gate-is-enforced-by-reachability.md) decision 2; `packages/verifiers/src/confine.ts`
  `hiddenKind`); it binds only the running release, read-only.
- One repository is one identity across its checkouts: `repositoryKey` (`packages/work/src/repo-identity.ts`, Item
  i-221) is the remote URL, else the git common directory.

### How Orca and T3 Code keep their tasks (read 2026-12-16)

| | T3 Code (`pingdotgg/t3code` at `3b689a02`) | Orca (`stablyai/orca` at `bbc9af30`) |
|---|---|---|
| Home | one directory, `~/.t3` (`T3CODE_HOME` overrides; `apps/desktop/src/app/DesktopStatePaths.ts`) | the Electron profile's userData directory |
| Store | `userdata/statev2.sqlite`: an event log `orchestration_events` (stream, version, `command_id`, causation) with projection tables for projects, threads and runs (`apps/server/src/config.ts`, `persistence/Migrations/001_OrchestrationEvents.ts`, `005_Projections.ts`) | `orchestration.db`: a `tasks` table with `spec`, `parent_id`, `run_id` and a stored `status` (`pending`, `ready`, `dispatched`, `completed`, `failed`, `blocked`), plus mutation receipts (`src/main/runtime/orchestration/db/schema/create-graph-tables-sql.ts`) |
| Files beside it | `userdata/attachments`, `userdata/logs`, `worktrees`, `workflows`, `caches`, all under the same home | `profiles/<id>/orca-data.json`, `profile-state.db` |
| In the project's git | nothing; a project is a row keyed by its workspace root | only `orca.yaml` (setup scripts); work items from GitHub, Jira or Linear are read through connectors |

Both keep work out of the project's repository and keep everything of the tool under one home directory. What
System keeps of its own: state is computed from Works and never stored (ADR-0033 decision 3; Orca stores it), a
version of an Item is immutable and content-addressed like every other Artifact (T3 Code mutates projections), and no
event log is added (T3 Code's is its ledger; System's Work records are already that).

### What assumes Items are in git (`origin/dev` at `839120c`)

| Place | What it does with `.system/items/` | Becomes |
|---|---|---|
| `packages/work/src/gate.ts` `readItemFiles` | `git ls-tree` and `readManyAt` at the fetched tip of `origin/dev` | reads the Item rows of the repository; the tip is still fetched for the Anchor rule and the Task base |
| `packages/work/src/index.ts` `item.new` / `item.update` | writes into the checkout, Anchors checked at the tip | stores an `item@1` Artifact and points the Item's row at it; Anchors still checked at the tip |
| `packages/work/src/index.ts` `highestItemNumber`, overlap warnings | read the tip, the checkout's directory, Works and the `item_ids` counter | read the Item rows, Works and the counter (ADR-0041 unchanged) |
| `packages/work/src/index.ts` task of an Item | stores the file as `item@1` (ADR-0033 decision 6) at the commit it was read at | names the Artifact the Item's row points at; the base stays the integration tip |
| `packages/work/src/index.ts` `unchangedEntryTests` | reads the Item again at the Task's base commit | reads the `item@1` Artifact in the Task's context |
| `packages/work/bin/check-items.ts`, check `items` in `.system/checks.yaml` | the repository check of hand edits (schema, cycles, Anchors) | the Host checks every write; the repository check refuses a change under `.system/items/` during the move, then is deleted |
| `packages/verifiers/src/plan-items.ts`, `packages/workflows/plan.yaml` | admission requires the base to track `.system/items/`; the Worker reads existing Items in its worktree | admission drops that rule; the Task gets the repository's Items as one context Artifact, since the Worker cannot see the store |
| `packages/schedule/src/carry.ts`, `candidates.ts`, `pass.ts` | text "Item … of .system/items/", the Pass reads `status.items` | text only; the Pass already reads through `status` |
| `packages/bootstrap/src/bootstrap.ts`, `bootstrap-plan.ts` | a repository is ready when it tracks `.system/items/`; the plan prints `git add .system/items/` | the Items rule goes; the plan calls `item_new` |
| `packages/mcp/src/mcp.ts`, `packages/cli/src/*`, `host-protocol` descriptions | "commit them on `dev` before the push", "Item of .system/items/" | instructions and help text |
| 25 test files under `packages/*/tests` and `packages/testing/smoke` | fixtures commit Items into a temporary repository | fixtures call `item.new` on a test Host |
| ADR-0012, ADR-0016, ADR-0020, ADR-0021, ADR-0023, ADR-0033, control-plane.md, GLOSSARY, PLAN.md, AGENTS.md, the skill `item-line`, operations docs | link to or name `.system/items/` or `~/.dsh` | one sentence or link each; links into a deleted directory would fail `docs.py check` |

What does not depend on where Items are: the `item@1` schema and its committed JSON Schema (`.system/item.schema.json`
stays for editors), Item IDs and the counter (ADR-0041), state computed from Works and Claims (ADR-0033 decision 3,
ADR-0042), the Anchor rule (ADR-0029: it reads code at the tip), the `Item:` trailer of a Work's commit, and stored
Work records, which name an Item by ID and repository.

## Decision (proposed)

### A. The store moves into `~/.system`

1. **One home for System.** The installed Host's DSH home becomes `~/.system/dsh` (`installDir()`/`dsh`), so
   `state.sqlite`, the attachments (Artifact bytes) and the profile patch live under `~/.system` with the releases and
   Schedules. `DSH_HOME` set by hand still wins, as today; a development checkout keeps its own.
2. **Moved once, by the operator, with the Host stopped.** `system update` to release N does not move anything; a
   command (`system store move`) renames `~/.dsh/system`, `~/.dsh/attachments` and `~/.dsh/profiles/system` into
   `~/.system/dsh/` on the same file system and leaves a symbolic link at each old path, so the previous release (N-1)
   after a revert still finds its store. Release N+1 drops the links and the old default. Before it moves, it runs
   `system doctor --store`; it refuses when the two paths are on different file systems or the Host holds its lock.
3. **The Sandbox is unchanged:** `~/.system/dsh` lies in the home and in the install directory, both already hidden;
   only the running release under `releases/` is bound.

### B. Items are kept the way Artifacts are kept

4. **A version is an Artifact.** Each `item.new` and `item.update` stores the Item as an `item@1` Artifact (the kind
   exists, ADR-0033 decision 6): immutable, content-addressed, with the caller as its producer and its time.
5. **One row per Item names its current version.** A new table `items` in the `system_work` domain, keyed by
   `repositoryKey` and Item ID, holds `{ artifact, versions[] }`: the current `item@1` Artifact ID and every earlier
   one, newest last. History is that list; a diff is two Artifacts. The row is read through `readStored` like every
   other table, so a newer release's row is held, not replaced (i-132).
6. **A write takes effect at once.** An Item is Ready, Blocked or done as soon as `item.new` returns; no project commit,
   no push, no fetch. A person reads Items with `system status`, `system items show <id>` (the YAML) and the MCP
   resources `system://items/<repo>` and `system://item/<repo>/<id>` (ADR-0033 decision 5, ADR-0035); an edit is
   `item_update` or `system items update <id> <file>`. There is no hand edit of a file in the store.
7. **What stays checked at the integration tip.** `item.new`, `item.update` and the Task of an Item still fetch the
   integration branch and check the Anchors there; the Task's base is still that tip; the Task carries the Artifact
   the row pointed at, so a Work's provenance names the exact Item version it ran on.
8. **Workers never see Items except through their Task.** A Worker change can no longer edit its own or another Item.

### C. The order

9. **Two releases (AGENTS.md N-1).**
   - Release N: A1 to A3; B4 to B8; `system items migrate <repository>` stores each Item file at the tip as an
     `item@1` Artifact and a row, and refuses an ID whose row already holds different content. The Host reads the
     rows of a migrated repository and `.system/items/` at the tip of one that is not, and says which in `status`.
     Once a repository is migrated, its repository check refuses a change under `.system/items/`.
   - Release N+1: deletes `.system/items/` from each migrated repository in one commit, the repository fallback, the
     `items` check and `check-items.ts`, the links of A2, and fixes the docs.
   - A Work record, Task or `item@1` Artifact stored before the move stays readable.
10. **Not added.** No new database file (the table is in the existing domain), no event log or Work ledger, no
    scheduler, no sync service, no new Item field.

## Considered

- **A git repository of its own under `~/.system/items/` (the first draft).** Plain files and git history, but a second
  store beside the Artifacts with its own history and its own hand-edit checks. The operator chose Artifacts.
- **Only `state.sqlite` moved, attachments left in `~/.dsh`.** The bundle patch sets the SQLite path, but
  `dsh-attachment-local` derives its root from `DSH_HOME`; the Artifact bytes would stay behind and the store would be
  split across two homes.
- **`DSH_HOME` set to `~/.system` itself.** DSH's `system/`, `profiles/` and `attachments/` would mix with the releases,
  `bin` and `schedules` of the install; a subdirectory keeps the two apart.
- **A stored `status` per Item, as Orca keeps it.** State would be in two places; it is computed from Works.
- **An event log, as T3 Code keeps it.** System's Work records already are the log of what happened; Items need
  versions, not events.
- **An orphan `items` branch in the project.** Still commits and pushes in the public repository.

## What is lost, and how it is made up

| Lost | Made up by |
|---|---|
| History of an Item in the project's git | `versions[]` of the row, each an immutable Artifact with its producer and time; the Task's Artifact for what each Work ran on |
| Review of an Item in a pull request (ChatGPT review on the PR) | `plan` already returns Items as a verified Artifact the operator reads before `item_new`; a proposal that wants review can still put the Item YAML in a docs PR's text |
| Every checkout and every machine sees the same Items through `origin/dev` | there is one Host and one store (as ADR-0040 and the proposed [ADR-0047](ADR-0047-a-machine-may-be-a-mac.md) policy 2 assume); checkouts share Items by `repositoryKey`; a Machine of ADR-0040 never reads Items |
| Cloud sessions with no Host read and write Items by cloning the repository | they reach Items through System MCP in a Remote Control session, as they already must to start a Work |
| A backup on GitHub | everything of System is now one directory, `~/.system`, for the operator's backup |
| Editing an Item file by hand | `system items show` and `system items update`, checked like every write |
| The rule "a new key in `.system/items/` takes two releases" | the same rule for the row and for `item@1` (stored records) |

## Consequences

- Writing an Item is one MCP call; it is Ready at once. Item IDs, titles and goals leave the public repository.
- All of System's state is under `~/.system`, as T3 Code's is under `~/.t3`.
- A thread with no Host can no longer read open work from a clone; it needs System MCP.
- A revert from N to N-1 sees Items as `.system/items/` held them when the repository was migrated; Items written in
  N come back with N.
- ADR-0033 decision 1 and its Considered entry, ADR-0012 decision 3 as amended, and the store path of the operations
  docs are superseded in part when this is accepted; the ADR tables gain one row each.
- Open in the implementation: whether DSH lets a domain gain a table without a domain version change, and whether a
  revert to N-1 opens a domain with a table it does not declare. The first Item tests both before anything else.
- **Items in flight.** Items i-223 and i-224 of pull request #1406 are written in the repository under the current
  rule; if #1406 merges before release N, `system items migrate` carries them like every other Item. If the move lands
  first, they are written with `item_new` instead. Nothing in them depends on where Items live.

## Open questions for the operator

1. Is the private remote of the first draft still wanted? With Artifacts there is nothing to push; cloud threads read
   Items through System MCP only.
2. During release N, refuse edits under `.system/items/` at once, or only after `system items migrate` has run for
   that repository (proposed: after)?
3. DNA has Items too: migrate it in the same release, or after System's own migration has run for a week?
4. A and B are independent: ship them in one release, or A first?
