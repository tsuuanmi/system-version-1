---
id: ADR-0049
type: decision
status: proposed
date: 2026-12-16
summary: "Proposed, not accepted: Items move out of each repository's `.system/items/` into one Host-local store, `~/.system/items/<repository>/<id>.yaml`, kept as its own local git repository that the Host commits to on every write; `item.new` and `item.update` take effect at once with no project commit; the schema, the IDs, computed state and the Anchor rule at the integration tip stay; the Task keeps carrying the `item@1` Artifact as provenance; one release reads both places, the next deletes the repository copy."
related: [ADR-0012, ADR-0016, ADR-0029, ADR-0033, ADR-0041, ADR-0042]
---

# Items live in the operator's home

**Proposed 2026-12-16; not accepted, not implemented.** The operator asked on 2026-12-16 that adding or changing an
Item no longer cost a commit and no longer be tracked in the project's git, and that Items go to `.system` in the home
directory. This record lists what assumes Items are in git today, what moving them loses and how each loss is made
up, and the order of the change, so the operator can accept, change or reject it.

## Context

- An Item is `.system/items/<id>.yaml` in its repository ([ADR-0033](ADR-0033-items-are-schema-files.md) decision 1).
  On `origin/dev` at `839120c` there are 249 Item files; since 2026-12-01, 45 of the 856 commits on `dev` touched Items,
  most of them commits made only so that an Item could be read before a Work starts. `item.new` writes the file into a checkout and
  commits nothing; the Host reads Items only at the fetched tip of the integration branch, so an Item is invisible until
  someone commits and pushes it.
- ADR-0033 rejected "Item records in the Artifact store only" because they lose git history and review in pull
  requests, and the Anchor rule could no longer be checked at the commit that wrote the Item. ADR-0012 rejected a
  database because it loses review in pull requests and makes two homes for intent. Each reason is answered below.
- The repository is public: every Item's goal, operator note and approval is published with it.
- `~/.system` already exists: it is `installDir()` (`packages/work/src/home.ts`), which holds the releases, the
  `current` link and the Schedules (`~/.system/schedules/`, ADR-0020 decision 6), all Host-local and outside git. The
  Host's own state is under `$DSH_HOME/system`. Both are hidden from a Worker by the Sandbox
  ([ADR-0016](ADR-0016-the-gate-is-enforced-by-reachability.md) decision 2 hides the directory that holds the home).
- One repository is one identity across its checkouts: `repositoryKey` (`packages/work/src/repo-identity.ts`, Item
  i-221) is the remote URL, else the git common directory.

### What assumes Items are in git (`origin/dev` at `839120c`)

| Place | What it does with `.system/items/` | Becomes |
|---|---|---|
| `packages/work/src/gate.ts` `readItemFiles` | `git ls-tree` and `readManyAt` at the fetched tip of `origin/dev` | reads the store directory; the tip is still fetched for the Anchor rule and the Task base |
| `packages/work/src/index.ts` `item.new` / `item.update` | writes into the checkout, Anchors checked at the tip | writes into the store and commits it there; Anchors still checked at the tip |
| `packages/work/src/index.ts` `highestItemNumber`, overlap warnings | read the tip, the checkout's directory, Works and the `item_ids` counter | read the store, Works and the counter (ADR-0041 unchanged) |
| `packages/work/src/index.ts` task of an Item | stores the file as `item@1` (ADR-0033 decision 6) at the commit it was read at | unchanged: the Artifact is the provenance; the base stays the integration tip |
| `packages/work/src/index.ts` `unchangedEntryTests` | reads the Item again at the Task's base commit | reads the `item@1` Artifact in the Task's context |
| `packages/work/bin/check-items.ts`, check `items` in `.system/checks.yaml` | the repository check of hand edits (schema, cycles, Anchors) | the Host checks on write and on read (`status` problems); the repository check refuses any change under `.system/items/` during the move, then is deleted |
| `packages/verifiers/src/plan-items.ts`, `packages/workflows/plan.yaml` | admission requires the base to track `.system/items/`; the Worker reads existing Items in its worktree | admission drops that rule; the Task gets the repository's Items as one context Artifact, since the Worker cannot see the home |
| `packages/schedule/src/carry.ts`, `candidates.ts`, `pass.ts` | text "Item … of .system/items/", the Pass reads `status.items` | text only; the Pass already reads through `status` |
| `packages/bootstrap/src/bootstrap.ts`, `bootstrap-plan.ts` | a repository is ready when it tracks `.system/items/`; the plan prints `git add .system/items/` | ready when the store has the repository's directory; the plan calls `item_new` |
| `packages/mcp/src/mcp.ts`, `packages/cli/src/*`, `host-protocol` descriptions | "commit them on `dev` before the push", "Item of .system/items/" | instructions and help text |
| 25 test files under `packages/*/tests` and `packages/testing/smoke` | fixtures commit Items into a temporary repository | fixtures write a temporary store (`SYSTEM_INSTALL` already moves `installDir`) |
| ADR-0012, ADR-0016, ADR-0020, ADR-0021, ADR-0023, ADR-0033, control-plane.md, GLOSSARY, PLAN.md, AGENTS.md, the skill `item-line`, operations docs | link to or name `.system/items/` | one sentence or link each; links into a deleted directory would fail `docs.py check` |

