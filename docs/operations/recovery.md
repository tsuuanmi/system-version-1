---
type: operations
status: active
reviewed: 2026-11-29
summary: Backing up, reading logs, and what to do when the Host or a check fails.
covers: [packages/cli/src/host-program.ts, packages/cli/src/io.ts, packages/doctor/src/store-check.ts]
related: [architecture/host]
---

# Recovery

Part of the [runbook](README.md).

## Back up and restore

Only the store records Item completion. [Stop the Host](install-and-update.md#stop-restart-status)
(`systemctl --user stop system`), then snapshot together:

- `$DSH_HOME/system/state.sqlite` with its `-wal` and `-shm` files;
- the attachment store the profile configures (`$DSH_HOME/attachments`);
- the remaining durable state under `$DSH_HOME/system`, including repository policy.
  Exclude live browser profiles and custom `profileDir` paths as described in
  [web Accounts](accounts-and-workers.md#the-web-account); sign in again after restoration;
- the repositories, at the same absolute paths: a git-tree Artifact names its
  repository by absolute path, and the pinned refs live in them.

Restart with `systemctl --user start system`. [Code rollback](releases.md#rollback)
doesn't restore data.

**Restore:** stop the Host, replace the entire set at the same paths, restart, then run:

```
system doctor --store
```

This read-only check can run alongside the Host. It folds all Work and Artifact
records, checks references (including `inputs` and `lineage.supersedes`) and
verifies each full blob against its digest. It prints counts and one line per
problem, exits 0 only if clean and makes no repairs.

## Logs

`journalctl --user -u system` (add `-f` to follow).

## Host not running

The CLI exits 69 for waiting commands, 1 otherwise, if nothing answers at
`$DSH_HOME/system/host.sock` (or `operator/host.sock` for an operator command):

```
system: the System Host is not running for <home>: systemctl --user start system (or run: system host)
```

1. `systemctl --user status system`: is it `active`? If not, start it.
2. If it failed, read `journalctl --user -u system -e`. A missing `claude`,
   `codex` or `git` is a `PATH` captured at init that no longer holds: run
   `system init` again from a shell that has them.
3. `Node >=24.9.0` errors: `system` runs the newest Node 24 under
   `~/.nvm/versions/node/` by itself; with none, install one (`nvm install 24`).
4. `another Host already runs for <home>`: one is running, perhaps one in a
   terminal. Stop it; there is one Host per home.

## The Host is not answering

`system: the System Host for <home> is not answering (...)` means the socket
connected but neither the call nor `host.alive` pings got a reply for 10 minutes.
A slow, responsive call continues.

**Check `system work list` before resubmitting.** Each write gets a fresh `commandId`
and retries once with the same ID to avoid duplicate effects.

All commands and `system mcp` reconnect through unit startup or restart. Otherwise
an unresponsive Host fails commands immediately, with these exceptions:

- `system work wait` backs off until reconnection. Its only limit is `--timeout`;
  expiry while unreachable exits **69**, not success. Work may still run. Wait again
  or check `system work list` ([exit codes](../../packages/cli/README.md#commands)).
- `system items carry --schedule <file>` waits up to 5 minutes at pass start,
  then notifies and exits 1 ([scheduled session](scheduled-session.md)).
- Followers of `submit`, `run`, `retry`, `approve`, `deny` `milestone merge` or `cancel --wait` wait
  while the unit starts, restarts or stays active. Two consecutive `failed` or
  `inactive` readings exit **69** without losing Work. Start the unit, then run
  `system work wait <id>`. Without a unit, followers fail immediately.

1. `systemctl --user status system` and `journalctl --user -u system -e`: is
   the Host alive, and busy or stuck?
2. `system doctor` boots DSH beside the Host and says whether it answers,
   and lists the rows of this composition as the Loader holds them.
3. If it is stuck, `systemctl --user restart system`; what that loses and what runs again is in
   [Stop, restart, status](install-and-update.md#stop-restart-status).

## A check the base fails too

After a required check fails, compare it with the base:

- **Base passes all failed checks (i-43):** retry the change once. Success is
  `pass` with `flaky` and the original evidence; another failure is `fail`.
- **Base also fails (sc-13):** retry both once. If the change passes, return
  `pass`; if only the base passes, return `fail`. If both still fail, `checks`
  returns `inconclusive` (`<check>: the base fails it too`) with all evidence.
  Work is **held** before `publish`.

`system work report` classifies the hold in order: `base-broken` (all four exits,
signals and output signatures match), `load` (`some avg10` in `/proc/pressure`
exceeds `loadPressureMax` at check start or decision), otherwise `unstable`.
The hold doesn't count toward an Item's two failed Works.

Inspect base runs with `system work show <id>` (`--ndjson <id>...` for several).
`system approve <work> --reason ...` permits publish and merge;
`system deny <work> --reason ...` fails the Work.

## A check that fails again on the same change

If a check reopens `implement` and nothing changes, [`retry.rerunUnchanged`](../architecture/workflow-composition.md#the-implemented-vocabulary-systemworkflowv1)
(sc-9) retries once, separately from [sc-13](#a-check-the-base-fails-too).
A pass continues Work and appears as flaky in `system work show <id>`.
Another failure is `inconclusive`: both runs remain as evidence and Work is **held**.

- Continue: `system approve <work>`.
- Fail: `system deny <work> --reason ...`.
- Recheck: `system work retry <id> --step <verify step>`. A human must type the
  Work's short code at a terminal; agents and scripts cannot, even over `host.sock`.

## A Gate path change is held

Gate paths require `system approve <work>` once per commit, not per re-merge.
See [Approval scope and `approve`/`deny` output](using-system.md#using-system-from-an-agent).

## Errors

An error is one line, `system: <message>`, never a stack. `SYSTEM_DEBUG=1`
prints the stack as well.
