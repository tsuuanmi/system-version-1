# @system/verifiers tests

Verifiers against real git repositories, a local HTTP server and the
real Artifact store over in-memory tables. The booted profile is covered by
[packages/testing/smoke/verify.test.ts](../../testing/smoke/README.md).

One file per subject; the header of each says what it covers. The verifiers
end to end are in:

- [required-checks.test.ts](required-checks.test.ts), [required-checks-selection.test.ts](required-checks-selection.test.ts)
  (`paths`, `on:`, releases) and [required-checks-reuse.test.ts](required-checks-reuse.test.ts): `code.required-checks`;
- [citations.test.ts](citations.test.ts): `research.citation-check` and opt-in `research.citation-check-v10`, with a local HTTP server;
- [satisfied-tests.test.ts](satisfied-tests.test.ts): `satisfied-tests-v1`;
- [repo-config-pin.test.ts](repo-config-pin.test.ts): Task admission, setup and Preflight pins across approvals and migration;
- [attempt-setup-checks.test.ts](attempt-setup-checks.test.ts): the setup checks run before an attempt.

[support.ts](support.ts) holds their shared fixtures (scratch directory, store,
repositories, a check run); it is not a test file.
