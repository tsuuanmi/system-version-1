---
id: RES-0060
type: research
status: active
date: 2026-12-15
summary: The packages measured again against the DSH/Cordis plugin standard (RES-0021 S1-S5), the MCP server against SDK 2.5.0 and the measured clients, and the agent CLIs against the Agent Client Protocol registry of 2026; a package-by-package gap matrix with source anchors and a ranked list of small changes. Most of the standard is met; the gaps are small, and ACP is justified for one spike only (Antigravity's `agy acp`).
related: [RES-0021, RES-0044, RES-0045, RES-0048, RES-0052, ADR-0017, ADR-0025, ADR-0034, ADR-0036, ADR-0037, ADR-0039, ADR-0045]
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
2. **MCP:** no confirmed gap in the **measured** surface, with three exceptions found on a second pass (section 2):
   `-32021` lacked its required `data` (fixed in #1396), Tasks-adapter requests ignore cancellation (ranked below), and approvals
   run in the terminal or at the client's per-call prompt (`anthropic/requiresUserInteraction` `_meta`, ADR-0036); with
   `approval.confirm: false` the calling session decides under the Operator's delegation (ADR-0045), which is not a
   person's per-call confirmation. Form elicitation (ADR-0039) is accepted, not built. Pinned SDK `@modelcontextprotocol/server` 2.5.0 (the newest on npm on 2026-12-15) has no 2026 Tasks
   runtime, so the hand-written adapter stays until an equivalence test passes.
3. **ACP:** RES-0052's verdict holds for Claude Code and Codex (ACP would lose the cache split, cost and the headless
   flags System sets). New since then: Antigravity ships `agy acp` officially. It is the one Runtime where ACP could
   replace English matching (AGENTS.md's sixth regex exception), so it earns a spike on the Host, not an adapter.
4. **Internal consistency:** one failure schema (`failure@1`) is shared by every producer; vocabulary follows the
   GLOSSARY except `vendor` in runtime-cli names. RES-0058's three repo-only findings are the cheapest real fixes.
5. **No new framework, protocol or package is needed.** The ranked list is seven small changes, four repo-only.

## Status by category (2026-12-15, after the round-6 merges; release row 2026-12-16)

**Full MCP conformance is not claimed** while the open gaps below remain. "Verified" means unit and smoke tests in CI
through a real Host and `system mcp` started by the tests.

| Category | What | Evidence |
|---|---|---|
| Implemented and verified in CI | dead `codexFailure`, `CliAdapter.accountId`, unread `effects`/`verifiers` services removed (#1395, merge `b188f357`); `-32021` with `data.requiredCapabilities` from the SDK error (#1396, `05d71400`); Cordis `Context` declarations instead of casts (#1397, `62954e66`); `DSH_HOME` resolved as DSH does (#1398, `2e526da1`); `work.submit`/host.md `run: false` wording (#1401, `2ce94a55`); cancelled-task lookup across a restart (#1400, `7fd548f0`); listen `taskIds` without Tasks gets `-32021` (#1402, `fc0c75e6`); a rejecting domain close is logged (#1399, `e5b078ad`); `held` Task projection test (#1403, `a1e68065`, coverage of existing behaviour); Host `stop()` never rejects, exit 1 after a failed core close, and a served Host's `close()` resolves twice and with a client connected (#1404, `30c65382`); Tasks-adapter cancellation: a per-request `AbortController` made on arrival, `work.show` reads abort, `work.submit`/`work.cancel` writes finish, no answer after a cancel, no entry left behind, a reused id keeps its own controller (#1405, `9ae062c8`) | each PR's red-first test; 8/8 CI at its final head |
| Implemented and verified in CI | a smoke flake found during round 6: `verify.test.ts` "a hung check's output tails" held the Work (exit 3) when the 8 s check also timed out on the base under CI load (12,000 tests, 6.8 s on one CPU); the fixture's base now passes at once (#1408, `1a338070`) | the failed CI jobs on #1404 (`ef90db3a`, first run) and #1406 |
| Installed on the operator's Host | all of the above, in the release merged as `ccc54dff` (2026-12-16): its release check and `afterInstall` check passed on the operator's Host and the store check reads clean; that is the update's own suite, not a separate test of each change. Before it, the deployed Host was inspected read-only for #1395 (no out-of-repo consumer) and #1398 (`DSH_HOME` absolute or unset) | release PR #1430; PR comments on #1395 and #1398 |
| Accepted but not implemented | ADR-0039 form elicitation; shipped approval paths are the terminal and the client's per-call prompt (ADR-0036), and the session's delegated decision under `approval.confirm: false` (ADR-0045) | `packages/mcp/src` has no `elicit` |
| Deferred by policy or scope | `checkEnv` keeps zod (upstream Schemastery `dict` drops a bad key instead of refusing it); the hand-written Tasks adapter stays (SDK 2.5.0 has no 2026 Tasks runtime; MCP Tasks use the existing Work ledger, ADR-0037, no second ledger); `tasks/update` (valid while no task is `input_required`); a running-Work restart smoke (cost); ACP Antigravity spike A1 (unexecuted, needs the operator's permission and credentials) | section 2 ledger, section 3 |
| Open protocol-conformance gaps | B2.1b task-status listens from a Tasks client are not served (clients poll); `tasks/update` answers `-32601` rather than the SHOULD `-32602` for an unknown task | section 2 ledger |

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

### DSH/Cordis primitives System could reuse (second pass, 2026-12-15)

Each concern classed as **upstream equivalent**, **System domain semantics**, **measured gap upstream** or **dead
code**, with both sides read. Pinned: DSH 0.2.2-rc.5, Cordis 4.1.0, schemastery 3.19.0, cordis-plugin-timer 1.2.0.

| Concern | System (file:line at `59c047c`) | Upstream | Class | Outcome |
|---|---|---|---|---|
| Casts on DSH services | 15 `ctx.get('x') as T` for `subprocess`, `credentials`, `storageDomain`, `attachments`, `capabilities` | Context declarations in dsh-subprocess, dsh-credentials, dsh-storage-domain, dsh-attachment; work `contract.ts:96` | equivalent | removed, #1397 |
| `attemptSetup` service | provided `verifiers/src/index.ts:141`, read `runtime-cli/src/index.ts:332`, no declaration: `get` fell back to `any` (cordis `reflect.d.ts:16`) | Cordis `Context` augmentation | gap in System | declared in `@system/attempt` (layer 2), #1397 |
| `DSH_HOME` resolution | `work/src/home.ts:6` took the value as given | dsh-home-paths `resolveDshHome` (expand `~`, absolute, blank unset), used by the launcher | equivalent, **measured divergence** | rule copied with DSH as test oracle (thin client loads no DSH, ADR-0022), #1398 |
| Locks | `work/src/host-lock.ts`, `schedule/src/lock.ts`: abstract Unix sockets, released by the kernel | dsh-atomic-write `withFileLock`: lock file, PID takeover, 2 s total deadline | domain semantics | keep: a total deadline breaks "no petty failures" |
| Host socket | `host-protocol/src/index.ts:144-528` | dsh-sdk-protocol `JsonRpcLineTransport` | gap upstream | keep: no frame limit, no `-32700`, no per-socket authority, no stall ping |
| Process end across a restart | `runtime-cli/src/agent.ts:158-187` (pid file) | dsh-subprocess keeps process identity private | gap upstream | keep |
| Spawn in the CLI | `runtime-web/src/site-check.ts:374` | dsh-subprocess needs a Host | domain (ADR-0022) | keep |
| Atomic write | `schedule/src/work-schedule.ts:61-66` (tmp + rename) | dsh-atomic-write `writeFileAtomic` | equivalent | not taken: schedule imports no DSH module and the saving is 5 lines |
| Timers | `host/src/index.ts:199`, `host/src/serve.ts:139`, `mcp.ts:936` | cordis-plugin-timer (not a bundle row) | equivalent | not taken: a new row to save 3 lines |
| Doctor row state | `doctor/src/index.ts:78-95` | dsh-host-plugin-inventory `readPluginInventory` | equivalent | not taken: adds peer dependencies for ~15 lines |
| `checkEnv` re-checked by zod | `verifiers/src/checks.ts:134-139,161-166` | schemastery `dict` + `pattern` | **domain semantics** (closed) | keep: zod adds what Schemastery's `dict` does not: refusing (not dropping) a bad name, refusing `HOME`/`PATH`/`CI`, and the cross-field rule `checkWritable` ⊆ `checkEnv` names (`checkEnvOf`, :161-168); the only overlap is the string types (2 lines). Checked at use, so a wrong row fails the check that reads it, not the whole verifiers row |
| Stored records with unknown keys | `artifacts/src/tolerant.ts` | dsh-storage-domain has versions, not tolerance | domain (stored records stay readable) | keep |
| Domain close on unload | `work/src/index.ts:660`, `runtime-cli/src/index.ts:261` `void domain.close()` (`artifacts` catches the same call) | `ctx.effect` (synchronous disposer) | **defect**: a rejecting close was an unhandled rejection, which ends the Host | fixed, #1399 (test red first) |
| Credentials, storage, attachments, sandbox, subprocess, bundle patch, logger | delegated already | the DSH seams | reused | none |

## 2. MCP

Pinned and tested: `@modelcontextprotocol/server` 2.5.0 (`dist/src-DVkcFPAa.mjs`, "src" below). Normative text read
from `main` on 2026-12-15, not a tag: core `docs/specification/2026-07-28/` of modelcontextprotocol/modelcontextprotocol,
and `specification/2026-07-28/tasks.md` of modelcontextprotocol/ext-tasks. Class: **core** (MCP core), **ext** (Tasks
extension), **anth** (Anthropic `_meta`). Clients: the measured rows of [mcp-clients](../operations/mcp-clients.md)
(Claude Code 2.1.336-2.1.341, 2026-12-10); not re-measured here. Lines are `mcp.ts` at `59c047c`.

| # | Concern | System (`mcp.ts`), test | Spec / SDK | Verdict | Class |
|---|---|---|---|---|---|
| 1 | `-32021` for tasks/* without the extension | :779; smoke `mcp-2026.test.ts:252,276` | core basic/index error table: `-32021` MissingRequiredClientCapability, `data.requiredCapabilities` MUST; tasks.md "Protocol Errors" MUST `-32021` | **gap**: code right, `data` missing. Fixed in #1396 with the SDK's `MissingRequiredClientCapabilityError` | core+ext |
| 1b | `subscriptions/listen` with `taskIds`, client without Tasks | not handled; SDK `honoredSubset` drops it | tasks.md "Task Status Notifications" MUST `-32021` | gap (minor) | ext |
| 2a | task ID = Work ID, admitted before returned | :771-776; `mcp-2026.test.ts:209` | tasks.md "Security", "Task Creation" | conforms | ext |
| 2b | status mapping (`taskOf`) | :865-879; `mcp-2026.test.ts:316` | tasks.md "Task Status"; isError is `completed` | conforms; a `run:false` Work stays `working` | ext |
| 2c | `tasks/get` | :794-812 | tasks.md "Task Polling" | conforms; nits: `createdAt` differs between create (`now`) and get (first event); the result is the final `work.show` record | ext |
| 2d | `tasks/cancel` | :783-792; `mcp-2026.test.ts:276` | tasks.md "Task Cancellation" | conforms | ext |
| 2e | `tasks/update` | falls through to the SDK | tasks.md SHOULD `-32602` for an unknown task | unverified | ext |
| 2f | restart: no task ledger, resolved from the Host | by design | tasks.md "Task Polling" | conforms by design; **no test across a Host restart** | ext |
| 3 | cancellation | :674-718, 760; `mcp-2026.test.ts:346,362` | core basic/patterns/cancellation | conforms for SDK-routed calls; **gap**: Tasks-adapter requests ignore cancel | core |
| 4 | `outputSchema` + `structuredContent`; a cut result is `isError` | :44-49, 741-758; `mcp-output.test.ts:54,97` | core server/tools "Output Schema" | conforms; `structuredContent` on `isError` not specified | core |
| 4b | unknown tool answered as an `isError` result | :733; `mcp.test.ts:551` | core server/tools "Error Handling" shows a protocol error | deliberate departure (the model sees why) | core |
| 5 | resources; `resourceSubscriptions` listen refused `-32602` | :475, 814-850, 1001-1004 | core basic/patterns/subscriptions: unsupported types are omitted from the ack | capabilities conform; the refusal departs from the text (ADR-0035 chose it) | core |
| 6 | approvals | :272-302; `authority.test.ts:74,217,273` | core client/elicitation; ADR-0039 | **not implemented** (ADR-0039 accepted, not built). Shipped paths: the terminal and the client's per-call `_meta` prompt (ADR-0036); under `approval.confirm: false` the calling session decides by delegation (ADR-0045), not a person per call. The first version of this record said "form elicitation"; that was wrong | anth |
| 7 | authorization on stdio | :470, 547-560 | core basic/authorization: stdio SHOULD NOT use it, credentials from the environment | conforms; authority on the Host per call | core |
| 8 | version negotiation | :473-476, 993-999; `mcp-2026.test.ts:57,408,417` | core basic/versioning; missing field MUST `-32602` | conforms; System's override is more correct than SDK `legacy:'reject'` (`-32022`, src:5360) | core |

The Tasks adapter is not deleted when the SDK ships Tasks; it is replaced only after an equivalence test: task ID =
Work ID, no second ledger, a task resolved across a Host restart and a `system mcp` exec, cancel of a running and an
ended Work, the errors of rows 1, 1b and 2e, and the `approval.clients` authority unchanged. SDK 2.5.0 already offers
`server.use` and `setRequestHandler('tasks/get'|'tasks/cancel')` (experimental, src:7239, 4236) to host the adapter in
the router instead of the transport, which would give it cancellation (row 3); that is a spike, not a deletion.
`@modelcontextprotocol/ext-tasks` 0.2.3 is a client and validators only: useful as a test oracle, not a runtime.

### Tasks gaps ranked (2026-12-15, third pass)

"Probe" means measured through a real Host and `system mcp` in the cloud container (smoke harness, `rawMcp`), not
on the operator's Host; "source" means read only. Real client: [mcp-clients](../operations/mcp-clients.md) says only
the interactive Claude Code sessions offer Tasks (2.1.341); none is measured sending `tasks/update` or a listen
with `taskIds`.

| Rank | Gap | Spec | SDK 2.5.0 | Client use | Evidence | Test | In place? | Decision |
|---|---|---|---|---|---|---|---|---|
| 1 | Task across a Host restart and a new `system mcp` | tasks.md "Task Polling": the receiver resolves an ID it returned | n/a (no ledger) | every long Work | probe: resolves, same ID, same state | **added**, `mcptask-4` (#1400) | yes | done |
| 2 | Cancellation of Tasks-adapter requests (`tools/call` with Tasks, `tasks/get`, `tasks/cancel`) | core cancellation: SHOULD stop; MAY ignore what cannot be cancelled | `ctx.mcpReq.signal` only for SDK-routed handlers | none measured | source: the adapter answers in `deliver` before the SDK | none | yes, by moving the adapter into the SDK router (spike) | defer: the three calls are short; a sent `work.submit` is a write and is not undone (AGENTS.md) |
| 3 | `subscriptions/listen` with `taskIds` from a client without Tasks | tasks.md MUST `-32021` | `honoredSubset` drops it silently | none measured | probe: answered by a notification, no error; source for the drop | none | yes (10 lines in `deliver`) | small item; low impact: System sends no task notifications at all |
| 4 | `tasks/update` | tasks.md: SHOULD `-32602` for an unknown task; only for `input_required` tasks | not handled | none: System never reports `input_required` | probe: `-32601 Method not found` (with Tasks), `-32021` without | none | yes | defer: answered only when input is built (ADR-0039 decision 5) |
| 5 | Form elicitation for approvals | core client/elicitation (optional capability) | supported by the SDK | Claude Code declares it (measured 2026-12-10) | source: no `elicit` in `packages/mcp/src` | n/a | yes | operator decision: ADR-0039 is accepted, not built; its Items not opened (`ADR-0039…md:91`); not Thread B's to start |
| 6 | Adapter in the SDK router instead of the transport | n/a | `server.use`, `setRequestHandler('tasks/get'\|'tasks/cancel')`, experimental | n/a | source | equivalence test of section 2 | yes | spike after 2-4; no second Tasks runtime or ledger |

Also found by the probe: a Work admitted with `run: false` is started by a Host restart, as ADR-0012 decision 1
says ("resumes admitted Works, including those that were only waiting"); the `work.submit` description
(`host-protocol/src/operations.ts:206`) says only that `work.run` starts it. A description to correct, not a protocol gap.

### Round-4 gap ledger (2026-12-15)

One row per open Tasks or DSH/Cordis gap; it replaces "pending" notes in PR descriptions. "Probe" = through a real
Host and `system mcp` in the cloud container; "source" = read only. This is not a claim of full conformance.

| ID | Spec obligation | Shipped behaviour | Code / test evidence | User impact | Owner | Stop condition |
|---|---|---|---|---|---|---|
| B2.1 | Tasks, Task Status Notifications: a listen with `taskIds` from a client without Tasks MUST get `-32021` with `data.requiredCapabilities` | fixed: refused with the SDK's `MissingRequiredClientCapabilityError`, shared with `tasks/*` | `mcp.ts` `tasksNotOffered`; smoke `mcptask-5` red first | none measured (no client sends `taskIds`) | #1402, merged `fc0c75e6` | done |
| B2.1b | Tasks, Task Status Notifications, client **with** Tasks: a listen naming `taskIds` | not served: the SDK's `honoredSubset` drops the key and System sends no task notifications; clients poll `tasks/get` (`pollIntervalMs`) | source; `mcptask-1` polls | none measured: no client is measured sending `taskIds` | none; no event machinery or second ledger until a client is measured using it and the spec text is audited for whether a Tasks server must serve it | a client is measured sending `taskIds` |
| B2.2a | core cancellation: the receiver SHOULD stop and SHOULD NOT answer; MAY ignore what cannot be cancelled | SDK-routed reads get `ctx.mcpReq.signal` and abort (`forwarded`, a write is never aborted); the Tasks adapter (`tasks/get`, `tasks/cancel`, `work.submit` with Tasks) takes no signal and still answers | source `mcp.ts` `forwarded` (row.read only), `deliver` | none measured: the three calls are short | #1405: per-request `AbortController` made on arrival, `work.show` reads abort, writes finish, no answer after cancel (red-first tests in `mcp/tests/mcp.test.ts`) | closed: #1405 merged (`9ae062c8`) |
| B2.2b | long-poll: a cancelled `subscriptions/listen` ends | met: `notifications/cancelled` removes the listen (`receive`), the SDK closes it; across an exec the open listens are handed over | `mcp.ts` `receive`, `LISTENS_ENV`; smoke `mcpexec-1` | none | none | n/a |
| B2.2c | `tasks/cancel` ends the task; the cancelled state shows on the next `tasks/get` | met: `tasks/cancel` is `work.cancel` with the Host's receipt; idempotent on an ended Work | smoke `mcptask-2`, `mcptask-4` | none | none | n/a |
| B2.2d | (System) attempt termination | the Host ends an attempt's process and dispatches again only once `settle()` confirms it gone | host.md "A Worker attempt cut short"; work tests | none | none | n/a |
| B2.2e | (System, AGENTS.md) an Effect with an unknown outcome is never retried blindly | an `intended`/`unknown` effect holds the Work for a human; a cancel never undoes a sent write | host.md recovery paragraph; `forwarded` comment | none | none | n/a |
| B2.3 | Tasks: `tasks/update` answers only `input_required` tasks; SHOULD `-32602` for an unknown task | `-32601` with Tasks, `-32021` without; System never reports `input_required` | probe; conformance 0.2.0-alpha.12 tests `tasks/update` only with an `input_required` fixture and the `-32021` gate (met) | none: no client sends it, no task asks for input | documented here; a `-32602` answer is optional (5 lines) | ADR-0039 input is built (its decision 5) |
| B2.4 | (coverage) a task resolves after a restart | cancelled Work: `mcptask-4` (#1400). Held Work maps to `working` + `statusMessage "held, awaiting ..."` and stays held across a restart (work tests), but the MCP mapping of `held` has **no test** | `mcp.ts` `taskOf`; `work/tests/{host,slots,upgrade}.test.ts` | low | #1403: unit test of `taskOf` (`mcp/tests/task-projection.test.ts`), no defect found; a running-Work restart smoke is not worth its cost (same stateless read path as `mcptask-4`) | closed: #1403 merged (`a1e68065`) |
| B3-1 | Cordis disposal: a disposer's rejection must not escape | `void domain.close()` fixed (#1399, logged with the error message only; the domain holds no credentials). Same pattern left: `host/src/index.ts:139,188` `void serving.stop()` (a rejecting `served.close()`/`host.close()` would skip the exit status) and `runtime-web/src/index.ts:254` `void remote.cancel()` | source | none measured | `serving.stop`: #1404 (never rejects; logged, exit 1; red-first test). `remote.cancel`: no defect: `finish()`'s `outcome` is `(async …)().then(ok, err)` (`runtime-web/src/remote-login.ts:319,372-384`), so it cannot reject | closed: #1404 merged (`30c65382`) |
| B3-2 | Cordis `inject` / optional services | required services are in `inject`; optional ones (`sandbox`, `attemptSetup`) are read when used, not injected, so their row may come and go; `runtime-cli` reads `storageDomain` with `?.` although it injects it | `runtime-cli/src/index.ts:28,257,331-332` | none | note only: the `?.` is dead but harmless | n/a |
| B3-3 | config validation | Schemastery `Config` on every row; zod re-check of `checkEnv` kept (domain semantics, above) | primitives table above | none | none | n/a |
| B3-4 | unload with in-flight Work (AGENTS.md: drain/hold/reconcile) | plugin unload disposes registrations; an upgrade stop lets running attempts finish and holds the rest; after any other stop, interrupted Works are recovered at the next start | `host/src/serve.ts:88-113`; host.md recovery | none measured | none | a plugin is unloaded at runtime (today only whole-Host stop) |
| B4 | ACP (optional) | not used; Antigravity `agy acp` spike A1 | section 3 | n/a | A1, only with the operator's authorization and credentials | authorized |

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
| mcp | library, not a row; `engines.dsh` unused (C6) | section 2: rows 1 (fixed, #1396), 1b, 2e, 3 | - | #1396 |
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
| R1 | Delete the typed branch of `codexFailure`; characterization test with Codex's real usage-limit and refresh-token messages (#1395) | RES-0058 rank 1 | repo | 1 h | low |
| R2 | Delete `CliAdapter.accountId`; tests import the `identity.ts` readers (#1395) | RES-0058 rank 2 | repo | 0.5 h | low |
| M1 | `-32021` with `data` via the SDK error; SDK `_meta` key constants (#1396) | section 2 row 1 | repo | 0.5 h | low |
| T1 | Context declarations instead of 15 casts; `attemptSetup` declared (#1397) | DSH/Cordis second pass | repo | 1 h | none (type-only) |
| H1 | `DSH_HOME` resolved as the launcher does (#1398) | DSH/Cordis second pass | repo | 0.5 h | low |
| D1 | A rejecting domain close is logged, not an unhandled rejection (#1399) | DSH/Cordis second pass | repo | 0.5 h | low |
| K1 | Test: a task across a Host restart and a new `system mcp` (#1400) | Tasks gap 1 | repo | 0.5 h | none |
| R3 | Make the lifecycle teardown test independent of the OS user: **not taken**, it needs a production seam for a test | RES-0058 rank 3 | - | - | - |
| R5 | Delete the `effects` and `verifiers` services (C1, #1395); C3 moved to T1 | this record | repo | 1 h | low |
| R6 | bundle README: the Service column (runtime-cli and effects provide none) and that disabling `credentials` also stops `runtime-cli` and `effects` (C4) | this record | repo | 0.25 h | low |
| R4 | Record real Claude Code and Codex failure streams as fixtures; count Claude 5xx without fields | RES-0058 ranks 4-5 | Host store | 3 h | none |
| A1 | Spike: `agy acp` on one Antigravity Account - `initialize`, `authMethods`, a signed-out and a quota error as JSON-RPC codes, usage | this record | Host, Antigravity Account | 2 h | none (no code kept) |
| R7 | `fakes`: export a `Config` schema | this record | repo | 0.25 h | low |

A1 records, on the Host with the operator's permission: `initialize` and `authMethods`; a signed-out and a quota
error (JSON-RPC code or typed field, not text); permission prompts against System's file rules; session IDs and
their mapping to the Attempt; streaming updates; `session/cancel` and process exit; an interrupted stream (unknown
outcome); `usage_update`; that the Account's credential stays in its own home. No default switch unless it beats
`agy` headless on these.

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
| Tasks runtime missing in the MCP SDK | library | `@modelcontextprotocol/server` when it ships Tasks | mcp | wait; replace only after the equivalence test of section 2 |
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
