# Architecture

Start with [control-plane ownership](control-plane.md). Source and tests
settle what ships; the [Product Charter](../requirements/purpose.md) sets scope.

| Question | Read |
| --- | --- |
| Who runs Work and recovers after a crash? | [Host](host.md) |
| How do Tasks and dependencies compose? | [Workflows](workflow-composition.md) · [Brainstorm example](brainstorm-composition.md) |
| What happened, and what proves it? | [Work record](work-record.md) · [Artifacts and verification](artifact-verification.md) |
| What could we reuse or replace? | [Reuse-first map](reuse-first-architecture.md) · [Plugin boundaries](plugin-composition-principles.md) (both drafts) |

Architectural rationale: [ADR-0001](../decisions/ADR-0001-control-plane-on-dsh.md),
[ADR-0002](../decisions/ADR-0002-work-primitive-configured-workflows.md) and
[ADR-0003](../decisions/ADR-0003-artifact-ids-and-verification-contracts.md).
DSH capability references and alternatives are in
[ADR-0001](../decisions/ADR-0001-control-plane-on-dsh.md#evidence-and-follow-up); open
experiments belong in [research](../research/README.md).
