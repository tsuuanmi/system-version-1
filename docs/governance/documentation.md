---
level: 1
areas: [governance=governance, requirements=requirement, architecture=architecture, decisions=decision, research=research, proposals=proposal, operations=operations]
id-prefixes: [proposal=PROP, research=RES, decision=ADR]
source-roots: [packages]
forbidden-names: [archive, archives, deprecated, history, legacy, old, temp, temporary]
ledger: governance/retired.md
reachability-depth: 3
review-days: 365
max-lines: 500
reviewed: 2026-11-05
related: [governance/documentation-architecture]
---

# System documentation profile

These settings apply only to System. For another repository, use the
[portable standard](documentation-architecture.md) and [bootstrap guide](bootstrap.md).

## Active areas and authority

Use the [docs router](../README.md) to find the authoritative document.
Add an area only when it has content. Accepted requirements describe intent,
not shipped behavior. Drafts, research and proposals are not normative.

The Host stores required checks, Gate paths, branches and remote in
`repo-config@1`. [ADR-0052](../decisions/ADR-0052-a-repository-needs-no-system-directory.md)
supersedes the operator's 2026-12-02 decision to keep `.system/` at the root.
The `format` check enforces Biome formatting only (root `biome.json`).

## Local identity and graph policy

- Never reuse IDs: `PROP-NNNN` (proposal), `RES-NNNN` (research), `ADR-NNNN` (decision).
- Each directory under `packages/` with non-ignored files needs an ownership
  README. Declare `covers` edges from relevant docs to source.
- Use wikilinks for typed references and Markdown links in routers and for source.

## Available commands

Run from the root with Python 3.8+ (standard library only).

| Command | Purpose |
|---|---|
| `python3 scripts/docs.py check` | Validate structure, IDs, paths and supported graph rules |
| `python3 scripts/docs.py sync` | Regenerate indexes |
| `python3 scripts/docs.py sync --check` | Detect index drift |
| `python3 scripts/docs.py trace <path-or-ID>` | Follow edges both ways or find docs covering a source path. Exit 3 for unknown paths or IDs, 1 for other errors. |
| `python3 scripts/docs.py impact <base-ref>` | Check covered changes and waivers |
| `python3 scripts/bootstrap_docs.py --out <target> --name <name>` | Scaffold another repository without overwriting files |

CI runs `check`, `sync --check`, the bootstrap smoke test and, on PRs, `impact`.
System's `docs` check runs `impact` against `SYSTEM_CHECK_BASE` during Work.

**Waivers:** use a `Docs-Unchanged: <path> — <reason>` commit trailer in
`<base>..HEAD`. A PR body line such as
`docs-unchanged: docs/architecture/control-plane.md — formatting-only change`
reaches PR CI only, not the Work check.

**Level 1** with limited graph support. No full Level 2/3 validation,
complete impact closure or automated retirement.

## Change and retirement

Update the one authoritative source with the behavior it describes. Before
retiring a document, promote accepted facts, rewrite links and append its last
live commit and path to the [ledger](retired.md). Never reuse its ID.
