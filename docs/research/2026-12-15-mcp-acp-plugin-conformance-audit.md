---
type: research
status: draft
reviewed: 2026-12-15
related: [ADR-0001, ADR-0017, ADR-0025, architecture/plugin-composition-principles, architecture/control-plane]
---

# Standards-first plugin and protocol audit: MCP, ACP, DSH/Cordis

> Documentation and audit plan, **not** authorization to refactor, migrate protocol versions, rename packages, add dependencies or change accepted ADRs. Verify exact upstream specification versions and compatibility against pinned dependencies before any implementation.

## Rule: adopt standards at the correct boundary, not everywhere

| Boundary | Preferred contract | Existing System surface | Action |
|---|---|---|---|
| Human/AI caller to System | **Model Context Protocol (MCP)**, using SDK capabilities and negotiated version | `@system/mcp`, `@system/host-protocol` (internal only) | Keep MCP externally. Audit tools, Tasks, resources, elicitation, errors, auth and client variance; do **not** expose internal socket JSON-RPC as a new public protocol |
| Compatible coding-agent client to agent | **Agent Client Protocol (ACP)**, when provider implements it | `@system/runtime-cli` vendor adapters | Evaluate a *separate optional ACP adapter*; retain vendor CLI adapters for features ACP does not represent. Never call vendor CLIs ACP-compliant without a conformance test |
| Plugin lifecycle and dependency injection | **DSH/Cordis**, already selected | `@system/bundle`, Cordis rows, `./contract` exports | Keep current host and plugin seams; no new generic plugin framework |
| Agent tool integrations exposed by a worker | MCP where supported by that worker | Runtime-specific tool invocation | Do not confuse a worker's MCP client with System's MCP server |
| Git workspace and isolation | Git worktrees and existing process/sandbox facilities | `@system/git`, `@system/attempt` | Reuse; worktrees are not security isolation |
| Durable Work/Item/Artifact/Verifier | **System-owned domain contracts**, no equivalent interoperability protocol proven | `@system/work`, `@system/artifacts`, `@system/verifiers` | Retain domain contracts; standardize envelope/error conventions only where an actual boundary needs it |
| Provider-specific APIs | Vendor SDK/API, optionally ACP | `@system/runtime-cli`, `@system/runtime-web` | Keep provider-specific fields behind adapters; preserve fidelity |

**References (normative source to verify at implementation time):** [MCP specification](https://modelcontextprotocol.io/specification), [MCP TypeScript SDK](https://github.com/modelcontextprotocol/typescript-sdk), [ACP specification](https://agentclientprotocol.com/), [ACP repository](https://github.com/agentclientprotocol/agent-client-protocol), [Cordis](https://github.com/cordiverse/cordis). DSH/Cordis pinned package versions and System accepted ADRs govern actual composition.

## Existing package inventory and proposed audit

| Package | Existing responsibility (from package README) | Standards action | Risk to guard |
|---|---|---|---|
| `@system/mcp` | stdio MCP server; tools, Tasks, resources and approvals | Audit SDK-native behavior and per-client capability negotiation; keep MCP | MCP client/session differences, approval authority |
| `@system/host-protocol` | internal Unix socket JSON-RPC and version handshake | **Keep internal**, not a second public agent protocol | Breaking Host clients, replay |
| `@system/runtime-cli` | Claude Code, Codex, Antigravity accounts | Compare vendor adapters with ACP support matrix; add optional ACP only if measurable benefit | Loss of native CLI features, credentials, quota and context |
| `@system/runtime-web` | optional website worker, disabled by default | Evaluate MCP tools/ACP only if genuinely supported; otherwise narrow vendor-specific adapter | Browser auth, security and observability |
| `@system/attempt` | attempt lifecycle, spawner, sandbox and redaction | Keep internal runtime contract; normalize external status mapping in adapter | Mistaking session stop for accepted Work |
| `@system/work` | Work controller, workflow compiler and capabilities | Keep Work semantics; compare ACP capability descriptions only at adapter boundary | Duplicate scheduler/ledger |
| `@system/artifacts` | immutable artifacts and provenance | Preserve stable Artifact IDs; do not force MCP resource URI to replace internal ID | Provenance loss |
| `@system/verifiers` | exact-subject checks | Preserve verdict/evidence semantics | Treating agent self-report as pass |
| `@system/bundle` | DSH Cordis composition | Audit row IDs, service injection and declared dependencies | Shadow plugin registry or incompatible hot reload |

Additional existing packages (effects, schedule, host, doctor, cli, install, git, bootstrap, workflows, testing) remain under [package layers](../../docs/decisions/ADR-0025-packages-sit-in-layers.md); inventory all before suggesting a split or rename.

## Conformance checklist for each protocol adapter

1. Pin exact protocol and SDK versions; enumerate methods, optional capabilities, feature negotiation and known unsupported features.
2. Map request/response/error/cancellation/streaming/notifications to existing typed contracts; preserve provider-native information without inventing unsupported semantics.
3. Define trust and authentication: caller vs worker vs operator; secrets stay in approved stores; no privilege elevation through a bridge.
4. Map session ID, attempt ID, Work ID and provider instance ID distinctly; make restart/reconnect behavior explicit.
5. Prove lifecycle and failure behavior: cancellation, interrupted stream, unknown outcome, duplicate delivery, timeout, resource cleanup and safe retry.
6. Test exact-subject Artifact verification and immutable evidence before completion. Agent 'done' is never an acceptance verdict.
7. Benchmark latency, maintenance burden, provider feature coverage, cost and operator interventions against current adapter.
8. Provide a disable/rollback path and an unchanged fallback before switching default behavior.

## Proposed small PR groups after audit (not authorized Work)

- **A. MCP compatibility:** tests/docs for existing MCP server vs SDK and measured clients; fix actual interoperability gaps in place.
- **B. ACP feasibility spike:** optional ACP worker adapter prototype behind off-by-default composition, after upstream/version matrix and approval.
- **C. DSH/Cordis plugin conformance:** inspect `Config`, `inject`, `Context`, `./contract`, package-layer and lifecycle checks; improve existing packages without inventing plugin abstractions.
- **D. Runtime/workspace reuse:** benchmark Herdr, Paradev, Paseo, Orca, T3 Code against one concrete failing workflow; choose narrow adapter only if it beats existing implementation.

**Stop conditions:** no confirmed user pain; no tested upstream compatibility; duplicate authority; provider terms risk; unstable in-flight Work; inability to roll back; or no demonstrated improvement to verified outcomes per operator act.

## Local agent audit prompt

> Read ADR-0001, ADR-0017, ADR-0025, current package READMEs and source/tests, the active DSH profile, MCP client probe, and this audit. Produce an exact method/capability/SDK-version matrix for MCP and ACP (cite upstream source and pinned local code), and a per-package conformance table with file:line references and measured failing cases. Propose the smallest in-place changes grouped into independently reviewable PRs, with regression tests and rollback plans. Do not rewrite System-owned Work/Artifact/Verifier schemas into MCP/ACP types, add an agent protocol, build UI, migrate a dependency or modify an accepted ADR without operator approval.
