---
id: ADR-0054
type: decision
status: proposed
date: 2026-12-18
summary: "Add opt-in complete-event pages to the existing MCP work.events presentation, while leaving the Host query and unpaged callers unchanged."
evidence: [RES-0067]
related: [ADR-0034, ADR-0035]
---

# MCP can page complete Work events

A caller following a Work by sequence can outlive its session. When the unread history exceeds the
MCP result budget, unpaged `work.events` returns cut text and no structured events. A machine reader
has no reliable last complete sequence to continue from. Work events themselves stay append-only and
owned by the Host.

## Proposed decision

Add an opt-in page to the existing MCP tool. The [package contract](../../packages/mcp/README.md#result-bounds)
defines its response fields and oversize fallback. Keep the Host operation, Work ledger, MCP protocol
version and legacy request behavior. The Host and CLI can still read the entire Work. The MCP adapter
may split its presentation but never omit an unread event or return a fragment as a complete event.

The [T3 Code comparison](../research/RES-0067-t3-code-portability-map.md) (T03 and T18) favors explicit
continuation over truncated JSON. Its wire projection can shorten event bodies, and its PR conversation
pager allows an oversized first row under its character-based budget. Neither preserves this Work
contract. Use the existing Work sequence rather than fresh page state, an offset or a copied helper.
Changing the Host query could reduce its payload only with additional contract and compatibility work;
this proposal is limited to making MCP responses consumable.
