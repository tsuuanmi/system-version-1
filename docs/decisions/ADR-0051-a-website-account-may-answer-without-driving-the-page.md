---
id: ADR-0051
type: decision
status: accepted
date: 2026-12-16
summary: "A website Account's answer may be read from the answer stream its own page already receives, passively, instead of from the rendered page; the prompt is still typed and sent through the UI; built inside `@system/runtime-web` behind `ask`, described in the Site's map, run first beside the page read on the same attempts; Gemini first. Amended the day it was accepted: a request of System's own (the first decision) would need the page to mint anti-abuse tokens, which the brief forbids. Porting gemini-app2api's app protocol and running it as a daemon are rejected. A shadow trial (2026-12-17) found Gemini's page aborts the stream once the answer is in, leaving Chrome no body to read passively, so the Gemini map has no stream section."
related: [ADR-0005, ADR-0026, ADR-0031, ADR-0044, RES-0060, RES-0064, RES-0065]
---

# A website Account may answer without driving the page

**Accepted 2026-12-16 by the operator; the shadow read was built, and turned off for Gemini after the trial of 2026-12-17.** The operator asked on 2026-12-16 to call Gemini "like an API"
the way gemini-app2api does, alongside the browser and not instead of it, built by System itself (in
`@system/runtime-web` or a package of its own) rather than by running gemini-app2api. Nothing of it was installed or
run. On 2026-12-16 the operator chose P1 below over P2 and P0 alone and accepted this record; the same day a passive
capture showed P1 needs page-made anti-abuse tokens, and the operator chose the amended decision below (a passive read
of the answer stream).

## Context

- **What the browser costs.** Study 0 ([RES-0065 §2.1](../research/RES-0065-api-versus-browser-research.md)) read 912
  stored research attempts: on a successful web attempt the stages other than `wait` take 16.2 s at p50 on Gemini and
  25.6 s on ChatGPT, 54% and 62% of the attempt on average; `wait` is about 12 s on both. The largest web failure class
  (28 of 63, "no output block") was mostly the page joining or hiding fence lines, and 26 of the 28 are fixed on
  `main`.
- **How gemini-app2api reaches Gemini** (commit `5839aea8`, read only, [RES-0064 §6](../research/RES-0064-hybrid-research-runtime-r0.md)):
  an OAuth sign-in with a desktop client identity the project embeds (`src/gateway/oauth-client-defaults.mjs`), asking
  for 18 scopes among them Drive, Calendar and `cloud-platform`; refresh tokens kept in its own files; gRPC over HTTP/2
  to a private Gemini app service, presenting an app version (`native-wire/robin-current.mjs`); quota failover across
  accounts on by default. Its own disclaimer says such use "may conflict with or violate Google's Terms of Service".
- **What System already has.** `ask` is the one request to a Site, in the shape of OpenAI's Responses API, with one set
  of error codes ([ADR-0026](ADR-0026-website-workers-are-a-ui-map-and-a-tab.md) decision 4). A Site is a UI map file
  and no Site is named in code (decisions 1-3). Each Account has one Chrome on its own profile, kept up for
  `keepChromeSeconds` between attempts (decision 6). ADR-0026 did not build an HTTP server in front of `ask`, because it
  would be "a second way into an Account beside the Host's slots and health".
- **A rule this changes on purpose.** The engine's network observation is passive: it "watches what the page itself
  requests and never sends requests of its own" (`packages/runtime-web/src/driver/ui-ops/network.ts:2-4`, ported from
  System 1; the design document it cites is not in this repository).
- **What the brief forbids:** extracting browser cookies, bypassing a provider's restrictions, and rotating accounts to
  evade quotas. Decision 2 of [RES-0064](../research/RES-0064-hybrid-research-runtime-r0.md) keeps credentials where
  current Accounts keep them. The operator settled on 2026-12-15 that System does not run another tool's daemon beside
  the Host ([RES-0060](../research/RES-0060-package-and-protocol-conformance.md), reuse ledger).

## Options

