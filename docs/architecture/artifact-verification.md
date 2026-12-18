---
type: architecture
status: active
reviewed: 2026-12-12
implements: [requirements/purpose]
decided-by: [ADR-0003, ADR-0027, ADR-0048, ADR-0052]
covers: [packages/artifacts/src/envelope.ts, packages/artifacts/src/canonical.ts, packages/work/src/kinds.ts]
---

# Artifact-ID handoff and pluggable verification

[ADR-0003](../decisions/ADR-0003-artifact-ids-and-verification-contracts.md)
uses immutable Artifact IDs (`sha256:…`) for handoff, distinct from
Work (`work:…`) and Attempt (`attempt:…`) IDs.
[`resolveRef`](../../packages/work/src/next-move.ts) resolves symbolic
Workflow slots to exact IDs at execution.

## Artifact contract and registered kinds

- [Record](../../packages/artifacts/src/envelope.ts): one immutable
  `envelope` and at least one occurrence (`producer`, optional
  `workId` and `attemptId`, `at`). Provenance belongs to occurrences.
- [Store](../../packages/artifacts/src/artifacts.ts): enforce input
  classification floor; refuse `stricter-on-dedup`. Workers get only
  controller-supplied Artifacts. See [operations and errors](../../packages/artifacts/README.md).
- **Not implemented:** `lineage.invalidates`, retention, garbage
  collection, per-caller read authorization or authorized declassification.

**Implemented rule, `artifact-id/v1`** ([`artifactId`](../../packages/artifacts/src/envelope.ts)):
the ID is `sha256` over the domain tag `system.artifact/v1`, a newline, and the
canonical JSON ([`canonicalJson`](../../packages/artifacts/src/canonical.ts):
keys sorted by UTF-16 code unit per RFC 8785, `undefined` members omitted) of
`kind`, `schemaVersion`, inline `content` or `blob.{attachmentId, mediaType}`,
the sorted deduplicated set of `inputs` (`idSet`), `subject`, and
`lineage.supersedes` (when non-empty). `classification`, `createdAt`,
`occurrences`, and `blob.bytes` are outside the hash. A change to this rule
requires a new domain tag, never an edit of `v1`.

[`conversation@1`](../../packages/work/src/conversation.ts) stores operator
assertions, a fixed unverified-bytes notice and `file@1` inputs.
[`task@1`](../../packages/work/src/kinds.ts) includes `base` and `context`
in `inputs` for classification and may name a
[milestone branch](../../packages/work/src/index.ts) (`m/<name>`) for publication.

**Registered Artifact kinds:**

| Package | Kinds | Where defined |
|---|---|---|
| `@system/artifacts` | `file@1` (blob bytes) | [`packages/artifacts/src/artifacts.ts`](../../packages/artifacts/src/artifacts.ts) |
| `@system/work` | `workflow-spec@1`, `task@1`, `item@1`, `repo-config@1`, `git-tree@1`, `verdict@1`, `conversation@1` | [`controller-types.ts`](../../packages/work/src/controller-types.ts), [`kinds.ts`](../../packages/work/src/kinds.ts), [`item.ts`](../../packages/work/src/item.ts), [`conversation.ts`](../../packages/work/src/conversation.ts) |
| `@system/work` (operator records) | `intent@1`, `escaped-defect@1`, `escaped-defect-withdrawal@1`, `confirmation@1`, `release-approval@1` | [`packages/work/src/operator-records.ts`](../../packages/work/src/operator-records.ts) |
| `@system/verifiers` | `checks@1`, `checks@2`, `check-load@1`, `check-run@1`, `check-run@2` and `check-output@1` (`code.required-checks` writes `@2` and the blobs; `install-check` still writes `check-run@1`), `citation-criteria@1`, `citation-check@1`, `plan-items-criteria@1`, `plan-items-check@1` | [`checks.ts`](../../packages/verifiers/src/checks.ts), [`citations.ts`](../../packages/verifiers/src/citations.ts), [`plan-items.ts`](../../packages/verifiers/src/plan-items.ts) |

## Determinism: three separate questions

1. **Identity:** same canonical hash inputs, same ID regardless of producer,
   classification or time.
2. **Replay:** [`fold`](../../packages/work/src/record.ts) rebuilds state from
   `WorkEvent[]`, pinned spec and Artifact references without remote effects.
3. **Execution:** LLM outputs are nondeterministic observations frozen
   as Artifacts. Verifiers also depend on execution conditions:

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

A replaced subject makes the verdict `'stale'` in `next-move.ts`.
On `reopened`, `fold` clears the active verdict and subject. Identify
code results by `git-tree@1`, never a branch or path alone.

## Verification capability contract

[`VerifierPort`, `VerifyRequest`, `VerifyResult`](../../packages/work/src/registry.ts)
· [binding and storage](../../packages/work/src/verification.ts)
· [execution](../../packages/work/src/verifier-attempt.ts)

- **[Admission](../../packages/work/src/controller.ts):** pin verifier
  `ref`, `version` and the Artifact from `verifier.criteria(...)` per verify
  step. Missing verifier or failed pin refuses admission.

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
- **Not implemented:** `VerifierPort` lacks `acceptedSchemaVersions`,
  `criteriaSchema`, `evidenceSchema`, `requiredAuthority` and runtime
  requirements. `accepts` checks kind names; `ctx.artifacts` registers
  schemas. No `policySnapshotRef` in requests, verdicts or events.
  All four verifiers are programmatic, not model-based.

The [verifiers package](../../packages/verifiers/README.md) owns the registered
capabilities and criteria versions. The [research Workflow](../../packages/workflows/research.yaml)
pins `citations-v9`; under [ADR-0048](../decisions/ADR-0048-a-partial-research-answer-is-held-for-the-operator.md),
a partial answer that otherwise passes citation checks is inconclusive, not a
pass. The older supported v7 and v8 criteria fail a partial answer. Citation
checks do not prove that each claim follows from its source. Brainstorm may
succeed with no verifier (Artifact delivery only).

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
