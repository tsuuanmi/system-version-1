---
type: operations
status: active
reviewed: 2026-11-29
summary: Installing System on a new machine and running its Host as a user service.
covers: [scripts/install.sh, packages/cli/src/bin.ts, packages/install/bin/service.mjs, packages/install/src/init.ts, packages/host-protocol/src/socket.ts, packages/host/src/serve.ts]
decided-by: [ADR-0016, ADR-0024]
---

# Install and update

Part of the [runbook](README.md).

## Install and start

**Prerequisites:** `git`, `corepack` and Node >=24.9 (`nvm install 24`).
Only web Workers need `xvfb` and `INSTALL_WEB=1`.
[scripts/install.sh](../../scripts/install.sh) reports missing prerequisites.
Clone and install (`install-guide` runs the install block verbatim):

```sh
git clone git@github.com:tsuuanmi/System.git && cd System
```

```sh install
scripts/install.sh
```

The script builds the cloned commit and runs `system init`. Link
`~/.system/bin/system` as `system` on `PATH`. Keep the install (`~/.system`,
override with `SYSTEM_INSTALL`) separate from development checkouts:

```
~/.system/
  source/                        the clone of the origin that releases are built from
  releases/<commit>/             one built install per commit of main; never edit one
  build-cache/<commit>-<lock>/   the last build (`node_modules`, `packages`), copied into a new release of that commit
  pending-install-check.json     the Install record: the steps the commit being installed has passed
  upgrade-hold.json              while `system update` runs: the Host starts no new Worker attempt
  update.lock                    while `system update` runs (upgrade or `--to`): a second one logs the pid and commit that hold it, exits 1 and changes nothing; a lock whose pid is gone is taken over
  bin/system                     the install's entry: a Node launcher that `system init` and `system update` write; it runs, as `node <entry>`,
                                 the entry `current` declares (the `bin` field of its packages/cli/package.json; a release without one is refused, naming it); a release is run through one function, `releaseEntry` in service.mjs, and its bundled Workflow is read through `releaseWorkflow` (`packages/workflows/<name>`)
  current -> releases/<commit>   the code the Host runs; `system init` and `system update` link `$HOME/.claude/skills/item-line` to its `.agents/skills/item-line` (only over nothing or a link into the install; anything else is kept and any link error is logged on one stderr line without failing init or update)
  profile.yml                    this machine's Accounts and Effects: the Host's --patch
```

Store and secrets stay in `$DSH_HOME/system` (`DSH_HOME` defaults to `~/.dsh`).

- [Upgrade](releases.md#upgrading): `system update` installs the latest `main`.
  [Rollback](releases.md#rollback): `system update --to <release>` selects a kept release.
  Unknown flags (including `--dry-run`) fail before changes. Use `--finish-pending` alone.
- `system --version` (`-V`) prints version and installed commit.
  `system init --help` and `system update --help` (`-h`) print usage only.
- The launcher, unit, updater, pending install check and replacement `system mcp`
  all run `node <entry>` from the CLI's `bin` field (`lib/bin.js`, built from
  `packages/cli/src/bin.ts`). No executable bit needed. Install pre-ADR-0024 releases
  through a release with that field.

From the install, [`system init`](../../packages/cli/README.md#what-system-does)
links the profile to `current` and writes the launcher and user unit. A checkout
keeps its own entry. **Enable and start the unit yourself:**

```
systemctl --user enable --now system
```

Rerun `system init` after changing Node or `PATH` (captured in the unit) or
adding `profile.yml`. It writes, but never enables, [schedule units](scheduled-session.md)
for `~/.system/schedules/`: timer and service per file, plus a `-check` pair for
`checkAt`. File or template changes trigger rewrites.

For development, run `system host --supervise` from `packages/cli/lib/bin.js`
with a separate `DSH_HOME`. Never share the installed Host's home while it runs.

Register once for [Claude Code](using-system.md#using-system-from-an-agent) in any repository:

```
claude mcp add --scope user system -- ~/.system/bin/system mcp
```

## Install gitleaks

The [`secrets` check](../../scripts/secrets-check.sh) (rb-5) scans additions
against the base with values redacted. Missing [gitleaks](https://github.com/gitleaks/gitleaks)
**fails** verification with "install gitleaks"; System's `sh install` doesn't install it.
Install separately (8.30.1 on 2026-11-17). Lookup: `$GITLEAKS_BIN`, `PATH`,
then the Host user's `~/.local/bin/gitleaks`, not the check's temporary `HOME`.

```sh
v=8.30.1
d=$(mktemp -d) && cd "$d"
curl -fsSLO "https://github.com/gitleaks/gitleaks/releases/download/v$v/gitleaks_${v}_linux_x64.tar.gz"
curl -fsSLO "https://github.com/gitleaks/gitleaks/releases/download/v$v/gitleaks_${v}_checksums.txt"
grep " gitleaks_${v}_linux_x64.tar.gz\$" "gitleaks_${v}_checksums.txt" | sha256sum -c -
tar -xzf "gitleaks_${v}_linux_x64.tar.gz" gitleaks
install -D gitleaks ~/.local/bin/gitleaks
~/.local/bin/gitleaks version
```

## Stop, restart, status

```
systemctl --user stop system       # SIGTERM: the Host stops and exits 0 (1, with `stop failed: ...` logged, if closing failed)
systemctl --user restart system
systemctl --user status system
```

On restart, interrupted operations count as lost:

- The Host redispatches a Worker attempt **only after** confirming process exit.
  Until then it retains its Account slot and shared agy sign-in slot.
- Unconfirmed exits, verifier runs and publish or merge effects wait for
  `system work run` or `retry`. Only an Operator at a terminal can repeat
  verification: `system work retry <work> --step <step>`.

For [upgrades](releases.md#upgrading), the Host first drains attempts and writes
`$DSH_HOME/system/upgrade.json` atomically (0600). `ignoring malformed upgrade.json`
means the list was discarded; `could not read upgrade.json` leaves the path intact.
Neither resumes Work from the handoff. Normal recovery still runs; check
`system status` before resubmitting.

Only mounted rows serve operations. Disabling `credentials` makes `credentials.*` unknown.

## Another home

Only `~/.dsh` gets a unit. Otherwise run `DSH_HOME=<home> system host`
(Ctrl-C to stop). Allow ~100 bytes total for the longest socket path,
`operator/host.sock` ([ADR-0016](../decisions/ADR-0016-the-gate-is-enforced-by-reachability.md)).
The Host creates its directory on startup.
