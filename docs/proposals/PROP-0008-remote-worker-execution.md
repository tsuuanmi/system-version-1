---
id: PROP-0008
type: proposal
status: proposed
created: 2026-12-13
summary: Offload Website Worker execution from a shared System Host without moving Work authority or trust boundaries.
evidence: [RES-0015, RES-0055]
related: [PROP-0009, ADR-0003, ADR-0007, ADR-0016, ADR-0018, ADR-0025, ADR-0026]
---

# Remote execution of Workers without moving System Host

**Proposal for discussion, not an accepted decision or implemented feature.**
No runtime code, profile, credentials, Workflow or accepted ADR changes in this PR.
The operator must decide whether to run an experiment before approving implementation.

The related [Website Worker purpose and standardized ask/response proposal](PROP-0009-website-worker-purpose-and-contract.md) explains why websites are useful as
AI capability and quota sources and identifies the existing Responses-shaped
`ask` interface. This document focuses on **where and how** that Worker runs.

## Problem and present environment

The current System Host runs on a shared company server. Browser-based Website
Workers can consume CPU, RAM and process slots on that server. The operator has
other available machines: a workstation at the company and a personal Mac mini,
plus a MacBook for interactive access. Actual account sign-ins, worker count and
capability grants are local profile configuration; they are **not** inferred
from the checked-in bundle. Whether the company permits a personal device to
reach company resources is a separate, mandatory security decision.

The **hypothesis**, not yet a measured finding, is that running one or more
Website Workers on a different machine will improve shared-server headroom
without making successful research slower or less reliable. First measure the
real process contribution; [RES-0055](../research/RES-0055-host-memory-and-spawn-cost.md)
is evidence of Host memory/spawn overhead, not proof that Website Workers are
the current bottleneck.

## Existing System contracts to preserve

- The [control plane](../architecture/control-plane.md) and
  [ADR-0007](../decisions/ADR-0007-one-long-lived-host.md) keep one authoritative
  Host for a Work. The Host owns Work events, admission, routing, attempts,
  approval, verifier selection, effect reconciliation and terminal outcomes.
- [ADR-0018](../decisions/ADR-0018-runtimes-plug-into-the-worker-registry.md)
  has CLI and web Runtimes registering Accounts through one WorkerPort registry;
  the existing capability, free-slot and headroom rules stay authoritative.
- [Artifact handoff](../architecture/artifact-verification.md) remains by
  immutable Artifact ID, exact subject and pinned criteria. A remote machine
  must not become a second Artifact or Work source of truth.
- The [Host protocol](../../packages/host-protocol/README.md) currently speaks
  JSON-RPC over **local Unix sockets**, including a distinct Operator socket.
  This is **not** an authenticated remote-execution protocol.
- [runtime-web](../../packages/runtime-web/README.md) uses a real headed Chrome
  on a private Xvfb display, with one browser profile per Account and a tab
  per Attempt. Its shipped managed Chrome is Linux x64; the current display
  depends on Xvfb. macOS / Apple Silicon support cannot be assumed.
- [Orca study RES-0015](../research/RES-0015-orca-study.md) records Orca's
  SSH remote host, receipts, ambiguous stop/start and generation fencing.
  Orca is a **reference**, not a drop-in System transport: its remote host does
  not inherit System's Sandbox, verifier or approval contracts.

## Goals, limits and responsibilities

**Goals**

1. Move selected Website Worker browser/process load away from the shared
   server while leaving the existing Host and accepted Work semantics intact.
2. Let the existing capability router see a remote Account as a WorkerPort;
   location, health and slots affect availability, not verification authority.
3. Preserve per-Account identity, sessions, quota uncertainty and concurrency
   without counting the same provider Account twice.
4. Survive link loss, crashes, duplicate messages, Host/agent restarts and
   upgrades without false success or unconfirmed duplicate execution.
5. Produce measured evidence of load reduction and verified throughput, with
   rollback to today's local Worker path.

**Non-goals for the initial experiment**

- Moving the System Host, its SQLite/Artifact authority or human approvals.
- A second scheduler, model-driven broker, cross-host state database, or
  general-purpose cluster-control framework.
