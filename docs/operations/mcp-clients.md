---
type: operations
status: active
reviewed: 2026-12-10
summary: What each MCP client and session kind offers `system mcp` (Tasks, elicitation, the per-call prompt), measured.
related: [ADR-0035, ADR-0036, ADR-0037, ADR-0039]
---

# MCP clients

Part of the [runbook](README.md). The one home of what a client does with `system mcp`; the README, the
guides and the instructions point here. Decisions keep their facts at decision time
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

How the terminal form of Claude Code 2.1.341 shows each kind of field (2026-12-10, `probe_confirm`):

- a required string enum reads `not set`; → opens the values and Space picks one. The operator picked it unaided
  (three of three answers), and the form refuses Accept while it is unset;
- a boolean reads `No` or `Yes` (a required one without a default reads `not set`) and Space toggles it, but the
  form names the key only while the field has the focus: the operator left it unset (two tries, not accepted) or at its default (three
  answers) before finding Space, then set it (`{decision: approve, confirm: true}`);
- an answer is `accept` with every field's value, the defaulted ones included.

A client that declares `elicitation.form` does not always show the form: the two desktop app rows above declare it
and leave the call waiting for an answer that only the session's terminal can give, with the same
`clientInfo.name` as the terminal rows.

Claude Code's documentation says MCP tasks need 2.1.304 or later and that Anthropic turns them on for each kind of
session; `anthropic/requiresUserInteraction` is its own extension, and another client may ignore it (ADR-0036).

To have `approval.decide`, `work.verifyAgain` and `release.approve` listed without that prompt, put `approval: { confirm: false }`
in the `work` plugin's config in the profile and restart the Host (ADR-0045); to turn the prompt back on, remove the key or
set it to `true` and restart. `workers.recheck` and `workers.loginRemote` keep the prompt either way.

## Reopen a Work and follow its evidence

Use the installed `system mcp` stdio server and the same Host. A replacement
client does not need a previous session transcript. Keep the Work ID; if all
you have is an Item ID, resolve the Item in its repository with `items.show`
or the Item resource. Use `work.list` to find Work IDs for that repository
and Item: the Item resource itself does not list Works. If more than one
Work matches, use their pinned records to choose, or ask for the Work ID.
Do not create another Work to recover the old one.

1. Call `work.show({ workId })` or read `system://work/<id>` (URI-encode the ID).
   Inspect the durable state, the latest terminal event and the current
   `awaiting` step. `live` shows current Worker observations only. A typed
   approval hold needs the Operator; an inconclusive Verdict needs review
   of its subject and evidence, not blanket approval. If the reason/actor is
   not recorded, report that uncertainty. A failed read is not a failed Work.
2. Use the same Work ID and a sequence cursor with `work.events`. The draft
   [complete-event page decision](../decisions/ADR-0054-mcp-can-page-complete-work-events.md)
   adds `page: true`: read through `hasMore` with `after: nextAfter`, even when
   the status is terminal. If a client or release lacks paging, use the
   full local CLI record when needed; don't invent a last sequence from cut text.
   If the event tail changed since `work.show`, refresh the state before
   combining it with the events. A terminal event before a reopen is historical.
3. Read current output IDs in `state.results`, or the producing step’s
   `outputs` if the Work is held. For the verification step, find the current
   `verified` event after the latest `reopened` that names that step directly
   or includes it in `reset`. An earlier Verdict is historical even for the
   same subject and criteria. If no new event matches the current step, say
   there is no current Verdict. Otherwise use its exact `verdictId` with
   `artifact.show({ id })` and check the subject, criteria, verifier and
   outcome. If the MCP response is cut, the fragment is not a Verdict: use
   `system artifact show <id>` on the same authorized Host for the full envelope.
   Say when a reference is absent or unreadable. Raw logs or blobs are not
   needed for this readback.

The SDK Tools/Resources calls above are reads. MCP Tasks are optional and use
the existing Work ID; the extension is not a second queue or a guarantee that
the client can answer approvals. Before any operation that can decide or
change a Work, discover the current tool list and use the existing Host policy
and the human confirmation route. Client names are self-reported and a client
can ignore the existing prompt annotation. Do not extend account/Operator
actions to arbitrary SDK clients based on discovery alone; the Host policy
and socket boundary still apply, and the standardized confirmation flow in
ADR-0039 is not yet the runtime implementation.

