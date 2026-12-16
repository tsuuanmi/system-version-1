---
id: RES-0063
type: research
status: active
date: 2026-12-16
summary: "Whether Gemini Decision 2 (Google's scoring-only decision model, released 2026-12-15, Preview) should be integrated into System: the model's verified contract, the four candidate consumers in the source (verification, evidence ranking, Worker routing, recovery), the ADR constraints, a benchmark and shadow plan with acceptance criteria, an M0-M3 path gated on need, and a no-go now because no E2E evidence shows a user-facing need."
related: [ADR-0003, ADR-0005, ADR-0012, ADR-0013, ADR-0020, ADR-0044, RES-0057, RES-0059, RES-0061]
---

# Gemini Decision 2: should System integrate it?

**Research as of 2026-12-16, `origin/dev` at `eae9797`; evidence for a decision, not the decision.** Nothing here
changes code, adds a package or sends any System data to Google. The project directive in force allows no broad
research cycle unless E2E evidence shows a user-facing need; the operator asked for this one explicitly, so it is kept
to one record and its verdict says whether such a need is shown (section 9: it is not).

Evidence tags: **[S]** read in this repository at the commit above; **[W]** an official Google page read on
2026-12-16; **[T]** third-party press, used only where marked; **[I]** inference by this record.

## 1. The model: what is verified

