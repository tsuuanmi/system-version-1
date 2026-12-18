# Agent instructions

System is a DSH-hosted **durable work control plane**, not a new agent runtime.
The source is in [packages](packages/README.md); [test support](packages/testing/support/README.md)
holds the shared test stand-ins. Finished milestones and open work are in
[PLAN.md](PLAN.md) and the Items in the Host's store (`items_show`, `item_new`; ADR-0049); [GLOSSARY.md](GLOSSARY.md) is the
vocabulary. Changes to this repository are checked by the checks of its config
in the Host's store (`system repo config show <path>`; ADR-0052).

## Read before changing

1. Read [how the operator uses System today](README.md#how-the-operator-uses-system-today)
   and the [Product Charter](docs/requirements/purpose.md) (it holds the MVP scope).
2. Read the [documentation router](docs/README.md), the
   [local governance profile](docs/governance/documentation.md) and the
   [decisions index](docs/decisions/README.md), which is the list of ADRs
   (start with the founding ADR-0001 to ADR-0003).
3. Read relevant [control-plane architecture](docs/architecture/control-plane.md)
   and the [reuse-first whole-System map](docs/architecture/reuse-first-architecture.md),
   then research and proposals. The reuse-first map is a draft; research is
   evidence, not a production promise.
4. Run `python3 scripts/docs.py trace <path-or-ID>` on existing affected
   documents/IDs. Read the nearest README, implementation and tests of the
   source you change.
5. A change to a package's plugin shape (its entry `apply`/`inject`/`Config`, services, or `packages/bundle/cordis.patch.yml`) follows [.agents/skills/dsh-doc/SKILL.md](.agents/skills/dsh-doc/SKILL.md).

For unfamiliar or complex features, research existing open-source projects on GitHub before implementing. Compare their approaches, architecture, licenses, and trade-offs. Choose the most suitable solution for the current project instead of reinventing the wheel.

## Product invariants

- **Use before expansion** (Charter 14): the three priority outcome
  lenses are **Engineering** (systems, workflows, automation and
  pipelines), **Development** (apps, services, tools and features)
  and **Scientific Research** (tested, traceable claims). Target
  configurable `engineering`, `develop` and `research` Workflows,
  **not** three engines or stored Work types. Only `develop` and
  `research` are bundled; `engineering` needs a separate measured
  implementation and domain-specific verification. No expansion of the
  frozen stable-release gate. A Work can span these outcomes. Prefer using
  System on real tasks and fixing what they reveal to adding a planner,
  a graph or a plugin nobody has needed yet. The gate a release passes to
  be called a stable release, and the scope frozen for it, are in
  [docs/requirements/stability.md](docs/requirements/stability.md).
- **Drafts are not decisions:** the [Vision](docs/requirements/vision.md)
  and the [Everything Is A Plugin principles](docs/architecture/plugin-composition-principles.md)
  (Charter 13) are drafts. Nothing in them is implemented or overrides an
  accepted ADR (ADR-0012, ADR-0017, ADR-0020 and ADR-0025 among them); a
  change of behaviour needs its own ADR.
- **Work-first, whole-task first:** Task is the primitive; a Workflow
  is an optional versioned **config file**. One eligible Worker may
  execute an authorized complex multi-step Task in one Attempt.
  Decompose only when independent evidence, failure isolation or
  measured quality/cost warrants it, not because tasks have stages.
  Worker capabilities gate eligibility and permissions, **not actual
  problem-solving competence**. Use end-to-end tests and exact-subject
  verification; keep DAGs and verifier selection in Workflow config,
  never domain-specific controller code.
- **Artifact-first:** inter-Worker handoff uses immutable **Artifact IDs**,
  not copied conversation transcripts or mutable workspace paths. Controller
  replay is deterministic from pinned specs and recorded observations, not
  repeated LLM inference.
- **Verification as capability:** bind each configured verification verdict
  to an exact Artifact ID, criteria and version; do not force a universal
  code-review or model-review pipeline onto unrelated workflows.
- **Control plane on DSH:** reuse DSH/Cordis for hosting, plugin composition
  and available Worker execution. Do not build a parallel plugin manager or
  general-purpose model loop.
- **Config-first optionality:** optional plugins are disabled/enabled in the
  effective DSH composition. Plugin admission must respect dependency, version
  and security checks. Unused code is decided three ways (operator, 2026-12-02):
  - code nothing reads (no caller in src, bin or a check) is deleted;
  - an optional feature that is in use is disabled in config, not deleted;
  - a retired feature is deleted, with one line why in PLAN.md or an ADR.
- **Cross-domain MVP:** one core supports both Software Engineering and
  Research, with domain differences in Worker adapters, task definitions and
  verification policies. No domain-specific controller branch.
- **Authority and effects:** no Worker or community plugin silently expands
  authority. An Effect whose outcome is unknown is never retried blindly; a
  Worker's prompt is an attempt, not an Effect (operator, 2026-12-14). Plugin
  unload with in-flight work requires a safe drain/hold/reconciliation path.
- **Evidence over claims:** verification applies to the exact artifact.
  Never assert tested reliability or active plugins from configuration
  documentation alone.
- **Stay changeable** ([Charter](docs/requirements/purpose.md#philosophy)
  11): growth is fine, but losing the ability to change is not.
  - Prefer deleting or simplifying to adding a layer.
  - Record growth of the active core and the docs at each milestone in
    [PLAN.md](PLAN.md) as a trend ([ADR-0015](docs/decisions/ADR-0015-changeability-is-measured-not-budgeted.md));
    changeability is judged by first-Work merges, recurring failures and time to resolution.
  - Never let docs restate what code, tests or another doc already say.
- **Build less. Reuse more. Verify outcomes. Stay replaceable. Do not
  build the wheel.** Build for the best tools of tomorrow, using the
  best tools available today. Do not presume Claude, ChatGPT or other agents,
  SDKs or existing tools cannot perform a requested outcome. First
  compare a competent, authorized end-to-end baseline using what's
  available now; build only for a demonstrated gap in continuity,
  authority, reproducibility, interoperability, quality or total cost.
  Remove old scaffolding when a better existing tool makes it obsolete
  (Charter philosophy 15; ADR-0044).
- **Evolve by replacement, not accumulation:** support Engineering,
  Development and Scientific Research through replaceable Workflow
  configurations over one Work/Artifact/Verifier control plane.
  Provider choice belongs to the operator: qualified clients and
  Workers must not own canonical Work or trap evidence in sessions. Before adopting a new AI model,
  agent harness, tool, standard or method, compare reuse/no-change,
  validate the capability contract on pinned tasks, quantify cost and
  operator effort, test real-Host recovery, and document rollback. A
  discovered release is not automatic authority to install or enable.
  Follow the [reuse-first evolution contract](docs/architecture/reuse-first-architecture.md#evolution-without-lock-in-a-replaceability-contract),
  accepted ADRs and the stable release gate.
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

A session (Claude Code or another) is only how the operator talks to
System: any session can be replaced by a new one and everything keeps
working. Keep project state in the repository (PLAN.md, pull requests, docs) or
in System (Artifacts), never in a session's own memory or
chat.

## Documentation change rules

Use [the portable standard](docs/governance/documentation-architecture.md).
Update authoritative documents in the same change as the behavior they
describe. Keep one home per fact, put typed edges in front matter, do not edit
generated indexes manually, and never treat external audit evidence as
System implementation truth.

## Required verification

Run `python3 scripts/docs.py check` and
`python3 scripts/docs.py sync --check`. On a PR with covered paths run
`python3 scripts/docs.py impact <base-ref>`. Also run `corepack pnpm check` and the checks of
the repository's config (`system repo config show <path>`), among them `format` (`corepack pnpm format:check`).
Run `corepack pnpm format` to write the formatting before you commit. Report what was not verified.
