---
id: RES-0015
type: research
status: active
summary: What System can port or learn from Orca (stablyai/orca, MIT) in four rounds - round 1 (2026-11-26, commit 196cf89, nine Research Works and five subagent studies), round 2 (2026-11-26, the day's own failures, six Works and seven studies), round 3 (2026-12-07, nothing to port) and round 4 (2026-12-10, commit b3008630, fourteen Works and an upgrade plan) - with the Items the operator settled from them and what was not taken.
related: [ADR-0003, ADR-0011, ADR-0015, RES-0022, RES-0057, RES-0047, ADR-0012, ADR-0013, ADR-0020, ADR-0028, ADR-0029, ADR-0039]
---

# What System can take from Orca

**Research as of 2026-12-10; evidence for a decision, not the decision.** One record of four rounds of the study of
Orca, ordered by subject. It replaces three records (RES-0016, RES-0046 and the first form of this one; the ledger
holds their last commit). Where a later round corrected an earlier statement, only the later form is kept and the round
is named. The operator's decisions are in [What the operator settled](#what-the-operator-settled); every other
candidate is open. See [round 5](#round-5-source-to-package-portability-map-2026-12-18) for the current portability map.

Orca is an Electron "agent IDE" that runs Claude Code, Codex and other agent CLIs, with coordinator/worker
orchestration, bots fed from Slack, Linear and GitHub, automations and multi-account quota. MIT, Copyright 2026
Lovecast Inc.; about 32,600 tracked TypeScript files at round 1. Code copied from it keeps the MIT notice and the
commit, as pstack's does (PLAN section 0).

## Sources

| Round | Date | Orca commit | System commit | How it was studied |
| --- | --- | --- | --- | --- |
| 1 | 2026-11-26 | `stablyai/orca@196cf89e5fc6fde04b6c5e007001fd1a1919d497` | `dev` `b0162e4` | nine Research Works, five read-only subagent studies, the operator's grilling |
| 2 | 2026-11-26 | `196cf89` | the stored Artifacts and records of that day | six Research Works, seven subagent studies, a scan of the stored Artifacts |
| 3 | 2026-12-07 | `f322e816` | records of 2026-11-26 to 2026-12-08 | four read-only lanes (branch `docs/orca-study-round-3`, commit `bb37627b`; pull request #970, closed) |
| 4 | 2026-12-10 | `stablyai/orca@b300863024c281fd0cdbb4738b270afd61195a9e` (948 commits after round 3, 5,299 after round 1) | `dev` `aa10b685`, live Host release `aa10b685` | fourteen Works, four Sonnet fact sheets of System, the operator's grilling |

Rounds 1 and 2 ran a repository-only variant of `workflows/research-source.yaml` (`web.search` dropped so that Codex
Accounts qualify; verifier `research.citation-check`, `citations-v3`) on a Task whose base is the Orca commit. Round 4
ran a Workflow file kept outside the repository (`orca-source`, spec `sha256:2091c006fd2f`: one `investigate` step
with `repo.read` and `tier.frontier` on a clone at the commit, then `research.citation-check` version 7 with
`citations-v5` on pinned `raw.githubusercontent.com` URLs), and two web questions. A citation check confirms that a
quote stands at its URL, not that the claim built on it is true (RES-0057 V-06). The study's questions to a Work in
rounds 1 and 2 are listed in the next section. Nothing in Orca was run in any round and no candidate was built or
tested; sizes are estimates. In round 1 the briefs described lim-1 and mcp-1 as open, from STATUS.md's checkboxes;
`system status` reads them as done, so every round-1 recommendation was checked against System's code at `b0162e4`
and what System already has is listed under [Orca and System](#what-orca-is-in-systems-terms).

## Evidence

A report marked *unverified* failed its citation check on bookkeeping only (a source cited but missing, or listed but
never cited) and is used as such. The Worker (Runtime/Account) of each Work is in its Work record.

| Round | Question | Work | Verdict | Report |
| --- | --- | --- | --- | --- |
| 1 | Orchestration (tasks, dispatches, gates, recovery) | `work:c7522776-844b-5645-940a-9fa0ed64db2a` | pass | `sha256:ee9f9fa425e850b4facfb524b02da225122f7520a035e4fb85ba595bc14de2d0` |
| 1 | Accounts and quota | `work:db35ed84-5be5-57e3-a167-b97869ab6c30` | pass | `sha256:94c48600da9f67378fcbb44487b5dce9387880865034b175097142a38a860cd2` |
| 1 | Engineering process | `work:3a672ce4-a44e-5446-b302-0f8465a2a316` | pass | `sha256:58d14726c9a8a60234eba32f794600ff43293447cde66538978eac96765a70da` |
| 1 | Worktrees to pull request | `work:32b85577-0c73-5934-b560-a02de317c306` | pass | `sha256:570784223f10b6bac16aeff187fc9c9036ee647b055f12e7580c7392495b4e61` |
| 1 | Bots and evaluation harnesses | `work:a0a91e22-fe2d-549b-af12-a66dab429693` | pass | `sha256:125a7143a508ee5ad9704ef9489f8118f05d348e48729cf5b463282f16d02e2b` |
| 1 | Launching and supervising agent CLIs | `work:a5202a84-2c9b-5215-ad9c-7c585f8469b6` | pass | `sha256:e8046c887b6b11e3297c83acfeead5b2f12cabc6962970fdaa8e7461ac17080a` |
| 1 | Durability, recovery, update | `work:6455a2e8-69a2-5f57-9f1d-c3af5cc88ba4` | pass | `sha256:29af2ffe4a4208af1b3dfccb88a37822f2809f1a1e6611db32bb422a87457d8d` |
| 1 | Automations, skills, plugins | `work:a5920959-4a14-5d7f-993a-b111ff62b9df` | fail (unverified) | `sha256:6344c312a1b9b64c31d43b666ca72a8fd1a9e6f80bef556290864ceb33257cff` |
| 1 | Remote hosts, credentials, authority | `work:afd8bdd1-b5c3-5402-8e96-933f1354602b` | fail (unverified) | `sha256:d084e5eef453f97cffa8da2c34a5ca149828f5ab3773acc6a6ee1f3ec8de3170` |
| 2 | Parallel workers and conflicts | `work:7fda0a3e-13cc-5c89-a0b5-69ef27fc3dcb` | pass | `sha256:59090cac12ed5704fe24cb736eebf38906e37bb553fc691122aa03524d019a1b` |
| 2 | Worker preamble and completion | `work:b96e99db-95d1-5d11-9527-0318f49000c3` | pass | `sha256:4c9aad8d452c5e73ab8872c3166863cd620a2334b1d13ef2d65a2e7c232e641e` |
| 2 | Evaluation harnesses | `work:3a32be7d-98ce-5d5c-8ad3-1568684e3a1c` | pass | `sha256:0fd7f427b7bbd0985450ab9b3cc330aced986aa62b59faa34375289b95a698ea` |
| 2 | Cost accounting | `work:4dff39db-e815-5eb4-94e4-962bb6d4cda8` | pass | `sha256:322d261ec497373d03657976ff6ad829e5a67c2d8d4ce37e6104a1399946a9a4` |
| 2 | Skill guides and agent instructions | `work:c836eda2-4aa2-5c0b-b822-16c71f73de8f` | pass | `sha256:12d0c05a0844b7aaabfac8b6c3f8abbe329fb7026b9c1031856432022a5e60a1` |
| 2 | Keeping docs current | `work:a5d7f83e-3484-5f38-9a12-8728ddaeef60` | fail (unverified) | `sha256:bb38aef644c534b09a8bfb7991fb3c478150ef8a0041d94b4d9402327fde5cc4` |
| 4 | Sessions and stored history | `work:d5e48756-210f-5971-9064-1df175aba45e` | pass, 36 of 36 | `sha256:d1118e0b85da` |
| 4 | Agent protocols (ACP, stream parsers) | `work:ae8d0813-485a-51eb-8977-febbaf4cbe47` | pass, 45 of 45 | `sha256:e9f71b437440` |
| 4 | Quota, usage and cost | `work:dc788bee-3787-5d92-9e32-26b58287f58d` | pass, 34 of 38 | `sha256:7e85373bfb7e` |
| 4 | Automations and schedules | `work:ef75d3ab-66b2-5b31-82ab-b90b1b917244` | pass, 48 of 48 | `sha256:0263f1e05abf` |
| 4 | Coordination and planning | `work:b9d51ba6-c4fd-555a-a568-fd2bebd2fdaf` | pass, 38 of 38 | `sha256:608eae7877a6` |
| 4 | Working environment and its doctor | `work:5156f831-42a7-5b39-999a-1767ab67999e` | pass, 55 of 56 | `sha256:abfd235fe34a` |
| 4 | Approvals given from afar | `work:9691b8ce-3ac0-5a77-b17e-101408be756f` | pass, 41 of 41 | `sha256:612d654aa606` |
| 4 | Orca's own process and tests | `work:6afaae0d-5447-5a02-884a-d54e77750017` | pass, 28 of 28 | `sha256:0cd6324f7418` |
| 4 | Skills, MCP and plugins | `work:c1624e29-f339-5f8f-a530-62e573d7e15b` | pass, 72 of 74 | `sha256:0712583b3713` |
| 4 | Crash, restart and update | `work:ff63e3eb-c418-5381-9805-86da79a21887` | **fail twice** (57 of 60; see [the citation check](#the-citation-check-and-the-failure-count)) | `sha256:c3eb27023fba`; the check's evidence `sha256:739dd73e2d42` |
| 4 | Research and analysis tools | `work:3855eb2d-01cc-500b-9e7c-a547de3293d2` | pass, 30 of 30 | `sha256:c4e9e5890390` |
| 4 | Releases of December (web) | `work:4549528c-d182-5501-9a0e-609a88c4ef59` | pass, 4 of 4 (thin) | `sha256:761b609e8668` |
| 4 | Another machine over SSH (added after the operator asked) | `work:555b82c0-39bf-537c-80ed-e4980e1ec752` | pass, 47 of 47 | `sha256:01b7114566ec` |
| 4 | What users report (web, two lanes) | `work:2c7b00ed-eb22-5355-bc42-cabd2d9d5b65` | pass, 34 of 36 | `sha256:bbf7cce5ba45` |

Subagent studies (no citation check, file and line references only), stored as Artifacts. Round 1: CLI and MCP
surface `sha256:139aaf9dae8f20e693cbab9a5503a964fe2d45db02718258c81d5f8fb0dd4d77`; conversations and memory
`sha256:47d3f2ddef4b3591aafeb7eaf31d5fed5e77c5e0e487d24120c66e539c364001`; attention and mobile
`sha256:b7ec53ac5bd71b5ad84f83de2a705065f8c97db0f73ab9412d0003dc1dda206b`; git history
`sha256:5c23113046fb9c3ee6faa1bf30ff6754f51a74fb38911c07a18709a32d8efad6`; docs and design review
`sha256:199a9f1e3f409fa1e6d620c5dd4687e59405340c95910386145a75973365fe84` (unverified). Round 1, after the grilling:
Antigravity CLI facts `sha256:9038baf7f7ecd52be42e0a48961918c1a12e96d6c7b77779d08f4f869dade15f`; the DSH plugin
[V1ki/dsh-plugin-subscriptions](https://github.com/V1ki/dsh-plugin-subscriptions) at `407256c`
`sha256:13e392f5ead1d4daa29dd81959a76a08ba0db7b83d7974dbfb107b9ab80283f9`; an audit of System's Work lifecycle against
Orca's mechanisms `sha256:da5af11f1b928f8bbbbc0b913757558c53d51e69a975a2472de369f362b72479` (all unverified).
Round 2: why Codex and agy end without their output
`sha256:e3a1a28d50477689984443d0e95e9cfdfcefc1dd4955b972d18b76e01c0753aa`; conflict and docs-impact hot spots in
System's records `sha256:636d5896c4fa8afa125a72019ac67147b37069ffb29a4b90d14b65c808b77c13`; the fix loop after a failed
check `sha256:7c45d7542dc80e8a54275698fa2322a1e86c66ee1a40f81d7471e82f4b352904`; secret redaction
`sha256:45adcda6fb8d4166e5ba818f518dea916614e5f1613898a74510cd5dc0e983d2`; a ratchet design
`sha256:6723173aa87872c43ba1ed96aade9d88ac8d597ce0c2dd32756444da62cfc7e7`; worker environments
`sha256:890d0b1bf0136bf1286d72d6e15f88b7a4043dbdc60d875198c9a7e4e368e981`; decision prompts for the operator
`sha256:db4125fcc908babfee59aa158f6908d1393d967fc2628de3e112ff903d690676`. Round 4 has four such studies, one per
System side of a lane. The caller session spot-checked the files behind the main round-1 candidates
(`claude-limit-line.ts`, `plugin-content-hash.ts`, `ephemeral-vm-recipe-env.ts`, `ratchet-baseline.mjs`,
`worker-approval-access.ts`, `operation_unknown`) and, in round 2, the claims behind the settled Items.

## What Orca is in System's terms

- **No agent loop of its own.** A bot is Claude Code or Codex with a preamble and the `orca` CLI as its tools. Same
  stance as System.
- **No verification bound to an artifact.** "Tested pull request" means the worker's own tests and CI read by
  `gh pr view`; a completed task is a worker's free-text report. System's Verifier bound to an Artifact ID and its
  merge queue are stronger; nothing to take there. What no tool in Orca's users' reports solves is knowing the result
  is right, which is where System differs: a verdict on an exact Artifact, one writer per Item, a human approval.
- **No agent sandbox.** Remote means another machine, VM, WSL distro or paired host; the agent runs as that user and
  can reach the Secret Service over D-Bus (unverified). System's deferred bubblewrap design is original work.
- **Mutable handoff.** Conversation context moves as text at a per-chat temporary path; Orca's "artifact" is a
  mutable, expiring shared document. The opposite of ADR-0003.
- **Strong on control-channel identity and uncertainty.** Request receipts that answer `operation_unknown` after a
  restart instead of re-running, explicit `start_unknown`/`stop_unknown` worker states, generation fencing of late
  results, caller identity taken from the transport. Its auto-scheduler is retired (`coordinator-start` refuses),
  which supports ADR-0012.
- **Process for a large agent-built codebase.** About 300 commits a day over 8 sampled days, 27% with agent trailers,
  0.6% reverts, most within two days; a cached changed-paths gate and about 40 ratchets whose baselines only shrink
  (max-lines baseline 347 to 8 lines in three months). Round 4: of 41 reverted pull requests in 14 days, 37 had
  tests; the median from merge to revert is 4.8 hours; it removed 93% of its test files on 2026-11-21 and the count
  grew back; it fixed stale price tables four times in two weeks; its design reviews (`docs/*-review.md`) open with
  the verdict, name the reviewed head commit, grade findings P0 to P2 and list what was not verified; its AGENTS.md is
  about 60 lines of rules plus "read before changing X" pointers (one purge, `16cd1e0c757`, 2026-10-07, deleted 64
  reference pages), the same shape as System's. 25 of 52 backticked repository paths under its `docs/` no longer
  resolve; its plugin JSON Schemas are generated from Zod with versioned names and `$id`, with no CI check against a
  fresh generation.
- **Agents and quota.** It does not use ACP for Claude Code or Codex; each of its ACP agents needs its own dialect,
  and it uses ACP for Antigravity only. It removed its `agy -p /usage` reader on 2026-11-26 ("agy supports outside
  clients only through ACP, and headless agy runs have been reported to get Google accounts flagged"); it came back on
  2026-12-01 off by default behind a risk notice, after "the Antigravity team asked outside tools not to check usage".
  It reverted "keep chats alive through a restart" three times since 2026-11-26 and declines live handover on Linux.
  Telegram, Slack and Discord approvals record a connector key, not a person; only the paired phone authenticates, and
  it authenticates a device. Its December releases go toward account switching on a usage limit, phone pairing and
  chat connectors; System routes by Headroom before the limit and takes an Approval through `system mcp`.
- **Its users** (round 4, web lanes) report lost or stuck sessions after crashes and updates, false "done" states,
  merge pain from overlapping ownership, and quota burned several times faster by parallel agents.
- **Another machine over SSH.** Orca installs a long-lived server there (`orcad`, versioned directories, update and
  rollback, a legacy relay still bridged) and keeps the repository, worktrees, terminals and agents there, the laptop
  keeping the UI over a tunnel; most of it exists because a terminal must outlive the client. It copies no sign-in
  (git and the agent CLIs are signed in by hand there), runs the agent in no Sandbox, trusts an unknown host key on
  first contact and checks no digest on files that come back. One rule is System's own, at a new boundary: over the
  system `ssh`, a command whose channel close was not confirmed is an unconfirmed end, because the local `ssh` exiting
  "cannot prove remote command termination". [RES-0047](RES-0047-javis-os-study.md) records a user whose Claude plan
  account was locked after running unattended on a VPS (one report, cause not stated).

**Already in System (round 1, not proposed)**, as read at `b0162e4`:

| Orca mechanism | System today |
| --- | --- |
| Refuse a reused request ID with different arguments | `packages/work/src/host.ts` refuses a `commandId` used with different arguments |
| Codex quota from `codex app-server` `account/rateLimits/read`, windows told by length | `packages/agents/src/quota.ts`, gated on verified Codex versions |
| An Account whose quota is unreadable is a last resort | `rankByHeadroom` in `packages/work/src/headroom.ts` |
| Output Artifact, step transition and notification in one record append | `observeWorker` in `packages/work/src/controller.ts` |
| Claude "You've hit your … limit · resets …" parsing | lim-1, done |
| Reconnect of `system mcp` after a Host restart | mcp-1, done |
| Environment doctor with remediation | `packages/app/src/doctor.ts` |
| A release current only after its install check | `packages/install/src/pending-install-check.ts` (upd-1) |
| Worker environment from an allow-list, throwaway HOME | `baseEnv` in `packages/agents/src/runtimes.ts` |
| Wilson interval for evaluation reports | `packages/classifier/src/eval.ts` |

`scripts/docs.py` already covers broken links, reachability and typed edges, so a docs rule on those is not proposed.

## What System took, by subject

Item state lives in `.system/items/` (retired, ADR-0049) and PLAN.md. The round that found each is in brackets.

- **Antigravity as a Worker and quota.** ag-1, q-1, ag-2, ag-3, qw-1 [1]; agyhome-1 [2]; agyusage-1 [4]. q-1 gates on
  the shape of Codex's quota answer and not on a CLI version string (the lesson from the plugin below). GLOSSARY
  gained Quota wait and Idle, and Provider now names who holds an Account's quota.
- **A Work's lifecycle.** pid-1 (record pid, process group and start time at spawn; a pid whose start time differs is
  exited; round-1 candidate 2) , idle-1, st-1 [1]. System lacked a recorded quota wait (it lived only in `live`), an
  Idle signal and process identity beyond the pid.
- **What a Worker is given and returns.** redact-1, ctx-1, finish-1, reopen-1 [2]. See the findings below.
- **Hot spots in the docs.** runbook-1 [2].
- **The citation check and the failure count.** citetext-1 [4; Escaped defect `sha256:0686eca830d8` on citev5-1],
  failcount-1 [3, 4], reportcause-1 [4].
- **Crash, update and revert.** revertstore-1, apprkill-1 [4].

Round-2 findings that became Items (checked against System's code by the caller session):

- **Logs are stored unredacted (redact-1).** An attempt's log is stored as an immutable Artifact after bounding only
  (`packages/agents/src/lifecycle.ts`), while a Claude Code Worker holds its OAuth token in its environment; a tool
  that prints the environment would put the token in a permanent Artifact. A scan of the 4,394 stored Artifacts and
  the Host's store found no token-like string. Orca applies one redactor (`src/shared/observability/redactor.ts`) to
  traces, bundles, crash reports and agent-protocol logs.
- **The Antigravity home is the attempt's HOME (agyhome-1).** Account a1's home held 665 MB of a pnpm store under
  `.local/share` after a day of attempts: state persists across attempts and Works, unlike Claude Code and Codex.
- **A Worker is not told its context Artifacts' IDs (ctx-1).** The plan-items comparison of the DNA Batch was not a
  model failure as first read: Codex asked for the Intent's ID, found none in `in/context/context-1.json`, wrote
  nothing and said "Blocked"; Gemini Carbon wrote an invented hash; Claude Opus wrote the right one. A comparison of
  Runtimes for planning waits until the Task carries the ID.
- **Workers end without a structured result (finish-1).** The installed CLIs accept a final-result schema
  (`codex exec --output-schema` and `-o`, `agy --json-schema`) and an effort flag; System passes none. Orca drives both
  interactively and treats only the agent protocol's `end_turn` as success, so it offers the idea, not code.
- **A reopened step sees one line (reopen-1).** The reopened implement step receives the verdict, whose reason is one
  bounded line; the check-run Artifacts with the command and output tails are not in its inputs. Of 13 reopened Works
  since 2026-11-20, those that succeeded at once had a reason naming the failing test. Orca's fix loop is a prompt
  contract (two attempts, then the owner), with no log passed either.
- **The runbook is a hot spot (runbook-1).** Since 2026-11-10: 14 merge conflicts (host/src/operations.ts 4, host
  README 3, STATUS.md 2, eight of the 14 in prose files) and 7 docs-impact failures (workflow-composition.md 4,
  runbook.md 3). Since 2026-11-01 the most-changed files by distinct Items are PLAN.md 85, STATUS.md 43, runbook.md 24.
  Orca keeps per-topic reference pages and small files (a shrink-only max-lines baseline).

### System's records read first (round 4)

`system work report --since 2026-12-01`: 1,061 Works, Verified Success Rate 0.90, recurring failure rate 0.83 (132 of
159), Escaped Defect Rate 0.119 (36 of 303 merged Items), unassisted rate 0.76, 145 operator acts (54 Intents, 36
releases, 55 touches), cost known for 397 of 956 accepted Works ($196.05, Claude Code only).

- **`load` 49 is 24 events**, still counted twice (a hold on an inconclusive verdict; Item failcount-1). 16 of the 24
  are the check Sandbox hiding a toolchain or a cache (sbx-6 and what followed it), 2 a red `dev`, 2 a crash in a
  smoke test, 4 unexplained. Since 2026-12-09 the class is at 6 of 230 Works.
- **Escaped defects**, 39 Items since 2026-12-01: 13 a wrong or under-specified Item line, 12 no test of the
  behaviour, 7 a test only in a later tier, 4 environment, 3 other; 10 were found by a Critique.
- **Usage**: every Claude Code attempt has a cost; Codex and Antigravity attempts have tokens and no cost (`partial`,
  125 attempts); web attempts have none (571).
- **The stable gate** ([stability.md](../requirements/stability.md)) has no box checked; S3 asks for a crash that loses
  nothing and for one update and one rollback exercised.

### The citation check and the failure count

**The citation check fails a true quote in a source file (round 4, citetext-1).** The crash-and-update Work failed
twice on source `s8`, a C file served as `text/plain`. The quote stands at line 251 of that file at the pinned commit;
the check's own evidence (`sha256:739dd73e2d42`) holds the page's hash, `wordRatio` 0 and an empty passage. `normalize`
in `packages/verifiers/src/citations.ts` removes `<[^>]+>` from every page whatever its content type, so in a source
file everything between a `<` and the next `>` is dropped: the 12,763 characters of that file become 6,879, without
the quote (reproduced by the caller with the same two expressions). Under `citations-v5` a readable page with none of
the quote's words is a **fail**, so the Work was reopened once ($13.17, then $1.62) and ended failed. The seven
unconfirmed quotes of the three other lanes that passed are in TypeScript files and are probably the same cause (not
checked one by one).

**`load` 30 was 15 verdicts (round 3)**, each counted again by the hold that follows it; 12 of the 15 were the check
Sandbox hiding a toolchain under the home, 3 a red `dev`. That is Item failcount-1, and the GLOSSARY entry for
Outside failure says what the cause `load` is.

Other observations of round 4: a question about a repository, answered with citations, has no bundled Workflow since
`research-source` was retired (2026-12-07); `critique` returns findings, not an answer, and all four rounds needed
one. Three lanes ran on Codex and Antigravity and report no cost, so the study's cost is known for ten of thirteen
Works ($32.28). One web attempt wrote no output block and was retried on another Account by the Workflow. `work_report`
through `system mcp` is larger than the calling session accepts in one result.

## What the operator settled

**2026-11-26, round 1.** Intent `sha256:2cb5277823f2c14955ec1a1c94e0bb7b0cef24cedd57c6a1206f88368bc95345`
(Antigravity Workers, and what System learns from Orca to run many Accounts and a Work's lifecycle). Round-1
candidates 1, 2 and 7 were settled as Items, the rest not.

- **Antigravity.** `agy` 1.4.6 has headless `-p` with `stream-json`, `--mode`, `--sandbox` and `--model`, but not the
  per-home flags Orca passes (`--gemini-dir`, `--app-data-dir`); its quota answer (`/usage`: buckets with
  `remaining_fraction` and `reset_time`, 5h and weekly) fits Headroom. Hence a spike first.
- **Quota reading.** The plugin reads private provider HTTP endpoints with the stored OAuth token, imitates the CLIs'
  user agents and writes rotated tokens back; its Antigravity reader is off by default for terms-of-service reasons.
  Not taken; q-1 gates on the answer's shape.

**2026-11-26, round 2.** Intent `sha256:f3003547e10c7e96ec63c75137f5836d337e7e206d4a42028c33cc8bc811a812`: redact-1,
agyhome-1, ctx-1, finish-1, reopen-1 and runbook-1.

**2026-12-10, round 4.** In a grilling session over this record and [RES-0047](RES-0047-javis-os-study.md); Intent
`c411581e02a8` (`sha256:c411581e02a8a3c9ff6c9279e37d439fe58eec4c965dedb2960c973f7eb898ac`).

| Settled | Carried by |
| --- | --- |
| Nothing is ported from Orca; new capabilities stay in the candidates below with their triggers | no Item |
| The citation check removes tags only from an HTML page | citetext-1; Escaped defect `sha256:0686eca830d8` on citev5-1 |
| The upgrade rehearsal shows what a revert does to the store | revertstore-1 |
| An Approval and the pinned criteria survive a killed Host | apprkill-1 |
| The tool probe before a verify is deferred until `load` is counted once and read by cause for a week | failcount-1, reportcause-1 |
| An Approval names its Hold: a requirement for ADR-0039's Items when they open | no Item |
| Antigravity: no quota read, `agy -p` attempts stay, no ACP adapter | agyusage-1 |
| The repository-source Workflow stays outside the bundle; red-first stays a prompt; the timer stays `Persistent=false`; one stall tier | no Item |
| Pull request #970 is closed and its results are carried here | this record; failcount-1 |
| A step on another Machine: the decisions and that no Item opens before the stable release | [ADR-0040](../decisions/ADR-0040-a-step-may-run-on-another-machine-over-ssh.md), proposed |

Measured before the Items were written, on release `6c11d27f` in a scratch home: a Host that finds one Work record it
cannot parse exits with code 1 and names the record; `system doctor --json` says the Host is not answering and the
required row `work` is not mounted; the record stays in the store. A revert to a release that cannot read the store
is therefore refused by the Host not starting, which `system update --to` answers by switching back.

What System has on a step on another Machine (the evidence behind ADR-0040): no decision before it (ADR-0007 is one
Host per machine; ADR-0001 defers a distributed control plane; the stable scope would read it as a new integration
and a change of authority). Two seams exist, `WorkerPort` (a whole attempt; the `web` Runtime uses it) and `Spawner`
(one process; Workers and checks share it). Everything else is local: the worktree is added from a local repository
path, a process is known by its pid and `/proc` start time, the Sandbox command is built from local paths and hides
`~/.ssh`, credentials are local files or environment, the result is read from a local directory; `command: ssh host
claude` in an Account row would not work. The one purpose on record is load: on 2026-11-20 the shared machine stood at
a load average of about 274 on 256 cores and checks timed out (ADR-0014).

## Candidates that are not Items

Round 1 verdicts: **PORT** copies or adapts code with attribution; **LEARN** takes the idea only. Candidates 1, 2 and
7 are Items (above).

| # | Candidate | Verdict | Orca source | Gap in System | Trigger |
| --- | --- | --- | --- | --- | --- |
| 3 | Ratchet with a checked-in baseline that may only shrink, for one debt measure, as a check in `.system/checks.yaml`; round 2: `as unknown as` casts in packages/*/src (8 today), not a size budget, so compatible with ADR-0015 | PORT | `config/scripts/static-analysis/ratchet-baseline/ratchet-baseline.mjs` | growth is a trend (ADR-0015) but nothing stops one change from adding debt | none recorded |
| 4 | `nextSteps` in a Host error's data, printed as `Next step:` lines by the CLI and returned through MCP | PORT idea | `cli-error.ts` | refusals carry prose only | none recorded |
| 5 | Content hash of a Workflow directory (sorted path and bytes, symlinks refused, size caps) recorded at admission beside `fileHash` | PORT | `src/main/plugins/artifacts/plugin-content-hash.ts` (unverified) | the directory as read has no single ID | none recorded |
| 6 | CLI flag floors: a per-Runtime table of flag to first CLI version; `--version` unknown still launches, too old is an Outside failure | LEARN | `agent-cli-model-requirements.json`, `claude-cli-flag-support.ts` | only quota reading is version-gated | none recorded |
| 8 | A suspended machine is not a stalled attempt: subtract suspend time from quiet seconds | LEARN | `src/main/hang-watchdog` | `live.quietSeconds` counts wall time | none recorded |
| 9 | Missed-run grace for the scheduled session: a run that starts too late records "missed" | LEARN | `runScheduledOccurrence` (unverified) | systemd timers decide; nothing is recorded when skipped. Round 4: Orca runs the latest missed slot once within a grace period; the timer has `Persistent=false`, tested as such; no missed Pass is on record, so this is a choice, not a defect (settled: stays) | a missed Pass on record |
| 10 | Worker cost from transcripts: Codex cumulative `total_token_usage` as per-turn deltas; Claude usage deduplicated by message ID (Orca's own Claude sum does not dedupe) | PORT (Codex), LEARN | `session-scanner-codex-parser.ts` | compare with what the Runtime summaries count (tool-1) | none recorded |
| 11 | Report-only `docs.py` rule that a backticked path that looks like a repository file exists at the checked commit | PORT idea | Orca's `docs/` (unverified) | none | none recorded |
| 12 | Plugin JSON Schemas generated from one source, with a check against a fresh generation | LEARN | Orca's Zod schemas | matches cls-1's "one source of truth" rule; the lesson is the missing check | none recorded |
| 13 | A review Artifact opens with the verdict, names the reviewed head commit, grades findings and lists what was not verified | LEARN | Orca's design reviews | none | none recorded |
| 14 | Split or narrow docs/architecture/workflow-composition.md | hot spots | 4 docs-impact failures | | none recorded |
| 15 | Split packages/host/src/operations.ts, then packages/app/src/cli.ts | hot spots | 4 conflicts on operations.ts | | none recorded |
| 16 | A docs-impact preflight command for Workers, from the same resolver as the `docs` check | docsync (unverified) | structured missing-doc paths | | none recorded |
| 17 | Every attempt records a usage outcome (known, partial, unavailable with a reason); port Orca's Claude and Codex usage parsers | cost | 11 of 41 Works had unknown cost | | none recorded |
| 18 | A Role × Runtime × Model report from Work records with Wilson intervals; infra failures and conflicts outside the denominator | evals | | | none recorded |
| 19 | A held Work states the question, options and the command per option; no agent may answer it (ADR-0011) | asks | | | none recorded |
| 20 | A check run records the Node version and path it used; a missing `checkEnv` path fails fast (no per-run cargo directory: no failure recorded, and it would discard the cache) | worker environments | | | none recorded |
| 21 | Declared write paths per Task, overlap shown before dispatch, `merge-tree` preview in the queue; larger | conflicts | | | none recorded |

Round 4, Stage 2, measure before any mechanism:

- **Red-first stays a prompt.** Orca's process lane proposes a mechanical check (the changed tests fail without the
  source change). System had one and deleted it, and PLAN.md twice records "no mechanism" after counting (none of 8
  attempts skipped red under the prompt of redfirst-1). Orca's own record does not support a mechanism either (37 of
  41 reverted pull requests had tests). Count again as PLAN.md says; the larger cause of Escaped defects is the Item
  line (13 of 39), which ADR-0029 carries.
- **Hours from merge to detection** for each Escaped defect, from records System holds (Orca's median is 4.8 hours;
  System reports the rate and not the delay).
- **Failures of class `unknown`** per Runtime. System reads the CLI's own status first (`api_error_status` 429 and
  401) and the vendor's words only at one boundary (`vendor-text.ts`); Orca reads each CLI's stop reason. The count
  says whether a typed stop reason is worth reading.
- **Stage 1 rows not taken up**: before the first check of a verify, run each tool a check's command starts inside the
  same Sandbox (`--version`), so that a `load` verdict names the tool (Orca runs `--version` on git and gh; its doctor
  only looks on `PATH`); `check-run.ts` runs only pnpm and tests that `*_HOME` paths exist. Deferred as settled above.
  An Approval names the Hold it was shown (`approval.decide` takes the step and subject the client displayed and is
  refused when the Work awaits something else; Orca fences an approval by item revision; `decide` takes the Work's
  `awaiting` step at the moment of the call, `packages/work/src/approval.ts`); a requirement for ADR-0039.

Round 4, Stage 3, after the stable release, each with its trigger:

| Candidate | From | Trigger |
| --- | --- | --- |
| A dated price table as an Artifact, so a Codex or Antigravity attempt has a cost estimate that names its table; an unpriced model is unknown, never 0 (round 3 declined a Codex price table: about 5% of attempts had partial cost) | quota lane | the operator wants cost per verified Work compared across Providers; today 125 attempts are `partial` |
| Search across stored attempt logs by text (a scan first, an index only if the scan is slow), results named by Artifact ID | sessions lane | a third diagnosis that reads Works one by one; rounds 3 and 4 both classified `load` that way |
| Per citation: the final URL after redirects and the extraction method; a PDF or document source turned to text by a named converter | research lane | PLAN.md's research-quality trigger, or a Research Work whose PDF source cannot be read |
| Resolved tool paths and versions in the check environment digest (ADR-0028) | environment lane | a verify-again that missed a changed toolchain |
| Antigravity through `agy acp` (ADR-0020 rejected ACP for the three CLIs on token counts) | protocols lane | none recorded (settled: not taken) |
| A skill set pinned and hashed per attempt | capabilities lane | a Work fails for want of a skill (PLAN.md, Future) |
| The citation fetch connects to the address it checked (DNS rebinding) | research lane | already a known limit in the verifiers' README |

Round 3 kept, each with its reason not to take it then: re-pinning a Task whose base moved (no data tied `conflict`
to base age); a scan of test sources for sleeps (it would flag the condition wait and miss the recorded races);
running the whole `unit` set beside the selection (no Escaped defect was a selection miss); naming the Work that
turned the base red (3 events in 12 days). Round 4 candidates 2 and 3 of Stage 1 became revertstore-1 and apprkill-1;
a bundled Workflow for a question about a repository's source stays outside the bundle (settled).

## Not to take

- **An agent that approves.** With `coordinatorApprovalsEnabled`, a coordinator agent may allow a worker's approval
  request; only prompts marked person-only are protected (`worker-approval-access.ts`); decision gates resolve by run
  access, not by a person. This contradicts "only a human approves"
  ([ADR-0011](../decisions/ADR-0011-human-caller-needs-a-terminal.md)). Round 4: the gates are answered by whoever
  coordinates the run.
- **Approval by channel.** Slack answers are authorized by the connector link, not the person; Telegram and Discord
  record a connector key; phone answers are a second approval channel.
- **Completion by report, failure counts against the task.** A worker's `worker_done` text settles a task, a lost
  worker counts towards a circuit breaker, and a worker's report releases dependents. System keeps verdicts on
  Artifacts and infrastructure loss as an Outside failure.
- **A coordinator or a model scheduler.** Orca's coordinator entry points are retired. System's plan Workflow, pinned
  Item graph and human commit are stricter (ADR-0012).
- **Resuming a Worker's session, a session journal, idle compaction, in-session nudges.** They keep an agent loop
  alive; System re-runs a step from its Artifacts (ADR-0020 decision 8, measured in
  [RES-0022](RES-0022-dsh-plugins-cli-driving-and-the-scheduled-session.md)).
- **ACP or an agent server for Claude Code and Codex.**
- **Model-written memory, mutable handoff paths, Orca Cloud relay, webhooks, marketplace and kill list, Electron
  hang watchdog, renderer validation.** Each conflicts with deterministic replay, ADR-0003 or the single Host, or
  serves a desktop product.
- **Tests as the exception, and cutting tests to speed up.** Orca commits a test only for costly regressions.
  System's Charter 12 keeps "every behaviour change comes with a test that failed first"; Orca's criteria for a
  *good* test (real code, hard-coded expectations, fails when reverted, no mock-call asserts) are already System's
  practice.
- **Login-shell `PATH`, shared dependency directories, a plugin marketplace, the desktop updater.** Desktop concerns,
  or the cause of `load` and not its cure.
- **Reading provider quota over private HTTP with a stored token** (see the settled plugin finding).

## Not verified

- Every report marked *unverified* above, and the four round-4 fact sheets' file and line references beyond the rows
  named here. The reports whose citation check failed were used for their bookkeeping-only failures; of the crash
  lane's, `s8` was confirmed by hand and the two other unconfirmed quotes were not.
- The releases lane rests on four sources.
- The Stage 1 rows on the store and the Approval rest on fact sheets (Sonnet, not read again by the caller except
  where an Item anchors a line). The rehearsal asserts nothing about the store after the revert; its updates do store
  Works (the release check under the old release, the `afterInstall` check under the new one). What a Host does with
  a record that fails its schema was measured by hand (above); what `system update --to` does after that refusal was
  read in its tests, not run. No smoke test approves a held Work and then restarts the Host; in process,
  `packages/work/tests/host.test.ts` (resumeok-1) covers an Approval followed by the next Host and asserts the status
  and the effect, not the pinned criteria.
- The lane's own sketch for a step on another machine (no server there; one batch `ssh` per step with a pinned host
  key; the pinned commit as a `git bundle` and the result as a bundle and a tar the Host hashes; bubblewrap there with
  a throwaway home) was not checked against the code; ADR-0040 states what the operator settled.
- Statements about System's code are as each round recorded them, on their date; none was re-checked.
- Nothing in Orca was run.

## Round 5: source-to-package portability map (2026-12-18)

Baseline: [Orca b9eb07e6](https://github.com/stablyai/orca/blob/b9eb07e65d682253a746777320767ff1ff1717fc/README.md) and [System 39c4ed09](https://github.com/tsuuanmi/System/blob/39c4ed09c1a6dee3edc7cd2a5b5089c989d270cc/packages/README.md). Three independent review lanes: execution/workspaces, control and scheduling, and operator/review. This is a current-package decision map, not a repeat of the historical observations above or [RES-0066](RES-0066-agent-operator-attention-and-feedback.md). A code link is source evidence; a docs link describes a supported interface, not runtime verification. No upstream daemon, live provider, account or Host was exercised; no speed or durability advantage was measured.

**Choose:** reuse/test first, adapt at an existing boundary when the semantics differ, and port only a bounded mechanism when it removes more complexity than it adds. No new package, scheduler, task ledger, UI, dependency, workflow, authority path or release commitment. Work/Attempt IDs, immutable Artifacts, pinned Verifiers, Operator authorization, and effect reconciliation remain System-owned. Orca's extra host/worktree UX is useful, not evidence that its execution is safer or its review outcome is a System Verdict. See [frozen scope](../requirements/stability.md#frozen-scope).

**Licensing:** the pinned [Orca top-level MIT license](https://github.com/stablyai/orca/blob/b9eb07e65d682253a746777320767ff1ff1717fc/LICENSE) names Lovecast Inc.; it does not cover every vendored or separately licensed path, nor make hosted Orca services or assets copyable. For any later direct port, record pinned file, copyright/license notice and a transitive dependency/asset review; write System tests and do not import private desktop packages. This document copies no upstream implementation.

| Mechanism | Upstream at pin | System at pin | Decision and smallest proof |
| --- | --- | --- | --- |
| O01 · Worktree placement | [Maintainer docs](https://github.com/stablyai/orca/blob/b9eb07e65d682253a746777320767ff1ff1717fc/docs/site/content/docs/ways-to-run.mdx) | [Existing seam](https://github.com/tsuuanmi/System/blob/39c4ed09c1a6dee3edc7cd2a5b5089c989d270cc/docs/decisions/ADR-0040-a-step-may-run-on-another-machine-over-ssh.md) | Reuse the operator's declared host/account, not Orca's placement product. System pins Work and Attempt; Orca makes local, SSH and paired-server workspaces look similar. An unavailable host must stay unknown rather than fall back locally. |
| O02 · Managed SSH lifetime | [Maintainer docs](https://github.com/stablyai/orca/blob/b9eb07e65d682253a746777320767ff1ff1717fc/docs/site/content/docs/ssh.mdx) | [Existing seam](https://github.com/tsuuanmi/System/blob/39c4ed09c1a6dee3edc7cd2a5b5089c989d270cc/packages/host-protocol/src/client.ts#L503) | Adapt ownership-aware cleanup as a test. A reconnect must not stop a host the client did not launch; no additional daemon, remote pairing or SSH credential store. |
| O03 · On-demand environments | [Maintainer docs](https://github.com/stablyai/orca/blob/b9eb07e65d682253a746777320767ff1ff1717fc/docs/site/content/docs/ways-to-run.mdx) | [Existing seam](https://github.com/tsuuanmi/System/blob/39c4ed09c1a6dee3edc7cd2a5b5089c989d270cc/packages/attempt/src/workspace.ts#L97) | No-go for automatic VM or cloud sandbox provisioning. Named preset recipes can inform an operator runbook; System's pinned Attempt and sandbox are stronger identity/evidence boundaries. Test isolated fake prepared workspace only if a reproducible setup gap exists. |
| O04 · Cold-copy resource budget | [Source](https://github.com/stablyai/orca/blob/b9eb07e65d682253a746777320767ff1ff1717fc/src/main/ipc/worktrees/linked-paths/worktree-include-copy-budget.ts#L149-L185) | [Existing seam](https://github.com/tsuuanmi/System/blob/39c4ed09c1a6dee3edc7cd2a5b5089c989d270cc/packages/attempt/src/dependencies.ts#L65-L103) | Conditional port: only byte/entry admission arithmetic; operate on already-tracked inputs, reject before install, no ignored-tree walk or silent partial cache. Measure limit first; exact-limit and plus-one plus canceled-fill tests. |
| O05 · Ownership-scoped exit proof | [Source](https://github.com/stablyai/orca/blob/b9eb07e65d682253a746777320767ff1ff1717fc/src/packages/process-host/src/retryable-process-exit-proof.ts#L1-L28) | [Existing seam](https://github.com/tsuuanmi/System/blob/39c4ed09c1a6dee3edc7cd2a5b5089c989d270cc/packages/runtime-cli/src/agent.ts#L146-L187) | Conditional port of pure single-flight proof helper only if duplicate concurrent stop is reproduced. Key by the existing Attempt and observed process identity; retry false/unreadable, never treat unknown as stopped. DSH stays process owner. |
| O06 · Bounded process output | [Source](https://github.com/stablyai/orca/blob/b9eb07e65d682253a746777320767ff1ff1717fc/src/packages/process-host/README.md) | [Existing seam](https://github.com/tsuuanmi/System/blob/39c4ed09c1a6dee3edc7cd2a5b5089c989d270cc/packages/attempt/src/lifecycle.ts#L133) | Reuse System log capture and redaction. Mock partial launch, cancellation during drain and truncated output; record useful bounded metadata rather than importing a second process manager. |
| O07 · Fresh attention ordering | [Source](https://github.com/stablyai/orca/blob/b9eb07e65d682253a746777320767ff1ff1717fc/src/shared/sidebar-list/sorting/smart-attention.ts#L104-L180) | [Existing seam](https://github.com/tsuuanmi/System/blob/39c4ed09c1a6dee3edc7cd2a5b5089c989d270cc/packages/cli/src/cli.ts#L839-L854) | Adapt a caller digest only if operators miss real holds; decisions and inconclusive results before old completions; use typed Work status, not terminal-title heuristics. Stable sort and unchanged machine JSON. |
| O08 · Interruption identity | [Source](https://github.com/stablyai/orca/blob/b9eb07e65d682253a746777320767ff1ff1717fc/src/shared/agent-session/view/agent-session-attention.ts#L161-L210) | [Existing seam](https://github.com/tsuuanmi/System/blob/39c4ed09c1a6dee3edc7cd2a5b5089c989d270cc/packages/host-protocol/src/operations.ts#L416-L425) | Adapt ephemeral dedupe over Work ID plus latest hold sequence and origin. The same hold appears once; a resumed & re-held Work resurfaces. Incomplete cursor means refresh; no seen/ack ledger. |
| O09 · Owner-aware notice | [Source](https://github.com/stablyai/orca/blob/b9eb07e65d682253a746777320767ff1ff1717fc/src/main/ipc/notifications/notification-owner-routing.ts#L41-L83) | [Existing seam](https://github.com/tsuuanmi/System/blob/39c4ed09c1a6dee3edc7cd2a5b5089c989d270cc/packages/schedule/src/pass.ts#L430-L454) | Adapt only after missed-hold evidence. Respect configured destination; one small redacted hint per pass, duplicate suppression before send, no assumption that a sent message was read. |
| O10 · Mobile continuation | [Maintainer docs](https://github.com/stablyai/orca/blob/b9eb07e65d682253a746777320767ff1ff1717fc/docs/site/content/docs/mobile.mdx#L57-L99) | [Existing seam](https://github.com/tsuuanmi/System/blob/39c4ed09c1a6dee3edc7cd2a5b5089c989d270cc/packages/mcp/src/mcp.ts#L856-L870) | Reuse existing read-only Work resources from an approved client. No mobile terminal, relay or queued write replay. Cursor/stale snapshot displays unknown until fresh read; client cannot add authority. |
| O11 · Batch inline review | [Source](https://github.com/stablyai/orca/blob/b9eb07e65d682253a746777320767ff1ff1717fc/src/shared/connector-review-contract.ts#L5-L21) | [Existing seam](https://github.com/tsuuanmi/System/blob/39c4ed09c1a6dee3edc7cd2a5b5089c989d270cc/packages/workflows/review.yaml#L22-L38) | Adapt a caller-owned feedback Artifact with exact commit, range, line side and original comment ID. Descriptive context only; new change requires a fresh check. Fixture: duplicate, deletion side and moved head. |
| O12 · Review-range helpers | [Source](https://github.com/stablyai/orca/blob/b9eb07e65d682253a746777320767ff1ff1717fc/src/renderer/src/components/diff-comments/diff-comment-line-range.ts#L27-L73) | [Existing seam](https://github.com/tsuuanmi/System/blob/39c4ed09c1a6dee3edc7cd2a5b5089c989d270cc/packages/workflows/review.yaml#L22-L38) | Conditional port of pure range ordering/target helpers only, not renderer code. Verify the range is commentable at pinned head before mapping; reject gaps instead of moving a submitted comment silently. |
| O13 · Bounded CI evidence tail | [Source](https://github.com/stablyai/orca/blob/b9eb07e65d682253a746777320767ff1ff1717fc/src/shared/source-control/checks/pr-checks-fix-prompt.ts#L41-L60) | [Existing seam](https://github.com/tsuuanmi/System/blob/39c4ed09c1a6dee3edc7cd2a5b5089c989d270cc/packages/cli/src/cli.ts#L928-L936) | Conditional port of the bounded-tail functions to an existing Trace/feedback path after proving evidence volume hides the cause. Adapt to UTF-8 size and System redaction; keep run/head/evidence identity, do not interpret a missing tail as pass or fail. |
| O14 · Browser feedback framing | [Source](https://github.com/stablyai/orca/blob/b9eb07e65d682253a746777320767ff1ff1717fc/src/shared/browser/annotations/browser-annotation-output.ts#L127-L214) | [Existing seam](https://github.com/tsuuanmi/System/blob/39c4ed09c1a6dee3edc7cd2a5b5089c989d270cc/packages/runtime-web/src/worker.ts#L154-L183) | Reuse captures already attached to an Attempt. If a renderer needs safe formatting, consider only pure fence sizing, not browser annotations or raw captures in notifications. Formatting does not authorize or verify content. |
| O15 · Explicit start refusal | [Source](https://github.com/stablyai/orca/blob/b9eb07e65d682253a746777320767ff1ff1717fc/src/shared/orchestration/orchestration-dispatch-refusal-contract.ts#L28-L74) | [Existing seam](https://github.com/tsuuanmi/System/blob/39c4ed09c1a6dee3edc7cd2a5b5089c989d270cc/packages/work/src/drive.ts#L270-L297) | Adapt a typed reason plus blocking step IDs. Use System's settled semantics including skipped steps, not a TUI remediation catalog; never dispatch in response to missing evidence. |
| O16 · Supervised dispatch, not automatic planning | [Maintainer docs](https://github.com/stablyai/orca/blob/b9eb07e65d682253a746777320767ff1ff1717fc/docs/site/content/docs/cli/orchestration.mdx#L12-L55) | [Existing seam](https://github.com/tsuuanmi/System/blob/39c4ed09c1a6dee3edc7cd2a5b5089c989d270cc/packages/work/src/next-move.ts#L171-L235) | No-go for importing another Run/Task/Dispatch ledger or coordinator. Pinned Orca docs label legacy autonomous commands as no-effect; inspect supervised start behavior, not names. Preserve caller selection and deterministic Work replay. |
| O17 · Inert artifact preview | [Maintainer docs](https://github.com/stablyai/orca/blob/b9eb07e65d682253a746777320767ff1ff1717fc/docs/site/content/docs/editing/viewers.mdx#L8-L46) | [Existing seam](https://github.com/tsuuanmi/System/blob/39c4ed09c1a6dee3edc7cd2a5b5089c989d270cc/packages/host-protocol/src/operations.ts#L865-L887) | Reuse envelope-first bounded replies and inert text. Host currently reads blob then slices; do not call it streaming or adopt active HTML/kernel execution. Validate chunk size and no implicit sibling reads. |
| O18 · Intake identity / dedupe | [Source](https://github.com/stablyai/orca/blob/b9eb07e65d682253a746777320767ff1ff1717fc/src/shared/workspace-attachments/workspace-reference-identity.ts#L211-L242) | [Existing seam](https://github.com/tsuuanmi/System/blob/39c4ed09c1a6dee3edc7cd2a5b5089c989d270cc/packages/host-protocol/src/operations.ts#L727-L750) | Adapt caller-only canonical issue provenance. Same issue number in a different repo/workspace is distinct. Optional pure parseLinearIssueUrlIntent only after actual accepted intake need; no token, connector, issue sync or authority. |
| O19 · External provenance vs prompt | [Source](https://github.com/stablyai/orca/blob/b9eb07e65d682253a746777320767ff1ff1717fc/src/shared/connector-message-asker.ts#L16-L70) | [Existing seam](https://github.com/tsuuanmi/System/blob/39c4ed09c1a6dee3edc7cd2a5b5089c989d270cc/packages/host-protocol/src/operations.ts#L850-L864) | Adapt a minimal source/place/reference envelope and inaccessible=unknown. External text or role claims remain quoted data; cannot bind instructions, start a Work or send a reply. Test duplicates and missing access. |
| O20 · PR watcher brakes | [Source](https://github.com/stablyai/orca/blob/b9eb07e65d682253a746777320767ff1ff1717fc/src/main/bots/bot-pr-watch-triggers.ts#L13-L60) | [Existing seam](https://github.com/tsuuanmi/System/blob/39c4ed09c1a6dee3edc7cd2a5b5089c989d270cc/packages/work/src/next-move.ts#L93-L122) | Adapt distinct read-only stop reasons for merge/close, human takeover, moved head and repeated notice, if justified. Source declares triggers, not proof of enforcement. Never reset retries, auto-merge, or add watcher DB. |
| O21 · Explain effective access | [Source](https://github.com/stablyai/orca/blob/b9eb07e65d682253a746777320767ff1ff1717fc/src/shared/bots/bot-access-reach.ts#L116-L135) | [Existing seam](https://github.com/tsuuanmi/System/blob/39c4ed09c1a6dee3edc7cd2a5b5089c989d270cc/packages/mcp/src/mcp.ts#L563-L605) | Reuse current capability/policy checks and explain why an operation is unavailable. Reject requester-as-operator or visibility-as-permission; test disabled, denied and offline cases. |
| O22 · Transport refusal vs delivery | [Source](https://github.com/stablyai/orca/blob/b9eb07e65d682253a746777320767ff1ff1717fc/src/main/connector-cloud/connector-event-requests.ts#L51-L87) | [Existing seam](https://github.com/tsuuanmi/System/blob/39c4ed09c1a6dee3edc7cd2a5b5089c989d270cc/packages/schedule/src/notify.ts#L10-L38) | Defer relay. If existing sinks are ever plural, retain distinct unknown audience vs transport error, do not broaden destination or resend an already-accepted sibling. |
| O23 · Actionable hold vs inspect-only | [Source](https://github.com/stablyai/orca/blob/b9eb07e65d682253a746777320767ff1ff1717fc/src/shared/orchestration/orchestration-dispatch-refusal-contract.ts#L48-L73) | [Existing seam](https://github.com/tsuuanmi/System/blob/39c4ed09c1a6dee3edc7cd2a5b5089c989d270cc/packages/schedule/src/held.ts#L18-L31) | Adapt a pure Work-contract eligibility projection; the current held line suggests approve for every hold, yet the CLI excludes Outside or holds without decision. Render inspect-only unless current Work really awaits human approval. Static comparison; verify before changing. |
| O24 · Host-scoped Git and filesystem | [Source](https://github.com/stablyai/orca/blob/b9eb07e65d682253a746777320767ff1ff1717fc/src/main/providers/execution-host-provider-dispatch.ts#L41-L98) | [Existing seam](https://github.com/tsuuanmi/System/blob/39c4ed09c1a6dee3edc7cd2a5b5089c989d270cc/packages/attempt/src/workspace.ts#L173-L180) | Adapt only if a remote adapter is approved. Git and filesystem accesses must use the same owning host. Use two fake hosts with identical path; unavailable target fails rather than silently landing locally. |
| O25 · Route identity | [Source](https://github.com/stablyai/orca/blob/b9eb07e65d682253a746777320767ff1ff1717fc/src/main/ssh/targets/ssh-target-identity.ts#L61-L87) | [Existing seam](https://github.com/tsuuanmi/System/blob/39c4ed09c1a6dee3edc7cd2a5b5089c989d270cc/packages/runtime-cli/src/index.ts#L320-L365) | Defer: provider Account identifies a worker, not an SSH machine. Route/user distinctions require separate identities and transport contracts, not a new Account feature. |
| O26 · Creation rollback | [Source](https://github.com/stablyai/orca/blob/b9eb07e65d682253a746777320767ff1ff1717fc/src/main/runtime/workspaces/creation/runtime-local-worktree-materialization.ts#L84-L106) | [Existing seam](https://github.com/tsuuanmi/System/blob/39c4ed09c1a6dee3edc7cd2a5b5089c989d270cc/packages/git/src/index.ts#L155-L174) | Reuse exact pinned checkout and capture instead of a companion repository transaction. Inject setup failure after worktree addition; remove only the owned registration and retain original error. |
| O27 · Removal ownership/single flight | [Source](https://github.com/stablyai/orca/blob/b9eb07e65d682253a746777320767ff1ff1717fc/src/main/ipc/worktrees/removal/register-worktree-removal-handlers.ts#L58-L107) | [Existing seam](https://github.com/tsuuanmi/System/blob/39c4ed09c1a6dee3edc7cd2a5b5089c989d270cc/packages/attempt/src/workspace.ts#L330-L339) | Adapt only on reproduced overlap between normal and recovery cleanup. One owned removal; a replacement checkout and unrelated siblings survive. Keep exact Git boundary, no IPC/catalog import. |
| O28 · Ignored setup data | [Source](https://github.com/stablyai/orca/blob/b9eb07e65d682253a746777320767ff1ff1717fc/src/main/runtime/workspaces/creation/runtime-local-worktree-materialization.ts#L236-L272) | [Existing seam](https://github.com/tsuuanmi/System/blob/39c4ed09c1a6dee3edc7cd2a5b5089c989d270cc/packages/attempt/src/dependencies.ts#L103-L131) | No-go for automatically copying ignored files, developer caches or machine credentials. Existing frozen install and validated cache publication are the baseline; test isolation rather than broadening read access. |
| O29 · Recipe readiness diagnostics | [Source](https://github.com/stablyai/orca/blob/b9eb07e65d682253a746777320767ff1ff1717fc/src/shared/remote-runtime/ephemeral-vm-recipes/ephemeral-vm-recipe-doctor.ts#L9-L83) | [Existing seam](https://github.com/tsuuanmi/System/blob/39c4ed09c1a6dee3edc7cd2a5b5089c989d270cc/packages/verifiers/src/attempt-setup.ts#L42-L69) | Adapt distinction missing prereq, unsupported target, optional warning, no turn launched. Existing approved setup only; no VM recipes or cloud billing behavior pulled into System. |
| O30 · Cancellation during launch | [Source](https://github.com/stablyai/orca/blob/b9eb07e65d682253a746777320767ff1ff1717fc/src/main/providers/local-pty/local-pty-spawn.ts#L130-L171) | [Existing seam](https://github.com/tsuuanmi/System/blob/39c4ed09c1a6dee3edc7cd2a5b5089c989d270cc/packages/runtime-cli/src/agent.ts#L241-L302) | Adapt a fake cancellation-between-stage-and-spawn test: no successful result and one or zero owned children according to launch receipt. Do not copy PTY state or treat client detach as Work cancel. |
| O31 · Output fidelity per stream | [Source](https://github.com/stablyai/orca/blob/b9eb07e65d682253a746777320767ff1ff1717fc/src/packages/process-host/src/run-process.ts#L114-L127) | [Existing seam](https://github.com/tsuuanmi/System/blob/39c4ed09c1a6dee3edc7cd2a5b5089c989d270cc/packages/attempt/src/spawner.ts#L19-L36) | Adapt DSH loss metadata; already handles lossy stdout/version. Test valid-looking tail after dropped prefix separately from truncated stderr. Do not conclude exact usage from incomplete stream or fail all long logs. |
| O32 · Process-range proof vs leader exit | [Source](https://github.com/stablyai/orca/blob/b9eb07e65d682253a746777320767ff1ff1717fc/src/packages/process-host/src/posix-group-termination.ts#L48-L85) | [Existing seam](https://github.com/tsuuanmi/System/blob/39c4ed09c1a6dee3edc7cd2a5b5089c989d270cc/packages/runtime-cli/src/agent.ts#L158-L186) | Reuse DSH range ownership and existing drain tests. Test unknown range proof after the leader exits, do not report a proven exit from a single PID. No second signaling implementation. |
| O33 · Retired versus confirmed stopped | [Source](https://github.com/stablyai/orca/blob/b9eb07e65d682253a746777320767ff1ff1717fc/src/main/pty/process-retirement/pty-exit-proof.ts#L1-L34) | [Existing seam](https://github.com/tsuuanmi/System/blob/39c4ed09c1a6dee3edc7cd2a5b5089c989d270cc/packages/attempt/src/process.ts#L53-L106) | Adapt observed stopped, identity changed, and unverifiable as distinct diagnostics. Keep stronger scope in learned test only; closing a terminal view is not an exit receipt. |
| O34 · Windows shell quoting | [Source](https://github.com/stablyai/orca/blob/b9eb07e65d682253a746777320767ff1ff1717fc/src/packages/process-host/src/windows-command-line.ts#L134-L164) | [Existing seam](https://github.com/tsuuanmi/System/blob/39c4ed09c1a6dee3edc7cd2a5b5089c989d270cc/packages/attempt/src/process.ts#L20-L35) | No-go for copying shell quoting as platform support. DSH/Attempt need equivalent containment, argv identity and cleanup first; fixtures with spaces/empty args only if that platform work is separately authorized. |
| O35 · Decision receipt replay | [Source](https://github.com/stablyai/orca/blob/b9eb07e65d682253a746777320767ff1ff1717fc/src/main/runtime/orchestration/db/decision-gates/decision-gate-resolution.test.ts#L13-L63) | [Existing seam](https://github.com/tsuuanmi/System/blob/39c4ed09c1a6dee3edc7cd2a5b5089c989d270cc/packages/work/src/approval.ts#L11-L31) | Reuse existing human authority and command receipts. Test same decision after restart yields one event, conflicting stale answer cannot revive finished Work; no second approval ledger. |
| O36 · Schedule skip reasons | [Source](https://github.com/stablyai/orca/blob/b9eb07e65d682253a746777320767ff1ff1717fc/src/main/automations/automation-trigger-runs.ts#L83-L141) | [Existing seam](https://github.com/tsuuanmi/System/blob/39c4ed09c1a6dee3edc7cd2a5b5089c989d270cc/packages/schedule/src/work-schedule.ts#L75-L138) | Adapt opt-in reasons lock_busy, previous_running, previous_held and known Work ID. Keep current human text and cursor semantics; all skips make zero submissions. |
| O37 · Verify installed skill target | [Source](https://github.com/stablyai/orca/blob/b9eb07e65d682253a746777320767ff1ff1717fc/src/main/skills/install/skill-install-discovery-verification.ts#L51-L91) | [Existing seam](https://github.com/tsuuanmi/System/blob/39c4ed09c1a6dee3edc7cd2a5b5089c989d270cc/packages/install/bin/service.mjs#L182-L203) | Adapt file readability check after link or already-matching link; preserve user-owned directories and release tracking. Broken target warns; a readable file does not establish that client loaded it. |
| O38 · Retry reserves current attempt only | [Source](https://github.com/stablyai/orca/blob/b9eb07e65d682253a746777320767ff1ff1717fc/src/main/runtime/orchestration/db/tasks/task-start-claim.ts#L83-L114) | [Existing seam](https://github.com/tsuuanmi/System/blob/39c4ed09c1a6dee3edc7cd2a5b5089c989d270cc/packages/schedule/src/carry.ts#L120-L149) | Reuse existing Work reopening and confirmed Item version checks instead of paired-server reservation. Overlapping retries with changed Item version: one owner, no retry on superseded artifact. |
| O39 · Inherited retry identity | [Source](https://github.com/stablyai/orca/blob/b9eb07e65d682253a746777320767ff1ff1717fc/src/main/runtime/rpc/methods/orchestration/worker/start/worker-retry-launch-defaults.ts#L84-L117) | [Existing seam](https://github.com/tsuuanmi/System/blob/39c4ed09c1a6dee3edc7cd2a5b5089c989d270cc/packages/work/src/worker-attempt.ts#L24-L100) | Adapt a read-only explanation of previous versus selected Account and configured/served model. Do not copy provider defaults or infer telemetry absent in result. |
| O40 · Completion vs evidence settlement | [Source](https://github.com/stablyai/orca/blob/b9eb07e65d682253a746777320767ff1ff1717fc/src/cli/orchestration/workers/orchestration-worker-settlement.ts#L4-L38) | [Existing seam](https://github.com/tsuuanmi/System/blob/39c4ed09c1a6dee3edc7cd2a5b5089c989d270cc/packages/work/src/verification.ts#L29-L47) | Reuse stricter System test: missing declared Artifact or pass for another subject cannot publish. Chat or Worker success is not accepted Work. |
| O41 · Run result is attributable | [Source](https://github.com/stablyai/orca/blob/b9eb07e65d682253a746777320767ff1ff1717fc/src/main/bots/bot-run-results.ts#L105-L148) | [Existing seam](https://github.com/tsuuanmi/System/blob/39c4ed09c1a6dee3edc7cd2a5b5089c989d270cc/packages/work/src/controller.ts#L356-L377) | Adapt terminal report carrying exact Work and Artifact IDs or unavailable. A later empty output cannot borrow earlier text; no force-close path. |
| O42 · Intake writes explicit acceptance | [Source](https://github.com/stablyai/orca/blob/b9eb07e65d682253a746777320767ff1ff1717fc/src/main/runtime/rpc/methods/bots-items-add.ts#L34-L85) | [Existing seam](https://github.com/tsuuanmi/System/blob/39c4ed09c1a6dee3edc7cd2a5b5089c989d270cc/packages/work/src/item.ts#L18-L48) | Reuse goal, doneWhen, producer and versioned Item. Caller may prepare draft, but no automatic pick or handoff until a stored Item ID exists. |
| O43 · One-shot retry boundaries | [Source](https://github.com/stablyai/orca/blob/b9eb07e65d682253a746777320767ff1ff1717fc/src/shared/automation-once.ts#L36-L63) | [Existing seam](https://github.com/tsuuanmi/System/blob/39c4ed09c1a6dee3edc7cd2a5b5089c989d270cc/packages/schedule/src/work-schedule.ts#L86-L128) | Keep exact pending command and known receipts, not another timer. Unknown send outcome is not pre-start failure. Crash between admission and receipt plus edited question yields one Work. |
| O44 · Pin workflow-run evidence | [Source](https://github.com/stablyai/orca/blob/b9eb07e65d682253a746777320767ff1ff1717fc/src/cli/automations/automation-workflow-run-spec.ts#L22-L59) | [Existing seam](https://github.com/tsuuanmi/System/blob/39c4ed09c1a6dee3edc7cd2a5b5089c989d270cc/packages/effects/src/github.ts#L540-L585) | Defer pure run-link parser unless there is a caller need. Require repo, full head SHA, attempt and check binding; no new workflow file, latest-run inference or external passing result used as merge approval. |

### Sequencing and port gates

1. **First, reproduce the smallest report gaps:** inspect-only vs real approval hold (O23), stream loss vs complete usage (O31), and bounded approved feedback handoff (O11/O13). The trace already includes check tails; the gap is making a compact, clearly untrusted handoff, not fetching logs again. Fake Host/runner only; assert zero writes for read-only tests, exactly one already-authorized write if any later approved pilot, and unchanged Verdicts. For attention experiments keep RES-0066 A0/A1: measure complete observations first; revisit a held-only notification only after a verified miss or the existing p50 threshold, never enable by this PR.
2. **Try no-dependency helpers only when there is a real failure to improve.** O04 can separate the counting part of the Orca copy budget from Node FS enumeration and use existing tracked paths; test byte-bound, many tiny files and cancellation. Limits require measurements and operator config review. O05 is a tiny pure single-flight mechanism, but DSH describes the process range; do not port the signaling machinery. O12/O13/O14 can be fitted with structural data and Node standard library only; avoid UI imports, preserve both sides of a diff, bound by actual UTF-8 bytes, and require exact subject identifiers. If the System equivalent gets shorter by using its existing helper, prefer it over copying.
3. **Do not port the platform.** Worktree UI, launch recipes, full coordinator, bot relay, approval on behalf of a requester, arbitrary cloud provisioning and terminal restoration do not replace System's evidence or authorization. Read-only user attention can improve without a desktop app. A future remote adapter needs its own accepted ADR scope, parity proof and authorized environments.
4. **Acceptance and rollback:** compare baseline/variant on identical fixtures and pinned inputs; require no stale evidence, duplicate dispatch effect, additional authority or accepted bad input. Track p50/p95 operator time to correct action, false holds and bytes added; if no gain, keep the native path. All experiments are isolated and revertible. Apply one small change at a time in the existing review drafts only after evidence, docs and applicable checks. Nothing in this map authorizes Workflow or runner changes.

### Workspace lifecycle: compare like with like

Orca keeps a branch-backed workspace available to a person and their tools over more than one turn. System creates a detached checkout on a pinned base per repository-backed **Attempt**, reuses eligible dependency installation state, captures the output, and makes a best-effort cleanup of its own checkout after the Attempt has settled or the lost process is confirmed gone. A Git lock prevents pruning its registration; it is not a per-repository mutex or security sandbox. Capture is not a passing Verdict. This lifecycle protects exact inputs and works across a Worker change; it is not feature parity for walking back into an editor, browser or native chat session. See [Orca worktrees and remote environments](https://orca.dev/docs/ways-to-run) and [Attempt workspace](../../packages/attempt/src/workspace.ts).
Start with identical Git trees and a cold/warm split; measure entry p50/p95, setup bytes/inodes, worktree occupancy, capture and cleanup. Start with end-to-end Attempt latency and failures from `system work report` and `work trace`, stratified by cache state, repo size and natural overlap. Those reports do not time checkout, capture and cleanup separately. A focused measurement should also check output tree, parents, Artifact identity and owned cleanup. Do not port a persistent pool or a checkout shortcut solely because it helps a different lifecycle.

**Local pilot (not an Orca benchmark):** on Linux tmpfs, Git 2.56.1, 15 interleaved samples per mode, System add/capture/remove totals at 4,096 tracked files were p50/p95 260/411 ms (default) vs 240/459 ms (four checkout workers); at 12,000, 572/825 vs 509/814 ms. The sample p95 is near the maximum at this size. All captures kept the exact input tree and cleanup. Capture dominated these fixtures, so the [Orca parallel-checkout knob](https://github.com/stablyai/orca/blob/b9eb07e65d682253a746777320767ff1ff1717fc/src/main/git/worktrees/creation/checkout-workers-git-args.ts#L45-L83) is not a justified System default. No package install, real repo workload or full Orca lifecycle was measured.

**Six-Attempt pilot:** on a 933-file System-derived checkout (same Git/tmpfs, 32 rounds per arm), the edited cohort's one vs six p50/p95 in ms was checkout 66/105 vs 75/177, capture 96/155 vs 120/344, cleanup 7/17 vs 8/18, and batch 170/279 vs 230/520. Across clean, edited and add-barrier cohorts, including warmups, 700 Attempts preserved exact trees and left no registrations. This was not a Host, dependency-install or Orca comparison.
One preliminary run hit a concurrent `commondir` read failure; staging a partial sibling registration reproduced it through `runAttempt` before the turn, and restoring the sibling metadata recovered. Git [publishes the worktree metadata in several writes](https://github.com/git/git/blob/v2.56.1/builtin/worktree.c#L505-L544). The measured batches did not reproduce it naturally. Investigate the narrow metadata overlap before changing defaults; serializing all add/remove made the edited six-Attempt control slower.

### Package decisions: keep, learn, conditional port, reject

This is the integration decision index for all 19 current workspace packages, not a new list of features. O/T identifiers refer to the pinned mechanism rows in this report. A blank implementation recommendation is written as **no port now**. An experiment is not an authorization: use an existing seam, configuration, and test suite; preserve authority, defaults and the no-new-workflow constraint. The original source audit is against the pinned System baseline above. The evidence column reconciles it with draft head `e7e7782b` and explicitly scoped follow-up changes; a proposed test is not evidence of a run. Prioritize a demonstrated mismatch, then a test-only lesson, then measured substitution; stop if the cheaper native change wins.

| System package | Keep | Learn and trade-off | Consider porting only if… | Do not take; smallest acceptance test | Evidence now / next proof |
| --- | --- | --- | --- | --- | --- |
| [`artifacts`](https://github.com/tsuuanmi/System/blob/39c4ed09c1a6dee3edc7cd2a5b5089c989d270cc/packages/artifacts/README.md) | Keep typed envelope identity, classification floor and verified stored bytes in envelope.ts and artifacts.ts. | O17/O14: preview content can be useful but is not evidence; current bounded reply slices after reading the blob, not streaming. | Only pure backtick-run/fence sizing in an existing read-only consumer if a bounded excerpt breaks. No change to Artifact schema or storage. | No active HTML, implicit sibling files or network. Test long fence + Unicode + relative link: all output stays within cap including framing, underlying bytes and ID remain equal. | Envelope identity uses sorted input IDs and verified stored bytes; equal bytes may have multiple occurrences. The current DSH read collects and validates the stream before slicing: qualify a bounded preview only in one inert caller, with unchanged digest, classification floor and no sibling reads. [System evidence](../../packages/artifacts/tests/artifacts.test.ts). |
| [`attempt`](https://github.com/tsuuanmi/System/blob/39c4ed09c1a6dee3edc7cd2a5b5089c989d270cc/packages/attempt/README.md) | Keep tracked cache fill, frozen install, atomic done publication and cleanup (dependencies.ts:65–100). | O04/O28 separate byte and entry counts; current 256 MiB limit bounds names, not copied contents. Extra filesystem reads can erase speed gains. | Only createWorktreeCopyBudgetTracker arithmetic in the existing lstat loop after measuring real cold exports and approving limits; no config change in this PR. | No ignored-file copying or partial cache. Exact bytes/count install once; +1 byte or +1 tiny entry never publishes; cancellation leaves winning stage intact. | Per-stream capture marks only actual loss. Component-aware linking now keeps a dotted workspace path in each live Attempt; two temporary Attempts retain distinct bytes with one fake install and an unchanged cache. Budget port still needs a measured cold-export bottleneck, separate byte/entry caps and a cancellation control. [System evidence](../../packages/attempt/tests/dependencies.test.ts). |
| [`bootstrap`](https://github.com/tsuuanmi/System/blob/39c4ed09c1a6dee3edc7cd2a5b5089c989d270cc/packages/bootstrap/README.md) | Keep one repo config snapshot and draft-only output; draftChecks already excludes job/step if and matrix. | O29 distinguishes unsupported input from warnings. The original draft silently dropped reusable job-level uses; the local diagnostic now reports one named omission. | No VM port; adapt one notTranslated reason in work draftChecks, rendered by Bootstrap unchanged. No extra dependency/command. | No nested workflow fetch or execution. Reusable job + plain run + setup-only step: one qualified skip reason, identical draft, separate setup and zero writes. | The draft planner now reports job-scoped reusable calls and retains ordinary runs and setup notes. Nested Actions semantics remain unsupported; reporting them is not a license to resolve or execute them. [System evidence](../../packages/bootstrap/tests/bootstrap-plan.test.ts). |
| [`bundle`](https://github.com/tsuuanmi/System/blob/39c4ed09c1a6dee3edc7cd2a5b5089c989d270cc/packages/bundle/README.md) | Keep declarative DSH row composition, single profile and the bundle/doctor checks. | O29: distinguish missing required dependency, incompatible config and intentional opt-out when explaining readiness. | None: use Loader and Doctor, not VM recipe probes; leave composition unchanged. | No second manifest, automatic row enablement or VM provisioner. Fake profile: web disabled is benign; an absent Work dependency names the exact row, not all inactive rows as faults. | The loader names the missing required service in the existing Cordis fixture. Compare disabled optional Web versus absent required Work offline; leave recipe provisioning and manifest ownership with DSH. [System evidence](../../packages/bundle/tests/patch-merge.test.ts). |
| [`cli`](https://github.com/tsuuanmi/System/blob/39c4ed09c1a6dee3edc7cd2a5b5089c989d270cc/packages/cli/README.md) | Keep ordered structured Work trace and existing failed-check commit/stream evidence (cli.ts:928–1007). | O13 backward tail scan can improve handoff; Host already reads check outputs, so no claim of less I/O. The local trace now shows the typed leftover count when a check fails with exit 0. No new read or upstream log helper. | Only findPromptLogTailStart/truncateLogTailForPrompt into opt-in compact text if real evidence overload; adapt for UTF-8, redaction and missing tail markers. | No first-five-only evidence filter or JSON changes. Unicode, CRLF and missing blob tests preserve cause and ID, bound output, zero new Host calls. Fake exit 0 + one leftover must explain why it failed. | Exact trace, JSON and exit codes remain. Existing output identifies requested versus reported served model and the exact leftover-process count; an opt-in tail must retain check ID, handle CRLF/multibyte and incur zero extra Host reads. [System evidence](../../packages/cli/tests/cli.test.ts). |
| [`doctor`](https://github.com/tsuuanmi/System/blob/39c4ed09c1a6dee3edc7cd2a5b5089c989d270cc/packages/doctor/README.md) | Keep typed required/disabled/busy statuses and unmounted storage = not probed (doctor.ts:60–95). | Orca's environment doctor assigns action by stable check ID, distinct missing dependency vs failed probe. [Orca checks](https://github.com/stablyai/orca/blob/b9eb07e65d682253a746777320767ff1ff1717fc/src/main/environment-doctor/environment-doctor-check.ts#L72-L88). | None. Optional human-only formatReport hint from typed rows if these cases confuse operators; preserve JSON and exit status. | No installer, raw log or automatic repair. Missing storage calls probe zero times and says inspect mount; mounted failure calls once and says inspect durable readback, busy/disabled unchanged. | Existing Loader probes distinguish inactive or disabled, unavailable store, and failed mounted probe. The mixed-release regression runs real Artifact Domain hydration over in-memory storage: frozen and healthy rows verify, unreadable rows do not fetch blobs. This is a compatibility test, not repair. [System evidence](../../packages/doctor/tests/doctor.test.ts). |
| [`effects`](https://github.com/tsuuanmi/System/blob/39c4ed09c1a6dee3edc7cd2a5b5089c989d270cc/packages/effects/README.md) | Keep full ref equality, exact checked candidate against current tip, nonforce leased update and reconciliation. | O44 parseRunFilter keeps IDs as strings and requires repository context; upstream next-matching-attempt recipe is weaker than exact evidence. | Only URL/parser rules for a real read-only run-link consumer; retain repo, run, attempt, head and check. No RuntimeClientError import or authority change. | No lookup of 'latest green'. Same run with old green/new unreadable or other repo yields no proof/write; exact run only displays observations. | O44 is a potential read-only run-reference parser, not evidence. Require full repo, SHA, run ID as decimal text, attempt and check binding; a valid parser result cannot submit or approve an Effect. [System evidence](../../packages/effects/tests/github.test.ts). |
| [`git`](https://github.com/tsuuanmi/System/blob/39c4ed09c1a6dee3edc7cd2a5b5089c989d270cc/packages/git/README.md) | Keep detached locks, exact parents and ownership-specific removal; no global prune (git/src/index.ts:155–161,387–394). | O26/O27 composes compensating cleanup and protects replacement checkout; local promise cannot fence another Host. | None until actual overlap reproduced. If needed, strengthen ownership verification at Attempt cleanup rather than importing IPC logic. | No automatic branch deletion. On setup fail plus overlapping cleanup and reused path, preserve original error, remove only owned registration, sibling/replacement unchanged. | Exact detached checkout registration and targeted cleanup stay authoritative. A real temp-Git fixture already protects an unrelated reused path; no cross-process cleanup port absent an overlap proof with both owners. [System evidence](../../packages/git/tests/git.test.ts). |
| [`host`](https://github.com/tsuuanmi/System/blob/39c4ed09c1a6dee3edc7cd2a5b5089c989d270cc/packages/host/README.md) | Keep the home lock and one irreversible shutdown in host/src/serve.ts:79–127; drain, held snapshot and close have one owner. | O05: retryable proof can be repeated before shutdown; once sockets close there is no safe repeat. System already joins concurrent stop. | None now: use the existing stopping promise. Only isolate pre-close proof if two callers demonstrably duplicate it. | No process-host import or retry after close. In native or fake drain fixture, first drain rejects, two new requests race: two drains in total, one snapshot and one close. | The held snapshot and irreversible shutdown have one owner; concurrent stop joins one drain. Port no PTY exit machinery. Prove a second actual drain on one Host before weakening this existing ownership boundary. [System evidence](../../packages/host/tests/missing-service.test.ts). |
| [`host-protocol`](https://github.com/tsuuanmi/System/blob/39c4ed09c1a6dee3edc7cd2a5b5089c989d270cc/packages/host-protocol/README.md) | Keep versioned socket operations and seq > after in operations.ts:350–425; status merely projects Work. | O08: make a caller key of host, Work and latest hold sequence; event time or total count alone cannot distinguish re-hold. | None: upstream session/epoch types do not map. Use existing events and ask for fresh state when the origin is unknown. | No receipt store or read acknowledgement that mutates Work. Same hold redelivered once, resume/re-hold twice, other repo separate; add only if duplicate notices are observed. | The Work ID and event sequence own recovery, not the Orca client session. One report-only hold identifier is justified only after evidence of duplicate same-hold notices and two distinct re-holds in a fixture. [System evidence](../../packages/host-protocol/tests/client.test.ts). |
| [`install`](https://github.com/tsuuanmi/System/blob/39c4ed09c1a6dee3edc7cd2a5b5089c989d270cc/packages/install/README.md) | Keep owned item-line symlink via current, foreign paths untouched, pending receipt and N−1 rollback. | O37 verifies fresh discovery; validating inside the link helper would read old bytes because linking precedes the switch. | No discovery engine. If a real missing-link report occurs, adapt an injected post-switch readability check of owned item-line/SKILL.md; only warn, no I/O to foreign path. | No WSL/provider discovery, rewrites or claim a client loaded it. Same link A-readable → B-missing → revert A; one B warning, clean first install, rollback unchanged. | The effective clone/revert rehearsal now compares actual skill bytes to the pinned Git blob when supported. Temporary filesystem controls pass; native upgrade qualification is separate and is not implied by Build. [System evidence](../../packages/install/bin/upgrade-rehearsal.mjs). |
| [`mcp`](https://github.com/tsuuanmi/System/blob/39c4ed09c1a6dee3edc7cd2a5b5089c989d270cc/packages/mcp/README.md) | Keep scoped operation table, Operator probe and policy recheck in mcp/src/mcp.ts:559–649. | O21: distinguish no entitlement, unknown and temporarily unavailable without displaying hidden tools. | None: selectively expose an existing redacted why/down diagnostic only after observed triage ambiguity; no config key or schema now. | No connector ACL or client title as authorization. Disabled/unlisted clients cannot dispatch, transient socket recovery emits one list change, none imply approval. | Keep caller/Operator separation. Do not treat advertised tools or client titles as grants. A redacted unavailable-versus-disabled clarification may be studied only if it does not expose omitted tool names or require new authority. [System evidence](../../packages/mcp/tests/resources.test.ts). |
| [`runtime-cli`](https://github.com/tsuuanmi/System/blob/39c4ed09c1a6dee3edc7cd2a5b5089c989d270cc/packages/runtime-cli/README.md) | Keep DSH process ownership, agentWorker.end identity and gone semantics (agent.ts:146–187). | O05/O32 share proof for one owner, but leader exit differs from process-range drain. Test duplicate recovery stops first. | Only RetryableProcessExitProof.run/clear semantics if overlap reproduced; prefer existing lazyVersion promise pattern and bound to Attempt plus process start identity. | No PTY manager or proof reused across incarnations. Parallel fake ends share one probe, false/throw allows retry, changed process cannot consume receipt. | Pre-spawn cancel settles without a child; keep DSH ownership after spawn. If duplicate stops are observed, qualify a same-Attempt single-flight proof against a reused PID and false/throw outcomes; no extra signaling. [System evidence](../../packages/runtime-cli/tests/agent.test.ts). |
| [`runtime-web`](https://github.com/tsuuanmi/System/blob/39c4ed09c1a6dee3edc7cd2a5b5089c989d270cc/packages/runtime-web/README.md) | Keep webPrompt framing separate from tilde output parser, private capture by Attempt and existing attachment path. | O14 has a single-pass fence scan; the original input path repeated substring checks; the local forward cursor avoids rescanning the prefix. Measure long backtick sequences; typical prompt should remain identical. | Only maxBacktickRunLength(text, 2) + 1 in webPrompt.fenced if meaningfully faster. Whole fence helper would change minimal delimiter and maybe attachment threshold. | No annotation UI, raw DOM disclosure or modified outputs. 0/2/3/4/4096 runs give 3/3/4/5/4097 delimiter; same bytes and split around threshold. | Implemented a native forward fence search instead of copying Orca. The 206-fixture experiment kept exact bytes and attachment thresholds; the 4 MiB pathological case measured about 239 to 3.6 ms for formatting, not a browser benchmark. [System evidence](../../packages/runtime-web/tests/logic.unit.test.ts). |
| [`schedule`](https://github.com/tsuuanmi/System/blob/39c4ed09c1a6dee3edc7cd2a5b5089c989d270cc/packages/schedule/README.md) | Keep fresh heldWorks recheck, pass locks, 12h threshold and receipt-based skips. | O23/O36 suggest branch-specific guidance. The original hold text could imply an approval option; the local text only asks the caller to inspect the current Work. | None: safest small wording is inspect via system work show and let the existing CLI render fresh options. Do not duplicate policy in Schedule. | No new timer/store or held-only notification by default. Unknown Effect or Outside hold must suggest inspection, zero writes; genuine supported decisions stay visible in Work show. | Both Item hold notices and Work firing skips point to read-only Work inspection. The existing Linux smoke proves the same Work ID, unchanged cursor and no additional Work; retain default notifier behavior. [System evidence](../../packages/schedule/tests/schedule.test.ts). |
| [`testing`](https://github.com/tsuuanmi/System/blob/39c4ed09c1a6dee3edc7cd2a5b5089c989d270cc/packages/testing/README.md) | Keep existing fake-host/sandbox tiers and actual authority checks (testing/smoke/authority.test.ts:193–268). | O35: exercise accepted receipt replay, opposite answer and move past held state, rather than new synthetic orchestration. | Port no runtime code; extend one current fixture only if a second decided event or Effect is not already caught. | No Orca DB, no forced success for a new duplicate. Same receipt after restart produces one decision and at most one Effect; conflicting or newly stale answer refuses. | Keep the existing fake-host/unit/smoke split. Add a fault only when it distinguishes two observable outcomes; verify the selected result rather than inferring coverage from exit zero alone. [System evidence](../../packages/testing/smoke/schedule-work.test.ts). |
| [`verifiers`](https://github.com/tsuuanmi/System/blob/39c4ed09c1a6dee3edc7cd2a5b5089c989d270cc/packages/verifiers/README.md) | Keep pinned criteria before linked setup shortcuts; no fallback to current config when a pin is unreadable (attempt-setup.ts:42–69). | O29: distinguish failed setup, no applicable setup and optional warning; reasons improve diagnosis, not acceptance. | None: label existing CONFIG errors only if operators cannot distinguish them. Reuse existing criteria parsing and binding. | No recipe runner/provisioning or off-path setup. Invalid pin with valid current config and failed bind both fail by reason with zero spawns; no setup reports ran:[] and no Verdict. | Keep the exact subject and approved criteria as the authority. A shorter operator summary may help; a missing output tail, exit zero or a retry does not override a failed check-run Artifact. [System evidence](../../packages/verifiers/tests/check-reuse.test.ts). |
| [`work`](https://github.com/tsuuanmi/System/blob/39c4ed09c1a6dee3edc7cd2a5b5089c989d270cc/packages/work/README.md) | Keep authorized reopen, durable Work receipts and settled predecessors (drive.ts:270–297, next-move.ts:52–55). | O15 names the blockers and next action. System currently returns a generic dependency failure; include IDs only after caller authority succeeds. | No literal port; derive blocking IDs using existing settled and WorkError. Add typed detail only if a consumer needs it. | No new Dispatch ledger or replacement Task. Fake mix succeeded/skipped/pending/failed: name only last two, no reopen event or dispatch; non-operator refusal still comes first. | Use the existing settled predicate and approval receipts. The refusal reports only unsettled IDs after authority checks; skipped/succeeded dependencies stay out and the rejected retry opens no Work event. [System evidence](../../packages/work/tests/controller.test.ts). |
| [`workflows`](https://github.com/tsuuanmi/System/blob/39c4ed09c1a6dee3edc7cd2a5b5089c989d270cc/packages/workflows/README.md) | Keep read-only review.yaml, ranked, evidenced findings and no Verdict implied. | O11/O12 show bounded side-aware notes. Upstream note contract lacks pinned SHA, original ID and range; caller must attach them. | Only pure orderLineRange/toDiffCommentLineTarget in an existing caller mapper that already has validated rows. Never in the YAML resolver. | No renderer, auto-review submission or clamping across gaps. Reverse LEFT endpoints at same head maps once; changed head/unmapped endpoint stays unmapped; dedupe original ID. | Current review stays read-only, and final verification is owned by the workflow's check. Only consider a pure diff-side mapping helper with an existing verified producer and both endpoints bound to the same SHA. [System evidence](../../packages/workflows/tests/workflows.test.ts). |

**Order:** first test the neutral hold hint, explain leftover-process failures in Trace, and report skipped reusable jobs without interpreting their semantics. Then run parity probes for any pure helpers, such as the single-pass fence scan. A measured cold-cache problem or duplicate-stop problem can justify a later narrow port; otherwise, keep the current implementation. This package map takes precedence over a broader candidate above when the smaller local proof is sufficient.
