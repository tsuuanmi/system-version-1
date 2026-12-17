---
id: ADR-0052
type: decision
status: accepted
date: 2026-12-16
summary: "A repository System works on needs no `.system/` directory: its checks, gate paths and branch settings move into the Host's store as one versioned `repo-config@1` Artifact per repository (one row names the current version, as ADR-0049 keeps Items); admission pins the checks from that Artifact instead of a file at the base commit; a change of the checks is an operator command with an operator Approval, not a gated commit; the Worker reads its pinned checks from its Task; the move takes two releases and the repository files are imported once, then ignored."
related: [ADR-0049, ADR-0014, ADR-0016, ADR-0027, ADR-0029, ADR-0033, ADR-0043, RES-0057]
---

# A repository needs no `.system` directory

**Accepted 2026-12-16 by the operator, with Q1 (a) and Q2 as proposed.** See [Host commands](../architecture/host.md#commands) for the current path; decision 9 separates the transition from final removal. The operator asked on 2026-12-16 to remove entirely the logic
that requires a repository to have `.system/`. Items already left it ([ADR-0049](ADR-0049-items-are-kept-as-artifacts-in-the-hosts-store.md);
System and DNA migrated on 2026-12-16; Item i-227 deletes `.system/items/`). The first real repository without one is
`mtdna_raw` on Bitbucket ([ADR-0043](ADR-0043-publishing-needs-no-forge.md)). This record lists what still reads
`.system/`, where each thing goes, and the order.

## Context

What reads `.system/` on `origin/dev` at `85a687d` (code under `packages/`, `scripts/`, `.github/`, outside tests):

| File | Required? | Read by | Purpose |
|---|---|---|---|
| `.system/items/` | no longer for a migrated repository | `gate.ts` fallback, `check-items.ts`, docs | Items. **Item i-227** deletes the directory and its check; a later Item deletes the fallback (ADR-0049 decision 7). Not in this record. |
| `.system/item.schema.json` | no | `bin/item-schema.ts`, `check-items.ts`, `plan.yaml` | JSON Schema of `item@1` for editors; i-227 keeps it. |
| `.system/repository.yaml` | no (defaults) | `repository.ts` (`repositoryConfig`, at `HEAD`), `repo-identity.ts`, `tip-anchors.ts`, `index.ts`, `bootstrap.ts`, `remote-url.ts`, `upgrade-rehearsal.mjs` | `integrationBranch`, `releaseBranch`, `batchPrefix`, `remote`, `entryTests`, `claimIdleDays` |
| `.system/checks.yaml` | **yes**: `pinChecks` (`verifiers/src/checks.ts`) throws "no .system/checks.yaml at commit", and `system bootstrap check` fails its `checks` and `guard` items | `checks-file.ts` (format), `checks.ts` (pinning at the base, the `chkparse-1` rule), `effects/src/gates.ts` (`gates:`), `attempt-setup.ts` (setup checks), `install-check.ts`, `check-reuse.ts`, `late-checks.ts` (ADR-0014), `cli/src/preflight.ts` (ADR-0027 decision 4, no Host), `runtime-cli/src/prompt.ts` (prompt line), `workflows/maintain.yaml`, `prompts/implement.md`, `install/bin/update.mjs` and `upgrade-rehearsal.mjs` (System's own release: `afterInstall`), `bootstrap/draft-checks.ts` (drafts the file) | the criteria of every verify step, the gate paths, the setup checks, the Preflight, the checks after an install |

So the one hard requirement left is `.system/checks.yaml`. Three things about it matter here:

- **Criteria come from a reviewed place the Work cannot change.** They are pinned from the base commit at admission,
  so a Work that edits the file is checked by the old one; an edit of it is a gate path that waits for the operator's
  `system approve` (RES-0057 section 3.5). Today that review is a commit on the integration branch.
- **They move with the code.** A change that adds `pnpm test:new` and the check that runs it is one commit.
- **A Worker reads them in its worktree**: the prompt line and the Preflight need the file in the checkout, since the
  Sandbox hides the Host and its store (ADR-0016).

## Decision

### Where each thing goes

1. **One `repo-config@1` Artifact per version, one row per repository.** A new Artifact kind `repo-config@1` holds, in
   one strict schema, what `.system/repository.yaml` and `.system/checks.yaml` hold today (branch settings,
   `entryTests`, `claimIdleDays`, `parallel`, `gates`, `checks`, `afterInstall`); the formats keep their keys and
   their parsers (`checks-file.ts`, `repository.ts`), only their source changes. A table `repo_config` in the
   `system_work` domain, keyed by `repositoryKey`, holds `{ artifact, versions[] }` like the `items` table (ADR-0049
   decisions 2 and 3). Standards considered: git config and `.gitattributes` (per clone, not reviewed), GitHub's
   rulesets and required checks (one forge only, ADR-0043), Orca's `orca.yaml` (a file in the repository, which is
   what is being removed).
2. **The key does not depend on the config.** `repositoryKey` reads `remote` from `.system/repository.yaml` today. It
   becomes the URL of `origin`, else the git common directory; `remote` stays a setting used to fetch and push. A
   repository whose remote is not `origin` keeps the key it has (its common directory), so no stored row moves.
3. **Admission pins checks from the Artifact.** `pinChecks` reads the repository's current `repo-config@1` and pins a
   `checks@1` whose `source` names that Artifact ID instead of `{ commit, path }`. A `checks@1` pinned from a file
   before this stays readable (stored records). A Work can no longer change its own criteria: there is nothing in the
   tree to change. The `chkparse-1` rule (a change must leave a readable checks file) goes with the file.
4. **Gate paths are pinned the same way**, from the `gates` of the version pinned at admission.
5. **A change of the config is an operator command with an Approval.** `system repo config show|edit|set <file>` and
   the MCP tools `repo_config_show` / `repo_config_update` (with `base`, compare-and-set as ADR-0049 decision 6a)
   store a new version. A version that changes `checks`, `gates` or `afterInstall` takes effect only after the
   operator's `system approve` of it (the same human step the gate path asks for today); branch settings and
   `claimIdleDays` take effect at once. `status` shows a version that waits for Approval.
6. **The Worker gets the checks from its Task.** The pinned `checks@1` is written beside the Attempt's worktree, as
   the Task's other context Artifacts are; the prompt line and `system checks preflight` read it from there
   (`SYSTEM_CHECKS` names the file) instead of from the checkout. Preflight outside an Attempt asks the Host.
7. **A new repository is added, not committed into.** `system repo add <path>` (and `repo_add` over MCP) drafts the
   config the way `system bootstrap plan` drafts a checks file today (from the repository's CI workflows, ADR-0043:
   any git host), shows it, and stores it on the operator's confirmation. `system bootstrap check` reads the store;
   its `checks` and `guard` items keep their rules. Admission of a Task for a repository with no row is refused with
   a typed error that names `system repo add`.
8. **`item.schema.json` leaves the repository.** It is generated into `packages/work/schema/` and printed by
   `system items schema`; `plan.yaml` gets it as a context Artifact like the Items (ADR-0049).

### The order

9. **Two releases (AGENTS.md N-1, as ADR-0049 decision 7).**
   - Release N: decisions 1 to 8; `system repo import <path>` stores the repository's two files from the integration
     tip as the first version (Approved by the importing operator) and writes the row last. A repository with a row is
     read from the store only, and `status` notes a file in `.system/` that differs from it (ignored, never
     imported again); a repository without a row reads its files as today. System, DNA and `mtdna_raw` are added in
     release N (the first two by import, the last by `repo add`).
   - Release N+1: deletes `.system/checks.yaml`, `.system/repository.yaml` and `.system/item.schema.json` from System
     (and DNA), the file fallback, the `chkparse-1` rule, the `checks.yaml` parts of `bootstrap`, and fixes the docs
     (AGENTS.md "Required verification", `mcp.ts` onboarding, operations docs).
   - Stored Work records, `checks@1` and `item@1` Artifacts stay readable.

## Settled by the operator (2026-12-16)

- **Q1. System's own release checks.** `install/bin/update.mjs` and `upgrade-rehearsal.mjs` read `.system/checks.yaml`
  from the release commit to run `afterInstall` and the event `release`. They ask the running Host for System's
  `repo-config@1`; a first install, with no store, runs only `pnpm check`. Rejected: a product file
  `packages/install/release-checks.yaml`, which would duplicate part of the list.
- **Q2. Approval of a checks change.** A version that changes `checks`, `gates` or `afterInstall` takes effect after
  the operator's `system approve` at a terminal (decision 5); a `confirmation@1` through MCP is not enough.

## Considered

- **Keep `.system/checks.yaml`, make it optional with defaults.** There is no safe default for criteria: a repository
  with no checks would pass every change (the `guard` rule exists for that). The operator asked for no `.system/`.
- **Move the files to another path in the repository (`system.yaml` at the root).** Still a required file in the
  user's repository; it only renames the requirement.
- **Keep the checks in the repository, move only `repository.yaml`.** Leaves the one hard requirement.
- **Gain and loss.** Lost: a new check and the code it runs land in one commit, and the checks are reviewed in a pull
  request. Made up: the operator's Approval of each checks version replaces the gated commit, and a Work that needs a
  new check says so in its result for the operator to add. Gained: a Worker can no longer touch its criteria at all,
  any repository (Bitbucket, GitLab, a repository the operator does not own) works without a commit, and System no
  longer writes its configuration into the user's history.

## Consequences

- About 40 source files and their tests change over two releases; the fixtures that commit a `.system/checks.yaml`
  into a scratch repository (`testing/support/publish.ts`, `verifiers/tests/support.ts`, ...) call `repo add` on a
  test Host instead.
- Item i-227 is not changed; this record starts after it.
