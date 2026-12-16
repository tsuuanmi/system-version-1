---
id: ADR-0050
type: decision
status: proposed
date: 2026-12-16
summary: "A Work's commits name the operator from the repository's own git config as author and keep System as committer, so the forge shows who asked and that a machine made the commit; the subject is the Item's ID and title read from the Task's `item@1` Artifact, not the first line of the instructions; the merge commit repeats that subject; the `Item:`, `Work:` and `Attempt:` trailers stay and name no path under `.system/items/`."
related: [ADR-0003, ADR-0016, ADR-0019, ADR-0033, ADR-0049]
---

# A Work's commits say what changed and who asked

**Proposed 2026-12-16; not accepted, not built.** The operator asked on 2026-12-16, with Items leaving the repository
([ADR-0049](ADR-0049-items-are-kept-as-artifacts-in-the-hosts-store.md)), that the commits System makes carry the
identity of the operator's git setup instead of "System", and a message that says what the commit does.

## Context

- Every commit System makes is by `System <system@localhost>`, as author and committer: `IDENTITY` in
  `packages/git/src/index.ts:17-22` is put into the environment of every git call (`environment`, line 81) and of a CLI
  Worker's attempt (`packages/runtime-cli/src/runtimes.ts:65`). Nothing reads the author back (no `%an`/`%ae` outside
  tests; `releases.ts` reads the `Released-By` trailer because the author cannot tell callers apart).
- The subject of an attempt's commit is `<item>: <goal line>` (`packages/attempt/src/workspace.ts:208-222`), where the
  goal line is the first line after a `## Goal` heading, else the first non-empty line of the Task's instructions. The
  instructions of an Item's Task begin `Carry out Item <id> (.system/items/<id>.yaml):`
  (`packages/work/src/index.ts:512`), so every Item commit on `dev` reads `i-23: Carry out Item i-23
  (.system/items/i-23.yaml)`: the Item ID twice, a path ADR-0049 removes, and nothing about the change.
- The Task already holds the Item's `item@1` Artifact in its `context` (ADR-0033 decision 6;
  `packages/work/src/index.ts:550`), and `item@1` has a `title`. ADR-0049 keeps that Artifact in the Task.
- When the base moved, the publish Effect writes its own merge commit `Merge system/<work-uuid> into dev`
  (`packages/effects/src/github.ts:506`): a branch name that says nothing to a reader of `git log`.
- `ckt-8` (`packages/work/src/git.ts:88`) and the release report read the `Item:` trailer; ADR-0019 reads
  `Docs-Unchanged:` trailers. Trailers are git's own structured field (`git interpret-trailers`, `%(trailers)`).
- System signs nothing (`commit.gpgsign=false`, `git/src/index.ts:15`): an author on a System commit is a label, not
  proof. The repository is public.

## Decision (proposed)

1. **Author is the operator, committer is System.** For a commit it makes in a repository, the Host reads
   `user.name` and `user.email` with `git config -z --get` in that repository (so a repository's own or `includeIf`
   setting wins over the global one) and sets them as `GIT_AUTHOR_*`. `GIT_COMMITTER_*` stays `System
   <system@localhost>`. When either key is unset the author stays System too. git's own split is followed: the author
   is who the change is for and answers for it, the committer is who wrote the commit object. A forge shows "<operator>
   authored and System committed", so a reader sees both that the operator asked and that a machine made it. The
   attempt's own environment keeps `IDENTITY`: a Worker never commits as the operator (ADR-0016 hides the operator's
   home from it anyway), and the captured commit is written by the Host.
2. **The subject says what the Item is.** For a Task with an Item, the subject is `<item>: <title>` from the `item@1`
   Artifact in the Task's context, cut at 72 characters on a word. Without one, the present goal-line rule stays. No
   message names `.system/items/`.
3. **The merge commit repeats the change's subject.** The publish Effect's merge commit is `Merge "<subject of the
   change>" into <base>` with the trailers `Work:` and `Branch: system/<work-uuid>`, so the branch stays findable.
4. **Trailers stay.** `Item:`, `Work:` and `Attempt:` stay in that order; they are what provenance reads. Nothing new is
   stored, so no stored record or public file gets a new key (no two-release rule applies). The commits of a Work
   already published keep their messages.

### Not decided here

- A body written from the change itself (a summary by the Worker, or a list of what the diff touches). A Worker's
  summary is model text in a commit System signs for by committing; it could come later as an optional output slot of
  a Workflow. The Item's goal is not copied into the body: ADR-0049 takes Items out of the public repository, and the
  body would publish them again.
- A `Co-authored-by:` trailer for the Runtime that wrote the change (for example Claude or Codex). The Attempt record
  already names it; a trailer would show it on the forge.

## Considered

- **Everything as the operator** (author and committer): the forge would show the operator alone, and nothing on the
  commit would say a machine made it. Rejected: it claims more than happened.
- **System as author, operator as `Co-authored-by:`**: the forge lists both, but `git log`, `blame` and shortlog show
  System only, which is the present complaint.
- **An identity in `.system/repository.yaml` or the profile**: a second home for what git config already holds, and a
  new key in a public file (two releases). The git config of the repository is the standard place.

## Consequences

- Code: `@system/git` lets a caller give the author for a commit; `capture` in `packages/attempt/src/workspace.ts`
  reads the title from the Task's context; `packages/effects/src/github.ts` writes the new merge message. Tests that
  assert `System <system@localhost>` as author (`packages/runtime-cli/tests/runtimes.test.ts:395`) change to assert the
  split.
- The line `Carry out Item <id> (.system/items/<id>.yaml)` in `packages/work/src/index.ts:512` is ADR-0049's (i-224)
  to change; this record does not touch it, and once 2 lands the subject no longer depends on it.
- The operator's name and email appear on every published System commit of a public repository, as on the operator's
  own commits; an operator who wants otherwise sets a noreply address in that repository's git config.
