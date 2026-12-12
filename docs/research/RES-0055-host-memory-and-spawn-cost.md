---
id: RES-0055
type: research
status: active
date: 2026-12-12
summary: The Host holds its whole store in memory (803 MiB after 37 days, three quarters of the Artifact rows are check output tails); starting a child process costs time in proportion to that memory, measured; three options.
related: [RES-0048, RES-0054]
---

# Research: the Host's memory grows with its store, and every child process pays for it (2026-12-12)

**Research as of 2026-12-12; evidence for a decision, not the decision.** Written by the calling session from commands it
ran on the operator's machine: the store was read with `node:sqlite` opened read-only, the Host was not stopped or changed.
Code Anchors are of `dev` at `6c6a3e60`.

## Measured

The Host (release `99d7d6e6`, up for 7 hours, 2471 Works since 2026-11-05):

| What | Value |
| --- | --- |
| Resident memory of the Host's worker process | 803 MiB (742 MiB anonymous; peak 920 MiB) |
| `state.sqlite` | 190 MB on disk; 130 MiB of JSON in the Artifact table (41476 rows), 22 MiB in the Work table (2471 rows) |
| Parsing every Artifact row once (`JSON.parse`) | 2.1 s |
| `check-run` Artifacts | 20944 rows, 99.6 MiB: 74% of the Artifact table |
| inside them: `stdoutTail` | 70.7 MiB; `stderrTail` 8.6 MiB; `checkEnv` 3.5 MiB |
| Growth of the Artifact table, 2026-12-07 to 2026-12-12 | 3.2 to 9.4 MiB of JSON a day |

Why it is all in memory: the storage unit of the host framework reads every row of every table when it opens
(`dsh-storage-sqlite`, `loadAll`: `SELECT key, value FROM <table>` and `JSON.parse` of each value), and the Artifact store
answers from that copy. `packages/verifiers/src/check-run.ts`: "const TAIL = 16 * 1024" is kept for stdout and for stderr of
every check run, passed or failed, inline in the record.

What it costs. The time a Node process takes to start a child grows with its own memory (the usual explanation is the
`fork` before the `exec`; not verified here). Measured with a script that grows its own memory and then starts
`git --version` 60 times:

| Resident memory of the parent | Time to start one child |
| --- | --- |
| 53 MiB | 3.7 ms |
| 208 MiB | 7.9 ms |
| 406 MiB | 15.0 ms |
| 807 MiB | 33.4 ms |

So each git call, each check and each Attempt the Host starts now costs about nine times what it costs a small process, and
the factor rises by the day. It shows in `system status`: 95 reads of a file at a commit (three git processes each) take
1.4 s in a plain process, 15 ms a read, while the stale check of the Host, about 60 such reads, takes about 3.4 s, 55 ms a
read. Items i-65 and i-67 cut the number of processes; they do not change the cost of each.

Not measured: the Host's memory right after a start (how much of the 803 MiB is the store and how much grew since); the
time the Host takes to open the store at start; whether memory drops after a restart on the same store.

## Options

1. **Keep the output tails out of the record**: a check run stores its tails as bytes (the Artifact store's blob form, a
   file on disk) and the `check-run` record names them by Artifact ID. The Host then holds an ID, not 32 KiB, for each check
   run. A new Artifact kind or version takes one release; the stored `check-run` records stay readable as they are, so the
   100 MiB already there stays until a retention rule exists. Cuts the growth by about three quarters.
2. **A retention rule for Artifacts no Work in flight needs** (move old `check-run` records out of the live table into an
   archive file the Host does not load). `docs/architecture/artifact-verification.md` says retention and garbage collection
   are not built. Needs a decision on what a replay of an old Work may still read.
3. **Ask upstream for tables that are not loaded whole** (the DSH Discussions channel). The right fix for every plugin,
   not in System's hands, and no date.

Option 1 is the smallest change inside System and is independent of the other two.

Standard considered: git itself keeps large content out of the index (objects by ID, packs on disk) and OCI images keep
layers as blobs named by digest from a small manifest; option 1 is that shape with the blob store System already has.

## Also seen

- Each verify builds the index of earlier passes by reading every Artifact record twice (`packages/verifiers/src/check-reuse.ts`:
  "for (const id of artifacts.idsByKind('check-run')) {"). On a read-only copy of this store (41476 records) the first
  lookup of a new index takes 420 to 520 ms, on the Host's one thread, and the time grows with the store.
- The same function tells a verdict that reused a run from one that ran it by a word of the verdict's reason
  (`packages/verifiers/src/check-reuse.ts`: "if (!held.has(evidence) || !verdict.reason.includes('(reused ')) held.set(evidence, id)"),
  against the rule that no consumer reads a reason's text.
