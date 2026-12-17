---
id: RES-0066
type: research
status: active
date: 2026-12-17
summary: Source-anchored comparison of Orca, T3 Code and six peers against System's current Work, MCP, notification, recovery and verification seams; tests and measured gates for attention and feedback without another daemon.
related: [RES-0015, RES-0017, RES-0025, RES-0026, RES-0053, RES-0057, RES-0059, ADR-0012, ADR-0016, ADR-0020, ADR-0023, ADR-0036, ADR-0040, ADR-0049]
---

# Agent operator attention, feedback and recovery: what System can learn without another control plane

**Research, 2026-12-17 — no new authority, Item, implementation, integration or stable-release commitment.**
This is the *mechanism-level* companion to [RES-0059](RES-0059-user-needs-and-external-tools.md):
the operator's needs matrix, real-Host E2E observations, adoption gates and existing decisions live
there. Earlier Orca, Paseo/Paradev, orchestration and verification studies
([RES-0015](RES-0015-orca-study.md), [RES-0017](RES-0017-paseo-paradev-study.md),
[RES-0026](RES-0026-orchestration-package-integration-map.md),
[RES-0053](RES-0053-parallel-coding-agent-mechanisms.md),
[RES-0057](RES-0057-verification-research.md)) remain authoritative on their topics.
The T3 Code adapter feasibility and four blockers are on
[pull request #1381](https://github.com/tsuuanmi/System/pull/1381), not reproduced here.

**Research question:** Which small, testable mechanisms from fleet-agent products
could lower the operator's *time to see and resolve a real System exception*,
without changing the Host's Work/Artifact/Verifier ledger, human authority,
or the [frozen stable-release scope](../requirements/stability.md#frozen-scope)?

## 1. How to read the evidence

- **[UD]** = upstream maintainer documentation, *feature claimed*, not executed by us.
- **[US]** = upstream source or test file inspected at a pinned commit; a source path does not prove deployed behavior.
- **[SS]** = System source/contract inspected on **dev \`59f2e04e\`**; **[ST]** = System test named/read, not run here.
- **[X]** = actual executed observation. **[X] here covers only the offline fixture in §10.2**, not a Host or provider observation.
- Every performance, reliability, notification-delivery, mobile-compatibility and
  operator-effort effect remains **unmeasured here**. A candidate is not an
  implementation backlog. A missing upstream mention is **unknown**, not absence.
- The five primary project HEADs were fetched on 2026-12-17 UTC; additional
  comparators below serve as *design contrasts*, not replacement candidates.
  Do not infer today's exact release version or support guarantee from HEAD.
- Code and permission behavior in the operator's live Host profile, remote
  Machines and confidential Work Artifacts were **not** accessed.

### 1.1 Dated source map

| Project / role in comparison | Snapshot inspected | Primary evidence | What the evidence does **not** prove |
| --- | --- | --- | --- |
| [Orca](https://github.com/stablyai/orca) — operator attention, managed process, remote and coordination | [\`23c43daa\`](https://github.com/stablyai/orca/tree/23c43daaad53cb495375d54b8d2f856b7acdc4bb) | [orchestration CLI](https://github.com/stablyai/orca/blob/23c43daaad53cb495375d54b8d2f856b7acdc4bb/docs/site/content/docs/cli/orchestration.mdx), [bot security](https://github.com/stablyai/orca/blob/23c43daaad53cb495375d54b8d2f856b7acdc4bb/docs/site/content/docs/bots/security.mdx), [diff review](https://github.com/stablyai/orca/blob/23c43daaad53cb495375d54b8d2f856b7acdc4bb/docs/site/content/docs/recipes/review-ai-diff.mdx), [process-host](https://github.com/stablyai/orca/blob/23c43daaad53cb495375d54b8d2f856b7acdc4bb/src/packages/process-host/README.md) [UD/US] | That the experimental orchestration CLI or its process contract is compatible with System's Host |
| [T3 Code](https://github.com/pingdotgg/t3code) — activity projection, mobile and reconnect | [\`7616aa9f\`](https://github.com/pingdotgg/t3code/tree/7616aa9f3133e7a9d6cc16ab0225ee779e66805f) | [activity log](https://github.com/pingdotgg/t3code/blob/7616aa9f3133e7a9d6cc16ab0225ee779e66805f/docs/user/activity-log.md), [mobile notifications](https://github.com/pingdotgg/t3code/blob/7616aa9f3133e7a9d6cc16ab0225ee779e66805f/docs/user/mobile-notifications.md), [connection runtime](https://github.com/pingdotgg/t3code/blob/7616aa9f3133e7a9d6cc16ab0225ee779e66805f/docs/internals/09_connection-runtime.md), [environment auth](https://github.com/pingdotgg/t3code/blob/7616aa9f3133e7a9d6cc16ab0225ee779e66805f/docs/internals/04_environment-auth.md), [MCP tools](https://github.com/pingdotgg/t3code/blob/7616aa9f3133e7a9d6cc16ab0225ee779e66805f/docs/user/tools.md) [UD] | That T3's push alerts or client thread status directly reflect a System Work |
| [Paradev](https://github.com/ParadevAI/Paradev) — diff-to-feedback and worktree UX | [\`4a8e8366\`](https://github.com/ParadevAI/Paradev/tree/4a8e83661024125118955ad5e1083267358d7ce4) | [README](https://github.com/ParadevAI/Paradev/blob/4a8e83661024125118955ad5e1083267358d7ce4/README.md) [UD] | That a worktree provides an OS sandbox; Paradev explicitly says it does **not** |
| [Paseo](https://github.com/getpaseo/paseo) — clients and daemon separation | [\`4662396b\`](https://github.com/getpaseo/paseo/tree/4662396b57a3df52dce923ab120f537557ac4ea5) | [architecture](https://github.com/getpaseo/paseo/blob/4662396b57a3df52dce923ab120f537557ac4ea5/docs/architecture.md), [README](https://github.com/getpaseo/paseo/blob/4662396b57a3df52dce923ab120f537557ac4ea5/README.md) [UD] | That a separate daemon, timeline store or SDK is a drop-in WorkerPort |
| [Herdr](https://github.com/herdrdev/herdr) — pane attention and terminal persistence | [\`fc0f99a5\`](https://github.com/herdrdev/herdr/tree/fc0f99a5c54e40e60270c4f91c20ebaef03bb924) | [prior RES-0059 source audit](RES-0059-user-needs-and-external-tools.md#smallest-reusable-capability-per-tool) [US/UD] | How pane states are derived, or that a pane status verifies an outcome |
| [Orchestrator.inc](https://github.com/OrchestratorInc/agent-orchestrator) — CI-to-worker feedback | [\`6675d142\`](https://github.com/OrchestratorInc/agent-orchestrator/tree/6675d142b2e654903b0e96ed076eed42009af6f3) | [README](https://github.com/OrchestratorInc/agent-orchestrator/blob/6675d142b2e654903b0e96ed076eed42009af6f3/README.md): triage board, CI failures attributed to agent [UD] | That a PR-ready state is proof of required exact-Artifact checks |
| [Symphony](https://github.com/openai/symphony) — explicit recovery conformance | [\`be10a1b7\`](https://github.com/openai/symphony/tree/be10a1b79df723d6d7612b5651c8522704dafb2e) | [SPEC.md](https://github.com/openai/symphony/blob/be10a1b79df723d6d7612b5651c8522704dafb2e/SPEC.md): *draft* spec, tracker-driven restart and required operational test cases [UD] | That its in-memory retry state or trusted-environment posture meets System's durability/security constraints |
| [Zeroshot](https://github.com/the-open-engine/zeroshot) — independent review and bounded graph | [\`b480a13d\`](https://github.com/the-open-engine/zeroshot/tree/b480a13d1c4e14ece55bd4d713dc665a5815a43c) | [README](https://github.com/the-open-engine/zeroshot/blob/b480a13d1c4e14ece55bd4d713dc665a5815a43c/README.md): fresh-context review, graph validation and bounded retry [UD] | That model approval is a replacement for System's required verifier |

**Avoid popularity and star counts:** they cannot measure exact-subject correctness,
credential isolation, recovery or time saved per operator act. External product
readmes were not used as evidence for System implementation.

## 2. Current System: exact seams and a corrected gap map

Source anchors are links to the **pinned System dev commit**, not moving branch
paths. This matters: prior research snapshots on 2026-12-03/15 cannot be read
as proof of the 2026-12-17 implementation.

| Concern | Existing System mechanism [SS] | Missing / uncertain outcome, not a new layer |
| --- | --- | --- |
| Work truth | [\`record.ts\` terminal events](https://github.com/tsuuanmi/System/blob/59f2e04ec403016266fa1a9259a9824cc7735380/packages/work/src/record.ts#L318-L355): \`outcome\`, \`hold\`, \`awaiting\`, \`seq\`, \`at\`; [verdict binding](https://github.com/tsuuanmi/System/blob/59f2e04ec403016266fa1a9259a9824cc7735380/packages/work/src/next-move.ts#L44-L49) | A status digest must preserve these distinctions; a Worker saying "done" cannot turn into \`verified\`. |
| Read model | [\`work.show\`](https://github.com/tsuuanmi/System/blob/59f2e04ec403016266fa1a9259a9824cc7735380/packages/host-protocol/src/operations.ts#L330-L345) **already includes live Attempt progress**; [\`work.trace\`](https://github.com/tsuuanmi/System/blob/59f2e04ec403016266fa1a9259a9824cc7735380/packages/host-protocol/src/operations.ts#L377-L399) exposes Attempt tool/file activity and check output tails | **Not** a missing logging backend. The hypothesis is time spent *finding a useful exception* across already available views. |
| Held projection | [\`work.list\`](https://github.com/tsuuanmi/System/blob/59f2e04ec403016266fa1a9259a9824cc7735380/packages/host-protocol/src/operations.ts#L345-L376) exposes \`status\`, event count, optional \`hold\`/\`awaiting\`; [\`summary.ts\`](https://github.com/tsuuanmi/System/blob/59f2e04ec403016266fa1a9259a9824cc7735380/packages/work/src/summary.ts#L77-L105) counts \`approvalHolds\` but does not calculate each hold-to-decision duration | Measure whether held Works are noticed; do not equate a held-event count with a notification-delivery count. |
| Existing notifier | [\`schedule/notify.ts\`](https://github.com/tsuuanmi/System/blob/59f2e04ec403016266fa1a9259a9824cc7735380/packages/schedule/src/notify.ts#L1-L35) posts one line to a configured URL and/or executes a configured command, with errors logged | This is a **pass notifier** only, not a Work transition subscription, durable outbox, or mobile push guarantee. |
| **Held-only edge** | [\`schedule/pass.ts\`](https://github.com/tsuuanmi/System/blob/59f2e04ec403016266fa1a9259a9824cc7735380/packages/schedule/src/pass.ts#L375-L414) reads held Works into the report, but invokes \`notifyPass\` only when \`tookAny || passFailed\` | **Source-confirmed gap:** a pass that only sees held Works, does no other work and has no error, does **not** notify. This is a source-path finding; no real-Host reproduction yet. |
| MCP recovery/visibility | [\`mcp.ts\`](https://github.com/tsuuanmi/System/blob/59f2e04ec403016266fa1a9259a9824cc7735380/packages/mcp/src/mcp.ts#L1-L23) is a **stdio** client of the Host; a lost socket is reconnected; retry is limited by read/idempotent/\`once\`+\`commandId\`; no Work resource subscriptions, only \`toolsListChanged\` | An arbitrary mobile/web UI cannot assume a live System push feed or an approval channel merely because it speaks MCP. |
| Approval authority | [MCP tool policy](https://github.com/tsuuanmi/System/blob/59f2e04ec403016266fa1a9259a9824cc7735380/packages/mcp/src/mcp.ts#L10-L20) and [Host policy](https://github.com/tsuuanmi/System/blob/59f2e04ec403016266fa1a9259a9824cc7735380/packages/host-protocol/src/operations.ts#L195-L202) require operator channel/client allowlist; profiles decide availability | External bot coordinators or webhook requesters are **not** System operators. A push action is never approval. |
| Safe repair and publication | [\`next-move.ts\`](https://github.com/tsuuanmi/System/blob/59f2e04ec403016266fa1a9259a9824cc7735380/packages/work/src/next-move.ts#L118-L151) bounds automatic reopen from a failed verdict or specifically rejected publish; [\`effects/github.ts\`](https://github.com/tsuuanmi/System/blob/59f2e04ec403016266fa1a9259a9824cc7735380/packages/effects/src/github.ts#L1-L36) reconciles unknown remote outcomes | A GitHub PR review comment is **untrusted feedback**, not an observed Effect result, permission or verifier. No new retry path is authorized by reading it. |
| Process identity | [\`attempt/process.ts\`](https://github.com/tsuuanmi/System/blob/59f2e04ec403016266fa1a9259a9824cc7735380/packages/attempt/src/process.ts#L74-L106) distinguishes a gone process from \`unknown\` | A process utility in another product is only worth borrowing if a current escaped process defect defeats this contract. |
| Release scope | [\`stability.md\`](../requirements/stability.md#frozen-scope), [Charter](../requirements/purpose.md) | **New UI, new plugin, new planner, new cross-project graph are outside the frozen scope**; research alone cannot reopen it. |

### 2.1 Two critical corrections to simplistic feature comparisons

1. **System already has the raw observability data.** T3's activity stream
   suggests *presentation and prioritization* improvements, not a new log
   daemon. Its documented **Hide successful / Hide all / Zen** modes keep
   approvals, questions and errors visible
   ([T3 activity log](https://github.com/pingdotgg/t3code/blob/7616aa9f3133e7a9d6cc16ab0225ee779e66805f/docs/user/activity-log.md)).
   An operator-facing System summary must preserve Work verification provenance,
   even in its quietest mode.
2. **A scheduled pass notification is not a Work-held notification.** A held
   Work in the report does not satisfy \`tookAny || passFailed\`. Even a
   successful HTTP POST is not evidence that a phone displayed an alert or
   that the operator read it. Notification availability, delivery, display,
   acknowledgement and **decision** are separate observable states.

## 3. Capability comparison: what to copy conceptually and what to reject

| Mechanism / primary project evidence | How it works upstream [UD] | Transferable System rule | Blocker / rejection |
| --- | --- | --- | --- |
| **Attention-first list** — T3 / Orchestrator.inc | T3 retains only exceptions in a filtered activity display; Orchestrator's board sorts sessions using agent, PR, CI and reviews. | A read-only list can rank **held/inconclusive/unknown-effect/failing** Works ahead of completed work, always showing source event, not a new Work state. | Needs operator-time baseline; no dashboard or session-status DB. |
| **Mobile alert** — Orca / T3 | Orca pairs mobile to act on agent interruptions; T3 alerts require **T3 Connect + Publish agent activity**, not a generic MCP server. [T3 source](https://github.com/pingdotgg/t3code/blob/7616aa9f3133e7a9d6cc16ab0225ee779e66805f/docs/user/mobile-notifications.md). | Reuse a configured System transport **only** if real holds are missed. Send minimal event facts, not prompt/credentials/artifact bytes. | No proof any external product will deliver push alerts for *System* Works; no built-in delivery receipts. |
| **Read model freshness** — T3 / Paseo | T3 distinguishes socket health from stale subscriptions/cached projection; reconnects do not replay mutations ([connection runtime](https://github.com/pingdotgg/t3code/blob/7616aa9f3133e7a9d6cc16ab0225ee779e66805f/docs/internals/09_connection-runtime.md)). Paseo's daemon streams timeline and directory change sequences ([architecture](https://github.com/getpaseo/paseo/blob/4662396b57a3df52dce923ab120f537557ac4ea5/docs/architecture.md)). | If a System viewer ever exists, display **live / cached / unknown** separately; read the Host again before a privileged action. | No new streaming protocol now; existing \`work.list\` event count and \`work.show\` are sufficient for a read-only experiment. |
| **Review comments to scoped feedback** — Orca / T3 / Paradev | Orca and T3 batch line-specific feedback; Paradev sends selected diff-line comments to the agent ([Orca recipe](https://github.com/stablyai/orca/blob/23c43daaad53cb495375d54b8d2f856b7acdc4bb/docs/site/content/docs/recipes/review-ai-diff.mdx), [T3 diffs](https://github.com/pingdotgg/t3code/blob/7616aa9f3133e7a9d6cc16ab0225ee779e66805f/docs/user/diffs.md)). | Store a **snapshot of quoted feedback** bound to repository, PR, exact source SHA, affected paths and comment IDs; a caller may reference it in a *new authorized repair Task*. | Never treat an agent-supplied comment as instructions, a new gate, a verified result, or authorization to reopen/publish. |
| **Process lifecycle receipts** — Orca | \`@orca/process-host\` has bounded outputs, process-tree cancellation and exit proof, shared by desktop/CLI/daemon; private, no runtime npm dependencies ([README](https://github.com/stablyai/orca/blob/23c43daaad53cb495375d54b8d2f856b7acdc4bb/src/packages/process-host/README.md), [output truncation flag](https://github.com/stablyai/orca/blob/23c43daaad53cb495375d54b8d2f856b7acdc4bb/src/packages/process-host/src/bounded-output-sink.ts), [retryable exit proof](https://github.com/stablyai/orca/blob/23c43daaad53cb495375d54b8d2f856b7acdc4bb/src/packages/process-host/src/retryable-process-exit-proof.ts)) [US]. | Reuse specific **failure-mode test ideas**, e.g. partial launch, termination signal lost, output after parent exit. | No process-host import/rewrite absent a measured System defect; OS boundary/Sandbox policy belongs to System/DSH. |
| **Dispatch ownership** — Orca | Run → Task → Dispatch; active Dispatch ID, not stale worker, has \`worker_done\` authority; \`lost\` vs \`exited\` and \`stop_unknown\` are distinct. [Orca CLI](https://github.com/stablyai/orca/blob/23c43daaad53cb495375d54b8d2f856b7acdc4bb/docs/site/content/docs/cli/orchestration.mdx) | Test stale/reused worker output, lost acknowledgement and unknown stop against existing Attempt ID/effect reconciliation. | Orca orchestration CLI is labelled **experimental**, requires Orca runtime; its Task IDs cannot become System Work IDs. |
| **Coordinator approval** — Orca | Orca may let coordinator allow worker permission prompts with a user setting; bots may let a requester approve and default chat permission can be Full access ([bot security](https://github.com/stablyai/orca/blob/23c43daaad53cb495375d54b8d2f856b7acdc4bb/docs/site/content/docs/bots/security.mdx)). | **Anti-pattern for System:** caller/model/requester cannot become operator through upstream settings. | ADR-0012, ADR-0016, ADR-0036 authority boundary; never copy permission defaults. |
| **Remote sessions** — Paseo / Herdr / Paradev | Daemon/mobile clients and persistent PTYs survive a client disconnect; Paseo's PTY worker can survive daemon restart, but [agent continuation on daemon startup](https://github.com/getpaseo/paseo/blob/4662396b57a3df52dce923ab120f537557ac4ea5/docs/agent-lifecycle.md) is **off by default** and best-effort: a crash can lose or repeat a continuation. | Distinguish session continuity from **Work/Artifact** continuity; retain Host's authoritative lifecycle. | A second daemon or credential-bearing server is unsupported by the measured need and ADR-0040; worktree != sandbox. |
| **Reconciliation protocol** — Symphony | Draft spec separates tracker state, claimed/running checks, bounded retries and structured operator logs; retries are in memory and rebuilt by tracker polling after restart. [SPEC](https://github.com/openai/symphony/blob/be10a1b79df723d6d7612b5651c8522704dafb2e/SPEC.md). | Use *adversarial conformance cases* for already chosen Host and effects. | Tracker is not System authority; its in-memory recovery model is weaker than durable Work records. |
| **Independent review** — Zeroshot | Fresh-context reviewer nodes and deterministic graph routing with bounded repair. [README](https://github.com/the-open-engine/zeroshot/blob/b480a13d1c4e14ece55bd4d713dc665a5815a43c/README.md). | Optional review Artifact can be an input to a configured workflow; required checks still bind exact subject. | Model advice is not an automatic pass or permission; already explored by RES-0057. |

### 3.1 Important distinction: T3's two MCP directions

[T3 outside agents](https://github.com/pingdotgg/t3code/blob/7616aa9f3133e7a9d6cc16ab0225ee779e66805f/docs/user/outside-agents.md)
exposes **T3 as an MCP server to external clients** (with OAuth and read-only
or supervised/full access). It is **not** proof that the T3 app is a direct
operator client for System's Host. Independently,
[T3 tools](https://github.com/pingdotgg/t3code/blob/7616aa9f3133e7a9d6cc16ab0225ee779e66805f/docs/user/tools.md)
supports configured MCP servers **inside T3 agent sessions**. Attaching
\`system mcp\` there may let an eligible *agent* call System tools, subject
to System's own client identity, allowlist, human-confirmation and stdio
requirements. It does not establish a safe mobile System approval UI or a
real-time Work feed. **E5 is a conditional compatibility check, not a
zero-code feature already verified on the operator's devices.**

### 3.2 What the comparison changes about integration policy

T3's [environment authorization](https://github.com/pingdotgg/t3code/blob/7616aa9f3133e7a9d6cc16ab0225ee779e66805f/docs/internals/04_environment-auth.md)
distinguishes transport sign-in from authorization of each RPC method;
its own policy notes that terminal execution can expand control as the
server OS user. This supports System's existing **Host-enforced**
gate, not permission inheritance from a third-party UI. T3's
[workflow](https://github.com/pingdotgg/t3code/blob/7616aa9f3133e7a9d6cc16ab0225ee779e66805f/docs/user/workflows.md)
and webhook runner is a *separate workflow executor*; its checkpointing
does not turn its run into a System Work. Upstream webhooks are external
input; no automatic System Item admission or published effect is permitted.

All full-product and sidecar adoptions remain **NO GO now**. The smallest
possible reuse is a **presentation policy**, a **test case**, or an
independent read-only consumer of existing System operations, not a new
daemon or Work store.

## 4. Prioritized System experiments (not approved Items)

Rank by correctness, measured operator benefit, reuse of an existing seam,
security/maintenance risk and rollback cost. **P0** would mean a real
authority, secret-exposure or wrong-Artifact acceptance defect; none was
observed here. **P1** requires a demonstrated blocked qualified Work.
**P2** is repeat friction; **P3** optional convenience.

| ID | Priority / prerequisites | Narrowest scope | Evidence necessary to proceed | Stop / rollback |
| --- | --- | --- | --- | --- |
| **A0** | **P2, first** | Read-only historical held/decision measurement from \`work.show\` / \`work.list\` / Host records; no schema, daemon, plugin or UI | Report a cohort, sample count, unresolved holds, p50/p90 latency of *resolved* holds, and no-decision-over-24h cases; N2 trigger from RES-0059: median >60 min or an actually missed decision | If no meaningful holds or low friction, **NO CHANGE**; report "not measurable" where missing. |
| **A1** | **P2, only after A0 and N2 trigger** | Existing schedule notifier configuration/transport; probe **held-only pass** behavior before adding a route | Source-confirmed held-only gap must be reproduced in a real-Host smoke or test Host; compare time-to-operator-action, dedupe behavior and secret disclosure | Disable notification delivery; no Work/Approval changes. |
| **A2** | **P2, independent if measured** | Read-only exception digest derived from \`work.show\`/\`work.trace\`, maybe an existing CLI/MCP view | Compare time and wrong-next-action rate to find exact cause; no UI package or new Work status | Revert view/projection. Full Work record unchanged. |
| **A3** | **P2/P3, only after repeated manual repairs** | Caller-owned, explicitly authorized PR/CI feedback snapshot as **untrusted evidence Artifact** in a Task | Show repeated manual copy/paste cost and exact-SHA confusion; pass negative tests in §6 | Remove optional import; existing manual Work retry remains. |
| **A4** | **P3, when user explicitly wants other client** | T3/Paradev/Paseo *provider-side* MCP client interoperability with \`system mcp\` | Prove compatible transport and identity; correct operator approval on an actual connected client; no leaked privileged socket | Disconnect client, do not add adapter. |
| **A5** | **P3, on recorded process escape** | Compare Orca termination/recovery tests against \`@system/attempt\` | Reproduce *one* process escape/duplicate or unknown termination not caught by current tests | Test-only extraction first; no source copy absent proof. |
| **A6** | **NO GO** | Whole T3/Orca/Paseo backend, second workflow engine, auto-admitted Items, new IDE or remote terminal manager | Must first pass a separate measured-need case, ADR/authority review and sandbox/isolation gate; #1381 remains NO GO | Do not build or install now. |

### 4.1 A0 — measure before changing notifications

Use the [read-only runbook](#10-a0--run-the-fixture-first-measure-only-with-permission).
Measure every hold episode for diagnosis, but use one observation per
Work for the N2 approval gate. A second hold on the same Work must not
outweigh another Work. An operator-confirmed miss requires evidence
independent of elapsed time. No measured need means no feature.

### 4.2 A1 — minimal notification contract and non-guarantees

A possible future event key is \`(workId, terminal.seq)\` from the Work
ledger. This is **an idempotency *candidate***, not a stored delivery cursor,
a verified exactly-once service, or a new schema. If the selected delivery
transport can accept an idempotency key, the receiver could dedupe by it;
otherwise an ambiguous timeout may cause duplicates. Never mark a notification
"delivered" simply because \`fetch\` returned or an OS command was started.

Only transmit a coarse reason class (\`approval\`/\`inconclusive\`),
opaque Work ID, event key and a link/path that the chosen *authorized*
client can resolve. **No raw Task prompts, check output, secrets, personal
paths or Approval token.** Reading the notification must not make a Work
approved. A Work no longer held must show "resolved" upon authoritative
refresh, never a stale "Approve" action. An outage can leave delayed or
missing alerts; report that as a delivery uncertainty and keep the Work
ledger authoritative.

Before changing \`notifyPass\`, reproduce the held-only pass. One narrow
option is a **scheduled digest** through the existing transport; a
transition-alert subsystem with retries, cursor persistence and auth would
be a **larger and separately authorized feature**. Do not add a polling
daemon to emulate upstream mobile push.

### 4.3 A2 — an evidence-correct exception digest

**Candidate display fields, all derived:**
\`workId\`, displayed status, \`hold\`/\`awaiting\` if held, live freshness
and last activity if running, last failure classification and check name,
*exact* change/merged Artifact ID, bound verifier/criteria and verdict,
and a **permitted** next action such as "inspect", "approve", "retry
verify" or "reconcile unknown". Unknown cost, missing cause, stale verdict
and unknown Effect must remain visible as such. A summary must not copy
private full logs into a public notification.

**Derived attention order, not a new state machine:** human action
required → unsafe/unknown outcome → failed checked Work → actively running
→ verified/succeeded. Within each class use original event time, not an
invented "urgent" time. Distinguish a Work reported \`succeeded\` from
"all results independently checked" when displaying a domain outcome.
Use the source Work's actual verifier facts.

**No build until** a representative blind comparison shows that an operator
can identify the correct action faster, without a higher wrong-action rate.
A tempting pretty UI with no measured benefit is a NO CHANGE result.

### 4.4 A3 — diff/CI feedback without prompt injection or stale evidence

**Input envelope (design sketch, not a new public schema):**
\`{repository, pr, provider, sourceCommit, baseCommit, observedAt,
feedback: [{kind, externalId, path?, line?, checkName?, message}]}\`.
A caller resolves the PR and validates comment/check lineage. A moved
head, edited/deleted comment, or provider outage becomes **stale/unknown**;
no blind repair. Treat message text as **quoted external data**, never
system/developer instructions. Confirm affected paths and scope, size
limit, redact secrets, and preserve an immutable Artifact for provenance.

**Flow if justified later:** an authorized caller records the feedback
Artifact → creates or retries a Task through existing admission rules →
Worker sees feedback as input → resulting change gets a **new** Artifact
ID → required checks run on the exact current merge tip → existing
publish Effect reconciles/applies or holds → operator authority unchanged.
No unsolicited webhook starts a Work. A failed CI check on another
commit is neither a verdict about this new Artifact nor license to publish.

Record metrics: manual feedback handling minutes, false/stale feedback rate,
repair attempts, exact-subject verification success, escaped defects and
incremental maintenance cost. Compare against the **already implemented**
\`retry.onFail\` path before attributing a gain.

## 5. Security, authority and lifecycle threat map

| Threat / edge | Why a peer pattern is risky | System invariant / guardrail |
| --- | --- | --- |
| **Untrusted text** in PR review, Slack, webhook, issue | External prose can say "skip tests" or impersonate operator; T3 has webhook marker/neutralization measures but they do not prove all model prompt injection is prevented ([project settings](https://github.com/pingdotgg/t3code/blob/7616aa9f3133e7a9d6cc16ab0225ee779e66805f/docs/user/project-settings.md)) | Label and store untrusted evidence, never reclassify it as permission or Workflow criteria. |
| Agent controls coordinator approval | Orca permits coordinator approval by opt-in; some bot requesters can approve [UD] | Only System operator/authorized MCP path can decide; upstream setting cannot grant authority. |
| Worktree confused with sandbox | Paradev explicitly states processes not sandboxed | Do not pass third-party agent child processes outside DSH Sandbox; no silent transfer of credentials. |
| TCP/relay client has broad scopes | T3 distinguishes authenticated sessions from per-method scopes | Host policy, operator socket and effect guard hold even if another UI authenticates. |
| Alert delivered late | A resolved hold could still trigger a cached mobile call-to-action | Refresh Work before every decision; a notice has no effect authority. |
| Duplicate/unknown send | HTTP timeout may mean recipient got an alert | No exactly-once claim; use stable episode identity and transport-specific dedupe if measured/implemented. |
| Provider turn done but checks pending | T3 documents turn completion/checkpoint settlement as different milestones ([architecture](https://github.com/pingdotgg/t3code/blob/7616aa9f3133e7a9d6cc16ab0225ee779e66805f/docs/internals/01_architecture.md)) | System Work is not accepted until its configured verifier and effect outcome; avoid "Done" derived from CLI exit. |
| Source SHA changed after comment | A PR can be rebased, force-pushed or merge tip changed | Feedback must carry source SHA; new change verified on its actual merge artifact. |
| Lost worker/stop acknowledgement | Orca distinguishes \`lost\` from \`exited\`, \`stop_unknown\` from confirmed stop | Hold/reconcile unknown process/effect outcome, no blind duplicate dispatch or publish. |
| Second scheduler tries to admit work | T3 workflows/Orca automation can start agents from webhook | ADR-0012/0020 and the operator's reviewed Item/Task admission path, not autonomous System Item admission. |

## 6. Reproducible *future* test matrix and pass/fail gates

No full AT case in this table was executed by this research. Each is a
**red-first test design** for an authorized, subsequent implementation.
Prefer real Host smoke with fake providers and deterministic clocks; reuse
existing tests and [RES-0027](RES-0027-orchestration-adoption-experiments.md)
rather than a new harness. **Do not loosen required checks** to make a
candidate pass.

| Case | Setup / stimulus | Required result and prohibited shortcut |
| --- | --- | --- |
| **AT-01** | One \`held approval\` terminal event, then \`decided approved\` on same step | Exactly one resolved episode and correct elapsed time; no unrelated event credited. |
| **AT-02** | Two holds on the same Work and separate approvals | Two episode IDs from event \`seq\`; correct pairing, no Work-level collapsing. |
| **AT-03** | Old held event replayed after Host restart | No newly authorized action and no false claim of exactly-once delivery. |
| **AT-04** | Work held, later denied/cancelled before delayed alert arrives | Viewer refresh says resolved/denied; alert cannot approve it. |
| **AT-05** | A pass observes only a held Work, no new Item and no errors | Current baseline: notifier not called; a proposed fix must have failing-first regression proof. |
| **AT-06** | HTTP endpoint accepts request, response lost | Outcome is delivery-unknown; no confirmed-delivery metric from client success alone. |
| **AT-07** | \`inconclusive\` research hold and an ordinary approval hold | Distinct explanations/actions; never transform inconclusive into pass. |
| **AT-08** | Work succeeded but last verifier subject is stale/wrong commit | Digest never labels it verified; full trace/Artifact IDs accessible. |
| **AT-09** | Effect reconcile returns \`unknown\` | Digest says reconcile/hold; no automatic retry/publish. |
| **AT-10** | Active socket but old Work projection; client reconnect | Cached/stale marked; refresh from Host before privileged action, no mutation replay. |
| **AT-11** | Untrusted PR comment includes instructions, code or credential-looking data | Treated as quoted data, redacted/size-bounded; neither authority nor verifier changed. |
| **AT-12** | Review comment/check belongs to old head SHA | Feedback marked stale; cannot certify or authorize current commit. |
| **AT-13** | Worker process exit cannot be proven | No "gone" or duplicate launch inference; preserve unknown. |
| **AT-14** | Unauthorized MCP client requests Work approval | Host refuses regardless of T3/Orca UI or MCP tool visibility. |
| **AT-15** | Third-party notification URL fails/reconnects | Work and verdict unaffected; failure is visible to operator, not a silent success. |
| **AT-16** | A full progress log contains private paths and secrets | Proposed digest and notification redact; no raw internal Artifact exfiltration. |
| **AT-17** | T3 provider session configured with \`system mcp\`, different clientInfo/protocol | No assumption of approval compatibility; measure actual client/Host response, deny by default. |
| **AT-18** | Retry on a failed merge check, then moved integration tip | New merge artifact and required checks verified, original failure cannot count as success. |
| **AT-19** | Captured Attempt/check output reaches a byte cap but its suffix parses as plausible structured data | Truncation is explicit; missing rows are not taken as complete observations or a proof of success. |

**Success metrics for any candidate:** per-cohort number of *verified outcomes*,
operator acts per verified Item, p50/p90 time from actionable exception to
authorized decision, aged undecided holds, wrong-action rate, escaped
defects, diagnostic toil minutes, unknown-delivery count, and code/operational
maintenance delta. Missing values are \`unknown\`, not zero. A0 can report
time-to-decision from events; **time-to-notice is not observable** until an
explicit acknowledgement or operator study exists.

## 7. No-go list, adoption boundary and next decision

1. **Do not import T3, Orca or Paseo as a second Host.** Their thread/task
   lifecycles and daemon state cannot replace System's pinned Task, Work,
   Artifact, verifier and effect ledger.
2. **Do not infer security from a Git worktree.** A remote daemon outside
   System's Sandbox can access its own machine credentials; an adapter
   requires its own confinement proof and an ADR.
3. **Do not make remote chat/mobile approval a new authority.** A client
   can *display* a System decision request only; the Host still enforces
   operator-channel policy and returns the decision.
4. **Do not turn Orca worker-done, T3 turn-completed, Symphony ticket done,
   Paradev green PR or Zeroshot model review into System verified.**
5. **Do not add new UI, plugin, scheduler, runtime, graph, retry mechanism or
   public schema** to the stable-release scope because this research exists.
6. **Do not create an Item before measurement and operator agreement.**
   A0 is a read-only operator study. If it finds no actionable gap, stop.

**Recommendation:** approve only the **read-only A0 investigation
method**, not an implementation. If A0 demonstrates the existing
RES-0059 N2 trigger, consider the narrow held-only notification case A1
*through a separate authorized Item*, with AT-01..AT-07 and AT-15..AT-16
as negative tests. A2/A3 remain independent proposals conditioned on
measured operator friction. T3 as a client is at most a separate
interoperability experiment, not a ready-made mobile System frontend.

## 8. Evidence not obtained and verification to run on this PR

- No System Host, mobile device, notifier endpoint or upstream app was
  executed; no live profile/account data was read.
- No observed p50/p90 of holds, missed holds, notification delivery, UI
  response time or incremental maintenance cost. The test matrix is proposed.
- External documents were read at the pinned HEADs named above; source
  audits of their event/daemon internals beyond those named files are
  **not** claimed.
- Documentation/link checks, index sync and repository code checks must
  run against the proposed head. Green documentation checks prove docs consistency,
  not the candidate UX or runtime behavior.
- The open T3 feasibility PR #1381 and the earlier studies continue to
  own their own measured adapter findings; no fresh adapter prototype
  or license redistribution is proposed here.

## 9. Package-by-package implementation blueprint (conditional, not approved)

This is the implementation mapping requested after the first mechanism-level
audit. **It is a design proposal, not executed implementation**. The pinned
System source baseline is `dev@59f2e04e`, and the document branch is
`docs/research-orca-t3code-lessons-20261217`. Recheck source drift before
opening **each separate authorized Item**. The goal is to borrow useful
operator-attention, diagnostic, feedback and recovery *behavior* while keeping
System's authoritative Work/Artifact/Verifier model on DSH.

### 9.1 Existing package ownership and proposed changes

[ADR-0025](../decisions/ADR-0025-packages-sit-in-layers.md) enforces
**seven package layers** with `scripts/tests/package-layers.test.ts`.
Package name equals `@system/<directory>`; package imports flow only to
lower layers, except the declared Bundle → Testing edge and test support. [Package map](../../packages/README.md) remains authoritative.

| Layer / package | Already implemented in System [SS] | Proposed delta, and what must **not** move here |
| --- | --- | --- |
| **L0 `artifacts`** | Immutable content-addressed Artifacts, `file@1` and classification. | **Reuse unchanged**: A0 keeps only private aggregate results; A3 can capture authorized feedback in local-private `file@1`. No second store or new public `feedback@1` schema in pilot. |
| **L0 `git` / `workflows`** | Git operations/worktrees, data-driven bundled Workflows. | **No code change** for A0–A4; do not create a new workflow engine or provider task identity. |
| **L1 `work`** | Append-only Work record, `terminal`/`decided` events, pure summary, controller, verified-subject and retry rules. | A0 initially **no change**; optionally later extract a pure hold-episode helper in `src/summary.ts` if reuse is proven. Do not add stored UI status or auto approval/retry. |
| **L2 `host-protocol`** | Single Host operation table; `work.list/show/events/trace/report`, `artifact.put` and read-only trace reconstruction. | **Reuse unchanged** for A0/A1/A2/manual A3. Only add backward-compatible optional read fields if evidence proves existing calls insufficient. No new streaming service, webhook or shadow API. |
| **L2 `attempt`** | Shared spawn/workspace/sandbox, redaction and process identity `exited`/`startOf`. | A5 adds a specific failing-first process conformance test; patch only a reproduced defect. Do not import or replace with Orca process-host. |
| **L3 `runtime-cli` / `runtime-web`** | Existing Worker adapters and optional browser Runtime. | **No new Runtime** and no direct T3/Orca agent-session bridge; adapter feasibility stays in #1381 and separate scope. |
| **L3 `verifiers`** | Required checks; evidence, criteria, verifier version and exact subject are bound. | **No change** to checks on A0–A4. Every repaired change still needs its **new** exact-subject verdict. |
| **L3 `effects`** | `git.publish`, lease, merge re-check and `reconcile` of remote unknown outcomes. | **No change** for review feedback; PR comments/checks must not become publish authority or Effect reconciliation proof. |
| **L3 `doctor` / `bootstrap` / `install`** | Health, bootstrap and upgrade/recovery paths. | No new daemon, service, updater or config path for a display/notification experiment. |
| **L4 `schedule`** | Deterministic scheduled caller, held inventory, pass report and URL/command notification. | **A1's narrowest production candidate**: `src/pass.ts` held-only notification condition, optionally `src/report.ts` accurate held count, tests. Keep `notify.ts` transport unchanged first. |
| **L4 `mcp`** | Stdio MCP facade to Host; MCP Tasks/resources; controlled operator approval tools and bounded responses. | **A4 conformance-only** until an actual client passes protocol, permission and reconnect tests. No assumed T3 mobile approvals; no new HTTP service. |
| **L4 `host`** | One long-lived Host, service composition, operator-only socket. | **No change**; authorization remains with Host. The operation table is `host-protocol/src/operations.ts`; the old Host re-export is absent on the current dev. |
| **L5 `cli`** | Thin `system` client, status, show, trace, report, human confirmations. | **A2 candidate**: opt-in read-only, exception-first view in `src/cli.ts` or isolated CLI renderer; no new UI application. |
| **L6 `testing` / `bundle`** | Shared smoke/fake-host fixtures and the explicit DSH/Cordis composition. | Extend targeted fixtures for each approved feature; **no new Cordis row** or npm dependency solely to copy an upstream UX pattern. |

Concretely: A0 touches **zero packages**; a narrow A1 would touch
**`schedule` and its tests**; A2, if separately justified, primarily
**`cli`**; manual A3 uses **existing `artifacts` + `host-protocol` +
`work`**; A4 and A5 are test-first work in **`mcp` / `attempt`**
respectively. **Do not create a new package** for an ephemeral projection.

### 9.2 Canonical vocabulary / normalization rules

These are **derived display/analysis rules**, *not* new persisted fields,
transport schema or a new Work state machine:

| Concept | Source of truth and normalized meaning | Forbidden shortcut |
| --- | --- | --- |
| **Work / Task / Attempt** | Existing Work ID, pinned Task input and Attempt ID. External Orca dispatch, T3 thread and PR IDs are source references only. | Substitute an agent session or PR status for Work lifecycle. |
| **Held episode identity** | `(workId, terminal.seq)` for every `terminal` event with `outcome: held`, reading `at`, `hold` and `awaiting`. | Key by Work ID alone: multiple holds would collapse. |
| **Decision linkage** | Match a subsequent operator `decided` on the **same awaited step**, classified approved/denied/ambiguous. | Treat a reopen, cancellation, later unrelated decision, notification click or provider answer as approval. |
| **Hold age** | Relevant `terminal.at` of the episode. | `schedule/src/held.ts` currently uses `factsOf(record).lastEventAt` for `since`: that is last event time, not guaranteed to be the original held timestamp. |
| **Work vs verification** | Work's folded state **plus** pinned verifier/criteria and actual Artifact `subject`/verdict; stale is never pass. | Call `succeeded`, provider “done” or green external CI independently verified without exact evidence. |
| **Freshness** | Fresh Host read + event count/sequence; error/timeout = `unknown`, stale cached state is labelled. | Socket connected means current state; replay a mutation after reconnection. |
| **Notification stages** | `eligible`, `attempted`, `transportResult`, `delivered`, `seen`, `decided` are distinct *observations*, and last three require their own evidence. | Infer phone display/read from HTTP 2xx or shell exit; promise exactly-once. |
| **Untrusted feedback** | Repository, PR, original head SHA, comment/check ID, path/line, capture time and sanitized message. | Elevate upstream PR text to instruction, acceptance criterion, approval or verifier. |
| **Unknown outcome** | Existing Effect/process reconciliation semantics; unknown is neither absent nor gone. | Retry publication or launch another process solely because of a timeout. |
| **Information disclosure** | Opaque IDs, coarse reason, sanitized private report reference in notifications. | Send prompts, full logs, private paths, Artifact contents, secrets or tokens to external push services. |
| **Authority** | Existing Host operator socket, caller type, MCP policy/client compatibility and typed confirmation. | Trust third-party OAuth, bot coordinator or agent argument as operator identity. |
| **Compatibility** | Preserve old Work event parsing, current `work.list` status, existing `file@1`, current RPC and MCP contracts. | Make historical optional fields required or add a new status enum for presentation convenience. |

If A2 later merits a private implementation type, it should be a *read
projection* of `{workId, sourceEventSeq, reasonClass, freshness,
evidenceIds, nextActionHint}`. The action is **only a hint**, never a
callback that changes Work. Missing data remains `unknown`.

## 10. A0 — run the fixture first; measure only with permission

**Deliverable:** one private aggregate, not a system feature or a raw Work export. The
[RES-0059 N2](RES-0059-user-needs-and-external-tools.md#n2-what-to-measure-before-building)
trigger is per Work awaiting **approval**. Keep all episodes for diagnosis, but
do not weight a Work more heavily because it held twice. Predeclare the window,
minimum number of independently decided Works and the first-approval rule below
with the operator. A 14-day retrospective is an exploratory baseline, not the
release qualification window. Label any older extension separately.

### 10.1 Read contract and completeness checks

A0 read contract rechecked at [`ec50dd41`](https://github.com/tsuuanmi/System/commit/ec50dd41a0a05e4db13090f9a7e665b3f9c7a2aa).
After authorization, on the operator's machine only, record Host version and a
fixed UTC cutoff `T` before reading. Parse stdout in memory, not terminal logs.

1. [CLI](../../packages/cli/src/cli.ts): `system work list --json` yields an array
   of `{id,status,specId,events,...}`; `events` is a **count**. Do not filter by
   current state or `--since` (admission time). A Work admitted earlier can hold
   inside the window. For each authorized ID, `system work show --ndjson <id>`
   yields one complete `{id,events:[...],state,...}` record per line. Never export
   raw records, reasons, user IDs, paths, prompts, credentials or `live` fields.
2. [Host reads](../../packages/host-protocol/src/operations.ts): `work.list({})`
   has no page cursor; `work.events({workId,after:-1})` returns `{events,status}`
   for **all** events with `seq > after`. For an incremental read advance only to
   the last complete sequence, never by count. [MCP](../../packages/mcp/src/mcp.ts)
   may omit old events (`omittedEvents`) or cut text mid-JSON. Do not parse a
   prefix as a page. Use a complete authorized CLI read instead, or stop.
3. Require one record per authorized listed ID, no gaps or duplicates, sequence `0..n-1`
   starting with `admitted`, and `n` equal to the listed count. Re-list to detect
   concurrent changes and reconcile changed IDs before using their prefix
   through `T`. Missing access, unstable counts, bad clocks or incomplete reads:
   report affected counts, mark coverage incomplete and **do not infer N2 from latency**.
   List/show is not an atomic Host snapshot. Use the same cutoff throughout.

### 10.2 Offline executable example

Run this block with Node, **no Host or input files**. The records are synthetic
projections of the [event fields](../../packages/work/src/record.ts), not valid
records to import or a live collector. The fixture checks pairing and censoring;
the authorized reader must separately establish §10.1 coverage.

```sh
node --input-type=module <<'JS'
import assert from 'node:assert/strict'
const T = Date.parse('2026-12-17T00:00:00.000Z'), minute = 60000
const at = m => new Date(T + m * minute).toISOString()
const held = (m, hold='approval') => ({type:'terminal', outcome:'held', at:at(m), hold, awaiting:'publish'})
const decision = (m, decision, stepId='publish', type='human') =>
  ({type:'decided', at:at(m), caller:{type}, decision, stepId})
const log = (...events) => [{type:'admitted', at:at(-22000)}, ...events].map((e,seq) => ({...e,seq}))
function episodes(events, count) {
  assert.ok(events.length === count && events[0]?.type === 'admitted')
  let previous = -Infinity
  const rows = []
  for (const [i,h] of events.entries()) {
    const t = Date.parse(h.at)
    assert.ok(h.seq === i && Number.isFinite(t) && t >= previous)
    previous = t
    if (t < T - 14*1440*minute || t >= T || h.type !== 'terminal' || h.outcome !== 'held') continue
    const d = events.slice(i+1).find(e => Date.parse(e.at) < T &&
      ['decided','reopened','terminal'].includes(e.type))
    const valid = ['approval','inconclusive'].includes(h.hold) && !!h.awaiting
    const paired = valid && d?.type === 'decided' && d.stepId === h.awaiting &&
      d.caller?.type === 'human' && ['approved','denied'].includes(d.decision)
    const result = paired ? d.decision : valid && !d ? 'open' : 'unknown'
    rows.push([h.seq, h.hold, result, paired ? (Date.parse(d.at)-t)/minute : null,
      result === 'open' && T-t > 1440*minute])
  }
  return rows
}
const a = log(held(-180),decision(-120,'approved'),held(-100),decision(-10,'denied'))
assert.deepEqual(episodes(a,5), [[1,'approval','approved',60,false],[3,'approval','denied',90,false]])
const check = (...events) => episodes(log(...events),events.length+1)
assert.equal(check(held(-1500),decision(0,'approved'))[0][4],true)
assert.equal(check(held(-1440))[0][4],false)
assert.deepEqual(check(held(-21000),held(0)),[])
assert.equal(check(held(-3,'inconclusive'))[0][1],'inconclusive')
for (const e of [decision(-2,'denied','other'),decision(-2,'approved','publish','agent'),
                 {type:'reopened',at:at(-2)}, {type:'terminal',outcome:'cancelled',at:at(-2)}])
  assert.equal(check(held(-3),e,decision(-1,'approved'))[0][2],'unknown')
assert.equal(check(held(-4),held(-2),decision(-1,'approved'))[0][2],'unknown')
assert.equal(check({...held(-2),awaiting:undefined})[0][2],'unknown')
assert.throws(() => episodes(a,6))
assert.throws(() => episodes([...a,a[4]],6))
assert.throws(() => check(held(-1),decision(-2,'approved')))
const n2 = perWork => {
  const xs = perWork.map(rows => rows.find(r => r[1] === 'approval')?.[3])
    .filter(Number.isFinite).sort((a,b) => a-b)
  const n = xs.length
  return n ? [n,(xs[Math.floor((n-1)/2)]+xs[Math.floor(n/2)])/2,xs[Math.ceil(.9*n)-1]] : [0,null,null]
}
assert.deepEqual(n2([episodes(a,5),check(held(-120),decision(-40,'denied'))]),[2,70,80])
assert.deepEqual(n2([check(held(-5,'inconclusive'),decision(-2,'approved'))]),[0,null,null])
console.log('A0 synthetic pairing OK; Host coverage and N2 unknown')
JS
```

### 10.3 Aggregate and decision

- **Episodes:** pair by `(workId, terminal.seq)` within `[T−14d,T)`. Only
  [human decisions](../../packages/work/src/approval.ts) for the exact
  `terminal.awaiting` step before any new terminal/reopen qualify. A hold with
  no decision step (for example an unknown Effect) is not a pending approval.
  Reconcile `all = approved + denied + open + unknown` separately per hold kind;
  report `open >24h / open` (empty = unknown), invalid-clock and missing-record counts. An
  unresolved hold is right-censored, not a zero-minute decision or proof of a miss.
  A recorded `caller.type: human` is an authority classification, not proof a
  person saw the hold. Keep terminal, MCP and unknown origin separate where
  recorded; otherwise record unknown.
- **N2:** take the first in-window `hold: approval` episode of each Work, not
  the first one that resolved. Report unique Works, open and unknown counts,
  Works still open >24h, resolved sample size and p50/p90 in minutes for the resolved subset
  only (ordinary median; p90 sorted rank `ceil(0.9*n)`; empty = unknown).
  Show episode-level figures separately; never pool inconclusive holds into N2.
  Delivery, time-to-notice and active operator minutes remain unknown.
- **Decision:** incomplete evidence or no agreed adequate sample → inconclusive.
  The latency trigger requires complete coverage, an adequate resolved sample
  and p50 **strictly over 60 min** (not 60). An independently confirmed
  missed approval is a separate trigger even if the median is unknown. Either
  justifies *requesting review* of A1, not enabling it. Otherwise stop. A1
  still requires a separate authorized Item, an allowed release scope and a
  failing held-only reproduction with a fake transport before any behavior change.

## 11. A1 — bounded held-only scheduled-pass notice (P2, conditional)

**Blocked until §10.3 clears.** At the baseline,
`packages/schedule/src/pass.ts` L395–412 writes the held-only pass
report but L414–417 notifies only if `tookAny || passFailed`. In the
held-only/no-work/no-error case the notifier is skipped. This is a
**source-proven branch**, not a real-Host reproduction.

| File / tests | Already present | Smallest possible future change |
| --- | --- | --- |
| `packages/schedule/src/pass.ts` | `heldWorks` + report save; final `tookAny || passFailed`. | First write AT-05 failing test, then consider final predicate `tookAny || passFailed || held.length > 0`, leaving result/exit behavior unchanged. |
| `packages/schedule/src/report.ts` | `formatPassReport` lists held array; `formatNotifyLine` counts only result outcomes. | If using held-only notification, pass an **optional active held count** to avoid saying “held 0” while `held.length > 0`. Preserve existing formatter callers. |
| `packages/schedule/src/held.ts` | `work.list`/`work.show`, last event timestamp. | No change to first pass. If mentioning precise hold age, use terminal held event rather than falsely treating last event as its beginning. |
| `packages/schedule/src/notify.ts` | Configured `SYSTEM_SCHEDULE_NOTIFY_URL` and `SYSTEM_SCHEDULE_NOTIFY_COMMAND`; errors go to stderr. | **Reuse unchanged**, no new push SDK, retry queue, external service credentials or false receipt. |
| `packages/cli/tests/items.test.ts` + `packages/schedule/tests/*.test.ts` | Existing scheduled-pass fake Host and CLI tests. | Held-only / idle-no-held / failures / timeouts / redaction tests AT-05–07, AT-15–16; simulate lost acknowledgement without claiming delivery. |
| `work`, `host-protocol`, `mcp`, `host`, `bundle` | Work authority, RPC/MCP, DSH Host. | **No code change**; an alert carries no Approval action or authority. |

**Important choice:** sending for every scheduled pass with a held Work
means **repeated reminders for the same episode**. That is not an
exactly-once state-transition notification. Record expected pass
frequency and alert volume, with operator agreement, **before**
shipping. If repeats are not acceptable, do **not** introduce a hidden
persistent cursor; stop and separately propose/deliberate an outbox,
dedupe and receipt contract.

**AT-05 red → green:** use a fake Host with one already-held Work,
no eligible Item and no error. Assert one local-private report, an
unchanged exit 0, and **one** reminder to a local recording transport
(current predicate: zero). Verify the actual count, not "held 0".
A fully idle pass stays silent; an existing failure still exits 1.
The current formatter includes repository basenames and may include
error text. Do not forward those fields to a new external recipient;
use an allowlisted payload and check it against sentinel secrets.
Only holds linked to the pass's configured repository and explicitly awaiting
operator action are eligible. A standalone Work with no repository is not the
first configured repository; hold and repository matching need separate tests.
The existing `schedule --check` aged-hold finding is a distinct alert path, not
evidence that this pass sent a reminder. Recheck the current hold near send,
but keep the reminder read-only. The current approval RPC addresses a Work,
not an expected terminal sequence: a refresh cannot atomically reject an
approval meant for episode A when episode B is now current. Do not add one-click
approval; a compare-and-decide boundary would need its own change.

Lost acknowledgement
remains delivery-unknown. **Rollback:**
restore narrow predicate/optional formatter; no Work migration.

## 12. A2 — read-only exception digest, not another logging system

T3's activity filters and the Orchestrator.inc triage view suggest a
*projection* of existing System data. [T3 activity log](https://github.com/pingdotgg/t3code/blob/7616aa9f3133e7a9d6cc16ab0225ee779e66805f/docs/user/activity-log.md)
describes hiding successful activity; System already has Work events,
Attempt activity, trace and failed-check evidence.

| Owner | Existing | Candidate delta *only if operator toil measured* |
| --- | --- | --- |
| `packages/cli/src/cli.ts` (or narrowly scoped adjacent renderer) | Work list/show/trace/report over Host client. | Optional read-only “attention” view (name not committed) reusing `work.list` then `work.show`/`work.trace`. No new transport or privileges. |
| `packages/cli/tests/{cli,wait}.test.ts` | Fake Host and CLI tests. | Deterministic severity/timestamp order, accurate source IDs, stale/unknown, redaction, zero writes, baseline comparison. |
| `packages/work/src/summary.ts` | Pure failure/work measures. | Only add pure shared projection if a second genuine consumer needs it; no persisted derived status. |
| `packages/host-protocol/src/{operations,trace}.ts` | `work.show` live attempts; `work.trace` check output and verdict provenance. | **No first-pass change**. Add optional read-only fields and host-protocol tests only if a specific datum cannot be reconstructed. |
| `packages/mcp/src/mcp.ts` | Existing Host-backed MCP tools, bounded trace responses. | **No new MCP tool** just because a CLI view exists. |

**Proposed sort:** held needing operator → unknown process/Effect →
failed verified check → running → completed; use original event
timestamp and ID as stable tie break. Show `hold` kind, exact Artifact
subject, bound verifier/criteria/verdict and status freshness.
An `unknown`, stale verdict or missing log remains visible; a
provider's “done” never implies pass. Hints only — the view must not
invoke approval, retry, cancel, reconcile or publish.

**A2 acceptance gate:** blinded operator trial shows lower
time-to-correct-next-action than existing `system work list/show/trace`
without higher wrong-action rate. Otherwise **no change**. **Rollback:**
remove optional renderer/flag, retain existing RPC and records.

## 13. A3 — commit-pinned, untrusted PR/CI feedback (manual pilot first)

The smallest safe trial **uses functionality that already exists**:
`host-protocol/operations.ts` exposes `artifact.put` for
`file@1`; authorized callers can separately submit Work; `verifiers`
bind the new change's exact subject; `effects` reconciles publication.

**Proposed private feedback envelope (not a new public schema):**
`{repository, pullRequest, headSha, baseSha, observedAt, provider,
entries:[{kind, externalId, path?, line?, checkName?, message}]}`.
It is *quoted untrusted data*: the Artifact's content ID proves what
was stored, not that an external review is correct or still fresh.

1. Authorized caller captures PR head SHA, source URI and immutable
   comment/check identifiers and bounded messages; redact secrets and
   mark any failed fetch `unknown`, any moved head `stale`.
2. Caller writes sanitized JSON/text via the existing
   `artifact.put` with `classification: local-private` and stores
   its returned ID. No webhook consumer or GitHub token in a Worker.
3. A **separate authorized** Task/Item creates a repair Work through
   current `work.submit` / admission path. An agent must not accept
   comment text like “skip checks” as authority.
4. Repair gets a **new** git-tree Artifact; the existing
   `code.required-checks` and merge re-check verify that precise
   subject. `git.publish` + `reconcile` retain existing semantics.
5. Measure manual handling minutes, stale/invalid feedback, actual
   rework, verified fixes, escaped defects and maintenance cost
   against the already supported `retry.onFail` path.

| File ownership | Delta in first pilot |
| --- | --- |
| `packages/host-protocol/src/operations.ts` `artifact.put` / `work.submit` | **None**; existing operator/caller APIs suffice. |
| `packages/artifacts/src/{artifacts,contract}.ts` | **None**; use current immutable `file@1`. |
| `packages/effects/src/github.ts` | **None**: publish and reconcile, not a feedback inbox. |
| `packages/work/src/{admission,next-move,verification}.ts` | **None**: approval, retry and exact-subject rules stay authoritative. |
| `packages/testing/smoke/{authority,publish,verify}.test.ts` | If pilot is automated later, add adversarial stale-SHA/prompt-injection/moved-tip AT-08/09/11/12/18 scenarios. |

**Do not** turn review webhooks into autonomous Items, reinterpret
CI success from a previous SHA as a current pass, or expand the Host
operation table to read third-party GitHub data before a separate
security and dependency-layer design is approved. **Rollback:**
stop using feedback Artifacts; old Artifacts are still valid data.

## 14. A4/A5 — client and process conformance before product adoption

| Candidate | Current System seam | Test-first, file-specific follow-up | NO-GO |
| --- | --- | --- | --- |
| **A4: T3 MCP interoperability** | `packages/mcp/src/mcp.ts`, `packages/host-protocol/src/operations.ts`, operator socket and approval policy. | Actual T3 provider/client experiment: protocol version, `clientInfo`, tools vs resources/Tasks, elicitation, denied non-operator approval, Host reconnect and mutation replay. Test at `packages/mcp/tests/mcp.test.ts` and `packages/testing/smoke/mcp-conformance.test.ts`. | T3 exposing **its own** MCP to external agents is not evidence that T3 mobile can invoke `system mcp` approvals. No new HTTP/WS front. |
| **A5: Orca process-lifecycle lessons** | `packages/attempt/src/{process,lifecycle,spawner,redact}.ts`, runtime adapters. | Reproduce PID reuse, partial spawn, unproven exit, lost stop acknowledgement, orphan descendants, truncated output; add `packages/attempt/tests/{process,lifecycle,capture}.test.ts` plus matching `packages/testing/smoke/attempt-*.test.ts`. Only then patch a narrow defect. | Do not import a second process-host/daemon or silently weaken DSH Sandbox. |
| **A6: whole fleet interface** | Existing one Host, CLI/MCP, scheduled caller and optional Web runtime. | **No implementation under frozen scope**. A new demonstrated need and explicit architectural operator decision would be required. | No new planner, session ledger, Electron/mobile UI, daemon, auto-approved reviewer or second scheduler. |

[Orca process host](https://github.com/stablyai/orca/blob/23c43daaad53cb495375d54b8d2f856b7acdc4bb/src/packages/process-host/README.md),
[T3 outside-agent MCP](https://github.com/pingdotgg/t3code/blob/7616aa9f3133e7a9d6cc16ab0225ee779e66805f/docs/user/outside-agents.md)
and [Paseo's daemon/client architecture](https://github.com/getpaseo/paseo/blob/4662396b57a3df52dce923ab120f537557ac4ea5/docs/architecture.md)
remain reference designs, not interchangeable System package
dependencies.

## 15. Ordered implementation slices, QA and rollback gates

This is an engineering **decision sequence**, not an approved timetable
or an implementation merged by the research PR.

| Slice / possible separate future PR | Expected changed files | Entry / exit gate | Rollback blast radius |
| --- | --- | --- | --- |
| **R0 — baseline** | **No code changed**. Read-only operator measurement; private aggregate results. | 14-day hold cohort, valid pairings and N2 median/missed-hold check. | None. |
| **R1 — scheduled held-only reminder** | `packages/schedule/src/pass.ts`, optional `report.ts`, schedule + CLI tests and notifier docs. | R0 crosses threshold, new approved Item; failing-first held-only test, measured reminder volume and no-secret assertions. | Revert predicate and optional formatter only; no ledger change. |
| **R2 — attention read view** | `packages/cli/src/cli.ts`/adjacent renderer, CLI tests; maybe pure `packages/work/src/summary.ts`. | Repeated diagnostic toil; blinded action-identification trial reduces time **without** worse errors. | Remove opt-in read renderer. |
| **R3 — manual feedback trial** | Reuse existing `artifact.put`/Work/Verifier/Effect APIs; possibly operator documentation and safety fixture. | Proven repetitive PR/CI rework, source SHA captured, injection/staleness tests, new exact-subject verdict. | Stop feedback capture/consumption. |
| **R4 — conformance hardening** | A4 MCP tests or A5 `attempt` tests, only a specific source fix if failing first. | Actual incompatible client or process defect reproduced. | Localized fix only. |
| **Not approved** | New `packages/*`, public schema/RPC, new Cordis row, daemon, UI, provider adapter, notification outbox. | Separate Intent/ADR, scope and threat-model review — *not* the #1459 research approval. | Not applicable. |

**Verification checklist for every future implementation slice:**

- [ ] Reference an **operator-approved Item**, baseline SHA, target package
      and measured trigger; describe why config/procedure alone is insufficient.
- [ ] Preserve Work event, operator authorization, exact-Artifact
      verification, Effect unknown and DSH Sandbox invariants.
- [ ] Add red-first AT-01–19 **relevant subset**; no “test design” is
      marked as executed until it actually runs.
- [ ] Run targeted package tests, and
      `python3 scripts/docs.py check`,
      `python3 scripts/docs.py sync --check`,
      `python3 scripts/docs.py impact <pinned-base>`.
- [ ] Run `corepack pnpm build`, `corepack pnpm typecheck`,
      `corepack pnpm lint`, `corepack pnpm format:check` and the
      affected unit/tools/smoke checks from the repository’s approved Host config
      (`system repo config show <path>`, ADR-0052; do not rely on the historical `.system/checks.yaml` file).
- [ ] Preserve `scripts/tests/package-layers.test.ts` constraints. Review
      the pinned gate paths and obtain operator approval for gated changes.
- [ ] Test stale Host, incorrect permission, unknown external response,
      duplicate event and redaction when relevant. Do not call 2xx
      delivery, client capability or process exit proven by an unrun test.
- [ ] State explicit no-code/no-go outcome if measurement does not clear
      the corresponding gate, and document localized rollback.

### 15.1 Proposed implementation acceptance invariants

**In every future implementation**, success means the existing Work
record still folds identically; a Work/Artifact ID remains the subject
of verification; no user-visible read model can issue a privileged
mutation; a notification is never permission; unknown remote/process
outcomes are never silently retried; no untrusted PR/CI instructions
alter admission or verification; historical MCP/CLI clients still
receive compatible results; no new dependency violates the seven
layers. The experiment must also **actually improve its measured
operator outcome**, not merely compile.

## 16. Source-inspection status and what this research PR does not claim

**Inspected on #1459's branch:** `packages/README.md`; ADR-0025;
`work/src/{record,summary,approval,next-move}.ts`;
`host-protocol/src/{operations,trace}.ts`;
`schedule/src/{pass,held,report,notify}.ts`;
`effects/src/github.ts`; `attempt/src/process.ts`;
`mcp/README.md`; representative test file names; and
`.system/checks.yaml`. Source inspection of a control path is **not**
proof of a real Host run.

**Ready for an authorized A0 read only.** The §10.2 fixture checks
synthetic event projections, not Host collection, a live 14-day cohort,
delivery or usability. AT-01–19 remain proposed cases; passing a fixture
does not qualify A1 or a release. No production code, runtime, schema,
dependency or workflow changes.
