---
id: RES-0062
type: research
status: active
date: 2026-12-16
summary: "Implementation readiness of ADR-0049 (Items as item@1 Artifacts in the Host's store): who may write an Item and what that lets them run, the provenance and storage gaps (no compare-and-set on update, no per-repository migration marker), migration and rollback cases, the operator decision the authority gate needs, and the smallest slices; ADR-0049 is accepted and not implemented."
related: [ADR-0008, ADR-0012, ADR-0016, ADR-0020, ADR-0033, ADR-0039, ADR-0041, ADR-0045, ADR-0049]
---

# ADR-0049 implementation readiness: authority, provenance, migration

**Research as of 2026-12-16, `origin/dev` at `c9a52c9a`; evidence for a decision, not the decision.** ADR-0049 is
accepted and **not implemented**: Items are still `.system/items/<id>.yaml` committed to the repository. Nothing here
changes it or runs a migration. The first Work for Item i-223 (`work:7be2b160-2b85-573e-a906-3a5354dd324e`) was
cancelled during its implement step, before any change existed, so that this review comes first: the bundled
`develop` Workflow merges into `dev` on its own once its checks pass (`packages/workflows/integrate.yaml`, step
`publish`, ADR-0008), so a Work cannot be held before merging unless a check or a gate path holds it.

## C1. Who may write an Item, and what that lets them run

### Evidence

