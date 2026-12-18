---
type: operations
status: active
reviewed: 2026-11-27
summary: Updating the installed release, rolling it back, and the dev branch.
covers: [packages/install/bin/update.mjs, packages/install/src/release.ts]
decided-by: [ADR-0008, ADR-0014, ADR-0019]
---

# Releases

Part of the [runbook](README.md). For *stable* qualification, see the
[stable release gate](../requirements/stability.md).

## Upgrading

`system update [--wait <minutes>] [--to <release>]` installs checked code
from `main`. One updater per install: `~/.system/update.lock` records PID and
commit. A live holder blocks another update (exit 1, no changes). A malformed
lock is reported and left intact.

**Before switching `current`**

1. **Fetch and drain.** Skip an already-current commit unless an install check
   is pending. For new code, `~/.system/upgrade-hold.json` records commit, PID
   and start time. New Worker attempts pause while running ones finish during
   build and checks. Verify and effect attempts can start. The updater removes
   the hold even on failure. The Host logs timing and ignores holds for a dead
   updater or its own commit.
2. **Build.** In a separate `releases/<commit>` worktree, run
   `corepack pnpm install --frozen-lockfile` and `corepack pnpm build`.
   Only the latest `~/.system/build-cache/<commit>-<lockfile hash>` survives,
   replaced atomically. On a hit, hardlink `node_modules` (copy across devices),
   copy `packages` including `lib/` and `*.tsbuildinfo`, then confirm with
   `corepack pnpm install --frozen-lockfile --offline` instead of `pnpm build`.
   A failed copy triggers a normal build. Checked releases stay independent
   and immutable.
3. **Validate the entry.** Even without a Host unit or on first install,
   require `packages/cli/package.json`'s `bin` and its built file. Run
   `node <entry>`. If moving it, keep a forwarder at the old path for one
   release so the previous updater works (N-1).
4. **Test the profile.** With a Host user unit, use its `system init` overlays:
   `node <entry> --patch <overlay> --dump-config` then `--check-config`.
   Dumping alone doesn't validate. The check resolves plugin `config` against
   `Config` schemas, skipping disabled plugins, expressions (`!!js`) and
   unloadable modules. Either command failing prints output and exits 1.
5. **Check the release.** Pin the Task base to the target commit. First install
   checks everything; otherwise `paths` selects changes from the running release.
   With `repo-checks-release-v1` the updater writes a Workflow for `release`;
   otherwise `packages/workflows/verify.yaml` uses `pull_request`.
   `upgrade` and `install-guide` use `on: [merge_group, release]` with path
   filters and can reuse a pass for the same tree ([ADR-0014](../decisions/ADR-0014-checks-in-tiers-by-event.md),
   inst-4). `system work report` counts release failures as late-caught defects.
6. **Read approved policy.** Except on first install, both `update` and
   `update --to` require `system repo config show <repository> --approved`
   to return a `checks` list. Failure exits 1.

Failures here leave `current` unchanged. Both release and `afterInstall` checks
print their Work IDs. Trust the recorded state, **not** the `work submit` exit
code. Only `succeeded` passes. `failed`, `cancelled` or `held` include any
recorded reason. Missing IDs, unreadable Works and `--wait` without a new
event fail closed.

**Switch and verify**

