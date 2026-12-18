---
type: operations
status: active
reviewed: 2026-11-28
summary: The profile config, Accounts and their slots, and the Antigravity and web Workers.
covers: [packages/runtime-web/src/config.ts, packages/bundle/system-web-canary.service, packages/bundle/system-web-canary.timer]
decided-by: [ADR-0018, ADR-0030, ADR-0052]
---

# Accounts and Workers

Part of the [runbook](README.md).

## Changing the profile's config

Patch `$DSH_HOME/profiles/system/cordis.patch.yml` or a `--patch` file.
[Patch rules](../../patches/README.md) merge a row's `config` by default.
Change, add or remove individual Accounts by ref:

```yaml
- id: runtime-cli
  config:
    accounts:
      - ref: codex/1                # change: only what is named
        capabilities: [develop.implement, brainstorm.idea]
      - ref: codex/2                 # add
        runtime: codex
        capabilities: [brainstorm.idea]
      - ref: claude-code/1          # remove
        $patch: delete
```

- `runtime-cli`: `claude-code`, `codex` and `antigravity` Accounts.
- `runtime-web`: [`web` Accounts](#the-web-account). Old `agents` and `web-worker`
  IDs block startup; [migrate them](#moving-the-accounts-to-runtime-cli-and-runtime-web).
- Lists like `capabilities` replace the whole list. `$patch: replace` replaces
  the entire config. Check the result with `system workers`.

For toolchains under the user's home, add machine variables via `verifiers`
`checkEnv`. All `code.required-checks` runs get these plus `PATH`, `LANG`,
temporary `HOME` and `CI=1`. Example for Rust (`rust-toolchain.toml`):

```yaml
- id: verifiers
  config:
    checkEnv:
      RUSTUP_HOME: /home/alice/.rustup
      CARGO_HOME: /home/alice/.cache/system-cargo-home
      UV_CACHE_DIR: /home/alice/.cache/uv
    checkWritable: [CARGO_HOME, UV_CACHE_DIR]
```

**Isolate builds.** Give checks their own `CARGO_HOME` for crates and advisory
databases, not `~/.cargo`. Keep `cargo` and subcommands on read-only `~/.cargo/bin`
via `PATH`. Writes to `RUSTUP_HOME` fail; avoid `rustup toolchain install` for an
installed toolchain. Leave `CARGO_TARGET_DIR` unset. Each worktree needs its own
`target/` to avoid judging another Work's binary (Escaped defect 31af1ec4, 2026-12-08).

**Protect credentials.** Checks have network access and can read every bound
path, including credentials. The Sandbox hides home but binds existing absolute
`checkEnv` paths. Use absolute paths, not `~`. Symlinks resolve to real paths.

- Read-only unless named in `checkWritable`. Writable paths persist across
  Works and repositories: never put Host executables there (including
  `RUSTUP_HOME` or `CARGO_HOME` with `cargo` in `bin/`). For rename-based
  writes, bind the directory, not the file's inode.
- Bindings resolve once before checks. Newly created directories don't become
  new bindings. See [binding and refusal rules](../../packages/verifiers/README.md#the-sandbox-item-sbx-6)
  for `error` before checkout or `load` at check time.
- Outside Sandbox only `*_HOME` and `*_DIR` existence checks remain. The prior
  release tested 2026-12-08 ignored `checkWritable`, bound no `checkEnv` paths
  and didn't reuse passes made with writable paths.
- For Worker Attempts use [`runtime-cli` `attemptData`](../../packages/runtime-cli/README.md#composition)
  (ADR-0030): `{ <repository path>: { NAME: value } }`. Existing absolute paths
  bind read-only, never writable.

See [verifiers](../../packages/verifiers/README.md) for allowed names,
`check-run` records and machine-wide `maxConcurrentChecks`. `work show` and
`system status` identify checks waiting for a slot.

## Attempts at once, and held slots

See [Account identity](../../packages/runtime-cli/README.md#account-identity)
for refs, labels and duplicate-provider refusals. `system workers` reads
`email: <address>` for display only, never for storage or identity. Missing
fields or files show nothing:

- Codex: `email` from `tokens.id_token` in `auth.json` (decoded, not verified).
- Antigravity: `id_token_email` in `.gemini/antigravity-cli/antigravity-oauth-token`
  (same address for a shared `agyHome`).
- Claude Code: `oauthAccount.emailAddress` in `.claude.json`.

**Renaming an Account.** Wait until no Work runs (nothing is stopped for it), then:

1. Edit the `ref` in `~/.system/profile.yml`.
2. Move the Account's directory under `~/.dsh/system` to the new name: `claude/<name>` (Claude Code's `claudeHome`),
   `codex/<name>` (Codex's `codexHome`), or `web/<site>/<name>` (the browser profile of a web Account). An Account that
   sets `claudeHome`, `codexHome` or `profileDir` itself keeps that path; move it only if you want it renamed.
3. Keep the credential names (`tokenRef`) as they are.
4. Restart the Host and check `system workers`: the new ref is `available`.

Never recycle refs: old records retain them. After `fa5741a` the bundled
`claude-code/default` and `codex/default` became `claude-code/1` and `codex/1`.
Rename old profile entries or they'll become additional Accounts.

**Why a step waits**

- **`unavailable - signed out`:** Claude Code "Please run /login" or Codex
  "Not logged in" on quota read blocks dispatch until a successful read.
  The same errors during a step are Outside failures (`signed-out`).
  Antigravity has no quota reader; only a failed attempt marks it. Change
  the `tokenRef` credential or run `system workers recheck <ref>` to clear it.
- **`unavailable - locked by its provider`:** a `locked` attempt (e.g. provider
  Terms of Service lock) persists in `system_agents` across updates and restarts.
  No CLI quota probes (`quota: unreadable - locked by its provider`).
  Routing excludes the entire Runtime, e.g. `antigravity/2` reports
  `unavailable: antigravity/1 of the same Runtime is locked`. Other Runtimes
  remain eligible; otherwise the step waits. Only the Operator can clear it:
  resolve with the provider first, then `system workers recheck <ref>`. This
  clears the local lock without contacting the provider or launching a CLI.
  A new refusal restores the lock. `system mcp` retains the `accounts` gate.
- **CPU pressure:** `/proc/pressure/cpu` "some avg60" above `work`
  `admission.maxCpuPressure` (default 30%) pauses new attempts only.
  The `waiting` event and `system status` show `cpu pressure <n>%`.
  Without kernel support the limit is off; `system doctor` reports
  `cpu pressure: not available`.

**Capacity:** `system workers` prints [`quota:`](../../packages/runtime-cli/README.md#quota)
and room for parallel Works. Repeat `--repo <path>` to include Ready Items per
project. Claimed Items don't count; unreadable repositories show errors, not
zero. The Host never chooses Items.

```
room: 3 of 8 Accounts free (slot and Headroom under Ceiling); Ready Items: System 5
```

Unknown quota alone doesn't block routing. Free slots still count and
`quota unknown: <refs>` identifies them.

**Reading reports**

`system work report --since <ISO>` shows Items merged per operator act.
Count settled Intents (`intent_new` with `settledByOperator: true` only when
the Operator said so in that session), confirmed Artifacts (`artifact_confirm`
with ID and note stores `confirmation@1`), releases (`dev` merged into `main`,
excluding `releasesByCaller`) and human retries, cancellations or decisions.

`unassistedRate` is the share of Items ending in range without assistance.
The report lists other Items' Works and acts:

- Caller retry (`reopened`) or cancel, `forced` admission, pinned `worker`,
  `integrate.yaml` or historical `land.yaml` Work.
- `hand-merge`: first-parent merge of `dev` or `m/*` without a matching Work
  in range, attributed by `<item>:` subject prefix.

Gate and release approvals, automatic retries and unobserved caller conversations
don't count as assistance.

`system work report` also lists `waitedForSlotMs` and `rateLimitedAttempts`.
`failures` distinguishes Outside causes from change failures for verdicts,
holds, failed publishes and touches ([GLOSSARY](../../GLOSSARY.md),
`packages/work/src/outside.ts`). Only current Escaped defects count.
Correct with `defect_add` and `supersedes: <defect-id>` or retract with
`defect_withdraw`, `withdraws: <defect-id>` and `reason`.

**Concurrency:** one attempt per CLI Account by default. Other steps wait
unless a capable Account has room. Set `maxConcurrentAttempts` in `runtime-cli`
and restart the Host. Nonpositive or noninteger values skip the Account with
a reason in `system workers`:

```yaml
- id: runtime-cli
  config:
    maxConcurrentAttempts: 1      # every account; default 1
    accounts:
      - ref: claude-code/1
        maxConcurrentAttempts: 2  # this account only
```

- Set web concurrency separately in `runtime-web` or per Account. One Chrome,
  one tab per attempt. Prompt entry is serial; [answer waits overlap](../../packages/runtime-web/README.md#concurrency-one-chrome-a-tab-per-attempt).
- Codex serializes `auth.json` copies and quota reads per home. The last
  concurrent refresh wins.
- After [Host interruption](../architecture/host.md), slots remain held until
  process exit. Investigate with `pgrep -fa claude` or `pgrep -fa codex`.

## Before a Worker starts

Verifiers run `setup: true` checks in order from the pinned
[approved config](../decisions/ADR-0052-a-repository-needs-no-system-directory.md),
including on retry or reopen in a new worktree. Setup uses `checkEnv` and
`checkWritable`; the Worker can't write the cache. Attempt time limits,
stall detection and cancellation apply.

Failure prevents startup and marks the Attempt `failed`
(`{kind: 'toolchain', check, cause: 'setup'}`). This Outside failure retries
on another Account and holds after three consecutive failures. Skip setup
with linked cached pnpm `node_modules` (sandboxed Account), no eligible
checks or no verifiers plugin.

## Antigravity Accounts

How to add an Antigravity CLI (`agy`) sign-in as Workers (flags and adapter details live in the
[adapters README](../../packages/runtime-cli/src/adapters/README.md)):

1. Install or update the CLI with `agy update` (1.5.18 or later; 1.4.6 lacked what System uses).
2. Create the Account's home `~/.dsh/system/antigravity/<name>` (mode 700) and sign in from a terminal:

   ```sh
   mkdir -m 700 -p ~/.dsh/system/antigravity/<name>
   cd ~/.dsh/system/antigravity/<name> && env -u DBUS_SESSION_BUS_ADDRESS HOME=$PWD agy
   ```

   Without the session bus, `agy` writes `.gemini/antigravity-cli/antigravity-oauth-token`
   (0600), not the shared desktop keyring. Verify "not eligible" accounts in
   a browser first. System runs `agy` only for attempts.
3. Add two [Accounts](../../GLOSSARY.md) per sign-in to `runtime-cli`
   `config` → `accounts` in `~/.system/profile.yml`: Gemini and Claude/GPT.
   Both use `"agyHome": "antigravity/<name>"`. One resolved home shares one
   slot: simultaneous token refreshes can sign both out. `quotaGroup` labels
   (`gemini`, `3p`) are optional and unused. List only each group's `models`
   (`economy`, `standard`, `frontier`); verify using
   `HOME=~/.dsh/system/antigravity/<name> agy models`.

   ```json
   [
     {
       "ref": "antigravity/1",
       "runtime": "antigravity",
       "agyHome": "antigravity/1",
       "quotaGroup": "gemini",
       "capabilities": ["develop.implement"],
       "models": {
         "economy": "gemini-3.8-flash-medium",
         "standard": "gemini-4-hydrogen-medium",
         "frontier": "gemini-4-hydrogen-high"
       }
     },
     {
       "ref": "antigravity/2",
       "runtime": "antigravity",
       "agyHome": "antigravity/1",
       "quotaGroup": "3p",
       "capabilities": ["develop.implement"],
       "models": {
         "economy": "claude-sonnet-4-6",
         "standard": "claude-sonnet-4-6",
         "frontier": "claude-opus-4-6-thinking"
       }
     }
   ]
   ```

4. Restart the Host (`systemctl --user restart system`) and check `system workers`: both refs are
   `available`, the Antigravity ones with `quota: unreadable - no quota reader`.
5. System writes `<home>/.gemini/antigravity-cli/settings.json` before each attempt (allow `command(*)`,
   deny `command(git push)` and `command(gh)`) and, in each attempt's own home, the same rules plus
   `read_file` and `write_file` under that attempt's directory; do not edit them.

Do not run both Accounts simultaneously. To sign in again, run
`HOME=<agyHome> env -u DBUS_SESSION_BUS_ADDRESS agy` and check `system workers`.

## The web account

Web Workers use the Operator's signed-in browser session (PROP-0005,
[retired](../governance/retired.md); [options](../../packages/runtime-web/README.md)).
**Disabled by default.** Enable `runtime-web` in
`$DSH_HOME/profiles/system/cordis.patch.yml` and restart the Host:

```yaml
- id: runtime-web
  disabled: false
  config:
    maxConcurrentAttempts: 1                  # attempts at once on each web Account; default 1
    sites: [web/sites/example.ui.yaml]        # optional: UI map files of more Sites, named <site>.ui.yaml
    accounts:
      - ref: web/chatgpt/1
        site: chatgpt
        capabilities: [research]
        maxConcurrentAttempts: 2              # this Account only
        models: { economy: '<menu name>', standard: '<menu name>', frontier: '<menu name>' }
```

- Match `web/<site>/<name>` to the entry's `site`. Unknown Sites return the
  [supported list](../../packages/runtime-web/ui/README.md). Extra `sites` maps
  resolve from `$DSH_HOME/system` unless absolute; matching IDs override
  shipped maps. `models` uses exact menu labels. Unset tiers keep site selection.
- For a remote browser, set `machine:` and row `machines`
  ([setup](machines.md)). After changing Machine, [move the profile](machines.md#moving-an-accounts-profile)
  with `system workers move <ref>`.
- Disabled row: no web Accounts; `system workers login` and `recheck` report
  unregistered refs. The row reads only its own config.
- Install `Xvfb` (`apt install xvfb`) and recent Chrome
  ([pinned download](../../packages/runtime-web/README.md)). `system workers`
  `available` confirms prerequisites, **not sign-in**. `unavailable` names missing tools.

**Routing and network access**

- `research` needs `web.search` and `tier.standard`. Claude Code can run it
  without web Workers; without a provider, admission refuses it. Since
  2026-12-12 every Claude Code Account can send provider queries and fetch
  untrusted public pages. `sandbox: true` **doesn't restrict network egress**.
  Verify `accounts[].capabilities` via `system workers --json`
  ([Codex and Antigravity boundary](../../packages/runtime-cli/README.md#abilities-and-grants)).
- `research-lanes`: grant `research.lane` in web `capabilities`, ideally across
  two Providers. Without web, grant that Role and `standard` to Claude Code;
  both lanes may share a Provider. Give each Claude Code Account
  `research.synthesis` and `tier.frontier` so any available one can synthesize.
  The bundled Claude Code Account already has the Role.
- `review` needs `critique.synthesis` on a frontier Account (bundled Claude Code
  has it). Bundled `critique.finding` remains granted but unused.

**Sign in once.** Login needs exclusive browser access. No attempts during
login or login during attempts. Output: `signed in` or `not signed in:` with
reason (exit 1), never cookie values.

- `system workers login web/chatgpt/1 --cookies <file>`: export JSON or Netscape
  `cookies.txt` from your signed-in chatgpt.com browser. **Delete the file
  afterwards; treat it as a password.** Only [allowed cookies](../../packages/runtime-web/README.md)
  in `site.cookieDomains` survive; session cookies last 30 days.
- `system workers login web/chatgpt/1 --remote`: headless or challenged session
  (below).
- Neither flag: sign in manually on the Host's `DISPLAY` within `login` (1800 s).
  For user services, run `systemctl --user import-environment DISPLAY` and restart.

**SSH login (`--remote`)** requires `x11vnc` (`apt install x11vnc`) or
`x0vncserver` (`apt install tigervnc-scraping-server`) on the Host's `PATH`.
Without root, unpack under home and put a wrapper on `PATH`.

1. Run the remote login command as the Host user. Run the printed `ssh -L ...`
   locally, substituting the server name you use.
2. Open the URL. Sign in and clear any human challenge yourself. System never clicks it.
3. Press **Save**. Both page and command report `Signed in` (0) or
   `Not signed in: <why>` (1). **Cancel**, Ctrl-C or timeout (`remote`, 60 minutes)
   end the session without saving.

**Account states.** Every non-`ready` state appears `unavailable` and routing skips it.

| State | Entered by | Way out |
|---|---|---|
| `ready` | a success, a finished cooldown or a passed recheck | nothing |
| `cooling` | a site error, a suspected rate limit, or `driftFailures` (default 3) consecutive `ui_drift` failures | wait: it ends by itself after the first of `cooldownSeconds` (default `[120, 300, 900, 3600]`, the last repeats), or `recheck` |
| `needs-sign-in` | a sign-in wall | `login --remote`, then `system workers recheck <ref>` |
| `challenged` | a challenge (Cloudflare, CAPTCHA) | pass it by hand through `login --remote`, then `recheck` |

[`recheck`](../../packages/runtime-web/src/recheck.ts) visits the Site and
checks sign-in and required mode without sending a prompt. Only it clears
`needs-sign-in` and `challenged`, not quarantine. Retry manually with `work retry`.

For a partial `screenshot`, use `system work show <id>` then
`system artifact cat <id> > shot.png`.

**Treat the Chrome profile as a password:** `$DSH_HOME/system/web/<site>/<name>`
or `profileDir` (0700). Exclude it from backups, sync and version control.
Deleting it signs the Account out of System.

## The web canary

`packages/runtime-web/bin/web-canary` runs [canary.yaml](../../packages/workflows/canary.yaml)
once per registered `web` Account. A fixed `task@1` asks for a verifiable
English Wikipedia citation. Inconclusive citations fail instead of holding.
Each line reports Account, Work ID, status and seconds.

**Quota cost:** at least one prompt per Account per run, more on reopen.
The timer schedules twelve runs daily.

```
packages/runtime-web/bin/web-canary                              # run it now
packages/runtime-web/bin/web-canary --task                       # the canary Task's Artifact ID
packages/runtime-web/bin/web-canary --report [--since <ISO>]     # read the records
```

After web Runtime changes merge into `dev`, run `--report` to classify finished
canary Works (`gate: holds` or `does not hold`, exit 3 on failure). The
[timer](../../packages/runtime-web/bin/README.md) runs regardless of merges;
path-selected `web` PR tests are separate.

Install `packages/bundle/system-web-canary.{service,timer}` under
`~/.config/systemd/user`. Replace `@REPO@`, `@PATH@` and `@NODE@` (use
`$(command -v node)`). Preserve quotes for paths with spaces. The Host must
run; `system init` doesn't install this timer.

Read it with `systemctl --user list-timers system-web-canary` and
`journalctl --user -u system-web-canary`; start a run with
`systemctl --user start system-web-canary`, stop the series with
`systemctl --user disable --now system-web-canary.timer`. Changing the
question's text starts a new series (a new Task ID).

## Moving the Accounts to runtime-cli and runtime-web

[ADR-0018](../decisions/ADR-0018-runtimes-plug-into-the-worker-registry.md)
split CLI and web Accounts. `system host` and `system doctor` reject old rows
or web Accounts under `runtime-cli` and suggest replacements. They never
rewrite your profile:

1. Run `system doctor` and read the rows it prints.
2. In `~/.system/profile.yml` (and any other patch file the Host reads: the profile's `cordis.patch.yml`, a
   `--patch` file) replace the patches of `agents` and `web-worker` with them: `id: agents` becomes
   `id: runtime-cli` with the same `config` minus the `runtime: web` entries; those entries move, line for line, to
   `config.accounts` of `id: runtime-web`, with `disabled: false`.
3. Delete `webWorkerWaitSeconds` and `registerWaitSeconds`: there is no hand-over left to wait for.
4. Restart the Host and check `system workers`: every Account is listed as before.