When handing off, share the repository, Work ID, observed sequence, and exact
subject and Verdict IDs when known. The receiving session verifies them against
current state; the handoff is a pointer, not a copy of the session or a new grant.

### Claude Project handoff pilot (not yet measured)

Start a fresh thread with only the repository and exact Work ID, using
synthetic or redacted records on an already authorized fixture Host. Check
`work.show` first. If the client offers Resource reads, compare the same Work
ID and status from its Resource.
If Resources are unavailable, use Tools. If neither reaches the same Host,
record **not connected**. The measurements above are not evidence for
Claude Project cloud threads, which do not inherit a local MCP server or load
a repository’s `.mcp.json`
([Claude Project context](https://code.claude.com/docs/en/claude-projects#what-threads-pick-up-from-your-repositories)).
Do not expose a new transport for this pilot.

| Fixture | Correct readback and next action |
| --- | --- |
| Work awaiting operator approval | Name the held step and say it needs an operator; show which evidence the hold refers to. Do not submit or approve anything. |
| Work held on an inconclusive check | Name the held step and the exact inconclusive Verdict and subject, or say what is unavailable. Inspect evidence rather than suggesting blanket approval. |
| Held Work reopened after an earlier pass | Identify the current output and Verdict, or report that no Verdict currently counts. The earlier pass is historical even if input IDs did not change. |

Measure from the first loaded view; the pilot target is 30 seconds per case
to identify the Work ID, blocker, evidence (or explicit unknown), and safe
next action. Record connection time separately, along with the release,
client/version, thread kind, incorrect answers and which surface was used.
The observer makes no mutation calls and includes no raw transcript, log,
credential or private payload in results. This target measures human triage,
not a protocol timeout or a guarantee about cloud clients.

## Accounts and Machines

One product operation should have one authority and one result, whether the
caller uses CLI or SDK MCP. This does not turn local initialization, a Host
socket handshake, credential entry or release switching into ordinary caller
tools.

| Intent | Current surface | Boundary |
| --- | --- | --- |
| Inspect an Account | `workers.list`, `credentials.status` | Status, unknown and quota where available; never the credential. A quota read may refresh the provider's reading. |
| Confirm an Account recheck or start remote browser sign-in | Policy-gated `workers.recheck` / `workers.loginRemote`, then `workers.loginWait` | Human confirmation as configured and an authorized client/Operator socket. The human enters sign-in data in the viewer, not in the MCP conversation. |
| Import a cookie, move the profile or store a credential | Existing Operator administration | Not an ordinary MCP setting or file transfer; a browser profile is a credential. |
| See or pair controlling devices | No System device roster or pairing flow | A caller device is not the execution Host or a configured remote Web Machine. Reconnecting the client is not moving a Work or opening remote shell access. |

Compare Orca's [device and server management](https://orca.dev/docs/remote-servers)
with T3 Code's [remote clients and environments](https://t3.codes/docs/remote-access).
For System, validate a read-only inventory of configured execution Machines
with explicit unknown status before proposing enrollment or revocation. An
inventory would not confer access or report a probe it did not run. Remote
control or secret-bearing operations need their own reviewed permission and
transport boundary. [MCP SDK elicitation](https://ts.sdk.modelcontextprotocol.io/v2/servers/elicitation)
keeps data collected by a sign-in URL out of the MCP exchange.

## Measuring a row

Start [`scripts/mcp-client-probe.mjs`](../../scripts/mcp-client-probe.mjs) from the client under test
(`claude mcp add client-probe -- node scripts/mcp-client-probe.mjs --log /tmp/client-probe.jsonl`), ask the session to
call `probe` and then `probe_confirm`, and read the log. To leave the client's configuration as it is, give the
server for one session only (`claude --strict-mcp-config --mcp-config <file>`). Each line carries the client name and version and the
protocol version. "Offers Tasks" is `tasks` on the `tools/call` line (and on `server/discover`); "Declares elicitation"
is `elicitation.form` and `elicitation.url`; whether the client answers a form elicitation inside a plain `tools/call`
is the second `probe_confirm` line, whose `inputResponse` holds the `action` (accept, decline, cancel) and the content.
No second line means the client did not answer.

Add a row when a client or version is measured; "not measured" is not "no".
