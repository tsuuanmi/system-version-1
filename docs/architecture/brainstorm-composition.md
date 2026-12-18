---
type: architecture
status: active
reviewed: 2026-12-07
decided-by: [ADR-0002, ADR-0003]
covers: [packages/workflows/brainstorm.yaml]
related: [architecture/workflow-composition]
---

# Brainstorm as a Workflow composition, not a Team engine

**Semantics selected by [ADR-0002](../decisions/ADR-0002-work-primitive-configured-workflows.md)
and [ADR-0003](../decisions/ADR-0003-artifact-ids-and-verification-contracts.md).**

## Current capability and shape

```text
                   Work input: brief Artifact ID
                         /              \
       idea-a (one Provider)             idea-b (another, if free)
             |                                    |
     proposal Artifact ID A               proposal Artifact ID B
                         \              /
                   synthesis (Claude)
                            |
                    summary Artifact ID
```

The [Workflow YAML](../../packages/workflows/brainstorm.yaml) owns the graph
and prompts. The [Host](host.md#attempts-and-slots) runs both proposals
concurrently on the same brief, without sharing their answers. Synthesis
gets the brief and both exact proposal IDs. No separate engine or
TypeScript graph.

Three Attempts do not imply three providers or sessions.
The [bundle](../../packages/bundle/cordis.patch.yml) assigns
`brainstorm.idea` to Claude Code and Codex, `brainstorm.synthesis` to
Claude Code. Profiles can assign the shared proposal Role to any number
of Accounts (operator, 2026-12-07). Missing Roles fail preflight.
Each proposal names its peer in `preferOtherProvider`; the
[registry](../../packages/work/src/registry.ts) applies
[rule 0](../../packages/runtime-cli/README.md#routing-by-headroom) when
dispatching the second.

## Handoff, status and model provenance

- Admission pins the Workflow Artifact ID. YAML edits are not retroactive.
  Immutable proposals identify Work, Attempt and executor. Pass IDs, not chat.
- Cancellation and retry retain completed proposals. Replay compares
  persisted state and events; it never calls the LLM.
- With no verifier/accept step, `succeeded` means all required steps
  delivered Artifacts, not that the ideas are true, endorsed or adopted.
- Since 2026-12-07, a second Provider is preferred, not required.
  Same-Provider fallback appears in the chosen candidate's `dispatched`
  reason rather than refusing admission.
- Separate requested from reported model. B2 observed Claude Haiku;
  Codex requested `gpt-6-luna` but did not report the model served.
  See the findings below from [retired](../governance/retired.md) RES-0008.

## B3 product experiment: quality is not a verifier gate

**Use one Worker for narrow questions.** RES-0008 (2026-11-06) found
Brainstorm won on all five briefs (architecture, trade-off, feature,
diagnosis, open ideation) at roughly **4× time and tokens**. Quality:
4.65 shared prompt, 4.45 with stances, 3.60 one Worker. The blind judge
was Claude Sonnet, not a human, and may favor its own model. Compare
usefulness, diversity, disagreement, actionability, time, known usage and
interventions with human reviewers.

The default stances test feasibility and simplicity (`idea-a`) against
missing assumptions and counterexamples (`idea-b`). Avoid scripted
disagreement. Keep both proposals visible. Stances helped only with Claude
synthesis, confounded with provider. Test Codex synthesis on a subset with
a non-Sonnet judge before switching. No mandatory model verifier.

## What stays outside this boundary

- No System 1 Team/session persistence, voting, ballots, debate engine,
  consensus-as-truth or third model provider for Brainstorm V0.
- The Website Worker ([`packages/runtime-web`](../../packages/runtime-web/README.md), off by default) is built; it
  and any import of external web conversations or source provenance use the same Artifact/Worker
  contracts rather than replacing this Workflow.
- Research claim verification is future work; existing configured verifiers
  remain available but do not become mandatory for exploratory Brainstorm.

See [Workflow composition](workflow-composition.md),
[Artifact contracts](artifact-verification.md),
[runtime integrity boundary](host.md#crash-and-recovery-invariants) and
[PLAN.md](../../PLAN.md).
