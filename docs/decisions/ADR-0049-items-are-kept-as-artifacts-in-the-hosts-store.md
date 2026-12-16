---
id: ADR-0049
type: decision
status: accepted
date: 2026-12-16
summary: "Items move out of each repository's `.system/items/` into the Host's existing store (`$DSH_HOME/system`, `~/.dsh` by default) the way Artifacts are kept: each version of an Item is an immutable `item@1` Artifact and one row per Item names its current version; `item.new` and `item.update` take effect at once with no project commit; the schema, the IDs, computed state and the Anchor rule at the integration tip stay; the store stays where it is; the move takes two releases."
related: [RES-0061, RES-0062, ADR-0003, ADR-0012, ADR-0016, ADR-0029, ADR-0033, ADR-0041, ADR-0042, RES-0015]
---

# Items are kept as Artifacts in the Host's store

**Accepted 2026-12-16 by the operator; the Host side (decisions 2 to 7, 6a, 6b) is built by Item i-223, and the readers of Items and 6c by Item i-224; the migration of System and DNA is not.** The operator asked on 2026-12-16 that adding or changing an
Item no longer cost a commit and no longer be tracked in the project's git, and that Items go to `.system` in the home
directory. On the drafts of this record the operator chose (2026-12-16) to keep Items the way Artifacts are kept, not
in a git repository of their own, and then to keep everything in `~/.dsh` for now rather than move the store into
`~/.system`; they asked to compare how Orca and T3 Code keep their tasks. This record lists what assumes Items are in git today, what moving them loses and how
each loss is made up, and the order of the change, as the operator settled it.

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
| `packages/work/bin/check-items.ts`, check `items` in `.system/checks.yaml` | the repository check of hand edits (schema, cycles, Anchors) | the Host checks every write; the repository check stays until release N+1 deletes it with the directory |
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

## Decision

### Items are kept the way Artifacts are kept

1. **The store stays where it is.** Items go into the Host's existing store, `$DSH_HOME/system/state.sqlite` and
   the attachments beside it (`~/.dsh` by default). Moving the store into `~/.system` is left for a later record of its
   own (see Considered).

2. **A version is an Artifact.** Each `item.new` and `item.update` stores the Item as an `item@1` Artifact (the kind
   exists, ADR-0033 decision 6): immutable, content-addressed, with the caller as its producer and its time.
3. **One row per Item names its current version.** A new table `items` in the `system_work` domain, keyed by
   `repositoryKey` and Item ID, holds `{ artifact, versions[] }`: the current `item@1` Artifact ID and every earlier
   one, newest last. History is that list; a diff is two Artifacts. The row is read through `readStored` like every
   other table, so a newer release's row is held, not replaced (i-132).
4. **A write takes effect at once.** An Item is Ready, Blocked or done as soon as `item.new` returns; no project commit,
   no push, no fetch. A person reads Items with `system status`, `system items show <id>` (the YAML) and the MCP
   resources `system://items/<repo>` and `system://item/<repo>/<id>` (ADR-0033 decision 5, ADR-0035); an edit is
   `item_update` or `system items update <id> <file>`. There is no hand edit of a file in the store.
5. **What stays checked at the integration tip.** `item.new`, `item.update` and the Task of an Item still fetch the
   integration branch and check the Anchors there; the Task's base is still that tip; the Task carries the Artifact
   the row pointed at, so a Work's provenance names the exact Item version it ran on.
6. **Workers never see Items except through their Task.** A Worker change can no longer edit its own or another Item.

### Amended 2026-12-16 after the readiness review ([RES-0062](../research/RES-0062-adr-0049-implementation-readiness.md))

6a. **No silent overwrite.** The Artifact is stored before the row, in the commit lane. `item.update` takes an optional
   `base`, the Artifact ID the caller read; it is refused when the row names another one.
6b. **A repository is migrated when its marker says so.** `system items migrate` writes, last, one marker row for the
   repository (the commit it read and the number of Items); a repository with rows and no marker has no Items yet
   (release N read its `.system/items/` as before; release N+1 does not), so an interrupted migration loses nothing and
   a rerun completes it.
6c. **An unattended Pass takes a confirmed version only** (operator, 2026-12-16, option G1 of RES-0062). `status`,
   `task.new` and an interactive caller treat every Item as before. A Pass of the Scheduled session takes an Item only
   when its current `item@1` Artifact has a `confirmation@1` (`artifact.confirm`); an `item.update` makes a new
   Artifact, so a changed Item needs a new confirmation, and `status` shows an Item that waits for one. A
   confirmation is a caller's record that the operator agreed, as strong as today's "(operator approved)" commit
   message and no stronger; a human-only confirmation would need its own ADR.
   Against the seven assumptions that held only because of the push
   ([RES-0061](../research/RES-0061-intent-to-work-journey.md), "Under ADR-0049"): 1, 2, 5, 6 and 7 hold again for a
   Pass, since any write or change of any field makes a new Artifact that no confirmation covers; an interactive caller
   gains nothing it lacks today (`task.new` and `work.submit` are caller operations). 3 and 4 hold only as far as a
   caller's word goes: `confirmation@1`, like the producer, names the connection's operator ID, and neither `item_new`
   nor `artifact_confirm` prompts in the client. Closing 3 and 4 is the human-only confirmation above.

