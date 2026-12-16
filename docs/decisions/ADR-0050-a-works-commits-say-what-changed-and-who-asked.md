---
id: ADR-0050
type: decision
status: accepted
date: 2026-12-16
summary: "The subject of a Work's commit is the Item's ID and title read from the Task's `item@1` Artifact, not the first line of the instructions; the merge commit repeats subject and body; an opt-in Host setting makes the author the repository's configured git identity (attribution, not provenance) with System as committer; the body is a new optional, bounded Item field `summary` (two releases); the `Item:`, `Work:` and `Attempt:` trailers stay, no `Co-authored-by:` is added, and no message names `.system/items/`."
related: [ADR-0003, ADR-0016, ADR-0019, ADR-0033, ADR-0049]
---

# A Work's commits say what changed and who asked

**Accepted 2026-12-16 by the operator.** Slice 1 (decisions 1 and 2) is built; slices 2 and 3 are not. The operator asked on 2026-12-16, with Items leaving the repository
([ADR-0049](ADR-0049-items-are-kept-as-artifacts-in-the-hosts-store.md)), that the commits System makes carry the
identity of the operator's git setup instead of "System", and a message that says what the commit does. On the
first draft they chose (2026-12-16) a body taken from a field of the Item, and no `Co-authored-by:` trailer. Review R8
on pull request #1419 asked that the author be stated as attribution only, be opt-in, the body be bounded, and the
slices be split; this draft answers it.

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

## Decision

The change ships in three slices, each on its own: decisions 1 and 2 add no key and need one release; decision 3 is
off until the operator turns it on; decision 4 adds a key and takes two releases.

### Subject and merge (slice 1)

1. **The subject says what the Item is.** For a Task with an Item, the subject is `<item>: <title>` from the `item@1`
   Artifact in the Task's context, cut at 72 characters on a word. Without one, the present goal-line rule stays. No
   message names `.system/items/`. The title is published in every commit of the Item, as the Item file is today.