| Option | What it is | Credential | Authority | Verdict |
|---|---|---|---|---|
| P0 Warm page | keep Chrome and a signed-in page up between attempts (`keepChromeSeconds` exists) | the Account's profile | unchanged | do anyway; measure first how many attempts already find Chrome running |
| **P1 In-page request** | `ask` sends the turn as the web app's own request, issued from the Account's open page, and reads the streamed answer | the Account's profile; nothing leaves the browser | unchanged: what the signed-in page can already do | **proposed** |
| P2 App-protocol port | copy gemini-app2api's mechanism (its OAuth client, the app's gRPC protocol) into runtime-web or a package | a new refresh token beside the profile | 18 scopes including Drive, Calendar, `cloud-platform` | rejected |
| P3 Run gemini-app2api | the daemon beside the Host, called over its OpenAI-compatible endpoint | its own token files | as P2 | rejected by the operator (2026-12-16) and by RES-0060 |

P2 is rejected because it presents System as Google's app with another party's OAuth client (the provider bypass the
brief forbids), expands an Account's authority far beyond answering a question (AGENTS.md: no Worker silently
expands authority), and adds a second credential store against decision 2. A package of its own for P1 is rejected
too: the Account, its session, slots, health, evidence and failure mapping are `runtime-web`'s, and a second package
would hold a second copy of them (RES-0064 verdict: no new package).

## Decision as first accepted (superseded the same day by the amended decision)

1. **Inside `ask`, beside the UI turn.** A Site's map may describe a request path in a new optional section (its
   endpoint, request template and the positions it reads the answer, sources and model from). No Site is named in code.
   An Account opts in per Account; without it nothing changes. The rule that the engine never sends requests of its
   own (`network.ts:2-4`) is changed for this path only, in the same change.
2. **Same Account, same browser.** The request is made by the page the Account's Chrome already has open, so the
   session never leaves the browser and no credential is copied or stored. The compose lock, slots, health and
   `maxConcurrentAttempts` hold as for a UI turn.
3. **The UI turn stays.** A turn the request path cannot carry (an attachment, a mode it does not describe, such as
   Deep Research) is sent through the UI. If the request is refused before any answer starts, the same attempt sends
   it through the UI. Once an answer has started, a broken stream ends the attempt as `send_unknown` and is never sent
   again ([ADR-0031](ADR-0031-a-web-site-failure-is-outside-a-stale-ui-map-is-process.md)).
4. **A request that no longer matches the map is `ui_drift`**: a Process failure of kind `process` (ADR-0031
   decision 3), found by the same Site check and repaired by the same map procedure (ADR-0026 decision 8).
5. **The record says which path answered.** A new key in `web-evidence@1` takes two releases: one that reads it, then
   one that writes it (AGENTS.md). So does the new map section.
6. **Gemini first, after a trial.** The first map with a request path is Gemini's. Before any real Work uses it, a
   paired trial runs Study 1's quick class (RES-0065 §5) on the same questions through both paths, on a test Google
   account kept apart from the Accounts in use. The trial stops at the first lock, sign-out or unknown send. The
   operator sets the thresholds before it runs.

## Consequences

- (First decision, superseded.) A quick Gemini attempt could drop from about 30 s to about 18-20 s: the stages the request replaces (`mode`,
  `observe`, `model`, `insert`, `send`, `read`) take about 11.8 s at p50, while `launch`, `open` and `auth` (about
  3.8 s) still run (read-only analysis on the Host, 2026-12-16). Reading the answer as text also
  removes the page's fence rendering, the cause of most past "no output block" failures.
- The request format is private and undocumented. It can change without notice, like the page itself, and it is read
  by position rather than by name.
- Automated use of the web app is already how W works, so P1 adds no new class of use. A provider may still treat
  requests that skip the page differently from typed ones; ADR-0044 decision 9 (a locked Account ends that provider's
  channel) applies, to both paths of that Account.
- Not decided here: whether ChatGPT gets a request path (Study 0 shows a larger overhead there), and the thresholds.

## Finding after acceptance (2026-12-16)

One harmless prompt was sent once on an idle Gemini Account, in a temporary chat, through the existing UI procedures.
The page's own traffic was observed passively, with the operator's written consent. Nothing else was sent, and no
cookie or token was copied. Only shapes were kept, all values redacted.

