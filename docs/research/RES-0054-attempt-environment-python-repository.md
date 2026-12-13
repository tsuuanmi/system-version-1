---
id: RES-0054
type: research
status: active
date: 2026-12-12
summary: Two Works on a Python repository each lost a whole 120-minute Attempt to a dependency install that could not finish; measured cause (an Attempt gets no usable package cache, only pnpm repositories get a prepared workspace) and three options.
related: [RES-0048, RES-0050]
---

# Research: an Attempt on a Python repository cannot build its environment (2026-12-12)

**Research as of 2026-12-12; evidence for a decision, not the decision.** Written by the calling session from the stored
record of two Works and from two commands it ran. Code Anchors are of `dev` at `a1086c1c`.

## What happened

Two `develop` Works on a `uv` repository adopted that day (its Items `i-3` and `i-5`), both dispatched at 04:01 UTC, ended
`attempt exceeded its time limit of 120 minutes` (failure `{"kind":"timeout"}`, class `slow-host`). The stored log of the first
(`sha256:7e74ec5581b5c9489786fe23703544541053a5c38b69c2f846ec28e00d62cf42`) holds 21 Bash calls. From minute 2 to minute 120 the
Worker ran the repository's own install command (`uv sync --frozen --extra empop`) thirteen times; the first was cut at two minutes and each of the other twelve
at about ten minutes (`timeout 590`) while it downloaded the same wheels again (among them `torch` 529 MiB, `nvidia-cudnn-cu13`
528 MiB, `nvidia-cublas` 404 MiB). The test the Item names ran once, at minute 119.8. The Worker's output kept growing, so the
stall window (60 minutes) never applied; the wall-clock backstop of the profile ended it.

The same install as a required check takes 3 s (the repository's `.system/checks.yaml` says so, and names why: the Host's
`checkEnv` points `UV_CACHE_DIR` at a shared cache, which `checkWritable` makes writable for a check).

## Cause, measured

- An Attempt gets no package cache. The operator's `attemptData` is the only way to give an Attempt a path, and it is
  read-only: `packages/attempt/src/sandbox.ts`: "a value that is an existing absolute path is bound read-only, never writable".
- `uv` refuses a read-only cache. In a `bwrap` sandbox with the lock file of that repository and the shared cache bound
  read-only, `uv sync --frozen --offline` exits 2 at once: `Failed to initialize cache ... Read-only file system`. With the
  cache bound writable the same command takes 3.2 s and the environment holds `pytest`.
- A prepared environment needs no cache. With that `.venv` in place and an empty private cache, `uv run python -c 'import
  numpy, pytest'` takes 0.4 s offline.
- Only a pnpm repository gets a prepared workspace. `packages/attempt/src/dependencies.ts`: "A cache keyed by the hash of the
  base's `pnpm-lock.yaml` is filled once, outside the Sandbox, by `pnpm install --frozen-lockfile`". The lock file name and
  the install command are constants of the engine; a repository of another toolchain gets a bare worktree.

## How often, measured

From the stored logs of every `implement` Attempt on the two Python repositories this Host serves (95 Attempts, read on
2026-12-12; an install command is one that holds `uv sync`, `uv pip` or `pip install`):

| Repository | Attempts | Ran an install 3 times or more | Named `pytest` | Median | Longest | Total |
| --- | --- | --- | --- | --- | --- | --- |
| adopted 2026-12-12 (heavy lock file) | 12 | 8 | 11 | 73.5 min | 120.1 min | 12.0 h |
| the other | 83 | 0 | 3 | 4.7 min | 26.8 min | 9.6 h |

On the first, the eight Attempts spent most of their time on the install and two never finished it; one that succeeded
after 102 minutes got there by leaving the GPU packages out of the install. The second repository does not show the problem: 63 of its 83 Attempts ran Python through `uv run`, `unittest` or a
script of the repository (only 3 named `pytest`), with no repeated install; its lock file is small enough for an install
from an empty cache to finish. So the cost depends on the size of the lock file, not on Python as such.

Not measured: whether the environment (5.9 GiB here) is linked or copied when the Attempt directory is on another file
system than the cache.

## Options

1. **The Host prepares the Attempt's worktree with the repository's own `setup` checks** (the checks marked `setup: true`
   in the pinned `.system/checks.yaml`, run as a check is run, with `checkEnv` and `checkWritable`), before the Worker starts.
   The Worker gets the environment and never the cache, so its authority does not grow. The install command lives in the
   repository's config, as Work-first and Cross-domain ask, and `dependencies.ts` could later become one case of it. Cost:
   a new step of `prepare`, its failure class, and what a Worker does when it changes the lock file.
2. **A writable entry in `attemptData`**, as `checkWritable` is for a check. Smallest change. A Worker could then write a
   cache every Work and every check reads: the note on `checkWritable` ("must hold no program the Host runs") would have to
   hold for a Worker too, and a poisoned cache entry reaches the checks. Not recommended.
3. **Tell the Worker** in the Task that the environment is absent and the checks will run the tests. No code; the Worker
   cannot see a test go red first, which the `develop` Workflow asks for.

Standard considered: Dev Containers `postCreateCommand` and GitHub Actions' setup steps both keep the install command in
the repository and run it before the agent or job starts; option 1 is that shape with a file System already reads.

## Also seen

`summary.toolSeconds` of that Attempt is 68130 s for an Attempt of 7200 s; the range report's `toolSecondsPerSecond` reads
it. Not investigated.
