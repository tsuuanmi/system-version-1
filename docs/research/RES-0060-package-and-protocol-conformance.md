---
id: RES-0060
type: research
status: active
date: 2026-12-15
summary: The packages measured again against the DSH/Cordis plugin standard (RES-0021 S1-S5), the MCP server against SDK 2.5.0 and the measured clients, and the agent CLIs against the Agent Client Protocol registry of 2026; a package-by-package gap matrix with source anchors and a ranked list of small changes. Most of the standard is met; the gaps are small, and ACP is justified for one spike only (Antigravity's `agy acp`).
related: [RES-0021, RES-0044, RES-0045, RES-0048, RES-0052, ADR-0017, ADR-0025, ADR-0034, ADR-0037, ADR-0039]
---

# Packages and protocols against their standards: DSH/Cordis, MCP, ACP (2026-12-15)

**Research as of 2026-12-15; evidence for a decision, not the decision.** This record does not authorize a
refactor, a protocol migration, a package rename, a new dependency or a change to an accepted ADR. Each change
in the ranked list below is its own pull request, linked to pull request
[#1393](https://github.com/tsuuanmi/System/pull/1393), and merges only after review.

## Evidence base

- System: `origin/dev` at `59c047c`. Anchors are `path:line` there. Counts are non-test `.ts` under `packages/*/src`.
- Pinned: `@deepseek-ai/cordis` 4.1.0, DSH 0.2.2-rc.5 (`engines.dsh` of every plugin row), `@modelcontextprotocol/server` 2.5.0.
- Upstream, read 2026-12-15: npm (`@modelcontextprotocol/server` latest is 2.5.0; `@agentclientprotocol/sdk` 2.15.0;
  `@agentclientprotocol/claude-agent-acp` 0.117.1; `@agentclientprotocol/codex-acp` 2.15.0), the ACP registry
  `v2026.09.07-50f99cd`, the ACP v2 Preview note (2026-11-30) and Antigravity's own ACP page
  (`antigravity.google/docs/cli/acp`). Nothing external was run: no ACP agent, no Claude client. The cloud container
  has no Host, so nothing here is measured on a real Work.
- Not repeated, only updated where the code moved: [RES-0021](RES-0021-packages-against-the-dsh-plugin-standard.md)
  (plugin standard, 2026-11-27), [RES-0044](RES-0044-mcp-2026-07-28-system-assessment.md) and
  [RES-0045](RES-0045-mcp-2026-source-audit.md) (MCP 2026), [RES-0048](RES-0048-package-review-20261212.md)
  (package review), [RES-0052](RES-0052-protocols-telemetry-and-sandbox.md) (ACP, headless CLIs, A2A, OTel),
  RES-0058 (pull request #1381: runtime-cli, attempt, work, effects, mcp, host-protocol against T3 Code).

## Verdict in five lines

1. **DSH/Cordis:** since RES-0021 every plugin row exports `name`, `apply` and a `Config` schema (S1, S2 met but one);
   the layers are enforced by a check (ADR-0025). Left: two services nobody reads, one undeclared cross-package service, stale service rows in the bundle README,
   and 30 `ctx.get(...) as T` casts, most for services whose `Context` typing lives in DSH.
2. **MCP:** the server is on the newest SDK and the 2026-07-28 era (ADR-0034), with `outputSchema`, annotations,
   cancellation, the Tasks extension (ADR-0037) and form elicitation for approvals (ADR-0039), each measured per client
   in [mcp-clients](../operations/mcp-clients.md). No conformance gap found; the hand-written Tasks adapter stays
   because SDK 2.5.0 still has no Tasks runtime.
3. **ACP:** RES-0052's verdict holds for Claude Code and Codex (ACP would lose the cache split, cost and the headless
   flags System sets). New since then: Antigravity ships `agy acp` officially. It is the one Runtime where ACP could
   replace English matching (AGENTS.md's sixth regex exception), so it earns a spike on the Host, not an adapter.
4. **Internal consistency:** one failure schema (`failure@1`) is shared by every producer; vocabulary follows the
   GLOSSARY except `vendor` in runtime-cli names. RES-0058's three repo-only findings are the cheapest real fixes.
5. **No new framework, protocol or package is needed.** The ranked list is seven small changes, four repo-only.

## 1. DSH/Cordis plugin standard, measured again

The standard is RES-0021's S1-S5 (from DSH's `dsh-doc` skill: one export form, a `Config` schema Cordis validates,
every used service in `inject` or read lazily on purpose, contracts in a seam with a `Context` declaration,
registrations as effects). Rows are those of `packages/bundle/cordis.patch.yml`.

| Row (package) | S1 form | S2 `Config` schema | S3 `inject` vs use | `Context` declares what it provides | `ctx.get(...) as T` |
|---|---|---|---|---|---|
| artifacts | yes | yes (`index.ts:50`) | matches (`storageDomain`, `attachments`) | `artifacts` (`contract.ts:23`) | 2 |
| work | yes | yes (`index.ts:181`) | matches; `dshHomePath` read lazily (launcher, optional, `home.ts:17`) | `work`, `capabilities` (`contract.ts:96`) | 4 |
| effects | yes | yes (`index.ts:22`) | matches | **no**: provides `effects` (`index.ts:121`), undeclared and read by nothing | 4 |
| verifiers | yes | yes (`index.ts:63`) | `sandbox` read lazily on purpose (`index.ts:98`: refused, never unconfined) | **no**: provides `verifiers` (`index.ts:150`, read by nothing) and `attemptSetup` (`index.ts:141`, read by runtime-cli `index.ts:332`) | 6 |
| runtime-cli | yes | yes (`index.ts:122`) | `storageDomain` in `inject` (`index.ts:28`), read with `?.` for tests with a bare context (C2) | provides none | 6 |
| runtime-web | yes | yes (`index.ts:168`) | matches | provides none | 3 |
| doctor | yes | yes, empty | no `inject` by design: a diagnostic must answer when a service is missing (`index.ts:103`) | `doctor` | 3 |
| system-host (host) | yes | yes, empty | `ctx.inject` at run time (`index.ts:73`) | `hostProcess` | 0 |
| system-app (cli `./row`) | yes | yes, empty | `cmdlineArgs`, `appExit` | none | 0 |
| fakes (testing) | yes | **no schema**: `interface Config` only (`testing/src/index.ts:18`) | matches | none | 2 |

What changed since RES-0021: S2 went from none to all rows but `fakes`; the `app` row that read ten services
undeclared is gone (split into `host`, `cli/row`, `doctor`); the value imports are bounded by the layer check
(`scripts/tests/package-layers.test.ts`, ADR-0025).

Gaps:

- **C1. Two services with no reader.** `effects` (`{ refs }`) and `verifiers` (`{ refs }`) are provided and never read
  in `src`, `bin`, a test or a check (grep of `'effects'`/`'verifiers'` and `.refs`). AGENTS.md: code nothing reads is
  deleted. Before deleting: confirm no DSH tool (`dsh-tool-cordis` inspection) or doc row relies on them
  (`packages/bundle/README.md` lists services per row).
- **C2. `inject` says required, code reads it as optional.** runtime-cli lists `storageDomain` in `inject` and reads it
  with `?.` (`index.ts:257`). Not dead: the unit tests call `apply` with a bare context (`tests/index.test.ts:72`), and
  the comment says so. No change; noted so the next reader does not "fix" it.
- **C3. Undeclared service.** `attemptSetup` crosses packages (verifiers provides, runtime-cli reads) with a cast on
  both sides and no `declare module` entry. S4 asks for the declaration in the provider's contract.
- **C4. `credentials` is a required `inject` of effects and runtime-cli** (`effects/src/index.ts:16`,
  `runtime-cli/src/index.ts:28`), while the bundle README (line 53) says the row "may be disabled when no real Worker
  runs". That is true, but disabling it also stops `effects` (`git.publish`), which the README does not say. Doc fix.
- **C5. DSH-owned services are cast, not typed** (`storageDomain`, `subprocess`, `credentials`, `sandbox`,
  `attachments`; most of the 30 casts). The types exist in DSH's seam packages; importing their `Context` augmentation would remove
  the casts. Low value; do it only while touching the file.
- **C6. `engines.dsh` on libraries.** `mcp`, `install`, `schedule` and `bootstrap` declare `engines.dsh` but are not
  rows; DSH reads it only to admit a plugin (`dsh-app-boot` `evaluatePluginCompatibility`). Harmless; not worth a PR.

## 2. MCP

Status against the 2026-07-28 specification, SDK 2.5.0 and the measured clients:

| Concern | System today | Gap |
|---|---|---|
| SDK and era | `@modelcontextprotocol/server` 2.5.0, the latest on npm (2026-12-15); 2026 era only (ADR-0034) | none |
| Capabilities | `tools.listChanged`, `resources`, `extensions['io.modelcontextprotocol/tasks']` (`mcp.ts:475`) | none |
| Tools | each tool from the Host's operation table: `outputSchema`, `structuredContent`, `title`, annotations (`mcp.ts:48`) | none |
| Errors | a failed call is a result with `isError`, never a protocol error (`mcp.ts:722`); bad params are `ProtocolError InvalidParams` (`mcp.ts:419`) | `-32021` for "Tasks not offered" (`mcp.ts:779`) not checked against the Tasks extension text here |
| Cancellation | the request's `AbortSignal` ends a read or a wait; a sent write is never undone or repeated (`mcp.ts:674-718`) | none (matches "authority and effects") |
| Tasks | own adapter: a task is the Work, its ID the Work ID, nothing kept (`mcp.ts:762`, ADR-0037) | keep until the SDK ships a Tasks runtime; then delete the adapter |
| Approvals | form elicitation (ADR-0039), `anthropic/requiresUserInteraction` `_meta` (`mcp.ts:277`), policy on the Host per call (RES-0058) | none |
| Clients | [mcp-clients](../operations/mcp-clients.md): Claude Code terminal, `-p`, desktop bridge, remote-control, measured 2026-12-10 | rows are a week old and Claude Code 2.1.341; re-run the probe after a client upgrade |
| Remote transport | stdio only; claude.ai Projects and mobile reach it through a Remote Control session on the Host | intended (the operator calls today's access adequate); a remote transport needs auth (RES-0044 G) and an ADR |

No MCP change is proposed. The one cleanup to watch is deleting the Tasks adapter when the SDK gains Tasks.

## 3. ACP

Upstream now (2026-12-15): the registry lists 39 agents, among them `claude-acp` (Anthropic Agent SDK adapter),
`codex-acp` (wraps Codex's app-server), `gemini` and `antigravity-acp`; ACP v2 is in Preview (2026-11-30) and the
TypeScript SDK at 2.15.0. Antigravity documents `agy acp` itself, with `agy acp --login` for sign-in.

| Runtime | System's interface | ACP path | What ACP would add | What it would lose | Verdict |
|---|---|---|---|---|---|
| Claude Code | `claude -p --output-format stream-json` | `claude-agent-acp` (adapter, not Claude Code) | nothing System lacks; typed failures already read (`adapters/claude-code.ts:160`) | `total_cost_usd`, per-model usage, cache split, `--json-schema`, `--permission-mode`, `--disallowedTools`, `--add-dir` | keep CLI |
| Codex | `codex exec --json` | `codex-acp` over app-server | typed errors (`codexErrorInfo` is app-server's, RES-0058 F1) | cache/reasoning token split from `turn.completed` | keep CLI; if typed Codex failures are wanted, app-server (already used for quota, `quota/codex.ts:1`) is the shorter path |
| Antigravity | `agy` headless, file permission rules (`adapters/antigravity.ts:16`) | `agy acp` (official) | possibly typed auth/quota errors instead of the sentence data file (AGENTS.md exception 6) | unknown until probed | **spike** (A1) |
| Gemini CLI, OpenCode, Goose | not a Runtime | native ACP | a fourth Runtime without a fourth parser | usage may be missing (RES-0052 P3-a) | only when an Account needs one |

ACP is not a caller protocol and does not touch Work, Attempt, Artifact or Verdict; an ACP agent would be one more
Runtime behind runtime-cli, chosen per Account in config.

## 4. Internal consistency

- **Failure semantics: one schema.** `failure@1` (`work/src/failure.ts:41`) is written by runtime-cli, runtime-web
  (`worker.ts:66-78`), verifiers and the controller; no reader parses English. Gap: a CLI Runtime has no class for a
  provider outage. Claude 5xx/529 ends `unknown` (RES-0058 F3), while the web Runtime's equivalent is `site`. Measure
  first (RES-0058 rank 5); a new kind is a stored-schema change (two releases).
- **Dead typed branch.** `codexFailure` (`adapters/codex.ts:120-128`) reads fields `codex exec --json` never writes
  (RES-0058 F1); RES-0052's table says the opposite and is corrected by RES-0058.
- **Identity.** Provider, Account, Runtime and Worker follow the GLOSSARY; `CliAdapter.accountId` duplicates
  `providerAccount` and has no caller (RES-0058 F2). Runtime capabilities are fixed per Runtime
  (`runtime-cli/src/runtimes.ts`), so a profile cannot widen them: correct for "no silent authority expansion".
- **Vocabulary.** The GLOSSARY says to avoid "vendor" for Provider; runtime-cli uses `vendor` 28 times and
  `vendorFailure` 12 times, meaning the Runtime's own text, not the company. Rename only with other work in the file.
- **Attempt and session lifecycle.** One lifecycle in `@system/attempt` for runtime-cli, runtime-web and verifiers
  (ADR-0025 decision 2). One test depends on the OS user (RES-0058 F5).
- **Evidence.** Codex and Claude Code fixtures are synthetic (RES-0058 F4); the next wire change goes unseen the same way.

## 5. Gap matrix by package

| Package | DSH/Cordis | MCP / protocol | Consistency | Action |
|---|---|---|---|---|
| mcp | library, not a row; `engines.dsh` unused (C6) | conformant (section 2) | - | none |
| host-protocol | library | internal JSON-RPC, stays internal | receipts and resend rules tested (RES-0058) | none |
| work | conformant | - | owns `failure@1`, capabilities | none |
| artifacts | conformant | - | - | none |
| attempt | library | - | lifecycle test depends on user (F5) | R3 |
| runtime-cli | casts | ACP: keep CLI for Claude/Codex; Antigravity spike | F1 dead branch, F2 unused method, F3 5xx, F4 fixtures, `vendor` naming | R1, R2, R4, A1 |
| runtime-web | conformant | - | failure mapping complete | none |
| verifiers | C1 (`verifiers`), C3 (`attemptSetup`) | - | - | R5 |
| effects | C1 (`effects`), C4 doc | - | - | R5, R6 |
| bundle | README C4 | - | - | R6 |
| testing (fakes) | no `Config` schema | - | - | R7 |
| doctor, host, cli | conformant | - | - | none |

## Ranked changes

Each is one pull request into `dev`, test first, linked to #1393. None depends on the architecture decisions of
#1392: they remove code or align a declaration with existing behaviour.

| Rank | Change | Source | Needs | Effort | Risk |
|---|---|---|---|---|---|
| R1 | Delete the typed branch of `codexFailure`; characterization test with Codex's real usage-limit and 401 messages | RES-0058 rank 1 | repo | 1 h | low |
| R2 | Delete `CliAdapter.accountId`; tests import the `identity.ts` readers | RES-0058 rank 2 | repo | 0.5 h | low |
| R3 | Make the lifecycle teardown test independent of the OS user | RES-0058 rank 3 | repo | 0.5 h | low |
| R5 | Delete the `effects` and `verifiers` services (C1); declare `attemptSetup` in verifiers' contract (C3) | this record | repo, a check of DSH tools | 1 h | low |
| R6 | bundle README: the Service column (runtime-cli and effects provide none) and that disabling `credentials` also stops `runtime-cli` and `effects` (C4) | this record | repo | 0.25 h | low |
| R4 | Record real Claude Code and Codex failure streams as fixtures; count Claude 5xx without fields | RES-0058 ranks 4-5 | Host store | 3 h | none |
| A1 | Spike: `agy acp` on one Antigravity Account - `initialize`, `authMethods`, a signed-out and a quota error as JSON-RPC codes, usage | this record | Host, Antigravity Account | 2 h | none (no code kept) |
| R7 | `fakes`: export a `Config` schema | this record | repo | 0.25 h | low |

Stop conditions for A1 (from the first version of this record): no typed auth or quota signal, no usage, or a
protocol change between two probes; then Antigravity stays on `agy` headless and its sentence file.

## Reuse ledger: standard, library or copied mechanism

The operator settled on 2026-12-15 (RES-0059, pull request #1391) that System reuses outside work through
standards and libraries, or by copying a small mechanism into an existing package with its tests and licence notice,
and does not run another tool's daemon beside the Host. Each gap of this record, at the cheapest level that closes it:

| Gap | Level | What is reused | Where | Status |
|---|---|---|---|---|
| Sign-in found by English text (`vendor-text.ts` `SIGNED_OUT`) | standard | `claude auth status` (JSON `loggedIn`, exit 0/1), `codex login status` (exit 1), Claude's `system/api_retry.error` enum (RES-0052 P1-c) | runtime-cli adapters and `service.ts` | not built; best next Item: it shrinks the vendor-text exception |
| Codex failures only as text (RES-0058 F1) | library/protocol | Codex app-server (`codexErrorInfo`), already run for quota (`quota/codex.ts:1`) | runtime-cli codex adapter | only if R4 shows Codex text misclassified; F1's dead branch is deleted meanwhile |
| Antigravity sentences (AGENTS.md exception 6) | standard | ACP through `agy acp` | runtime-cli antigravity adapter | spike A1 first |
| Tasks runtime missing in the MCP SDK | library | `@modelcontextprotocol/server` when it ships Tasks | mcp | wait; delete `mcp.ts` adapter then |
| Real provider failure streams for tests (RES-0058 F4) | copied mechanism | T3 Code's recorded transcripts with the provider version in a header (`packages/provider-testing/src/replayTranscript.ts`, MIT) | runtime-cli tests | with R4 |
| Typed `Context` for DSH services (C5) | library | DSH seam packages' own `declare module` | each plugin entry | only while touching the file |
| Request receipts, unknown start | copied mechanism (Orca, RES-0015) | none needed: System already holds both (RES-0058 "Already held") | - | closed |

One more gap found while writing R1: Codex's refresh-token message for an account that "logged out or signed in to
another account" ends "Please sign in again." (`codex-rs/login/src/auth/manager.rs`, main, 2026-12-15) and is not
matched by `SIGNED_OUT`, which expects "log out and sign in again". The standard-level fix above (`codex login status`)
removes the need to match it; until then it classes `unknown`.

## Rule for a future protocol adapter

Kept from the first version of this record (pull request #1393): a proposal pins the protocol and SDK version;
maps request, error, cancellation and notifications to existing typed contracts; keeps session, Attempt, Work and
provider IDs distinct; proves cancel, reconnect, unknown outcome and duplicate delivery; never takes an agent's
"done" as a verdict; and has an off-by-default row and a rollback path. Where the rule lives (the plugin principles,
a draft) is for pull request #1392 to decide.
