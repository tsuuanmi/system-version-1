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
- **[X]** = actual executed observation. **There is no [X] in this follow-up.**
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

### 4.1 A0 — an honest baseline, not an invented KPI

**Unit:** each *hold episode* on a Work, not each Work. One Work can hold
several times. Use the \`terminal\` event's \`seq\`, \`at\`, \`hold\`, and
\`awaiting\` as its stable episode identity, and pair it with a subsequent
\`decided\` event for the same awaiting step (or explicitly classify how
the controller resolved it); do not match an unrelated approval on another
step. Reopen events, another terminal outcome or cancellation must not
be silently counted as a positive human decision.

**Proposed extraction:** one 14-day retrospective window on a real Host,
plus an explicitly described older cohort if it yields too few holds.
For each episode record non-secret fields only:
\`workId\`, \`terminal.seq\`, kind (\`approval\`/\`inconclusive\`), created
timestamp, matched decision timestamp and disposition, eligible duration,
current status and whether it is still undecided at observation time.
Do **not** export prompts, credentials, full Artifact contents, repo-private
paths or notifications' unredacted bodies.

**Denominators (all explicit):**
- \`all_holds\`: every episode in cohort.
- \`resolved_holds\`: matched human decisions, with p50/p90 *decision latency*.
- \`aged_undecided_holds\`: no decision after 24h at observation; report
  count and denominator, but do **not** claim the person actually missed a
  notification from a timestamp alone.
- \`unknown_resolution_holds\`: episode closed, missing or ambiguous decision
  provenance; keep separate from resolved and outstanding.
- \`delivered_notifications\`: **unavailable** from current Work events;
  do not report a delivery rate as 0 or 100%.
- \`operator_attention_minutes\`: not inferable from Work timestamps.
  A paired, explicitly collected operator observation is required.

**Gate:** proceed to A1 only if N2's existing >60 minute median trigger or
a confirmed missed hold occurs, and the operator authorizes it; do not
silently promote this research to the production release. If the retrospective
sample is too small, the result is inconclusive, not proof there is no
attention problem.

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

No tests in this table were executed by this research. Each is a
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
  run in the repository CI or a shell that can clone it; the research
  connector cannot execute them. A green CI proves docs consistency,
  not the candidate UX or runtime behavior.
- The open T3 feasibility PR #1381 and the earlier studies continue to
  own their own measured adapter findings; no fresh adapter prototype
  or license redistribution is proposed here.
