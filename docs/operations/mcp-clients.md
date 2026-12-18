---
type: operations
status: active
reviewed: 2026-12-10
summary: Measured MCP client behavior and how to reopen a Work and read its evidence.
related: [ADR-0039, ADR-0054]
decided-by: [ADR-0035, ADR-0036, ADR-0037, ADR-0045]
covers: [packages/mcp/src/mcp.ts, scripts/mcp-client-probe.mjs]
---

# MCP clients

Part of the [runbook](README.md). Check `system mcp` by client **and session kind**.
For historical observations, see
([ADR-0035](../decisions/ADR-0035-system-mcp-replaces-itself-and-serves-no-resource-subscriptions.md),
[ADR-0036](../decisions/ADR-0036-an-approval-may-come-through-system-mcp.md),
[ADR-0037](../decisions/ADR-0037-a-submitted-work-is-an-mcp-task.md)).

| Client | Version | Session kind | Offers Tasks on `tools/call` | Declares elicitation (form / url) | Answers a form elicitation in a plain `tools/call` | Shows the `requiresUserInteraction` prompt | Date | How measured |
|---|---|---|---|---|---|---|---|---|
| Claude Code | 2.1.337 | interactive terminal, trusted checkout | yes | not measured | not measured | not measured | 2026-12-10 | `scripts/mcp-client-probe.mjs` (ADR-0035) |
| Claude Code | 2.1.337 | `claude -p` | no (`server/discover` offers it) | not measured | not measured | no: denied with nobody to answer (documented) | 2026-12-10 | `scripts/mcp-client-probe.mjs` (ADR-0035); ADR-0036 for the prompt, from the documentation |
| Claude Code | 2.1.336 | desktop app session (bridge) | no: `work_submit` returned the Work record | not measured | not measured | yes: Deny and Allow once, in `auto` mode | 2026-12-10 | `work_submit` with `run: false` (ADR-0035); `approval.decide` by hand (ADR-0036) |
| Claude Code | 2.1.341 | interactive `--remote-control` in tmux | yes: `work_submit` became a background task | not measured | not measured | not measured | 2026-12-10 | `work_submit` by hand (ADR-0035) |
| Claude Code | 2.1.341 | interactive terminal, trusted checkout, `auto` mode | yes | yes / yes | yes: the form was shown and the answer came back (`accept`, `{confirm: true}`; later `{decision: approve, confirm: true}`), keys sent by a session through tmux | not measured | 2026-12-10 | `scripts/mcp-client-probe.mjs` (ADR-0039) |
| Claude Code | 2.1.341 | `claude -p` | no (`server/discover` offers it) | yes / yes | no: answered `cancel` with nobody to ask | not measured | 2026-12-10 | `scripts/mcp-client-probe.mjs` (ADR-0039) |
| Claude Code | 2.1.341 | interactive `--remote-control`, the form answered at the session's own terminal | yes | yes / yes | yes, at the terminal: the operator picked a string enum (`decision: approve`) unaided and a boolean once shown its key (see below) | yes: Allow, answered from the Claude desktop app and the phone app (`approval.decide`, `release.approve`; the operator, 2026-12-10) | 2026-12-10 | `scripts/mcp-client-probe.mjs` (ADR-0039); `release.approve` by hand |
| Claude Code | 2.1.336 | a `claude remote-control` server-mode session, followed from the Claude desktop app | no (`server/discover` offers it) | yes / yes | no: the app showed only the running call, no form; the call stayed at its first round with no retry | not measured | 2026-12-10 | `scripts/mcp-client-probe.mjs` (ADR-0039) |
| Claude Code | 2.1.341 | interactive `--remote-control`, followed from the Claude desktop app | yes | yes / yes | no: the app showed the running call and a notice "Waiting for you on your computer", no form; no retry came | not measured | 2026-12-10 | `scripts/mcp-client-probe.mjs` (ADR-0039) |

**A declared form may never appear.** Both desktop-followed sessions declare
`elicitation.form` with the terminal's `clientInfo.name`, yet wait for terminal
input. Claude Code documents Tasks from 2.1.304, enabled per session kind.
Other clients may ignore `anthropic/requiresUserInteraction` (ADR-0036).

Terminal `probe_confirm` (2.1.341, 2026-12-10):

- Required enum: `not set` blocks Accept. → opens options, Space selects (3/3 unaided).
- Boolean: Space toggles `No`/`Yes`; the hint only appears on focus. The operator
  left a required field `not set` twice (rejected) and accepted the default three
  times before setting `{decision: approve, confirm: true}`.
- `accept` returns all values, including defaults.

**Prompt policy (ADR-0045):** `approval: { confirm: false }` in the profile's
`work` plugin disables prompts for `approval.decide`, `work.verifyAgain` and
`release.approve`. Remove the key or set `true` to restore them. Restart the Host
after either change. `workers.recheck` and `workers.loginRemote` always prompt.

## Reopen a Work and follow its evidence

Reconnect installed `system mcp` (stdio) to the **same Host**. Use the Work ID,
not a transcript or new submission. With only an Item ID, resolve the repository's
Item via `items.show` or its resource, then find matching Works with `work.list`.
The resource doesn't list Works. If ambiguous, compare pinned records or ask for the ID.

