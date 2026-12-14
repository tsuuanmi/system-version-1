---
type: architecture
status: active
reviewed: 2026-12-12
decided-by: [ADR-0003]
covers: [packages/artifacts/src/envelope.ts, packages/artifacts/src/canonical.ts, packages/work/src/kinds.ts]
---

# Artifact-ID handoff and pluggable verification

**Accepted architecture semantics; the core contracts are implemented.**
The [artifact package](../../packages/artifacts/README.md),
[verifier port](../../packages/work/src/registry.ts) and
[verifiers package](../../packages/verifiers/README.md) define the implemented
behavior; concepts from [ADR-0003](../decisions/ADR-0003-artifact-ids-and-verification-contracts.md)
that are not built yet are marked below.

[ADR-0003](../decisions/ADR-0003-artifact-ids-and-verification-contracts.md)
establishes immutable Artifact IDs (`sha256:…`) as the durable handoff
protocol between Workers, separate from Work IDs (`work:…`) and Attempt IDs
(`attempt:…`). Output slots in workflow configuration are symbolic selectors
that `resolveRef` ([`packages/work/src/next-move.ts`](../../packages/work/src/next-move.ts))
resolves to exact Artifact IDs at execution boundaries.

## Artifact contract and registered kinds

The envelope and occurrence schemas live in
[`packages/artifacts/src/envelope.ts`](../../packages/artifacts/src/envelope.ts);
storage, deduplication and classification-floor enforcement live in
[`packages/artifacts/src/artifacts.ts`](../../packages/artifacts/src/artifacts.ts)
(see [`@system/artifacts`](../../packages/artifacts/README.md) for operations,
write order and error codes).

- **Envelope vs. occurrences:** an `ArtifactRecord` holds one immutable
  `envelope` (`id`, `kind`, `schemaVersion`, inline `content` or `blob` ref,
  `inputs`, optional `subject`, `lineage.supersedes`, `classification`,
  `createdAt`) and a non-empty list of `occurrences` (`producer`, optional
  `workId` and `attemptId`, `at`). Provenance lives on occurrences, not inside
  the hashed content.
- **Not implemented:** `lineage.invalidates`, retention policies, garbage
  collection, per-caller read authorization, and authorized declassification
  decisions are not implemented (the store enforces the input classification
  floor and refuses `stricter-on-dedup`; Workers receive only the Artifacts the
  controller hands to an attempt).

**Implemented rule, `artifact-id/v1`** ([`artifactId`](../../packages/artifacts/src/envelope.ts)):
the ID is `sha256` over the domain tag `system.artifact/v1`, a newline, and the
canonical JSON ([`canonicalJson`](../../packages/artifacts/src/canonical.ts):
keys sorted by UTF-16 code unit per RFC 8785, `undefined` members omitted) of
`kind`, `schemaVersion`, inline `content` or `blob.{attachmentId, mediaType}`,
the sorted deduplicated set of `inputs` (`idSet`), `subject`, and
`lineage.supersedes` (when non-empty). `classification`, `createdAt`,
`occurrences`, and `blob.bytes` are outside the hash. A change to this rule
requires a new domain tag, never an edit of `v1`.

