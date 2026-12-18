---
id: RES-0064
type: research
status: active
date: 2026-12-16
summary: "Gate R0 of the Hybrid Research Runtime proposal, reconciled with two independent reviews: research routing is transport-agnostic by declared capability but behaviour is not proven equivalent; option D (web Sites as authorized, Claude Code CLI still eligible) is the no-code baseline; option B only on measured conditions; a profile could grant an ability its Runtime lacks (fixed in #1431); canonical Provider vs Site name and model identities mapped to existing records with stated limits; gemini-app2api excluded; benchmark protocol in RES-0065."
related: [ADR-0004, ADR-0005, ADR-0012, ADR-0013, ADR-0018, ADR-0025, ADR-0026, ADR-0031, ADR-0040, ADR-0044, ADR-0048, RES-0057, RES-0059, RES-0065]
---

# Hybrid Research Runtime, gate R0: architecture audit

**Research as of 2026-12-16, `origin/dev` at `16f5e108`; evidence for a decision, not the decision.** Nothing here
changes behaviour. It replaces the first draft of this proposal (commit `3524e057`) and was reconciled with the
independent reviews of heads `a2a6f21b` and `bca32ea0`
([7766694406](https://github.com/tsuuanmi/System/pull/1429#issuecomment-7766694406),
[7770920358](https://github.com/tsuuanmi/System/pull/1429#issuecomment-7770920358)). Line references are
to `16f5e108`.

Every claim carries one of four levels, never a higher one than its evidence:
**Documented** (a document says so), **Implemented** (the code at `16f5e108` does so), **Tested** (a test in the
repository asserts it), **Verified on a real Host** (a recorded Work on the operator's Host shows it).

## Verdict

1. **Research routing is transport-agnostic under the declared capability contract, not proven equivalent in
   behaviour** (Implemented). `packages/workflows/research.yaml:10` asks for `[web.search, tier.standard]`; the
   `claude-code` Runtime declares `web.search` (`packages/runtime-cli/src/runtimes.ts:16`) and so do the ChatGPT and
   Gemini UI maps (`packages/runtime-web/ui/chatgpt.ui.yaml:39`, `gemini.ui.yaml:38`). That makes them *eligible*
   for the same step. It does not show that they search, ground, cite or do Deep Research alike; the live Claude Code
   search smoke is still outstanding (`PLAN.md:139`).
2. **Option D is the baseline and needs no code.** Two paths are eligible for `research` today, and they must not be
   confused: **W**, the web Sites (ChatGPT, Gemini), which operator decision 1 names as the research path but which
   are `disabled: true` in the bundle (`packages/bundle/cordis.patch.yml:101-104`) until a profile enables them; and
   **C**, Claude Code search, a headless CLI Account that is enabled and eligible by capability
   (`cordis.patch.yml:80-87`, `runtimes.ts:16`) and is neither a browser nor an API transport. Whether decision 1
   also means C should stop taking research steps is open (Still open). Option B (a `runtime-cli` adapter) is only the
   lowest-cost *incremental* candidate, under the measured conditions of section 8.
3. **No new package, gateway, ledger or Artifact kind is justified today.** Provider and model identity, citations
   and partial answers map onto existing records (section 4), with named losses. The real gaps are one missing
   validation (F3), unfilled existing model fields (F5) and the absence of an independent factual check (F10).
4. **gemini-app2api stays excluded** from this work; its technical and security findings stand on their own, and the
   policy reading is the operator's (section 6).
5. **R1 is implemented in a separate pull request, R2 waits.** R1 (#1431: ability validation and web model recording)
   is Implemented and Tested, not Verified on a real Host, and does not need E2E-2. E2E-2 has not run again:
   `citations-v9` and its pin are on `dev`, not released (release pull request #1430 is open; `main` is at
   `b1bb50f2`). R2 waits for it. Whether an API-backed Worker could do better, and how to measure it, is RES-0065.

## 1. Verified architecture

| Stage | Owner | Source (Implemented) |
|---|---|---|
| Step declares what it needs | Workflow config | `packages/workflows/research.yaml:9-16` |
| Admission refuses a capability nobody offers | `@system/work` | `packages/work/src/workflow.ts:331-333` (checks that *some* enabled Worker advertises it, nothing more) |
| A CLI Worker's capabilities | `runtime-cli` | `abilitiesOf(runtime)` ∪ profile `capabilities` ∪ `tier.<name>` (`packages/runtime-cli/src/index.ts:25, 282`) |
| A web Worker's capabilities | `runtime-web` | `site.<id>` ∪ map `site.abilities` ∪ profile (`packages/runtime-web/src/index.ts:379-381`) |
| Choice among capable Workers | `@system/work` registry | `rankable` set inclusion (`packages/work/src/registry.ts:504-506`), `routeWorker` by headroom, attempts that day, order (`registry.ts:411-501`); `preferOtherProvider` (`registry.ts:408, 457-463`) |
| One Attempt | `@system/attempt` | `runAttempt` (`packages/attempt/src/lifecycle.ts:117`), stall and missing-output failures (`lifecycle.ts:237-275`) |
| Failure class | Runtime adapter, closed set | `FAILURE_KINDS` (`packages/work/src/failure.ts:39-54`) |
| Recovery | controller | quota → `limited` and redispatch (`packages/work/src/worker-attempt.ts:323-333`); Workflow retry once (`research.yaml:12`); Runtimes do not retry themselves (`packages/runtime-web/src/turn.ts:103-104`) |
| Citation verdict | `@system/verifiers` | `sources` schema (`packages/verifiers/src/citations.ts:100-122`), id consistency (`citations.ts:345-357`), fetch and quote match (`citations.ts:639-688`) |
| Acceptance | Workflow `accept` | `research.yaml` step `accept` requires `citations` |

Capability inventory of the bundle (`packages/bundle/cordis.patch.yml`): `claude-code/1` holds `research` and
`research.synthesis` plus the Runtime's `web.search` (lines 80-87); `codex/1` holds `brainstorm.idea` and
`critique.finding` only (lines 88-96); `runtime-web` is `disabled: true` (lines 101-104). `research-lanes` needs
`research.lane`, which the operator gives to web Accounts only (lines 63-66), so with the web Runtime off it does
not run.

## 2. Reconciliation of F1-F10

| # | Original claim | Reviewer's challenge | Disposition | Evidence | Smallest correction | Needs |
|---|---|---|---|---|---|---|
| F1 | Research is transport-neutral | eligibility is not equivalent behaviour | **Qualified** | `research.yaml:10`, `runtimes.ts:16`, `adapters/claude-code.ts:22`, `workflow.ts:331-333`; live Claude Code smoke outstanding (`PLAN.md:139`) | Verdict 1 reworded; conformance tests in section 3 | tests; a real-Host run |
| F2 | ADR-0044 d9 is stale | historical context, not a normative defect | **Confirmed as historical** | ADR-0044 d9 says "today only [web]" (dated 2026-12-12); `PLAN.md:139` and `packages/runtime-cli/README.md` ("`web.search` on Claude Code") record Item i-57 | The sentence is kept; a dated note is added beside it, following the ADR-0048 amendment precedent (`6a66e2e8`). The decision is unchanged | operator decision 3 (given) |
| F3 | A profile can grant an ability its Runtime lacks | credible; find the validation boundary | **Confirmed in code, not yet by a test** | the union at `packages/runtime-cli/src/index.ts:282` (and `:235`) adds profile `capabilities` without a filter; `runtimes.ts:12-13` says abilities are not granted in the profile; codex runs with no search flag (`adapters/codex.ts:27-45`) | Failing test and validation point in section 3 | implementation (R1) |
| F4 | Provider identity is not recorded | canonical Provider vs display name; reconstruction not proven | **Qualified; not closed** | web: `WorkerPort.provider` is the map's canonical `site.provider` (`openai`, `google`; `packages/runtime-web/src/worker.ts:98`, `ui/chatgpt.ui.yaml:37`), but `conversation@1` stores the display name `site.name` (`ChatGPT`; `worker.ts:225`), an unverified assertion by its own notice (`packages/work/src/conversation.ts:11-12`). A past web Attempt's canonical Provider is reconstructable from `web-evidence@1` `uiMap.hash`/`revision` and the map in git (Inferred, not tested). CLI: the Provider is an adapter constant (`adapters/codex.ts:176`, `antigravity.ts:200`, `claude-code.ts:289`) inferred from the Runtime in `executor.ref`; no System revision is recorded per Attempt (`packages/work/src/record.ts:50-61`), so the mapping is not pinned | Wording corrected; no stored key proposed. The limitation stands: CLI Provider is inferred, web Provider is reconstructable only through the UI map revision | a reconstruction test from a recorded Work, if Provider strata matter for R2 |
| F5 | Served model only from Claude Code, never compared | five identities; missing is not a downgrade; a pre-send model is not served | **Qualified; R1 Implemented and Tested, not Verified on a real Host** | on `dev`: only `adapters/claude-code.ts:141` fills `servedModels` (Tested `packages/runtime-cli/tests/agent.test.ts:140`); web leaves `executor.model` empty (`worker.ts:124-129`). In #1431: the asked tier and model are set before the attempt; `servedModels` and the conversation `model` only for an answer that came back; pre-send, post-send failure, cancel, timeout and unreadable cases each have an assertion | §4.2 keeps the five identities apart; a web "served" model is the page's statement, never provider-attested | review of #1431; a real-Host Work |
| F6 | No contract or Artifact gap | too categorical | **Qualified** | `sources` has `id,url,quote,claims,answered` only (`citations.ts:100-122`); web keeps only annotation URLs in `links.json` (`worker.ts:216`), dropping title and spans; `WorkerResult.partial` (`packages/work/src/registry.ts:47`) is an Artifact map of a failed or cancelled attempt, not `answered: partial` | Mapping matrix with deliberate losses in section 4.1 (title, offsets, grounding segments, search queries, per-source retrieval time, original provider response); keeping native metadata as a `conversation@1` attachment is a Documented hypothesis, not Tested; interrupted stream and partial answer separated in 4.3 | tests if an API arm is ever added |
| F7 | Option A rejected | supported | **Confirmed** | ADR-0026 decisions 1-6; browser-shaped code `worker.ts:65-110, 183-207`; ADR-0031 classes are web-specific | None | a new ADR to ever reverse |
| F8 | gemini-app2api excluded | separate technique, security, policy, law | **Confirmed as a current choice; legal wording withdrawn** | section 6 | "quota evasion" and "terms bar it" restated as risk readings, not legal findings | operator, only if ever reopened |
| F9 | Provider terms | quote clauses, do not universalise | **Qualified** | clauses quoted with dates in section 5; two re-read by the author, the rest by a delegated reader | Section 5 rewritten | operator decisions on policy gates |
| F10 | E2E-2 gates the benchmark | v9 is not a correctness oracle | **Confirmed and narrowed** | `citations.ts:345-357` checks citation ids, `:639-688` quote presence; neither checks truth or entailment; E2E-2 not rerun (`docs/research/RES-0059-user-needs-and-external-tools.md:311-312`) | E2E-2 gates verifier availability only; independent grading in section 9 | E2E-2 on the Host |

None of these is resolved by this document: F3 and F5 need code and tests, F1 and F10 need runs.

## 3. Capability-conformance tests (proposed, not written)

Eligibility comes from declared capabilities; conformance must be shown per Runtime. Deterministic tests, offline:

1. **No ability by grant (F3).** In `packages/runtime-cli/tests/`, register a `codex` Account whose profile lists
   `web.search`: expected the Account is refused with an error naming the ability and its Runtime (the same place
   that refuses an unknown tier, `packages/runtime-cli/src/index.ts:276-278`), and `system workers` does not list
   `web.search` for it. A `claude-code` Account listing `web.search` still registers. The set of ability names is
   the union of `RUNTIME_ABILITIES` values; Roles and Tiers are unaffected. Fails today.
2. **The invocation really enables search.** For every Runtime declaring `web.search`, the built argv or allowed
   tools contain its search switch (`claude-code`: `WebSearch` in `allowedTools`, `adapters/claude-code.ts:22`). A
   table test over `RUNTIME_ABILITIES` fails when a Runtime declares `web.search` without it.
3. **Web map conformance.** Every UI map that declares `web.search` has the bindings the turn needs to return
   annotations (`links.json`); a map test, no browser.
4. **Output conformance.** From recorded fixtures (a Claude Code JSON stream, a web `ask` response), the adapter
   produces `report` and a `sources` file that passes the `sources` schema; no live call.

What these do not show: search quality, grounding or Deep Research. Those are R2's measures, and a real-Host run
(the outstanding smoke of `PLAN.md:139`) is the only evidence for live search.

## 4. Contract and provenance mapping

### 4.1 Citations

| Field | OpenAI `url_citation` | Gemini grounding metadata | System today | Kept? |
|---|---|---|---|---|
| URL | `url` | `groundingChunks[].web.uri` (a redirect URI) | `sources[].url`; web `links.json` | yes; a redirect URI must be resolved before the verifier fetches it |
| Title | `title` | `groundingChunks[].web.title` | none | **lost**, deliberately: the verifier fetches the page |
| Span in the answer | `start_index`, `end_index` | `groundingSupports[].segment` | `claims[]` text and `[id]` in the report | **lost** as offsets; the claim text replaces them |
| Quote from the source | none | none | `sources[].quote`, checked by fetch | System-only: neither API gives a quote |
| Search queries | `web_search_call` action | `webSearchQueries` | none | **lost**; could go in a run's log Artifact, no schema change |
| Retrieval time | none | none | the `citation-check@1` Artifact's envelope `createdAt` (`packages/artifacts/src/envelope.ts:45`), once per check, not per source | **lost** per source |
| Content snapshot | none | none | `contentHash`, `passage` in `citation-check@1` | System-only |
| Original provider response | the Responses object | the `generateContent` response | web: the page's answer text in `conversation@1` (`response.md`, `links.json`); CLI: the run log Artifact | **lost** as a structured provider object; for Gemini grounding, storing it is also limited by the terms (RES-0065) |

No API provides the quote that `citations-v9` checks; a Worker must still write `sources`. So an API arm would not
need a new Artifact kind, but its native citation metadata would be lossy unless kept as an attachment of
`conversation@1` (which already holds `links.json`, `worker.ts:216-224`). That is a hypothesis to test if an API arm
is ever approved.

### 4.2 Model identity

| Identity | Meaning | Where today |
|---|---|---|
| Configured | the profile's model for a tier | profile `models:` (`cordis.patch.yml:84-87`) |
| Requested | what the step asked, resolved by tier | CLI `executor.tier`, `executor.model` (`packages/runtime-cli/src/agent.ts:207-215`); web none |
| UI-selected | what the page showed once selected | `web-evidence@1` `modelSelected` (`evidence.ts:63`, set at `turn.ts:195`) |
| Provider-reported served | what the provider says it served | `executor.servedModels` (`packages/work/src/record.ts:59`), Claude Code only |
| Independently verified | proven by an outside check | none, and no practical way exists |

Option a (operator, 2026-12-16), as #1431 implements it: the web executor records the asked `tier` and `model` on
every attempt, and fills the existing `servedModels` and the conversation's `model` only for an answer that came back,
with the model the page showed for it. A failed, unsent, cancelled or timed-out request records no served model (the
page's reading stays in `web-evidence@1`); a model the page did not show is unknown, never a downgrade. No new stored
key. "Served" for web means *what the page said*, not a provider attestation, and nothing compares it with the
request.

### 4.3 Interrupted output versus a partial answer

- **Interrupted transport** (stream cut, unknown send): the Attempt fails (`timeout` on stall, `lifecycle.ts:239`;
  web `send_unknown` is never resent, `turn.ts:241`); whatever it left is `WorkerResult.partial`, never accepted.
- **Partial answer** (the Worker finished and says it answered only part): `answered: partial` in `sources`; v9
  holds the Work `inconclusive` (ADR-0048). A transport that reports `finish_reason: stop` with `incomplete: true`
  must map to the first case, not the second.

## 5. Integration routes and provider terms

| Route | Class | Research exposed | Terms, as read |
|---|---|---|---|
| ChatGPT and Gemini web Search and Deep Research (`runtime-web`) | Browser automation | search, citations in the UI, Deep Research | OpenAI [Terms of Use](https://openai.com/policies/terms-of-use/), effective 2026-01-01, list under "What you cannot do": "Automatically or programmatically extract data or Output" (re-read by the author 2026-12-16). Google [ToS](https://policies.google.com/terms): automated access against machine-readable instructions and bypassing protections (delegated reader; no Gemini-Apps-specific clause found) |
| OpenAI Responses API + `web_search` | Official API | `url_citation`, background mode | API, billed apart from ChatGPT ([billing](https://help.openai.com/en/articles/9039756)); the `o3-deep-research` model page states a shutdown on 2026-07-23 (delegated reader) |
| Codex CLI, API key | Official client | web search modes, `--output-schema`, `exec --json` | "API keys are the right default for automation" ([non-interactive](https://learn.chatgpt.com/docs/non-interactive-mode), re-read by the author 2026-12-16) |
| Codex CLI, ChatGPT login | Official subscription-linked client | same | same page, "Use ChatGPT-managed auth in CI/CD (advanced)": "Do not use this workflow for public or open-source repositories"; "Treat `~/.codex/auth.json` like a password" |
| Gemini API + Search grounding, URL context; Deep Research agent (Interactions, preview) | Official API | grounding metadata; Deep Research | API key; the unpaid tier may be reviewed and used for training ([terms](https://ai.google.dev/gemini-api/terms), delegated reader) |
| Gemini CLI | Official client | `google_web_search` | API key or Vertex; subscription login stopped serving 2026-06-18 ([Google blog](https://developers.googleblog.com/en/an-important-update-transitioning-gemini-cli-to-antigravity-cli/), delegated reader) |
| Antigravity CLI | Official subscription-linked client | search unconfirmed | headless use permitted; reuse of its OAuth tokens elsewhere prohibited ([terms](https://antigravity.google/terms), delegated reader) |
| Community bridges, private endpoints | Community bridge | section 6 | the project's own disclaimer warns of terms violations |

What follows, stated as readings, not legal findings:

- A subscription is not API access on either side (Documented by both providers).
- The OpenAI clause is broad; whether it covers System's operator-present use of the ChatGPT Site is an open
  policy question for the operator, not settled here. ADR-0044 d9's third stop condition (a locked Account ends that
  channel) is the existing gate, and it reacts after the fact.
- The Codex ChatGPT-login guidance is a recommendation for CI; decision 1 already keeps Codex out of research.

## 6. gemini-app2api (commit `5839aea8`, 2026-12-16; read only, nothing run)

| Kind | Finding | Source in that commit |
|---|---|---|
| Technical (verified in code) | gRPC over HTTP/2 to a private Gemini app service, presenting an app version | `src/gateway/native-transport.mjs:40-42, 408-415`; `native-wire/robin-current.mjs:7` |
| Technical | interrupted stream with output ends `finish_reason:"stop"` plus `incomplete:true`; zero output `GENERATION_FAILED` | `src/gateway/response-delivery.mjs:430-460`; `src/gateway/app.mjs:952-966` |
| Technical | prompt-based tool calls, validated, fail closed; never executes tools | `src/tool-protocol.mjs:1-4, 182-200, 575-605` |
| Technical | quota failover across accounts on by default, docs say opt-in | `app.mjs:375`; `src/gateway/pool.mjs:90, 159`; `docs/API_SUPPORT.md:195` |
| Technical | fixed total timeout; English soft-error matching | `native-transport.mjs:91, 333`; `src/gateway/soft-error.mjs:4-8` |
| Security | embedded OAuth client with broad scopes; plaintext refresh tokens (mode 0600) | `src/gateway/oauth-client-defaults.mjs:6-12`; `src/gateway/state.mjs:811-833` |
| Policy risk (reading) | failover on quota spreads load over accounts, which a provider may treat as evading limits; a private protocol may fall under reverse-engineering clauses | the clauses of section 5 |
| Legal | not assessed | — |
| Operator decision | not requested: decision 1 keeps research on the existing website Accounts | — |

It conflicts with AGENTS.md "No petty failures" (fixed total time, English text matching) independently of policy.
Principles worth keeping, all already present in System: completion, delivery, a valid tool-call proposal, an
executed tool, a verified result and a completed Work are six states; an unterminated stream is unknown; retry
stops once something was committed.

## 7. Failure ownership

| # | Case | Owner | Source or gap |
|---|---|---|---|
| 1 | Upstream fails before output | adapter to `FailureFields`; no outputs → `adapter`/`no-output` | `adapters/claude-code.ts:158-162`, `packages/runtime-web/src/worker.ts:65-83`, `lifecycle.ts:257-275` |
| 2 | Partial stream, then disconnect | lifecycle stall → `timeout`; web never resends an unknown send | `lifecycle.ts:239`, `turn.ts:241` |
| 3 | `stop` with `incomplete:true` | no current Runtime produces it; an adapter must treat it as case 2 | section 4.3 |
| 4 | Malformed tool-call JSON | inside the CLI | System runs no model tool loop (AGENTS.md) |
| 5 | Unauthorized tool | CLI allow and deny lists, sandbox | `adapters/claude-code.ts:22-24`, `packages/runtime-cli/src/index.ts:69` |
| 6 | Quota exhausted | controller: `limited`, redispatch | `worker-attempt.ts:323-333` |
| 7 | Token expired | Runtime: `signed-out`, `recheck` | `packages/runtime-cli/src/index.ts:151-183, 352-366` |
| 8 | Cancelled | `WorkerRequest.signal` → `cancelled` | `registry.ts:25-26`, `lifecycle.ts:237` |
| 9 | Model differs from the one asked | recorded only (option a), once R1 fills the fields | section 4.2 |
| 10 | Missing or fabricated citations | `citation-check`: ids, fetch, quote | `citations.ts:345-357, 639-688`; truth is not checked |
| 11 | Providers contradict | synthesis prose only (`research-lanes.yaml:97-100`) | no structured field; no need shown |
| 12 | Retry duplicating an external effect | a prompt is an attempt, not an Effect; an unknown Effect is never reopened | AGENTS.md; `packages/work/src/next-move.ts:128` |

## 8. Options: D baseline, B candidate

| | A. HTTP path in `runtime-web` | B. Adapter in `runtime-cli` | C. New runtime package | D. Existing web Sites + Claude Code |
|---|---|---|---|---|
| Engineering cost | high, against ADR-0026 | small (a flag, a `runtimes.ts` entry, tests) | high | **none** |
| Maintenance | mixed browser and HTTP failure classes | follows CLI versions | new row, ADR-0025 entry | UI maps (ADR-0044 d9 rule) + Claude Code adapter, as today |
| Provider diversity | — | adds OpenAI for search | adds any API provider | Anthropic (CLI) + OpenAI and Google (web Sites, when on) |
| Research quality, latency, reliability, quota | unknown | unknown | unknown | unknown: **to be measured by R2** |
| Verification quality | same verifier | same verifier | same verifier | same verifier |
| Credentials | n/a | ChatGPT login or API key (ADR-0005) | API key | as today |
| Status | **rejected** (ADR-0026) | **closed by decision 1** unless reopened | **not now** | **baseline, chosen** (W authorized by decision 1; C eligible, its role open) |

B would be reopened only by evidence, any one of:

1. **Diversity lost:** a provider locks an Account for automation, which ends that provider's web channel (ADR-0044
   d9, third condition), and `research-lanes` is left without two Providers. The stale-map condition (more than 1 in
   10 web attempts of a release window) only stops *adding new Sites*; it does not end an existing Site, so it is not
   a trigger on its own.
2. **Quality gap:** in R2, on one task class, every eligible D arm (W-ChatGPT, W-Gemini and, if decision 1 keeps it,
   C-Claude) falls below the pre-registered thresholds of RES-0065, with intervals that exclude the threshold.
3. **Quota gap:** research steps wait on `quotaWait` or `limited` for more than a share of Works the operator sets,
   with no D Account free.

And then only with the operator reversing decision 1 for that case.

## 9. Benchmark

The benchmark protocol moved to RES-0065 (one home), where the API comparison needs it too. It is a protocol to be
frozen before any run, not pre-registered yet: questions, gold, seed, thresholds and Account authorization do not
exist. Its missing-arm rule now keeps an intention-to-run analysis, so a signed-out or locked arm counts as an
operational failure rather than disappearing from the comparison.

## 10. ADR compatibility

| ADR | Status of this work |
|---|---|
| ADR-0005 | unchanged: decision 2 keeps credentials as current Accounts; an API key would need its own decision |
| ADR-0012, ADR-0020 | unchanged: Item selection stays the caller's; the benchmark submits Works, it does not pick Items |
| ADR-0013, ADR-0048 | unchanged: a partial answer is held; grading adds no verdict |
| ADR-0018 | supports B if ever reopened (the row owns its Accounts) |
| ADR-0025 | only if C, which is not proposed |
| ADR-0026, ADR-0031 | support rejecting A |
| ADR-0044 | d9 first condition holds; dated note added beside the historical sentence (operator decision 3); its other two stop conditions still apply to the web arms |
| ADR-0040 | unaffected (remote steps) |
| AGENTS.md | one ledger, no new stored key (F4 handled as a stated limitation, F5 uses existing fields), no total-time limit, N-1 rules |

## Operator decisions (2026-12-16)

1. Research runs only on the existing website Accounts (ChatGPT and Gemini Sites); no Codex or API transport for
   research.
2. Credentials are stored as the current Accounts are (Chrome profile per web Account, ADR-0026 decision 6; CLI
   tokens in the DSH store, ADR-0005). No new secret store.
3. ADR-0044 decision 9: a dated note beside its historical sentence; the decision is unchanged.
4. A served-model mismatch is recorded only (option a of section 4.2).

### Still open for the operator

- R1 merged as [#1431](https://github.com/tsuuanmi/System/pull/1431) at `916982d6`. Use [ADR-0051](../decisions/ADR-0051-a-website-account-may-answer-without-driving-the-page.md) for the accepted experiment boundary; the merge is not a runtime parity or speed result.
- Decision 1 and Claude Code: should C keep taking `research` steps (it is enabled and eligible today, and it is the
  CLI Runtime ADR-0044 d9's first condition counts), or should research be pinned to the web Sites? The operator's
  later note (2026-12-16) said Claude could be dropped once Gemini proves stable; that needs an ADR-0044 amendment
  and R2 evidence first.
- Set the R2 thresholds and authorize the Accounts for the benchmark (RES-0065).
- Whether operator-present use of the ChatGPT Site needs a policy gate beyond ADR-0044 d9 (section 5).

## Unresolved

- The live Claude Code search smoke (`PLAN.md:139`) has not run.
- Whether a UI map can select Deep Research mode (not checked against a live Site).
- Gemini Deep Research citation format, OpenAI per-search pricing, Antigravity CLI search tools.
