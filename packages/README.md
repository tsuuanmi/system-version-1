# Packages

Each directory is one pnpm workspace package named `@system/<directory>`.
Split only for a separate lifecycle or configuration
([MVP-0 plan](https://github.com/tsuuanmi/System/blob/709942819e56c57452bf72c2db019c845fca1d74/PLAN.md), historical).
The `layers` check permits dependencies only on lower layers
([ADR-0025](../docs/decisions/ADR-0025-packages-sit-in-layers.md)).

## Start here

| To… | Go to… |
|---|---|
| Connect an agent | [MCP setup](../docs/operations/using-system.md#using-system-from-an-agent) · [MCP interface](mcp/README.md#use-this-package) |
| Run or author a Workflow | [Bundled Workflows](workflows/README.md#the-bundled-workflows) · [Workflow authoring](workflows/README.md#authoring-convention) |
| Resume reading an existing Work | [Inspect the blocker, Artifact and Verdict](work/README.md#inspect-an-existing-work) |
| Configure Workers or checks | [Accounts runbook](../docs/operations/accounts-and-workers.md) · [Verifier capabilities](verifiers/README.md#when-to-choose-it) |
| Run or add tests | [Test support](testing/README.md#use-this-package) · [Smoke test sets](testing/smoke/README.md#which-file-runs-where) |

## Package ownership

| Package | Owns |
|---|---|
| [cli](cli/README.md) | `system` commands and thin Host client |
| [mcp](mcp/README.md) | `system mcp` stdio server and front |
| [bootstrap](bootstrap/README.md) | Repository readiness: `system bootstrap check`, `system bootstrap plan` |
| [schedule](schedule/README.md) | Schedule files and deterministic Item carry (ADR-0020); CLI owns `system items carry` |
| [host-protocol](host-protocol/README.md) | Unix-socket JSON-RPC, version handshake and caller |
| [host](host/README.md) | `system host`: lock, sockets, signals and upgrade exit; `credentials.*` requires the credentials row |
| [work](work/README.md) | Work records, Workflow compiler and Work Controller |
| [workflows](workflows/README.md) | Bundled definitions and lookup (`bundledWorkflowPath`, `isWorkflowName`) |
| [artifacts](artifacts/README.md) | Immutable, content-addressed Artifacts |
| [git](git/README.md) | Safe Git calls, detached worktrees and exact capture |
| [attempt](attempt/README.md) | Process lifecycle, workspace, Sandbox, spawner, redaction and Node discovery for Runtimes and verifiers |
| [runtime-cli](runtime-cli/README.md) | Claude Code, Codex and Antigravity Workers |
| [runtime-web](runtime-web/README.md) | Website Workers, browser, sign-in and remote viewer; optional, off by default |
| [verifiers](verifiers/README.md) | Required checks, install checks, citations and plan Items |
| [effects](effects/README.md) | `git.publish`: GitHub PR or Git alone elsewhere; merge targets must be in `mergeInto` |
| [bundle](bundle/README.md) | Explicit Cordis tree for the `system` DSH profile |
| [install](install/README.md) | Service units, Node selection, `system update`, `system release prepare` and pending install check |
| [doctor](doctor/README.md) | `system doctor`: mounted rows, storage probe, store walk and profile check |
| [testing](testing/README.md) | Smoke suite, shared stand-ins and scripted Worker/verifier (`fakes`, not enabled in the shipped bundle) |

## Ownership READMEs

A source directory's README starts with its name and what it owns. At package
level, also state what stays outside the boundary, dependency direction and
entry points. Link to the relevant code, tests and governing docs rather
than restating their contracts. A subdirectory can use a short paragraph or
file map; add sections only when they help a reader find or do something.

See the [documentation standard](../docs/governance/documentation-architecture.md).

## Build

Run `corepack pnpm build` (`tsc -b packages/*/tsconfig.build.json`).
Each composite project emits JavaScript and `.d.ts` from `src/` into `lib/`.
Build state lives in ignored `packages/*/tsconfig.build.tsbuildinfo` files.

**Adding an import?** Add the imported `@system/*` package to the importer's
`tsconfig.build.json` `references` so clean builds compile dependencies first.
