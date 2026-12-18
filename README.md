# System

**Work persists. Workers change. Humans govern.**

Delegate a Task, close the chat and return to the result. System records
what ran, what was authorized and which checks passed on which Artifact.
A DSH/Cordis Host owns each Work across Workers and sessions.
Enable optional plugins in configuration.

| Direction | Workflow | What the result tells you |
|---|---|---|
| Development | `develop` · bundled | A scoped change passed the repository's pinned checks, not that it was deployed. |
| Scientific Research | `research` · bundled | Inspect a cited answer, not necessarily a validated finding. |
| Engineering | `engineering` · proposed | Integration, operations and pipelines need runtime and data-integrity evidence. |

These are Workflow choices on one controller, not separate engines or Work
types. [Install and update](docs/operations/install-and-update.md) ·
[Use System](docs/operations/using-system.md) · [Documentation](docs/README.md)

## How the operator uses System today

On a workstation, laptop or phone, the operator uses **Claude Projects**
in the Claude app. A coordinator thread takes requests, uses project
memory and delegates to other threads as needed. It reaches the Host via
[configured MCP](docs/operations/mcp-clients.md); a new cloud thread
may not have that connection.

Claude provides the interface. System owns Work, Artifacts, Verdicts and
authorization. Check open Items with `system status` or `items_show`;
create one with `item_new`.

## Product principle: stand on the shoulders of giants

> **Build for the best tools of tomorrow, using the best tools available today.**

**Build less. Reuse more. Verify outcomes. Stay replaceable. Do not build the wheel.**

Try the whole Task with one authorized Worker or an existing tool first.
Capabilities establish eligibility, not competence. Split or build only
for a measured gap in evidence, safety, quality or total cost. Count
subscriptions, hardware and operator time.

The [draft Vision](docs/requirements/vision.md#stand-on-the-shoulders-of-giants-reuse-first-earn-the-economics)
aims for lower cost per verified outcome, not more agents. That advantage
is unproven. [Qualify replacements](docs/architecture/reuse-first-architecture.md)
on a real Host, including recovery and rollback.
[Changing providers](docs/architecture/reuse-first-architecture.md#provider-portability-flexibility-belongs-to-the-operator)
must preserve Work, criteria and evidence. No automatic installation,
new coordinator, scheduler, package or background mission follows from this goal.

## Four product goals

1. **Work from anywhere.** Submit, resume and review via MCP without
   building another UI or project-memory system.
2. **Separate caller and Worker capacity.** Claude's coordinator still
   has its own limits. Configure [Accounts](docs/operations/accounts-and-workers.md)
   for Claude Code, Codex or [Website Workers](packages/runtime-web/README.md)
   (research on supported sites, not general coding). Respect provider
   terms and limits. Unknown quota is not spare capacity.
3. **Keep data where it belongs.** Match steps to permitted servers,
   GPU workstations, Macs or VPSs. Today a [remote Machine](docs/operations/machines.md)
   can host a web Account's browser, not CLI Attempts or checks.
4. **Return to a deliverable.** The proposed moat is reliable delegation
   over days: review the product, its evidence and any pending decision
   instead of replaying chats. Intent-level planning, proactive selection
   and acceptance are [future work](docs/requirements/vision.md).

## Read and contribute

- **Scope:** [Product Charter](docs/requirements/purpose.md),
  [stable-release gate](docs/requirements/stability.md),
  [glossary](GLOSSARY.md), [agent instructions](AGENTS.md).
- **Design:** [control plane](docs/architecture/control-plane.md),
  [Workflows](docs/architecture/workflow-composition.md),
  [Artifact verification](docs/architecture/artifact-verification.md),
  [Host recovery](docs/architecture/host.md#crash-and-recovery-invariants),
  [Brainstorm](docs/architecture/brainstorm-composition.md),
  [plugin principles (draft)](docs/architecture/plugin-composition-principles.md).
- **History:** [milestones](PLAN.md), [original MVP-0 plan](https://github.com/tsuuanmi/System/blob/709942819e56c57452bf72c2db019c845fca1d74/PLAN.md),
  [decisions](docs/decisions/README.md), [DSH evidence](docs/decisions/ADR-0001-control-plane-on-dsh.md#evidence-and-follow-up).
- **Documentation:** [portable standard](docs/governance/documentation-architecture.md)
  and [bootstrap guide](docs/governance/bootstrap.md).

## Build and run (development)

Use Node `>=24.9.0` (DSH `0.2.2-rc.5`) and Corepack.

```sh
corepack pnpm install
corepack pnpm build
alias system='node packages/cli/lib/bin.js'
system init      # create the system profile under $DSH_HOME (default ~/.dsh)
system doctor    # check mounted rows and durable storage
corepack pnpm check
```

[Packages](packages/README.md) · [CLI entry](packages/cli/README.md) ·
[Smoke tests](packages/testing/smoke/README.md) · [Releases](docs/operations/releases.md)

## Operating System

Set each Worker's [credentials](docs/operations/README.md) with
`system credentials set`. [Configure a repository](docs/operations/using-system.md#repository-configuration)
with an `origin` remote via `system repo add <path>`. The Host stores its
checks (`system repo config show <path>`), including System's own.
From the configured repository, replace the placeholders below:

```sh
TASK=$(system task new --repo . --text "<what to do>")
system work submit --workflow develop --input "$TASK"
system work show "<work-id>"   # events, Verdicts, branch and pull request
```

`system work` accepts direct Tasks or [Workflows](packages/workflows/).
A checked commit can become one draft PR or merge into an allowed base
(`mergeInto`: `dev`). The operator controls `main` (ADR-0008).
`system approve` requires a human at a terminal. See [CLI commands](packages/cli/README.md#commands).