1. Write `~/.system/bin/system` and link `item-line` into `~/.claude/skills`
   ([Install and start](install-and-update.md)). Atomically replace `current`
   and contact the Host from the new client. The [Host](../architecture/host.md#upgrading-on-new-code-d)
   drains remaining attempts, starts no new ones and restarts. Submitted Works
   can wait. Logs show hold start and post-switch drain time.
2. Wait up to `--wait` (default 75 minutes) for the new Host. A draining
   `UPGRADING` response resets the timer and prints one notice; `REFUSED` and
   `NOT_ALLOWED` don't. Timeout restores `current` for the unit's next start.
   On upgrade or rollback, an unloadable probe restores it immediately and
   reports the error. If `systemctl --user is-failed system` detects failure,
   restore immediately, run `reset-failed` and `start` and print the journal tail.
3. Run any approved `afterInstall` checks as a `release.install-check` Work
   with installed `system` on PATH. Failure names the check, restores `current`
   and requests the previous Host. Keep only current and previous releases.
   An unreadable `.git` file preserves that release with a warning; cleanup continues.

During restart, `system` reports once on stderr and resets its 3 s timer on
each `UPGRADING`. The updater's probe receives refusal immediately, `system mcp`
after 3 s. Reads still work. Retry writes rejected on a read-only connection
after restart. **`systemctl --user restart system` interrupts attempts.**
A development Host restarts after a build, never while `corepack pnpm build`
holds `.building`.

**Interrupted updates** ([Install record](../../GLOSSARY.md))

`~/.system/pending-install-check.json` tracks the target commit. A new target
replaces the record; success removes it. Resume the same target without
repeating valid steps:

- `built`: `releases/<commit>` still exists.
- `profile`: unit and overlay hashes match.
- `task` and `releaseCheck`: stored Work Verdict passed with the same criteria,
  event and running release.

Before switching, record `previous`, `workflow` and `installCheck: pending`.
A live updater owns the check. If killed, the Host starting on that commit
runs `system update --finish-pending` with the same rollback behavior.
Rerunning `system update` also finishes an abandoned check and records its
PID to prevent duplication.

If startup fails, roll back and clear those three fields, retaining earlier
steps. If the check fails, roll back, clear `previous` and `workflow` and
retain `installCheck: { work, verdict: 'failed' }`.

A release is cut at one commit of `dev` ([ADR-0019](../decisions/ADR-0019-a-release-is-cut-at-a-commit.md)):

```
system release prepare <commit> > report.md
gh pr create --base main --head release/<commit> --body-file report.md
```

1. `system release prepare` pushes `release/<first 7 hex of the commit>`
   at a first-parent `dev` commit. Use that short suffix for the PR head.
   If any remote `release/*` isn't an ancestor of `main`, inspect it before
   overriding with `--allow-pending`. Later `dev` changes won't move the PR.
2. Review the Markdown report on stdout: `main..<commit>` Items and Works,
   Account and cost (`work report`), Escaped defects, `Docs-Unchanged:`
   waivers and sensitive paths. "How to revert" gives `system update --to <commit>`
   for the release `~/.system/current` runs, **not** a schema rollback.
3. The caller opens the PR; the Operator merges; then run `system update`.
   Preparation does neither. Changes under `packages/verifiers/src`,
   `packages/effects/src` or `packages/workflows/*.yaml` require the Operator
   or explicit `system release approve <commit>` ([delegation](../../PLAN.md)).
   `system work report` lists violations in `releaseViolations`.

**Docs impact:** [CI](../../scripts/docs.py) fails when a changed `covers:`
path lacks a matching doc update. If the doc remains true, use a
`Docs-Unchanged: <path> — <reason>` commit trailer or
`docs-unchanged: <path> — <reason>` in the PR body
([governance](../governance/documentation.md)). Work `docs` checks already
read `<base>..HEAD` trailers; release doesn't reset them. Body edits alone
don't rerun CI: close and reopen the PR.

## Rollback

**Rollback switches code, not records or schema.** List targets with
`ls ~/.system/releases`. `system update --to <release>` accepts a kept commit
or unique prefix of at least seven characters. Missing releases fail without
changes; the current release is a no-op. No fetch, build or release check.
A built CLI is required. The same pending record, drain, Host wait and
`afterInstall` apply. Failure switches back; verification may add a check Work.

Before switching, the target's `doctor --store --json` reads alongside the Host:

- Nonempty `unreadable`: report Work or Artifact IDs and "needs a newer release",
  exit 1 without changing the Host or `current`. Update forward or wait for
  the Work to finish on newer code. Damaged blobs alone don't block rollback.
- Missing field or failed probe: "the release cannot say whether it reads the
  store; going on". **Rollback proceeds unprotected**, including targets at
  or before the original check's release.

`packages/install/bin/upgrade-rehearsal.mjs` reverts and reads a newer Work
with the previous CLI, naming it on failure. It injects a future key to test
refusal unless the last release lacks `packages/work/src/tolerant.ts`.

```
system update --to <commit>
```

Wait for attempts to drain (`--wait`). Forced restart interrupts them.
See [recovery](install-and-update.md#stop-restart-status) for automatic retries
versus `system work run`. Inspect schema changes with
`git diff <commit>..<later> -- packages/work/src/record.ts packages/artifacts/src`.

### A revert past `check-run@2` (Item i-133; RES-0055)

**Do not roll back across i-133 while `check-run@2` records exist.**
`doctor --store` misses this incompatibility. Each new `code.required-checks`
record references two `check-output@1` blobs. The older reuse index and
`failedBefore` read every `check-run` but know only `check-run@1`, so `@2`
raises `unknown-kind` and blocks checks.

## The dev branch

System's [merge queue](../../packages/effects/README.md) integrates one change
at a time ([ADR-0008](../decisions/ADR-0008-dev-integration-branch.md)).
Publish failures identify conflicts or failed merge checks. Requiring PRs in
`dev` protection would block the push. Removed `mergeBatchSize` prevents Host
startup if still configured (ct-4).

For manual pushes, enable fast checks with `git config core.hooksPath scripts/hooks`
(`scripts/hooks/pre-push`; one-time bypass: `git push --no-verify`). The hook
only checks nonlocal, non-`file:` `origin` URLs and clears inherited repository
`GIT_*` variables. System publishes from attempt worktrees with
`core.hooksPath=/dev/null`. Sandbox isolation separately blocks linked worktree
writes to the main repository's `config` and `hooks/`
(iso-1, `packages/runtime-cli/tests/sandbox.test.ts`).
