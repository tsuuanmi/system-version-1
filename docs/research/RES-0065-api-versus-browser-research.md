---
id: RES-0065
type: research
status: active
date: 2026-12-16
summary: "Whether an official API-backed research Worker would give more independently verified useful answers per unit of time, quota, operational effort and cost than System's browser-backed (W) and CLI (C) research Workers: what is recorded, what official documentation proves, eight hypotheses tested against evidence, the Gemini grounding storage restriction, a two-study benchmark protocol with intention-to-run and paired-quality analyses, an ROI model and a decision matrix per workload; nothing measured yet, no API used."
related: [ADR-0005, ADR-0026, ADR-0031, ADR-0044, ADR-0048, RES-0057, RES-0059, RES-0064]
---

# API-backed versus browser-backed research

**Research as of 2026-12-16, `origin/dev` at `16f5e108`; evidence for a decision, not the decision.** No API was
called, no key was used, no live Site was driven and no benchmark was run. The operator chose the existing website
Accounts as the research path (RES-0064, decision 1); this document asks whether that choice should ever be revisited,
and how to find out.

**The question.** For which research workloads, if any, would an API-backed Worker deliver more independently
verified useful answers per unit of time, quota, operational effort and total cost than System's existing research
Workers?

**Short answer.** No workload can be named yet. The only measured evidence (a night's soak on the Host) shows the web
Sites already accepted 111 of 116 research Works with medians of 31 to 45 s. Official documentation shows real API
advantages in machine-readable search records and citation offsets, and one hard obstacle: Gemini's grounding terms
forbid caching or analysing grounded results, which is what an immutable Artifact checked by a verifier does. The
recommended next step is a zero-cost retrospective measurement of the web Sites from Artifacts the Host already holds,
not an API experiment.

Evidence levels: **Documented** (a document or provider page says so), **Implemented** (code at `16f5e108`),
**Tested** (an automated test asserts it), **Verified on a real Host** (a recorded System Work shows it), **Measured**
(a controlled comparison with recorded observations). Nothing below is Measured.

## 1. The execution paths

| Path | What it is | Status in System | Authorized for research |
|---|---|---|---|
| **W** Website Worker | `runtime-web`: headed Chrome, UI map, a ChatGPT or Gemini Account (ADR-0026) | Implemented, optional, `disabled: true` by default (`packages/bundle/cordis.patch.yml:101-104`) | yes (decision 1) |
| **C** CLI Worker | `runtime-cli` Claude Code with `WebSearch`/`WebFetch` (`packages/runtime-cli/src/adapters/claude-code.ts:22`): a headless agent CLI, neither a browser nor a model API from System's side | Implemented, enabled, eligible for `research` | eligible by capability; its role under decision 1 is open (RES-0064) |
| **A** Official API | OpenAI Responses API with `web_search`; Gemini API with Google Search grounding; Gemini Deep Research agent | not implemented | no: experimental comparator only, needs ADR-0005 and the operator |
| **U** Unofficial bridge | e.g. gemini-app2api over a private app protocol | not implemented | excluded (RES-0064 §6) |

An OpenAI-compatible endpoint does not imply native search, citation annotations, tool calling, structured output or
Deep Research.

## 2. What is already recorded (Verified on a real Host, as reported in `PLAN.md`)

| Observation | Source |
|---|---|
| Night soak, 2026-12-07 (a round every 10 minutes): research 120 of 125 Works accepted; ChatGPT 65 of 68 (median 45 s), Gemini 46 of 48 (median 31 s), `claude-code` 9 of 9 (taken when ChatGPT's slots were full) | `PLAN.md:325-328` |
| Of 171 web attempts 01:00-05:07, 165 succeeded, 2 were cancelled on purpose, 4 failed, all of one defect | `PLAN.md:329-330` |
| Three Works failed `citations` because the model listed a source it never cited; one Gemini Work was held for too few quote words and denied | `PLAN.md:330-334` |
| Gemini cited `[s1, s2]` and failed `citations-v3` 3 of 3 until one instruction sentence fixed it (10 of 10) | `PLAN.md:319-322` |
| E2E-2 (research on DNA, 2026-12-15): 8.3 min admitted to terminal, 3 attempts, about 0.75 USD, ended `answered: partial` | `docs/research/RES-0059-user-needs-and-external-tools.md:278-288` |

Limits of this evidence: it predates `citations-v9`, one night, no independent factual grading, medians only, no
p95, and no record of which share of each attempt was browser work.

**Measurable without any new run.** Every web attempt stores `web-evidence@1` with each stage's `startedMs` and
`elapsedMs` (`packages/runtime-web/src/evidence.ts:11-19`): `launch`, `open`, `auth`, `mode`, `observe`, `model`,
`power`, `insert`, `attach`, `send`, `wait`, `read`, `close` (`packages/runtime-web/src/turn.ts`,
`packages/runtime-web/src/ask.ts:213-214`). The browser's own overhead is everything except `wait`. Claude Code
attempts record `duration_ms` and `num_turns` from its stream (`adapters/claude-code.ts:261-262`). So the Host's
store already holds the data to answer H1 for W and C.

## 3. Official API capabilities (Documented; pages read 2026-12-16, several as stored copies)

| Feature | OpenAI Responses + `web_search` | Gemini `generateContent` + Google Search | Gemini Deep Research (Interactions) |
|---|---|---|---|
| Status | current; `web_search_preview` legacy ([web search](https://developers.openai.com/api/docs/guides/tools-web-search)) | `generateContent` "legacy, fully supported"; Interactions GA ([grounding](https://ai.google.dev/gemini-api/docs/google-search)) | preview agents ([deep research](https://ai.google.dev/gemini-api/docs/deep-research)) |
| Auth | API key, billed apart from ChatGPT | API key; a subscription does not include API use | API key |
| Search can be skipped | yes with `tool_choice: auto`; forced by `required` | yes, the model decides; forcing not documented | not documented |
| Proof that search ran | `web_search_call` item, `action.queries` "usually", sources only with `include` | `webSearchQueries` / `google_search_call`; metadata absent when not grounded | not documented |
| Citation granularity | `url_citation`: `url`, `title`, `start_index`, `end_index` | `groundingSupports` segment offsets → `groundingChunks` URI and title | "cited reports"; format not documented |
| Structured output with search | not documented | preview on some models only | not supported |
| Streaming | SSE with `response.completed` / `.incomplete` / `.failed` | SSE exists; with grounding not documented | stream with background, resumable |
| Background, cancel | `background: true`, poll, `POST …/cancel` | not for `generateContent` | required, `store=true`, cancel |
| Usage | token counts; no search-call count field documented | token counts incl. tool-use prompt tokens | token totals |
| Price (as listed) | 10 USD per 1,000 search calls plus content tokens ([pricing](https://developers.openai.com/api/docs/pricing)) | 5,000 free per month, then 14 USD per 1,000 queries (Gemini 3+; pages disagree on unit) | about 1-3 USD per task |
| Retention | stored responses at least 30 days; background writes to disk about 10 minutes even with `store:false` | grounding: Google keeps prompts and outputs 30 days; unpaid tier may be human-reviewed and used for training | interactions kept 55 days paid, 1 day free |
| Storage rule on results | inline citations must be shown as clickable links; no storage restriction found | **may not "cache, frame, syndicate, resell, analyze, train on" grounded results; text may be stored up to two years for limited cases such as chat history** ([terms](https://ai.google.dev/gemini-api/terms), effective 2026-03-23, read 2026-12-16) | as left, if grounding applies (not documented) |

Consequence for System (a reading, not legal advice): storing a Gemini grounded answer as an immutable Artifact and
having `citation-check` fetch and analyse its sources looks like the "cache … analyze" the terms forbid, outside the
named exceptions. That would make Gemini API grounding unusable as verified research evidence in System without the
operator's legal reading. OpenAI's pages read show no such restriction.

## 4. Hypotheses

| # | Hypothesis | What the evidence says now | Level | How to settle |
|---|---|---|---|---|
| H1 | API removes browser overhead | W stages are timed per attempt; the share of `wait` (model and search) vs the rest is unknown. Medians of 31-45 s per Work already include verification. An API still spends the model and search time; background mode adds polling | Implemented (timers), not Measured | Study 0 (§5) from stored `web-evidence@1` |
| H2 | API gives better structured research records | yes for search queries, source lists and citation offsets (OpenAI, Gemini); but `citations-v9` needs a quote per source, which no API returns, so a Worker must still write `sources`; Gemini's storage rule limits keeping its records | Documented | only if an A arm is authorized: map fixtures to `sources` (RES-0064 §4.1) |
| H3 | API is more reliable | soak: 165 of 171 web attempts succeeded, the 4 failures one defect; the stale-map stop rule of ADR-0044 d9 exists because UI drift is a real risk. API failure modes (rate limits, incomplete streams, schema refusal, model retirement: OpenAI's deep-research model page reports a shutdown on 2026-07-23) are not measured in System | Verified on a real Host (W, one night); Documented (A) | Study 0 failure kinds over a release window; Study 2 ITT |
| H4 | API scales better | W concurrency is `maxConcurrentAttempts` per Account, default 1 (`packages/runtime-web/README.md:143`), one Chrome per Account; A is bounded by RPM/TPM and per-search fees, and the Workflow's verification still runs per Work | Implemented (W limits), Documented (A) | load arms of Study 2 |
| H5 | API is more observable | A: typed terminal events, usage, search call items; W: per-stage timings, screenshots and page snapshots on failure, but no token counts (`result.usage` undefined, `attempt-happy.test.ts`) | Documented / Implemented | Study 2 measures time to first useful evidence where logged |
| H6 | API costs less to maintain | W: UI maps change by data (2 map commits on `dev` since history begins 2026-12-12, an incomplete record); C: CLI version drift; A: SDK, model retirements, citation mapping, billing. No incident log covers A | Implemented (git history, partial) | count fixes over R2's window |
| H7 | API is cheaper | W and C use subscriptions already paid: marginal money cost about zero, cost is quota. A adds per-token and per-search fees (10-14 USD per 1,000 searches plus tokens). E2E-2 recorded about 0.75 USD of model use on C | Documented (prices), Verified (E2E-2 cost) | ROI model (§7) on Study 2 data |
| H8 | Browser keeps unique value | ChatGPT and Gemini Deep Research exist only in the apps (no API reaches them); OpenAI's API deep-research model is reported retired; Gemini's Deep Research agent is a preview API without structured output | Documented | Deep class of Study 2, only where a UI map can select Deep Research |

## 5. Benchmark protocol (to be frozen before any run; nothing frozen yet)

Three studies, never pooled:

- **Study 0, retrospective (no new run, no authorization beyond reading the Host's store).** From stored
  `web-evidence@1` and Claude Code logs of past research Works: per attempt, browser overhead (all stages but `wait`)
  vs `wait`; failure kinds per stage; p50/p95 per Site. Answers H1 and part of H3 for W and C.
- **Study 1, same-provider transport** (needs an authorized API Account): ChatGPT Site vs OpenAI API; Gemini Site vs
  Gemini API. Estimates what the transport changes, still confounded by plan, model and research mode, which are
  recorded as strata. The Gemini arm needs the operator's reading of the grounding storage rule first.
- **Study 2, operational research Worker** (W and C now; A only if authorized): overall research utility through
  System, end to end.

| Item | Rule |
|---|---|
| Questions | 60 written before any run: 20 quick, 20 multi-source, 20 deep; each class has stable, freshness-sensitive and conflicting-source questions, split between software engineering and scientific research |
| Gold | answer (quick), claim list (multi-source), rubric (deep), each with the date it is stable from; checked by the operator before the run; a gold that changes after the run is adjudicated blind to arm results by a rule fixed beforehand |
| Prompt and Workflow | the `research` Workflow at a stated version and commit, unchanged; for A, the same instructions sent as the request |
| Model, tools, account plan | per arm: model or menu name, CLI or UI-map revision, search tool settings (A: `tool_choice: required`), plan; recorded per Work |
| Seed and order | fixed seed committed with the questions; arm order per question from it; a question's arms within the same hour |
| Concurrency | three runs: one Work at a time; a batch of 3; a batch bounded by each arm's Accounts and documented rate limits. Never more than the permitted rates, never account rotation |
| Retries and budgets | the Workflow's own retry (`research.yaml:12`) and stall setting; no added total limit (AGENTS.md); A: a stated money budget per study, stop when spent |
| Missing arms | an arm that is not eligible or not authorized is never run and is reported as not reachable. An arm that is eligible but fails (signed out, locked, rate-limited, UI drift) **counts as a failure** in the intention-to-run analysis and is excluded only from the paired-quality analysis, with the exclusion listed |
| Analyses | (1) **intention-to-run**: every scheduled Work in the denominator: acceptance, failure kinds, time to accepted, quota waits, human interventions; (2) **paired quality**: questions where both arms produced an accepted answer: grades below |
| Quality grading | per claim: supported, unsupported or contradicted by its cited passage (entailment, separate from `citations-v9` quote matching); per answer: correct vs gold (quick), claim recall (multi-source), rubric (deep). Two graders blind to arm, from a Provider not in that arm; disagreement adjudicated by the operator; agreement reported |
| Statistics | per class and arm pair: paired differences, bootstrap 95% intervals (seeded); exact McNemar for binary outcomes; effective n reported; with 20 per class only large differences are detectable |
| Thresholds | set by the operator before the run: minimum factual accuracy and acceptance per class, maximum quota-wait share, money ceiling for A |
| Resources | CPU and memory of Chrome per Account during runs; process count; API tokens and search calls; quota events |
| Stop rule | stop an arm on a locked Account, a terms notice or the money ceiling; never work around it |
| Raw evidence | Work ID, Attempt IDs, Artifact IDs, verdicts, grades and timings per question and arm, published with the conclusions |

## 6. Metrics

- **Latency:** per Work and per stage: launch or warm session, send, first useful evidence (A: first search event; W:
  `wait` start; C: first tool event), model and search time, output capture, Artifact storage, verification, Work
  accepted. p50/p95 and paired differences.
- **Reliability:** acceptance rate, attempt failure rate by kind, retries per Work, partial answers, auth failures,
  quota waits, UI drift (ADR-0031 process failures), API errors, time to recover, human interventions.
- **Quality:** source validity, citation coverage, claim entailment, factual accuracy, completeness, contradictions,
  unsupported statements. `citations-v9` is one signal among these.
- **Resources:** as in §5.

## 7. ROI model

- **Cost per accepted Work** = attributable cost / accepted research Works.
- **Cost per independently verified answer** = attributable cost / answers graded acceptable.
- **Verified throughput** = answers graded acceptable / elapsed time.
- **Incremental value of A** = additional verified answers (or the same answers sooner) − (API fees + adapter
  engineering + maintenance + compliance review).

Costs are kept in three columns and never mixed: subscription spend already paid (sunk; it buys quota, not marginal
money), marginal API fees, and engineering and operations hours. Without an agreed money value for a verified answer,
the result is reported as a multidimensional comparison per class, not one number. Break-even for A: the class where
its extra verified answers per hour, at the operator's value per answer, exceed its fees plus amortized maintenance.

## 8. Decision matrix (expected, to be replaced by measurements)

| Workload | W web Sites | C Claude Code | D = W + C with R1 | A official API | Expected best now |
|---|---|---|---|---|---|
| Quick lookup | works (soak medians 31-45 s), browser overhead unknown | works (9 of 9 in soak) | as W and C, with model provenance | likely lower overhead, adds fees; OpenAI only (Gemini storage rule) | D; A only if Study 0 shows overhead dominates |
| Multi-source | works; citation format fixed by instruction | works | as left | structured records help mapping, but quotes still needed | D |
| Deep research | only path to app Deep Research (if a map can select it) | no deep mode | as W | OpenAI deep model reported retired; Gemini agent is preview, no structured output | W |
| Under load | 1 attempt per Account by default | subscription limits | as left | rate limits and fees | unknown: Study 2 load runs |

Outcome under the current evidence: **D5 (inconclusive) leaning D1** (D is sufficient), with D4 for deep research.

## 9. Recommendation

1. **Complete the minimal fixes and measure D** (option 2 of the directive): review and merge #1431; run Study 0 on
   the Host from stored Artifacts (no new spend, no new authorization); run E2E-2 after the release.
2. **Then decide** whether to request an isolated official API experiment (Study 1, OpenAI only) only if Study 0 shows
   browser overhead is a large share of quick-research latency or W reliability falls below the operator's threshold.
3. Do not reopen B or build an A adapter now: no quantified gap exists, Gemini API grounding conflicts with storing
   evidence, and an API key needs the ADR-0005 decision.

### Operator decisions needed

- Authorize Study 0 (read-only analysis of the Host's stored research Artifacts).
- Thresholds of §5, and whether C stays an arm (RES-0064, Still open).
- Only for Study 1: an API Account, key storage under ADR-0005, a money ceiling, and a legal reading of Gemini's
  grounding storage rule.

## Not verified

- OpenAI `response.web_search_call.*` stream event names; whether OpenAI structured output combines with
  `web_search`; Gemini grounding with streaming; whether Gemini grounding URIs are redirects.
- Whether a UI map can select Deep Research mode on either Site.
- All provider pages were read through a summarizing fetch, several as stored copies; wording must be checked on the
  page before it is quoted in a decision.