- The prompt does not go to the web app's own page origin. The page opens a WebChannel session to a separate Google
  API host and sends base64 protobuf over it. The answer comes back on a long-poll stream as length-framed chunks.
  The whole Markdown answer, fences intact, sat in one chunk about 8 s before the UI `read` stage ended.
- Each session carries an `Authorization` value, a server token (about 1.3 KB) and an anti-abuse token (about 1.8 KB),
  none of which appears in an earlier response. The page's JavaScript makes them.
- So decision 1 cannot be carried out as written. A request of System's own would need the page's code to mint an
  anti-abuse token for it, which is the provider-restriction bypass the brief forbids. Reading the stream the page
  already receives needs no request and keeps the rule of `network.ts:2-4`.
- The operator chose (2026-12-16) to amend the decision to a passive read of the answer stream, the prompt still sent
  through the UI, over stopping the path or keeping the record.

## Decision as amended (2026-12-16)

1. **The answer may come from the page's own stream.** A Site's map may describe, in a new optional section, the
   response of the page that carries the answer (a URL pattern, like the map's `network` patterns), its framing and
   decoding, and where the answer's Markdown, the conversation id, the served model and its sources sit. No Site is
   named in code. An Account opts in; without it nothing changes.
2. **Passive only.** The engine listens to responses the page receives; it sends no request of its own, makes or reads
   no token, and copies no cookie. The rule of `network.ts:2-4` stands. The prompt is composed and sent through the UI
   as today, so the compose lock, `send_unknown` and every rule about a send are unchanged.
3. **The page read stays.** When the stream is not seen, does not decode by the map, or ends without a whole answer,
   the attempt reads the page as today: it is the same turn, so nothing is sent again.
4. **Shadow first.** Until the operator switches an Account over, the stream is decoded beside the page read on the
   same attempts and both are recorded with whether they match; the page read stays the answer. This needs no extra
   prompt. The operator switches an Account once the match rate meets a threshold they set.
5. **A stream that stops decoding is `ui_drift`** when the page read fails too (ADR-0031 decision 3); when only the
   stream fails, the attempt goes on from the page and the evidence records the drift.
6. **The record says where the answer came from.** A new key in `web-evidence@1` and the new map section each take
   two releases: one that reads them, then one that writes them (AGENTS.md).
7. **Gemini first.** ChatGPT's stream is not looked at yet.

What it gives, measured on one capture and Study 0: the answer is taken when the stream ends (about 8 s before the
UI `read` stage ended in the capture), the `read` stage (1.9 s at p50) goes, the answer's fences arrive as the model
wrote them (the class behind 19 of the 28 past "no output block" failures cannot occur), and the served model may be
read rather than inferred. `mode`, `observe`, `model`, `insert` and `send` still run, so a quick Gemini attempt does
not halve: the gain per attempt is a few seconds, to be measured in shadow mode.

## Shadow trial (2026-12-17)

With the operator's written go, 15 research Works ran one at a time on Gemini Accounts System chose (17 attempts,
no web failure, no limit met). The stream was seen on 17 attempts and decoded on 1, which did not match the page read.
On the other 16 Chrome had no body to give (`Network.getResponseBody`: no data, or a cut frame on a long-poll that ran
out by itself). The cause, reproduced on a local page without Gemini: a page that aborts a response it is still
streaming leaves Chrome no body, and Gemini's page aborts the long-poll once the answer is in. The capture above read it
only because that long-poll ended normally. The Chrome in use offers no other passive read (no
`Network.streamResourceContent`); intercepting the response or hooking the page's script is not passive (decision 2).
At best the stream would have saved the `read` stage, about 2.8 s at p50 of a 30 s attempt.

So the Gemini map has no `stream` section (the operator's choice of 2026-12-17); the reader and its tests stay, for a
map that can use them. Reopen when the browser offers a passive read of a streamed body, or a Site's page lets its
answer response end normally.

## Not verified

- That the Gemini web app's request can be made from its own page and streamed back in the form described above.
  Nothing was sent.
- How often `launch` already finds Chrome running (`keepChromeSeconds`), which bounds what P0 adds.
