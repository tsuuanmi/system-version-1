/**
 * Item chk-reuse-1: the key of a check on a commit is the hash of its definition, preceding setup definitions, the toolchain (the Node on PATH, the pnpm of `packageManager`) and the tree of the
 * files its `paths` select (every file without `paths`), plus the package manifests and the lockfile when the checks install dependencies. `find` returns the
 * earlier passing run with that key and a `pass` verdict that holds it as evidence (the controller stores verdicts, so a run no verdict names is not reused).
 * Item inst-1: never the commit ID or the event (`on` selects whether a check runs, not what it computes), so a release reuses the integration Work's passes;
 * except when the check or a preceding setup reads the history from `SYSTEM_CHECK_BASE` to the commit (include both IDs) or the last release (include its ID).
 * Item i-125: it also holds whether a Sandbox is mounted, the SHA-256 of each `checkEnv` value and the Sandbox binds, so a pass is not reused in another environment.
 */
import { createHash } from 'node:crypto'
import type { Artifacts } from '@system/artifacts/contract'
import { git, listTree, readAt, resolve } from '@system/git'
import { branchRef, checkSelected, isSetup, repositoryConfig } from '@system/work/contract'
import type { Check, CheckRun, Checks } from './checks.ts'
import type { EnvBind } from './confine.ts'

/** The variable that gives each check its base (the commit its change is compared with). */
export const BASE_VARIABLE = 'SYSTEM_CHECK_BASE'

/** Whether `paths` include `file`: the same rule as `checkSelected` reads. */
const pathIncluded = (paths: readonly string[], file: string): boolean => checkSelected({ paths }, [file])

/** Item chk-reuse-1: the files whose change invalidates every check's pass when the checks install dependencies: package manifests and the lockfile. */
const isManifest = (file: string): boolean => /(^|\/)package\.json$/.test(file) || file === 'pnpm-lock.yaml' || file === 'pnpm-workspace.yaml'

export interface ReuseIndex {
  /** The key of `check` on `commit` when its change is compared with `base`. */
  keyOf(check: Check, commit: string, base: string): Promise<string>
  /** The earlier passing run named `name` with that key, and the pass verdict that holds it. */
  find(key: string, name: string): Promise<{ run: string; verdict: string } | undefined>
}

/**
 * The reuse index of one verify. The earlier passes are read once, at the first `find`: one Map of key and check name to the first run with it that passed
 * (evidence of a `code.required-checks` pass verdict, one whose subject is in the run's inputs over one that only cites it); `repositoryConfig` is read once, and the
 * file list of a commit is read and indexed by name once.
 */