2. **The merge commit repeats the change's subject.** The publish Effect's merge commit is `Merge "<subject of the
   change>" into <base>`, with the change's body (decision 4) and the trailers `Work:` and `Branch:
   system/<work-uuid>`, so the branch stays findable. `Item:`, `Work:` and `Attempt:` stay on the change's commit in
   that order; no `Co-authored-by:` is added for anyone (operator, 2026-12-16). Commits already published keep their
   messages.

### Configured author, opt-in (slice 2)

3. **The author may be the configured git identity; the committer stays System.** A Host setting
   `commitAuthor` (`system`, the default, or `git-config`) in the Work plugin's Config, so in the operator's profile
   and not in any repository, turns it on. With `git-config`, the Host reads `user.name` and `user.email` with
   `git config -z --get` in the repository of the commit (a repository's own or `includeIf` setting wins over the
   global one) and sets them as `GIT_AUTHOR_*`; `GIT_COMMITTER_*` stays `System <system@localhost>`. When either key
   is unset or empty the author stays System; nothing fails for it.
   - **Attribution, not provenance.** The author is what that git config says, a mutable label on an unsigned commit.
     It is not proof of who asked for the Work or approved it, and System does not map it to the Work's
     `caller.operatorId` or to a confirmation of the Item. Who asked, which Item version and which Runtime are read
     from the records the trailers name (`Work:` → the Work record and its caller; `Attempt:` → the Runtime and
     Account; the Task → the `item@1` version). Where the two disagree, the records win; the commit is not changed.
   - **Turning it on publishes the address.** Every later commit of a public repository carries that email for good;
     setting a noreply address afterwards does not change commits already pushed. So it is off by default and the
     operator sets it once, knowingly, after choosing the address (for example GitHub's noreply address) in that
     repository's git config. `system doctor` prints the identity a commit would carry, so it can be checked first.
   - A Worker never commits as the operator: the attempt's environment keeps `IDENTITY` (ADR-0016 hides the
     operator's home from it), and the captured commit is written by the Host.

### Body from the Item (slice 3)

4. **The body is the Item's `summary`.** `item@1` gets an optional field `summary` that says, for a reader of
   `git log`, what the change does. It is the body of the Item's commits and of the merge commit, before the
   trailers, and is published with them; neither the Item's `goal` (kept out of the public repository by ADR-0049) nor
   a Worker's own text is copied there. An Item without it gets no body. The schema bounds it, and `item.new` /
   `item.update` refuse a value that breaks a bound:
   - at most 1000 characters and 10 lines; printable text and `\n` only (no other control character, no `\r`);
   - no line that git would read as a trailer: the Host runs `git interpret-trailers --parse` on the summary alone and
     refuses it when the output is not empty, so it cannot add or spoof `Item:`, `Work:`, `Attempt:` or
     `Docs-Unchanged:`; and a blank line always separates the body from System's trailers.
   Like the title, it is public: whoever writes it is told so by the field's description.
5. **`summary` takes two releases.** The `item@1` schema is strict (`additionalProperties: false`), and an Item is a
   stored record and, until ADR-0049 lands, a public file: release N reads `summary` (schema, `item.schema.json`,
   commit body), release N+1 lets `item.new` and `item.update` write it. Reverting to N-1 stops at an Item that has
   it, as the rule intends.

## Test plan

Each test fails first, then passes (AGENTS.md, Charter 12); a smoke test runs one Item Work through a real Host.

- Subject: an Item Task gives `<item>: <title>` cut at 72 on a word; a Task with no Item keeps the goal-line subject;
  no message contains `.system/items/`.
- Merge: the publish Effect's merge commit has the change's subject and body and the `Work:` and `Branch:` trailers.
- Trailers: `git log --format=%(trailers:key=Item,valueonly)` and ckt-8 read the same Items as before; the release
  report's `Docs-Unchanged:` reading is unchanged.
- Author off (default): author and committer are `System <system@localhost>` (the present
  `runtime-cli/tests/runtimes.test.ts:395` stays).
- Author on: with a repository-local identity, `%an <%ae>|%cn <%ce>` is that identity and System; with only a global
  one, the global one; with none, or an empty name or email, System for both; inside an attempt, still System.
- Summary: a valid one is the body; each bound refuses (length, lines, `\r`, a control character, a line `Work: x`,
  a line `Docs-Unchanged: a — b`); N reads an Item with `summary`, N-1 refuses it.
- Rollback: a commit written with slice 1 or 2 reads the same through the previous release (only the message and
  author differ; nothing stored changed).

## Considered

- **Everything as the operator** (author and committer): the forge would show the operator alone, and nothing on the
  commit would say a machine made it. Rejected: it claims more than happened.
- **System as author, operator as `Co-authored-by:`**: the forge lists both, but `git log`, `blame` and shortlog show
  System only, which is the present complaint.
- **An identity in `.system/repository.yaml` or the profile**: a second home for what git config already holds, and a
  new key in a public file (two releases). The git config of the repository is the standard place; the profile holds
  only the switch.
- **Author on by default**: rejected, it would publish an address the operator never chose for System's commits.

## Consequences

- Code: `capture` in `packages/attempt/src/workspace.ts` reads the title and `summary` from the Task's context;
  `packages/effects/src/github.ts` writes the new merge message; `@system/git` lets the Host give the author for a
  commit when `commitAuthor` is `git-config`; `packages/work/src/item.ts` and `.system/item.schema.json` gain
  `summary`. No new framework.
- The line `Carry out Item <id> (.system/items/<id>.yaml)` in `packages/work/src/index.ts:512` is ADR-0049's (i-224)
  to change; this record does not touch it, and once decision 1 lands the subject no longer depends on it.
- Off by default, nothing about the author changes. Turned on, the configured name and email appear on every later
  published System commit of that repository and cannot be taken back from commits already pushed.
