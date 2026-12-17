# scripts

Scripts that the checks (the repository's config in the Host's store, `system repo config show`), the git
hooks, the install or a systemd unit run by path. This README does not list them:
the header of each file says what it does.

- **A path here is an interface.** [bootstrap-plan.ts](../packages/bootstrap/src/bootstrap-plan.ts),
  the stored checks, [.github/workflows/docs.yml](../.github/workflows/docs.yml)
  and `packages/bundle` name files in this directory, and an installed release or a
  unit file may too. Moving or renaming one changes those; a new script is added
  with the caller that runs it.
- **The pre-push hook** is `scripts/hooks/pre-push`. Enable it once per clone with
  `git config core.hooksPath scripts/hooks`; skip it once with `git push --no-verify`.
  It runs, in order, `docs.py check`, `pnpm build` (the typecheck reads built declarations), `pnpm typecheck`, `scripts/unit-affected.ts`, which runs the tests of the
  packages affected since `origin/dev` (all when it is missing), `scripts/lint-affected.ts` on the same selection and `pnpm format:check`; there is no STATUS check.
- **`scripts/unit-affected.ts`** is the `unit` check of the stored config: it selects the packages changed
  since `$SYSTEM_CHECK_BASE` and those that depend on them (every package for a root file), prints them and runs
  their tests in one `node --test` as the `test` script does (both read the exclusions from `scripts/test-sets.json` through `scripts/test-sets.ts`, which also gives the `smoke`, `smoke:full` and `test:web` scripts their files). **`scripts/lint-affected.ts`**, the `lint` check, runs
  eslint on the same selection; both select with `scripts/affected.ts`.
- **`scripts/mcp-client-probe.mjs`** is a hand-run probe, not a check: a client under test starts it (`claude mcp add`) and the log it writes shows whether the client sends the MCP Tasks extension, declares elicitation (form, url) and answers a form elicitation inside a plain `tools/call` (`probe_confirm`).
- **`scripts/*.ts` run by Node's type stripping** (`node scripts/<file>.ts`): no build
  step, so they use erasable TypeScript syntax only (no enums, no parameter
  properties) and import with explicit extensions.

## Cloud tests

For the full account-free suite, use **Actions → Build → Run workflow** on
the candidate branch or tag (once [Build](../.github/workflows/build.yml)
is on the default branch). Supply the full SHA of the released `origin/main`;
on `main` itself, supply the preceding release SHA, not the candidate.
Check the run's commit: a PR run tests GitHub's synthetic merge, not the branch tip.
Manual runs also gate the install-guide and upgrade/rollback rehearsals.
These build throwaway installs; nothing is deployed.

[Runner prerequisites](ci-prerequisites.sh) run before the test jobs on disposable
GitHub-hosted Ubuntu VMs, **not** on an operator machine. Setup downloads tools
and dependencies. The tests use disposable Hosts, local fixtures and fake Workers,
not live providers. A passing run does not qualify a signed-in Account.
