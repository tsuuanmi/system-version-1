---
id: ADR-0050
type: decision
status: proposed
date: 2026-12-16
summary: "A Work's commits name the operator from the repository's own git config as author and keep System as committer, so the forge shows who asked and that a machine made the commit; the subject is the Item's ID and title read from the Task's `item@1` Artifact, not the first line of the instructions; the body is a new optional Item field `summary` (two releases); the merge commit repeats subject and body; the `Item:`, `Work:` and `Attempt:` trailers stay, no `Co-authored-by:` is added, and no message names `.system/items/`."
related: [ADR-0003, ADR-0016, ADR-0019, ADR-0033, ADR-0049]
---

# A Work's commits say what changed and who asked

**Proposed 2026-12-16; not accepted, not built.** The operator asked on 2026-12-16, with Items leaving the repository
([ADR-0049](ADR-0049-items-are-kept-as-artifacts-in-the-hosts-store.md)), that the commits System makes carry the
identity of the operator's git setup instead of "System", and a message that says what the commit does. On the
first draft they chose (2026-12-16) a body taken from a field of the Item, and no `Co-authored-by:` trailer.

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
   change>" into <base>`, with the change's body (decision 4) and the trailers `Work:` and `Branch:
   system/<work-uuid>`, so the branch stays findable.
4. **The body is the Item's `summary`.** `item@1` gets an optional field `summary`: a few lines, written by whoever
   writes the Item, that say what the change does for a reader of `git log`. It is the body of the Item's commits and
   of the merge commit, as written, before the trailers. It is published with every commit, so it holds nothing that
   should stay in the store (ADR-0049 keeps the goal there). An Item without it gets no body, as today. Neither the
   Item's `goal` nor a Worker's own text is copied into the body: the goal is long and is kept out of the public
   repository by ADR-0049, and a Worker's text would be model output published under System's name unreviewed.
5. **Trailers stay, none is added.** `Item:`, `Work:` and `Attempt:` stay in that order; they are what provenance
   reads. No `Co-authored-by:` is added for the operator or for the Runtime (operator, 2026-12-16): the author shows the
   operator, and the Attempt record names the Runtime. The commits of a Work already published keep their messages.
6. **`summary` takes two releases.** The `item@1` schema is strict (`additionalProperties: false`), and an Item is a
   stored record and, until ADR-0049 lands, a public file: release N reads `summary` (schema, `item.schema.json`,
   commit body), release N+1 lets `item.new` and `item.update` write it. Decisions 1 to 3 add no key and ship in one
   release.

## Considered

- **Everything as the operator** (author and committer): the forge would show the operator alone, and nothing on the
  commit would say a machine made it. Rejected: it claims more than happened.
- **System as author, operator as `Co-authored-by:`**: the forge lists both, but `git log`, `blame` and shortlog show
  System only, which is the present complaint.
- **An identity in `.system/repository.yaml` or the profile**: a second home for what git config already holds, and a
  new key in a public file (two releases). The git config of the repository is the standard place.

## Consequences

- Code: `@system/git` lets a caller give the author for a commit; `capture` in `packages/attempt/src/workspace.ts`
  reads the title and `summary` from the Task's context; `packages/work/src/item.ts` and `.system/item.schema.json`
  gain `summary`; `packages/effects/src/github.ts` writes the new merge message. Tests that
  assert `System <system@localhost>` as author (`packages/runtime-cli/tests/runtimes.test.ts:395`) change to assert the
  split.
- The line `Carry out Item <id> (.system/items/<id>.yaml)` in `packages/work/src/index.ts:512` is ADR-0049's (i-224)
  to change; this record does not touch it, and once 2 lands the subject no longer depends on it.
- The operator's name and email appear on every published System commit of a public repository, as on the operator's
  own commits; an operator who wants otherwise sets a noreply address in that repository's git config.
