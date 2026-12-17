---
id: ADR-0053
type: decision
status: proposed
date: 2026-12-17
summary: "`system init` and `system update` link a short, declared list of System's skills (`HOME_SKILLS`: `item-line` and the new `lean-change`) into both `~/.claude/skills` (Claude Code) and `~/.agents/skills` (Codex and other agents), through `current`, only over nothing or a link into the install and only when the release becoming current has the skill; `lean-change` distils Ponytail's coding rules (MIT, attributed) into one skill; Ponytail's review, audit and orchestration skills are not adopted because System's Workflows and craft already cover them; System Workers see none of these skills."
related: [ADR-0029, ADR-0005, ADR-0015, ADR-0044]
---

# The install links a short list of generic skills

**Proposed 2026-12-17; implemented in the change that adds this record.** The operator asked on 2026-12-17 to take the
useful engineering practice of [Ponytail](https://github.com/DietrichGebert/ponytail) (evaluated at commit
`c01848810e995f356b91dfcf5d1d24fa8c5dda67`, 2026-12-14) into small skills that every new agent session finds,
installed through System's install and update. This extends decision 5 of
[ADR-0029](ADR-0029-an-item-line-rests-on-checked-anchors.md), which links one skill into one directory.

## Context

What Ponytail has, against what System already has:

