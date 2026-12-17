---
name: lean-change
description: >
  The smallest change that completely solves the task: reuse what exists, add nothing nobody asked for, cut nothing
  that keeps it correct. Use when implementing, fixing or refactoring code, when choosing between new code, an
  existing helper, the standard library or a dependency, and when checking a diff (your own or one under review)
  for code that need not exist. Also when the user asks for the simplest solution or YAGNI, or complains about
  over-engineering.
license: MIT, adapted from Ponytail (see LICENSE)
---

# Lean change

Economical with code, never with correctness. This adds to the repository's own rules (its `AGENTS.md` or `CLAUDE.md`, its decision records, a Workflow's instructions) and to `craft:test` and `craft:verify`; where they say more, they win. Smaller is never a reason to skip a test or a check they ask for.

## Before you write

Read the task and the code it touches. List every place the change must reach: callers, tests, fixtures, config, exports, the docs that state the behaviour. That is scope; features nobody asked for are not. Check what the change could break for its users: data it could destroy or expose, callers that stop working.

## Take the first option that fully works

1. Does it need to exist? Leave out options and flexibility nobody asked for, and name them in one line.
2. Is it already in this codebase (a helper, a module, a pattern)? Use it the way the surrounding code does.
3. Does the standard library or the platform do it? Use that, unless the project has its own.
4. Does an installed dependency do it? Use it. Never add a dependency for a few lines.
5. Otherwise write the least code that works, in the structure the codebase already has.

- Finish every part the task needs, including the callers, tests and fixtures the change breaks. Lean is about the solution, not about the work.
- No abstraction, wrapper, option, config, compatibility layer or "for later" code nobody asked for. Deleting beats adding.
- The shortest diff wins only once you know everything it must touch. A line that needs decoding is not short.
- A bug is fixed once, at its root in the shared code: find every caller before you edit.
- Code you move or merge keeps its validation and error handling.
- Between options of equal size, take the one that is right on the edge cases.
- A deliberate shortcut with a known limit says so in a one-line comment: the limit, and when to change it.

Never cut: validation at a trust boundary, error handling that prevents data loss, security, accessibility, anything the user asked for.

## Checking a change

Read the diff and the code it connects to, not the diff alone. Look for code that need not exist:

- **delete**: dead code, an unused option, a speculative feature;
- **reuse**: a helper the repository already has (name its path);
- **native**: what the standard library or the platform already does, a dependency for a few lines;
- **yagni**: an abstraction with one implementation, config nobody sets, a wrapper that only passes calls through;
- **merge**: near-copies that must change together.

Each finding needs a concrete case (this input or situation gives this cost) checked against the code; no case, no finding. A shortcut whose comment names its limit is a decision, not a finding, unless that limit is already crossed. Propose the smallest fix, preferably one that deletes code.

## When you finish

Say in one or two lines what you left out on purpose, what you did not check, and any risk the reader must know.
