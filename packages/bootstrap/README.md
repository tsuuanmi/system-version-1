---
description: "`system bootstrap check|plan`: whether a repository is ready for System, read from git, and from the Host's store for a repository that has a config there; read it to run or change those two commands."
kind: "package-reference"
---

# @system/bootstrap

## Summary

`system bootstrap check|plan` (commands in the [cli README](../cli/README.md#commands)): whether a repository is ready
for System. The CLI reads git and asks the Host for the stored config when checking a repository. These commands
write nothing to the repository; the operator reviews the draft and stores the config with `system repo add`.

## Table of Contents

- [Use this package](#use-this-package)
- [Understand the implementation](#understand-the-implementation)
- [Further Exploration](#further-exploration)
- [Model Experience](#model-experience)
- [Known Limitations and Deferred Work](#known-limitations-and-deferred-work)

-----

<a id="use-this-package"></a>
## Use this package

The importer is `@system/cli` (`lib/client.js` runs `bootstrapMain(args, out)`; `bootstrap` is imported only when
`system bootstrap` runs). The package has no row in [`cordis.patch.yml`](../bundle/cordis.patch.yml).

### Commands

- `system bootstrap check [--repo path]` (`bootstrapCheck`, `formatBootstrap`; `--repo` defaults to `.`): one line per
  item, `<item>: ok` or `<item>: fail: <reason>`; exit 1 if any item fails. It writes nothing to the working tree.
  The items, in order:
  - `origin`: the repository's remote (`origin`, or the `remote` of the stored config) exists, on any git host (ADR-0043);
  - `dev`: the configured integration branch exists, remote first, then local (defaults: `origin/dev`, then `dev`);
  - `checks`: the repository has a config in the Host's store (asked of the Host; with no Host or no row it prints `system repo add` with the repository path quoted as needed);
  - `guard`: at least one non-setup check has no `paths` or includes a positive pattern beyond `docs/**` and Markdown files (`.md` at any depth).
    Exclusions do not select files. This is a readiness check, not proof that every change will run a check;
  - `docs`: when the branch has `scripts/docs.py` (or, N-1, `tools/docs.py`), its `check` runs in a temporary
    worktree of that branch; a repository with neither passes.
- `system bootstrap plan [--repo path]` (`bootstrapPlan`): prints, as four sections, the file plan of
  `scripts/bootstrap_docs.py --plan` of the running release, the `check` lines, a draft of the checks and the
  commands the human runs. The checks and commands use the same Host config when available: the commands name its branches
  and remote and suggest `system repo config show`. Without a config they use the defaults and suggest `system repo add` and `system approve --config`. Items are in the Host's store (ADR-0049), so bootstrap neither requires nor reads `.system/items/`.
  It writes no file and creates no branch or commit.

### Observable outcomes and failures

A workflow that cannot be read is listed as `not translated` without discarding checks from other files.
A job-level `uses:` call is listed once at the job; the draft does not resolve or execute the referenced workflow.
A draft is absent when no step could be translated or the draft fails the checks schema; `note` says why. A plain step
that only installs or sets up a tool (`cargo install`, `npm ci`, `rustup target add`, ...) is listed as
`setup, not a check: <workflow>/<job>/<step>: <command>`. Any other step that is not a plain `run:` is listed as
`not translated: <workflow>/<job>/<step>: <why>`: every step in a job with a matrix, services or `if`, a `uses:` step, a step with
secrets, a `${{ }}` expression, or `if`, `env`, `working-directory` or `shell`. The draft cannot preserve a workflow's
or job's `env` or its `defaults.run` settings (`working-directory`, `shell`), so steps inheriting them are listed too.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

### Source map

| File | Role |
|---|---|
| [`src/bootstrap.ts`](src/bootstrap.ts) | `bootstrapCheck` (Item bs-2): the checks over a repository's git (its `checks` and `guard` items read the config in the Host's store when the CLI finds one there, ADR-0052); `formatBootstrap`; `bootstrapMain`, the commander program of `bootstrap check` and `bootstrap plan`. The one thing it runs is the repository's `docs.py check` in a temporary worktree of `dev` |
| [`src/bootstrap-plan.ts`](src/bootstrap-plan.ts) | `bootstrapPlan` (Item bs-3): reuses `bootstrapCheck` and `scripts/bootstrap_docs.py --plan` of the running release; runs nothing else of the target |
| [`src/index.ts`](src/index.ts) | Re-exports `bootstrap.ts` only; `bootstrap-plan.ts` is loaded when `plan` runs |

### Tests

Tests: [tests](tests) ([tests README](tests/README.md)). The commands through a real Host are the smoke tests
`packages/testing/smoke/bootstrap-check.test.ts` and `bootstrap-plan-cmd.test.ts`.

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [`@system/cli`](../cli/README.md#commands) — the command table.
- [`@system/mcp`](../mcp/README.md) — its instructions tell a session how to bootstrap a new repository.
- [PLAN.md](../../PLAN.md) — the BS milestone: bootstrap is read-only first, the operator reviews the draft checks before storing them.

-----

<a id="model-experience"></a>
## Model Experience

Indirect consumer: nothing directly; [`@system/mcp`](../mcp/README.md)'s instructions tell a session to run `system bootstrap plan` and `check`.

-----

<a id="known-limitations-and-deferred-work"></a>
## Known Limitations and Deferred Work

- **No `apply`** — bootstrap is read-only; `apply` waits (PLAN.md).
- **`tools/docs.py` fallback** — the docs check looks for `scripts/docs.py` and, N-1, `tools/docs.py`; the comment in
  `bootstrap.ts` says when to remove the fallback.
