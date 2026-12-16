---
description: "Research proposal for a hybrid research Worker runtime using existing System Work/Attempt/Artifact/Verification boundaries."
kind: "research"
status: "proposed"
---

# Hybrid research runtime: browser + API-backed research workers

Date: 2026-12-16. Base: `dev`. Status: research only; no runtime behavior change.

## Decision requested

Keep browser-backed research as a first-class execution path and evaluate API-backed research through the existing WorkerPort boundary. Do **not** redefine `runtime-web` to mean a generic LLM gateway or implement a new orchestration engine. Prefer capability-based Worker selection using existing controller configuration over a new router. Promote only after comparative evidence.

## Source-grounded baseline

- [runtime-web README](../../packages/runtime-web/README.md): optional Cordis row, disabled by default, UI-map Site drivers, one Chrome per Account, tabs per Attempt; already advertises `research` and `web.search` capabilities.
- [runtime-web worker](../../packages/runtime-web/src/worker.ts): existing `WorkerPort`, `runAttempt`, `conversation@1`, error classification and Artifact writes. Preserve these semantics.
- [runtime-web ask](../../packages/runtime-web/src/ask.ts): internally uses a Responses-like shape for browser interactions; **not** proof that the browser is an API provider.
- [runtime-web index](../../packages/runtime-web/src/index.ts): account ownership, capability registration and sign-in lifecycle belong to the optional row.
- [ADR-0018](../decisions/ADR-0018-runtimes-plug-into-the-worker-registry.md), [ADR-0026](../decisions/ADR-0026-website-workers-are-a-ui-map-and-a-tab.md), [ADR-0040](../decisions/ADR-0040-a-step-may-run-on-another-machine-over-ssh.md): existing runtime, browser and machine decisions.
- [AGENTS.md](../../AGENTS.md): System owns durable Work/Attempt, immutable Artifact handoff, exact Artifact-bound Verification, authorization and effect recovery. DSH/Cordis remains host.

These are source observations, not proof of a functioning new provider.

## External reference: Gemini App2API