- Migrating existing authenticated browser profiles or copying credentials
  from company machines to personal hardware.
- Making the Worker-side Sandbox or egress policy weaker by calling it remote.
- Altering the stable-release qualification gate, or treating remote execution
  as part of that qualification without a separate operator decision.
- Automatic account rotation to evade provider limits or restrictions.

## Candidate topology

~~~text
Operator (MacBook / phone)
          |
  existing System MCP / CLI
          |
Shared company server
  System Host (single owner of Work, Artifact, policy and verification)
  Capability router -> local WorkerPort or proposed remote WorkerPort adapter
          |
          +--- local CLI / verifier / effect capabilities (unchanged)
          |
          +--- authenticated private execution channel (proposed)
                         |
           Remote runner (company workstation, if compatible/authorized)
             one or more Website Accounts
             Xvfb + Chrome + local browser profiles on Linux
                         |
           Future runner (Mac mini; separate compatibility/security gate)
             native CLI Workers first; native macOS web port or VM only
             after an actual feasibility and ROI measurement
~~~

The Work Controller must not know whether a Worker is local or remote.
One **host-side adapter** presents the same WorkerPort contract; the
**runner-side adapter** executes a single authorized Attempt on its machine.
Remote runner placement is **not** the same as adding another System Host.

### Proposed minimal interface (for review, not final API)

- **Registration/status**: stable Account ref, Runtime/provider, capability
  list, version, available slots, health and optionally observed quota.
  Location is operational metadata. Keep unreadable quota explicitly unknown.
- **Start**: Host-chosen Work ID, Attempt ID, step ID, capability set,
  allowlisted input Artifact IDs and output slot contract. The runner persists
  a start receipt before launching any process. The same Attempt ID with
  different arguments is rejected.
- **Observe**: status, bounded progress, process/session identity,
  output manifest (byte hashes, lengths, types), usage validity and error
  classification. The Host validates and imports bytes into its Artifact store
  **before** recording success with the authoritative Artifact IDs.
- **Cancel / settle**: request cancellation, confirm process or browser tab
  termination, reconcile ambiguous states after reconnect; never assume a
  closed SSH channel means the remote process has stopped.
- **Reconnect**: query by Attempt ID and runner generation/lease. Fence
  stale workers/results so an old runner cannot overwrite or finish a new
  attempt. Keep an attempt pending or held while termination is unknown.
- **Health / capacity**: a missing heartbeat marks the Account unavailable
  for **new** dispatch, not that its existing Attempt has failed or finished.
- **Versioning**: reject incompatible runner/Host protocol, preserve an
  explicit local fallback, and drain or reconcile in-flight Attempts during
  upgrade or rollback.

The existing WorkerPort run/gone/end methods and dispatch/observation
boundary in [worker-attempt.ts](../../packages/work/src/worker-attempt.ts)
are starting seams to evaluate; this proposal does not claim those methods
already provide distributed execution.

### Artifact and trust boundary

The Host must authorize exactly which Artifact inputs a remote Attempt may
read, transfer only required bytes, and check output hashes and slot schemas
before accepting them. Browser cookies, OAuth tokens and local account
profiles stay on the runner; they are never transferred as Work artifacts,
logged in prompts, or synchronized via git. Treat remote output as untrusted
Worker evidence. Only the Host's policy and verifier can accept it.

The first transport candidate is SSH with pinned host keys and a restricted
runner command over an approved private network. Compare with a mutually
authenticated persistent runner service **after** the proof-of-concept.
Do not forward the Operator socket, GitHub effect credentials, personal home,
or the Host database. Authenticate the node independently of any LLM and
separate identity, authorization, transport and sandboxing. No exposure of
remote administration ports to the public Internet.

For company-to-personal-device deployment, company policy, data
classification, local browser session ownership, outbound network access,
secrets handling and incident/revocation procedures are a **blocking gate**.
A technically working tunnel is not authorization to move company data.

## Alternatives worth deciding