What does not depend on where Items are: the `item@1` schema and its committed JSON Schema (`.system/item.schema.json`
stays in the repository for editors), Item IDs and the counter (ADR-0041), state computed from Works and Claims
(ADR-0033 decision 3, ADR-0042), the Anchor rule (ADR-0029, it reads code at the tip, not the Item's own commit), the
`Item:` trailer of a Work's commit, and stored Work records, which name an Item by ID and repository.

## Decision (proposed)

1. **One Host-local store.** An Item is `~/.system/items/<repository>/<id>.yaml` (`installDir()`, so
   `SYSTEM_INSTALL` moves it). `<repository>` is the path form of `repositoryKey`: a remote URL as host and path
   (`github.com/tsuuanmi/System`), a repository with no remote as `local/<first 12 hex of the sha256 of its common
   directory>`. The file format is `item@1`, unchanged; no field names the repository, as before.
2. **The store is its own git repository.** `~/.system/items/` is a git repository of its own, through `@system/git`.
   `item.new` and `item.update` write the file and commit it there in the same call, with the operation and the
   caller in the message. History, diff, blame and revert are plain git. It has no remote unless the operator adds one;
   pushing it is the operator's own `git push`, not a System feature.
3. **A write takes effect at once.** An Item is Ready, Blocked or done as soon as `item.new` returns; no project commit,
   no push and no fetch is needed. A hand edit of a store file is allowed: the Host reads the working tree, checks it
   like any write and reports problems in `status`; `status` also names store files that are not committed.
4. **What stays checked at the integration tip.** `item.new`, `item.update` and the Task of an Item still fetch the
   integration branch and check the Anchors there; the Task's base is still that tip; the Task still carries the
   `item@1` Artifact of the file as read, so a Work's provenance names the exact Item text it ran on.
5. **Workers never see the store.** The Sandbox already hides the home. A Worker gets an Item only through its Task
   (the Artifact and the YAML in the instructions), and a Worker change can no longer edit its own or another Item.
6. **Migration over two releases (AGENTS.md N-1).**
   - Release N reads the store; for a repository with no store directory it reads `.system/items/` at the tip as
     today and says so in `status`. `system items migrate <repository>` copies the tip's Item files into the store
     and commits them; it refuses when the store already has a different file of the same ID. From then on the
     repository check refuses a change under `.system/items/`.
   - Release N+1 deletes `.system/items/` from each migrated repository in one commit, the repository fallback, the
     `items` repository check and `check-items.ts`, and fixes the docs that link the directory.
   - A Work record, Task or `item@1` Artifact stored before the move stays readable: none of them reads the
     repository's directory except `unchangedEntryTests`, which moves to the Artifact in release N.
7. **Not added.** No database, no Work ledger, no scheduler, no sync service, no new Item field. The store holds the
   same files the repository held; state is still computed from the Host's Works and Claims.

## Considered

- **The Host's Artifact store only (one `item@1` per write, a pointer per ID).** History for free and no git, but a
  hand edit needs a tool, a person cannot read or `grep` the Items, and "the current Item" becomes a new mutable index
  in the Host: close to a ledger. ADR-0033's objection holds for this one.
- **`$DSH_HOME/system`.** Already the Host's state, but it is the directory the Sandbox hides as authority and an
  operator does not edit by hand; the operator named `~/.system`, where Schedules already live.
- **Keep Items in the project but in a branch of their own (an orphan `items` branch).** No commits on `dev`, but
  still commits and pushes in the public repository, and every reader must fetch that branch.
- **A private remote repository for Items.** Possible on top of decision 2 (the operator adds a remote); making it
  required would bring network and credentials into every write.
- **Leave Items in git, batch the commits.** Fewer commits, same tracking and the same delay before an Item is Ready.

## What is lost, and how it is made up

| Lost | Made up by |
|---|---|
| History of an Item in the project's git | the store's own git history (decision 2); the Task's `item@1` Artifact for what each Work ran on |
| Review of an Item in a pull request (ChatGPT review on the PR) | `plan` already returns Items as a verified Artifact the operator reads before `item_new`; a proposal that wants review can still put the Item YAML in a docs PR's text; `item.new` through MCP needs a caller the operator runs |
| Every checkout and every machine sees the same Items through `origin/dev` | there is one Host and one store (as ADR-0040 and the proposed [ADR-0047](ADR-0047-a-machine-may-be-a-mac.md) policy 2 assume); checkouts on that machine share it by `repositoryKey`; a Machine of ADR-0040 never reads Items |
| Cloud sessions with no Host (this project's Claude Code threads) read and write Items by cloning the repository | they reach Items through System MCP in a Remote Control session, as they already must to start a Work; an operator-added private remote of the store (decision 2) would let them read it |
| A backup on GitHub | the operator's own backup of `~/.system`, or that private remote |
| The repository check of a hand edit | the Host checks every write and reads; `status` names problems and uncommitted files |
| The rule "a new key in `.system/items/` takes two releases" | still holds for `item@1`: the store is read by the previous release during the move |

## Consequences

- Writing an Item is one MCP call; it is Ready at once. Item IDs, titles and goals leave the public repository.
- A thread with no Host can no longer read open work from a clone; it needs System MCP.
- Two releases carry the move; once a repository is migrated, a change under its `.system/items/` is refused by its check.
- ADR-0033 decision 1 and its Considered entry, and ADR-0012 decision 3 as amended, are superseded in part when this
  is accepted; their tables gain one row each.
- **Items in flight.** Items i-223 and i-224 of pull request #1406 are written in the repository under the current
  rule; if #1406 merges before release N, `system items migrate` carries them like every other Item. If the move lands
  first, they are written with `item_new` instead. Nothing in them depends on where Items live.

## Open questions for the operator

1. Accept decision 2 (the store is its own git repository), or the Artifact-only alternative?
2. Should the store get a private remote now, so cloud threads can read Items, or stay local only?
3. During release N, refuse edits under `.system/items/` at once, or only after `system items migrate` has run for
   that repository?
4. DNA has Items too: migrate it in the same release, or after System's own migration has run for a week?