- [Repository](https://github.com/ShawTim/gemini-app2api), [API contract](https://github.com/ShawTim/gemini-app2api/blob/main/docs/API_SUPPORT.md), [completion contract](https://github.com/ShawTim/gemini-app2api/blob/main/docs/COMPLETION_CONTRACT.md), [pool](https://github.com/ShawTim/gemini-app2api/blob/main/src/gateway/pool.mjs), [tool protocol](https://github.com/ShawTim/gemini-app2api/blob/main/src/tool-protocol.mjs).
- Offers OpenAI-compatible Chat/Responses and MCP over an unofficial Google Gemini App HTTP/2 protocol, plus search and multi-account support. Its tool calling is prompt-protocol based, not native structured function calling. It may emit `finish_reason=stop` **with** `incomplete=true`; never interpret finish reason alone as verified completion.
- [Disclaimer](https://github.com/ShawTim/gemini-app2api/blob/main/DISCLAIMER.md): upstream service and subscription policies may prohibit third-party automation or multi-account routing. No account, quota, credential or access bypass is in scope. Use only approved access methods and test accounts. OpenAI ChatGPT subscriptions do not automatically grant arbitrary OpenAI API access.

## Proposed boundary (conceptual, not a new public schema)

`Work / Attempt -> existing WorkerPort -> [browser-backed | official API-backed | approved subscription bridge] -> existing Artifact provenance -> existing Verifier`.

Worker capabilities should distinguish `research`, `web.search`, native search, structured output, citation metadata, multimodal inputs, and deep-research workflow where actually available. Inspect existing capability vocabulary before adding any new names. A model endpoint does not imply search, deep research, valid citations or native tool execution.

Normalize execution observations **inside** the existing WorkerResult/Artifact contracts wherever possible: provider, transport, model, non-secret account ref, request/attempt identity, elapsed time, upstream termination evidence, partial/incomplete/error classification, source URLs and retrieval timestamps when available. Avoid new persisted fields until the N-1 schema migration policy has been checked. Runtime success means generation/delivery success, not verified factual correctness or completion of the user's Work.

## Scope and non-goals

1. **R0 audit, no behavior change:** trace `@system/runtime-web`, `@system/runtime-cli`, `@system/work`, `@system/attempt`, `@system/artifacts`, `@system/verification`, bundle registration and config. Map existing capabilities, ownership, evidence formats, timeout/cancel/health behavior and available provider interfaces. Identify any relevant active PRs and ADR conflicts. Decide whether an existing row can host API-backed Workers; do not assume a new package is needed.
2. **R1 isolated experiment:** compare existing browser research against a permitted official API or independently hosted bridge outside System first. If justified, add an opt-in Worker adapter behind existing registration, disabled by default. Do not move browser accounts, read browser credentials, or auto-enable third-party services.
3. **R2 comparative evaluation:** run 20 quick, 20 multi-source and 20 deep-research tasks with paired inputs and close timing. Collect latency p50/p95, completion/partial/error rate, verifiable URL/claim coverage, result quality judged independently, resource/quota consumption and recoverability. Report by workload, not just an aggregate winner.
4. **R3 gated promotion:** decide whether to retain both paths, enable an optional adapter, or stop. Only add routing changes if existing capability selection demonstrably cannot express the requirement.

Explicitly out of scope: new UI, scheduler, ledger, plugin framework, orchestration engine, model proxy, generic OpenAI API service, browser-cookie extraction, reverse-engineered ChatGPT private APIs, hidden quota pooling, automatic account rotation to evade limits, unbounded retries, and unverified claims of Deep Research equivalence.

## Acceptance and safety gates

- One Work ledger, one Attempt lifecycle and immutable Artifacts; caller-owned Item selection and existing authorization/effect boundaries unchanged.
- Provider response and tool-call proposals are untrusted; never execute tools without existing caller authorization. Validate structured arguments, provenance and citations independently.
- Preserve `partial` vs `complete` vs `failed`, including SSE `incomplete` markers; a dropped stream is not a verified success. Unknown side effects never blindly retried.
- Account secrets stay in operator-managed private state; logs, Artifact contents and CI fixtures must not leak OAuth tokens, cookies or subscription identifiers.
- No subscription bridge production use without policy/security review and explicit opt-in. No dependency on undocumented private endpoints in System core.
- Tests: deterministic offline contract tests first (success, partial SSE, malformed tool call, quota/auth/timeout, cancellation, citation validation, retry boundaries); opt-in live smoke and real Host verification before rollout. Record exact SHAs, test commands, outputs and what was not run.
- Follow repository governance: `python3 scripts/docs.py trace <path-or-ID>`, `python3 scripts/docs.py check`, `python3 scripts/docs.py sync --check`, `corepack pnpm check`, formatting, and affected checks. A behavior change requires a failing test first and any changed architecture an ADR.

## Open questions for the implementation review

- Is `runtime-cli` or another existing adapter already sufficient for an OpenAI-compatible Worker?
- Does the existing Work capability vocabulary distinguish native search, browser search, source citations and Deep Research without expanding schema?
- What is the canonical provenance shape for citations and source retrieval evidence? Can it remain an ordinary immutable Artifact?
- Can current controller configuration select/fallback based on declared capability and health without adding a routing subsystem?
- Which subscription-backed integrations are permitted by their provider terms and which require an official API instead?
- Which existing browser research tasks genuinely benefit from UI-native Deep Research rather than simple search?
- What minimum per-workload benchmark improvement justifies the ongoing bridge maintenance and account risk?

## Deliverables for the next implementation PR

A source-linked audit with exact dev SHA and affected files, a capability/contract gap matrix, a minimal adapter proposal reusing existing packages, an ADR only if existing decisions must change, deterministic fixtures, paired benchmark results, and an explicit go/no-go recommendation. Do not implement a new runtime package merely because this proposal uses the phrase "hybrid runtime".
