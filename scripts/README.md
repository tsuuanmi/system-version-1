# scripts

Script headers describe their jobs. Paths are interfaces: the Host's stored
checks, [bootstrap](../packages/bootstrap/src/bootstrap-plan.ts),
[Docs CI](../.github/workflows/docs.yml), `packages/bundle` and installed units
can call them. Change callers with any rename.

| Entry | What it does |
| --- | --- |
| `scripts/hooks/pre-push` | Enable per clone: `git config core.hooksPath scripts/hooks`. Runs docs, build, typecheck, affected unit and lint, then format. Uses `origin/dev` for selection (all packages if absent); no STATUS check. |
| `unit-affected.ts`, `lint-affected.ts` | Select changed packages and dependents since `$SYSTEM_CHECK_BASE` via `affected.ts`; root changes select all. Unit runs one `node --test`; lint runs ESLint on the same selection. |
| `test-sets.ts` | Reads `test-sets.json` for unit exclusions and `smoke`, `smoke:full`, `test:web` file lists. |
| `mcp-client-probe.mjs` | Manual probe, not CI: register via `claude mcp add` to observe Tasks and form/URL elicitation, including `probe_confirm` in a plain `tools/call`. |

Run TypeScript scripts with `node scripts/<file>.ts`. Use erasable syntax (no
enums or parameter properties) and explicit import extensions.
