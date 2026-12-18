/**
 * One attempt's workspace (ADR-0004 decision 6): a directory holding a
 * throwaway `home/`, read-only inputs in `in/`, an `out/` directory for
 * outputs, and `work/`: a detached git worktree of the exact input commit, or
 * an empty directory when no input names a commit.
 *
 * Output capture, the same rule for every domain: for a step with `repo.write`
 * in a git workspace the first output slot is the working tree, captured as one
 * commit on the base (`git-tree@1`, pinned); every other slot, and every slot
 * of a step without `repo.write` or without a git workspace, is the file
 * `out/<slot>` (`file@1`). A change a step without `repo.write` makes to the
 * checkout is not an output. The adapter captures;
 * the agent's claim of what it produced is never used.
 *
 * A Task's `context` Artifacts are written read-only under
 * `in/context/` and listed apart from the inputs, as operator-supplied data:
 * a conversation as its manifest and part files, any other Artifact as its
 * bytes or its JSON content. Each listing names the file's Artifact ID and kind.
 */
import { isUtf8 } from 'node:buffer'
import { chmodSync, lstatSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Artifacts, Envelope } from '@system/artifacts/contract'
import { readSafe, type RefusalCause } from './safe-read.ts'
import { isIntegrated, linkDependencies, type Dependencies } from './dependencies.ts'
import { addWorktree, captureTree, git, removeWorktree } from '@system/git'
import type { Conversation, GitTreeContent, Task, WorkerRequest } from '@system/work'
import { CONVERSATION_KIND, GIT_TREE_KIND, ITEM_KIND, REPO_CONFIG_KIND, TASK_KIND, writesRepository, pin } from '@system/work/contract'

export interface Workspace {
  root: string
  home: string
  inputs: string
  outputs: string
  work: string
  /** The cached tree whose `node_modules` the worktree links (read-only for the Sandbox), when the Attempt got them. */
  dependencies?: string
  base?: GitTreeContent
  /** The previous change's commit, when `reopen.carried` applied it uncommitted onto the new tip: its waivers are kept at capture. */
  carried?: string
  instructions?: string
  /** The Item the Task names, if any. */
  item?: string
  /** That Item's title, from the `item@1` Artifact of the Task's context (ADR-0050 decision 1). */
  itemTitle?: string
  /** The checks written beside the worktree for `SYSTEM_CHECKS` (ADR-0052 decision 6). */
  checks?: string
  /** Name -> where the agent finds it, for the prompt. */
  listed: { name: string; where: string }[]
  /** The Task's context files, listed under their own notice. */
  context: {
    name: string
    where: string /** The Artifact ID of the file's bytes or content. */
    artifact: string /** Its kind, as `kind@version`. */
    kind: string
  }[]
}

/** What a Runtime lays out for a reopened step (the Attempt knows nothing of a Work's steps): the failure files and the carry-over of a previous change. */
export interface Reopen {
  /** An input named `failure` that is a verdict: write the files a reopened step reads, listing each in `ws.listed`. */
  failure(artifacts: Artifacts, ws: Workspace, verdict: Envelope): void | Promise<void>
  /** The change of `commit` (the `previous` input) is to be applied to the new tip in `ws.work`; returns how the prompt lists it. */
  carried(ws: Workspace, commit: string): Promise<string>
}

const MAX_INPUT_BYTES = 16 * 1024 * 1024

export function checkSize(what: string, bytes: number): void {
  if (bytes > MAX_INPUT_BYTES) throw new Error(`${what} is ${bytes} bytes; at most ${MAX_INPUT_BYTES}`)
}

function envelopeOf(artifacts: Artifacts, id: string): Envelope {
  const read = artifacts.get(id)
  if (read.state === 'unreadable') throw new Error(read.message)
  if (read.state === 'missing') throw new Error(`input ${id} is not stored`)
  return read.envelope
}

/** A checked Work's setup and preflight share one source. Task context is data, never a substitute for that source. */
export const hasPinnedChecks = (request: WorkerRequest): boolean =>
  request.verificationCriteria?.some(({ capability }) => capability === 'code.required-checks') ?? false

