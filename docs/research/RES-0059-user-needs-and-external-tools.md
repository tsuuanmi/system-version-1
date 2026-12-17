---
id: RES-0059
type: research
status: active
date: 2026-12-15
summary: The operator's needs (control from any device, several machines, Accounts, providers and projects, parallel work, recovery, Intent to verified outcome) matched to what System does today with source anchors, and Orca, T3 Code, Paradev, Paseo and Herdr re-read at their 2026-12-15 heads - every need is met, decided or out of the frozen scope, so no integration is proposed; reuse paths that need no System code and the triggers that reopen each tool are listed.
related: [ADR-0005, ADR-0007, ADR-0012, ADR-0016, ADR-0020, ADR-0023, ADR-0036, ADR-0040, ADR-0043, ADR-0045, ADR-0048, ADR-0049, RES-0015, RES-0017, RES-0025, RES-0053, RES-0057]
---

# Operator needs and external tools: what to reuse, integrate or build (2026-12-15)

**Research as of 2026-12-15; evidence for a decision, not the decision.** It replaces the unnumbered draft first
pushed to pull request #1391 (`docs/research/2026-12-15-user-needs-plugin-first-system.md`, in that branch's
history), which named the same five tools without the records System already has on them. Nothing here authorizes an
Item, a package, an ADR change or a release-scope change; it is the evaluation that pull request #1391 asks for.

What it builds on, not restated here: Orca in [RES-0015](RES-0015-orca-study.md) (four rounds), Paseo and Paradev in
[RES-0017](RES-0017-paseo-paradev-study.md), the landscape in [RES-0025](RES-0025-agent-orchestration-landscape-20261203.md),
parallel-agent mechanisms in [RES-0053](RES-0053-parallel-coding-agent-mechanisms.md), verification in
[RES-0057](RES-0057-verification-research.md), and T3 Code in RES-0058 (pull request #1381, not yet merged: no adapter;
four blockers). Herdr had no record before this page.

## Method and limits

- System claims are read from source at `dev` `59c047c`; each row names its anchor. Nothing was run on a Host.
- External tools: README and docs pages read on 2026-12-15 by WebFetch, licences read from each repository's `LICENSE`
  at the head below, and (round 2) package manifests and named source files from a shallow clone. **None was run.**
  Statements about their internals beyond what was read are "not stated".