| Ponytail | What it does | Already in System | Taken? |
|---|---|---|---|
| [`skills/ponytail`](https://github.com/DietrichGebert/ponytail/blob/c01848810e995f356b91dfcf5d1d24fa8c5dda67/skills/ponytail/SKILL.md) | Smallest complete change: does it need to exist, reuse the codebase, the standard library, an installed dependency, then the least code; finish callers and tests; never cut validation or security | AGENTS.md "Stay changeable" (prefer deleting) and "Config-first" in System only; `implement.md` (refactor only what the change touches, no compatibility layer unasked); nothing in other repositories' sessions | **Yes**, as `lean-change`, without the levels and the always-on mode, and with tests left to the repository's rules |
| [`skills/ponytail-review`](https://github.com/DietrichGebert/ponytail/blob/c01848810e995f356b91dfcf5d1d24fa8c5dda67/skills/ponytail-review/SKILL.md) | Review a change: bug, risk, scale, missing test, speed, lean; a finding needs a concrete case | [`review.yaml`](../../packages/workflows/review.yaml) (four angles, each finding checked against the checkout, confirmed or plausible), `mattpocock-skills:code-review`, `craft:verify` | **Only its lean lens** (delete, reuse, native, yagni, merge) and the concrete-case rule, as one section of `lean-change` |
| [`skills/ponytail-audit`](https://github.com/DietrichGebert/ponytail/blob/c01848810e995f356b91dfcf5d1d24fa8c5dda67/skills/ponytail-audit/SKILL.md) | The same over a whole repository | [`maintain.yaml`](../../packages/workflows/maintain.yaml) (docs, code, tree; each finding proven, then fixed) and `review.yaml` on a repository | No: no distinct use |
| `ponytail-task-to-pr`, `-debt`, `-gain`, `-help`, `hooks/`, the session board and usage ledger | Autonomous Task-to-PR loop, debt list, savings ledger, lifecycle hooks injecting the rules | System's Works, Items, `work report` and usage records | No |

Ponytail's [benchmark](https://github.com/DietrichGebert/ponytail/blob/c01848810e995f356b91dfcf5d1d24fa8c5dda67/benchmarks/results/2026-10-07-agentic.md)
(585 headless Claude Code sessions, 39 tasks, no shell) reports 53% fewer lines and 26% lower cost than no skill, with
hidden checks level (87/90 against 86/90). That is evidence from its environment, not a promise for System's Works,
which run test-first with a shell and required checks.

Where sessions look for skills, checked on 2026-12-17 with Claude Code 2.1.346 and codex-cli 0.171.0 in temporary
homes (a symlinked skill directory, a broken link beside it):

- Claude Code reads `~/.claude/skills`, or `$CLAUDE_CONFIG_DIR/skills` when that is set, and not `~/.agents/skills`.
  A fresh `claude -p` lists the skill in its `init` event and `/lean-change` loads its body from the link.
- Codex reads `~/.agents/skills`, and not `~/.claude/skills` (`codex debug prompt-input` lists the skill).
- Both follow a linked skill directory and skip a broken link without an error.
- A System Worker runs with `HOME` set to its attempt's throwaway directory (`baseEnv` in
  `packages/runtime-cli/src/runtimes.ts`; Codex also gets a fresh `CODEX_HOME`), so it sees no skill of the user's.
  An Account's `claudeHome` is only where its quota is read.

## Decision

1. **One list, in the install.** `HOME_SKILLS` in `packages/install/bin/service.mjs` names the skills the install links:
   `item-line` and `lean-change`. A skill goes on it only when it is useful in any repository's session; the other
   skills of `.agents/skills/` stay for this repository.
2. **Both directories, through `current`.** `linkSkills` (it replaces `linkItemSkill`) makes
   `<home>/.claude/skills/<name>` and `<home>/.agents/skills/<name>` links to `<install>/current/.agents/skills/<name>`,
   so a switch of `current`, an update or a revert changes the skill every session reads, with nothing copied.
3. **Only what is ours.** A link is written only over nothing or over a link whose text resolves into the install,
   decided from `readlink` without following it; a directory, a file or another link is left and named in one log
   line. The release becoming current must have `.agents/skills/<name>/SKILL.md`, or the link is not made and the
   line says so. A failure of one link is logged and the others go on; init and update never fail for a link.
4. **`lean-change` is guidance below the rules.** It defers to the repository's `AGENTS.md`, its decision records,
   a Workflow's instructions and `craft:test` and `craft:verify`, and never lowers a test or a check they ask for.
   It is a skill a session loads when its description fits or when asked (`/lean-change`); no hook, global
   `CLAUDE.md` or `AGENTS.md` injects it.
5. **Workers are unchanged.** No Workflow, prompt, Account home or sandbox changes. Whether a Worker should get
   `lean-change` is a later decision, after the evaluation below.

## Consequences

- The install now writes, outside its own directory, up to four links it owns in `~/.claude/skills/` and
  `~/.agents/skills/`. `item-line` also appears in `~/.agents/skills/`.
- A release that adds a skill to the list is linked by the `system update` or `system init` that runs a release
  with the new list; the update that installs the first such release runs the previous release's list, so the new
  link appears at the next update or `system init`.
- A revert, or an update that switches back after a failed check, can leave a link to a skill the current release
  lacks. Both runtimes skip it; the next update to a release with the skill makes it live again.
- Any link into the install counts as the install's, as in ADR-0029: a hand-made link at one of these names to
  another skill inside the install is replaced. A link through another path to the install is not recognised and is kept.
- A name removed from `HOME_SKILLS` keeps its link until the user removes it.
- With `CLAUDE_CONFIG_DIR` set, Claude Code does not read `~/.claude/skills`; link the skills there by hand.
  Antigravity's skill directory is not covered.
- The skills are generic and could move to the [craft](https://github.com/tsuuanmi/craft) plugin, which would serve
  sessions on machines without a System install; they stay here, where the install keeps them in step with the release.

## Evaluation (proposed, not run)

Whether `lean-change` helps System's Works is unmeasured. A bounded comparison: 8 to 12 Items from the backlog of
System and one research repository (bug fixes, small features, one cleanup), each run as a `develop` Work twice from
the same base commit, on the same Account tier and model: once as today, once with the Task's instructions naming
`lean-change`'s text. Read from what the Host already records (`work show`, `work report`, the Work's change
Artifact and usage): lines added and deleted, files changed, required checks passed at the first attempt, retries,
tokens and cost, time to a verified result, and Escaped defects recorded within two weeks. A smaller diff counts only
where the checks pass at the same rate; the result decides decision 5, not this record.
