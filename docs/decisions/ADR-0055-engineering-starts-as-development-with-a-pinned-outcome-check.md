---
id: ADR-0055
type: decision
status: proposed
date: 2026-12-19
summary: "The first Engineering evidence is a behaviour-preserving Development Work on a pipeline, accepted by a check of the approved repository config that compares the run's output with a pinned digest; it is named Development, not qualified Engineering, and no engineering Workflow is added."
related: [ADR-0008, ADR-0027, ADR-0044, ADR-0052]
---

# Engineering starts as Development with a pinned-outcome check

The [Charter](../requirements/purpose.md) names Engineering as a product priority and says the
`engineering` Workflow awaits a real use case and outcome-specific operational verification. The
[reuse-first map](../architecture/reuse-first-architecture.md#three-priority-outcomes-one-execution-fabric)
gives Engineering two critical failures: an incorrect pipeline output, and an integration that worked
in a mock but fails in production.

A trial on 2026-12-19 ran a small pipeline fixture through an isolated Host
([setup and results](https://github.com/tsuuanmi/System/pull/1542#issuecomment-7847783054)). The bundled
`verify` Workflow failed a seeded error and passed the good commit, and the bundled `develop` Workflow
merged a behaviour-preserving change into a `file://` origin. When the expected output was changed ahead
of the work, a wrong change was held as `inconclusive`, not failed, because the base failed the check
too ([record](https://github.com/tsuuanmi/System/pull/1542#issuecomment-7851827690)). The Worker in these
runs was a stub; no provider was used.

## Proposed decision

The operator decided these on 2026-12-19, in two rounds (1 to 7, then 8 to 13). They stay proposed until
the operator accepts this ADR. Decisions 10 and 12 set an order of work; they are a plan, not evidence.

1. **Behaviour-preserving first.** The first real Engineering work changes a pipeline without changing
   its output (a refactor, an optimisation, a tool replacement). The existing output is the standard.
2. **It is named Development.** A `develop` Work whose check re-runs a pipeline on a pinned input proves
   the behaviour of software, which the [release criteria](../requirements/stability.md#the-two-use-cases)
   call Development. It covers the incorrect-output failure on that input only. It does not show that a
   system operates in production, and nobody reports it as qualified Engineering.
3. **Minimum proof of the first real Engineering claim.** The pipeline runs end to end and its data is
   correct on a pinned input, in an environment whose tool versions are recorded. Reliability,
   performance, security and operations wait for an Item that needs them.
4. **Only the operator moves an expected outcome.** The expectation lives in the repository config of
   the Host's store ([ADR-0052](ADR-0052-a-repository-needs-no-system-directory.md)) and changes through
   `system repo config set` and an approval. A Worker never changes it. A Work held on an `inconclusive`
   Verdict is not approved when its change is known to miss the requested output.
5. **A pinned-outcome check needs a failing control.** Such a check counts only after one `verify` Work
   records it failing on a seeded error. The control uses the same pinned input, approved expectation and
   tool versions as the passing run, and the named output check itself returns `fail`: a setup error or
   an `inconclusive` Verdict is not a control. The record names the checked commit, the criteria, and the
   Work, Verdict and check run of both the pass and the control.
6. **Words.** The canonical name of the priority is Development. "Software Engineering" in older text
   and test names means the same and is replaced when that text is next changed. "Oracle" is not a
   System term: write "a check of the repository config that compares the output with a pinned digest".
7. **First targets.** One real-Worker Work on the disposable fixture, then one behaviour-preserving Item
   on the DNA repository, whose `regress` check already compares a frozen sample set with recorded
   output.
8. **Environment evidence comes from the check.** The check prints the versions of the tools it runs and
   fails when one differs from the pinned version, so the versions are in the Verdict's evidence. No
   separate environment record is built.
9. **When an `engineering` Workflow is reassessed.** The first trigger is an Item that must observe a
   target after an Effect other than `git.publish`. It is a trigger to reassess, not the only way in:
   another real use case with outcome-specific operational verification, as the Charter puts it, is
   judged when it appears. Until then `develop` and `verify` carry the work.
10. **Output-changing work waits.** It starts after three behaviour-preserving Items have merged, and then
    in two steps: the operator first moves or narrows the expectation, then the Work runs against it.
11. **When this first evidence is complete.** One real-Worker Work on the fixture and one DNA Item are
    merged, each with a `pass` Verdict; the failing control of decision 5 is recorded; the operator's
    minutes and the cost are written in the Item's result and in the research record that tracks this
    evidence.
12. **Worker order.** The first runs use one Worker. Later the same Task is run again on a second Worker
    of another provider, as a matched rerun. It is not part of decision 11, and it shows only that this
    Task's evidence can be produced with another provider, not provider independence in general.
13. **Decision 4 is an operating rule.** The Host does not enforce the last sentence of decision 4; no
    code is added for it.

## Consequences

- No `engineering.yaml`, Professor step or second Worker is added. Nothing in the trial needs one.
- The frozen stable-release gate is unchanged.
- A task that changes a pipeline's output is not covered by this decision. The trial shows why it needs
  its own: an expectation the base cannot meet turns a wrong change into a hold for the operator.
- The glossary entry for the three priorities gets the wording of decision 6 once the open rewrite of
  that entry has settled.

## Alternatives

- **A renamed copy of `develop` as `engineering.yaml`.** It adds a name and no evidence.
- **Start with an output-changing task.** A wrong change is held, not failed, so the operator would do
  the checking.
- **Keep the expected output in the repository tree.** The Worker could edit the expectation in the same
  change it is judged by.
