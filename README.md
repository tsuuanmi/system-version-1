# System

**System is the gate and the ledger for the work one operator delegates to AI Workers.**

**Work persists. Workers change. Humans govern.**

> **Build for the best tools of tomorrow, using the best tools available today.**

**Build less. Reuse more. Verify outcomes. Stay replaceable. Do not build the wheel.**

System manages work continuity, authorization and verifiable outcomes across
different Worker runtimes. It runs on a **DSH/Cordis host and plugin foundation**:
the active service composition is deliberately small, while optional
capabilities and community plugins can be enabled or disabled by configuration
without deleting their source.

**Current state:** the MVP-0 milestones and the iterations after them (Brainstorm
among them) are finished and recorded in [PLAN.md](PLAN.md) section 1; open work
is the Items in the Host's store (`system status`, `items_show`; create one with `item_new`), and [GLOSSARY.md](GLOSSARY.md) is the
vocabulary. System runs on the `system` DSH profile: `system work` admits
Workflow files or direct Tasks and runs them durably, with Claude Code and Codex
accounts as Workers, verifies results with the repository's pinned checks or
citation checks, and publishes a checked commit as one pull request (a draft, or
merged when its base is on the `mergeInto` allowlist, `dev`; `main` stays the
operator's, ADR-0008). `system approve` is for a human at a terminal. The
original MVP-0 plan is kept at
[its pinned commit](https://github.com/tsuuanmi/System/blob/709942819e56c57452bf72c2db019c845fca1d74/PLAN.md) as history.

## How the operator uses System today

The operator works in **Claude Projects and the Claude app**, from a
workstation, laptop or phone, and reaches the System Host through the
configured **MCP** connection. A main Claude thread acts as coordinator:
it takes the initial request, breaks it into smaller threads within the
project and uses Claude's project context and memory. Claude supplies the
interface and the conversation. System owns the durable Work record,
Artifacts, Verdicts and authorization, so the actual outcome does not
depend on a particular thread or device. This is the operator's working
setup, not a promise that every new cloud thread inherits MCP access.
See [MCP clients](docs/operations/mcp-clients.md).

## Product principle: stand on the shoulders of giants

**Never assume existing AI cannot do the job.** Start by evaluating
whether current models, agents and proven software can accomplish the
*whole intended outcome*. Reuse the result when it meets the evidence,
cost and safety requirements; build a new capability only for an observed
gap. Future models may remove the need for today's scaffolding.

System should **reuse existing AI products, models, runtimes, protocols,
scientific tools and the operator's qualified computing resources** rather
than rebuilding them. The target is an Anthropic-style research and
development system with **more heterogeneous Workers and lower *measured*
total cost per verified outcome**, not the greatest agent count. This is
a product hypothesis, **not** a demonstrated cost advantage or a claim
that System reproduces Anthropic's internal biology platform.

Claude Projects remains the current client/coordinator; System retains
the durable Work/Artifact/Verifier authority and routes permitted,
capability-matched work to configured Accounts. A Professor-like role
may help plan difficult parallel research, but it proposes Artifacts
rather than owning Items or admission. Reuse deterministic domain tools
and existing infrastructure before spending expensive model reasoning.
Subscription access and existing hardware are neither free nor
unbounded; provider terms, data permissions, recovery, independent
evidence and the full operator/compute cost remain binding.

See the [whole-System architecture and reuse-first cost/quality gates](docs/architecture/reuse-first-architecture.md)
for the component diagram, implemented versus proposed capabilities, and
qualification of new Workers. The [draft Vision](docs/requirements/vision.md#stand-on-the-shoulders-of-giants-reuse-first-earn-the-economics)
records the product ambition. No additional UI, scheduler, orchestration
engine, background research mission or package is authorized by this principle.

**Three Workflow directions, one domain-agnostic Work Controller:**
`engineering` (system integration and operations), `develop`
(applications, tools and software products), and `research`
(scientific/technical investigation). They can be composed by
admitted Work under one Intent and share Work/Attempt, Artifact
and Verifier contracts. **`develop` and `research` are bundled
today; `engineering` is proposed**, not yet an implemented or
qualified operational Workflow. No new Work enum or domain engine.

**Always ready to evolve, without provider lock-in:** clients,
model providers and Workers should be replaceable while preserving
authorized Work, immutable evidence and criteria. No provider
becomes the canonical Work ledger. Qualify each new adapter with
real-Host tests, interruption recovery and rollback; "ready" never
means automatic installation or provider-account policy bypass.
See [provider portability](docs/architecture/reuse-first-architecture.md#provider-portability-flexibility-belongs-to-the-operator).

## Four product goals

1. **Work from anywhere.** Use an existing MCP client to submit, resume
   and review Work. Claude Projects already meets the operator's interface
   and coordination needs. A custom UI like Orca or T3 Code, a second
   coordinator and another project-memory system are not priorities.
2. **Use authorized capacity beyond one caller account.** The Claude
   coordinator is still limited by its Claude account. Execution is
   separate: System can use configured Worker Accounts and supported
   runtimes, including Claude Code, Codex and Website Workers. The
   [web runtime](packages/runtime-web/README.md) is qualified for
   research on supported sites; it is not a general coding runtime.
   Provider limits and terms still apply, and unknown quota is not
   spare quota. See [Accounts and Workers](docs/operations/accounts-and-workers.md).
3. **Run each step where it belongs.** The operator has data-local
   servers, a GPU workstation, an always-on Mac and VPS capacity.
   Send a step only where its capabilities, data permissions and
   purpose fit; private data stays in its authorized environment.
   That is the target, not a claim of fleet scheduling. Today a
   configured [remote Machine](docs/operations/machines.md) can run
   a web Account's browser; remote CLI attempts and checks are not
   yet supported by that mechanism.
4. **Turn an Intent into a deliverable.** The caller takes the initial
   idea and agrees on scope and acceptance where needed. The intended
   experience is to step away while System progresses, tests, evaluates
   and proposes follow-up within those bounds. On return, review the
   product, its evidence and any decision still needed, not the agent
   transcripts. Intent-level planning and acceptance remain future work.

**One AI can handle a complete multi-step Task.** System does not
require a Professor, several Workers, or a step per subtask.
Declared capabilities and permission scopes determine technical
eligibility, **not whether the model is intelligent enough to solve
the problem**. Compare actual accepted outcomes and full cost
before decomposing; one-worker Work is a first-class choice.

**What work is supported today?**

- **Engineering (`engineering`, proposed Workflow):** end-to-end
  system integration, operations, workflows, infrastructure and
  data pipelines require their own runtime/data-integrity evidence.
  Not yet bundled or qualified; do not infer production support.
- **Development:** the current `develop` Workflow produces and
  verifies scoped repository changes for applications, tools, services
  and features. A checked commit does **not** prove a deployed system.
  Publication follows repository policy and operator authority.
- **Scientific Research:** the `research` Workflows turn a scoped question
  into a cited, inspectable result. Use them for literature and tool
  comparisons, method review, bioinformatics tooling or workflow
  optimization. A research result is not automatically a validated
  scientific finding; the required evidence depends on the question.

**The proposed moat is reliable delegation and replaceable, verified
outcomes over days**, not running more agents. A Work can outlive a client session, and the operator should be
able to return to the deliverable and the exact evidence for it. The
[Charter](docs/requirements/purpose.md) defines today's scope; the
[draft Vision](docs/requirements/vision.md) covers the longer-term
experience and the proposed pilot for proactive work selection.

## Read and contribute

- [Product Charter](docs/requirements/purpose.md) — mission, purposes,
  philosophy and the MVP scope; authoritative product intent.
- [Future Vision](docs/requirements/vision.md) — draft: "Intent drives the
  work. Evidence determines completion. Humans govern exceptions." Not
  implemented.
- [Stable release](docs/requirements/stability.md) — the usage-first gate a
  release passes before it is called stable, and the scope frozen for it.
- [Everything Is A Plugin](docs/architecture/plugin-composition-principles.md)
  — draft composable-capability contracts, testing and lifecycle boundaries.
- [Control-plane architecture](docs/architecture/control-plane.md) —
  DSH-hosted logical ownership, plugin boundaries and active composition.
- [Declarative Workflow composition](docs/architecture/workflow-composition.md)
  — Work/Task primitive; step graphs, Workers and verification in config files.
- [Artifact-ID and verification contracts](docs/architecture/artifact-verification.md)
  — deterministic handoff, exact-subject evidence and verifiers as capabilities.
- [Decisions](docs/decisions/README.md) — the accepted ADRs and their alternatives.
- [DSH evidence](docs/decisions/ADR-0001-control-plane-on-dsh.md#evidence-and-follow-up)
  — upstream sources behind the host choice (RES-0003, retired).
- [Brainstorm architecture](docs/architecture/brainstorm-composition.md) — three attempts, Artifact handoff, no new Team engine, and the shape of the three-attempt Workflow.
- [Host](docs/architecture/host.md#crash-and-recovery-invariants) — one long-lived process owning every Work; its crash and recovery invariants.
- [PLAN.md](PLAN.md) — finished milestones, standing decisions and open work; the Items are in the Host's store (`system status`).
- [GLOSSARY.md](GLOSSARY.md) — the vocabulary.
- [Documentation router](docs/README.md) — current knowledge and authority.
- [Portable documentation governance](docs/governance/documentation-architecture.md)
  and [bootstrap guide](docs/governance/bootstrap.md) — reuse this governance
  in an unrelated repository.
- [Agent instructions](AGENTS.md).

## Build and run (development)

Needs Node `>=24.9.0` (DSH `0.2.2-rc.5` requires it) and corepack.

```sh
corepack pnpm install
corepack pnpm build
alias system='node packages/cli/lib/bin.js'   # the `bin` of packages/cli; an install links its launcher as `system`
system init      # create the `system` profile under $DSH_HOME (default ~/.dsh)
system doctor    # check the mounted rows and durable storage
corepack pnpm check  # build, typecheck, unit tests, offline smoke tests
```

The source is described in [packages](packages/README.md), [the `system` entry](packages/cli/README.md)
and the [smoke tests](packages/testing/smoke/README.md). Releases and `system update`:
[releases](docs/operations/releases.md).

## Operating System

The operator pages are the [operations index](docs/operations/README.md),
[install and update](docs/operations/install-and-update.md) and
[using System](docs/operations/using-system.md); the commands are in the
[cli README](packages/cli/README.md#commands). A first use, after `system credentials set`
for each Worker (see the [operations index](docs/operations/README.md)). First
[configure the repository](docs/operations/using-system.md#repository-configuration):

```sh
TASK=$(system task new --repo <path> --text "<what to do>")   # the repository needs a config in the Host's store (`system repo add <path>`) and an `origin` remote
system work submit --workflow develop --input "$TASK"
system work show <work>          # events, verdicts, the published branch and pull request
```

The `develop` Workflow is the default for a change to a repository; the
others are in [workflows](packages/workflows/).

**System develops System:** this repository's own required checks are its config in the
Host's store (`system repo config show <path>`).
