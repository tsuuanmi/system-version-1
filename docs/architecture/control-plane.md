---
type: architecture
status: active
reviewed: 2026-12-15
implements: [requirements/purpose]
decided-by: [ADR-0001, ADR-0002, ADR-0003, ADR-0004, ADR-0012, ADR-0017, ADR-0018, ADR-0025, ADR-0044, ADR-0049]
covers: [packages/bundle/cordis.patch.yml]
---

# System control-plane architecture

System owns durable Work on DSH/Cordis. Existing agents and tools
execute it through plugins or adapters. See
[ADR-0001](../decisions/ADR-0001-control-plane-on-dsh.md) and the
[Product Charter](../requirements/purpose.md).

**Implemented:** MVP-0, three-attempt Brainstorm and B4 concurrency fixes.
See [packages](../../packages/README.md), [MVP-0 evidence](https://github.com/tsuuanmi/System/blob/709942819e56c57452bf72c2db019c845fca1d74/PLAN.md)
and [PLAN.md](../../PLAN.md). Source and tests settle exact behavior.

## Logical topology

```text
Operator → CLI/MCP → System control plane
  Work state · policy/effects · evidence/verification
                        ↓ capability and run admission
                DSH/Cordis profiles and services
                        ↓ Worker/plugin adapters
          Software Engineering or Research tools/models
                        ↓ Artifacts and events
                System durable Work state
```

One DSH process can host these responsibilities. No separate scheduler,
daemon or network boundary is required.

## Ownership contract

| Concern | System control plane owns | DSH / execution plugin owns |
|---|---|---|
| Work | Work identity and lifecycle, its Task, optional pinned Workflow config ID, Artifact-ID handoff and acceptance | run/session-local execution detail |
| Worker | admitted capabilities, assignment, external identity/attempt | concrete model loop, tools and provider-specific protocol |
| Artifacts | stable references, version/provenance and input/output contracts | production of bytes/patches/reports through tools |
| Effects | authorization, idempotency identity, reconciliation/uncertainty | permitted invocation of a concrete external operation |
| Verification | select verifier capability by config; bind verdict to Artifact ID and criteria | test runner, citation checker or optional review implementation |
| Usage | provenance, aggregation and validity flags | provider observations and local metering if available |
| Plugins | required capability contracts, safe admission/drain policy | installation, config layering, service lifecycle, enabled state |
| Operator | meaningful approval, override and decision records | presentation surfaces / notification transport |

A human gives an Approval at a terminal (`system approve`, `deny`) or through `system mcp` under the conditions of
[ADR-0036](../decisions/ADR-0036-an-approval-may-come-through-system-mcp.md); the Host records the channel.

Reuse proven DSH persistence, approval, credential and sandbox services.
System retains permission and recovery duties. Require a named authority
and demonstrated contract gap before adding a store or gate.

## Change the execution plane without changing authority

DSH/Cordis composes services. MCP connects callers. A caller selects an
Item and submits a Task; scheduling adds no authority. A Worker's thread,
workspace or completion cannot replace Work, Artifact or Verdict IDs. See
[ADR-0012](../decisions/ADR-0012-host-carries-works-on-never-picks-items.md) and
[ADR-0044](../decisions/ADR-0044-build-for-a-smarter-model.md).

To qualify an adapter, pin subject, criteria and allowed effect. Compare
results and recovery with the current route, including a lost response
after submission. Reconnect to the same Work, do not resubmit. Reconcile
unknown effects before retry.

## Work vs Workflow and deterministic Artifact-ID handoff

A Task is the input to Work. An optional [Workflow](workflow-composition.md)
configures steps and dependencies. Admission pins the resolved config
by Artifact ID; edits affect future Work only. Pass immutable typed IDs,
not conversations. Replay persisted observations, not generation.
[Verification](artifact-verification.md) binds exact result and criteria;
there is no universal review sequence.

## Kernel / active-composition rule

Audit effective dependencies for the two
[MVP workflows](../requirements/purpose.md#success-means). Justify every
extra plugin. In [`@system/bundle`](../../packages/bundle/README.md),
`cordis.patch.yml` omits `dsh-base`, disables `runtime-web` by default
and mounts patched `sandbox-local`. `system-host` runs the Host;
`system-app` is `@system/cli/row` ([ADR-0024](../decisions/ADR-0024-no-system-app.md)).
`system doctor` (`system-doctor`) reads mounted rows from the Loader;
offline smoke also checks composition.

- Installed does not mean enabled. Check effective profile/bundle and
  row config, precedence and optional hot reload against pinned DSH,
  not UI state. Disabled code remains installed, not sandboxed.
- A missing required capability must block and identify dependent Work.
- **Not implemented for plugin unload:** block new assignments, drain,
  migrate compatibly or safely stop and reconcile in-flight work, preserve
  state/effects/evidence, and check version compatibility on re-enable.
  The [Host](host.md#start-stop-and-recovery) drains for upgrades and
  update holds, not [in-flight unload](../../packages/work/README.md#known-limitations-and-deferred-work).

## Trust and safety boundary

Installing in-process code requires operator trust, source/version
allowlists and dependency review ([ADR-0001](../decisions/ADR-0001-control-plane-on-dsh.md)).
Do not admit untrusted code that can bypass effect or policy gates.
Constrain credentials and egress with tested Host/tool controls, not
plugin labels. Treat Worker output as untrusted evidence and account for
in-flight Work during updates or disablement.

**Limitation:** Workers run as the operator in per-attempt worktrees with a
throwaway `HOME` and no push credentials. An attempt and a check run are
confined by DSH's Sandbox (filesystem policy of
[`@system/attempt`](../../packages/attempt/README.md#sandbox-policy), where the
Account enables it), but **the network is kept**: egress control, containers
and an allowlisting proxy are not built
([ADR-0004](../decisions/ADR-0004-mvp-0-operating-decisions.md)).

## Domain independence

The two MVP domains share identity, Attempts, Artifact references,
effects, policy, verification and terminal states. Only Workflow data,
adapters, tools and validation differ.

| Boundary | Software Engineering | Research |
|---|---|---|
| Input | task + repository scope | question + source/egress scope |
| Worker execution | coding adapter and tools | research adapter and search/tools |
| Result artifact | patch/commit or checked tree | report + source references |
| Verification | test results, review/landing policy | provenance and citation/claim checks |
| Accepted result | approved result, optionally landing | accepted report |

One controller across domains is a release-blocking MVP proof.

## Invariants

See also [Host recovery](host.md#crash-and-recovery-invariants) and
[Artifact contracts](artifact-verification.md).

1. Attribute decisions to an operator or policy version.
2. Record usage source and `known`, `partial` or `unavailable` outcome.
   Unknown is not zero (`packages/work/src/usage.ts`). Cumulative resumed
   reports lack deduplication.
3. Admission sees effective overrides. Disabling optional plugins cannot
   invalidate core state or bypass admission. Missing required plugins
   block dependent Work, not unrelated healthy plugins.
4. System policy and verifiers decide acceptance, not Workers.
5. Brainstorm uses the same controller as both MVP domains.

## Third domain and where the open details were settled

[Brainstorm](brainstorm-composition.md) runs two proposals and a synthesis
without a Team plugin, new Worker type or mandatory verifier. Provider
diversity is preferred, not required. The [Host](host.md) replaces PID locks.

MVP-0 storage, Worker adapter and effect executor are chosen in
[ADR-0004](../decisions/ADR-0004-mvp-0-operating-decisions.md). The DSH bundle
and profile are settled in
[`packages/bundle/cordis.patch.yml`](../../packages/bundle/cordis.patch.yml), the
restart protocol in [Host](host.md#start-stop-and-recovery) and upgrading in
[Releases](../operations/releases.md); the Work schema is in
[Work record](work-record.md). The DSH evidence is in the retired RES-0003
([ledger](../governance/retired.md); its sources are listed in
[ADR-0001](../decisions/ADR-0001-control-plane-on-dsh.md#evidence-and-follow-up)); the tests are the
[Charter's](../requirements/purpose.md#success-means).

## Core concepts and who owns them

Typical path ([GLOSSARY](../../GLOSSARY.md)), not mandatory:
**Intent → Items → Tasks → Works → Attempts → Artifacts**.
An Intent can precede any Work. Tasks can bypass Items. Steps may need
several Attempts. Where configured, Verdicts bind exact Artifacts and
required passes gate effects; [some Workflows](../decisions/ADR-0042-an-item-is-done-by-a-work-that-merges-nothing.md)
need neither. Work can finish an Item. **Done Items are evidence, not
proof of an Intent's Outcome.**

| Concept | Recorded as | Made by | Built |
|---|---|---|---|
| Intent | `intent@1` Artifact | a caller, settled with the Operator | yes |
| Item | an `item@1` Artifact in the Host's store, one row per Item naming its current version (ADR-0049), ID from the Host ([ADR-0041](../decisions/ADR-0041-the-host-allocates-item-ids.md)) | a caller | yes |
| Task | immutable record; an Item's file is its instructions | a caller | yes |
| Work | [Work record](work-record.md), pinned Workflow | the Host, on a caller's submit ([ADR-0012](../decisions/ADR-0012-host-carries-works-on-never-picks-items.md)) | yes |
| Attempt | the Work's history, an Attempt log Artifact | the Host, on one Worker | yes |
| Verdict | Verdict Artifact bound to subject and criteria | a Verifier in a check step | yes |
| Effect | intended, then observed, in the Work's history | an effect step | yes |
| Outcome | nothing | nobody | no: no Intent-level acceptance |

### Layers of ownership

| Layer | Owns | In the tree | Standard reused |
|---|---|---|---|
| System core | the concepts above, Authority, Effects, recovery, admission | `@system/work`, `@system/artifacts`, `@system/effects`, `@system/host` | git, JSON Schema |
| DSH/Cordis | hosting, plugin lifecycle, config, injection, the Sandbox | [`cordis.patch.yml`](../../packages/bundle/cordis.patch.yml) | Cordis ([ADR-0001](../decisions/ADR-0001-control-plane-on-dsh.md), [ADR-0017](../decisions/ADR-0017-plugin-boundaries-follow-dsh-seams.md)) |
| Runtime adapters | one Attempt of an outside agent program, read into Artifacts and usage | `@system/runtime-cli`, `@system/runtime-web` ([ADR-0018](../decisions/ADR-0018-runtimes-plug-into-the-worker-registry.md)) | each Runtime's headless interface |
| Caller entry points | asking the Host for an operation | the `system` CLI, `system mcp` | MCP ([ADR-0034](../decisions/ADR-0034-mcp-is-the-2026-07-28-era-on-sdk-v2.md), [ADR-0037](../decisions/ADR-0037-a-submitted-work-is-an-mcp-task.md); form elicitation, [ADR-0039](../decisions/ADR-0039-an-approval-through-system-mcp-is-confirmed-by-a-form-elicitation.md), accepted, not built) |
| Outside tools | whatever they do outside System | none adopted as a Work authority | |

- Runtime “done” and MCP completion are neither Verdicts nor Outcomes.
- ACP is a candidate Runtime interface, not a caller protocol. No ACP code
  exists; [RES-0052](../research/RES-0052-protocols-telemetry-and-sandbox.md)
  found it cannot replace current parsers.
- Use authorized Runtime, Verifier, Effect, client or DSH/Cordis service
  boundaries. No second ledger, approval or verification authority.
  Apply the [plugin review gate](plugin-composition-principles.md#review-gate-for-proposed-implementation),
  [ADR-0025](../decisions/ADR-0025-packages-sit-in-layers.md) and ADR-0017.
