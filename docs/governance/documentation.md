---
level: 1
areas: [governance=governance, requirements=requirement, architecture=architecture, decisions=decision, research=research, proposals=proposal, operations=operations]
id-prefixes: [proposal=PROP, research=RES, decision=ADR]
source-roots: [packages]
forbidden-names: [archive, archives, deprecated, history, legacy, old, temp, temporary]
ledger: governance/retired.md
archive-url: https://github.com/tsuuanmi/System/blob/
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

Use flat front matter. Match `type` to its registered area; the checker
infers it when omitted. Use the [status values in the standard](documentation-architecture.md#2-identity-and-metadata).
Never reuse an ID. A typed ID starts its filename, followed by a hyphen.

| Kind (`type`) | Required or default fields | Authoring guidance |
|---|---|---|
| Router (`README.md`) | No front matter required in a registered area or the docs root | Route readers to the canonical page by task or question. |
| Living (`requirement`, `architecture`, `operations`, `governance`) | Valid `status` if set; defaults to `active` | Use `draft` for unadopted designs. Record the last substantive review in `reviewed`; add a short `summary` when useful. |
| Decision (`decision`) | `id` (`ADR-NNNN`) and `status` | Set `date` and a one-sentence `summary` of the decision. |
| Research (`research`) | `id` (`RES-NNNN`) and `status` | Set `date` and a one-sentence `summary` of the question or finding. |
| Proposal (`proposal`) | `id` (`PROP-NNNN`), `status`, and `created` or `date` | Use `created` for new proposals and a one-sentence `summary` of the proposed change. |

`type`, `status`, `id`, `date`, `created`, `summary` and `reviewed`
accept exactly one nonempty value when present. Dates must be valid
calendar dates (`YYYY-MM-DD`). Generated indexes read `summary`, but
`check` does not require summaries or check review freshness. Authors
must label drafts and accepted decisions accurately; a valid status
is not proof of approval or implementation.
The profile and retired ledger keep their special roles. Each directory
under `packages/` with non-ignored files needs an ownership README, not
another copy of the docs graph.

Keep the body as short as its purpose allows. Use these outlines as
authoring guidance, not required heading names:

| Page | Put these facts in this order |
|---|---|
| Requirement | Outcome, acceptance criteria, exclusions. |
| Architecture | Boundary and ownership, data flow, failure modes, evidence. |
| Operations | Prerequisites, action, expected state, recovery. |
| ADR | Context, decision, alternatives and consequences. |
| Research | Question and baseline, method, findings and limits, next decision. |
| Proposal | Problem, options and trade-off, next gate, rollback if relevant. |
| Governance | Rule, who it applies to and how to check it. |

### Links: reader navigation and traceability

- **Navigation:** use descriptive relative Markdown links where readers must
  click on GitHub. Link to the exact section or source file that answers the
  question. Keep each docs page within three link hops of [the docs router](../README.md).
  The checker resolves local paths, not heading fragments or external URLs.
- **Traceability:** declare at least one typed edge on each non-router
  document under `docs/`, except the retired ledger. Author it on the
  downstream page using the target's ID or docs path without `docs/` or
  `.md`. Wikilinks use the same identities; a prose link is not a typed edge.
  Use `trace --direct` for immediate incoming and outgoing edges; omit
  the flag for the connected set. Do not maintain backlinks by hand.

| Edge | Use it for |
|---|---|
| `implements` | Architecture or design that fulfills a requirement; reference the requirement document and name the exact item in prose. |
| `covers` | Source, tests or config this page documents. Use repo-relative paths or narrow globs that match files. `impact` uses these patterns. |
| `decided-by` | The governing decision. |
| `evidence` | The research supporting a proposal or decision. |
| `supersedes` | The earlier record replaced by this decision or proposal. Partial replacements stay live. |
| `verified-by` | A test file or validation document. |
| `related` | Useful context only when no more specific edge applies. |

The checker enforces target types for `implements`, `decided-by` and
`evidence`. It checks that `covers` matches files and that `verified-by`
matches a file or resolves to a document. Review whether each relation
is accurate. See [all edge semantics](documentation-architecture.md#3-cross-references-and-trace-graph).

## Available commands

Run from the root with Python 3.8+ (standard library only).

| Command | Purpose |
|---|---|
| `python3 scripts/docs.py check` | Validate structure, IDs, paths and supported graph rules |
| `python3 scripts/docs.py sync` | Regenerate indexes |
| `python3 scripts/docs.py sync --check` | Detect index drift |
| `python3 scripts/docs.py trace <path-or-ID>` | Follow edges both ways or find docs covering a source path. Exit 3 for unknown paths or IDs, 1 for other errors. |
| `python3 scripts/docs.py trace <path-or-ID> --direct` | For a document, show only immediate outgoing and incoming typed edges. Source-path results are unchanged. |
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

Update the one authoritative source with the behavior it describes. Age is a
review trigger, not a deletion rule. Keep partially superseded ADRs live
while any decision still applies. For a duplicate study, preserve unique
methods, evidence and conclusions before considering retirement.

Before removing an eligible document, rewrite inbound links, record its
successor, disposition and last live commit/path in the [ledger](retired.md),
and follow the [retirement procedure](documentation-architecture.md#6-retention-lifecycle-and-evidence).
Never reuse its ID.

Run `docs.py sync` to refresh the retired lists in
[Decisions](../decisions/README.md#retired-adrs),
[Research](../research/README.md#retired-research), and the
[docs router](../README.md#retired-proposals). These are views of the ledger,
not second records. The optional `archive-url` turns its older
`commit:path` entries into Git links. Use full commit SHAs for new rows.
