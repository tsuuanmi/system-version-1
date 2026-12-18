# @system/runtime-cli adapters

Register one adapter per CLI Runtime. `agent.ts` and `index.ts` must use the registry, never branch on
a Runtime name (`tests/adapters.test.ts`). The `web` Runtime uses runtime-web, not a CLI adapter.
See the [package README](../../README.md).

- [types.ts](types.ts): `CliAdapter` covers invocation, credential staging (`preflight`), parsing, progress,
  attempt summary, quota, identity and registration.
- [index.ts](index.ts): `adapterFor` looks up a Runtime by name.
- [claude-code.ts](claude-code.ts): `--allowedTools`, `--disallowedTools` (rb-4).
- [codex.ts](codex.ts): `-s workspace-write`, `--output-schema <ws.root>/final-result.schema.json`
  and `-o <ws.root>/final-result.json`.
- [antigravity.ts](antigravity.ts): `agy` in print mode. See [Antigravity](#antigravity).

[final-result.ts](final-result.ts) requires exactly `{status: done|blocked, reason}` (finish-1).
A missing or invalid result fails explicitly. `blocked` fails with the Worker's reason, not a missing output
or “no change”. Both `WorkerResult` and the `observed` record retain `finalResult`.

## Antigravity

**Account risk:** Google's guidance calls wrapping `agy` unsupported. An account was locked.
System runs it only for an attempt (agyusage-1), never to poll quota.

`-p <prompt> --output-format stream-json --model <m> --mode accept-edits --sandbox --add-dir <in> --add-dir <out> --json-schema <schema>`

- **Session:** `cwd` is the checkout. Use a throwaway `HOME` and no session bus. In agy 1.5.18,
  print mode lacks `--gemini-dir`. Keep `.gemini/antigravity-cli` a real directory with a private
  `settings.json` and link only `antigravity-oauth-token`. Only `agy` reads the login. Linking all
  of `.gemini` breaks `brain/` permissions; keep caches and tools local. Never share
  `<agyHome>/.config/antigravity/credential-user-scope`.
- **Mode:** these Accounts refuse `--mode auto`. Use `accept-edits`, never `--dangerously-skip-permissions`.
  Under DSH confinement omit `--sandbox` (it hides the home and selects system Node v10).
  Scope records `sandbox: 'bwrap'`, not `true`.
- **Permissions:** headless mode denies tools absent from `permissions.allow` (agyf-2).
  Before each attempt, `<agyHome>/.gemini/antigravity-cli/settings.json` allows `command(*)` but denies
  `command(git push)`, `command(git stash)` and `command(gh)`; `:*` and `gh *` do not match.
  Use `read_file(<absolute path>)` and `write_file(<absolute path>)`, never `*` or `/`.
  Only `<attempt>/home/.gemini/antigravity-cli/settings.json` adds `read_file(<attempt root>)`
  and `write_file(<attempt root>)` for `work`, `in`, `out` and `home`. Same root, same bytes.
  Directory-prefix matching remains unverified on a live account.
- **Quota:** `unreadable: no quota reader for <ref>` ranks below known Headroom. Legacy `quotaGroup`
  is accepted but unused. Attempts report `RESOURCE_EXHAUSTED` or `UNAUTHENTICATED`; a quota or 429
  error marks the attempt limited.
- **Output:** parse the last `agent_response` step's `text_delta`s for its `step_index` first.
  Fall back to `result.response` only for JSON. No Classifier question. Keep reported token counts
  even on failure. With an empty response, `denied_actions` fails the attempt and names the actions;
  otherwise record them without failing.

## Sandbox

Off by default. With `sandbox: true`, `agent.ts` uses DSH's `ctx.sandbox.confine` (`sandbox-local`)
for every CLI Runtime as the same OS user. [sandbox.ts](../../../attempt/src/sandbox.ts) defines the
exact mounts from host facts. See [ADR-0023](../../../../docs/decisions/ADR-0023-the-sandbox-is-dshs-sandbox-local-with-a-local-patch.md),
amending [ADR-0016](../../../../docs/decisions/ADR-0016-the-gate-is-enforced-by-reachability.md)
decision 2 (3 and 6 stand), and [ADR-0032](../../../../docs/decisions/ADR-0032-the-sandbox-hides-every-home.md).

- Hide the passwd home parent (typically `/home`, not the attempt's `$HOME`) and `$DSH_HOME/system`.
  The attempt directory and linked Account state targets remain writable; toolchain binds are read-only.
  The network stays enabled. `/tmp` is private tmpfs. `npm_config_store_dir` points to
  `<attempt>/.pnpm-store` for `pnpm install`.
- `repo.write`: Git data writable except read-only `config` and `hooks/` (created empty if absent).
  `repo.read`: both checkout (`ws.work`) and common Git directory read-only; outputs and attempt home writable.
- Missing Sandbox or runner, preparation failure or `enforcement` other than `full`: fail with `load`
  before starting the Runtime. `scope.sandbox` names the runner (`bwrap`).
- Only under DSH confinement, Codex uses `-s danger-full-access` because its own nested
  bubblewrap cannot start (codexsbx-1). DSH enforces the boundary. `tests/sandbox.test.ts`
  covers fake and nested runs.

## Failure fields and the vendor-text exception

`parse` returns `Parsed.failure` (`@system/work` `failure.ts`) from the CLI's machine-readable output: Claude Code's `result` event `api_error_status` (429 quota, 401 signed out), none for Codex (`codex exec --json` gives an `error` or `turn.failed` event only its `message`, so its failures are vendor text), Antigravity's `result.status` code (`RESOURCE_EXHAUSTED`, `UNAUTHENTICATED`; agy's exit code carries nothing more), and the adapter's own findings (an invalid final result, a denied headless action: `adapter`). `@system/attempt`'s lifecycle writes `timeout` for an attempt past its limit and `agent.ts` `load` for a sandbox layer that could not start.

A structured `blocked` result with exit code zero fails the task without classifying stderr warnings as provider failures.

The vendor-text exception: only where a vendor offers nothing else, [vendor-text.ts](../vendor-text.ts) reads the vendor's message into those fields at the adapter boundary, and nowhere else. Its patterns, all of them: locked (`disabled in this account for violation of Terms of Service`, Antigravity's lock sentence; tested first, and read only from `agy`'s `error` of a failed result or the stderr of a failed run, never from a response), quota (`rate limit`, `too many requests`, `429`, `usage limit`, `out of credits`, `quota exceeded`, `hit your ... limit`, `RESOURCE_EXHAUSTED`, `exhausted your capacity`; no reset is read from the text: Claude Code's quota failure takes `resetsAt` from the full window of its `rate_limit_event`s, Codex and Antigravity carry none and the controller's default applies), signed out (`authentication failed|required`, `verification required`, `not eligible for Antigravity`, `not logged in`, `please run /login`, `invalid api key`, `oauth token expired`, `authentication_error`, `401 unauthorized`, `log out and sign in again`, `refresh token ... revoked|expired`), toolchain (the Worker's own report that the sandbox has no usable Node or corepack, or that `bwrap` is not found: the CLI's model says it in prose, and no exit code or marker carries it) and adapter (`invalid model selection`: agy names no code and offers no list of its models to pre-check against). Everything downstream reads the fields.