| Question | Finding | Source |
|---|---|---|
| Does it exist | Yes. Announced 2026-12-15 as "a frontier decision model"; successor of Gemini Decision 1 | [W] [Google blog](https://blog.google/innovation-and-ai/models-and-research/gemini-models/gemini-decision-2/) |
| Model ID | `gemini-decision-2` | [W] [AI Studio model page](https://aistudio.google.com/docs/models/gemini-decision-2), [W] [Google Cloud model page](https://docs.cloud.google.com/gemini/platform/models/gemini/decision) |
| Stage | Gemini API: the model page does not say preview or GA. Google Cloud: **Preview**, under the Pre-GA Offerings Terms, "as is", limited support, no data residency commitment on the `us` and `eu` endpoints | [W] both model pages |
| API | `POST https://generativelanguage.googleapis.com/v1beta/decisions`, header `x-goog-api-key`; SDKs `client.decisions.create(...)` (Python), `ai.decisions.create(...)` (JavaScript), `api_version` `v1beta` | [W] AI Studio model page |
| Request | `model`, one shared `input` (text, image, audio, video, PDF), and named `questions`, each of type yes/no, `choice` (2-255 options) or `score` (2-255 ordered levels) with `instructions` and `criteria`; up to 1,000 questions per request | [W] AI Studio and Cloud pages |
| Response | Per question: a probability (yes/no), the top option with per-option probabilities (choice), or an expected score with per-level probabilities (score), each with a confidence. **No text is generated** (0 output tokens). Exact JSON field names for `score` are not on the page | [W] AI Studio model page |
| Limits | 262,144 input tokens; no function calling, structured output, text generation, thinking, caching, batch, Live API or grounding | [W] AI Studio model page |
| Price | $0.10 per 1M input tokens, $0 output; shared input billed once per request; free tier in AI Studio | [W] AI Studio model page and blog. The general [pricing page](https://ai.google.dev/gemini-api/docs/pricing) copy read did not list the model |
| Rate limits | Not published per model; the [rate-limits page](https://ai.google.dev/gemini-api/docs/rate-limits.md.txt) defers to AI Studio | [W] |
| Data use | Free tier: data **used** to improve Google's products. Paid tier: not used | [W] AI Studio model page |
| Latency | 120-170 ms end to end (Google's claim, not measured here) | [W] blog |
| Calibration | Called "calibrated probabilities" by Google; no calibration measurement on System-like tasks is published | [W] AI Studio page; [I] |

Not verified: rate limits, the `score` field names, a GA date, and whether the yes/no type name on the AI Studio page
(spelled `noul` in the copy read) is final. Authentication is an **API key** or a Google Cloud project; there is no
subscription login.

## 2. What System has today that could consume a score

System has no model in any accepting or routing role, by decision. The candidates, with what decides today:

| # | Consumer | Where | What decides today | Constraint |
|---|---|---|---|---|
| C1 | **Verification triage**: a Model check that may block | `VerifierPort` [S] `packages/work/src/registry.ts:233-245`; verifiers registered in one plugin [S] `packages/verifiers/src/index.ts:111-132`; verdict union `pass`/`fail`/`inconclusive`/`error` [S] `registry.ts:205-206` | Deterministic checks and quote matching | ADR-0013 decisions 1 and 4: a model may block, never accept; shadow until precision is measured. No Model check exists ([S] RES-0057 line 84) |
| C2 | **Evidence ranking**: does a source support a claim | `citationCheck` [S] `packages/verifiers/src/citations.ts:593-599`; decision on word ratio [S] `citations.ts:713-735` | A quote's words found at its URL (`wordRatio` against `minWordMatch`) | RES-0057 line 875: "the 'judge supports claim' half is missing". A support score could only fail or hold a research answer |
| C3 | **Worker selection** | `routeWorker` [S] `registry.ts:402-422`; `rankByHeadroom` [S] `packages/work/src/headroom.ts:58` | Capability, free slot, quota headroom, attempts that day, `preferOtherProvider` | ADR-0020 decision 8 (any capable Account can take the next Attempt, [S] ADR-0020 line 60); RES-0059 N4 "implemented, Keep" |
| C4 | **Recovery recommendation** | `retryMove` [S] `packages/work/src/next-move.ts:94-168`; Outside-failure rules [S] `packages/work/src/outside.ts:47-56` | Workflow `retry.onFail` and `max`; failure fields; three Outside failures hold | ADR-0013 "Stays in force": no recovery-decision component in the core; ADR-0012: model judgement does not move into the Host ([S] ADR-0012 line 46) |
| C5 | **Critique finding triage** | `review` Workflow [S] `packages/workflows/review.yaml:1` | One frontier Worker writes findings marked "confirmed" or "plausible"; no verdict | No verifier by design. Shadow review of 2026-12-15: 10/10 found, 1 false alarm on 20 Works ([S] RES-0057 lines 617-627) |

**The model cannot be a Worker.** A `WorkerPort.run` produces outputs from a Task with `repo.read`/`repo.write`
([S] `registry.ts:148-177`; Runtime abilities fixed in [S] `packages/runtime-cli/src/runtimes.ts:15-19`). A model that
generates no text and reads no repository has no Runtime to belong to; a new Runtime package for it would be the new
subsystem this review must not create.

## 3. Assessment per use

**C1 Verification triage (block only).** The only fit with an accepted decision. A Model check is a Verifier, so it
lives in the existing `@system/verifiers` plugin as one more `registerVerifier` and one more registered kind, the way
`citationCheck` does ([S] `verifiers/src/index.ts:100-110, 125-131`); no new package, ledger or engine. The open
question is not hosting but need: ADR-0013's Model check of Done when (RES-0057 E3, lines 1286-1295) stays closed
until recurring classes ask for it, and R-03 (RES-0057 line 1659) is a shadow measurement, not a gate. A decision
model is attractive here because its output is a probability per criterion, which is what RES-0057 5.3 asks for
("evaluate individual criteria, not one overall score"). It is unattractive because the input a Done-when check needs
is the Item line plus a diff plus check output, which a frontier Worker already reads in `review`.

**C2 Evidence ranking (support of a claim).** The strongest technical fit: the input is bounded (claim, quote, page
text, at most 262K tokens), the question is a yes/no or a score, and the deterministic check provably cannot answer it
(a quote can be present and not support the claim). It may only turn a pass into `fail` or `inconclusive`. Risk: a
research answer and its sources become model input at Google (section 6).

**C3 Worker selection.** Reject. Routing is deterministic, quota-driven and explained per candidate
([S] `registry.ts:466-487`); a score would make the route depend on a remote model, break replay from records (ADR-0003
decision 9, ADR-0013 decision 2) unless stored, and no need is recorded (RES-0059 N4: implemented).

**C4 Recovery.** Reject in the core (ADR-0012, ADR-0013). A *diagnosis* that a reopened step reads is allowed by
ADR-0013 decision 3 (Triage v1), but a diagnosis is text, which this model does not produce; a classifier over failure
classes was deleted once already for missing its gate (ADR-0013 Context, rm-1).

**C5 Critique triage.** Possible as offline ranking of findings; no need shown, the shadow review already has 1 false
alarm in 20 Works.

## 4. ADR compatibility

| ADR | Effect on an integration |
|---|---|
| ADR-0003 (Artifact IDs, pinned inputs, replay from records) | Every score must be stored as an Artifact before anything reads it; replay reads the Artifact, never the API |
| ADR-0005 (subscription tokens, no API keys) | Written for Workers, but its premise holds: the operator has no API keys. A Verifier with an API key is a new kind of credential and a new bill; it needs its own operator decision, probably an ADR |
| ADR-0012, ADR-0020 decision 1 | No model in the Host's choices or the Scheduled caller: excludes C3 and C4 |
| ADR-0013 | Allows C1/C2 only as block-only, shadow first, every decision an Artifact |
| ADR-0044 decision 3 ([S] lines 39-50) | "Never a model's: accepting a result in a Verifier's place"; a model may block, never accept |
| ADR-0044 decision 8 | No tool wrapper for a model; a thin adapter inside a Verifier is not a wrapper, a general "decision service" would be |
| Charter non-goals ([S] `docs/requirements/purpose.md:283`) | "A model that accepts a result" |

## 5. How a decision becomes a provenance-backed immutable Artifact

Only within C1/C2, and only after M1 (section 8):

- One new kind registered by `@system/verifiers`, e.g. `decision-score@1`: `{ model, modelVersionReported, endpoint,
  questions: [{ name, type, instructions, criteria }], answers: [{ name, probabilities, expected?, confidence }],
  inputDigest, latencyMs, inputTokens }`. The questions and criteria come from the pinned criteria Artifact, so the same
  Work always asks the same questions.
- `artifacts.put` with `inputs: [subject, criteria, ...]` and `producer: { type: 'verifier', ref }`, as
  `citationCheck` does ([S] `citations.ts:694-702`); the store refuses unknown inputs and keeps the strictest
  classification of the inputs ([S] `packages/artifacts/src/artifacts.ts:252-275`).
- The verdict's `evidence` names that Artifact; the controller stores `verdict@1` itself ([S] `registry.ts:199-204`).
- The verifier's `environment()` digest includes the model ID and threshold, so a changed model is "another
  environment" (ADR-0028) and never silently reuses old verdicts.

## 6. Authorization, Verifiers and effects cannot be bypassed

- **No pass.** The adapter maps a score only to `fail` or `inconclusive`; a deterministic check, not the model, still
  gives every `pass`. A test asserts the adapter can never return `pass`.
- **Shadow first.** In M1/M2 the score is computed beside the real verdict and never enters `verified` events.
- **No effect, no approval, no route.** Nothing in `EffectPort`, approvals, Gate paths or `routeWorker` reads a score
  (section 3).
- **Egress by classification.** Artifacts are `public`, `operator-shared` or `local-private`
  ([S] `packages/artifacts/src/envelope.ts:13`); citation evidence is stored `local-private` ([S] `citations.ts:699`).
  Sending a `local-private` input to Google needs an explicit operator rule; the free tier, which trains on inputs, is
  excluded outright.
- **Prompt injection.** The subject (a research answer, a fetched page, a diff) is attacker-reachable. A scoring-only
  model cannot call tools or write, so injection can only bend a score; since a score can only block, the worst case is
  a false block (cost), never a false accept. Fetched pages and the subject go in `input`, never in `instructions`.

## 7. Comparison

| | Deterministic rules (today) | Existing LLM evaluator (`review`, frontier Worker) | Gemini Decision 2 |
|---|---|---|---|
| Accepts | Yes (the only acceptor) | No, writes findings | Must not |
| Replay | Exact | From stored summary | From stored Artifact only |
| Explains | Reason fields | Text with path:line | Probabilities, no reason |
| Cost per call | ~0 | Subscription quota, minutes | ~$0.01 per 100K tokens, ~0.15 s (Google's figures) |
| Auth | none | Operator subscriptions (ADR-0005) | API key, new |
| Measured on System | Yes (RES-0057) | 20 Works shadow | Never |

[I] The decision model's advantage is cost and latency on many small yes/no questions. System's bottleneck is not that
(RES-0059 and RES-0061 name scope, Item lines and release friction), so its advantage does not meet a measured need.

## 8. Benchmark plan, acceptance criteria, M0-M3

**Data (already on the Host, nothing new collected):** citation-check Artifacts of research Works with an operator or
second-reader label of "supports / does not support"; the 15 class G and 3 class D Escaped-defect records (RES-0057
2.1, 2.2); the ten `review-evalset` cases ([S] `docs/research/review-evalset/`); ten merged develop Works with no
recorded defect as negatives.

**Metrics:** precision and recall of *block* against labels; false-block rate on known-good Works; Brier score and
expected calibration error of the probabilities; self- vs other-provider gap (RES-0057 5.3); test-retest stability
over 3 runs a week apart; p95 latency; cost per Work.

**Acceptance to go beyond shadow (all must hold, set before the run):** block precision >= 0.9 with at least 20
positive cases; false blocks <= 1 per 20 known-good Works; ECE <= 0.1; it finds at least one real defect the
deterministic check and `review` both missed; stable across reruns (no case flips more than once in 3); cost under
$1 per 100 Works. Fewer than 20 positive cases means no rate is claimed.

| Milestone | Scope | Code | Gate to start |
|---|---|---|---|
| **M0** | Offline: a script outside the repository runs C2 questions over exported, non-private Artifacts on the paid tier; result is a RES update | none in repo | an E2E Work where a quoted source did not support its claim and was accepted (an Escaped defect of research) |
| **M1** | Shadow adapter in `@system/verifiers`, off in config, writes `decision-score@1`, never a verdict | one verifier, one kind, tests | M0 meets the acceptance criteria; an operator ADR for the API key and egress |
| **M2** | Shadow on 20 real research Works | config only | M1 merged and released |
| **M3** | Block-only (`inconclusive` holds for the operator, as ADR-0048) on one Workflow's verify step | Workflow config | M2 meets the criteria again; operator decision |

C3, C4 and C5 have no milestone.

## 9. Go / no-go

**No-go now. A user-facing need has not been demonstrated.** No E2E run, Escaped defect or Item records a failure a
scoring model would have prevented: RES-0059's needs and RES-0061's gaps point at Item scope and release friction, and
the open verification work (RES-0057 R-03, the citations-v8 PDF reading) is being done with deterministic checks and
existing Workers. The model is one day old and Preview on Google Cloud, needs an API key System has never held
(ADR-0005), sends repository and research text to a third party, and has never been measured on System's data.

**What would change it:** a recorded research Escaped defect where a quote was present but did not support the claim
(opens M0 for C2), or the RES-0057 R-03 shadow showing a criterion-level block that `review` misses. Integration would
then stay inside `@system/verifiers`, block-only, as sections 5 and 6 describe.