- Use before expansion: [stability.md](../requirements/stability.md#frozen-scope) puts "a new plugin" and "a new UI"
  outside the stable-release scope, and stability mode says an integration is not a prerequisite because research
  discussed it. That alone defers every integration below; the rows say whether one would be worth it afterwards.

| Tool | Head read 2026-12-15 | Licence | What it is, in System's terms |
|---|---|---|---|
| [Orca](https://github.com/stablyai/orca) | `6983f84f` | MIT | desktop app + phone pairing; agents in worktrees; coordinator/worker; `orcad` server on SSH hosts |
| [T3 Code](https://github.com/pingdotgg/t3code) | `14c5c15a` | MIT | agent control plane with threads and worktrees (RES-0058) |
| [Paradev](https://github.com/ParadevAI/Paradev) | `215f2208` | MIT (Superset Inc.) | desktop IDE, one worktree per task, CLI, MCP server, cloud workspaces (mobile in a paid tier) |
| [Paseo](https://github.com/getpaseo/paseo) | `e6a4df64` | Apache-2.0, third-party parts under their own | daemon + desktop/mobile/web clients, E2E relay, MCP server, daemon plugins |
| [Herdr](https://github.com/herdrdev/herdr) | `fc0f99a5` | Apache-2.0 | Rust terminal multiplexer for agents: background server keeps panes, working/blocked/idle per pane, socket API, SSH machines |

### Whole-product adoption versus a narrow adapter

Two different questions, answered separately (review of 2026-12-15 on pull request #1391, finding 1):

- **Adopting a whole product** (its daemon, store, UI and agent lifecycle as part of System) is not justified today.
  Each of the five ships its own long-lived server and UI, runs agents as the user with no sandbox (Paradev: worktrees
  "don't sandbox processes"; Herdr's docs describe no isolation), settles completion on the agent's or user's word
  rather than a verdict on an exact Artifact ([RES-0017](RES-0017-paseo-paradev-study.md#across-the-four-projects)),
  and lets something other than the operator approve (RES-0015, RES-0017 "Not to take"). Taken whole, those parts
  would sit beside the Host's ledger, Approval and Verifier.
- **A narrow adapter** to one capability of one tool is not ruled out by the above. Having a UI or a daemon does not
  by itself compete with the Host's authority. A proposal for one must show, at its own seam: which state stays only
  in the Host's store; that nothing of the tool approves, verifies or settles a Work; how the tool's processes are
  confined (the Sandbox, or the dedicated user of ADR-0040 decision 3); what happens on an unknown end; and a
  measured need from the table below that the adapter meets and an existing package cannot. None is proposed, because
  no row below has such a need recorded.

## Needs matrix

Two columns, not one (finding 2). **Built**: *implemented* (code on `dev` with a test that exercises it; use is
claimed only where a record shows it), *partial*, or *missing*. **Scope**: *in scope* (work on it is open now),
*deferred* (wanted, waits for the stable release or a measurement) or *rejected* (by an accepted decision). An
accepted ADR that is not built is *missing* or *partial*, never solved.

| # | Need and outcome | Built | Evidence on `dev` `59c047c` | Scope | Recommendation |
|---|---|---|---|---|---|
| N1 | Start, inspect and approve the same Work from phone, laptop or desktop | implemented for the prompt path; form elicitation missing | Three things, kept apart (round-2 finding 1). (a) **Built approval paths:** a Work as an MCP Task ([ADR-0037](../decisions/ADR-0037-a-submitted-work-is-an-mcp-task.md)); an Approval at the terminal (`system approve`); and the approval tools behind the client's per-call `anthropic/requiresUserInteraction` prompt ([ADR-0036](../decisions/ADR-0036-an-approval-may-come-through-system-mcp.md); test `packages/mcp/tests/mcp.test.ts:402`). The profile switch of [ADR-0045](../decisions/ADR-0045-approvals-through-mcp-may-skip-the-prompt.md) is the operator's standing delegation to the calling session, not a person's confirmation of each call (wording aligned with pull request #1392). (b) **Accepted, not shipped:** the server-side form elicitation of [ADR-0039](../decisions/ADR-0039-an-approval-through-system-mcp-is-confirmed-by-a-form-elicitation.md) is accepted but `packages/mcp/src` sends no elicitation request (a search for `elicitInput` and `elicitation/create` finds none; pull request #1393, RES-0060 row 6). (c) **Client capability:** [mcp-clients.md](../operations/mcp-clients.md) measures what each client declares and shows, with `scripts/mcp-client-probe.mjs`, not with System's server; the Allow answered from the phone app (2026-12-10) is the prompt path (a) | prompt path: in scope; form elicitation: accepted, not scheduled here (#1393 owns the audit) | Keep Claude clients and `system mcp`; no other UI |
| N2 | Be told when a Work needs the operator | partial | Only a scheduled pass notifies (`packages/schedule/src/notify.ts:6`, test `packages/cli/tests/items.test.ts:632`); a Work turning `held` notifies nothing found | deferred until measured | Measure first (below); then try the existing notifier's transport; build nothing before |
| N3 | Run work on the workstation, server or Mac Mini | partial | Web Account's browser on a Linux Machine built (`packages/runtime-web/src/machine.ts`, tests `packages/runtime-web/tests/machine.unit.test.ts:48`, `session.unit.test.ts:844`); checks and CLI attempts on a Machine missing; macOS missing (`machine.ts:75` takes `linux-x64`) | web: in scope (ADR-0040 decision 10); checks and CLI: deferred; macOS: proposed ([ADR-0047](../decisions/ADR-0047-a-machine-may-be-a-mac.md)) | Build per ADR-0040; the Mac only through ADR-0047's gates |
| N4 | Use several Accounts by quota | implemented | `packages/work/src/headroom.ts`, tests `packages/work/tests/headroom.test.ts:28`, `quota-routing.test.ts`; use: PLAN.md milestone RO (ro-7, routing with no preferred Account) | in scope | Keep |
| N5 | Use Claude Code, Codex, Antigravity, web models and API workers | implemented for CLI and web; API missing | `packages/runtime-cli/src/adapters/` (claude-code, codex, antigravity), `packages/runtime-web` (ChatGPT, Gemini). API workers are a **policy** gap, not a technical one (round-2 finding 4): [ADR-0005](../decisions/ADR-0005-subscription-tokens-for-workers.md) decides Workers authenticate with subscription tokens because the operator holds no API key; the quota reader already names the API-key case (`packages/runtime-cli/README.md:191`, "no plan limits: API key"); whether an existing CLI adapter runs unchanged on a key was not tested | CLI, web: in scope; API: rejected by ADR-0005's scope; reconsidered when the operator holds a key and a task needs it, by a new ADR | ACP is #1393's; no API adapter proposed |
| N6 | Work across System, DNA and personal projects | implemented | `.system/repository.yaml` per repository (`packages/work/src/repository.ts`, test `packages/work/tests/repository.test.ts`); any git host ([ADR-0043](../decisions/ADR-0043-publishing-needs-no-forge.md)); use: PLAN.md milestone DF names DNA the second repository | in scope; a graph across repositories deferred (frozen scope) | Keep |
| N7 | Many agents in parallel without collisions, and confined | worktree isolation: implemented; confinement: implemented, **opt-in per Account** | Two different things (round-2 finding 2). **Collision isolation:** a worktree per Attempt for every Runtime (`packages/attempt/tests/dependencies.test.ts:65`). **Security confinement:** only for a CLI Account with `sandbox: true` (`packages/runtime-cli/src/index.ts:120`: "When true, confines the CLI process ... instead of running unconfined"); each attempt records it in `scope.sandbox` (`packages/work/src/record.ts:43`); the negative test (`packages/runtime-cli/tests/sandbox.test.ts:171`: no store, no socket, no `~/.ssh`) covers that layer, which keeps the network; a web Account's Chrome runs outside the Sandbox (ADR-0040 decision 3). Whether the operator's Accounts set `sandbox: true` is in the Host's profile, not the repository, and was not read | in scope ([ADR-0016](../decisions/ADR-0016-the-gate-is-enforced-by-reachability.md), [ADR-0023](../decisions/ADR-0023-the-sandbox-is-dshs-sandbox-local-with-a-local-patch.md)) | Keep; report per attempt from `scope.sandbox` which ran confined; [RES-0053](RES-0053-parallel-coding-agent-mechanisms.md) ranks what is missing |
| N8 | Work survives a disconnect, crash or update, within known bounds | implemented, with bounded limits | Proven cases: one long-lived Host ([ADR-0007](../decisions/ADR-0007-one-long-lived-host.md)); a held Work approved while the Host drained runs on the next Host (`packages/work/tests/host.test.ts:365`); a lost attempt whose live process is its own is ended and dispatched again (`:574`); MCP reconnects after a Host restart (`packages/mcp/tests/mcp.test.ts:560`); an effect whose remote is unreachable reconciles as **unknown** and is not applied again (`packages/effects/tests/github.test.ts:262`), a lost publish reconciles before it is retried (`:183`). Bounds (round-2 finding 3): an unknown outcome stays unknown until reconciled, it is not taken as a safe failure; on another Machine an `ssh` end without the remote exit code is unknown until the probe of [ADR-0040](../decisions/ADR-0040-a-step-may-run-on-another-machine-over-ssh.md) decision 7 shows the processes gone; the Host's computer stays the single point of failure (ADR-0040, Consequences); a step re-runs from Artifacts, never resumes a session ([ADR-0020](../decisions/ADR-0020-the-scheduled-session-is-a-deterministic-caller.md)) | in scope | Keep; Herdr's persistent terminal serves a person's terminal, which headless Workers do not have |
| N9 | Give a vague idea and get scoped, accepted work | partial | `plan` Workflow proposes Item YAML (`packages/workflows/tests/workflows.test.ts:66`); the caller picks and submits ([ADR-0012](../decisions/ADR-0012-host-carries-works-on-never-picks-items.md)) | a planner that admits Work and a structured Intent: deferred (frozen scope) | Keep |
| N10 | Trust the outcome, not "agent done" | implemented, with disclosed limits | Verdicts bound to an Artifact ID and criteria version (`packages/work/tests/verification.test.ts:69`); limits V-01 to V-06 in [stability.md](../requirements/stability.md#known-limits-disclosed-not-fixed), evidence in [RES-0057](RES-0057-verification-research.md) | in scope | System's own; nothing to reuse |

### N2: what to measure before building

Finding 5. A Work's record already holds what is needed: a `terminal` event with outcome `held` and `hold: approval`,
each event with its `at` (`packages/work/src/record.ts:335-351`), and the later Approval. Measure over the stability
window, per held Work: the time from that event to the operator's decision, and the count of held Works with no
decision after 24 hours. This thread could not read the Host's store (it has no Host), so **no measurement is
recorded yet**. Reopen N2 only if the median exceeds one hour or a hold is missed; then try the scheduled pass's
transport (`SYSTEM_SCHEDULE_NOTIFY_URL`) for Work state before anything new.

Anchor links to ADRs use their file names at `59c047c`; `python3 scripts/docs.py check` verifies they resolve.

## Build-versus-reuse decisions

1. **No whole-product adoption, and no adapter proposed now** (finding 6): no new UI, scheduler, second Work ledger or
   sidecar. Where a need above is *partial* or *missing*, its gap is either deferred by the frozen scope or waits for a
   measurement, and no row records a need that one of the five meets and an existing package cannot.
2. **Zero-code reuse paths**, for the operator to try only if a need shows up in use:
   - a push service behind the existing `SYSTEM_SCHEDULE_NOTIFY_URL` (N2);
   - `system mcp` as an MCP server inside another client (T3 Code, Paseo or Paradev agents speak MCP), if the
     operator ever prefers that client to Claude's: System's authority stays on the Host's socket (RES-0058).
3. **Build** (already decided): checks and CLI attempts on another Machine under ADR-0040, after the stable release.
4. **Candidate plugin specifications: none justified.** A specification would need a need from use that N1-N10 do
   not cover; none was recorded.

## Using part of a tool "as a package"

The operator asked (2026-12-15) whether to use only part of a tool, as System uses only part of MCP, or to extend
System's own packages at a maintenance cost. MCP is a specification with an SDK library: System imports the library
and the specification pins the behaviour. A source-level look at their package manifests (round-2
research finding; next section) found most of their packages private, the published client SDKs bound to their own
daemon, and two pieces that need no daemon: Paseo's `@getpaseo/workflows` and Orca's `@orca/process-host` (private,
copy only). So "part of the tool" usually means running the daemon beside the Host, with its store, its unsandboxed
agents and its release pace, and writing an adapter to it (estimated at 700 to 1,100 lines for T3 Code in RES-0058);
where it does not, the piece is a library or a mechanism to copy, judged as such. Three
levels of reuse, cheapest first:

| Level | Example | Cost System carries |
|---|---|---|
| A standard or a library | MCP SDK, git, `ssh`, bubblewrap, Patchright | version pins; the standard holds behaviour still |
| A mechanism copied into an existing package, licence notice kept | Orca's request receipts and `start_unknown` states (RES-0015) | a few dozen lines with their tests, owned |
| The tool's daemon as a sidecar | T3 Code, Paseo, Herdr | an adapter, contract tests against an unversioned API, every upstream release, a second store to reconcile |

Recommendation: the first two levels, as Items in existing packages after the stable release; the third only for a
need no package can meet. **Settled by the operator on 2026-12-15:** reuse through standards and libraries and small
mechanisms copied into existing packages; the implementation belongs to the standardization work of pull request
#1393, not to this page.

## Smallest reusable capability per tool (source audit)

Round-2 research finding: the claim that the five ship no reusable library rested on READMEs. This section rests on
their package manifests (`package.json`, `Cargo.toml`: `name`, `private`, `publish`, `dependencies`, `exports`) and the
named source files, read from a shallow clone at the revision given (2026-12-15, about 10:10 UTC; later than the heads
in the table above). Nothing was installed, built or run. "Private" means `"private": true` or `publish = false`: not
published from that repository, so usable only by copying under its licence.

| Tool @ revision | Smallest candidate (path) | Published? | Daemon required? | System's equivalent | Mechanism | Authority and security | Cost and rollback | Trigger |
|---|---|---|---|---|---|---|---|---|
| Orca @ `32043b7486` | `src/packages/process-host`: spawn, bounded output, cancellation, process-tree termination; its README says it has "no runtime npm dependencies" | no (private) | no | `packages/attempt/src/process.ts`, `spawner.ts`, `lifecycle.ts` | copied mechanism (MIT) | none of its own; a process utility under System's Sandbox | the functions copied with their tests; revert the commit | an Escaped defect or flaky test in ending or cancelling an attempt's process that it covers |
| T3 Code @ `6ba4bfbe17` | `packages/effect-codex-app-server`: typed client of `codex app-server`, with `./replay` | no (private); built on Effect | no T3 daemon; Codex's own `app-server` process, which System already starts for quota | `packages/runtime-cli/src/quota/codex.ts` | copied idea (replay of recorded provider transcripts, a RES-0058 lesson), not code: Effect is not a System dependency | none | a recorded-transcript test in `@system/runtime-cli`; revert | the Codex adapter moving from `codex exec --json` to `app-server`, or a quota parse defect |
| Paradev @ `67c5f1fb0a` | `packages/sdk` ("TypeScript SDK for the Paradev API", `@superset/sdk`); the README's npm name `@superset_sh/sdk` is not in this repository's manifests | no (private here) | yes: a client of Paradev's API | none needed | none | — | — | none recorded |
| Paseo @ `21b2705f93` | `packages/workflows` (`@getpaseo/workflows` 0.1.0): "durable, subject-keyed workflow state machine, IR, DSL, and YAML compiler"; dependencies `ajv`, `js-yaml`, `zod` | yes | **no** | System's Workflow files and controller (`packages/workflows`, `packages/work/src/controller.ts`) | library, but rejected: it would be a second workflow state beside the Work record | a second source of step state; replay would depend on its engine | — | none: System's controller is the one ledger |
| Paseo @ `21b2705f93` | `packages/client` (`@getpaseo/client`): exports `./internal/daemon-client-websocket-transport`; dependencies `ws`, `@getpaseo/relay`; and `packages/protocol` (`@getpaseo/protocol`, wire schemas) | yes | **yes** (verified: the client is a WebSocket client of the daemon) | `system mcp` | sidecar only | the daemon approves agent permissions (RES-0017) | the daemon's release pace | a client other than Claude's is wanted, and then only as an MCP client of `system mcp` |
| Herdr @ `fc0f99a5c5` | the `herdr` binary crate 0.9.5; workspace member `crates/ghostty-vt` has `publish = false`; socket API schema `docs/next/api/herdr-api.schema.json` | binary only | yes: the socket API is the server's | none needed (headless Workers) | sidecar only | runs agents unconfined in its panes | the server on every Machine | the operator needs a live Worker terminal from another machine |

Result: two pieces need no daemon. `@getpaseo/workflows` is a published library but duplicates the Work ledger, so it
is not a candidate. `@orca/process-host` is a mechanism to copy if an attempt-process defect is recorded. No other
candidate meets a measured gap; nothing here is proposed for integration.

## The Mac Mini

The operator's Mac Mini runs nothing for System today (operator, 2026-12-15) and they want to use it. Under
ADR-0040 it would be a Machine, which today means Linux: `machines.md` needs Xvfb, `x11vnc` and `dpkg-deb`, the
[Chrome lock](../../packages/runtime-web/chrome.lock.json) has only `linux-x64`, and a CLI attempt there needs the
Sandbox (bubblewrap, Linux). The Mac Mini is an M4, Apple silicon (operator, 2026-12-15). Two paths, neither built:

- **A Linux virtual machine on the Mac Mini (arm64), added as an ordinary Machine.** Needs no new decision. Google
  ships Chrome for arm64 Linux as a `.deb` since about Chrome 150 (July 2026,
  [OMG! Ubuntu](https://omgubuntu.co.uk/2026/07/chrome-arm64-linux-available)); whether the pool holds the lock's
  version `155.0.8059.39` for arm64 was not checked (this session could not reach `dl.google.com`). The change is in
  `@system/runtime-web` only: the lock gains a `linux-arm64` package, and `packages/runtime-web/src/machine.ts`
  (line 75 at `59c047c`, `CHROME_LOCK.packages['linux-x64']`) picks the package by the Machine's own `uname -m`
  instead of assuming x64. Whether a profile moves between an x64 and an arm64 Machine (decision 8 of ADR-0040) is
  not known: its cookies use Chrome's fixed Linux key, which suggests so, but nothing tested it.
- **macOS itself as a Machine:** a new ADR for a macOS Sandbox (Seatbelt) and a macOS Chrome, plus the work.
  **Chosen by the operator on 2026-12-15**; proposed as [ADR-0047](../decisions/ADR-0047-a-machine-may-be-a-mac.md).

Not measured: the Mac Mini's CPU, memory and whether the operator's load needs it.

## What would reopen a tool

| Tool | Reopen when |
|---|---|
| Herdr | the operator needs to watch or type into a live Worker terminal from another machine (not recorded so far) |
| Orca | its request receipts or worker states change in a way RES-0015 has not read (next round's check) |
| Paseo / Paradev | a client other than Claude's is wanted (then only as an MCP client of `system mcp`, never a second ledger) |
| T3 Code | RES-0058's blockers (no sandbox, no commit evidence from another machine) are lifted upstream |
| any | an Escaped defect or an operator hour in [stability.md](../requirements/stability.md) traces to a missing capability one of them has |

## Need gates: what is missing, what could fill it, and how a change would be judged

Round-3 review (2026-12-15): keep a decision procedure, not a blanket ban. A need reopens an integration only in this
order, and each step is recorded on a pull request before the next:

1. **Measure the pain** on the Host: how often, how long, what it cost, or an Escaped defect.
2. **Check System, DSH, MCP, git and `ssh` first**: an existing package, config or standard that meets it ends here.
3. **Inspect the narrowest upstream piece** at a pinned revision: its package export, its real transport (daemon or
   not) and its licence. Copying private code keeps its licence notice (all five are MIT or Apache-2.0).
4. **Prototype a disposable adapter** only with the operator's permission, and only if it adds no second Work state,
   Approval or verdict.
5. **Measure the result** as verified outcomes per operator act, and the cost of rolling it back.

Evidence labels used below: **[R]** read in a README or docs page; **[S]** verified in source or a package manifest
at a pinned revision; **[T]** covered by a System test on `dev` (read, not run here); **[X]** executed and observed.
No row has **[X]** evidence from this research.

| Need | Current System capability | Missing behaviour | Existing upstream solution | Integration boundary | Maintenance cost | Authority and security risk | Reopen trigger | Measurable acceptance test |
|---|---|---|---|---|---|---|---|---|
| N1 remote control | Terminal and per-call client prompt approvals, Work as MCP Task [T] | ADR-0039 form elicitation (accepted, not shipped) | Phone apps of Orca, Paseo, T3 [R] | none: Claude clients stay the UI | none added | a second approval channel if one were added | a recorded case where the prompt path cannot approve from the phone | share of Approvals per week decided without a terminal, from Work records |
| N2 held-Work notice | Scheduled pass notifier [T] | notice when a Work turns `held` | Orca push, Herdr "blocked" state [R] | the existing notifier URL (no new scheduler) | one transport setting | a notice leaking Work text to a third-party push service | median held→decision above one hour, or a missed hold (proposed threshold, not measured) | that median and the missed-hold count, from `terminal`/Approval events |
| N3 more machines | Web Account's browser on a Linux Machine [T] | checks and CLI attempts on a Machine; macOS | Orca `orcad`, Herdr server, Paseo daemon [R], all daemons | ADR-0040: one batch `ssh`, no remote daemon | per ADR-0040 Items | unknown ends; credentials on the Machine; ADR-0047 gates G1-G7 unrun | the stable release (checks, CLI); the operator's acceptance of ADR-0047 (Mac) | a `develop` step whose checks run on a Machine ends with the Host's verdict |
| N4 Accounts by quota | Headroom routing [T] | none recorded | Orca switch-on-limit [R] | none | none | none | Outside failures rise when an Account hits its limit | Outside failures per 10 Items from `work report` |
| N5 API workers | CLI and web Runtimes [T] | API keys (policy, ADR-0005) | provider APIs; T3 `effect-codex-app-server` (private) [S] | a new ADR, then the existing adapters | an adapter's keys and usage | a key held by the Host | the operator holds a key and a task needs it | the task's Work verified on an API Account |
| N7 confinement | Worktree per attempt [T]; Sandbox when `sandbox: true` [T] | knowing which attempts ran unconfined | Paradev/Orca/T3 worktrees, no confinement [R] | none | none | Accounts without `sandbox: true` run unconfined | any unattended attempt with `scope.sandbox` unset | share of attempts per week with the Sandbox on, from `scope.sandbox`; reported in aggregate only |
| N8 recovery | Host restart, attempt loss, MCP reconnect, unknown-effect reconcile [T] | the Host's computer as single point of failure | Herdr persistent terminals [R] (another problem) | none | none | blind retry of an unknown effect (forbidden) | an Escaped defect from a lost or duplicated effect | effects reconciled vs applied twice, from Work records |
| N9 Intent to Items | `plan` Workflow, caller submits [T] | a structured Intent and a planner that admits Work (frozen scope) | Orca coordinator (retired upstream) [R]; Paseo `@getpaseo/workflows` [S] (rejected: second workflow state) | none | none | a model in the caller's role (ADR-0012, ADR-0020) | the stable release, then a recorded Intent lost between Items | operator acts per accepted Item |
| N10 trusted outcome | Verdicts bound to Artifact and criteria [T] | V-01 to V-06 disclosed limits | none verifies the exact commit (RES-0017) [R] | none | none | — | an Escaped defect traced to a V-limit | Escaped defects per merged Item (RES-0057) |
| N6 projects | Many repositories on one Host [T] | a graph across repositories (frozen scope) | — | none | none | — | the stable release | — |

N7's real settings are the Host profile's: reading them is a private step on the Host, and only aggregate counts
(attempts with and without the Sandbox) belong in this public repository.

## Verified outcomes: reading end-to-end runs against the needs (R6)

The operator's directive R6 (2026-12-15) moves from conformance to validation: does System turn a real request into a
verified, recoverable deliverable? Thread B runs the end-to-end scenarios (E2E-1, software development in System;
E2E-2, research in DNA) and Thread A maps Intent to Work. This section is how their findings are read against N1 to
N10. It holds a method, the measurement sources, and a ledger of deficiencies. Both runs ended on 2026-12-15 (below); rows
marked *pre-E2E* came from the evidence above before the runs.

### Method for one deficiency

1. Name the user-facing problem and the need (N1 to N10) it hurts.
2. Measure its effect on completion, reliability or operator effort, from the run's own records (next table). A metric
   the run did not record is "not measured", never estimated.
3. Look for a System capability that already exists and was not used (a config row, a Workflow, a CLI or MCP call).
4. Look for DSH/Cordis, MCP, ACP, git, `ssh` or an existing package that solves it.
5. Only then a narrow external capability, through the need gates above.
6. Compare the cost of reuse with the cost of keeping custom code.
7. Recommend the smallest change and its rollback.

Priority, as R6 defines it: **P0** correctness or security (wrong authority, lost Work, unsafe replay, unverified
acceptance, credential isolation failure); **P1** a real workflow blocked despite available resources; **P2**
repeated friction; **P3** optional. Within a priority, rank by correctness, user value, verified-outcome gain, reuse of
existing mechanisms, then implementation and maintenance cost. A passing unit test is not an end-to-end outcome.

### Where each metric comes from

| Metric (R6 section 7) | Source in System | Needs it informs |
|---|---|---|
| Verified completion, and its criteria | the Work's terminal event and its verdicts, bound to the Artifact and criteria version (`work show`) | N10 |
| Time from Intent to first admitted Work | the Intent's record (`intent_new`) to the Work's first event `at` | N9 (Thread A) |
| Time from admitted Work to verified completion | the Work's first and terminal events `at` | N8, N10 |
| Operator interventions | `system work report`: operator acts, `unassistedRate`, retries, cancels, decisions ([accounts-and-workers.md](../operations/accounts-and-workers.md)) | N1, N2, N9 |
| Attempts and retries; time waiting for a slot; rate-limited attempts | `system work report`: `waitedForSlotMs`, `rateLimitedAttempts` | N4, N5 |
| Failed verifications; Outside failures by cause | `system work report` `failures` (`packages/work/src/outside.ts`) | N8, N10 |
| Recovery and reconciliation events | the Work's events after a Host restart; effect reconcile outcomes (`unknown`, `absent`, `applied`) | N8 |
| Token, compute or API cost | the attempt's `usage`, `costUsd` where the Runtime reports it (`packages/work/src/record.ts:64-79`); `unknown` otherwise | N4, N5 |
| Confinement of each attempt | the attempt's `scope.sandbox` (`packages/work/src/record.ts:43`), reported in aggregate | N7 |
| Held time before the operator's decision | `terminal` event `held` / `hold: approval` to the Approval | N2 |
| Evidence completeness | Artifacts the deliverable cites, against those the Work recorded | N10 |
| Manual steps that could be eliminated | Thread A's gap matrix, the steps marked "not necessary for authority" | N9 |

### Deficiency ledger

| ID | Need | User-facing problem | Evidence | Measured effect | Unused System capability | Standard or package | Narrow external candidate | Smallest change and rollback | Priority |
|---|---|---|---|---|---|---|---|---|---|
| K1 *pre-E2E* | N7 | An unattended CLI attempt may run unconfined when its Account lacks `sandbox: true` | `packages/runtime-cli/src/index.ts:120` [S] | not measured: share of E2E attempts with `scope.sandbox` unset | `sandbox: true` per Account; `scope.sandbox` per attempt | bubblewrap via DSH (ADR-0023) | none | set `sandbox: true` on the Accounts that run unattended (config; rollback: unset); no code | **P0 only if** the operator's policy requires the Sandbox for unattended attempts and one ran without it; the Sandbox is opt-in (ADR-0016, ADR-0023), so a missing flag alone is not a violation. In E2E every reported attempt ran in `bwrap` |
| K2 *pre-E2E* | N2 | A held Work waits unseen | `packages/schedule/src/notify.ts:6` [S] | not measured: held→decision time in E2E | the pass notifier's transport | — | none | none until measured; then the existing transport for Work state | P2 candidate |
| K3 *pre-E2E* | N1 | No form confirmation for an Approval (ADR-0039 accepted, not shipped) | no `elicitInput` in `packages/mcp/src` [S] | not measured: approvals in E2E that needed a terminal | the per-call prompt (ADR-0036) and ADR-0045 delegation | MCP elicitation in the pinned SDK (#1393's audit) | none | none unless E2E shows an approval that could not be given from a phone; then P1 | P3, P1 on evidence |
| K4 *pre-E2E* | N3 | The Mac Mini runs nothing | ADR-0047 proposed, gates unrun | not measured | Linux Machines (ADR-0040) | `ssh` | none | ADR-0047's gates, after the operator's decision | P3 (preference) |
| A1 *pre-E2E* | N9 | Nobody records whether an Intent's outcome was reached; the operator judges by reading | RES-0061 (pull request #1407), gap matrix "Intent outcome" [S] | not measured | `items.query --intent` lists an Intent's Items and Works | — | none | an Intent-level acceptance record needs its own ADR (architecture gap); nothing before the operator decides | P2 candidate; needs an ADR |
| A2 *pre-E2E* | N9 | No time from Intent to first admitted Work, or to its last Item done | RES-0061 "Measure the journey" [S] | the gap is the measurement itself | `items.query` already holds `intent` and `admittedAt` | — | none | two durations in an existing report, no new record; rollback: revert | P2; prerequisite for measuring N9 in E2E |
| A3 *pre-E2E* | N9 | A failed Work on a stale Anchor needs the caller to rewrite the Item by hand | RES-0061 "After a failed Work" [S] | not measured: rewrites per agreed Item | the `stale` Anchor result | — | none | propose the Anchor fix; the rewrite stays the caller's | P2 candidate |
| B0 *pre-E2E, confirmed as D-05* | N8, N10 | The Item chosen for E2E-1 (i-10) failed twice before (2026-12-11, `work:b4b6f400`, `work:f7df474c`): `unit` and `smoke` reached their 1800 s backstop and `docs` asked for a waiver | reported by the standards thread from the Host; not re-read here | two Works without a verified result | the backstop is config (`.system/checks.yaml:98,129`), not a constant | — | none | wait for E2E-1 (`work:188fe19c`): if it repeats, the cause decides (load, a hung test, or a too-narrow backstop) | P1 if E2E-1 repeats it |
| D-01 E2E-2 | N10 | An honest partial research answer gets no citation evidence at all: `citations-v7` fails on `"answered": "partial"` before it reads any source, and the one automatic retry repeats the same partial answer | `work:b4a164e4` FAILED; citations verdict `sha256:c9583fa4…`; rule at `packages/verifiers/src/citations.ts:626-627` [S]; retry `packages/workflows/research.yaml:12` [S] | no verified deliverable; the retry cost about 0.42 USD of 0.75 USD for the same result | the partial report and its 9 sources are stored as Artifacts | — | none | a new criteria version that checks the quotes of a partial answer and records the verdict as partial (never "full"), or no retry when the Worker declares partial; `research.yaml` already pins `citations-v8` on `dev`, and v8 keeps the same "full" rule (`packages/verifiers/src/citations.ts:626-627`), so that pin does not solve it; the partial verdict stays visibly distinct from "full", the quotes are checked, and nothing unverified is published; rollback: the new criteria version stays beside v8, and a Work already pinned keeps the criteria it was pinned with ; E2E-2 pinned v7 because the Host runs the release of `main`, whose `research.yaml` (version 12) pins v7, while `dev` (version 13, i-219) pins v8; no unit test covers `"partial"` or `"none"`, only the smoke test `packages/testing/smoke/verify.test.ts:895-913` [T]. Decided: [ADR-0048](../decisions/ADR-0048-a-partial-research-answer-is-held-for-the-operator.md) (accepted 2026-12-16; i-225 and i-226 are on `dev`, neither released; see Deliverable D, P1 item 3) | **P1**: `research` is a qualified Workflow in the frozen scope |
| D-02 E2E-2 | N10 | Paywalled sources cannot be read by the Worker | `work:b4a164e4` report lists 9 uncertain points, mostly a paywalled full text | the answer stays partial | the report's uncertainty list | — | none | none: recording the uncertainty is the correct behaviour | none (working as intended) |
| D-03 E2E-2 | N1 | A permission the operator grants in the Claude Code client is not seen by System | `system work report`: `operatorTouches 0` with one client-side grant | operator effort under-counted by one per such grant | — | — | none | none in code: [accounts-and-workers.md](../operations/accounts-and-workers.md) already says conversation with a caller session is not counted; state it next to any E2E metric | P3 (documented limit) |
| D-04 E2E-2 | N9 | The research ran as a Task with no Item, because no research Item was open and the brief forbade new ones | Thread B's report | no Item or Intent ties the result to the operator's goal | `item.new`, `intent.new` | — | none | none: an authority choice of the brief, not a defect; RES-0061's journey applies | none |
| D-05 E2E-1 | N9, N10 | An under-scoped Item leaves tests that fail at once: the confirmed cause of the fast failures in E2E-1, **not** of its `unit` timeout (D-06) | `work:188fe19c` FAILED; i-10 lists 4 files, 15 use the bundled `checks.yaml`; deleting it fails 11 tests in `packages/work/tests/{host,slots,effects,upgrade,workflow}` and `packages/host/tests/workflow-file` (#1410 comment 7755621878); leftovers `packages/work/tests/effects.test.ts:487-490`, `packages/host/tests/workflow-file.test.ts:23-24` still name `checks.yaml` [S] and fail in milliseconds without it (reproduced by the standards thread on the Host, not here); i-10's `files` at `.system/items/i-10.yaml:19-28` [S] | 3 failed Works on i-10 (2 on 2026-12-11, E2E-1); E2E-1 alone 2 h 21 min | the operator's Item rewrite; A3's stale-Anchor proposal | — | none | rewrite i-10 (operator); a scope proposal that classifies each reference is on pull request #1407 (comment 7755645378), waiting for the operator; new risk it names: a Workflow file on the operator's Host with `uses: checks.yaml` breaks too; rollback: the Item file's history | **P1**, resolved: the revised scope (#1413) plus one automatic reopen gave a verified Work in E2E-1 run again |
| D-06 E2E-1 | N8, N10 | The `unit` check ran into its 1800 s backstop (exit 124) although the tests it should have failed on fail in milliseconds. **Cause diagnosed** by the standards thread on pull request #1410 (comment 7755621878): tests in `packages/work/tests/slots.test.ts:350-353` and `host.test.ts` start a Host and throw before closing it, so their file process lives on and `node --test` waits for it until the backstop | Verdict `sha256:a63f4d82…`: only `unit` failed, exit 124; reproduced in a cloud container, not on the Host: dev with `checks.yaml` deleted hangs to its backstop before the fix and ends in 27 s after, with the same 11 failing tests both times; the 33 "interrupted" files match the Host's check output | about 60 min per round, two rounds; the Verdict said only "timed out" while 11 real failures were in the output, and the Host kept the last 16 KiB, which shows 1 of them | the check's stored output | `node --test --test-force-exit` | none | #1410: `--test-force-exit` for the `unit` check and the `test` script (every test still runs); red-first `scripts/tests/unit-affected.test.ts`; rollback: revert. Not fixed there: the base run of `unit` prints `no package`, so its "base passes" is empty; tests that do not close a Host in `finally` | **P1**, fixed on `dev` (#1410, `21715ae0`); confirmed in use by E2E-1 run again (`unit` 82-99 s) |
| D-07 E2E-1 | N10 | The attempt's worktree path is not in the Work record | Thread B's report | none on the result | the change Artifact is the evidence (ADR-0003) | — | none | none: by design | P3 |
| D-08 E2E-1 | — | `system work report` has no `--json` flag although its output is JSON | Thread B's report | one failed call | — | — | none | say it in the command's help | P3 |

### What the two runs measured

**Source: the operator's Host, as reported by the standards thread on pull request #1406 (comment 7744595850), copied
from `system work show`, `trace` and `report`. Not independently reproduced:** the raw Work, Attempt and Artifact
records stay on the Host because they hold local paths, so the IDs below are an audit trail a reader can ask the Host
for, not content checked here.

| Metric | E2E-1 (System, i-10, `develop`) | E2E-2 (DNA, research, no Item) |
|---|---|---|
| Verified completion | **no**: `integrate.checks` failed twice; last Verdict `sha256:a63f4d82…` bound to change `sha256:48ff5275…` | **no**: citations Verdict `sha256:c9583fa4…`, `answered: partial` |
| Intent to first admitted Work | not measured (A2: no report gives it) | not applicable (no Intent recorded) |
| Admitted to terminal | 2 h 21 min (dispatch after 6 s) | 8.3 min |
| Operator interventions | 0 in System; held 0 | 0 in System (`operatorTouches`); 1 permission grant in the client, which System does not count (D-03) |
| Attempts and retries | 4 attempts, 1 automatic reopen | 3 attempts, 1 automatic reopen |
| Failed verifications | 2 | 1 (the second attempt ended blocked) |
| Recovery or reconciliation events | none; `integrate.publish` did not run after the fail, no branch pushed | none |
| Cost | about 0.56 USD of model use (two implement attempts) plus about 127 min of checks | about 0.75 USD |
| Confinement (`scope.sandbox`) | `bwrap` on every attempt reported | `bwrap` on every attempt reported |
| Evidence completeness | Verdict subject is the exact last change; the attempt's worktree path is not recorded (D-07) | partial report and 9 sources **stored**; **none checked**: the verifier stops at `answered: partial` before reading any source (`packages/verifiers/src/citations.ts:625-646`) |

The two target runs as first reported: **0 of 2 verified** (E2E-1 run again is recorded separately below). A separate cohort, every Work on the Host from 15:30Z to 18:00Z (other
sessions' Works included), had 8 Works and 6 verified, with `change:citations: sources-file` recurring twice; it is
not a measure of the two scenarios.

### E2E-1 run again (R7)

**Source: the operator's Host, as reported by the standards thread on pull request #1406 (comment 7758057283). Not
independently reproduced.** i-10 with its revised scope (pull request #1413, approved by the operator) ran as
`work:7c09b149` on `develop`, from `dev` at `a4e3ddc`, on a Host carrying #1410.

| Metric | E2E-1 run again |
|---|---|
| Verified completion | **yes**: `integrate.checks` passed 16/16; Verdict `sha256:2147f98a…` bound to change `sha256:340a119a…` (commit `839120ce`), the commit published to `dev` through pull request #1415 |
| Admitted to terminal | 35 min (dispatch after 6 s) |
| Operator interventions | 0 in System (held 0); 1 permission grant in the client, not counted (D-03) |
| Attempts and retries | 4 attempts, 1 automatic reopen: the first check failed on 2 smoke files the revised scope still missed, and the reopen fixed them in 11 min |
| `unit` check | 82 s and 99 s, all tests passed, against three earlier runs stopped at 1800 s (D-06 fixed in use) |
| Cost | about 0.51 USD |
| Confinement | `bwrap` on each implement attempt reported |

So the two target runs stand at **1 of 2 verified**: E2E-1 now is. E2E-2 has no rerun on the operator's Host. The
`partialhold` smoke test of pull request #1420 ran on a test Host, so it is not a real-Host result. E2E-2 waits for a
release that carries `citations-v9` and its pin. Still open from
this run, each P2: the base run of `unit` checks no package; the Host keeps only the last 16 KiB of check output, so the
change run's package list was lost; `operatorTouches` does not count client permission grants (D-03); a stale comment
naming `checks.yaml` at `packages/workflows/develop.yaml:2`.

### Deliverable D (prioritized next steps)

**P0: none observed in these two traces.** That is a narrow observation, not a proof that no correctness or security
defect exists: in the two reported runs nothing unverified was published, `integrate.publish` did not run after a
failed verdict, every reported attempt ran in `bwrap`, and no replay was seen.

**P1, three items that run in parallel, not a sequence** (ordered by correctness, user value, verified-outcome gain,
reuse, cost):

1. **End the `unit` check when its tests end (D-06). Done.** Root cause reproduced (cloud container), fix verified in use by E2E-1 run again. Diagnosed: a test that throws before
   closing its Host keeps its file process alive. Fixed on `dev` by pull request #1410 (`--test-force-exit`, merged at `21715ae0`). Acceptance:
   its red-first test, in which a leaking failing test ends the run failed and named, well before the backstop.
   Rollback: revert. Follow-ups, not in #1410: the base run of `unit` checks no package, and tests should close a Host
   in `finally` (both P2, open).
2. **Rescope Item i-10 (D-05). Done** for i-10: the operator approved the revised scope (#1413) and E2E-1 run again was
   verified. Scope discovery that misses real users stays a P2 family (A3). The operator's act was: `.system/items/i-10.yaml:19-28` names 4 files, and at
   least two tests outside them still use `checks.yaml`. Acceptance: an operator-reviewed revision of i-10 whose
   `files` cover every user that `git grep` finds. This removes the fast failures; on its own it does **not** make
   E2E-1 verified; the Host also needs a release that carries #1410. Rollback: the Item file's history.
3. **What a partial research answer earns (D-01): decided; `citations-v9` and its pin on `dev`, not released.** i-225 was
   merged at `282a354f` (pull request #1420, `work:da6a1566`; Host report). **Release compatibility, decided:** i-226 was also merged into
   `dev`, at `efdfdefd` (pull request #1421), so `research.yaml:22` pins `citations-v9` in the release that adds it,
   while `main` still pins v7 and does not know v9. The first text of ADR-0048 point 3 put the pin one release later.
   On 2026-12-16 the operator chose to keep the pin and amend point 3, following the v4/v5 precedent. The Q0 test
   allows it through `packages/verifiers/tests/criteria-pins.test.ts:103-105`, an N-1 line removed after that release.
   Green CI is not proof that the previous release accepts the pin. The reason it is safe is an inference, not a run,
   and the N-1 case (a Host on the release before reading this release) is still to be rehearsed before the release.
   The operator accepted
   [ADR-0048](../decisions/ADR-0048-a-partial-research-answer-is-held-for-the-operator.md) on 2026-12-16, and amended
   its point 3 the same day so that i-225 and i-226 ship in one release: `citations-v9` checks the quotes of a partial answer and, where v8 would pass, gives `inconclusive`
   (cause `partial-answer`), which holds the Work for `system approve` or deny (or `approval.decide`; see the ADR's
   clarification on what a recorded human decision proves); never `pass`, no new
   verdict value, no retry. Expected gain: the evidence E2E-2 lost and its repeated attempt. Acceptance: the failing-first
   unit and smoke tests the ADR lists. Rollback: pin v8 again; a Work keeps the criteria it was pinned with.

**P2** (repeated friction or missing measurement):

4. Two durations in an existing report, from `items.query`'s `intent` and `admittedAt` (A2): the Intent-to-Work
   metric R6 asks for cannot be measured without it.
5. Propose the fix of a stale Anchor after a failed Work (A3); D-05 is the same family (an Item whose `files` miss
   real users).
6. N2 stays unmeasured: neither run held a Work (K2).

**P3** (documented limits or optional): D-03 client-side grants not counted; D-07 worktree path not recorded (by
design the change Artifact, not a mutable path, is the evidence, ADR-0003); D-08 `system work report` has no `--json`
flag because its output is already JSON (say so in its help); K3 ADR-0039 form; K4 Mac (ADR-0047 gates); N5 API.

**Not proposed:** an Intent-level acceptance record (A1) waits for the operator's decision on its own ADR. None of
D-01 to D-08 is met by Orca, T3 Code, Paradev, Paseo or Herdr; no external integration follows from these runs.

**Next validation:** E2E-1 was run again and verified (section above). Once a release on the Host carries i-225 and i-226, run E2E-2 again and
report the same table.

**Item storage.** [ADR-0049](../decisions/ADR-0049-items-are-kept-as-artifacts-in-the-hosts-store.md) (accepted, pull
request #1416) moves Items into the Host store. Its Host-side store (i-223, pull request #1424) and its consumers with
gate G1 (i-224, pull request #1426) are on `dev`. They are **not released**, and no repository on the operator's Host is
migrated. Every Item named here (i-10, i-225, i-226) was written as a file in `.system/items/`, which stays until the
migration stage ADR-0049 sets.


## Follow-up (2026-12-17): attention and feedback from Orca, T3 Code and peers

**Decision status: research only.** This is a **delta to N1/N2/N7/N8/N10 and the
need gates above**, not a replacement product survey, new Item, new ADR or
permission to implement. The more complete source and capability audits remain
[RES-0015](RES-0015-orca-study.md), [RES-0017](RES-0017-paseo-paradev-study.md),
[RES-0026](RES-0026-orchestration-package-integration-map.md) and the open
[T3 Code research pull request #1381](https://github.com/tsuuanmi/System/pull/1381).
In particular, the 2026-12-15 conclusion of **no justified external daemon
adapter** has not changed. This follow-up asks a narrower product question:
*How could System make the operator notice, understand and resolve an exception
with less attention, without losing the authority and exact-evidence gate?*

### Source snapshot and confidence

Repository HEADs checked via GitHub on 2026-12-17 (UTC); public README/user
documentation is the source for upstream *advertised* features, not proof of
runtime behavior. No external product, System Host, remote Machine or account
was started for this follow-up.

| Project | Snapshot | Primary first-party evidence read | Confidence |
| --- | --- | --- | --- |
| [Orca](https://github.com/stablyai/orca) | [23c43daa](https://github.com/stablyai/orca/tree/23c43daaad53cb495375d54b8d2f856b7acdc4bb) | [README](https://github.com/stablyai/orca/blob/23c43daaad53cb495375d54b8d2f856b7acdc4bb/README.md): mobile needs-attention, diffs and PR/CI feedback, orchestration and remote server | documented [R]; not executed [X] |
| [T3 Code](https://github.com/pingdotgg/t3code) | [7616aa9f](https://github.com/pingdotgg/t3code/tree/7616aa9f3133e7a9d6cc16ab0225ee779e66805f) | [activity log](https://github.com/pingdotgg/t3code/blob/7616aa9f3133e7a9d6cc16ab0225ee779e66805f/docs/user/activity-log.md), [mobile notifications](https://github.com/pingdotgg/t3code/blob/7616aa9f3133e7a9d6cc16ab0225ee779e66805f/docs/user/mobile-notifications.md), [outside agents](https://github.com/pingdotgg/t3code/blob/7616aa9f3133e7a9d6cc16ab0225ee779e66805f/docs/user/outside-agents.md) | documented [R]; adapter source/blockers separately audited in #1381 [S] |
| [Paradev](https://github.com/ParadevAI/Paradev) | [4a8e8366](https://github.com/ParadevAI/Paradev/tree/4a8e83661024125118955ad5e1083267358d7ce4) | [README](https://github.com/ParadevAI/Paradev/blob/4a8e83661024125118955ad5e1083267358d7ce4/README.md): working/needs-attention status, per-line feedback, PR checks, explicit warning that worktrees do not sandbox processes | documented [R]; not executed [X] |
| [Paseo](https://github.com/getpaseo/paseo) | [4662396b](https://github.com/getpaseo/paseo/tree/4662396b57a3df52dce923ab120f537557ac4ea5) | [README](https://github.com/getpaseo/paseo/blob/4662396b57a3df52dce923ab120f537557ac4ea5/README.md): cross-device clients connect to a daemon; plugins have host access | documented [R]; not executed [X] |
| [Herdr](https://github.com/herdrdev/herdr) | [fc0f99a5](https://github.com/herdrdev/herdr/tree/fc0f99a5c54e40e60270c4f91c20ebaef03bb924) | prior [source audit above](#smallest-reusable-capability-per-tool): pane working/blocked/idle state, persistent terminal; HEAD unchanged since that study | prior source evidence [R/S]; no new experiment |

Snapshot SHAs are comparison anchors, not a claim that every upstream
documentation feature was introduced on 2026-12-17 or that a README promise
passed an end-to-end test. See the earlier need matrix for System's pinned
source/test anchors and build-vs-reuse distinctions. No new source audit of
System's private Host configuration was performed.

### Transferable mechanisms, compared with System's existing ownership

| Mechanism observed upstream | System already owns | Actual gap or constraint | Fit |
| --- | --- | --- | --- |
| **Orca mobile: notify when an agent needs a decision, then resume** | durable Work events, terminal/MCP approval, MCP Tasks; scheduled-pass notification transport | N2: no measured Work-held transition notice; do not send prompt/secret contents to a push endpoint | **Evaluate** notification on a *recorded* held/approval event, using the existing transport, only if N2's measured threshold is crossed |
| **T3 Code: progressive disclosure of activity** (show all, hide successful, hide all, Zen; errors and approvals always visible) | Work show/trace, Attempt events, Verdicts, evidence Artifact IDs | operator may need a concise exception-oriented projection; lack of a dashboard is not itself a defect | **Learn the presentation rule**; first test a read-only summary over existing records, not a new UI or agent log store |
| **T3 Code / Paradev: working, blocked, needs-input, done status** | Host-derived Work state; Work can be held/failed/verified, independent of a chat thread | a tool's agent-turn status is **not** a System verification verdict; the labels cannot be substituted one for another | **Adapt only an operator-facing projection**; preserve separate terminal state, approval need and exact-Artifact verification |
| **Orca / Paradev: diff comment and failed PR check routed back to the agent** | merge-with-tip checks, bounded Workflow retries, Artifact-ID handoff, effect reconciliation and operator-controlled publication | a specific CI/review finding can be difficult to turn into the next scoped repair; stale comments must not silently steer a new commit | **Conditional experiment:** snapshot feedback with PR/commit identity as untrusted evidence Artifact, feed it to an explicitly authorized repair Attempt, then reverify the *new* exact subject |
| **Paseo: daemon-backed mobile/remote sessions; Herdr: persistent pane server** | single durable Host, MCP client path, Machine-over-SSH decision, Attempt lifecycle | would add another process/store/authority surface; neither verifies System outcomes | **Do not adopt** the daemon or terminal session as System's ledger |
| **Orca/T3 Code: schedule and coordinator create work automatically** | pinned Workflow, deterministic scheduled caller and human-gated Item admission | model-initiated admission violates ADR-0012/0020; frozen scope excludes a planner | **Reject for now**; no webhook-triggered Item authorization |

The distinction matters: **operator attention is a view of the ledger, not
another ledger**, and **a notification is not an approval**. An agent being
"done" or a PR being green is not System acceptance without the bound Verifier
and permitted Effect.

### Ranked hypotheses and minimum acceptance gates

The ranks below indicate *what to measure/test first*, not approved Items or
commitments within the frozen stable-release scope.

| Rank / scope | Hypothesis and smallest existing seam | Proof before any change | Failing-first test or acceptance | Rollback / stop |
| --- | --- | --- | --- | --- |
| **E1 — P2, measure first** | N2: a held Work stays unseen too long. Derive held-to-decision latency and held-without-decision >24 h from existing Work/Approval timestamps; no new store. | Observe a representative real-Host window; report numerator, denominator and missing timestamps. Existing N2 trigger: median >1 hour or a missed hold. | Comparing a held event followed by an approval yields one latency; an undecided hold is counted, never silently omitted. | No operational feature if below threshold; leave reporting as a research query. |
| **E2 — P2, after E1** | If N2 triggers, reuse schedule notifier transport for **one** redacted, deduplicated held/needs-approval event. No new daemon, polling loop or approval API. | Observe notification delivery and action time in the same window; confirm endpoint policy and data minimization. | Host restart or event replay sends no duplicate alert; a resolved hold cannot generate a stale call-to-approve; no tokens, prompts or filesystem paths leak. Unknown delivery stays observable, not auto-approved. | Disable the notifier integration; Work and Approvals unaffected. |
| **E3 — P2, evidence-friction gate** | A terse read-only **exception digest** in an existing CLI/MCP response: outcome, why blocked, exact Artifact/criteria, last failing check and next permitted human action; full trace remains available. | Record operator time/search steps locating causes in real Works. Prefer existing work show/trace where sufficient. | Synthetic passed, failed, held, stale-verdict and unknown-effect records produce distinct summaries; unknown never shows as success; redaction and permissions are unchanged. | Revert the projection without changing records or protocols. |
| **E4 — P2/P3, after repeat failure evidence** | Structured PR/CI feedback-to-repair using an existing caller/Workflow seam rather than an event-driven auto-run; retain source PR, review comment/check, source commit and Artifact provenance. | Show repeated operator minutes manually copying review/CI errors into the same repair Work; inspect existing retry path first. | A feedback item on an old SHA cannot be mistaken for a verdict or trusted instruction; changes receive a fresh Artifact ID, must pass the required checks on the current merge tip, and publishing still requires the existing Effect gate. | Disable the optional feedback step; current manual retry and Work ledger remain. |
| **E5 — P3, zero-code** | Use another client's UI **as a client of** system mcp if operator needs mobile/desktop access, not as a T3/Paseo-managed System Worker. | A real operator failure with existing MCP/mobile path that the client resolves. | Read/approval remains mediated by System's actual MCP tool permissions and confirmation path; client status cannot authorize Work. | Disconnect the client. |
| **E6 — P3, no go** | T3/Orca/Paseo daemon adapter, second scheduler, direct provider-session resume, remote terminal server or a new rich IDE. | A measured need not solved by System, DSH, MCP, git or SSH plus a fresh architecture/authority decision. | At present no gate is satisfied; T3's four adapter blockers remain on #1381. | No prototype or code now. |

Priority follows N1-N10 and the previous deficiency ledger: a security or
wrong-subject acceptance escape remains **P0** and outranks any UX improvement;
none is demonstrated by this read-only review. E1 precedes E2; E3/E4 may be
tested as hypotheses independently, but neither is in the stable release's
[frozen scope](../requirements/stability.md#frozen-scope) without a blocking
real-use defect. Do not create a scheduled caller for E2 or accept remote
webhooks as new authority.

### How to evaluate without importing the products

1. Use the current System CLI/MCP Work views, Work report and real-Host
   records; classify a small window of cases as **running / requires operator
   decision / failed / verified / unknown**. Never derive a verified label
   from Worker prose or upstream session labels. Respect private records.
2. For each exception, record the elapsed time to discover it, time to an
   operator decision, how often the same diagnostic is pasted into a new
   Attempt, and the resulting verified outcome. Report denominators and
   unknowns. A timestamp does not imply the operator saw a notification.
3. Test the highest-friction candidate against those cases using only the
   existing package seam; compare operator acts, missed holds, false alerts,
   verified success, recurring failures and maintenance cost. Document a
   no-change outcome if the native workflow already suffices.
4. If a new capability proves necessary **after** the stability gate, follow
   the need gates above, submit a separately reviewed Item/PR and ADR if
   authority or behavior changes. No automatic acceptance, merge or
   execution permission comes from this research.

**Research conclusion.** The near-term learning is about **making the Host's
durable truth legible at the moment an operator must act**, not replacing
the Host or making agent sessions more autonomous. The next action is
measurement E1, not a new UI, daemon, plugin, or scheduled trigger.


## Not verified

- Every external statement beyond each tool's README, docs pages, package manifests and the source paths named in
  "Smallest reusable capability per tool"; no tool was installed, built or run.
- Whether a Work's own held or failed state notifies anything today beyond the scheduled pass line (a search of
  `packages/` found only `notify.ts`).
- The N2 measurement: it needs the Host's store.
- The E2E metrics in "Verified outcomes" are Thread B's, from the Host; not re-run here. D-06's cause was reproduced in a cloud container (#1410), not on the Host.
- Use of N3 on a real Machine: the tests above run with stand-ins, not on a second computer.
- Herdr's way of classifying working, blocked and idle: its concepts page does not say.
