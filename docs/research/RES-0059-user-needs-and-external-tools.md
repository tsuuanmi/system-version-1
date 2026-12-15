---
id: RES-0059
type: research
status: active
date: 2026-12-15
summary: The operator's needs (control from any device, several machines, Accounts, providers and projects, parallel work, recovery, Intent to verified outcome) matched to what System does today with source anchors, and Orca, T3 Code, Paradev, Paseo and Herdr re-read at their 2026-12-15 heads - every need is met, decided or out of the frozen scope, so no integration is proposed; reuse paths that need no System code and the triggers that reopen each tool are listed.
related: [ADR-0005, ADR-0007, ADR-0012, ADR-0016, ADR-0020, ADR-0023, ADR-0036, ADR-0040, ADR-0043, ADR-0045, RES-0015, RES-0017, RES-0025, RES-0053, RES-0057]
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
  at the head below. **None was run.** Statements about their internals beyond their own pages are "not stated".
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

Common to all five, and the reason none can be a System plugin as they are: each brings its own long-lived server and
its own UI, runs agents as the user with no sandbox (Paradev: worktrees "don't sandbox processes"; Herdr's docs
describe no isolation), records completion as the agent's or user's word rather than a verdict on an exact
Artifact ([RES-0017](RES-0017-paseo-paradev-study.md#across-the-four-projects)), and lets something other than the
operator approve (RES-0015, RES-0017 "Not to take"). Taking one in whole would add a second Work ledger, approval path
or verdict, which pull request #1391's own boundaries forbid.

## Needs matrix

Status: **met** (shipped and used), **decided** (an accepted ADR settles how; not all built), **partial**, **out**
(outside the frozen scope).

| # | Need and desired outcome | System today (anchor) | Status | Best external candidate | Recommendation |
|---|---|---|---|---|---|
| N1 | Start, inspect and approve the same Work from phone, laptop or desktop | `system mcp` in Claude clients: Work as an MCP Task ([ADR-0037](../decisions/ADR-0037-a-submitted-work-is-an-mcp-task.md)), approvals through MCP ([ADR-0036](../decisions/ADR-0036-an-approval-may-come-through-system-mcp.md), [ADR-0045](../decisions/ADR-0045-approvals-through-mcp-may-skip-the-prompt.md)); per-client behaviour measured in [mcp-clients.md](../operations/mcp-clients.md) | met | Orca/Paseo/T3 phone apps | **Reuse what exists.** Each candidate is a second UI. Known gap is in the client, not System: the desktop app following a remote-control session shows no elicitation form (mcp-clients.md); ADR-0045's profile switch is the answer already taken |
| N2 | Be told when a Work needs me (held, approval, failed) without watching | The scheduled pass notifier posts one line to `SYSTEM_SCHEDULE_NOTIFY_URL` / `_COMMAND` (`packages/schedule/src/notify.ts`); no notifier on a Work's own state change was found | partial | Orca phone push, Herdr "blocked" state | **Measure first.** If held Works are found late, point the existing notifier URL at a push service the operator already uses (0 System code); a Work-state notifier would be a small change in `@system/work`, not a tool |
| N3 | Run work on the workstation, server or Mac Mini, not only the Host's machine | [ADR-0040](../decisions/ADR-0040-a-step-may-run-on-another-machine-over-ssh.md): one batch `ssh` per step, no server there, pinned host keys; built for a web Account's browser ([machines.md](../operations/machines.md)); checks and CLI attempts after the stable release. The Host is Linux-only (`packages/work/src/host-lock.ts`, `packages/schedule/src/lock.ts` abstract Unix sockets); a Machine needs Xvfb and `dpkg-deb` | decided; Mac Mini unserved | Orca `orcad`, Herdr remote server, Paseo daemon | **Build per ADR-0040, after the stable release.** All three candidates install a long-lived server on the other machine, which ADR-0040 decision 4 rejects. Herdr's two rules match System's: an unknown or changed host key needs attention, and background reconnects never install. Open question for the operator: what the Mac Mini is for (a client only, or an execution Machine, which needs a non-Linux sandbox decision) |
| N4 | Use several Claude, ChatGPT and Gemini Accounts by quota | Routing by Headroom before the limit (`packages/work/src/headroom.ts`), quota readers (`packages/runtime-cli/src/quota.ts`), [accounts-and-workers.md](../operations/accounts-and-workers.md) | met | Orca account switching on a limit | **Keep System's.** Switching after the limit is weaker than routing before it (RES-0015) |
| N5 | Use Claude Code, Codex, Antigravity, web models and API-based workers | Adapters `claude-code`, `codex`, `antigravity` (`packages/runtime-cli/src/adapters/`), web Runtime for ChatGPT and Gemini (`packages/runtime-web`); API keys excluded ([ADR-0005](../decisions/ADR-0005-subscription-tokens-for-workers.md): the operator has none) | met except API | ACP (Orca uses it for Antigravity only) | **No action here.** ACP belongs to pull request #1393. An API Worker needs an ADR replacing ADR-0005 once the operator holds a key and a task needs it |
| N6 | Work across System, DNA and personal projects with separate context and audit | One Host serves many repositories; each has `.system/items/` and `.system/repository.yaml` ([using-system.md](../operations/using-system.md)); DNA is the second repository (PLAN.md, DF); any git host ([ADR-0043](../decisions/ADR-0043-publishing-needs-no-forge.md)) | met | none better | **Keep.** A graph across repositories is out of the frozen scope |
| N7 | Many agents in parallel without collisions | A worktree per Attempt and a bubblewrap Sandbox ([ADR-0016](../decisions/ADR-0016-the-gate-is-enforced-by-reachability.md), [ADR-0023](../decisions/ADR-0023-the-sandbox-is-dshs-sandbox-local-with-a-local-patch.md)); merge re-check bound to the Artifact | met | Paradev, Orca, T3 worktrees | **Keep System's.** All three isolate files only; System isolates the process too ([RES-0053](RES-0053-parallel-coding-agent-mechanisms.md) ranks what is still missing) |
| N8 | Nothing lost on a disconnect, crash or update | One long-lived Host ([ADR-0007](../decisions/ADR-0007-one-long-lived-host.md)), Works carried on after restart, MCP reconnect ([recovery.md](../operations/recovery.md)); a step re-runs from Artifacts, never resumes a session ([ADR-0020](../decisions/ADR-0020-the-scheduled-session-is-a-deterministic-caller.md)) | met | Herdr persistent terminals | **Not take.** Herdr keeps an interactive terminal alive for a person; System's Workers are headless and need no terminal, and Herdr says its processes do not survive a restart either |
| N9 | Give a vague idea and get scoped, accepted work | `plan` and `brainstorm` Workflows, Items, the caller picks and submits ([ADR-0012](../decisions/ADR-0012-host-carries-works-on-never-picks-items.md)) | partial (by design) | Orca coordinator (retired upstream) | **Keep.** A planner that admits Work and a structured Intent schema are out of the frozen scope |
| N10 | Trust the outcome, not "agent done" | Verdicts bound to an Artifact ID and criteria version ([RES-0057](RES-0057-verification-research.md)) | met | none: no candidate verifies the exact commit (RES-0017) | **System's own.** Nothing to reuse |

Anchor links to ADRs use their file names at `59c047c`; `python3 scripts/docs.py check` verifies they resolve.

## Build-versus-reuse decisions

1. **No integration, adapter or plugin from these five tools** now or as a stable-release prerequisite. N1-N10 are met,
   decided by an accepted ADR, or out of the frozen scope. No need was found that one of them meets and System cannot.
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
and the specification pins the behaviour. The five tools are applications: none publishes a library of its parts.
Their SDKs (`@getpaseo/client`, Paradev's `@superset_sh/sdk`) and sockets (Herdr) are clients of their own running
daemon, so "part of the tool" means running the whole daemon beside the Host, with its store, its unsandboxed agents
and its release pace, and writing an adapter to it (estimated at 700 to 1,100 lines for T3 Code in RES-0058). Three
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

## Acceptance tests (measurable, from use, not from this page)

- N1: an Approval given from the phone app reaches the Work's record (`work show`) with no terminal touched; count per week.
- N2: time from a Work becoming held to the operator acting, from the Work record; reopen N2 if the median exceeds an hour in the stability window.
- N3: after the stable release, one `develop` step whose checks run on a Machine ends with the same verdict as on the Host.
- N4/N5: Outside failures per 10 Items from `work report` do not rise when an Account hits its limit.
- N7/N10: Escaped defects per merged Item, as recorded under RES-0057.

## Not verified

- Every external statement beyond each tool's README and docs pages; no tool was installed or run, no source file read.
- Whether a Work's own held or failed state notifies anything today beyond the scheduled pass line (a search of
  `packages/` found only `notify.ts`).
- Herdr's way of classifying working, blocked and idle: its concepts page does not say.
