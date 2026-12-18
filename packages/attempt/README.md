---
description: "The library that runs one attempt of an external process for every Runtime, for maintainers of Runtimes
and verifiers."
kind: "package-reference"
---

# @system/attempt

## Summary

`@system/attempt` is a library (ADR-0017 decision 2), not a Cordis plugin: it has no `apply`, no `Config` and no row in
the bundle. It holds what runs one attempt of an external process, whichever Runtime runs it.
[runtime-cli](../runtime-cli/README.md)
(the agent CLIs), [runtime-web](../runtime-web/README.md) (the ChatGPT website) and [verifiers](../verifiers/README.md)
(confined check runs) import it; it imports only [artifacts](../artifacts/README.md), [git](../git/README.md),
[work](../work/README.md) and the DSH subprocess types, never a row. What stays in runtime-cli: the Accounts, the
adapters of each CLI, `agentWorker` (which uses all of the above) and the Runtimes' abilities. The web Runtime's
ability `web.search` is declared by Claude Code in runtime-cli and by runtime-web, not by an attempt.

## Table of Contents

- [Use this package](#use-this-package)
- [Understand the implementation](#understand-the-implementation)
- [Further Exploration](#further-exploration)
- [Model Experience](#model-experience)
- [Known Limitations and Deferred Work](#known-limitations-and-deferred-work)

-----

<a id="use-this-package"></a>
## Use this package

Import it from `runtime-cli`, `runtime-web` or `verifiers`; [index.ts](src/index.ts) is the whole public surface.

### Attempt lifecycle

`runAttempt` and `TurnContext` ([lifecycle.ts](src/lifecycle.ts)): the attempt lifecycle, written once. A Runtime gives
only its
turn; the lifecycle prepares the workspace, applies the optional time and stall limits, maps a cancel, stores the
redacted log and
prompt as Artifacts and captures the declared outputs. Usage is unknown for an interrupted turn. A stall while
storing outputs or logs after the turn fails the attempt but keeps the usage the Runtime already reported.
Profile time and stall limits must convert to 1 through 2,147,483,647 ms; a value outside Node's timer range
is rejected before the turn, not silently reduced to 1 ms.

After `prepare`, the `setup` hook (`AttemptSetupHook`) runs on a
worktree before the turn, under the same time and stall clocks. A failure stops the Worker before it starts with
`{ kind: 'toolchain', check, cause: 'setup' }`. If setup fails or is interrupted before the turn, the lifecycle
does not capture setup edits as partial Worker outputs for a retry.

For a Work with `code.required-checks`, the hook resolves the admission criteria and returns the source Artifact ID
for `SYSTEM_CHECKS` (`repo-config@1`, or `checks@1` for a file pin). A linked pnpm workspace skips setup commands,
not this resolution. A missing hook or invalid source stops the Attempt; Task context cannot override the pin.
Without required checks a linked workspace skips the hook and the Task can still supply its config as context.

### Workspace

Capture reads each `out/<slot>` file with `readSafe` ([safe-read.ts](src/safe-read.ts)), which checks the opened
descriptor (no symlink, nothing outside `out/`, a regular file with one link) through Linux `/proc/self/fd`, reads it
once and closes it. A refused required slot fails the attempt as a missing one with `refused: slot=cause` in the reason
and without `retryable` (provisional; the retry policy is unsettled); a refused optional slot is omitted; a missing or
empty slot behaves as before. Other platforms are not verified.

Captured files keep their original bytes. Invalid UTF-8 or a NUL byte gives `application/octet-stream`;
otherwise the type is `application/json` for parseable JSON and `text/plain` for other text.

`Workspace`, `prepare`, `capture`, `cleanup`, `mediaTypeOf` ([workspace.ts](src/workspace.ts)): the attempt
directory
(`home/`, read-only `in/`, `out/`, and `work/`, a detached worktree of the input commit), and the dependency cache
([dependencies.ts](src/dependencies.ts)): a sandboxed attempt's `node_modules`, linked from a cache keyed by the base's
lockfile hash. Workspace package links resolve to the live checkout, even when a tracked directory name starts with
dots; dependency store links still resolve to the cache. Concurrent installs stage in separate directories and publish
one shared entry. A failed publish
reuses the other install only if its completion marker exists; otherwise preparation fails before the Worker starts.
`prepare` takes the attempt's abort signal and passes it to the install (the real `corepack` call and an
`install` stand-in); any failure after the directories are made (an input too large or not stored, an absent commit, the install, a carried change) removes the worktree registration (when added),
lock and the attempt directory, then rethrows, and an aborted install leaves no temporary or completed cache entry,
even if the installer resolves normally after cancellation. The
signal ends the direct `corepack` child only: its descendants are not signalled. The workspace knows nothing of a Work's steps: the prompt text and the layout of a reopened step's inputs
(the failure files, the carry-over of a previous change, given to `runAttempt` as `Reopen`) are runtime-cli's
([prompt.ts](../runtime-cli/src/prompt.ts), [reopen.ts](../runtime-cli/src/reopen.ts)).

### Sandbox policy

`attemptPolicy`, `attemptSandbox`, `hostRelease`, `liesIn`, `sandboxPolicy`, `startCommand`, `realHost` ([sandbox.ts](src/sandbox.ts)): the policy of DSH's Sandbox
around an
attempt, from the host's facts as arguments; what exactly is bound is stated once in that file's header. It is
confinement of a
workspace, not of a Runtime, so verifiers confine check runs with it too. `Confiner` is the part of `ctx.sandbox` System
calls.

### Spawning and process identity

-  `Spawner`, `SpawnSpec` ([process.ts](src/process.ts)), `subprocessSpawner`, `lazyVersion` ([spawner.ts](src/spawner.ts)):
  the spawn seam over the DSH subprocess service, and the lazy `<command> --version` ask. The adapter adds a
  truncation marker only when DSH reports lost bytes, with the limit for that stream (64 MiB for stdout, 64 KiB for stderr).
-  `recordingPid`, `readIdentity`, `startOf`, `parentOf`, `processAlive`, `exited` ([process.ts](src/process.ts)): the
  identity a
  recording shell writes before it starts the CLI, and the questions asked of a process by ID (Linux `/proc`, never
  message text). A
  start time recorded with the ID tells a reused ID from the process.

### Redaction

`maskValues`, `redactString`, `redactLog` ([redact.ts](src/redact.ts)): secrets masked wherever an
attempt's log,
prompt, reason and summary carry them.

### Node discovery

`nodeBin`, `satisfies` ([node.ts](src/node.ts)): the Node a repository's `engines.node` asks for, for
the PATH of a
check and of a Worker alike; `scripts/node-bin.ts` prints it.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

### Tests

[tests](tests/README.md) says what each test file covers.

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [ADR-0017](../../docs/decisions/ADR-0017-plugin-boundaries-follow-dsh-seams.md) - why this is a library, not a plugin.
- [`@system/runtime-cli`](../runtime-cli/README.md) and [`@system/runtime-web`](../runtime-web/README.md) - the
  Runtimes that run a turn inside the lifecycle.
- [`@system/verifiers`](../verifiers/README.md) - confines check runs with the Sandbox policy.
- [`@system/git`](../git/README.md) - the worktree and capture the workspace uses.
- [source notes](src/README.md).

-----

<a id="model-experience"></a>
## Model Experience

Indirect consumer: nothing directly; [@system/mcp](../mcp/README.md) owns what a session sees. The prompt of an attempt is written by [runtime-cli](../runtime-cli/README.md) or [runtime-web](../runtime-web/README.md); this package stores it as an Artifact, redacted.

-----

<a id="known-limitations-and-deferred-work"></a>
## Known Limitations and Deferred Work

- **Process questions are Linux-only** — `readIdentity`, `startOf` and `parentOf` read `/proc`.
