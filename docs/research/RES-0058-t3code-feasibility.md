---
id: RES-0058
type: research
status: active
date: 2026-12-15
summary: M0 inventory and M1 feasibility spike of T3 Code (pingdotgg/t3code at dadc1bc, server 0.1.16) as an external coding runtime behind System's WorkerPort, from its source and tests - launch idempotency, wait/read/stop, restart, authentication, evidence - with the verdict NO-GO for the deletion-first adapter of pull request 1379 (four blockers, net maintained code would grow) and the zero-code alternative.
related: [RES-0015, RES-0030, ADR-0005, ADR-0016, ADR-0017, ADR-0020, ADR-0023, ADR-0025, ADR-0036, ADR-0040, ADR-0044]
---

# T3 Code behind System's WorkerPort: M0 inventory and M1 feasibility

**Research as of 2026-12-15; evidence for a decision, not the decision.** Pull request
[#1379](https://github.com/tsuuanmi/System/pull/1379) proposed T3 Code as an optional coding runtime and a
deletion-first plan (M0 to M6) whose goal is a net reduction of maintained System code. This record is its M0 and M1:
what the code of both projects says, and the gate. Nothing in production was changed.

## Evidence base

- T3 Code: `pingdotgg/t3code` at `dadc1bc0` (2026-12-14), `apps/server` version 0.1.16, Node 26.14.0, pnpm 12.26.0.
  Read: `apps/server/src/mcp/toolkits/{project,orchestrator,worktree}`, `cli/thread.ts`, `auth/McpOAuth.ts`,
  `auth/EnvironmentAuth.ts`, `orchestration-v2/ThreadLaunchService.ts`, `orchestration-v2/Adapters/CodexAdapter.ts`,
  `packages/contracts/src/orchestratorMcp.ts`, `docs/user/{outside-agents,permission-modes,workflows,diffs}.md`.
- Upstream tests run in a container (`pnpm exec vp test run`): project handlers and `cli/thread` (28 passed),
  `OrchestratorMcpToolkit.integration`, `McpToolAccess` (and its race test), `threadAccess`, scheduled-task webhook and
  schedule (97 passed), and one spike test of this study (below; passed). No T3 server ran against a real provider: the
  container has no provider sign-in, and a real-Host run is the first step of any later work.
- System: `origin/dev` at `847cd6a`. Counts are non-test `.ts` lines under `packages/*/src`.
- Orca: on paper only, its CLI documentation at `56ac90a6`; [RES-0015](RES-0015-orca-study.md) holds the earlier study.

## M0: what a T3 runtime could replace

| Package | src lines | Imported by (non-test src) | Replaceable by T3 | Kept |
| --- | --- | --- | --- | --- |
| runtime-cli | 2,923 | cli (1 file) | The adapters and process run of a coding attempt (about 1,500 lines) - only if every CLI capability moves | Quota and headroom routing across Accounts (ADR-0005), the steps of the seven Workflows that are not coding |
| attempt | 1,837 | runtime-cli, runtime-web, verifiers | Nothing: the verifiers' checks and the web Runtime use the same lifecycle, Sandbox and workspace | All |
| git | 347 | 11 packages | Nothing: exact capture and every git call of System | All |
| schedule | 1,409 | cli | The timer only (a small part); T3's schedule starts an agent thread, not a deterministic caller | Item carry, eligibility, ADR-0020 |
| runtime-web | 7,826 | none (optional row) | Nothing: T3's browser is a preview pane, not a signed-in web Account | All |
| work, artifacts, verifiers, effects, host, host-protocol, mcp, cli | - | - | Out of scope (#1379 keeps them) | All |

Ten bundled Workflows have a Worker step. Three ask for `develop.implement` (`develop`, `maintain`, `merge`); seven
ask for research, brainstorm, plan, review or synthesis capabilities. A T3 runtime for coding alone leaves `runtime-cli`
whole.

Baseline of `origin/dev` in the container: install 8 s, build 8 s, typecheck 7 s, lint 14 s, unit tests 104 s with
2,174 passed, 30 skipped and 3 failed. The three are of the container, not of the code: one needs a non-root user (a
directory root can always remove), one read a stale local `origin/main` (6 of 6 pass after a fetch), one needs the
Node the repository pins. `docs.py check` and `sync --check` passed.

## M1: the contract, checked against the source

| Requirement | Finding | Source |
| --- | --- | --- |
| Supported surface | Outside OAuth MCP at `/mcp`, or host-local `t3 thread start/send/show/list/configure --json`. Tools that act as a T3 thread are refused to outside clients | `outside-agents.md`, `McpInvocationContext.hiddenFromOutsideClients` |
| Start | `t3_thread_launch`: project, `workspaceStrategy` (`root`, `worktree` from a base, `existing_worktree`), model, `runtimeMode` capped by the grant, `outputSchema` | `project/tools.ts` |
| Lost acknowledgement | MCP: `clientRequestId` gives `threadId = mcp:launch:sha256([namespace, key])` and a durable command receipt (SQLite), so a retry replays and never starts a second thread; the namespace is the sign-in session (`client:<sessionId>`), so a retry after a new sign-in starts a new thread (spike test). CLI: sends no `clientRequestId` and signs in afresh on every call; reconciliation only by a marker in the title, which the agent can rename | `project/handlers.ts` `launchCommandId`, `cli/thread.ts`, `auth/McpOAuth.ts` |
| Wait, read, stop | `t3_thread_wait` (`timedOut`, `output` of the schema), `t3_thread_read`, `t3_thread_interrupt` (`stop: true`), statuses `preparing..rolled_back` plus `idle`, `pendingQuestionRequestIds` | `orchestrator/tools.ts`, `orchestrationV2.ts` |
| Restart | Fits the existing `gone` and `end` of a Worker Account: gone when the run is terminal, end by interrupt; a run alive after a Host restart is stopped and run again, never adopted (ADR-0020) | `work/src/registry.ts` |
| Evidence | An outside client reads `branch` and `worktreePath`, no commit, tree or diff (the Diff pane is the app's own RPC). On the same computer System can capture the worktree with `@system/git`; on another computer there is no supported exact-evidence path | `OrchestratorMcpThreadDetail`, `VcsRef` |
| Authentication | OAuth with a pairing code or a browser, 30-day sign-ins; no headless token except the CLI's own session, which is issued from T3's auth store with `full-access` | `outside-agents.md`, `cli/thread.ts` `withThreadTools` |
| Permissions | Read-only grants cannot launch; a launch's mode never exceeds the grant (tests pass). The modes are approval rules, not an OS boundary: Claude runs with the T3 server's user and home; Codex gets its own `workspaceWrite` sandbox in `auto` and none in `full-access`; the default mode is `full-access` | `McpToolAccess`, `permission-modes.md`, `CodexAdapter.ts` |
| Scheduling | A scheduled task runs a prompt in an agent thread; webhooks deduplicate by delivery header; a `daily` run missed by over 10 minutes is skipped; durable workflows are a Labs feature | `workflows.md`, `ScheduledTaskService.*.test.ts` |

## Verdict: NO-GO for the adapter of #1379

The adapter is buildable: idempotent launch, wait, stop and restart fit seams System already has. It fails the gate on
four counts:

1. **Authority (blocker).** An unattended T3 thread runs as the T3 server's user, outside DSH's Sandbox. It can reach
   the Operator socket, `~/.ssh` and the forge credentials, which [ADR-0016](../decisions/ADR-0016-the-gate-is-enforced-by-reachability.md)
   and [ADR-0023](../decisions/ADR-0023-the-sandbox-is-dshs-sandbox-local-with-a-local-patch.md) exist to make
   unreachable. Only a dedicated OS user or another computer would restore it, which is a new ADR (as ADR-0040
   decision 3 is for the web Runtime).
2. **Evidence (blocker for M3).** Exact Artifact capture works only with the worktree on the Host's computer; a remote
   T3 environment exposes no commit or diff to an outside client.
3. **Net code grows (fails the goal).** Coding alone leaves `runtime-cli`, `attempt`, `git` and `schedule` as they are;
   the adapter adds an MCP-over-HTTP client, OAuth with token storage and renewal, correlation files and reconciliation
   (estimate: 700 to 1,100 src lines plus tests). Moving every CLI capability to T3 would remove at most about 1,500
   lines of `runtime-cli` while losing headroom routing across Accounts and the Sandbox, and would make T3 a required
   dependency of every Workflow.
4. **Scheduling (M4).** A T3 schedule puts a model in the caller's role, against
   [ADR-0020](../decisions/ADR-0020-the-scheduled-session-is-a-deterministic-caller.md); the System timer it could
   replace is a small part of `schedule`.

Orca, on paper: its CLI documents a stronger host-local contract than `t3 thread` (`--retry-launch <operationId>`,
`--retry-request`, `stop_unknown`, a `lost` stop reason) but runs agents unconfined too and needs its runtime running;
the same four counts apply, so no Orca spike.

## What to do instead

- **Zero System code:** use T3 Code as the operator's coding UI and add `system mcp` to a T3 project as a stdio MCP
  server (`docs/user/tools.md`). System keeps Work, Artifacts, verification and Effects; the approval tools stay
  limited to the clients the Host's `approval.policy` lists ([ADR-0036](../decisions/ADR-0036-an-approval-may-come-through-system-mcp.md)). Try it on real Works before any adapter.
- **Reopen the adapter only when** an ADR accepts T3 running as a dedicated user or on another computer, T3 exposes the
  commit or diff of a thread to outside clients, and a real Work shows something `runtime-cli` cannot do.
