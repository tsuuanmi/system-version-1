---
type: architecture
status: draft
reviewed: 2026-12-03
related: [requirements/vision, architecture/control-plane, ADR-0017, ADR-0025, RES-0033, RES-0060]
---

# Everything Is A Plugin: composable capabilities, tested seams

**Draft guidance, not a runtime standard or approval to add packages.**
Existing capabilities need not be interchangeable. Binding rules:

[ADR-0017](../decisions/ADR-0017-plugin-boundaries-follow-dsh-seams.md),
[ADR-0025](../decisions/ADR-0025-packages-sit-in-layers.md),
[control-plane ownership](control-plane.md) and the code.

## Definition

A plugin is a replaceable **capability boundary** with explicit contracts
and composition tests, not necessarily a package, process or DSH row.
Use the smallest mechanism that fits:

| Candidate mechanism | Best fit |
|---|---|
| Pure function or library | Deterministic graph checks, parsing, schema validation, projections |
| Registered capability/port | WorkerPort, VerifierPort, EffectPort with alternate implementations |
| Declarative config/data | Workflow specification, DoD rules, allowed adapters and graph templates |
| DSH/Cordis row | Service with independent lifecycle, configuration, injection or resource ownership |
| External sidecar/connector | Remote services/UI requiring a separate operational or trust boundary |

Respect the seven layers. The Host, Work ledger, Artifacts, authorization
and recovery remain shared, not competing sources of truth.

## A capability boundary must answer

1. **Purpose and ownership:** one specific responsibility, one source of
   truth, explicit out-of-scope effects.
2. **Input contract:** typed and validated schema, version, classification,
   stable IDs, eligibility, provenance and invariants.
3. **Output contract:** typed results or Artifact IDs, evidence, error and
   inconclusive states, and deterministic correlation to the input.
4. **Trust and authority:** caller role, allowed effects, secrets and egress,
   preflight, operator-only gates and security boundary.
5. **Lifecycle:** availability, load/unload, upgrade compatibility,
   cancellation, in-flight drain, resume and unknown-outcome reconciliation.
6. **Resource policy:** declared CPU/memory or work slots, concurrency, known
   versus unknown quota, time bounds and cost accounting.
7. **Observability:** stable invocation/Work IDs, meaningful events,
   progress, failure classification and versioned diagnostic evidence.
8. **Tests:** contract conformance, negative cases, reference backend,
   cross-plugin integration, one real-Host path and fault-injection recovery.

## Contracts for the intended system

| Capability seam | Candidate input/output | What it must never do |
|---|---|---|
| Intent parser and validator | Strict versioned Intent proposal → canonical identity/criteria | Auto-approve scope or mutate a settled revision |
| Plan proposer | Authorized Intent revision → plan proposal Artifact + rationale | Admit Work directly from model output |
| Plan/graph validator | Plan candidate → bounded/cycle/capability/authority diagnostics | Invent missing approval or declare speculative dependencies satisfied |
| Item readiness/caller | Accepted plan and evidence → eligible Item submission | Become a second Work/Claim ledger |
| Worker/Runtime | Exact step inputs → output Artifacts + observations | Mark an Intent fulfilled or grant itself Effect rights |
| Verifier | Exact subject + pinned criteria → evidence-backed verdict | Treat missing evidence, old subject or model praise as pass |
| Outcome evidence assessor | Intent obligations + verified results → proof coverage report | Redefine criteria or count unproved outcomes as achieved |
| Effect adapter | Authorized intent → applied/failed/unknown, reconciled | Retry an unknown external action blindly |
| Read-only progress view | Authoritative records → milestone, reasons, proof links | Keep a mutable second status source or expose private sockets |

These are candidate responsibilities, not nine packages. Test any new
seam in the smallest end-to-end example.

## Composition topology (illustrative)

~~~text
    User Intent + policy
           |
       validator   [pure contract]
           |
      plan proposer [optional, untrusted output]
           |
     graph validator [deterministic]
           |
   authorized caller [no model authority]
           |
      Work Controller [authoritative ledger]
         /     |       \
      Worker Verifier  Effect  [registered capabilities]
         \      |       /
        Artifact/provenance ledger
                 |
          read-only projections
           /           \
      proof gaps    milestones
~~~

This is a contract map, not a deployment or execution DAG. Exchange
typed Artifacts through narrow services, never private databases or chats.

## Levels of test isolation