1. **Find the blocker.** Call `work.show({ workId })` or read `system://work/<id>`
   (URI-encode the ID). Check durable state, latest terminal event and `awaiting`
   step; `live` is observational. Approval holds need the Operator; inconclusive
   Verdicts need evidence review. Report unknown actors or reasons explicitly.
   Read failure isn't Work failure.
2. **Check the event tail.** Use `work.events` with the same ID and sequence
   cursor. Where [draft paging](../decisions/ADR-0054-mcp-can-page-complete-work-events.md)
   is available, request `page: true` and follow `after: nextAfter` while `hasMore`,
   even on terminal status. Otherwise consult the full local CLI record, never
   infer a cursor from truncated text. Refresh `work.show` if the tail changed.
   Terminal events before reopening are historical.
3. **Verify the output.** Read `state.results` or the producing step's `outputs`
   for held Work. Find that verification step's `verified` event after the last
   `reopened` naming it directly or in `reset`. No match means no current Verdict;
   earlier ones don't count even with identical subject and criteria. Read the
   exact `verdictId` with `artifact.show({ id })`. Confirm subject, criteria,
   verifier and outcome. If truncated, use `system artifact show <id>` on the
   same authorized Host. Report missing or unreadable references. Neither raw
   logs nor blobs are required.

**Read access isn't approval authority.** SDK Tools/Resources above are reads.
Optional MCP Tasks reuse the Work ID, not a second queue. Before writes, check
current tools, Host policy, socket and human confirmation route. Self-reported
names, discovery and ignorable prompts cannot authorize arbitrary SDK clients
for Account or Operator actions. ADR-0039 confirmation isn't implemented yet.

**Handoff:** share repository, Work ID, observed sequence and known subject
and Verdict IDs. Recheck against current state. This pointer grants no access.

### Claude Project handoff pilot (not yet measured)

Use synthetic or redacted records on an authorized fixture Host. Start a
fresh thread with just repository and Work ID. Check `work.show`, comparing
Resource ID and status if available. Use Tools otherwise. If neither reaches
the same Host, record **not connected**; do not expose a new transport.

The table doesn't establish cloud support. [Claude Project threads](https://code.claude.com/docs/en/claude-projects#what-threads-pick-up-from-your-repositories)
don't inherit local MCP servers or load repository `.mcp.json`.

| Fixture | Correct readback and next action |
| --- | --- |
| Operator approval | Identify the held step, operator and evidence. Don't submit or approve. |
| Inconclusive check | Identify held step, Verdict and subject or missing evidence. Review, don't blanket-approve. |
| Reopened after a pass | Find current output and Verdict or report none. Unchanged inputs don't revive the pass. |

Target **30 seconds per case** from first loaded view to Work ID, blocker,
evidence or unknown, and safe next action. This measures human triage, not
protocol timeout or cloud guarantees. Record connection time separately,
release, client/version, thread kind, errors and surface. No mutations or raw
transcripts, logs, credentials or private payloads.

## Accounts and Machines

CLI and SDK MCP should share authority and results. Initialization, socket
handshakes, credential entry and release switching remain outside ordinary tools.

| Intent | Current surface | Boundary |
| --- | --- | --- |
| Inspect an Account | `workers.list`, `credentials.status` | Status, unknown and quota where available; never the credential. A quota read may refresh the provider's reading. |
| Confirm an Account recheck or start remote browser sign-in | Policy-gated `workers.recheck` / `workers.loginRemote`, then `workers.loginWait` | Human confirmation as configured and an authorized client/Operator socket. The human enters sign-in data in the viewer, not in the MCP conversation. |
| Import a cookie, move the profile or store a credential | Existing Operator administration | Not an ordinary MCP setting or file transfer; a browser profile is a credential. |
| See or pair controlling devices | No System device roster or pairing flow | A caller device is not the execution Host or a configured remote Web Machine. Reconnecting the client is not moving a Work or opening remote shell access. |

**Proposed, not shipped:** compare [Orca](https://orca.dev/docs/remote-servers)
and [T3 Code](https://t3.codes/docs/remote-access). Validate a read-only Machine
inventory before enrollment or revocation. Show unknown for unprobed state;
inventory grants no access. Remote control and secrets need separate permission
and transport review. [MCP SDK elicitation](https://ts.sdk.modelcontextprotocol.io/v2/servers/elicitation)
keeps sign-in URL data outside MCP.

## Measuring a row

Run [the probe](../../scripts/mcp-client-probe.mjs) with
`claude mcp add client-probe -- node scripts/mcp-client-probe.mjs --log /tmp/client-probe.jsonl`
or `claude --strict-mcp-config --mcp-config <file>` for one session only.
Call `probe` then `probe_confirm`. Each log line identifies client and protocol versions.

- Tasks: inspect `tasks` on `tools/call` and `server/discover` separately.
- Declaration: inspect `elicitation.form` and `elicitation.url`.
- Response: the second `probe_confirm` line's `inputResponse` holds `action`
  (accept, decline, cancel) and content. No second line means no answer.

Add a row when a client or version is measured; "not measured" is not "no".
