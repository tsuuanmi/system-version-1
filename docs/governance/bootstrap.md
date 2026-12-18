---
related: [governance/documentation-architecture]
---

# Bootstrap another repository from System

Adopt the [portable standard](documentation-architecture.md), not System's
product requirements, decisions or proposals.

## Create-only scaffold

From a System checkout with Python 3.8+:

    python3 scripts/bootstrap_docs.py --out <target-repository> --name "My Project"

Add `--plan` to preview `create`, `unchanged` and `conflict`. Review skipped files:
nothing is overwritten. Link the docs router from any existing root README.

The scaffold includes the standard, checker, local profile, router, AGENTS.md,
retirement ledger and docs CI. CI runs `check`, `sync --check` and PR `impact`,
not System's bootstrap smoke test or waiver clearance check.

## Make it ready for System

Only if using System to run Work:

1. Review `system bootstrap plan --repo <path>` for draft checks and commands.
   Ask the operator before creating the integration branch (default `dev`).
   Push the branch before creating Items.
2. Review existing config with `system repo config show <path>`. For a new
   repository, the operator confirms `system repo add <path>`, then runs
   `system approve --config <path>`. Admission requires a config.
3. Create Items via MCP `item_new`. The Host stores them and checks Anchors
   against the pushed tip. No Item commit is needed.
4. Run `system bootstrap check --repo <path>` until it passes.

Only humans approve, deny or request re-verification. Sessions print the command.

## Adaptation rules

- Set the project title, source roots, owners and agent rules. Give each
  configured source package a README and declare `covers` edges from its docs.
- Keep accepted requirements and architecture separate from research and
  proposals. Assign stable IDs to accepted decisions and requirements;
  never reuse IDs, even after retirement.
- Verify CI conformance. The checker supports Level 1 and limited graph checks.
  Implement missing rules and review all live docs before raising the level.

## Standalone adoption

Copy only [documentation-architecture.md](documentation-architecture.md)
and follow sections 9 and 10.
