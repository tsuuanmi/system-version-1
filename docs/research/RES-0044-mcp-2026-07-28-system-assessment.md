---
id: RES-0044
type: research
status: active
date: 2026-12-09
summary: "MCP 2026-07-28 protocol inventory and System adoption assessment: what changed since 2025-11-25, ownership boundaries, adoption options and ROI hypotheses (pull request #1027)."
related: [ADR-0034, ADR-0033]
---

# MCP 2026-07-28: protocol research and System adoption assessment

> Research only · 2026-12-09 · Status: exploratory / non-normative. No implementation change or architectural decision is implied.

> **Decided by [ADR-0034](../decisions/ADR-0034-mcp-is-the-2026-07-28-era-on-sdk-v2.md) (2026-12-09):** SDK v2 (`@modelcontextprotocol/server` 2.5.0) is stable and implements 2026-07-28; System serves the 2026 era only, with no 2025 fallback. The open questions below are kept as the research record; the measured client behaviour is in the ADR.

## Executive decision

**Recommendation:** audit compatibility first; reuse official SDK and conformance tooling; adapt the stateless protocol and Tasks extension at the MCP boundary; preserve System's existing durable Work, artifact, verification, and approval ownership. Do **not** introduce another task engine, session manager, evidence database, or plugin host.

System's charter: *Work persists. Workers change. Humans govern.* Primary release domains: software development and scientific research. This study must not extend the stable-release scope by default.

## Source of truth and version ledger