| Question | Today (Items in git) | With ADR-0049 as accepted | Source |
|---|---|---|---|
| Who may call `item.new` / `item.update` | any caller on the caller socket: an operator's session, an agent session through `system mcp`, the Scheduled session | the same | `packages/host-protocol/src/operations.ts` rows `item.new`, `item.update`: `authority: 'caller'` |
| Can a Worker write an Item | not through the Host (the caller socket is `$DSH_HOME/system/host.sock`, hidden by the Sandbox, ADR-0016); **yes through its change**: a develop Work's diff may add or edit `.system/items/`, and `publish` merges it with no approval (no `gates:` in `.system/repository.yaml`) | no: the store is out of the Worker's reach and a diff under `.system/items/` is ignored once migrated | `packages/host-protocol/src/socket.ts`, `.system/repository.yaml` |
| When does a written Item become Ready | when it is on `origin/dev`: a push with the operator's git credentials, or a merged Work | at once | `packages/work/src/gate.ts` `readItemFiles` |
| Who pushes Items to `dev` in practice | sessions with the operator's credentials; on 2026-12-16 a Remote Control session pushed i-223 and i-224 directly (`c9a52c9a`, no pull request) | nobody | `git log origin/dev -- .system/items` |
| Does writing an Item add execution authority | no: a caller can already run any Task with `task.new` (no Item) and `work.submit` | no | `operations.ts` rows `task.new`, `work.submit`: `authority: 'caller'` |
| Does anything run a Ready Item with nobody present | a Pass of the Scheduled session takes every Ready, unblocked Item | the same, but an Item can now reach it with no push | `packages/schedule/src/candidates.ts` `parseStatusItems` |
| What proves the operator agreed | a commit message such as "(operator approved …)", written by whichever session commits; a pull request when one is used | the Artifact's `producer`, which is the caller's self-declared `operatorId` | `packages/host-protocol/src/index.ts` `host.hello` (`caller: { type, operatorId }` is the client's own claim) |
| Which fields can widen what a Work does | `workflow` (which Workflow and its effects), `branch`, `runtimes`, `tier`, `files`, `tests`, `after`, `released` | the same | `packages/work/src/item.ts` |
| What checks those fields | schema, Anchors at the tip, `branch` must be `m/<name>`, the Workflow must exist; nothing checks **who** changed them | the same | `gate.ts`, `index.ts` `writeItem` |

### Findings

1. **No new execution authority.** A caller that can write an Item can already submit any Task as a Work. Items are
   not the boundary for what runs; the Workflow's checks, gate paths and Approvals are.
2. **The real difference is unattended execution.** Today an Item written by an agent session runs unattended only
   after someone pushes it (in practice, the same session, as `c9a52c9a` shows). With ADR-0049 an Item written by any
   caller is a candidate for the next Pass with no push and no record a person reviewed.
3. **Producer metadata is not consent.** `operatorId` and `settledByOperator` are what the client says. Neither the
   current commit message nor the future Artifact producer proves that the operator saw a given Item version.
4. **Scope can change silently.** `item.update` replaces an Item with no expected-version check. A Work keeps the
   version its Task pinned (the Task's `item@1` Artifact), but the next Task or Pass uses the new one.
5. **ADR-0049 states no trust boundary for writes.** Its "What is lost" table drops pull-request review and names
   `plan`'s verified output as the substitute; it does not say who may make an Item eligible for an unattended Pass.
   That is an operator decision, not an implementation detail.

### The decision it needs (operator)

Should an Item written without a person present be eligible for an unattended Pass? Three answers, smallest first:

- **G0, no gate (as accepted).** Any caller's Item is Ready at once, for a Pass too. Same trust as today's practice of
  sessions pushing Items to `dev`; loses the push as a speed bump.
- **G1, a Pass needs a confirmed version (recommended).** `status` and `task.new` treat every Item as today, but a Pass
  of the Scheduled session takes an Item only when its current `item@1` Artifact has a `confirmation@1`
  (`artifact.confirm`, an existing operation and record). An `item.update` makes a new Artifact, so a changed scope
  needs a new confirmation. Honest limit: `artifact.confirm` is a caller operation, so it records that a session says
  the operator confirmed; it is the same strength as today's "(operator approved)" commit message, not proof.
- **G2, a Pass needs a human confirmation.** As G1, but the confirmation must come from a human on the operator socket
  or through an MCP form elicitation (ADR-0039), like `approval.decide`; with ADR-0045's `approval.confirm: false` it
  would again be the session's word. This needs a new operator-authority operation, so a new ADR.

No answer changes what an interactive caller may do; each only decides what a Pass picks up alone.

## C2. Storage and provenance

| Property | Holds? | Evidence or gap |
|---|---|---|
| A version is immutable | yes | `item@1` is a registered inline kind (`index.ts` `artifacts.registerKind({ ...ITEM_KIND, content: itemSchema })`); Artifacts are content-addressed |
| Every version is recoverable | yes, if the row keeps `versions[]` | an Item's content is inline (under 256 KiB), so it lives in `state.sqlite`, not in the attachments |
| Row and history stay consistent | needs a rule | write the Artifact first, then the row, inside the commit lane; a crash between them leaves an unreferenced Artifact, never a row naming a missing one (the order Artifacts already use for bytes) |
| Concurrent updates cannot overwrite each other | **gap** | `item.update` has no expected version. Add an optional `base` (the Artifact ID the caller read); refuse when the row has moved. A new param, no new stored key |
| Retries are idempotent | yes | `item.new` is `once` with `commandId` (the `commands` table, i-52); an `item.update` of equal content gives the same Artifact ID and adds no version; R9 B1 found that a base-less `item.update` repeated after a newer version replaced it, so `item.update` is now `once` too |
| Task and Work pin the version | yes | `task.new` puts the `item@1` Artifact in the Task's context (`index.ts`, ADR-0033 decision 6); after ADR-0049 it must name the row's Artifact, not store a fresh one |
| Repository identity across checkouts | yes | `repositoryKey` (`repo-identity.ts`, i-221); i-221 itself is held and edits the same files as i-223 with no `after` |
| Anchors checked at the integration tip | yes | `anchorProblemsAt(status.repository, status.commit, …)` after a fetch |
| A repository is migrated | **gap** | ADR-0049 decision 7 calls a repository migrated when it has a row; an interrupted migration would then hide the Items not yet copied. Needs a per-repository marker written last (one row keyed by the repository in the same `items` table, or a field of the first row); a small amendment of ADR-0049 |

## C3. Migration and rollback

Cases each implementation slice must test (red first), on a test Host:

| Case | Expected |
|---|---|
| Migrate System, then DNA | every Item file at the tip becomes one Artifact and one row; the marker is written last; `status` names the store as source |
| Migrate again | nothing changes; same Artifact IDs |
| Interrupted after k of n Items | no marker; the Host still reads `.system/items/`; a rerun completes |
| Interrupted, then rerun after the tip moved | the rows match the new tip: a changed Item gets a new version, a removed Item's row is dropped (ADR-0049 settled 4, R9 B2) |
| Old Works and stored Tasks | readable; `status` derives the same states as before migration |
| An Item updated after migration | a new version; the repository file is ignored and named as drift |
| Revert N to N-1 | N-1 opens the store (untested: does DSH open a domain with a table it does not declare?) and reads `.system/items/` as of migration; Items written or changed in N are not seen until N is back. A known limitation, written in the release notes |
| Restore `state.sqlite` from a backup | Items return to that backup's versions; the attachments are not needed for Items |
| A repository never migrated | behaves exactly as today |

`.system/items/` is not deleted before release N+1 (ADR-0049 decision 7), and only for a repository whose marker
exists and whose drift list is empty.

## C4. Smallest slices

1. **Gate test first (no behaviour).** The revert question: a store with an extra table opened by the previous
   release. If DSH refuses, stop and amend ADR-0049 before any other slice.
2. **i-223, amended.** Table, write path in the commit lane, `base` on `item.update`, the migration marker, migrate,
   `items show` / `history`, fallback for unmigrated repositories. Its Item file is updated with these points before
   its next Work.
3. **The Pass gate**, only if the operator picks G1 (reuse `artifact.confirm`) or G2 (needs an ADR first).
4. **i-224** (plan, bootstrap, entry tests, text), after i-223.
5. **Migration on the operator's Host**, after slices 1 to 4 are released and a store backup is taken.
6. **A third Item for N+1**: delete `.system/items/`, written into the store with `item_new`.

Rollback of slices 2 to 4 is a revert of their commits plus, after a migration, the N to N-1 limitation above;
nothing in them rewrites a stored record.