/** Write the Artifact resolved by the setup hook, not a file the Task or a setup command could have replaced. */
export function writePinnedChecks(artifacts: Artifacts, ws: Workspace, id: string | undefined): void {
  if (!id) throw new Error('no pinned checks resolved')
  const { kind, schemaVersion } = envelopeOf(artifacts, id)
  // A checks@1 pinned from a file stays readable even after the repository migrates to the store.
  if (!((kind === REPO_CONFIG_KIND.kind && schemaVersion === REPO_CONFIG_KIND.schemaVersion) || (kind === 'checks' && schemaVersion === 1)))
    throw new Error(`unexpected checks source ${kind}@${schemaVersion}`)
  const path = join(ws.root, 'checks.json')
  writeFileSync(path, JSON.stringify(artifacts.requireContent(id, kind)), { mode: 0o400, flag: 'wx' })
  ws.checks = path
}

/** Lay out the attempt directory and materialize its inputs. */
export async function prepare(
  artifacts: Artifacts,
  request: WorkerRequest,
  root: string,
  dependencies?: Dependencies,
  reopen?: Reopen,
  signal?: AbortSignal,
): Promise<Workspace> {
  rmSync(root, { recursive: true, force: true })
  const ws: Workspace = {
    root,
    home: join(root, 'home'),
    inputs: join(root, 'in'),
    outputs: join(root, 'out'),
    work: join(root, 'work'),
    listed: [],
    context: [],
  }
  for (const dir of [ws.home, ws.inputs, ws.outputs]) mkdirSync(dir, { recursive: true, mode: 0o700 })
  // The caller has no workspace until prepare returns, so whatever throws from here on removes the worktree (registration, lock, when added) and the directory,
  // and the caller gets the original error (a failing cleanup does not replace it).
  try {
    // `base` (the base branch's new tip after a refused publish) wins as the starting tree, then `previous` (a takeover's partial output); then inputs in name order.
    const rank = (name: string) => (name === 'base' ? 0 : name === 'previous' ? 1 : 2)
    const names = Object.keys(request.inputs).sort((a, b) => rank(a) - rank(b) || (a < b ? -1 : 1))
    let carried: { name: string; commit: string; repository: string } | undefined
    // reopenbase-1: with `previous` and no `base`, the attempt starts from the Task's base and `previous` is carried onto it uncommitted, so the change it captures sits directly on the Task's base (a commit of the earlier attempt is not in base..HEAD).
    let taskBase: string | undefined
    if (!request.inputs.base && request.inputs.previous)
      for (const name of names) {
        const envelope = envelopeOf(artifacts, request.inputs[name]!)
        if (envelope.kind === TASK_KIND.kind) taskBase = artifacts.requireContent<Task>(envelope.id, TASK_KIND.kind).base
      }
    const fromTask = taskBase !== undefined
    for (const name of names) {
      const envelope = envelopeOf(artifacts, request.inputs[name]!)
      if (envelope.kind === GIT_TREE_KIND.kind) {
        const tree = artifacts.requireContent<GitTreeContent>(envelope.id, GIT_TREE_KIND.kind)
        const start = !ws.base && !(fromTask && name === 'previous')
        if (start) ws.base = tree
        const commit = tree.commit
        if (!start && name === 'previous' && (!ws.base || ws.base.repository === tree.repository)) carried = { name, commit, repository: tree.repository }
        ws.listed.push({
          name,
          where: start
            ? `the working directory starts from commit ${commit}`
            : `commit ${commit} of the repository of the working directory (git show or cherry-pick it); not the starting point`,
        })
      } else if (envelope.kind === TASK_KIND.kind) {
        const task = artifacts.requireContent<Task>(envelope.id, TASK_KIND.kind)
        ws.instructions = task.instructions
        ws.item = task.item
        if (task.base && !ws.base) ws.base = artifacts.requireContent<GitTreeContent>(task.base, GIT_TREE_KIND.kind)
        ws.listed.push({ name, where: 'the instructions above' })
        for (const [i, id] of (task.context ?? []).entries()) {
          const context = envelopeOf(artifacts, id)
          if (task.item && context.kind === ITEM_KIND.kind && context.schemaVersion === ITEM_KIND.schemaVersion) {
            const item = (context.content as { id?: unknown; title?: unknown } | undefined) ?? {}
            if (item.id === task.item && typeof item.title === 'string') ws.itemTitle = item.title
          }
          await writeContext(artifacts, ws, `context-${i + 1}`, context)
          if (context.kind === REPO_CONFIG_KIND.kind && context.schemaVersion === REPO_CONFIG_KIND.schemaVersion && !hasPinnedChecks(request))
            ws.checks = ws.context.at(-1)!.where
        }
      } else if (envelope.blob) {
        checkSize(`input ${name}`, envelope.blob.bytes)
        const path = join(ws.inputs, name)
        writeFileSync(path, await artifacts.readBytes(envelope.id), { mode: 0o400 })
        ws.listed.push({ name, where: path })
      } else {
        const path = join(ws.inputs, `${name}.json`)
        writeFileSync(path, JSON.stringify(envelope.content, null, 2), { mode: 0o400 })
        ws.listed.push({ name, where: path })
        if (name === 'failure' && envelope.kind === 'verdict') await reopen?.failure(artifacts, ws, envelope)
      }
    }
    if (ws.base) {
      await addWorktree(ws.base.repository, ws.work, ws.base.commit)
      if (dependencies && (await isIntegrated(ws.base.repository, ws.base.commit))) ws.dependencies = await linkDependencies(ws.work, dependencies, signal)
      if (carried && ws.base.repository === carried.repository && (names[0] === 'base' || fromTask) && reopen) {
        const entry = ws.listed.find((i) => i.name === carried!.name)!
        entry.where = await reopen.carried(ws, carried.commit)
        ws.carried = carried.commit
      }
    } else mkdirSync(ws.work, { mode: 0o700 })
  } catch (error) {
    await cleanup(ws).catch(() => undefined)
    throw error
  }
  return ws
}

