# @system/attempt tests

- `lifecycle.test.ts` specifies the attempt lifecycle both Runtimes share with a stand-in turn: the time limit and its reason, cancel
  with partial outputs, a missing declared output, the bounded log.
- `prepare-failure.test.ts` preparation cleanup before and after adding the worktree, unreadable versus missing inputs, and the signal that reaches the install;
  `capture.test.ts` file media types, byte preservation and the refusal of unsafe `out/<slot>` files.
- `dependencies.test.ts` the cache of `node_modules` and the Sandbox policy that mounts it; `release.test.ts` the release and the
  host paths the Sandbox policy binds; `redact.test.ts` secret masking; `node.test.ts` the Node a repository asks for;
  `process.test.ts` process identity, version probes and DSH process-range cleanup after command exit.

The layer itself (a real Sandbox around a fake agent) is tested where the agent runs: [runtime-cli](../../runtime-cli/tests/README.md) `sandbox.test.ts`.
