---
id: RES-0064
type: research
status: active
date: 2026-12-16
summary: "Gate R0 of the Hybrid Research Runtime proposal: source-linked map of how research Workers run today (runtime-web Sites, runtime-cli Runtimes, capability routing, citations-v9), the official and unofficial ways to reach ChatGPT and Gemini research, a review of gemini-app2api, a contract gap matrix, failure ownership, four options and a paired benchmark plan; recommends no new package and no gateway; the operator kept research on the existing website Accounts and their credential storage, and corrected ADR-0044 decision 9."
related: [ADR-0004, ADR-0005, ADR-0012, ADR-0013, ADR-0018, ADR-0025, ADR-0026, ADR-0031, ADR-0040, ADR-0044, ADR-0048, RES-0057, RES-0059]
---

# Hybrid Research Runtime, gate R0: architecture audit

**Research as of 2026-12-16, `origin/dev` at `16f5e108`; evidence for a decision, not the decision.** Nothing here
changes behaviour. It replaces the first draft of this proposal (commit `3524e057`) and answers its questions. Line
references are to `16f5e108`. External sources were read on 2026-12-16; provider pages change, so each claim about a
provider names its page.

## Verdict

1. **A hybrid research path already exists.** A research step asks for capabilities, not a transport:
   `packages/workflows/research.yaml:10` needs `[web.search, tier.standard]`. Today that matches the `claude-code`
   Runtime (`packages/runtime-cli/src/runtimes.ts:16`, run with `WebSearch` and `WebFetch` allowed,
   `packages/runtime-cli/src/adapters/claude-code.ts:22`) and, when enabled, the ChatGPT and Gemini Sites of the web
   Runtime (`packages/runtime-web/ui/chatgpt.ui.yaml:39`, `gemini.ui.yaml:38`). Routing picks among them by
   capability and headroom (`packages/work/src/registry.ts:349-460`); no router is missing.
2. **No new package, gateway, contract or Artifact kind is justified by the evidence.** `WorkerPort`, `runAttempt`,
   `FailureFields`, `conversation@1`, the `sources` schema and `citation-check@1` carry a research Attempt end to end
   (section 4). The gaps are a few recorded fields and one check, not a missing layer.
3. **gemini-app2api is not a permitted transport.** It drives a private mobile-app protocol with an embedded OAuth
   client and rotates Google accounts on quota by default; both providers' terms bar that route. Its completion
   contract is worth keeping as principles, not as code.