/** Write one context Artifact read-only under `in/context/`. */
async function writeContext(artifacts: Artifacts, ws: Workspace, name: string, envelope: Envelope): Promise<void> {
  const dir = join(ws.inputs, 'context')
  mkdirSync(dir, { recursive: true, mode: 0o700 })
  const write = (file: string, data: Uint8Array | string) => {
    checkSize(`context ${file}`, Buffer.byteLength(data))
    const path = join(dir, file)
    writeFileSync(path, data, { mode: 0o400 })
    return path
  }
  const kind = `${envelope.kind}@${envelope.schemaVersion}`
  if (envelope.kind === CONVERSATION_KIND.kind) {
    const conversation = artifacts.requireContent<Conversation>(envelope.id, CONVERSATION_KIND.kind)
    ws.context.push({ name: `${name}-manifest`, where: write(`${name}-manifest.json`, JSON.stringify(conversation, null, 2)), artifact: envelope.id, kind })
    for (const [i, part] of conversation.parts.entries()) {
      const label = part.role === 'attachment' ? `${name}-attachment-${i + 1}` : `${name}-${part.role}`
      const extension = /\.[A-Za-z0-9]{1,8}$/.exec(part.name)?.[0] ?? ''
      ws.context.push({ name: label, where: write(`${label}${extension}`, await artifacts.readBytes(part.artifact)), artifact: part.artifact, kind: 'file@1' })
    }
  } else if (envelope.blob) {
    ws.context.push({ name, where: write(name, await artifacts.readBytes(envelope.id)), artifact: envelope.id, kind })
  } else {
    ws.context.push({ name, where: write(`${name}.json`, JSON.stringify(envelope.content, null, 2)), artifact: envelope.id, kind })
  }
}

/** The slot captured from the working tree, if any. */
export function treeSlot(ws: Workspace, request: WorkerRequest): string | undefined {
  return ws.base && writesRepository(request.capabilities) ? request.outputs[0] : undefined
}

interface Captured {
  outputs: Record<string, string>
  missing: string[]
  /** Declared outputs written with no content (0 bytes or only whitespace); they fail the attempt like a missing one, and an optional one is not written. */
  empty?: string[]
  /** Slots whose path was present but unsafe to read (a link, a non-regular file, a path outside `out/`); a required one is also in `missing`. Provisional: counted as missing, retry policy unsettled. */
  refused?: { slot: string; cause: RefusalCause }[]
}

const SUBJECT_MAX = 72

