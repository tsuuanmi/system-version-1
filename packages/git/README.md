---
description: "The only place System runs git: a safe git call, detached worktrees and exact capture, for anyone who
touches a repository from System code."
kind: "package-reference"
---

# @system/git

## Summary

`@system/git` is a library (ADR-0017 decision 2), not a Cordis plugin: it has no `apply`, no `Config` and no row in the
bundle. [work](../work/README.md), [agents](../runtime-cli/README.md), [cli](../cli/README.md),
[effects](../effects/README.md) and [verifiers](../verifiers/README.md) import it. Snapshotting a ref, pinning a commit
and the fetch checks stay in [work](../work/src/git.ts): they use its kinds and errors.

## Table of Contents

- [Use this package](#use-this-package)
- [Understand the implementation](#understand-the-implementation)
- [Further Exploration](#further-exploration)
- [Model Experience](#model-experience)
- [Known Limitations and Deferred Work](#known-limitations-and-deferred-work)

-----

<a id="use-this-package"></a>
## Use this package

Import `git`, `gitSync` and the helpers below from `@system/git`. Every git call of System goes through `git` and
`gitSync`, and none runs `git` itself.

### The call

- `git(dir, args, env?, options?)` runs git with no hooks, no signing and no prompt, and a
  minimal environment (`PATH` and `HOME` of the caller, else `/usr/bin:/bin` and `/`); a failure is a
  `GitError` that names the command and directory in its message (for humans: read its `exitCode`,
  `stdout` and `stderr` instead). `gitSync` is the same call, blocking, for a synchronous interface.
  An empty working directory is rejected before running git. Use `.` to select the current directory explicitly.
  (The plain `.mjs` files of `packages/install/bin` run before anything is built and keep their own calls.)
- A call has no wall-clock bound: a call that makes progress is never killed. A transfer that stalls is
  stopped by git (`GIT_HTTP_LOW_SPEED_LIMIT` 1000 B/s for `GIT_HTTP_LOW_SPEED_TIME` 60 s) and by ssh
  (`GIT_SSH_COMMAND` with `ServerAliveInterval=15 ServerAliveCountMax=4`); the caller's `env` wins,
  and a caller's `GIT_SSH` or `GIT_SSH_COMMAND` is left as it is. `options.timeoutMs` is an optional
  backstop for a caller that wants one; `options.maxBuffer` sets an optional output limit in bytes and
  `options.input` is written to git's standard input. Without input, git receives EOF immediately.
- The commit identity is the product's own: `System <system@localhost>` as author and committer, whatever
  the repository or the user configures.
- Hardening of that environment (as DSH's own git runners do): `GIT_OPTIONAL_LOCKS=0`, `GIT_NO_LAZY_FETCH=1`,
  `GIT_LFS_SKIP_SMUDGE=1`, `GIT_TERMINAL_PROMPT=0`. It is built from nothing, so no repository selector of the caller's
  process (`GIT_DIR`, `GIT_WORK_TREE`, `GIT_INDEX_FILE`, `GIT_CONFIG*`...) reaches git; only an explicit `env` argument
  sets one.

### Reads

Reads that tell "absent" from a failure by git's own exit status, never by message text (anything else is a `GitError`):

- `readAt(repo, rev, path)` is the file's content, or `undefined` when the path or rev does not exist
  (`rev-parse --verify --quiet rev:path` exits 1, a real failure 128). An empty revision counts as missing,
  never as a request to read the staging area. Directories and submodules are not files and return
  `undefined`, even when a submodule commit is absent locally;
- `readManyAt(repo, rev, paths)` is `readAt` for many paths with one process (`cat-file --batch`), one result per path;
  paths containing LF or ending in CR use individual reads to preserve the exact filename. As with `readAt`,
  an embedded NUL in a revision or path rejects the read instead of selecting a shorter name;
- `resolve(repo, rev, kind?)` is the full id of a `commit` (default) or `tree`, `undefined` on exit 1;
- `listTree(repo, rev)` lists every file (`ls-tree -r -z`);
- `listRefs(repo, prefix?)` lists refs under `prefix` (or all refs) as `{ ref, oid }[]` (`for-each-ref`);
- `toplevel(path)` is the repository top, realpath'd with trailing whitespace in the directory name preserved;
- `isAncestor(repo, a, b)` is exit 0 true, 1 false.

`readAtSync` and `toplevelSync` are the blocking forms for synchronous callers (the Host).

### Worktrees and capture

- `addWorktree` checks a commit out, detached, into a new worktree, locked (`git worktree add --detach --lock`): a `git worktree prune` run where the worktree's directory is not visible would otherwise drop its registration, and git never prunes a locked worktree. `removeWorktree` removes the worktree and its registration, locked or not and its directory present or not, and never runs a repository-wide `git worktree prune`: from a Sandbox that hides other worktrees, that would drop theirs. Cleanup is best-effort and never falls back to deleting an unregistered directory.
- `captureTree` records a worktree as one commit on a base. Files tracked at HEAD or staged in the worktree
  keep their current working copies even if an ignore rule matches them; ignored untracked files are excluded.
  An unchanged worktree is the base itself, unless the attempt committed `Docs-Unchanged:` trailers, which a new commit
  of the same tree keeps. A worktree with `MERGE_HEAD` (`git merge --no-commit --no-ff`, the integration Work of a Batch branch)
  is recorded as a merge commit, with the base first and every commit named by `MERGE_HEAD` in order,
  so all merged branches remain ancestors of it.
  A branch or tag named `MERGE_HEAD` does not itself put a worktree into a merge.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

### Source map

The whole library is [`src/index.ts`](src/index.ts).

### Tests

[tests](tests/README.md) run `git` against temporary repositories.

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [ADR-0017](../../docs/decisions/ADR-0017-plugin-boundaries-follow-dsh-seams.md) - why this is a library, not a plugin.
- [`@system/work`](../work/README.md) - snapshotting a ref, pinning a commit and the fetch checks
  ([src/git.ts](../work/src/git.ts)).
- [`@system/attempt`](../attempt/README.md) - uses the worktree and capture for an attempt's workspace.
- [source notes](src/README.md).

-----

<a id="model-experience"></a>
## Model Experience

Indirect consumer: nothing directly; [@system/mcp](../mcp/README.md) owns what a session sees.

-----

<a id="known-limitations-and-deferred-work"></a>
## Known Limitations and Deferred Work

- **Plain scripts keep their own git calls** — the `.mjs` files of `packages/install/bin` run before anything is built.
- **No wall-clock bound by default** — only a stalled transfer is stopped; a caller wants `options.timeoutMs` for a
  backstop.