4. **Holding provider API keys is an operator decision, not a research outcome.** ADR-0005 chose subscription
   tokens because there were no API keys (ADR-0005 lines 15-18, 66-68). RES-0063
   ([PR #1428](https://github.com/tsuuanmi/System/pull/1428)) reached the same point; it is not re-examined here.
5. **Order with E2E-2.** The benchmark's correctness measure is the `citations-v9` verdict (ADR-0048, Items i-225
   and i-226). R1 and R2 wait until E2E-2 has run the `research` Workflow end to end on v9. This R0 opens no research
   cycle and ran nothing live.

## 1. Verified architecture

### How a research step reaches a Worker

| Stage | Owner | Source |
|---|---|---|
| Step declares what it needs | Workflow config | `packages/workflows/research.yaml:9-16` (`investigate`: `web.search`, `tier.standard`; outputs `report`, `sources`) |
| Admission refuses a capability nobody offers | `@system/work` | `packages/work/src/workflow.ts:331-333` |
| A Worker's capabilities | each Runtime row | CLI: `RUNTIME_ABILITIES` (`runtimes.ts:15-19`) + profile `capabilities` + `tier.<name>` per model; web: `site.<id>` + map `site.abilities` + profile (`packages/runtime-web/src/index.ts:379-381`) |
| Choice among capable Workers | `@system/work` registry | `routeWorker`, set inclusion `rankable` (`registry.ts:349-460`); ties by headroom, attempts today, order; `preferOtherProvider` for lanes (`registry.ts:405-416`, `research-lanes.yaml:13`) |
| One Attempt | `@system/attempt` | `runAttempt` (`packages/attempt/src/lifecycle.ts:117`): cancel, stall, missing or empty outputs, log and prompt Artifacts |
| Failure class | Runtime adapter, closed set | `FAILURE_KINDS` (`packages/work/src/failure.ts:39-54`) |
| Recovery | controller | quota: Account `limited`, step redispatched; `signed-out`/`adapter`/`site`/`process`/`locked`: step pending, Account excluded; three Outside failures hold the Work; one Workflow retry (`research.yaml:12`). Runtimes do not retry themselves (`packages/runtime-web/src/turn.ts:103-104`) |
| Citation verdict | `@system/verifiers` | `sources` schema (`packages/verifiers/src/citations.ts:100-122`), fetch and quote match, `completeness()`; v9 holds a `partial` answer as `inconclusive` (ADR-0048) |
| Acceptance | Workflow `accept` | `research.yaml` step `accept` requires `citations` |

### Capability inventory (bundle at `16f5e108`)

| Worker | Transport | Research-relevant capabilities | Source |
|---|---|---|---|
| `claude-code/1` | CLI, subscription token | `web.search` (Runtime), `research`, `research.synthesis`, tiers | `runtimes.ts:16`, `packages/bundle/cordis.patch.yml:80-87` |
| `codex/1` | CLI, subscription `auth.json` | none for research: `repo.*`, `brainstorm.idea`, `critique.finding`; run without a search flag | `runtimes.ts:17`, `cordis.patch.yml:88-96`, `adapters/codex.ts:27-45` |
| `antigravity` | CLI | `repo.*` only | `runtimes.ts:18` |
| web Accounts (ChatGPT, Gemini) | headed Chrome, UI map | `site.<id>`, `web.search`, profile Roles; **disabled by default** | `cordis.patch.yml:101-104`, `chatgpt.ui.yaml:39` |

Two findings from the inventory:

- **ADR-0044 decision 9 is stale.** It says that today only the web Runtime declares `web.search` (ADR-0044
  lines 82-83), but `claude-code` declares it (`runtimes.ts:16`). The condition it sets ("at least one CLI Runtime
  declares `web.search` too") already holds. A wording fix to an accepted ADR is the operator's call.
- **A profile can grant an ability its Runtime lacks.** `runtimes.ts:12-13` says abilities are "declared here and
  not granted in the profile", but nothing enforces it; a profile could list `web.search` on `codex/1`, which cannot
  search as invoked. Small gap; a deterministic test can show it.

## 2. Integration routes (official sources, read 2026-12-16)

| Route | Class | Research it exposes | Automation under the provider's terms |
|---|---|---|---|
| ChatGPT and Gemini web Search and Deep Research (what `runtime-web` drives) | Browser automation | search, citations in the UI, Deep Research (plan-limited) | OpenAI [Terms of Use](https://openai.com/policies/terms-of-use/) bar "Automatically or programmatically extract data or Output"; Google [ToS](https://policies.google.com/terms) bar automated access against machine-readable instructions and bypassing protections (no Gemini-Apps-specific clause found) |
| OpenAI Responses API + `web_search` | Official API | `url_citation` annotations; long research in background mode ([guide](https://developers.openai.com/api/docs/guides/tools-web-search)) | yes; billed apart from ChatGPT ([billing](https://help.openai.com/en/articles/9039756)). The `o3-deep-research` model page says it shut down on 2026-07-23 |
| Codex CLI with API key | Official client | web search modes, `--output-schema`, `exec --json` | yes; "API keys are the right default for automation" ([auth](https://learn.chatgpt.com/docs/auth)) |
| Codex CLI with ChatGPT login (what `codex/1` uses) | Official subscription-linked client | same | conditional: trusted private runners only, "Do not use this workflow for public or open-source repositories" ([non-interactive](https://learn.chatgpt.com/docs/non-interactive-mode)) |
| Gemini Developer API + Google Search grounding, URL context | Official API | `groundingMetadata` (chunks with URI and title, supports by segment) | yes; the unpaid tier may be read by reviewers and used for training; grounding display rules ([terms](https://ai.google.dev/gemini-api/terms)) |
| Gemini Deep Research agent (Interactions API) | Official API, preview | Deep Research with citations, background, resumable stream; no structured output or custom tools | yes; priced per task |
| Gemini CLI | Official client | `google_web_search` with source URIs | API key or Vertex only: subscription login stopped serving on 2026-06-18 ([Google blog](https://developers.googleblog.com/en/an-important-update-transitioning-gemini-cli-to-antigravity-cli/)) |
| Antigravity CLI | Official subscription-linked client | search tools unconfirmed | headless and "as a tool or subagent" permitted; reusing its OAuth tokens elsewhere or using it "as a raw model proxy" prohibited ([terms](https://antigravity.google/terms)) |
| gemini-app2api and similar | Community bridge over a private endpoint | section 3 | no (reverse-engineering, credential and bypass clauses; the project's own disclaimer) |

Facts that bound the options:

- **A subscription does not include API access** on either side (OpenAI billing page above; Google's
  [AI plans page](https://ai.google.dev/gemini-api/docs/google-ai-plans): Pro/Ultra benefits apply in the AI Studio
  web interface, the API needs a billed key).
- **No official API reaches the consumer apps**, so browser-native Deep Research is reachable only through
  `runtime-web` or not at all.
- **The terms risk of `runtime-web` is not new.** ADR-0044 decision 9 already ends a provider's web channel when it
  locks an Account for automation. This audit records the quoted clauses so the operator can weigh them with
  evidence; it does not reopen ADR-0026.

Unconfirmed on the official pages read: OpenAI per-search pricing, structured output together with `web_search`,
the Gemini Deep Research citation format, Gemini CLI headless JSON, Antigravity CLI search tools.

## 3. gemini-app2api review (commit `5839aea8`, 2026-12-16; read only, nothing run)

| Aspect | Observation | Source in that commit |
|---|---|---|
| Upstream | gRPC over HTTP/2 to a private Gemini mobile-app service, presenting itself as an app version | `src/gateway/native-transport.mjs:40-42, 408-415`; `native-wire/robin-current.mjs:7` |
| Credentials | embedded OAuth client ID and secret with broad scopes (Drive, Calendar, Cloud); refresh tokens in a plaintext JSON state file (mode 0600) | `src/gateway/oauth-client-defaults.mjs:6-12`; `src/gateway/state.mjs:488, 811-833` |
| Account pool | failover across accounts on quota is **on by default** (`allowFailover` true), while its docs call it opt-in | `src/gateway/app.mjs:375`; `src/gateway/pool.mjs:90, 159`; `docs/API_SUPPORT.md:195` |
| Retries | bounded (each account once, 3-4 attempts); stop once output is committed | `pool.mjs:61, 441-448` |
| Completion | an interrupted stream with usable output ends `finish_reason:"stop"` plus `incomplete:true`; zero output is `GENERATION_FAILED` with `X-Should-Retry:false` | `src/gateway/response-delivery.mjs:430-460`; `app.mjs:952-966` |
| Tool calls | prompt-based fenced JSON, validated against the schema, fail closed when malformed; never executes tools | `src/tool-protocol.mjs:1-4, 182-200, 575-605` |
| Citations | URLs from upstream metadata as `url_citation`; syntactic URL check only; no snippet, hash or retrieval time | `src/gateway/native-search-citations.mjs:172-240` |
| Timeouts | fixed total-time timeout (180 s default, up to 600 s) | `native-transport.mjs:91, 333` |
| Maintenance | one author, about five weeks old, 221 of 259 commits in the last 30 days | `git log` |

**Verdict: excluded from every option.** Account rotation on quota is quota evasion; the embedded client and
private protocol break provider terms and put the operator's Google account at risk; its fixed total timeout and
English soft-error matching (`src/gateway/soft-error.mjs:4-8`) contradict the AGENTS.md "No petty failures" rules.

**Principles worth keeping** (System mostly has them already):

1. Upstream completion, downstream delivery, a valid tool-call proposal, an executed tool, a verified research
   result and a completed Work are six different states. The gateway signals only the first three and conflates the
   first two on the wire. In System they are the Runtime result, the Attempt's outputs, (none: a Worker's tools stay
   inside its CLI), the `citation-check@1` verdict and the Workflow's `accept`.
2. A stream closed without a terminal event is *unknown*, never success (System: an unknown send is not resent,
   `turn.ts:241`; missing or empty outputs fail the Attempt, `lifecycle.ts:257-275`).
3. Fail closed on a truncated or schema-invalid tool call; never repair model JSON.
4. Stop retrying once anything was committed, and decide retries from recorded attempts only (System: the
   controller owns it, `packages/work/src/next-move.ts:121-165`).

## 4. Contract gap analysis

| Needed | Represented today | Gap? |
|---|---|---|
| Research input and constraints | `$work.input` and step instructions (`research.yaml:13-16`) | no |
| Required capabilities | step `capabilities` | no |
| Transport identity | `dispatched.selected` / `executor.ref`; the Runtime is the ref's first part (`registry.ts:328`) | no |
| Provider identity | `WorkerPort.provider` (`registry.ts:151-152`) is read live from the registry and **not written to events** | **gap**: an Attempt cannot be attributed to a Provider after a profile change |
| Model identity, requested | CLI `executor.tier`/`model` (`packages/runtime-cli/src/agent.ts:207-215`); web only `evidence.modelSelected` (`packages/runtime-web/src/evidence.ts:63`) | **gap** in the web executor record |
| Model identity, served | `servedModels` (`packages/work/src/record.ts:59`), filled by `claude-code` only | **gap** for codex, antigravity and web; nothing compares it with the requested model |
| Timing | event `at`, `dispatched.waitedMs`, `summary.durationMs` (`record.ts:100, 154`) | no (time to first useful output is not recorded; R2 derives it from logs where possible) |
| Source URLs, quotes, claims | `sources` (`citations.ts:100-116`); web `links.json` in `conversation@1` | no |
| Partial or incomplete output | `answered: full/partial/none` (`citations.ts:118-122`); `WorkerResult.partial` (`registry.ts:47`) | no |
| Provider errors | `failure.kind` and `cause` (`failure.ts:56-65`) | no |
| Immutable evidence | Artifacts (`report`, `sources`, `conversation@1`, logs) | no |
| Verification result | `citation-check@1` per source (`citations.ts:664-688`) | no |
| Contradiction between providers | prose section "Where the lanes differ" (`research-lanes.yaml:97-100`) | gap, no need shown yet |

No second ledger, no `ResearchResult` and no new Artifact kind is needed. Writing `provider` on the dispatch event or
filling `servedModels` for more Runtimes adds keys to stored records, which by AGENTS.md takes two releases (read,
then write).

## 5. Failure ownership

| # | Case | Owner today | Source or gap |
|---|---|---|---|
| 1 | Upstream fails before output | Runtime adapter to `FailureFields`; empty outputs fail as `adapter` | `claude-code.ts:158-162`, `packages/runtime-web/src/worker.ts:65-83`, `lifecycle.ts:257-275` |
| 2 | Partial stream, then disconnect | `runAttempt` stall gives `timeout`; web never resends an unknown send | `lifecycle.ts:239-240`, `turn.ts:241` |
| 3 | `stop` with `incomplete:true` | reachable only through a bridge; for research, `answered: partial` gives v9 `inconclusive`, held (ADR-0048) | any future adapter must map `incomplete` to a failed or partial result, never read `finish_reason` alone |
| 4 | Malformed tool-call JSON | inside the CLI's own loop | not System's: System runs no model tool loop (AGENTS.md) |
| 5 | Unauthorized tool | CLI allow and deny lists, opt-in sandbox | `claude-code.ts:22-24`, `packages/runtime-cli/src/index.ts:69` |
| 6 | Quota exhausted | controller: Account `limited`, step redispatched | `packages/work/src/worker-attempt.ts:323-333` |
| 7 | Token expired | Runtime: `signed-out`, Account marked, `recheck` | `packages/runtime-cli/src/index.ts:151-183, 352-366` |
| 8 | Worker cancelled | `WorkerRequest.signal`, result `cancelled` | `registry.ts:25-26`, `lifecycle.ts:237` |
| 9 | Silent model downgrade | **not handled**: `servedModels` recorded, never compared | gap; needs a decision on record, hold or fail |
| 10 | Missing or fabricated citations | `citation-check`: fetch, quote match, completeness | `citations.ts:346, 639-688` |
| 11 | Providers contradict | synthesis prose only | gap, no need shown |
| 12 | Retry duplicating an external effect | a prompt is an attempt, not an Effect; an Effect with unknown outcome is never reopened | AGENTS.md; `next-move.ts:128`; `registry.ts:294-306` |

Provider-local recovery (a CLI's own HTTP retry) stays inside one Attempt: it cannot create a System Attempt or a
verdict; only the controller and the verifiers do that.

## 6. Options

| | A. API path inside `runtime-web` | B. Adapter in `runtime-cli` | C. New optional runtime package | D. Browser + existing CLI only |
|---|---|---|---|---|
| Ownership | breaks ADR-0026 decisions 1-6 (Site = UI map, Chrome per Account); ADR-0031 and the ADR-0044 decision 9 stop rule do not fit HTTP | ADR-0018 decision 3: the row owns its Accounts | new row, ADR-0025 layer entry | unchanged |
| Package changes | health, failure, `move`, `gone` are browser-shaped (`worker.ts:65-110, 183-207`) | a `runtimes.ts` entry, one adapter file or flag | new package, bundle row, tests | none |
| Contract changes | none | none | none (still `WorkerPort`) | none |
| Credentials | n/a | subscription login as today, or an API key (needs the ADR-0005 decision) | API key (needs the ADR-0005 decision) | as today |
| Failure and recovery | browser and HTTP classes mixed in one map | existing CLI mapping (`packages/runtime-cli/src/vendor-text.ts`, exit codes) | mapping written from scratch | as today |
| Benefit | none over B | a second `web.search` Provider through an official client; structured output already used (`--output-schema`) | the only route to API-only features (Gemini Deep Research agent) | no new maintenance |
| Risk | dilutes every invariant of the package | Codex's automation guidance for ChatGPT login; adapter drift with CLI versions | grows into a general-purpose model loop if it adds client-side tools (AGENTS.md) | web channel subject to provider terms; one CLI Provider for search |
| Verdict | **reject** | **preferred, if R2 shows a need** | **not now**: no demonstrated need for API-only Deep Research | **baseline** |

Smallest B candidates, by cost:

1. `codex` with web search on (a search flag in `adapters/codex.ts`, `web.search` in `runtimes.ts:17`, profile
   capability `research`). Uses the existing subscription login; whether that suits automated research under Codex's
   non-interactive guidance is decision 1 below.
2. The same adapter with an API key (`CODEX_API_KEY`), or the `gemini` CLI with an API key: needs decision 2.
3. A direct Gemini Deep Research Interactions call: only as option C, and only if R2 shows browser Deep Research is
   worth having and the web channel closes.

## 7. Benchmark plan (gate R2, not run)

Arms: **A** web Sites (ChatGPT, Gemini) as today; **B** CLI Workers with `web.search` (`claude-code` today, `codex`
only after decision 1); **C** gemini-app2api, **excluded** (section 3); **D** browser-native Deep Research, only if a
UI map exposes it, otherwise recorded as not reachable.

- **Tasks:** 60 questions written and committed with gold notes before any run: 20 quick (one fact, gold answer),
  20 multi-source (three or more sources, gold claim list), 20 deep (open question, rubric). Split between software
  engineering and scientific research (Charter 14).
- **Execution:** each question is one `research` Work per arm through the Host, so every observation is already in
  the Work ledger: no new harness, no new store. Pairs run in the same hour, in random arm order, with the same
  criteria (`citations-v9`) and tier.
- **Measures from existing records:** p50/p95 `summary.durationMs`; completion (`accept`) and `answered`
  partial/none rates; `failure.kind` counts (`quota`, `signed-out`, `site`, `process`); per-source
  `citation-check@1` status (citation validity and claim-to-source support); `usage` and quota events; recovery
  (redispatches, holds). Time to first useful output only where a Runtime log shows it.
- **Independent evaluation:** correctness and completeness graded blind (arm labels removed) against the gold notes
  by a grader from a Provider that is not the arm's, plus operator spot checks of 10 percent.
- **Report raw observations** (Work IDs, Artifact IDs, verdicts) per workload class, not one aggregate winner.
  Speed alone never decides. Maintenance burden: adapter or UI-map fixes during the window.
- **Promotion rule (R3):** an arm is promoted for a workload class only if, on paired evidence, it is no worse on
  citation validity and correctness and better on completion or failures.
- **Credentials:** no live subscription or API call is made until the operator has authorized the Account and its
  credential is isolated in the DSH store (ADR-0005).

## 8. Gates and next actions

- **R0 (this document):** done, pending review.
- **R1:** as narrowed by the operator's decisions below ("What R1 becomes").
- **R2:** after E2E-2 has verified `research` on `citations-v9`.
- **R3:** promote, keep experimental, keep browser-only, or revisit, by the rule above.

## Operator decisions (2026-12-16)

The operator answered the four questions R0 raised:

1. **Research runs only on the existing website Accounts** (ChatGPT and Gemini Sites of `runtime-web`). No new
   research transport: option B's `codex` candidate and option C are dropped, and Codex's ChatGPT login is not used
   for research. The `claude-code` Runtime keeps its `web.search` as today.
2. **Credentials are stored as the current Accounts are**: one Chrome profile per web Account (ADR-0026 decision 6),
   CLI tokens in the DSH credential store (ADR-0005). No new secret store, and ADR-0005 is unchanged.
3. **ADR-0044 decision 9 corrected**: its stop condition now says that `claude-code` already declares `web.search`.
4. **Served-model mismatch: record only (option a below)**, chosen by the operator on 2026-12-16.

### Served-model mismatch: options

A web Site may answer with another model than the one asked, for example after a plan limit. Today the web
Runtime reads the model the page shows once selected (`evidence.modelSelected`,
`packages/runtime-web/src/turn.ts:195`) but leaves `executor.model` and `executor.servedModels` empty
(`packages/runtime-web/src/worker.ts:124-129`), and nothing compares the two.

| Option | What happens on a mismatch | Cost | Risk |
|---|---|---|---|
| a. Record only | the web executor fills `model` (requested) and `servedModels` (shown) on every Attempt; R2 counts mismatches | runtime-web only; both keys already exist in `ExecutorRecord` (`packages/work/src/record.ts:57-59`), so no new stored key | a downgraded answer is still accepted when its citations pass |
| b. Hold for the operator | the step ends `inconclusive` and waits for `system approve`, as ADR-0048 does for a partial answer | verifier or controller change, new cause | operator load on every plan-limit fallback |
| c. Fail, retryable | the Attempt fails and the step goes to another Account | new failure cause, routing churn | burns quota on answers that may have been right |
| d. Fail only when the step pins a model | as c, but only for a step that names a model | needs a model pin in Workflow config, which no step has today | none today; equals a until a step pins |

**Recommendation: a.** Research correctness is judged on the exact Artifact by `citation-check@1`, not by the
model's name (AGENTS.md, verification as capability); ADR-0044 builds for smarter models, so the model is evidence
to record, not a gate. Option a needs no new key and no controller change, and gives R2 the data to show whether
mismatched Attempts verify worse. Reopen b or c only if R2 or an Escaped defect traces a wrong answer to a
downgraded model.

### What R1 becomes

With decision 1 there is no adapter to add. R1 is the smallest gap fixes, each with a failing test first, in a
separate implementation PR: the web executor records `model` and `servedModels` (option a), and a
profile cannot grant `web.search` to a Runtime that lacks it. R2 compares the web Sites with the existing
`claude-code` Worker, arms B-D of section 7 shrinking to what already runs.

## Unresolved

- The Gemini Deep Research citation format and OpenAI per-search pricing (not on the pages read).
- Whether the web UI maps can reach Deep Research mode at all (not checked against a live Site).
- Antigravity CLI's search tools.
