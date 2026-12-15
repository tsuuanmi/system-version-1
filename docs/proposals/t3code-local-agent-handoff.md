# Local agent handoff — T3 architecture learning (PR #1379)

```text
Repository: https://github.com/tsuuanmi/System
PR: https://github.com/tsuuanmi/System/pull/1379
Read all changed PR documents and especially
docs/proposals/t3code-integration-implementation-plan.md.
Also inspect M0/M1 findings in RES-0058 / PR #1381 if available.

CURRENT OPERATOR DECISION OVERRIDES EARLIER PR TEXT:
System already works well through Claude Projects -> System MCP.
Do NOT build T3/Orca adapters, new UI, new scheduler, new packages,
remote infrastructure, a new orchestrator, or a T3 runtime dependency.
T3 and Orca are architecture research references only.
Keep Work, Artifacts, Verifiers, authority, Effects and DSH sandbox.

TASK:
1. Read AGENTS.md, Charter, documentation governance, accepted ADRs,
   package READMEs, implementation and tests. Follow docs trace rules.
2. Audit T3 Code source/tests for provider instance isolation, capability
   contracts, durable effect handling, fault tests, worktree evidence,
   auth boundaries and connection reliability. Record upstream SHA.
3. Map each concrete pattern to an EXISTING System package and identify
   exact implementation/test files, current behavior, observable defect
   or simplification, risk, and projected net maintained LOC.
4. Prioritize fixes for the currently working Claude Projects -> System MCP
   workflow, provider reliability, recovery and evidence quality.
5. Fix PR #1379's documentation governance errors (IDs/status/router)
   according to actual repository conventions. Coordinate with PR #1381
   to avoid duplicating RES-0058; do not merge it without authorization.
6. Produce a ranked evidence-backed improvement backlog and separate,
   small implementation PR plan. NO speculative refactors.
7. STOP after research and governance repairs. Do not change production
   behavior without a reproduced defect, failing test and operator
   approval of the next narrow implementation slice.

For each proposed change report:
- existing package/file and current callers
- T3 source/test evidence and relevant SHA
- exact System defect, duplication or missing invariant
- expected measurable gain and net LOC estimate
- test that must fail before code change
- security/authority/recovery implications
- acceptance gate and rollback

Run available docs checks and report exact results. Never invent passing
checks or claim an upstream unit test proves System integration.
Preserve unrelated local changes and keep all Git operations per repo rules.

Success is a simpler, safer existing System, not a larger feature list.
```
