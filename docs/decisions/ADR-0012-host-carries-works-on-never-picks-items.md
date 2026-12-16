---
id: ADR-0012
type: decision
status: superseded-in-part
date: 2026-11-14
summary: The Host carries admitted Works on and never picks an Item or creates a Work; picking, writing the Task and submitting is a caller's act (scheduled sessions included); Items stay in each repository (STATUS.md, one file per Item since ADR-0033) with derived state, and a database is reconsidered only on three stated triggers.
related: [architecture/host]
---

# The Host carries Works on and never picks an Item

Status: superseded in part. Decisions not listed here still stand; decisions 1
and 2 (the Host never picks, picking is a caller's act) are unchanged.

| Decision | Replaced or amended by |
|---|---|
| 3. Items stay in STATUS.md | where Items live: [ADR-0033](ADR-0033-items-are-schema-files.md), one `.system/items/<id>.yaml` per Item; Items are still written by reviewed changes and their state is still derived |
| 3. Items written by reviewed changes in each repository | replaced by [ADR-0049](ADR-0049-items-are-kept-as-artifacts-in-the-hosts-store.md): Items are `item@1` Artifacts in the Host's store, written by `item.new` and `item.update`; their state is still derived |

## Context

Milestone CM (PLAN.md) makes work continue across a
restart and across Items. ADR-0009 ([retired](../governance/retired.md)) is
superseded: System has no Goal engine, planner or dispatcher of its own.
Evidence: research Work `work:dcf503df-fd54-5cb8-b079-c098beae7c6e` (R1) and
synthesis `work:d9c19b94-ed21-5eb0-84ab-506dc2c8e9aa`.

## Decision

1. **The Host carries on, never picks.** After a restart the Host resumes
   admitted Works, including those that were only waiting (cm-1, cm-9). It
   never picks an Item and never creates a Work.
2. **Picking is a caller's act.** Choosing the next Item, writing its Task
   and submitting it belongs to a caller: an operator's session, an agent
   session, or a session started on a schedule (the night session).
3. **Items stay in STATUS.md.** Each repository's `STATUS.md` holds its
   Items, written through reviewed changes. Their state (todo, doing, done,
   Ready, Blocked) is derived from STATUS.md and the Host's records, never
   stored. Claims and Works are the Host's records.
4. **When to reconsider a database for Items:** only if dependencies must
   cross repositories, or STATUS.md passes about 100 lines in two projects,
   or merge conflicts on STATUS.md exceed one a week.

## Alternatives rejected

- **A resident dispatcher or planner in the Host:** a second brain, model
  cost while waiting, and it duplicates what caller sessions already do.
- **STATUS.json or a database:** no gain in determinism (state is already
  derived and claims are already atomic in the Host), loses review in pull
  requests, and makes two homes for intent.

## Consequences

Unattended progress needs a scheduled caller session, not a Host feature.
