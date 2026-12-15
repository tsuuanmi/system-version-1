---
id: RES-0056
type: research
status: active
date: 2026-12-14
summary: The triage ledger of the scheduled research Schedule (system-research, ADR-0046) - one row per Finding a report proposes, with its Anchor, how it was checked and what became of it (Item, rejected, duplicate).
related: [RES-0048, RES-0050]
---

# Research: findings of the scheduled research, triaged (from 2026-12-14)

**Evidence for decisions, not decisions.** The Schedule `system-research` (ADR-0046) asks one question an hour with
the Workflow research-lanes; a report never becomes an Item by itself. A caller session reads the reports when the
operator asks and writes one row here per Finding, so a later session does not judge the same Finding again
(operator, 2026-12-14). After about a week the share of Findings that became Items decides whether the reports need a
structured `findings` output (option B of the thread of 2026-12-14).

## How a Finding is triaged

1. Its excerpt still holds at the tip of `dev` (`git grep -F` on the fetched branch); otherwise it is `stale`.
2. It does not break a Product invariant of AGENTS.md; otherwise it is `rejected`, naming the invariant.
3. A claim that something is slow is measured on the live Host before it is believed; a claim of a failure names how
   it happens.
4. It is not a row already here (same file and excerpt); otherwise it is `duplicate`, naming the row.
5. What survives becomes an Item written with the skill item-line, and the row names it.

States: `item <id>`, `rejected`, `stale`, `duplicate <row>`, `open` (not yet judged).

## Decision of 2026-12-15

From 2026-12-14 19:00 to 2026-12-15 07:30 (UTC+7) the 14 reports of the static questions ("judge how production-ready these files are") gave one Finding that became an Item (i-214) in about 37; the rest were wrong, by design, covered or not measured. The operator (2026-12-15) replaced the 24 code questions of the Schedule with questions that give the Worker the failures System recorded (`recurringClasses` of `system work report`, failed canary Works, with Work ids) and ask for their root cause; the 6 questions on similar projects stay, and the Schedule fires every 3 hours instead of every hour. A web Worker cannot read the Host, so the evidence is written into each question, and a caller session rewrites the questions when it changes. The Schedule file is machine state, not a repository file.

## Ledger

