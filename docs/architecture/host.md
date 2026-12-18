---
type: architecture
status: active
reviewed: 2026-11-07
implements: [requirements/purpose]
decided-by: [ADR-0007, ADR-0012, ADR-0016, ADR-0028, ADR-0035, ADR-0036, ADR-0037, ADR-0038, ADR-0045, ADR-0049, ADR-0052]
covers: [packages/host-protocol/src/*.ts, packages/work/src/host.ts, packages/work/src/host-lock.ts, packages/work/src/lane.ts, packages/work/src/controller.ts, packages/work/src/drive.ts, packages/work/src/step-dispatch.ts, packages/work/src/worker-attempt.ts, packages/work/src/verifier-attempt.ts, packages/work/src/effects-run.ts, packages/work/src/approval.ts, packages/work/src/slots.ts, packages/work/src/outside.ts, packages/work/src/failure.ts]
---

# The Host

**R2 implemented** in `packages/work`, `packages/host-protocol`,
`packages/host` and the thin `packages/cli` client.
[ADR-0007](../decisions/ADR-0007-one-long-lived-host.md) as amended and
[retired](../governance/retired.md) PROP-0004 replace per-command hosts.
Work and effect semantics remain those of
[ADR-0002](../decisions/ADR-0002-work-primitive-configured-workflows.md),
[ADR-0003](../decisions/ADR-0003-artifact-ids-and-verification-contracts.md) and
[ADR-0004](../decisions/ADR-0004-mvp-0-operating-decisions.md).

## Why

One process owns all Work and runs independent steps concurrently.
Separate store copies caused [five defects on 2026-11-06](../decisions/ADR-0007-one-long-lived-host.md#context).

## Shape

```text
system CLI or system mcp → JSON-RPC 2.0, one message per line
  $DSH_HOME/system/host.sock           caller
  $DSH_HOME/system/operator/host.sock  operator operations
             ↓
One DSH Host per DSH_HOME (user systemd service or system host)
  operation table → Authority (operator, caller, worker)
  commit lane     → serialized Work events + command receipts
  scheduler       → ready steps → slots → Attempts outside lane
  recovery        → interrupted Attempts, held slots, effect reconciliation
```

[ADR-0016](../decisions/ADR-0016-the-gate-is-enforced-by-reachability.md)
restricts operator operations by socket. DSH's TCP webserver and stdio
JSON-RPC framing do not fit this Unix socket protocol.
`system mcp` serves caller rows over stdio, five approval tools
([ADR-0036](../decisions/ADR-0036-an-approval-may-come-through-system-mcp.md),
ADR-0038) and the [Tasks adapter](../decisions/ADR-0037-a-submitted-work-is-an-mcp-task.md).
Tools declare `outputSchema` from row `result` and return `structuredContent`
(itemf-7).

## Parts

### Ownership and the lock

Before opening storage, Linux-only `acquireHostLock` (`host-lock.ts`)
binds abstract Unix socket `\0system-host:<hash of canonical DSH_HOME>`.
A second owner fails immediately. Process death releases the lock.
The Host [ignores without deleting](../../packages/work/README.md)
legacy `control/*.lock`, `*.takeover` and `*.written` files.

### The commit lane

Only `WorkController` writes Work. DSH already serializes storage writes.
[`commitLane`](../../packages/work/README.md) (`lane.ts`) reads the latest
committed state, not a pre-`await` copy. One atomic record write appends
each event with its command receipt.

- **Outside the lane:** Runtimes, verifiers, effects (including unsettled
  effects and approved merge checks, lanefx-1) and CLI quota reads before
  dispatch (including automatic reopen, lanefx-2). Results return as events.
- **While held:** read-only `host.status` reports `lane: { section, since }`
  with caller and Work or Attempt. After `laneQuietMs`, warn once, then
  once on completion. No forced failure.

### Commands

**Transport and authority.** The [protocol reference](../../packages/host-protocol/README.md)
comes from the tested operation table (H3). Record a human or agent caller
on every call. A missing Work error names its ID, unlike handshake refusal.

- Version mismatch on hello requires Host restart. During
  [upgrade](#upgrading-on-new-code-d), new-version clients get `-32002`
  (`UPGRADING`, “retry in a moment”). CLI `onUpgrading` reports once on
  stderr and resets the retry clock on each such sign of progress. A
  missing Host or caller without the hook (update probe, MCP) stays bounded.
- All reads go through the Host. `work.submit` gets Workflow **contents**,
  resolved by CLI/MCP from a path or [bundled name](../../packages/cli/README.md#commands).
  `work.run`, `work.retry` and `approval.decide` answer when driving starts,
  not at completion. Disconnect never cancels Work.
- `work.retry` passes the first declared output on success (not accompanying
  evidence), or a failed/cancelled partial, as `previous`. `--reason`
  explains the retry. A failed last downstream Verdict supplies `failure`
  and any moved conflict tip supplies `base`.
- `work.retry` always refuses verify steps. Use operator-only
  `work.verifyAgain` (`system work retry <work> --step <verify step>`,
  terminal confirmation, ADR-0011). `release.approve` likewise uses
  `system release approve <commit>` (ADR-0019).
- Terminal `approve` / `deny` confirm before sending `approval.decide`
  as human. The Host rechecks the exact subject.
- MCP sends `approval.decide`, `work.verifyAgain`, `release.approve`,
  `workers.recheck` and `workers.loginRemote` over the operator socket.
  The Host enforces the `work` row's kind switch and client allowlist,
  regardless of listed tools. With `approval.confirm` false, the first
  three can run under delegation without a prompt (ADR-0045). Both paths
  record a human with channel `mcp`: the record **cannot distinguish**
  delegation from per-call confirmation. ADR-0039 form elicitation is
  accepted, not built.

**Receipts and lost replies** (H2, i-52–54). Match `commandId` and arguments:
join duplicates, return stored results, refuse changed arguments.

| Scope | Persistence and exceptions |
| --- | --- |
| Work: submit, run, retry, cancel, approve | Optional [`receipts`](../../packages/work/README.md) with the event, indexed at startup. A submitted Work ID derives from its command ID. An interrupted run lacks a receipt. |
| Refusals | Reconsider if nothing began. Remember failures after driving began while the Host lives. A failed submit after record creation is not cached: resend returns existing Work without rewriting, or refuses changed arguments (i-152). |
| Outside Work | `Host.command` persists first success in `system_work.commands` for operations including `item.new`, `item.update`, `defect.add`, `defect.withdraw`, `artifact.confirm`, `release.approve`. Even base-less `item.update` repeats must not replace newer versions (R9 B1). Reject unreadable newer rows before acting (`needs a newer release`, i-148). Claim/release receipts are memory-only. |

Use fresh IDs for writes. While pending, ping `host.alive`. Only silence
for `CLOCKS.callStallMs` (default 10 min) triggers `NotAnswering`.
CLI and MCP resend once only for `read`, `once` with original ID, or
`idempotent` by content (`intent.new`, `artifact.put`, `credentials.set`;
MCP `idempotentHint`). Report other failures without resending, including
`item.claim`, `item.release`, `task.new`, `milestone.merge` and Worker sign-in.
Never write on an upgrading Host's read-only connection. See test
`every write says how a repeat is handled`.

**Item versions** (ADR-0049, i-223/224/229)

1. `system_work.items` holds `{ artifact, versions }` per Item (current
   `item@1`, newest version last). `items.migrate` writes the repository
   marker last. Until then, status, gate, query and Tasks see no Items.
   With legacy `.system/items/` at the tip, status suggests
   `system items migrate`; new/update refuse until migration. Without
   that directory, `item.new` can initialize the zero-Item marker itself.
2. Migrated writes store Artifact then row inside `Host.exclusive`, never
   in the checkout. Refuse stale update `base`. `status.items` reports
   `source: store` (checked afterInstall) and status names differing files.
3. The **caller** selects an Item. Optional `selection: { artifact, workflow, paths }`
   identifies one version (default Workflow: `develop`). Pass identical
   `expectedItemArtifact` to `task.new` with repository and Item and to
   `work.submit` with returned Task as `input`. Both require the current,
   confirmed version. Admission also checks the Task version. `force`
   cannot bypass a pin. Interactive calls may omit it; if required, never
   downgrade when old replies lack `selection`.
4. Entry tests use the Task's `item@1`, none if absent. Plan Tasks carry
   repository Items as one YAML stream for `plan.items-check`. When the current
   `item@1` lacks `confirmation@1`, a `todo` Item or a `doing` Item without
   a Work ID shows `awaitsConfirmation`. A Pass skips it without retrying
   (decision 6c, R9 B3).

**Repository configuration** (ADR-0052, i-230–232, i-235)

- `system_work.repo_config` keys `{ artifact, versions, approved? }` by
  `origin` URL or Git common directory. `repo.import` captures legacy
  `.system/repository.yaml` and `.system/checks.yaml` at fetched tip as
  the human-approved initial `repo-config@1`.
- `repo.config.set` supports compare-and-set with `base`. Changes to
  `checks`, `gates` or `afterInstall` await `repo.config.approve`
  (`system approve --config`, human terminal only, never MCP). Status
  notes pending versions.
- Admission (`pinChecks`), gates, `repositoryConfig`, entry tests, late
  checks, Attempt setup and `system bootstrap check` use the store, not
  checkout files. Read current settings but **approved** checks, gates
  and afterInstall. Pin `checks@2` with `source: { repository, config }`.
  Missing row: `RepoConfigRequired` at admission; use `system repo add`.
- `task.new` adds approved config to context. The Attempt stages it beside
  the worktree; the prompt and `system checks preflight` use `SYSTEM_CHECKS`.
  `repo.config.show` returns `approvedConfig`.

**Following Work.** The CLI polls `work.events({ workId, after })` each
second for events after `seq` and current status. Ctrl-C detaches by
default. Final `work.show` retries share the `work wait --timeout`
deadline; at timeout ask once, without another retry loop. See the
[runbook](../operations/using-system.md#following-a-work-and-detaching)
for `--cancel-on-interrupt`, “not running” and exit codes 0, 1, 3, 4, 5,
69, 130.

**CLI boundary** (H4b-1). `buildProgram` uses the thin
`@system/host-protocol/client` (`call(method, params)`; MCP shares call
policy) without booting DSH. Exceptions: `init`, `host`, `doctor`, `update`.
DSH runs `buildHostProgram`: `doctor` checks Host reachability and uses
`system-doctor` (`@system/doctor`) for report and storage probes, Loader for
rows. `host` runs `hostProcess` in `system-host` (`@system/host`).
`credentials.*` requires the mounted `credentials` row.

### Attempts and slots

**Dispatch.** Pending steps wait for dependencies to succeed and a free
slot. Reserve in the lane before `dispatched`; release on `observed` or
`attempt-lost` subject to recovery below. `maxConcurrentAttempts` defaults
to one per Account; Accounts sharing `agyHome` share a slot. Wait in
admission order. No priorities, fairness tuning or disk queue
([H5/R2](../../packages/work/README.md#scheduling-and-slots), `controller.ts`,
`slots.ts`). Brainstorm proposals can overlap on separate Accounts;
synthesis waits for both.

**Routing.** Among capable Accounts with free slots, prefer another
Provider if `preferOtherProvider` allows it. Maximize
[quota headroom](../../packages/runtime-cli/README.md#routing-by-headroom);
break ties by attempts that UTC day. Record readings and reasons,
including `capable; no free slot`. On retryable reopen (route-1) prefer
an unfailed Runtime, then an unfailed Account, then one that failed.

| Condition | Action |
| --- | --- |
| All slots full, over quota ceiling, or CPU above `admission.maxCpuPressure` | Wait (`waiting: quota` or `waiting: cpu` where applicable). Spend no Attempt. Running Attempts continue. |
| `observed.limited`: quota or credits exhausted | Record `failure` with `quota` and reported `resetsAt`. Refresh quota immediately, reroute or wait without consuming Attempt/retry budget. Legacy `rateLimited` failures remain failed. [Vendor text](../../packages/runtime-cli/src/adapters/README.md) stays in adapters. |
| Quota authentication failure | Account `unavailable`, reason `signed out`, until a successful read. |
| `signed-out` (login missing/expired/refused), `toolchain` (Node/pnpm), `adapter` (denied tool, invalid structured JSON or model), `site` (web `failureOf`: `send_unknown`, `site_error`, `timeout`, `network`) | Try another capable Account. If none, fail with that cause (ADR-0031). |
| `process` (stale UI map), `locked` (disabled Account; CLI `vendorFailure`, `vendor-text`) | Exclude the full Provider (prefix before `/`) for the step. If none remain, fail and report the cause (ADR-0031, lockkind-1). |

**Reporting** (`system work report`)

- `dispatched.waitedMs` covers Account/check slots; restart resets the
  in-memory timer. Totals: `waitedForSlotMs`, `rateLimitedAttempts`.
  `spend` partitions `usage.total` Attempts into `failed`, `redone`,
  `unaccepted`, `accepted` (`packages/work/src/usage.ts`).
- Typed fields distinguish Outside and change failures
  ([GLOSSARY](../../GLOSSARY.md), `failure.ts`, `outside.ts`); older
  unclassifiable records are `unrecorded`.
- `citations` and `system work trace` read stored `citation-check`
  Artifacts for confirmed, unconfirmed and unreadable sources, ratio
  and criteria minimum per `research.citation-check` Verdict.
- `lateCaughtDefects` counts failed release Verdicts whose failing check
  runs on `release` but not `pull_request` (ADR-0014). Use pinned
  `checks@1` or `checks@2`, not current config. Skip unreadable or missing
  pins. `unassistedRate` counts hand merges once per distinct named Item,
  excluding commits already merged by recorded Work.

### Start, stop and recovery

Before accepting commands, mark dispatched but unobserved Attempts
interrupted. Hold uncertain slots until `slots.settle()` confirms exit
(for agents, pid file absent or no live process). Reconcile effects by
reading the remote.

| State | Startup behavior |
| --- | --- |
| Waiting for slot, quota or pending step, no loss or unresolved effect | Continue, even a `run: false` submission never started by `work.run`. |
| Only lost Worker Attempts, all confirmed gone, effects all `applied` or `failed` | Resume nonterminal Work asynchronously (sc-8). Keep lost records. Dispatch new Attempts in isolated worktrees, not external effects. |
| Operator-approved held publication now known `absent` | Resume (resumeok-1). Not for unresolved `unknown` or `intended`. |
| Lost verifier, uncertain process, other `intended`, `absent` or `unknown` effect | Await explicit run by operator or agent session. Never blindly publish. |
| Held | Stay held except [one re-verification](workflow-composition.md) for `inconclusive` after changed `environment()` (reverify-1, caller `host`). Not for install or citation checks without an environment. |
| [Newer-release record](work-record.md) (i-49) | No recovery, resume, wake, cancel or run. Preserve `running` / `held`; keep Item busy. `status` and `items.query` show `doing` and a note naming the Work; query omits it from lists and totals until upgrade forward. |

Three consecutive Outside failures per step (`attempt-lost`, `limited`,
attach or adapter failure) hold Work for human Approval or retry (cm-2).
Count events, resetting on a finished Attempt. Log rejected recovery or
`resume` through `ctx.logger` with Work ID and error (hard-1).

**Stop:** refuse new runs, give admitted calls 2 s, drop connections and
exit. Recover interruptions at next start.

### Upgrading on new code (D)

The Host replaces itself without interrupting Attempts.

1. **Detect.** Every `CLOCKS.upgradePollMs` (10 s), hash built code,
   behavior files (including `pnpm-lock.yaml`) and UI maps from the
   checkout or install's `current` (`SYSTEM_CODE`). Require two identical
   new hashes and no `.building` marker. Rewritten `lib/` loses Linux
   watches. A mismatched hello triggers immediate upgrade if disk matches
   the client and no build runs.
2. **Drain.** Log the reason. Stop Worker, verifier and effect dispatch;
   finish running Attempts. Accepted `work.submit` and `work.run` wait.
3. **Exit.** Stop accepting. Atomically write waiting Work IDs to
   `$DSH_HOME/system/upgrade.json` (0600, `dsh-atomic-write`), release lock,
   exit 75. SIGTERM wins (0, no file). After `CLOCKS.exitGraceMs` (10 s)
   force the selected exit status and log `process.getActiveResourcesInfo()`.
4. **Restart.** Unit: `Restart=on-failure`, `RestartForceExitStatus=75`,
   `RestartSec=5`, ≤10 starts in 5 min. `system host --supervise` re-execs
   after 75 with three further retries at 2, 4 and 8 s on failure. Recover
   normally, read and delete the one-use file, then resume listed Works
   except newly lost, finished or already driven ones.

**Install safeguards**

- `system update` leaves `<install>/upgrade-hold.json` (commit, pid, start)
  during update (inst-2). Poll every 2 s from `current`. A live writer
  targeting another commit holds only new Workers. Verifiers (including
  release checks) and effects must still start. Log start and duration;
  full drain begins at switch.
- `<install>/pending-install-check.json` tracks the check from switch
  until afterInstall passes or rollback (inst-3, upd-1). A Host starting
  on that commit runs its release's `system update --finish-pending`.
  It does nothing while the writer lives. Otherwise it submits
  install-check Work; on failure it switches `current` back, triggering normal
  Host replacement.

**Client recovery**

- Thin client: retry connection or upgrading hello for 3 s before “not
  running” (see `onUpgrading` exception above). Reconnect once when
  following. Late read failures cannot drop a replacement connection.
  If closed during a write, report failure without resend and reconnect
  on next call.
- On Host restart, MCP retries a read, `once` with original ID or unchanged
  `idempotent` write once. Report a second failure.
- [MCP self-replacement](../decisions/ADR-0035-system-mcp-replaces-itself-and-serves-no-resource-subscriptions.md):
  check `current` each request and every 30 s idle. On release change,
  wait for empty buffers and no requests except `subscriptions/listen`.
  `process.execve` starts the new `system mcp` with the same pid, passing
  listens via environment. Notify each with `notifications/tools/list_changed`;
  MCP 2026 needs no handshake replay. Missing `bin` or failed exec:
  keep serving and log once to stderr. No restart after an MCP crash.

`host.status` reports the number of Works and the size of their records, as a trend to read
([ADR-0015](../decisions/ADR-0015-changeability-is-measured-not-budgeted.md)), never a gate.

### Running it

`system init` installs the unit ([what `system` does](../../packages/cli/README.md#what-system-does)); the
[operations runbook](../operations/README.md) covers starting, stopping and diagnosis.

## Deferred, with the trigger that reopens each

Decided at the necessity review of 2026-11-06 (operator); non-goals stay out: remote access, several users,
sandboxing, a durable scheduler queue, live plugin reload and auto-resume of an uncertain attempt.

- Per-Work lanes: when a 20-Work run shows the one commit lane busy.
- A long poll for `work.events`: when a 20-Work run shows that polling every second costs.
- `system doctor --offline`: at the first wedged or unstartable Host that the existing tools cannot diagnose.
- Socket activation of the unit (a plain unit with `Restart=on-failure`, lingering and a ping timeout instead):
  when starting the Host by hand becomes a recurring cost.
- Compaction of Work records: when the memory report in `host.status` (Work count, record size) exceeds its budget.

## Crash and recovery invariants

**Atomicity is scoped.** A serialized update of *one stored Work key* protects that key's transition; it does not
atomically commit Artifact bytes, metadata or a GitHub effect. The **operation intent and remote-state reconciliation**
contract covers effects. How the Host recovers is in [Start, stop and recovery](#start-stop-and-recovery); the
guarantees and their tests are in the table below.

1. **Work admission:** no committed Work without valid pinned spec, inputs and capability preflight.
2. **Dispatch:** event and input IDs are persisted before Worker execution. A host crash leaves an interrupted
   attempt, not an imaginary success.
3. **Artifact result:** missing output metadata/bytes cannot be accepted; orphaned content may be inspected/collected
   after reconciliation.
4. **Restart:** completed steps and their Artifact IDs are reused. Unknown attempts get new attempt IDs; state is
   reconstructed from recorded events, not regenerated model output.
5. **GitHub effect:** write intent before the remote call. On timeout/crash, inspect the branch/PR using the operation
   identity; no blind repeated publish.
6. **Verifier:** bind the verdict to the exact subject/criteria; a replayed verdict does not retroactively attest a
   changed Artifact.
7. **Cancellation:** preserve observed partial outputs as unaccepted Artifacts; a cancel from a client never grants
   another process the right to run a step. A caller may also cancel a held Work (superseded by another); it is
   refused, naming the step, when an effect of the Work is applied or not known. Approve and deny stay human acts.
   A cancel asked of a running Work lasts only for that run: one the run did not read (it ended held) is forgotten,
   and a later `decide` or `run` does not apply it. A drive that exits with a failure while a cancel is pending records
   the Work cancelled (i-153) before it throws the failure.
8. **Operator:** a Work status, actual effect outcome and reason remain explainable after recovery.
   `work.trace` pairs each intent with its first observation. Later reconciliations appear in order, even when a
   retry reuses the same operation ID. When a Work resumes, its earlier terminal events stay in the
   timeline but the top-level `outcome` is absent until the Work stops again.

The implementation is a **trusted, single-operator prototype**. These invariants address correctness and durability,
**not** the deferred container/egress security program ([Brainstorm contract](brainstorm-composition.md)).

## Guarantees and the tests that hold them

Use the tests for exact cases (fixture first, Charter 12).

| Guarantee | Regression evidence |
| --- | --- |
| One Host per canonical home | [Lock lifecycle](../../packages/work/tests/host-lock.test.ts): symlinks, distinct homes, release and process death. [Host process](../../packages/testing/smoke/host-process.test.ts): legacy files untouched. |
| Serialized writes, no stale snapshots | [Host](../../packages/work/tests/host.test.ts): lane order, cancellation, simultaneous runs, late replies, restart and seeds 1–20. [Controller seam](../../packages/work/tests/seam.test.ts). |
| Five defects of 2026-11-06 | Above: empty/stale lock and stale snapshot. [Concurrency smoke](../../packages/testing/smoke/concurrency.test.ts): SQLite creation race and profile rewrite ([regressions](../../packages/testing/smoke/README.md#regressions)). |
| Lost replies | [Receipts](../../packages/work/tests/host.test.ts): same ID vs changed arguments, refusal before/after start, restart and cancellation. [Socket operations](../../packages/host-protocol/tests/operations.test.ts): duplicate submit/run. |
| Agent connections cannot approve | [Operation table](../../packages/host-protocol/tests/operations.test.ts): all operator rows and independent human check. [Controller refusal](../../packages/work/tests/effects.test.ts). |
| Conservative recovery | [Host](../../packages/work/tests/host.test.ts): restart only settled eligible Workers, not lost checks; reconcile intended, applied, absent or unknown effects. [Slots](../../packages/work/tests/slots.test.ts): uncertain processes keep slots. |
| Upgrade without interruption | [Drain and hold](../../packages/work/tests/upgrade.test.ts), [supervised swaps and stops](../../packages/testing/tests/host-upgrade.test.ts), [backoff](../../packages/install/tests/service.test.ts), [stale or same-commit holds](../../packages/install/tests/upgrade-hold.test.ts). |
| Version skew | [Transport](../../packages/host-protocol/tests/transport.test.ts): reject mismatched hello with fix. |
| Slot limits and dependencies | [Slots](../../packages/work/tests/slots.test.ts): limits 1/2, admission order, rerouting, waits, cancellation, seeds 1–50. [Brainstorm smoke](../../packages/testing/smoke/brainstorm.test.ts): overlapping proposals, synthesis after both. [Agent](../../packages/runtime-cli/tests/agent.test.ts): Host owns slots, pid liveness. |

How `task.new` builds a Task for an Item (its base, a Batch branch, the Blocked and finished-Item refusals) is the
`task.new` row of the [operation table](../../packages/host-protocol/src/operations.ts); Batch branches and
`(released: ...)` are in [using System](../operations/using-system.md), the checked merge in the
[effects README](../../packages/effects/README.md), and `stale` and idle Claims in the [GLOSSARY](../../GLOSSARY.md).
