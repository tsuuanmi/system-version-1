---
id: PROP-0010
type: proposal
status: proposed
created: 2026-12-13
summary: Capture long-running Website research by Topic and Artifact without automatically creating Works.
related: [PROP-0009, PROP-0008, ADR-0003, ADR-0012, ADR-0018, ADR-0020, ADR-0026]
---

# Topic-driven Website research without Work proliferation

**Discussion-only; no scheduler, runtime, schema registration, data store, Work,
Item or deployment change is authorized by this proposal.** This supersedes
the *earlier idea in this same proposal* of creating one System Work for each
periodic research question. The operator settled a different principle:
**capture research as Artifacts; create an Intent/Item/Work only after a
separate, explicitly authorized review or instruction**.

The related [Website Worker contract proposal](PROP-0009-website-worker-purpose-and-contract.md)
covers the Responses-shaped question/answer interface; [remote execution]
(PROP-0008-remote-worker-execution.md) covers *where* a Worker might run. Neither
is a prerequisite for Topic-driven capture.

## Product model

Think of a long-running research notebook with a structured Topic, many
independent observations, and occasional **operator-initiated** synthesis.
An operator may create a Topic such as "Develop Website Worker", set the
objective/questions/allowed providers, and choose a 60-minute research hint.
Research may continue over days or weeks, without creating hundreds of
unrelated entries in the primary Work queue.

- **Research Topic** = what to learn, why, allowed data, questions and limits;
  operator-owned, versioned, read-only to ordinary research workers.
- **Research Record** = one immutable observation of a capture request,
  including Topic/revision, question, source/Account, status, timestamps and
  referenced Artifact IDs; not itself a Work.
- **Artifact** = immutable actual request/response/evidence bytes in System's
  existing Artifact Store. A captured answer is **unverified** unless a
  distinct trusted verifier produces an accepted verdict.
- **Synthesis** = on demand, or via a separately authorized external Claude
  schedule, read Topic + its bounded Records and referenced Artifacts, identify
  insights/duplicates/disagreement, and propose candidate Intents.
- **Intent / Item / Work** = deliberate downstream action through existing
  System policy, never an automatic side effect of adding a Record.

~~~text
Operator writes/approves ResearchTopic@1 (revision n)
                  |
  manual caller OR operator-configured external schedule
                  |
       bounded Capture request, no Work submission
                  |
          Website Account ask() (existing)
                  |
    Artifacts (prompt / response / evidence, immutable)
                  |
    ResearchRecord@1 --> topicId index --> discover/list
                  |
     optional Claude synthesis reads a pinned selection
                  |
          Digest + candidate Intents (review only)
                  |
          separate authorized decision to create Work
~~~

A Topic file is a manifest of **operator intent**, *not* a giant mutable
array of every Record or the source of truth for all research bytes.
Do not rewrite the Topic document on every capture. An index can be rebuilt
from stored Records; the Artifact Store remains authoritative for bytes.

## Proposed JSON Schemas and examples

JSON Schema Draft 2020-12 is used **for proposals and independent validation**,
not yet as a deployed Runtime contract. Files reviewed together:

- [ResearchTopic@1 schema](schemas/research-topic.v1.schema.json)
- [ResearchRecord@1 schema](schemas/research-record.v1.schema.json)
- [Topic example](examples/research-topic.example.json)
- [Record example](examples/research-record.example.json)

### ResearchTopic@1

`schemaVersion`, `topicId`, `revision`, `title`, `objective`,
`questions`, `policy`, `createdAt` are required. Optional `domain`,
`status`, `updatedAt` and `scheduleHint` permit grouping, pausing and
operator preferences. Schema-enforced policy constants
`autoCreateWork: false` and `allowRepositoryWrites: false` protect the
proposed *data shape*, but **cannot enforce runtime authorization**. Runtime
must separately deny unapproved writes, Worker/Account selection, restricted
data egress and unapproved edit of objectives.

`scheduleHint.mode` is `manual` or `external`; external mode can name a
15/30/60-minute interval. These are **hints, not accepted or executable
System schedules**. A separate Claude schedule may be an authorized
caller only if it actually has the needed MCP/CLI access and credentials.

The operator increments `revision` when objective, scope, approved provider
list or policy changes. A Record always pins the revision under which it ran.
A capture must refuse a paused/archived Topic or an unapproved revision.

### ResearchRecord@1

Each observation has stable `recordId`, idempotent `captureId`,
`topicId` and `topicRevision`, its exact question, `startedAt`, source
Site and Worker ref, a `status`, and explicit verification state.
`responseArtifactId` is required only for `captured` records, and may be
supplemented with `evidenceArtifactIds`. A failed capture preserves an error;
a missing/ambiguous response stays `outcome_unknown`. Do not falsely
coerce uncertainty to failure or successful capture.

A Record is **immutable**. When later evidence resolves an ambiguous event,
append another Record with `reconcilesRecordId` rather than rewriting the
original. Similarly, a later verification verdict may be recorded in a
follow-on observation with exact subject/criteria evidence rather than
retroactively claiming the original website reply was verified.

The example `sha256:aaaaaaaa...` is intentionally a dummy shape-valid ID,
not a real Artifact. At runtime, enforce **referential integrity**: every
claimed ID must already exist, be readable and pass the Artifact Store's
integrity/classification checks.