/** The first line of the Task's Goal (the text after a `## Goal` heading, else the first non-empty line). */
function goalLine(instructions: string): string {
  const lines = instructions.split('\n').map((l) => l.trim())
  const heading = lines.findIndex((l) => /^#{1,6}\s+goal\s*$/i.test(l))
  const from = heading >= 0 ? lines.slice(heading + 1) : lines
  return from.find((l) => l !== '' && !(heading >= 0 && l.startsWith('#'))) ?? ''
}

/**
 * The commit message: for a Task that names an Item, `<item>: <title>` (ADR-0050 decision 1; the goal line when the Task's
 * context holds no `item@1` of that Item) and an `Item:` trailer before `Work:` and `Attempt:`.
 */
function commitMessage(ws: Workspace, request: WorkerRequest, slot: string): string {
  const trailers = `Work: ${request.workId}\nAttempt: ${request.attemptId}`
  if (!ws.item) return `system: ${request.stepId} output ${slot}\n\n${trailers}`
  const prefix = `${ws.item}: `
  let text = (ws.itemTitle ?? goalLine(ws.instructions ?? '')).replace(/\s+/g, ' ').trim()
  if (prefix.length + text.length > SUBJECT_MAX) {
    const room = text.slice(0, SUBJECT_MAX - prefix.length + 1)
    const space = room.lastIndexOf(' ')
    text = space > 0 ? room.slice(0, space) : room.slice(0, SUBJECT_MAX - prefix.length)
  }
  // The hard cut of one long word can leave a lone surrogate; Unicode mode preserves complete pairs.
  text = text.replace(/[\s.\p{Surrogate}]+$/u, '')
  const subject = text ? prefix + text : `${ws.item}: ${request.stepId} output ${slot}`
  return `${subject}\n\nItem: ${ws.item}\n${trailers}`
}

/** Capture what the attempt produced; partial captures keep whatever exists. */
export async function capture(
  artifacts: Artifacts,
  ws: Workspace,
  request: WorkerRequest,
  producer: string,
  onStored?: (slot: string, id: string) => void,
): Promise<Captured> {
  const tree = treeSlot(ws, request)
  const outputs: Record<string, string> = {}
  const missing: string[] = []
  const empty: string[] = []
  const refused: { slot: string; cause: RefusalCause }[] = []
  const common = {
    inputs: Object.values(request.inputs),
    classification: 'local-private' as const,
    producer: { type: 'worker' as const, ref: producer },
    workId: request.workId,
    attemptId: request.attemptId,
  }
  for (const slot of [...request.outputs, ...(request.optionalOutputs ?? [])]) {
    const optional = !request.outputs.includes(slot)
    if (slot === tree) {
      const captured = await captureTree(ws.base!.repository, ws.work, ws.base!.commit, commitMessage(ws, request, slot), ws.carried)
      await pin(captured.repository, captured.commit)
      outputs[slot] = (await artifacts.put({ ...GIT_TREE_KIND, ...common, content: captured, subject: { type: 'git-commit', ref: captured.commit } })).id
      onStored?.(slot, outputs[slot]!)
      continue
    }
    const read = readSafe(ws.outputs, slot)
    if (read.state !== 'read') {
      if (read.state === 'refused' && !optional) refused.push({ slot, cause: read.cause })
      if (!optional) missing.push(slot)
      continue
    }
    const data = read.data
    if (!data.toString('utf8').trim()) {
      if (!optional) empty.push(slot)
      continue
    }
    outputs[slot] = (await artifacts.putBytes({ kind: 'file', schemaVersion: 1, ...common, data, mediaType: mediaTypeOf(data) })).id
    onStored?.(slot, outputs[slot]!)
  }
  return { outputs, missing, empty, ...(refused.length ? { refused } : {}) }
}

export function mediaTypeOf(data: Buffer): string {
  if (!isUtf8(data) || data.includes(0)) return 'application/octet-stream'
  try {
    JSON.parse(data.toString('utf8'))
    return 'application/json'
  } catch {
    return 'text/plain'
  }
}

/** Give the owner write and search permission on every directory under `dir`, never following a symlink (a link is not entered or changed). */
export function restoreWrite(dir: string): void {
  try {
    if (!lstatSync(dir).isDirectory()) return
    chmodSync(dir, 0o700)
    for (const name of readdirSync(dir)) restoreWrite(join(dir, name))
  } catch {
    // Not ours to change or already gone: the removal below leaves it.
  }
}

/**
 * Remove the worktree registration and the attempt directory. Best-effort after write permission is restored under the directory
 * (a Go module cache is read-only by design): what still cannot be removed stays and is not an error, so the attempt's result stands.
 */
export async function cleanup(ws: Workspace, warn?: (what: string, error: unknown) => void): Promise<void> {
  restoreWrite(ws.root)
  if (ws.base) await removeWorktree(ws.base.repository, ws.work).catch((error) => warn?.('worktree removal failed', error))
  try {
    rmSync(ws.root, { recursive: true, force: true })
  } catch (error) {
    // A leftover is not a failure of the attempt: it is reported to the caller's hook.
    warn?.('directory removal failed', error)
  }
}