| Date | Work | Finding (file: excerpt) | Lanes | Checked | State |
|---|---|---|---|---|---|
| 2026-12-14 | work:1d13e017 | `packages/install/src/release.ts`: "const record = await host.call('work.show', { workId: listed.id })" - Work records read one by one make release preparation slow | both | measured: `work.list` 53 ms, `work.show` on all 2,753 Works 0.77 s in all | rejected: not slow |
| 2026-12-14 | work:1d13e017 | `packages/install/src/update-command.ts`: "const child = spawn(command, args, { cwd, stdio: [stdin, 'pipe', 'inherit'], env })" - a timeout on every update subprocess | both | AGENTS.md, No petty failures: no total-time limit | rejected: breaks an invariant |
| 2026-12-14 | work:1d13e017 | `packages/install/src/release.ts` revert warning - a compatibility gate for record schemas on revert | both | the two-release rule for a new key (AGENTS.md) already keeps a revert readable | rejected: covered |
| 2026-12-14 | work:1d13e017 | `packages/install/src/update-command.ts`: "const waitMs = (at >= 0 ? Number(args[at + 1]) : 75) * 60_000" - `--wait Infinity` is accepted | B | operator input only | rejected: low value |
| 2026-12-14 | work:1d13e017 | `packages/install/src/release.ts`: "await git(repository, ['branch', '--force', branch, commit])" - local and remote release branch can disagree after a failed push | A | running prepare again resets and pushes the same branch | rejected: idempotent |
| 2026-12-14 | work:1d13e017 | `packages/install/src/update-command.ts`: "if (error instanceof Error && (error as { code?: unknown }).code === UPGRADING) other?.()" - distinct reasons for a failed probe | B | diagnostics only, no failure seen | open |
| 2026-12-14 | work:6caf8237 | `packages/schedule/src/pass.ts`: "const matching = allWorks.filter((w) => w.item === item.id)" - index Works by Item | both | structural bound only; no slow Pass measured | rejected: not measured |
| 2026-12-14 | work:6caf8237 | `packages/schedule/src/pass.ts`: "if (theirs && [...mine].some((path) => theirs.has(path))) return true" - array copy per check | both | allocation only; no slow Pass measured | rejected: not measured |
| 2026-12-14 | work:6caf8237 | `packages/schedule/src/carry.ts`: "if (!alreadyHeld) await host.call('item.release', claim).catch(() => undefined)" - Claim released when the submit's outcome is unknown | both | `work.submit` is a `once` write sent again with its commandId (`repeatable`, packages/host-protocol/src/client.ts); the Host refuses a second Work of a running Item; the next Pass adopts it | rejected: covered |
| 2026-12-14 | work:6caf8237 | `packages/schedule/src/carry.ts`: "currentId = await submitWork(host, repository, id, itemLine, priorVerdict)" - a retry whose answer is lost | A | same as the row above | duplicate: the Claim row |
| 2026-12-14 | work:6caf8237 | `packages/schedule/src/pass.ts`: "records = await recordsFor(item)" before "if (canStart <= 0) {" - records read with no room | B | one read per Pass iteration at most | rejected: not measured |
| 2026-12-14 | work:84503bb5 | `packages/effects/src/github.ts`: "if (params.merge === true && !config.mergeInto.includes(config.base)) {" - a Batch base is not checked against mergeInto | both | by design (ckt-7): the comment above it says a milestone branch is merged into on the configured base's entry; `target()` checks the Batch prefix | rejected: by design |
| 2026-12-14 | work:84503bb5 | `packages/effects/src/github.ts`: "const file = await readAt(t2.tree.repository, gatesAt, CHECKS_FILE).catch(() => '')" - gates fail open on a read error | B | `gatesOf('')` is undefined (the parser refuses an empty file), so the merge is held: fail closed | rejected: wrong |
| 2026-12-14 | work:84503bb5 | `packages/effects/src/github.ts`: "if ((await git(t.tree.repository, ['ls-remote', t.url, localRef(t.base)], t.env)).startsWith(tip)) throw error" - an ambiguous push is retried blindly | B | each round reads the tip and returns applied when it already holds the change; the base is read once more after the last round | rejected: covered |
| 2026-12-14 | work:84503bb5 | `packages/effects/src/github.ts`: ls-remote/fetch race, unpaginated pull list, `queues` never pruned | A/B | no failure seen; few bases; one open pull request per head | rejected: not measured |
| 2026-12-14 | work:84503bb5 | `packages/effects/src/github.ts`: "const github = config.repository ??" and its github.com pattern - a lookalike host is taken as GitHub and gets the token header | A | read: any https remote gets `http.extraHeader` once the forge is GitHub | item i-214 |
| 2026-12-14 | work:8bb37f6b | `packages/mcp/src/mcp.ts`: the silent `catch` of `newCode` - tools vanish after an update | A | the vanishing tools were fixed by i-37, mcplist-1 and i-58 (all done) | rejected: covered |
| 2026-12-14 | work:8bb37f6b | `packages/host-protocol/src/client.ts` and `packages/mcp/src/mcp.ts`: abort signal of the last reads, abort listeners, response bookkeeping before the write ends, cancel race, serial queue, -32700, `constructor.name`, `createdAt` fallback | A/B | no failure seen; matching by class name is on purpose (another release's errors) | rejected: not measured |
| 2026-12-15 | work:07081103 | `packages/runtime-cli/src/agent.ts`: "if (!existsSync(file)) {" in `gone()` - a missing PID file is taken as an ended attempt | both | the subprocess service writes the PID file at the spawn (`pidFile:` of `spawner.spawn`); no crash in that window seen | rejected: not measured |
| 2026-12-15 | work:07081103 | `packages/runtime-cli/src/agent.ts`: "/* left for the operator; the attempt is gone all the same */" - cleanup failures are silent | both | no leftover attempt directories reported | rejected: not measured |
| 2026-12-15 | work:07081103 | `packages/runtime-cli/src/index.ts`: "sandbox?: boolean" - confinement off by default | both | the operator's choice per Account; an Account that asks for it fails closed | rejected: by design |
| 2026-12-15 | work:07081103 | `packages/runtime-cli/src/agent.ts`: fixed 3000/5000 ms waits of `end()`, final token budget check, whole-stdout progress parse | A/B | no failure seen | rejected: not measured |
| 2026-12-15 | work:1309b12b | `packages/runtime-cli/src/quota.ts`: "const outcome = options.onMessage(message, send)" - a throwing callback escapes the handler | both | the three `onMessage` of quota/claude-code.ts and quota/codex.ts only compare fields and return; none seen to throw | rejected: not measured |
| 2026-12-15 | work:1309b12b | `packages/runtime-cli/src/quota.ts`: stale read over a newer `observe()`, restored windows without `resetsAt`; `adapters/claude-code.ts`: `byModel` all-or-nothing, running progress totals, retry-after pattern, result shape | A/B | no wrong routing or usage report seen | rejected: not measured |
| 2026-12-15 | work:aa123918 | `packages/runtime-web/src/index.ts`: "located.reason = undefined" in the `catch` of `locate()` - an unanswered survey leaves the Account available | both | a survey that fails is logged and does not hold the Account (no petty failures); no Account started on an empty profile seen | rejected: not measured |
| 2026-12-15 | work:aa123918 | `packages/runtime-web/src/machine.ts`: "if mkdir -p \"$profile\" && tar -C \"$profile\" --strip-components=1 -xf \"$archive\"; then" - unpack into an existing profile | both | `move()` refuses when the survey finds a profile at the destination | rejected: covered |
| 2026-12-15 | work:aa123918 | `packages/runtime-web/src/index.ts`: "void remote.done.then(() => {" - no cleanup when `done` rejects | both | `done` of packages/runtime-web/src/remote-login.ts is made with `resolve` only and never rejects | rejected: wrong |
| 2026-12-15 | work:aa123918 | `packages/runtime-web/src/machine.ts`: source rollback without its lock, unbounded `runOn` output, strict probe schema; `index.ts`: `Infinity` timeouts | A/B | no failure seen; timeouts are operator config | rejected: not measured |
| 2026-12-15 | work:047f8ab0 | `packages/work/src/record.ts`: "seq: z.number().int()," and the `!` of "const s = steps[event.stepId]!" and "const effect = state.effects[event.operationId]!" - replay does not check that the events form a legal sequence | both | the log is written only by the controller; no record that failed to replay seen | rejected: not measured |
| 2026-12-15 | work:047f8ab0 | `packages/work/src/record.ts`: "state: fold(Object.keys(r.state.steps), r.events)" - stored state overwritten without comparison; duplicate `effect-intended`, reopening kept, one approval for several held effects | A/B | replay from events is the authority by design (ADR-0001); no such history seen | rejected: not measured |
| 2026-12-15 | work:5a2afe68 | `packages/work/src/registry.ts`: "list.splice(list.indexOf(port), 1)" - a second unregister removes the last entry | both | no caller seen calling the dispose twice | rejected: not measured |
| 2026-12-15 | work:5a2afe68 | `packages/work/src/registry.ts`: "const passedOver = rankable.filter((w) => limited.has(w.ref) \|\| paused(w))" - a locked Runtime is reported as `quotaWait` | both | a step waits in both cases and dispatches again when the lock or the limit clears | rejected: by design |
| 2026-12-15 | work:5a2afe68 | `packages/work/src/registry.ts`: duplicate refs, status `Promise.all`, empty `needs`, unknown provider counted as another, generic quota read failure | A/B | Account refs are unique by config (`<provider>/<number>`); no failure seen | rejected: not measured |
| 2026-12-15 | work:9d2b3dda | `packages/host-protocol/src/operations.ts`: "handler: (_host, p) => services.writeItem(p.repository, p.item, 'update')," - `item.update` skips the command boundary | both | the row is `idempotent: true`: a whole-file replace sent again writes the same file | rejected: covered |
| 2026-12-15 | work:9d2b3dda | `packages/host-protocol/src/operations.ts`: "mcpAllowed('work.verifyAgain', 'verifyAgain', caller)" - `operator` authority not enforced | B | the dispatcher refuses an `operator` method off the Operator socket and from a non-human caller (packages/host-protocol/src/index.ts) | rejected: wrong |
| 2026-12-15 | work:9d2b3dda | `packages/host-protocol/src/operations.ts`: "const all = await services.readBytes(p.id)" in `artifact.cat`; the `Date.parse` date schema; `started()`; `work.events` without a page | A/B | no slow read or wrong filter seen | rejected: not measured |
| 2026-12-15 | work:8fa42d26 | `packages/host-protocol/src/index.ts`: "for (let at = buffer.indexOf(10); at >= 0 && at <= MAX_FRAME; at = buffer.indexOf(10)) {" and "pings.add(ping)" - frame edge and heartbeat ids | both | the peers are System's own client and Host; no oversized frame or growing set seen | rejected: not measured |
| 2026-12-15 | work:8fa42d26 | `packages/host-protocol/src/index.ts` client buffer and abort listeners; `trace.ts`: citation evidence shape, unreadable logs, whole-log reads, `observed` before `attempt-lost` | A/B | no failure seen | rejected: not measured |
| 2026-12-15 | work:a6ec1caa | `packages/host/src/serve.ts`: "rmSync(file, { force: true })" in `continueHeld()` - the upgrade handoff is deleted before `resume` runs | both | no update seen to leave Works held; `resume` is synchronous and reports what it did not continue | rejected: not measured |
| 2026-12-15 | work:a6ec1caa | `packages/host/src/serve.ts`: "void upgrade(now).catch((error: unknown) => options.log(" - a failed upgrade leaves the Host stopping | both | no such stuck Host seen at the updates of 2026-12-10 to 2026-12-14 | rejected: not measured |
| 2026-12-15 | work:a6ec1caa | `packages/host/src/serve.ts` `stop()` completion, polling `onDisk()`; `index.ts` signal handlers, workflow read errors, service removal, cached HEAD lookup | A/B | no failure seen | rejected: not measured |
| 2026-12-15 | work:d7b42a3e | `packages/artifacts/src/artifacts.ts`: "await this.records.put(id, { envelope, occurrences: [occurrence] })" and the `records.update` callback - two store instances race | both | one Host process holds the one store (single Host by design) | rejected: by design |
| 2026-12-15 | work:d7b42a3e | `packages/artifacts/src/tolerant.ts`: "const clone = structuredClone(raw)" outside the `try`; blob length and digest on read and save; one content form in the envelope | A/B | records come from the store as JSON values; no unreadable or wrong blob seen | rejected: not measured |