Material from outside System keeps this split: `conversation@1`
([`packages/work/src/conversation.ts`](../../packages/work/src/conversation.ts))
records only what the operator asserts and a fixed notice that System has not
verified the bytes, with its parts as `file@1` inputs; `task@1`
([`packages/work/src/kinds.ts`](../../packages/work/src/kinds.ts),
[`packages/work/src/index.ts`](../../packages/work/src/index.ts)) records
`base` and `context` in `inputs` (so their classification floors the task's)
and may name a milestone `branch` (`m/<name>`) for publish effects.

**Registered Artifact kinds:**

| Package | Kinds | Where defined |
|---|---|---|
| `@system/artifacts` | `file@1` (blob bytes) | [`packages/artifacts/src/artifacts.ts`](../../packages/artifacts/src/artifacts.ts) |
| `@system/work` | `workflow-spec@1`, `task@1`, `item@1`, `git-tree@1`, `verdict@1`, `conversation@1` | [`controller-types.ts`](../../packages/work/src/controller-types.ts), [`kinds.ts`](../../packages/work/src/kinds.ts), [`item.ts`](../../packages/work/src/item.ts), [`conversation.ts`](../../packages/work/src/conversation.ts) |
| `@system/work` (operator records) | `intent@1`, `escaped-defect@1`, `escaped-defect-withdrawal@1`, `confirmation@1`, `release-approval@1` | [`packages/work/src/operator-records.ts`](../../packages/work/src/operator-records.ts) |
| `@system/verifiers` | `checks@1`, `check-run@1`, `check-run@2` and `check-output@1` (`code.required-checks` writes `@2` and the blobs; `install-check` still writes `check-run@1`), `citation-criteria@1`, `citation-check@1`, `plan-items-criteria@1`, `plan-items-check@1` | [`checks.ts`](../../packages/verifiers/src/checks.ts), [`citations.ts`](../../packages/verifiers/src/citations.ts), [`plan-items.ts`](../../packages/verifiers/src/plan-items.ts) |

## Determinism: three separate questions

1. **Content identity:** `artifactId` computes the same ID from the same
   canonical typed content, inputs, subject and `lineage.supersedes`,
   regardless of producer, classification or time.
2. **Controller determinism:** `fold`
   ([`packages/work/src/record.ts`](../../packages/work/src/record.ts))
   reconstructs Work state deterministically from the persisted event log
   (`WorkEvent[]`), pinned Workflow spec and Artifact references without
   re-executing remote side effects.
3. **Worker and verifier execution:** LLM Workers are nondeterministic
   observations recorded as immutable Artifacts. Among verifiers:
   - `code.required-checks` runs checks inside DSH's Sandbox
     ([`packages/verifiers/src/confine.ts`](../../packages/verifiers/src/confine.ts):
     hides `/home` and `$DSH_HOME/system`, mounts toolchain read-only, keeps
     network access, and binds `checkEnv` paths—read-only unless listed in
     `checkWritable`, which is shared mutable state across checks and Works).
     It reuses an earlier passing `check-run` (held as evidence by a `pass`
     verdict) when its `key` matches
     ([`packages/verifiers/src/check-reuse.ts`](../../packages/verifiers/src/check-reuse.ts))
     and records `verifier.environment()` on `verified` events
     ([`packages/verifiers/src/environment.ts`](../../packages/verifiers/src/environment.ts)).
   - `release.install-check` runs outside the Sandbox
     ([`packages/verifiers/src/install-check.ts`](../../packages/verifiers/src/install-check.ts)).
   - `research.citation-check` fetches live URLs at verification time
     ([`packages/verifiers/src/citations.ts`](../../packages/verifiers/src/citations.ts)),
     so its outcome depends on external web state.

If a step is reopened or its subject is replaced, an earlier verdict no longer
counts (`next-move.ts` marks a mismatched subject as `'stale'`, and `fold`
clears the step's active verdict and subject on `reopened`). A branch name or
file path by itself is never a result identity; code changes are captured as
`git-tree@1` Artifacts.

## Verification capability contract

The implemented contract is `VerifierPort`, `VerifyRequest` and `VerifyResult`
in [`packages/work/src/registry.ts`](../../packages/work/src/registry.ts),
with binding and storage in
[`packages/work/src/verification.ts`](../../packages/work/src/verification.ts)
and execution in
[`packages/work/src/verifier-attempt.ts`](../../packages/work/src/verifier-attempt.ts).

- **Admission pinning:** at Work admission
  ([`packages/work/src/controller.ts`](../../packages/work/src/controller.ts)),
  each verify step pins the selected verifier's `ref` and `version` and calls
  `verifier.criteria(...)` to store a criteria Artifact. A missing verifier or
  failed criteria pin refuses admission.
- **Controller-stored `verdict@1`:** `verifier.verify(request)` returns a
  `VerifyResult` (`verdict`, `reason`, `subject`, `criteria`, `evidence`, and
  optional `failure`, `flaky`, `cause`, `skipped`, `base`). The controller—not
  the verifier—binds and stores the `verdict@1` Artifact
  ([`packages/work/src/kinds.ts`](../../packages/work/src/kinds.ts)) via
  `settleVerdict` and `putVerdict`, with `inputs: [subject, criteria, ...evidence]`
  and `subject: { type: 'artifact', ref: subject }`. For `code.required-checks`,
  `evidence` names `check-run@2` Artifacts (plus the merged `git-tree@1` first
  when `merge: true`, and a `check-load@1` when `loadPressureMax` is set).
- **Fail closed:** `askVerifier` refuses (`error` in the controller, `hold` in
  the merge queue) if the enabled verifier's `ref` or `version` differs from the
  admission pin, or `error` if the subject kind is not in `verifier.accepts` or
  the verifier throws. `bindVerdict` turns into `error` any result naming a
  different `subject` or `criteria`, referencing unstored `evidence`, or
  returning `pass` with empty `evidence`. `inconclusive` is distinct from
  `fail`; on `retry.rerunUnchanged`, `rerunVerdict` marks a second-run `pass`
  with `flaky` and turns a second `fail` into `inconclusive`.
- **Not implemented from the conceptual design:** `VerifierDescriptor` fields
  `acceptedSchemaVersions`, `criteriaSchema`, `evidenceSchema`,
  `requiredAuthority` and runtime requirements do not exist on `VerifierPort`
  (`accepts` checks kind names only; schemas are registered per kind on
  `ctx.artifacts`). `policySnapshotRef` is not implemented on requests,
  verdicts or events. Model-based verifiers are not implemented (all four
  verifiers in [`@system/verifiers`](../../packages/verifiers/README.md) are
  programmatic).

The four registered verifiers—`code.required-checks` (criteria
`repo-checks-v1`, `repo-checks-v2`, `repo-checks-release-v1`,
`satisfied-tests-v1`), `release.install-check` (`install-check-v1`),
`research.citation-check` (`citations-v2` through `citations-v7`; `citations-v1`
was removed), and `plan.items-check` (`plan-items-v1`)—are documented in
[`@system/verifiers`](../../packages/verifiers/README.md). Brainstorm may
succeed with no verifier (Artifact delivery only). `research.citation-check`
checks quote matching, report completeness and `answered: "full"` (per criteria
version); semantic verification that every report claim is supported by its
quote is not implemented.

## Decisions, effects and auditability

Verified steps record `verified` events (`subject`, `criteria`, `verdictId`,
`evidence`, `verifier`, optional `failure`, `flaky`, `skipped`, `base`,
`environment`) in [`packages/work/src/record.ts`](../../packages/work/src/record.ts).
Side effects use `EffectIntent.operationId` and `reconcile`
([`packages/work/src/registry.ts`](../../packages/work/src/registry.ts),
[`packages/work/src/effects-run.ts`](../../packages/work/src/effects-run.ts))
so external operations are not blindly retried after a crash.

When a blob's bytes are missing from the attachment store while its record
remains, `readBytes` throws `ArtifactError('unavailable')` and `verify` reports
the missing bytes ([`packages/artifacts/src/artifacts.ts`](../../packages/artifacts/src/artifacts.ts));
an `expired` state is not implemented.

See [workflow composition](workflow-composition.md) and
[Product Charter](../requirements/purpose.md#success-means).
