# Smoke tests

Put a test here only if it needs a booted profile and the real `system` CLI.
Run `corepack pnpm install` and `corepack pnpm build` first. No model or GitHub credentials
are needed for the default suite.

Each file runs `system init` in a disposable `DSH_HOME`, then starts `system host` with
[test support](../support/README.md) `start()`. Restart after changing the profile or credentials.
Isolated homes, repositories and ports allow parallel `node --test` runs.

For package units use `packages/*/tests` (`corepack pnpm test`); for script tests without a profile
use [scripts/tests](../../../scripts/tests) (`corepack pnpm test:tools`).

## Which file runs where

Each `packages/testing/smoke/*.test.ts` belongs to one set.
[scripts/test-sets.ts](../../../scripts/test-sets.ts) defaults new files to `smoke:full`.
Tag exceptions in [scripts/test-sets.json](../../../scripts/test-sets.json);
[smoke-sets.test.ts](../tests/smoke-sets.test.ts) checks membership.

| Check | Run | Scope |
|---|---|---|
| `smoke` | `corepack pnpm smoke` | Core paths: init, Host, submit through verification and merge, MCP front and authority |
| `smoke-full` | `corepack pnpm smoke:full` | Remaining untagged files |
| `web` | `corepack pnpm test:web` | Headed Chrome, including `chatgpt-web.test.ts` and `web-machine.test.ts` |
| `install-guide` | `install-guide` check | `install-guide.test.ts` |

[GitHub Build](../../../.github/workflows/build.yml) controls CI job selection, not test membership.

## Layer tests without bubblewrap

A test of the bubblewrap layer must pass or skip where bubblewrap cannot start (the GitHub runner has user namespaces off), never fail.
[sandbox-without-bwrap.test.ts](../../runtime-cli/tests/sandbox-without-bwrap.test.ts) enforces it: it runs each file it lists in a child
process with no working `bwrap`; a new layer test file is added to its list.
`SYSTEM_REQUIRE_SANDBOX=1` (set by the build check) turns a layer test's skip into a failure ([layer-gate.ts](../support/layer-gate.ts)); the Guardrail removes it from its children.

## Environment switches

- `SYSTEM_REAL_AGENTS=1` enables `real-agents.test.ts`: the operator's real Claude Code and Codex accounts.
- `SYSTEM_REAL_WEB=1` enables `real-web.test.ts`: the operator's signed-in `web/chatgpt/1` profile.
- `SYSTEM_SKIP_HEADED=1` skips the headed-Chrome tests, for a host with no Xvfb.

Without its switch a credential-gated file skips itself, so `smoke` stays offline.

## Rules

A flaky test is never skipped, slept or retried until it passes: find the root cause, or delete it with the reason and an Escaped defect and keep a deterministic test of what it guarded ([AGENTS.md](../../../AGENTS.md)).

A test file's header says which Item or gate it guards; that, not this README, is the inventory. [fake-github.mjs](../support/fake-github.mjs) is the fake GitHub that the publish tests start.

## Regressions

The five defects of 2026-11-06 stay where their tests were written:

- SQLite store creation (processes all finding the store missing): `parallel
  commands that all find the store missing create it together without failing`
  in [concurrency.test.ts](concurrency.test.ts).
- The empty lock, stale-lock removal and the stale snapshot went with the
  per-Work files (R1). One Host per home replaces them: the tests are named in
  the [Host's guarantees table](../../../docs/architecture/host.md#guarantees-and-the-tests-that-hold-them)
  (`one Host per home`, `no change from a stale copy`), and
  [host-process.test.ts](host-process.test.ts) shows the Host ignoring the old
  control files.
- The profile config (a boot rewriting a file another host reads): `a boot
  does not rewrite the profile root config another booting host may be reading`
  in [concurrency.test.ts](concurrency.test.ts).