| Option | Benefit | Cost / failure mode | Current recommendation |
| --- | --- | --- | --- |
| A. Keep all Workers local; cap process/browser load | Smallest change | Does not move browser memory/CPU off shared server | Baseline / fallback |
| B. Host-side Remote WorkerPort + narrow runner over SSH | Retains one registry and Work authority | Need durable receipts, transfer and remote recovery | **Experiment first** |
| C. Persistent remote agent with mTLS / VPN and placement scheduler | Better multi-node ergonomics | Another service, identity/control complexity | Defer until B proves value |
| D. Integrate Orca as a remote execution backend | Reuse some CLI/SSH experience | Not a native Website Worker adapter; mismatched authority | Research-only |
| E. Install full System Host independently on each machine | Little transport work | Splits Work/state/approval authority | Reject for this use case |

## Proposed evidence-first rollout

**E0 — Baseline on the shared server (no deployment change).**

Measure at least matched local Website research attempts: CPU utilization,
process-tree RSS and peak RSS, system-wide memory pressure, page/Chrome count,
p50/p95 attempt latency, verified success and Outside failures, retries,
per-Account slot/health/quota states, data transferred, and concurrent user
load. Record which part belongs to Host, browser, check runner and other
tenants. Define the numerical acceptance thresholds *after seeing* baseline
variance, rather than inventing an improvement percentage.

**E1 — One remote Website Account on an approved company machine.**

First verify the actual workstation OS and permissions. Current Web Runtime
assumes Xvfb and Linux-compatible Chrome: Linux may be straightforward; Windows
or WSL2 requires a separate supported-environment check. Build only enough of
the runner boundary to exercise one website Account with no privileged
repository/approval effects. Local and remote results must pass the same
existing research citation verification and preserve the Artifact contract.

**E2 — Recovery and security fault injection before regular operation.**

Test a drop before the start receipt, after launch, during result transfer,
after output persisted but before acknowledgment, and during cancellation.
Kill the runner/browser; restart Host and runner separately; duplicate a Start;
deliver an old-generation result; exceed account slots; alter a downloaded
Artifact; refuse unauthorized input; simulate a locked/signed-out Account and
a browser UI challenge. No false pass, duplicate accepted Attempt or
unauthorized secret access is acceptable.

**E3 — Measured pilot and explicit operator decision.**

Run the same representative workload locally and remotely under comparable
load. Publish measurements and failure traces. Accept further work only if
shared-server resource use meaningfully falls **and** verified throughput,
latency, reliability, operator-touch and privacy/credential posture are not
worse than the thresholds agreed in E0. A rollback turns off remote
registration and drains/reconciles attempts; it does not edit Work history.

**E4 — Optional second machine / additional Runtime.**

Mac mini can first contribute native CLI Workers or local inference under a
separate capability check. A macOS Website Worker needs a native browser/display
implementation, or a tested Linux VM (including Apple Silicon browser
availability and resource overhead). Neither is assumed cheap or working.
Do not move work or credentials to a home machine before the company approves
that exact data and network boundary.

## Review questions to settle in this PR

1. Is lowering shared-server **Website Worker** load the first objective, or
   would process admission/Host memory improvements address more of it?
2. What is the company workstation's OS (Linux, Windows/WSL2 or other), and
   what network/control access may it have to the company server?
3. May any company data or browser sessions leave company-controlled machines?
   If not, should Mac mini be restricted to personal projects?
4. Is an SSH-only narrow runner adequate for the first E1 experiment, or is
   a persistent agent required to prove restart and reconciliation?
5. How will we bind one Account to one runner, avoid duplicate login sessions,
   and assign global slot/capability availability without replacing routing?
6. Who chooses the E0 thresholds and owns a rollback; what is the smallest
   security-approved workload to use for E1 and E2?
7. Which changes would need an ADR amendment to ADR-0007/0016/0018/0026,
   a new package/layer entry under ADR-0025, or a revised security model?

## Acceptance of the *proposal* vs acceptance of implementation

Reviewing or merging this document approves **discussion only** unless the
operator explicitly settles a decision. Follow-up implementation is a separate
scoped PR with red tests, deployment permissions, a real-machine measurement
and, where necessary, a proposed/accepted ADR. The experiment may conclude
that local process limits or a different host are better than remote Workers.
