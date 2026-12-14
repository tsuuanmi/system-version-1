---
id: RES-0056
type: research
status: active
date: 2026-12-14
summary: The triage ledger of the scheduled research Schedule (system-research, ADR-0046) - one row per Finding a report proposes, with its Anchor, how it was checked and what became of it (Item, rejected, duplicate).
related: [RES-0048, RES-0050]
---

# Research: findings of the scheduled research, triaged (from 2026-12-14)

**Evidence for decisions, not decisions.** The Schedule `system-research` (ADR-0046) asks one question an hour with
the Workflow research-lanes; a report never becomes an Item by itself. A caller session reads the reports when the
operator asks and writes one row here per Finding, so a later session does not judge the same Finding again
(operator, 2026-12-14). After about a week the share of Findings that became Items decides whether the reports need a
structured `findings` output (option B of the thread of 2026-12-14).

## How a Finding is triaged

1. Its excerpt still holds at the tip of `dev` (`git grep -F` on the fetched branch); otherwise it is `stale`.
2. It does not break a Product invariant of AGENTS.md; otherwise it is `rejected`, naming the invariant.
3. A claim that something is slow is measured on the live Host before it is believed; a claim of a failure names how
   it happens.
4. It is not a row already here (same file and excerpt); otherwise it is `duplicate`, naming the row.
5. What survives becomes an Item written with the skill item-line, and the row names it.

States: `item <id>`, `rejected`, `stale`, `duplicate <row>`, `open` (not yet judged).

## Ledger

| Date | Work | Finding (file: excerpt) | Lanes | Checked | State |
|---|---|---|---|---|---|
| 2026-12-14 | work:1d13e017 | `packages/install/src/release.ts`: "const record = await host.call('work.show', { workId: listed.id })" - Work records read one by one make release preparation slow | both | measured: `work.list` 53 ms, `work.show` on all 2,753 Works 0.77 s in all | rejected: not slow |
| 2026-12-14 | work:1d13e017 | `packages/install/src/update-command.ts`: "const child = spawn(command, args, { cwd, stdio: [stdin, 'pipe', 'inherit'], env })" - a timeout on every update subprocess | both | AGENTS.md, No petty failures: no total-time limit | rejected: breaks an invariant |
| 2026-12-14 | work:1d13e017 | `packages/install/src/release.ts` revert warning - a compatibility gate for record schemas on revert | both | the two-release rule for a new key (AGENTS.md) already keeps a revert readable | rejected: covered |
| 2026-12-14 | work:1d13e017 | `packages/install/src/update-command.ts`: "const waitMs = (at >= 0 ? Number(args[at + 1]) : 75) * 60_000" - `--wait Infinity` is accepted | B | operator input only | rejected: low value |
| 2026-12-14 | work:1d13e017 | `packages/install/src/release.ts`: "await git(repository, ['branch', '--force', branch, commit])" - local and remote release branch can disagree after a failed push | A | running prepare again resets and pushes the same branch | rejected: idempotent |
| 2026-12-14 | work:1d13e017 | `packages/install/src/update-command.ts`: "if (error instanceof Error && (error as { code?: unknown }).code === UPGRADING) other?.()" - distinct reasons for a failed probe | B | diagnostics only, no failure seen | open |