| Level | What to prove |
| --- | --- |
| Unit/schema | Deterministic rejection of malformed, overbudget or unauthorized inputs. |
| Port | Every implementation handles failure, unknown, timeout and compatibility consistently. |
| Composition | Test strict fakes and paired implementations for schemas, dependencies, provenance and Artifact lineage. |
| Real Host | Exercise DSH injection, Sandbox, effective config, CLI/MCP, persistence, disable/re-enable, crash, restart and replay. Mocks cannot qualify this. |
| Adversarial | Reject wrong subjects, fake success, lost receipts as proof, untrusted instructions, unauthorized effects, stale evidence and double execution. |
| Benchmark | Compare against native and no change: verified outcomes per operator action, escapes, operator minutes, maintenance and performance. |

## Trust is not automatically modular

**A plugin API is not a sandbox.** In-process code can use Host permissions.
Pin and review dependencies, grant least privilege and confine spawned
processes independently. Model output is data, never config, code or approval.

Keep Work identity, content addressing, operator authority, acceptance
and effect idempotency intact. Require accessible evidence for the exact
subject and criteria. Reconcile or hold unknown effects.

## Capability granularity rule

Add a package or row only for an observed benefit unavailable at an
existing boundary: independent lifecycle, configuration, deployment,
trust or dependency isolation, a versioned external contract or materially
better testing and maintenance. Keep utilities with their owner. Avoid
duplicate schemas, registries, caches, cycles or nested orchestrators.

## Learning from other projects

Use [Beads](https://github.com/gastownhall/beads) for typed dependency
edges and ready-work explainability,
[Gas City](https://github.com/gastownhall/gascity) for control-only nodes
and graph compilation,
[Zeroshot](https://github.com/the-open-engine/zeroshot) for typed
validation and bounded reviewer loops,
[Paperclip](https://github.com/paperclipai/paperclip) for goal hierarchies
and operator attention queues, and
[Paseo](https://github.com/getpaseo/paseo) for provider session adapters.
The goals are *understanding and testing*, not replacing these parts
by default. See [RES-0033](../research/RES-0033-intent-to-evidence-graph-vision.md)
and [maintenance and evidence discipline](../research/RES-0025-agent-orchestration-landscape-20261203.md#evidence-discipline)
for the source-aware research process.

## Review gate for proposed implementation

Before accepting a new capability, demand one documented example of
the Work/Intent failure it fixes, a source-local owner, its port and
version, exact activation/dependency rules, a failing contract test,
a real-Host integration test, in-flight rollback and a measurement
against improving existing code. If it cannot satisfy these, keep
the capability as research or a pure library.

**Accepted system rules still win.** Any change to the seven layer
table, DSH plugin behavior or caller/Host authority needs the
appropriate operator-reviewed ADR/test changes.

## Capability evolution and replacement readiness (draft)

Test a single qualified Worker against the whole task first. Abilities,
Roles and tiers show eligibility, not competence. Compare cost, quality,
operator time and failures under the same authorization for each relevant
direction (Engineering, Development, Scientific Research).

Use the proposed [reuse-first evolution lifecycle](reuse-first-architecture.md#evolution-without-lock-in-a-replaceability-contract):
pin contracts and versions, isolate credentials, drain Attempts, read old
Artifacts and verify exact subjects after a switch. Prove rollback and
client portability. Never swap a running Attempt or replay unknown Effects.
Keep the incumbent absent measured benefit. This does not automate upgrades
or override the [review gate](#review-gate-for-proposed-implementation).

## Standards-first interoperability (proposed clarification, 2026-12-15)

Use standards at their boundaries. System keeps domain guarantees.
This does not change ADR-0017/0025 or authorize migration.

- **MCP:** caller tools, resources and Tasks through `@system/mcp`.
  Use the pinned SDK's negotiation and [client matrix](../operations/mcp-clients.md).
- **ACP:** candidate adapter for compatible coding agents after failure
  and compatibility tests, not a caller protocol or replacement for
  Work/Attempt/Artifact/Verdict semantics.
- **DSH/Cordis:** plugin lifecycle, injection, config and composition.
- **Vendor APIs, CLIs and workspaces:** keep provider behavior in adapters.
  Reuse worktrees, terminals and remote sessions without delegating approvals
  or ledger ownership.

A plugin proposal must include a **standard/SDK version matrix**, supported/unsupported capabilities, session/attempt ID mapping, auth boundary, cancellation/reconnect/unknown-outcome behavior, exact-subject evidence mapping, conformance tests and rollback path. See the [MCP/ACP conformance audit](../research/RES-0060-package-and-protocol-conformance.md).

The current packages should be audited **in place first**. In particular `@system/mcp`, `@system/runtime-cli`, `@system/runtime-web`, `@system/attempt`, `@system/host-protocol` and the Cordis bundle already exist; avoid duplicate abstractions and do not rename packages without an accepted ADR and layer-test update.
