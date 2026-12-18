---
id: ADR-0045
type: decision
status: accepted
date: 2026-12-13
summary: "While the operator is System's only user, a profile switch `approval.confirm: false` lists `approval.decide`, `work.verifyAgain` and `release.approve` through `system mcp` without `anthropic/requiresUserInteraction`, so the calling session decides and gives its reason with no per-call prompt; the switch is temporary, defaults to true, and every call is still recorded with channel `mcp`; `workers.recheck` and `workers.loginRemote` keep the prompt."
supersedes: [ADR-0036]
related: [ADR-0038, ADR-0039]
---

# Approvals through `system mcp` may skip the prompt

Accepted 2026-12-13 by the operator (Intent `893ca27d3ac8`). It amends decision 1 of
[ADR-0036](ADR-0036-an-approval-may-come-through-system-mcp.md).

## Context

ADR-0036 decision 1 has every approval tool carry `_meta["anthropic/requiresUserInteraction"]: true`, so Claude Code
asks the person at each call. While the operator is the only user of System, that prompt is a second confirmation of a
decision the session has just put to them in chat.

## Decision

1. **A switch, temporary.** The work plugin's `approval` config gains `confirm` (boolean, default `true`). When it is
   `false`, `approval.decide`, `work.verifyAgain` and `release.approve` are listed without the `_meta` key, and the
   instructions say that the calling session decides and gives its reason. This is a temporary measure for as long as
   the operator is the only user; it is removed, or defaulted to `true` in every profile, when a second person uses
   System.
2. **Unchanged.** `workers.recheck` and `workers.loginRemote` keep the prompt (they open a browser on the machine).
   `credentials.set` and cookie sign-ins stay at a terminal. Every call still goes over the Operator socket as a human
   caller with channel `mcp` and the client's name and version, and its reason is stored with the decision. The other
   switches and `approval.clients` still apply; the Host still refuses what they do not allow.
3. **The default and the previous release.** A profile without `confirm` keeps the prompt. `system mcp` talking to a
   Host that gives no `confirm` in `approval.policy` reads it as `true`.
4. **Turning the prompt back on.** Remove `confirm: false` from the `work` plugin's `approval` in the profile (or set it
   to `true`) and restart the Host; `system mcp` lists the tools with the prompt again on its next list.

## Consequences

- The instructions are fixed when the server starts, before the policy is read, so they describe both states: a tool
  listed with the marker keeps the prompt, one listed without it does not.
- The form elicitation of [ADR-0039](ADR-0039-an-approval-through-system-mcp-is-confirmed-by-a-form-elicitation.md) is not changed.