### The order

7. **Two releases (AGENTS.md N-1).**
   - Release N: decisions 1 to 6c; `system items migrate <repository>` stores each Item file at the tip as an
     `item@1` Artifact and a row and writes the marker last (6b); a rerun after an interruption makes the rows match
     the tip it reads (settled 4). The Host reads the rows of a migrated repository and `.system/items/` at the tip of one that is not, and says which in `status`.
     Once a repository is migrated, the Host never reads its `.system/items/` again, and `status` names each file
     there that differs from the Item's current version (it is ignored, never imported). A repository check cannot
     tell whether the Host has migrated a repository, so it does not refuse the change itself. System and DNA are
     migrated in release N, as soon as it is installed (operator, 2026-12-16).
   - Release N+1: deletes `.system/items/` from each migrated repository in one commit, the repository fallback, the
     `items` check and `check-items.ts`, and fixes the docs. The fallback goes in two steps: System's own directory
     first (i-227), then the Host's read (i-229, settled 5): outside `items migrate` and the drift note nothing reads
     `.system/items/`.
   - A Work record, Task or `item@1` Artifact stored before the move stays readable.
8. **Not added.** No new database file (the table is in the existing domain), no event log or Work ledger, no
   scheduler, no sync service, no new Item field.

## Considered

- **A git repository of its own under `~/.system/items/` (the first draft).** Plain files and git history, but a second
  store beside the Artifacts with its own history and its own hand-edit checks. The operator chose Artifacts.
- **The whole store moved into `~/.system` (the second draft).** The installed Host's DSH home would become
  `~/.system/dsh`, moved once with the Host stopped and links left for the previous release. It gives one home, as T3
  Code has `~/.t3`, but `~/.dsh` is DSH's home and the move needs a stopped Host, links and a revert path for a
  tidier path only. Not now (operator, 2026-12-16); it can be its own record later. Moving only `state.sqlite` would
  not do: `dsh-attachment-local` derives its root from `DSH_HOME`, so the Artifact bytes would stay behind.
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
| A backup on GitHub | the operator's backup of `~/.dsh/system` and `~/.dsh/attachments`, as for every Work and Artifact today |
| Editing an Item file by hand | `system items show` and `system items update`, checked like every write |
| The rule "a new key in `.system/items/` takes two releases" | the same rule for the row and for `item@1` (stored records) |

## Consequences

- Writing an Item is one MCP call; it is Ready at once. Item IDs, titles and goals leave the public repository.
- A thread with no Host can no longer read open work from a clone; it needs System MCP.
- A revert from N to N-1 sees Items as `.system/items/` held them when the repository was migrated; Items written in
  N come back with N.
- ADR-0033 decision 1 and its Considered entry, and ADR-0012 decision 3 as amended, are superseded in part; their
  tables name this record. The docs that name `.system/items/` change with the code that moves Items.
- Open in the implementation: whether DSH lets a domain gain a table without a domain version change, and whether a
  revert to N-1 opens a domain with a table it does not declare. The first Item tests both before anything else.
- **Items in flight.** The Host gave i-223 and i-224 to this record's own Items (itemstore, itemstore-use). Pull
  request #1406 had written files with the same IDs by hand; they became i-225 and i-226.

## Settled by the operator (2026-12-16)

1. An edit under `.system/items/` is turned away only once that repository is migrated (decision 7).
2. DNA is migrated in the same release as System, as soon as it is installed.
3. A Pass takes only a confirmed Item version (decision 6c).
4. A migration interrupted and rerun after the tip moved follows the new tip (R9 B2): rows written before the marker
   are provisional, so an Item whose file changed gets a new version and the row of an Item the tip no longer has is
   dropped (its Artifacts stay readable). This replaces the earlier refusal of an ID whose row held other content,
   which could never be cleared and left a removed Item Ready once the marker was written.
5. **A new repository is migrated by its first `item.new`** (i-229, release N+1). A repository without its marker has
   no Items: `status` lists none, and when its tip still has `.system/items/` says in one note that they are not read
   until `system items migrate`; with neither marker nor directory it is not an error. `item.new` on a repository
   with neither writes the marker (0 Items, the tip commit) and then stores the Item, so a new repository needs no
   operator step; when the tip has `.system/items/` it is refused naming `system items migrate`, as is `item.update`
   (those files are imported only by the operator, and nothing is written into a checkout any more). `items migrate` of
   a repository whose tip has no `.system/items/` writes the marker with 0 Items instead of refusing. N-1 still reads
   files, so a revert sees no store Items, as the release notes say.