## Existing seams and actual implementation gaps

1. [`runtime-web/src/ask.ts`](../../packages/runtime-web/src/ask.ts)
   already defines one `AskRequest` -> `AskResponse` and stable failure
   categories. But the package currently exports only the runtime row, **not
   a public standalone ask/capture API**. Do not pretend a schedule can call
   Website Worker directly through existing CLI/MCP.
2. [`runtime-web/src/worker.ts`](../../packages/runtime-web/src/worker.ts)
   currently writes `conversation@1` from a **Work Attempt**. A small
   **Capture gateway** needs to reuse the existing browser session,
   Account health/slot/circuit breaker and Artifact writer without
   `work.submit`. It may call a narrow `ask` adapter internally.
   Do **not** expose the operator Host socket to web or remote callers,
   create a second scheduler, or bypass browser lock/profile affinity.
3. [`@system/artifacts`](../../packages/artifacts/README.md) already
   supports immutable content-addressed `put` / `putBytes` and producer
   occurrences; these occurrences can omit Work/Attempt IDs. But
   `conversation@1` is currently registered by `@system/work`;
   an independent capture still needs explicit kind registration/writer
   ownership or a narrowly supported reuse of that helper.
4. Existing `idsByKind` / `idsByPrefix` enumerate stored records and
   **are not an indexed Topic query**. Design a small durable
   `topicId -> ordered record IDs` index or projection, with a rebuild
   path, pagination, time-window filtering and crash-safe commit order.
   Avoid a second full Artifact database or a growing JSON Topic log.
5. [`@system/schedule`](../../packages/schedule/README.md) handles
   deterministic `kind: items` passes; `kind: work` remains unimplemented.
   **Do not implement `kind: work` for this use case**. An operator-owned
   external timer, Claude schedule (subject to actual integration), or
   future deterministic Capture caller can invoke the thin capture path
   under rate/backpressure controls; the Host does not decide what to
   research on its own.

## Authorization, safety, reliability

- One operator-owned Topic revision defines **allowed Sites, data scope,
  questions and limits**. A worker can propose new questions in a Record
  or synthesis but cannot mutate the approved objective, policy, or Topic.
- A "public" research label does not guarantee the prompt is safe to upload.
  Check each prompt and attached input's true classification. Company
  server data never moves to consumer AI websites or a personal Mac mini
  without explicit authorization.
- Account sign-in, quotas, provider restrictions, UI drift and challenges
  are stop/backoff signals, not obstacles to bypass. `usage: null` is
  unknown consumption, never free or unlimited capacity.
- Limit parallel captures, per-day captures, bytes, context, duration,
  storage retention and worker priority. Primary System Works retain
  capacity precedence; capture cannot monopolize shared accounts/CPU.
- Stable `captureId` ties repeated submissions to the same request.
  A lost channel or `send_unknown` must not be silently resent; append
  a reconciled observation after checking the original outcome.
- Use write order **Artifact bytes -> durable Record -> discoverability
  index**, with replay/rebuild and consistent ID resolution. Partial
  failure may leave an orphan Artifact (recoverable) but never a Record
  that falsely references committed data.
- Captured != verified != approved. Citation links and source quotes must
  be checked independently where appropriate. Brainstorm conclusions
  are hypotheses, not verified research results.

## Synthesis without autonomous implementation

A person can ask Claude to "review everything captured for topic
`system.website-worker`". Optionally a separate operator-authorized
Claude schedule creates a *read-only summary/digest* periodically. It pins a
Topic revision, bounded Record ID list and exact Artifact references,
reconciles duplicates and conflicting evidence, and distinguishes observed
facts from proposals, unknowns and unverified claims.

It may produce an insight Artifact or **candidate** Intent text. It **must
not** create/approve/execute Works, edit the repo, change canonical docs or
write accepted Items merely because a website generated a recommendation.
Only a later specifically authorized action can invoke existing System
governance. Never label a daily digest "verified" just because a model
summarized it.

## Incremental experiment / measurable gates

1. **Paper contract:** review both JSON Schemas, examples, permissions,
   Artifact writer and topic-index ownership. Validate schema examples
   and rejected invalid cases, but do not register them as implemented.
2. **Manual non-Work capture:** one approved public Topic, one Website
   Account, one question; verify no Work ID/event was created and that
   prompt, response, status and Artifact integrity survive restart.
3. **Index and retrieval:** two Topics with multiple Records, duplicate
   capture IDs, failure/unknown records, revision change, partial
   writes and index rebuild. A Claude session reads only the requested
   Topic's authorized Artifacts.
4. **Constrained schedule pilot:** optionally every 60 minutes with a
   low daily cap; monitor rate limits, Account health, main Work
   starvation, output quality, storage growth and provider terms.
   Compare to manual capture before considering 30/15 minutes.
5. **Human-reviewed synthesis:** one on-demand digest and candidate
   Intent review. Passing means grounded, non-duplicated useful findings
   without a surprise Work/Item/PR or unapproved data exfiltration.

The initial review asks: who owns Capture authorization and the Topic index;
is a read-only Claude schedule available on the chosen machine; how should
failed and later-verified Records be linked; which retention budget is
acceptable? **Nothing in this proposal changes the accepted deterministic
Scheduled session, existing verification/approval gates or the shared-server
Host deployment.**
