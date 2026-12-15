---
id: RES-0058
type: research
status: active
date: 2026-12-15
summary: M0 inventory and M1 feasibility spike of T3 Code (pingdotgg/t3code at dadc1bc, server 0.1.16) as an external coding runtime behind System's WorkerPort, from its source and tests - launch idempotency, wait/read/stop, restart, authentication, evidence - with the verdict NO-GO for the deletion-first adapter of pull request 1379 (four blockers, net maintained code would grow) and the zero-code alternative; then a source audit of runtime-cli, attempt, work, effects, testing, mcp and host-protocol against T3's techniques, with five findings and a ranked backlog.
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

## Source audit of the System packages against T3 Code

A second pass (2026-12-15, System `origin/dev` at `c319721`, T3 Code at `dadc1bc0`, `openai/codex` at `7cec1a5`) read
the T3 techniques that the source map of #1379 names - the provider adapter contract and replay transcripts, the
orchestrator's command receipts and their race test, the effect outbox, the MCP tool access recheck and the connection
supervisor - against the System files that own the same concern. It found that System already holds most of them,
one dead branch, one unused adapter method and three things to measure or record before any change.

### Already held by System (no change)

| Concern | T3 technique | System, with its test |
| --- | --- | --- |
| One result per command | Receipt per `commandId`; a reused id for another subject fails (`Orchestrator.receipt-race.test.ts`) | `work/src/host.ts` `once` and `command`: a receipt per `commandId`, different arguments refused (`sameCommand`); Work receipts live in the record, `item.new`'s in the commands table (`testing/smoke/command-id.test.ts`, 4 of 4 pass) |
| Lost reply | `clientRequestId` replays a launch | `host-protocol/src/client.ts` `withCommandId` fixes the id before the first send, `repeatable` resends only a read, an `idempotent` row or a `once` row with an id (`mcp/src/mcp.ts` `forwarded`). `item.claim` and `item.release` keep their receipt in memory only, so they are rightly not resent (tested) |
| Authority at commit time | `McpToolAccess` rechecks under the thread's lock (`McpToolAccess.race.test.ts`) | `host-protocol/src/operations.ts` `mcpAllowed` reads the approval policy on every call, on the Host |
| Effect of unknown outcome | Outbox requeues replay-safe effects, cancels process-bound ones | `work/src/effects-run.ts` reconciles an `intended` or `unknown` effect by reading the remote before any apply; `effects/src/github.ts` is idempotent per Work |
| Failure classes | Typed `failure.class` from the provider's own fields | `runtime-cli` reads Claude Code's `api_error_status` first, the vendor text only without it (`adapters/claude-code.ts` `failureOf`) |
| Account identity | Provider instance isolation | `runtime-cli/src/index.ts` refuses two refs on one provider account |

### Findings

1. **The typed Codex failure branch never fires.** `adapters/codex.ts` `codexFailure` reads `codex_error_info` and
   `status` on `error` and `turn.failed` events. `codex exec --json` writes neither: its `ThreadErrorEvent` holds only
   `message` at `rust-v0.140.0`, `rust-v0.171.0` and `7cec1a5` (`codex-rs/exec/src/exec_events.rs`); the typed
   `codexErrorInfo` T3 reads belongs to the app-server protocol, which System does not run. Every Codex quota or
   sign-in failure is classed by `vendor-text.ts` (the usage-limit sentence is `protocol/src/error.rs`, "You've hit your
   usage limit..."), and the tests that cover the branch feed it events Codex never writes.
2. **`CliAdapter.accountId` has no caller** in `src` or `bin`: `register` reads the provider account itself
   (`providerAccount`), and only `tests/identity.test.ts` calls the method. It also names the same value two ways.
3. **Claude Code's 5xx and 529 results get no failure fields.** `failureOf` maps 429 and 401; an overloaded or failing
   API ends as `unknown`, not Outside. T3 classes 529 as overloaded. How often it happens is not known; a new failure
   kind would be a stored-schema change (two releases).
4. **The Codex and Claude Code fixtures are synthetic** (`tests/fixtures/*/README.md`); only Antigravity's are real
   outputs. Finding 1 went unseen for that reason. T3 replays recorded provider transcripts with the provider's
   version in a header (`packages/provider-testing/src/replayTranscript.ts`).
5. **One lifecycle test depends on the user.** `attempt/tests/lifecycle.test.ts` "a throwing teardown and a cleanup
   that cannot remove the directory..." makes the directory unremovable with permissions, which root ignores; it fails
   in a root container and passes as a normal user.

Not taken: a shared WorkerPort conformance suite after T3's `adapterContract.ts` (no drift between `runtime-cli`,
`runtime-web` and the fakes has been seen), new packages (none has a lifecycle of its own), and the names the source
map suggests (`submitWork`, `settleAttempt`, `outcome: 'unknown'`): System's `work.submit`, effect state `unknown` and
`WorkerResult.status` already say these, and renaming them would only add aliases.

### Ranked backlog

| Rank | Change | Reliability | src lines | Effort | Risk | Test first |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | Delete the typed branch of `codexFailure`, keep `vendorFailure`, correct `adapters/README.md` | Removes a path that cannot run | about -15 | 1 h | Low: real input unchanged | Characterization test with Codex's own usage-limit and 401 messages (passes before and after) |
| 2 | Delete `CliAdapter.accountId`; the test imports `readClaudeAccountId` and `readCodexAccountId` from `identity.ts` | None (dead API) | about -4 | 0.5 h | Low | Existing identity tests |
| 3 | Make the lifecycle test independent of the user (a remover that throws, not permissions) | Container runs agree with CI | 0 | 0.5 h | Low | The test itself, run as root |
| 4 | Record real failure streams of Claude Code and Codex (quota, signed out) from stored attempt logs, redacted, with the CLI version | Catches the next wire change | 0 (+fixtures) | 2 h, needs the Host | Low | `parse` on each fixture |
| 5 | Count stored Claude Code failures without fields whose `result` has `api_error_status` of 500 or more; decide on finding 3 only with that number | Measure only | 0 | 1 h, needs the Host | None | - |

Net maintained source: about -19 lines; no new check, no new dependency, under a second added to the unit tests.
Ranks 1 to 3 are three small pull requests that need nothing but this repository; 4 and 5 need the Host's store.