- Stable specification (latest verified 2026-12-09): [2026-07-28 release](https://github.com/modelcontextprotocol/modelcontextprotocol/releases/tag/2026-07-28).
- [Official release explanation](https://blog.modelcontextprotocol.io/posts/2026-07-28/).
- [Full specification](https://modelcontextprotocol.io/specification/2026-07-28).
- [Normative changelog](https://github.com/modelcontextprotocol/modelcontextprotocol/blob/main/docs/specification/2026-07-28/changelog.mdx).
- [Version negotiation](https://github.com/modelcontextprotocol/modelcontextprotocol/blob/main/docs/specification/2026-07-28/basic/versioning.mdx).
- [Tasks extension](https://github.com/modelcontextprotocol/ext-tasks/blob/main/specification/2026-07-28/tasks.md).
- [TypeScript SDK roadmap](https://github.com/modelcontextprotocol/typescript-sdk/blob/main/ROADMAP.md).
- [MCP roadmap](https://blog.modelcontextprotocol.io/posts/mcp-roadmap/).
- Optional extensions to assess independently: [Skills](https://github.com/modelcontextprotocol/ext-skills), [Events](https://github.com/modelcontextprotocol/ext-events), [MCP Apps](https://github.com/modelcontextprotocol/ext-apps), [Server Card](https://github.com/modelcontextprotocol/ext-server-card). Verify maturity and SDK support individually; experimental does not mean production-ready.

Normative MUST/SHOULD requirements are distinguished below from System proposals. Do not extrapolate from an extension proposal into core protocol requirements.

## Complete protocol change inventory (2025-11-25 → 2026-07-28)

| Area | Verified protocol change | Compatibility / System implication | Evidence |
|---|---|---|---|
| Sessions | Remove protocol-level sessions and `Mcp-Session-Id`; cross-call state via explicit handles | Audit reliance on sticky sessions, retain Work-owned durable state | changelog SEP-2567 |
| Initialization | Remove `initialize` and `notifications/initialized` for modern protocol | Version-aware dual-era transport adapter | changelog SEP-2575 |
| Request metadata | Each request declares protocol version and client capabilities; SHOULD include client identity | Per-request validation, no ambient negotiated state | versioning |
| Discovery | Server MUST implement `server/discover`; client MAY call | Capability registry adapter, not mandatory client round-trip | versioning |
| Version mismatch | `UnsupportedProtocolVersionError` (-32022) with supported versions | Test negotiation, downgrade only to mutually supported version | versioning |
| Notifications | `subscriptions/listen` long-lived POST response; scoped change subscriptions | Separate optional notification stream from request handling | changelog SEP-2575 |
| Progress | Request-scoped progress and message notifications stay on response stream | Preserve progress correlation | changelog |
| Legacy operations | Remove `ping`, `logging/setLevel`, roots-list-changed notification | Legacy compatibility layer, no silent behavior loss | changelog |
| Async Tasks | Move Tasks from experimental core into `io.modelcontextprotocol/tasks` extension | External task adapter; internal Work remains source of truth | ext-tasks |
| Task API | `tasks/get`, `tasks/update`, `tasks/cancel`; remove `tasks/list` and blocking `tasks/result` | Map lifecycle and access control explicitly | ext-tasks |
| MRTR | `InputRequiredResult` with `inputRequests`; client retries with `inputResponses` | Explicit suspend/resume; no unbounded live connection | changelog SEP-2322 |
| Result discriminator | Core results require `resultType: complete | input_required`; Tasks adds `task` | Typed decoder and old-server fallback | changelog |
| SSE recovery | Remove `Last-Event-ID` and event redelivery for Streamable HTTP | New request ID on retry; idempotency required for side effects | changelog |
| Extension negotiation | Capabilities have `extensions` map, opt-in on both sides | No implicit extension enablement | versioning |
| Routing headers | `Mcp-Method`, `Mcp-Name`; `x-mcp-header` custom parameter mapping | Gateway routing, policy enforcement and sanitization | changelog SEP-2243 |
| Cache | `ttlMs` and `cacheScope` required on designated list/read results | Respect private/public boundaries and invalidation | changelog SEP-2549 |
| Determinism | Tools SHOULD have deterministic ordering | Stable catalogs and prompt-cache efficiency | changelog |
| Schema | Full JSON Schema 2020-12 keywords; `structuredContent` any JSON value | Strict schema validation, bounded ref resolution | changelog SEP-2106 |
| Tracing | OTel `traceparent`, `tracestate`, `baggage` in `_meta` | Trace Work→Tool→Verifier without leaking secrets | changelog SEP-414 |
| OAuth | RFC 9207 issuer validation, issuer-bound credentials, application_type | Prevent issuer mix-up and credential reuse | changelog |
| Client registration | DCR deprecated in favor of Client ID Metadata Documents | Support compatibility without new DCR dependency | changelog |
| Errors | MCP-reserved -32020..-32099; HeaderMismatch -32020, MissingCapability -32021 | Typed error mapping and test fixtures | changelog |
| Resources | Not-found now -32602 | Verify clients handle change | changelog |
| Deprecation | Roots, Sampling, Logging; HTTP+SSE; includeContext values | Inventory usage; do not confuse MCP feature deprecation with System internals | changelog |
| Governance | Active/Deprecated/Removed; minimum 12-month deprecation window | Adopt explicit compatibility policy, not wholesale upstream lifecycle | changelog |

## Existing System architecture and ownership boundaries

Sources to inspect before drawing any implementation conclusions:
- [Product charter](../requirements/purpose.md), [stable release](../requirements/stability.md), [vision](../requirements/vision.md)
- [Plugin composition](../architecture/plugin-composition-principles.md), [control plane](../architecture/control-plane.md)
- [Artifact verification](../architecture/artifact-verification.md), [Work record](../architecture/work-record.md), [host recovery](../architecture/host.md)
- [Workflow composition](../architecture/workflow-composition.md), [research index](README.md)
- `packages/` source, dependency manifests, test suites and any MCP integration package(s).

**Confirmed from project docs:** System already owns durable Work and Work records, artifact-ID handoffs, verifier contracts, human approvals, and DSH-hosted plugin composition. **Not yet confirmed:** installed MCP SDK/version, modern wire compatibility, exact transport behavior, gateway topology, MRTR support, Tasks extension, and benchmark results. Do not label any gap 'missing' until code and tests have been inspected.

### Ownership rules

| Concern | Canonical owner | MCP responsibility |
|---|---|---|
| Work lifecycle, recovery, checkpoints | System Work/host | expose handles and status, not duplicate orchestration |
| Task execution and scheduling | System workflow engine | Tasks extension adapter if justified |
| Artifact identity and provenance | System artifact contract | reference IDs, no second artifact store |
| Verification and evidence coverage | System verifier/evidence contract | structured tool outputs and trace links |
| Human authorization | System policy/approval gate | MCP consent and auth are additional boundaries |
| Plugin lifecycle | DSH/System plugin composition | negotiate capabilities, do not create competing host |
| Transport / wire interoperability | MCP SDK / adapter | follow normative spec and conformance suite |

## Deep dives and adoption tests

### A. Stateless core and dual-era compatibility — P1 after audit

A modern MCP request carries version and capabilities in `_meta`; HTTP also carries `MCP-Protocol-Version`. Server discovery is required, but optional for clients. Sessionless transport **does not** eliminate durable application state.

Acceptance:
1. modern client can call tool without `initialize`;
2. modern server supports `server/discover`;
3. unsupported version returns supported-version set and correct error;
4. legacy 2025-11-25 clients use an isolated compatibility path if product requires them;
5. 10 independent concurrent Works do not depend on sticky MCP sessions;
6. restart preserves Work records and does not accidentally replay side effects.

### B. MRTR and human input — P2

MRTR replaces server-initiated sampling/elicitation with `resultType: input_required`, `inputRequests`, retry and `inputResponses`. Use the existing System approval checkpoint and policy boundary, not a second approval queue.

Safety and correctness: bind request state to caller/work/action, sign or store opaque state server-side, expire it, reject cross-tenant resumes, use idempotency keys for side effects, and test duplicated/late/out-of-order responses. Do not claim MRTR alone provides durable execution.

### C. Tasks extension — P1 adapter

Tasks are server-directed, opt-in through per-request client capabilities. `tools/call` can return `resultType: task`, with task ID and status; client polls via `tasks/get`, sends mid-flight input via `tasks/update`, and cancels via `tasks/cancel`. Client MUST handle either normal or task result. Server MUST NOT return task result to clients that did not advertise extension. **Upstream clarification:** the Tasks extension overview and SEP-2663 are authoritative on capability gating; the core changelog's wording is inconsistent. See [historical source audit](#historical-source-audit).

Map external task ID to existing internal Work/Task identity; enforce per-request authorization and unguessable IDs. Cancellation is a request, not proof that all external effects were rolled back. Test completed, failed, cancelled, input_required, restart, duplicate update and cross-caller access.

### D. Discovery, caching and tool-context cost — P1

Deterministic tool ordering plus cache metadata (`ttlMs`, `cacheScope`) can reduce repeated discovery and prompt-cache churn. Measure baseline tokens, catalog bytes, tool discovery latency, cache hit rate, and invalidation correctness before optimization. Private catalogs must never enter shared cache. Test `toolsListChanged` subscriptions and cache expiration.

### E. Structured evidence and verifiers — P0 research priority

JSON Schema validation proves *shape*, not scientific truth or software correctness. Proposed System-specific mapping (not a standardized MCP extension):

```text
Work → Task → ToolInvocation(traceId)
                    ├─ input/output schema check
                    ├─ Artifact IDs + hashes
                    ├─ Verifier run + version
                    ├─ Claims and supporting evidence IDs
                    └─ Unverified claims / uncertainty
```

Use the existing artifact/verifier contracts. Verify exact-subject evidence and provenance; don't treat a tool's `isError=false` or a schema-valid response as verified. Acceptance: reproducible verifier result, source/artifact references, explicit unknown claims, and negative cases where structurally valid output is false.

### F. Observability — P2

Propagate OTel trace context through MCP `_meta` and connect it to Work/Task/tool/verifier spans. Redact secrets and sensitive research data from baggage, attributes and logs. Verify cross-worker trace continuity and avoid high-cardinality unbounded identifiers in metrics.

### G. Authorization and gateway — P1 where remote MCP exists

Check issuer validation, issuer-keyed credentials, Client ID Metadata Documents, per-request capabilities, header mismatch validation and least-privilege routing. Do not trust tool descriptions as authority. Threat-model SSRF, malicious tools, prompt injection, confused deputy, cross-Work task access, token exposure and replay.

### H. Optional extension watchlist — P3

Skills over MCP: compare against existing System skills and plugin discovery; evaluate context cost and versioned skill provenance.
Events: compare polling vs resumable event delivery, deduplication and backpressure; distinguish extension semantics from removed core SSE replay.
MCP Apps: optional sandboxed UI, not necessary for headless verification.
Server Cards: discovery metadata; do not depend on experimental contracts for release.
Evaluate each independently with maturity, SDK support, fallbacks and conformance status.

## Alternatives and ROI (hypotheses to benchmark)

| Option | Cost | Benefit | Decision |
|---|---|---|---|
| Reuse official TypeScript SDK v2 and conformance suite | low-medium | avoids protocol reimplementation | prefer |
| Implement MCP wire protocol from scratch | very high | limited unique value | reject |
| Build second Tasks scheduler | high | duplicate System engine | reject |
| Thin Tasks adapter | medium | interoperability for long-running Work | conditional adopt |
| Structured evidence mapping | medium | directly supports release-quality verification | prioritize |
| Stateless migration without legacy strategy | medium-high risk | scalability | audit first |
| Custom extension for evidence immediately | high | possible interoperability | defer until demonstrated external consumer |
| Cacheable deterministic discovery | low-medium | token and latency savings | benchmark then adopt |
| MRTR checkpoint integration | medium-high | human-in-loop reliability | adopt after recovery tests |

ROI must be quantified with actual baseline: p50/p95 tool latency, 10-Work concurrency, memory per Work, tokens/catalog refresh, failure recovery, verifier coverage, security regression, and implementation maintenance cost. No invented percentage gains.

## Required research follow-up and deliverables

1. **Repository inventory:** exact paths and package owners, MCP dependencies, client/server role, transports, version support, tool definitions, tests; annotate with commit SHA.
2. **Gap matrix:** protocol MUST/SHOULD, current implementation evidence, coverage, risk, change proposal, owner, effort and acceptance test.
3. **Architecture decision:** adapter vs SDK upgrade vs no change; ensure no second scheduler or plugin host.
4. **Conformance:** run official MCP conformance against legacy and modern variants as applicable; preserve reports.
5. **Benchmarks:** cold/warm discovery, cache invalidation, concurrent 1/5/10 Works, restart and retry, trace propagation.
6. **Threat model:** authorization, session removal, task ID access, MRTR replay, cache leaks, gateway header spoofing, malicious tool outputs.
7. **Domain pilots:** software development (code edit→tests→verified PR) and scientific research (analysis→artifact provenance→claim verification).
8. **Go/no-go:** promote only independently justified changes to implementation PRs; respect System stable-release gate.

## Proposed implementation PR boundaries (not approved by this research)

- PR-A: MCP version/transport conformance and compatibility tests.
- PR-B: deterministic discovery + cache correctness, only with benchmark evidence.
- PR-C: Tasks adapter to existing Work engine, only if external clients need it.
- PR-D: MRTR adapter to existing approval/checkpoint lifecycle.
- PR-E: evidence mapping and OTel trace linkage using existing verifier contracts.

Each PR must include: bounded scope, rollback plan, protocol fixture tests, security negative tests, benchmarks, and proof that no duplicate architecture was introduced.

## Explicit non-goals

No runtime changes in this PR. No promise of 2026 compatibility before tests. No automatic upgrade of all dependencies. No change to accepted Product Charter, Vision or stable scope. No speculative new packages. No new second brain, task engine, scheduler, verifier, or artifact database. No treating extension drafts as stable standards.

## Historical source audit

The static audit from RES-0045 is consolidated here. It examined
`main@f1ae7493d049285c1efc885d27ef2479dc3beeaf` on 2026-12-09, before the
SDK v2 cutover and removal of the old stdio front. The matrix below is a
historical experiment proposal, not a current compatibility promise.
See [RES-0060](RES-0060-package-and-protocol-conformance.md) for the later
conformance review and [MCP clients](../operations/mcp-clients.md) for observed
client behaviour. [Unabridged RES-0045](https://github.com/tsuuanmi/System/blob/5d8cdb26a95b5f746fd58331a59d257d0779dcdd/docs/research/RES-0045-mcp-2026-source-audit.md).

### Confirmed source inventory

| Path | Observed code/contract | Consequence |
|---|---|---|
| [packages/mcp/package.json](https://github.com/tsuuanmi/System/blob/f1ae7493d049285c1efc885d27ef2479dc3beeaf/packages/mcp/package.json) | `@modelcontextprotocol/sdk: 1.32.2` | SDK major-version migration required for 2026 support; verify upstream supported SDK matrix before selecting version |
| [packages/mcp/src/mcp.ts](https://github.com/tsuuanmi/System/blob/f1ae7493d049285c1efc885d27ef2479dc3beeaf/packages/mcp/src/mcp.ts) | `Server` from `sdk/server/index.js`, `StdioServerTransport`; handlers for tools, resources, read, subscribe, unsubscribe | MCP 2025-era surface; inspect remaining lines and tests before claiming exact compatibility |
| `packages/mcp/bin/mcp-front.mjs` (deleted by ADR-0035) | Stores and replays `initialize` and `notifications/initialized`; forwards pending JSON-RPC requests after child swap | Modern handshake-free requests require version-aware front; pending replay safety is critical |
| [scripts/mcp-probe.mjs](https://github.com/tsuuanmi/System/blob/f1ae7493d049285c1efc885d27ef2479dc3beeaf/scripts/mcp-probe.mjs) | Sends initialize, initialized, tools/list | Existing smoke test validates legacy MCP only |
| [packages/mcp/README.md](https://github.com/tsuuanmi/System/blob/f1ae7493d049285c1efc885d27ef2479dc3beeaf/packages/mcp/README.md) | stdio MCP thin Host client, dynamic caller-authority tools, work resources, update recovery | Preserve Host authority, tool parity, bounded outputs and stable front behavior |
| [packages/mcp/tests/mcp.test.ts](https://github.com/tsuuanmi/System/blob/f1ae7493d049285c1efc885d27ef2479dc3beeaf/packages/mcp/tests/mcp.test.ts) | Existing test file, inspect actual cases | Build protocol-version matrix on top of existing fixtures |
| [packages/testing/smoke/mcp-probe.test.ts](https://github.com/tsuuanmi/System/blob/f1ae7493d049285c1efc885d27ef2479dc3beeaf/packages/testing/smoke/mcp-probe.test.ts) | Smoke probe test | Add modern probe, do not delete legacy regression |
| [packages/cli/tests/mcp-schema.test.ts](https://github.com/tsuuanmi/System/blob/f1ae7493d049285c1efc885d27ef2479dc3beeaf/packages/cli/tests/mcp-schema.test.ts) | Tool-schema parity contract referenced by package README | Preserve CLI/MCP operation parity |

### Findings with evidence confidence

**Confirmed:** current MCP package uses SDK 1.32.2, stdio, legacy handshake, Host-mediated tool authority, Work resources and commandId-based retry handling (source + README). **Likely compatibility gap, not proven by runtime:** no `server/discover` implementation found in repository code search; no evidence yet of `resultType`/modern per-request metadata. **Unverified:** exact SDK 2.x migration API, remote HTTP deployment needs, 2026 client interoperability, conformance results, and whether existing runtime already supports dual protocol elsewhere.

### Upstream corrections to initial research

1. Tasks capability **is required** for a server to return task handles. Official Tasks extension says servers only return handles to clients declaring `io.modelcontextprotocol/tasks`; otherwise return normal result or `-32021`. This supersedes ambiguous wording in the core changelog and the initial study. See [extension overview](https://github.com/modelcontextprotocol/ext-tasks/blob/main/index.md) and [SEP-2663](https://github.com/modelcontextprotocol/ext-tasks/blob/main/seps/2663-tasks-extension.md).
2. `server/discover`: **server MUST**, **client MAY**; client compatibility probes on stdio are recommended. [Discovery specification](https://github.com/modelcontextprotocol/modelcontextprotocol/blob/main/docs/specification/2026-07-28/server/discover.mdx).
3. `ext-events` repository explicitly identifies itself as **experimental incubation**; its Events extension is **Beta**, not stable core. [Working group](https://github.com/modelcontextprotocol/ext-events).
4. Modern stateless wire transport does not imply System should discard its persistent Work records, Host socket or legacy stdio front. Distinguish *MCP session state* from *application durable state*.

### Front replay safety audit

Current front tracks unanswered requests by JSON-RPC ID and forwards them to a restarted child. Host client uses command IDs to deduplicate repeatable writes. Agent must trace exact command ID generation, persistence, receipt and retry across child/release restart, and identify any request that can be re-executed without idempotency protection. Separate:
- read-only request;
- write with durable commandId receipt;
- write with generated ID lost on restart;
- interrupted long-running tool call;
- unknown method/notification;
- duplicate request ID from client;
- update between two releases with different tool catalogs.

**Invariant:** no external side effect is blindly replayed. If outcome is unknown, return a recoverable status and reconcile with Host instead of repeating a non-idempotent operation.

### Migration compatibility test matrix

| Client | Server | Expected test |
|---|---|---|
| Legacy 2025-era stdio | Current SDK 1.x | Existing initialize, list, call, resource, subscription, update |
| Modern 2026 stdio | Modern adapter | server/discover, per-request _meta, resultType, tools, resources |
| Modern 2026 stdio | Legacy-only server | Discover probe and explicit documented fallback |
| Legacy client | Modern dual-support server | Legacy handshake remains functional or explicit compatibility error |
| Modern client with Tasks capability | Tasks adapter | task create/get/update/cancel; durable handle |
| Modern client without Tasks capability | Tasks adapter | regular result or -32021, never unsolicited task |
| Modern client with MRTR | MRTR adapter | input_required, retry, inputResponses, expiry |
| All combinations | Host restart/update | no lost Work, no unsafe replay, bounded recovery |

Test discovery supportedVersions, version mismatch (-32022), required resultType, legacy missing resultType fallback, schema validation, cancellation races, unauthorized task IDs, cache invalidation and subscription lifecycle.

### Research and measurement protocol

1. Record SDK version and supported protocol versions from lockfile and runtime; pin exact upstream tag/commit for every normative claim.
2. Run baseline tests and smoke probe. Collect logs without credentials.
3. Run official conformance suite against current server, then prototype modern adapter in disposable branch/worktree only after design approval.
4. Benchmark 1, 5, 10 simultaneous Works: startup time, p50/p95 tool call, RSS, reconnect success, duplicate-effect count (must be 0), tool catalog bytes, tokens consumed.
5. Trace Work→Tool→Artifact→Verifier using existing IDs; require exact-subject verification, not just valid JSON.
6. Security negatives: task ID enumeration, cross-caller Work access, MRTR replay, forged routing headers, private-cache exposure, untrusted tool output, OAuth issuer mix-up where remote MCP exists.
7. Record a **go/no-go** recommendation per capability with observed evidence and fallback.