export function reuseIndex(
  artifacts: Artifacts,
  repository: string,
  {
    checks,
    extraNames,
    nodeVersion,
    writable = [],
    sandboxed = false,
    envValues = {},
    binds = [],
  }: {
    checks: Checks
    extraNames: string[]
    nodeVersion: string
    writable?: readonly string[]
    /** Whether a Sandbox is mounted. */
    sandboxed?: boolean
    /** The `checkEnv` values: each is hashed before it enters the key, never kept in clear. */
    envValues?: Record<string, string>
    /** The binds the Sandbox gets (`envBinds`). */
    binds?: readonly EnvBind[]
  },
): ReuseIndex {
  type Entry = { path: string; mode: string; type: string; oid: string }
  const lists = new Map<string, Promise<Entry[]>>()
  const listOf = (commit: string) => {
    if (!lists.has(commit)) lists.set(commit, listTree(repository, commit))
    return lists.get(commit)!
  }
  const entries = new Map<string, Promise<Map<string, Entry>>>()
  /** The commit's files by name. */
  const entriesOf = (commit: string): Promise<Map<string, Entry>> => {
    if (!entries.has(commit))
      entries.set(
        commit,
        listOf(commit).then((list) => new Map(list.map((entry) => [entry.path, entry]))),
      )
    return entries.get(commit)!
  }
  let config: ReturnType<typeof repositoryConfig> | undefined
  const configOf = () => (config ??= repositoryConfig(repository))
  const toolchains = new Map<string, Promise<string>>()
  const toolchainOf = (commit: string): Promise<string> => {
    if (!toolchains.has(commit)) {
      // No package.json at the commit, or one that is not JSON (the change under test may break it): no pnpm version to record. A real git failure throws.
      const pnpm = (text: string | undefined): string => {
        try {
          return text === undefined ? '' : String((JSON.parse(text) as { packageManager?: string }).packageManager ?? '')
        } catch {
          return ''
        }
      }
      toolchains.set(
        commit,
        readAt(repository, commit, 'package.json').then((text) => `${nodeVersion} ${pnpm(text)}`),
      )
    }
    return toolchains.get(commit)!
  }
  /**
   * Compatibility, REMOVE once DNA's checks.yaml declares `reads:` (DNA Item scripts-1; System declares it since wave 3): a file where no
   * check has a `reads` key finds what a check reads by scanning its `run`, and the files its `run` names, for the text.
   */
  const scansReads = !checks.checks.some((check) => check.reads !== undefined)
  /** Whether a check reads `text`: its `run` names it, or names a file of the commit whose text does (`sh scripts/secrets-check.sh`, `node scripts/unit-affected.ts`). */
  const reads = async (check: Check, commit: string, text: string): Promise<boolean> => {
    if (check.run.includes(text)) return true
    const files = await entriesOf(commit)
    for (const word of new Set(check.run.split(/[\s;&|()<>"'`=]+/))) {
      const entry = files.get(word.replace(/^\.\//, ''))
      if (entry?.type !== 'blob') continue
      if ((await git(repository, ['cat-file', 'blob', entry.oid])).includes(text)) return true
    }
    return false
  }
  /** The last release a check that reads it (the upgrade rehearsal) starts from: the remote's release branch, else the local one, as this repository has it now (its stored config; `origin/main` and `main` by default). */
  const lastRelease = async (): Promise<string> => {
    const { releaseBranch, remote } = await configOf()
    const ref = await branchRef(repository, releaseBranch, remote)
    return ref ? ((await resolve(repository, ref)) ?? '') : ''
  }
  const sha = (text: string): string => createHash('sha256').update(text).digest('hex')
  /** What the environment of every check is made of besides its names, in an order that does not matter; absent when there is none, so keys before it hold. */
  const environment = {
    ...(sandboxed ? { sandboxed: true } : {}),
    ...(Object.keys(envValues).length
      ? {
          values: Object.entries(envValues)
            .map(([name, value]) => `${name}=${sha(value)}`)
            .sort(),
        }
      : {}),
    ...(binds.length ? { binds: binds.map(({ path, directory, writable: w }) => `${path}\t${directory}\t${w}`).sort() } : {}),
  }
  const installs = checks.checks.some(isSetup)
  const keyOf = async (check: Check, commit: string, base: string): Promise<string> => {
    const files = (await listOf(commit))
      .filter(({ path }) => (check.paths ? pathIncluded(check.paths, path) : true) || (installs && isManifest(path)))
      .map(({ mode, type, oid, path }) => `${mode} ${type} ${oid}\t${path}`)
      .sort()
    const { name, run, timeoutSeconds, paths } = check
    // A changed setup can produce different inputs on the very same tree. Include the empty list too:
    // keys written before setup was tracked cannot tell whether a prerequisite has since been removed.
    const setup = []
    for (const prior of checks.checks) {
      if (prior.name === name) break
      if (isSetup(prior)) setup.push({ name: prior.name, run: prior.run, timeoutSeconds: prior.timeoutSeconds, reads: prior.reads })
    }
    const { releaseBranch, remote } = await configOf()
    // A setup can change what later checks see even when its definition and the selected files are unchanged.
    let readsBase = false
    let readsRelease = false
    for (const input of [check, ...setup]) {
      readsBase ||= scansReads ? await reads(input, commit, BASE_VARIABLE) : input.reads?.includes('base') === true
      readsRelease ||= scansReads ? await reads(input, commit, `${remote}/${releaseBranch}`) : input.reads?.includes('release') === true
    }
    const history = readsBase ? { base, commit } : {}
    // A check that reads the last release depends on that commit too: its pass is not reused once the release moved.
    const release = readsRelease ? { release: await lastRelease() } : {}
    return createHash('sha256')
      .update(
        JSON.stringify({
          definition: { name, run, timeoutSeconds, paths },
          setup,
          env: [...extraNames].sort(),
          // Item i-125: a pass is not reused for another value, another Sandbox or other binds; each value enters only as its SHA-256.
          ...(Object.keys(environment).length ? { environment } : {}),
          // Item sbxenv-2: a pass made while a path was writable is not reused once it is not; absent when none, so keys before this field hold.
          ...(writable.length ? { writable: [...new Set(writable)].sort() } : {}),
          toolchain: await toolchainOf(commit),
          files,
          ...history,
          ...release,
        }),
      )
      .digest('hex')
  }
  let passes: Map<string, { run: string; verdict: string }> | undefined
  const passesOf = (): Map<string, { run: string; verdict: string }> => {
    if (passes) return passes
    // Evidence ID to the pass verdicts that hold it, with each one's subject, in the store's order.
    const held = new Map<string, { id: string; subject: string }[]>()
    for (const id of artifacts.idsByKind('verdict')) {
      const verdict = artifacts.content<{ verdict: string; subject: string; evidence: string[]; verifier: { ref: string } }>(id, 'verdict')
      if (!verdict) continue
      if (verdict.verdict !== 'pass' || verdict.verifier.ref !== 'code.required-checks') continue
      for (const evidence of verdict.evidence) held.set(evidence, [...(held.get(evidence) ?? []), { id, subject: verdict.subject }])
    }
    // Each held run that passed cleanly, by key and name; the first in the store's order wins.
    passes = new Map()
    for (const id of artifacts.idsByKind('check-run')) {
      const holders = held.get(id)
      if (!holders) continue
      const run = artifacts.content<CheckRun>(id, 'check-run')
      if (!run) continue
      if (run.key === undefined || run.exitCode !== 0 || run.timedOut || run.leftovers?.length) continue
      // A verdict ran the run when the run's inputs hold the verdict's subject; one that only cites it comes after; a run without inputs was run by none.
      const read = artifacts.get(id)
      const inputs = read.state === 'stored' ? (read.envelope.inputs ?? []) : []
      const verdict = (holders.find((holder) => inputs.includes(holder.subject)) ?? holders[0]!).id
      const at = `${run.key}\0${run.name}`
      if (!passes.has(at)) passes.set(at, { run: id, verdict })
    }
    return passes
  }
  return { keyOf, find: async (key, name) => passesOf().get(`${key}\0${name}`) }
}
