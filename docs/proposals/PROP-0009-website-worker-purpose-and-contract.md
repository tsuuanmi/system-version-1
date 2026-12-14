---
id: PROP-0009
type: proposal
status: proposed
created: 2026-12-13
summary: Define Website Workers as a standard ask-and-observe AI capability, reusing existing Responses-shaped contracts.
related: [PROP-0010, ADR-0003, ADR-0018, ADR-0026]
---

# Website Worker: purpose and standard request/response

**Proposal for discussion, not a new runtime specification or approval to deploy.**
This document defines *why* Website Workers matter and the narrow contract
System should preserve when using one locally or through a remote runner.
The related remote execution proposal (PROP-0008, pull request #1270; decided in [ADR-0040](../decisions/ADR-0040-a-step-may-run-on-another-machine-over-ssh.md))
covers placement, transport, failure recovery and security decisions.
The separate [Topic-driven research proposal](PROP-0010-scheduled-website-research.md)
explores reusing the same ask interface for operator-approved research Topics:
standalone Capture records and Artifacts **without creating a Work for each
question**, followed by optional human-reviewed synthesis. That Capture path
is proposed, not implemented.

## Product purpose

A Website Worker is **another capability and quota pool under System's existing
Work Controller**, not a second Host, a free/unlimited API, or a substitute for
verification. It lets System ask an operator-authorized AI website a bounded
question and receive a structured response while the caller remains independent
of how that website's browser UI works.

The value comes from four complementary outcomes:

1. **More available capacity.** Some website subscriptions expose usage limits
   distinct from CLI products (for example, ChatGPT website vs Codex, or Gemini
   website vs Antigravity). This varies by product, plan and provider policy;
   separation is a *hypothesis to verify per account*, not guaranteed free
   quota. Unknown limits remain unknown, never zero or unlimited.
2. **More kinds of useful work.** Public-web research, independent proposals,
   critique, synthesis and question answering can use a Website Worker when its
   advertised capabilities support them. Do not assume that every Site offers
   live search or the same output format.
3. **Provider diversity and evidence.** Different Sites can independently
   answer a question; System retains provenance and source links and applies
   existing workflow verification. A website's confident answer is not proof.
4. **Flexible placement.** Browser execution can move to an approved company
   workstation or, for authorized public/personal tasks, potentially a Mac mini.
   The Host need not move with the browser. Remote placement is **not yet
   implemented** by today's Website Worker.

## What already exists in System

- [`runtime-web/src/ask.ts`](../../packages/runtime-web/src/ask.ts)
  exposes `AskRequest` with `site`, `model`, `reasoning.effort`,
  `instructions`, `input` and `store`, and `AskResponse` with
  `status`, `output`, `output_text`, `error`, `blocks` and `url`.
  Its `ask` function returns `completed`, `failed` or `cancelled`.
  This is **Responses-API-shaped**, not proof of full OpenAI API compliance
  or an externally accessible `POST /v1/responses` server.
- [`runtime-web/src/worker.ts`](../../packages/runtime-web/src/worker.ts)
  adapts an Account to the existing `WorkerPort` registry; the Host already
  owns capability routing and slots. It stores a `conversation@1` Artifact,
  including prompt, returned text and links. Output-slot extraction and failure
  classification already exist; preserve rather than replace them.
- [Website UI maps](../../packages/runtime-web/ui/README.md) describe the Site
  without site-specific code in the core driver. ChatGPT has a shipped map;
  the Gemini map is described as draft with parts not checked. A DeepSeek
  website map is a **candidate for later evaluation**, not current support.
- [ADR-0026](../decisions/ADR-0026-website-workers-are-a-ui-map-and-a-tab.md)
  is the accepted browser design. No proposal here silently overrides it.

## Contract principle: one question, one observed answer

The conceptual interface is:

~~~text
System Work -> capability selection -> Website WorkerPort
       -> AskRequest -> local or remote execution -> website
       <- AskResponse <- runner (when remote) <- browser
       -> Host imports/records Artifacts -> existing Verifier -> Work verdict
~~~

**The question/answer format is separate from the transport.** A local Worker
can call `ask` directly. A future remote Worker may carry an equivalent
request over an authenticated, restricted SSH channel. SSH is not itself an
API schema, Account router, durable Work ledger or proof of remote termination.

The **internal canonical contract** should remain the existing
`WorkerPort` / `WorkerRequest` / `WorkerResult` integration. The website
adapter should continue exposing a Responses-shaped `AskRequest` and
`AskResponse`; any external HTTP/OpenAI-compatible facade would be an
**optional, separately justified adapter**, not a parallel orchestration path.

### Example (illustrative; not the current wire schema)

~~~json
{
  "request": {
    "attempt_id": "attempt:example-1",
    "capabilities": ["web.search"],
    "input": "Summarize the public sources on this topic",
    "data_scope": "public"
  },
  "response": {
    "attempt_id": "attempt:example-1",
    "status": "completed",
    "site": "chatgpt",
    "output_text": "Answer with source references...",
    "usage": null,
    "error": null,
    "artifact_ids": []
  }
}
~~~

`attempt_id`, `data_scope`, `usage` and `artifact_ids` above are
**proposed transport/Host metadata**. They are **not** fields of the current
`AskRequest` or `AskResponse`. The Host assigns a real immutable Artifact
ID only after importing and validating output bytes; a remote runner cannot
claim verified Artifact IDs by returning strings.

### Status and failure semantics

- `AskResponse.status = completed` means **the website answered**; it does
  **not** mean the Work passed citation checks or other acceptance criteria.
- `failed` carries a stable error class such as `rate_limited`,
  `signed_out`, `challenge`, `ui_drift` or `send_unknown`; the Host
  applies existing `failureOf` routing policy. Do not silently resend a
  prompt after an ambiguous `send_unknown`.
- `cancelled` is not success; on a remote link, channel closure cannot by
  itself prove the browser stopped. Durable start/stop receipts, status query
  and reconciliation belong to PROP-0008 and [ADR-0040](../decisions/ADR-0040-a-step-may-run-on-another-machine-over-ssh.md).
- `usage: null` means **unknown**. Do not report a website request as free
  or invent token counts, cost, remaining quota or reset time.
- Preserve provenance: Site, Account/Worker ref, model if observed, UI map
  revision, exact request, output text, captured links and failure evidence.
  Treat links and citations as claims needing independent checks.

## Data, safety and provider boundaries

Only use an Account and Site with the operator's authorization and in
accordance with applicable provider terms and limits. Neither headless
automation nor account switching should defeat challenges, lockouts or rate
limits. Browser credentials, cookies and account profiles stay on the
machine that runs that Account; they are not sent as prompt context,
Artifacts or through the remote control channel.

**Public web research is not automatically public-data-safe.** Check the
actual *prompt and input Artifacts*, not just the capability label.
Company datasets, unpublished analyses, personal information and restricted
source material must not be copied to external websites or a personal Mac
mini without explicit permission. A local worker on company premises may
still send data to an external provider; locality alone is not authorization.

## How to decide whether to extend this capability

**First:** measure usage and value of existing ChatGPT/Gemini Website Workers
against representative CLI Workers: verified outcomes per request, latency,
failure and retry rates, quota visibility, operator intervention, and actual
subscription restrictions. Do not assert separate quotas without observed
provider evidence.

**Second:** test portability with one *additional* Site, perhaps DeepSeek,
using a UI map and the existing `ask` path. Reject site-specific exceptions
that force changes to every Workflow. Confirm that the Site can reliably
distinguish answer completion, sign-out, limit reached and UI drift.

**Third:** when useful, exercise the same contract through the proposed
remote runner, with output hashes, durable receipts and no altered Work
approval or verification semantics. Compare total resource usage, not only
the server's freed RAM.

A change to provider compatibility, runtime status semantics, Account
ownership or security authority requires an explicit review and the relevant
ADR/code/test updates, not merely this proposal's merge.

## Questions for review

- Should Website Workers serve general `question.answer` in addition to
  per-Site `site.<id>` and measured `web.search` capabilities?
- Is the existing Responses-shaped `ask` interface sufficient, or is there
  a concrete consumer requiring a standards-conformant HTTP endpoint?
- Which evidence should be required for research, critique and synthesis
  before a Work can claim success?
- How do we observe quota sharing across CLI and Website without unsafe
  private endpoints or automated bypass of provider restrictions?
