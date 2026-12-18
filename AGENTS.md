# Agent instructions

System is a DSH-hosted **durable work control plane**, not an agent runtime.
See [packages](packages/README.md), [test stand-ins](packages/testing/support/README.md),
[PLAN.md](PLAN.md) and [GLOSSARY.md](GLOSSARY.md). The Host stores open Items
(`items_show`, `item_new`; ADR-0049) and repository checks
(`system repo config show <path>`; ADR-0052).

## Read before changing

1. Read [operator usage](README.md#how-the-operator-uses-system-today) and
   [Product Charter](docs/requirements/purpose.md) for MVP scope.
2. Read the [docs router](docs/README.md), [governance profile](docs/governance/documentation.md)
   and [decisions](docs/decisions/README.md), starting with ADR-0001 to ADR-0003.
3. Read relevant [architecture](docs/architecture/control-plane.md) and
   [reuse-first map](docs/architecture/reuse-first-architecture.md) (draft)
   before research and proposals. Research is evidence, not a production promise.
4. Run `python3 scripts/docs.py trace <path-or-ID>` for affected documents
   and IDs. Read the nearest README, implementation and tests.
5. For changes to plugin `apply`/`inject`/`Config`, services or
   `packages/bundle/cordis.patch.yml`, follow [.agents/skills/dsh-doc/SKILL.md](.agents/skills/dsh-doc/SKILL.md).

For unfamiliar or complex features, research existing open-source projects on GitHub before implementing. Compare their approaches, architecture, licenses, and trade-offs. Choose the most suitable solution for the current project instead of reinventing the wheel.

## Product invariants

- **Use before expansion** (Charter 14). Fix problems seen in real use before
  adding planners, graphs or plugins. A Work may span **Engineering** (systems,
  workflows, automation, pipelines), **Development** (applications, tools,
  services, features) and **Scientific Research** (traceable, tested claims).
  Only `develop` and `research` ship. The proposed `engineering` Workflow needs
  a measured implementation and operational verification. Do not expand the
  [frozen release gate](docs/requirements/stability.md).
- **Drafts are not decisions.** Neither [Vision](docs/requirements/vision.md)
  nor [Everything Is A Plugin](docs/architecture/plugin-composition-principles.md)
  (Charter 13) establishes implementation or overrides ADR-0012, ADR-0017,
  ADR-0020, ADR-0025 or any accepted ADR. Behavior changes require an ADR.
- **Work-first, whole-task first.** Task is the primitive. One eligible
  Worker may handle a multi-step Task in one Attempt. Split only for
  independent evidence, failure isolation or measured quality/cost. Prove
  competence end to end; capabilities gate eligibility and permissions,
  not competence.
- **One core.** Put domain differences in adapters, Tasks and verification
  policy. Workflow files are optional versioned configuration. Keep DAGs
  and verifier selection there, never in domain-specific controller code.
  No separate stored Work types or engines.
- **Artifact-first.** Hand off immutable Artifact IDs, not transcripts or
  mutable paths. Replay pinned specs and recorded observations deterministically,
  without repeating model inference.
- **Verification as capability.** Bind Verdicts to exact Artifact IDs, criteria
  and versions. No universal code/model review pipeline. Configuration alone
  cannot establish active plugins or tested reliability.
- **Control plane on DSH.** Reuse DSH/Cordis hosting, plugin composition and
  available Worker execution. No parallel plugin manager or general model loop.
- **Config-first optionality.** Enforce plugin dependency, version and security
  checks. Apply the operator's rules (2026-12-02):
  - Delete code with no caller in src, bin or checks.
  - Disable in-use optional features in the effective DSH config; don't delete.
  - Delete retired features and record why in one line in PLAN.md or an ADR.
- **Authority and effects.** Workers and community plugins cannot silently
  expand authority. Never blindly retry an unknown Effect. A Worker's prompt
  is an attempt, not an Effect (operator, 2026-12-14). Drain, hold or reconcile
  in-flight work safely before unloading plugins.
- **Stay changeable** ([Charter](docs/requirements/purpose.md#philosophy) 11).
  Prefer deletion or simplification. Don't duplicate code, tests or other docs
  in prose. At each milestone record active-core and docs growth in
  [PLAN.md](PLAN.md) as a trend ([ADR-0015](docs/decisions/ADR-0015-changeability-is-measured-not-budgeted.md)).
  Judge changeability by first-Work merges, recurring failures and resolution time.
- **Build less. Reuse more. Verify outcomes. Stay replaceable. Do not build
  the wheel.** Build for the best tools of tomorrow, using the best tools
  available today. Test the best authorized end-to-end route first, including
  current AI, tools and SDKs. Build only for demonstrated gaps in continuity,
  authority, reproducibility, interoperability, quality or total cost. Remove
  obsolete scaffolding (Charter 15; ADR-0044).
- **Provider choice belongs to the operator.** Clients and Workers never own
  canonical Work or trap evidence in sessions. Before adopting a model,
  harness, tool, standard or method, compare reuse and no change. Validate
  contracts on pinned tasks, measure cost and operator effort, test recovery
  on a real Host and document rollback. Discovery does not authorize installation
  or activation. Follow the [evolution contract](docs/architecture/reuse-first-architecture.md#evolution-without-lock-in-a-replaceability-contract),
  accepted ADRs and stable release gate.

- **Fast, testable feedback** (Charter 12):
  - Every behavior change comes with a test that failed first.
  - A new CLI command or MCP tool has a smoke test through a real Host: three
    DF features passed their unit tests and failed at first real use.
  - Keep the repository's checks (its stored config) within their time budget.
  - Treat a flaky test as a defect to fix before new features.
  - A Worker never skips a flaky test, adds a sleep or retries it until it
    passes. When the Item cannot find the root cause, it deletes the test,
    writes why in the Item's result and records an Escaped defect; the
    behaviour the test guarded keeps a deterministic test.
- **No petty failures** (operator, 2026-12-02): System is in development, so
  nothing may fail for a reason unrelated to the work.
  - No total-time limit. A wait goes on while there is progress (the process
    lives, the connection is open, output still comes); a stall is judged by
    "no progress for N", and every remaining bound is a wide backstop read
    from config, never a constant: duration depends on load, the number of
    checks and the machine.
  - No regex over English text in the output of git, a CLI or an error
    message. Use machine-readable output: `--porcelain`, `-z`, JSON, exit
    codes, structured fields. Only six exceptions: the ChatGPT UI text the
    web driver matches, kept in the UI map YAML; formats System itself
    specifies (`sha256:` IDs); secret redaction; kernel
    ABI formats (`/proc`); Chrome's protocol error `session closed`, which
    has no code or name of its own (operator, 2026-12-08); the sentences
    Antigravity prints for a signed-out, locked or limited Account, which has
    no typed signal or status command, kept in one data file (operator,
    2026-12-12).
  - No hardcoded names, paths or hosts: branches and the remote come from
    the repository's config in the Host's store, tools are found on `PATH` or in config.
  - Every git call goes through `@system/git`.
  - Compatibility is kept with the previous release only (N-1); each
    compatibility path says in a comment which release removes it.
    A stored Artifact or Work record is not under this rule: it stays readable
    for as long as it is stored, and its read path is not removed (operator,
    2026-12-07).
  - A new key in a stored record or in the repository config
    (`repo-config@1`, `system repo config set`) takes two releases: the
    release that reads it, then the release that writes it. Every such
    schema is strict, so the previous release cannot read a key it does not
    know and a revert stops at it. A new Artifact kind needs one release
    (operator, 2026-12-12; [RES-0048](docs/research/RES-0048-package-review-20261212.md)).
- **Standards and determinism** (Charter 8): before inventing a format or
  mechanism, name the existing standard you considered (git, JSON Schema,
  MCP, systemd...). What System records stays deterministic and
  artifact-based.

## Sessions

Keep project state in the repository (PLAN.md, PRs, docs) or System
(Artifacts), never in session memory or chat. Any session must be replaceable.

## Documentation change rules

Follow [the portable standard](docs/governance/documentation-architecture.md).
Update authoritative docs with behavior changes. Give each fact one home.
Keep typed edges in front matter. Never edit generated indexes by hand or
treat external audit evidence as System implementation truth.

## Required verification

Run `python3 scripts/docs.py check` and
`python3 scripts/docs.py sync --check`. On a PR with covered paths run
`python3 scripts/docs.py impact <base-ref>`. Also run `corepack pnpm check` and the checks of
the repository's config (`system repo config show <path>`), among them `format` (`corepack pnpm format:check`).
Run `corepack pnpm format` to write the formatting before you commit. Report what was not verified.
