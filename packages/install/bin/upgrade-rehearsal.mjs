#!/usr/bin/env node
// Runs git directly, not through @system/git: this file is plain JS that runs before any build, so the built package may not exist.
// The one thing it does import from the workspace is `settingsOf` of @system/work (the one reader of a config's branch settings), loaded
// when the rehearsal starts and so needing that package built (`pnpm build`), not the release under rehearsal; no copy of its keys is kept here.
// The `upgrade` check of the repository's config (Item rb-1): rehearse a release before it is merged. Escaped defects 3, 7, 8 and the
// install assumptions of fl-6 showed only on an update from the previous release, so this runs one, with temporary homes only:
//   1. the last release (the remote-tracking ref of the configured release branch, else its local ref; `--release <ref>`) is built as the install's first release, with a Host running it;
//   2. the commit under check (the working tree of this repository on top of HEAD; `--commit <ref>` uses a commit as it is) becomes
//      the release branch of a local bare `origin`, with the integration branch beside it (the afterInstall checks fetch it);
//   3. THAT install's `system update` runs (its Host drains and the supervisor starts the new code, as the user unit would).
// It passes only when the update ends with `current` on the new release and its afterInstall Verdict passed, and then a revert
// (`system update --to <last release>`, Item revert-1) ends with `current` back on the last release (its afterInstall Verdict passed).
// Item revertstore-1: after the revert the previous release's `work show` reads the Work the new release's afterInstall check wrote (a release
// that cannot read a record fails there, naming the Work).
// What differs from a real update, so the rehearsal needs no network and stays short: the commit it installs has the `run` of each check
// of the repository's config replaced by `true` (the update's own run of the whole suite, `upgrade` included, would recurse). Every key,
// every `paths` and the `afterInstall` list are kept, so the old Host reads the config as it would. `--add-check-key <name>` adds
// that key to the first check: the shape of Escaped defect 7, a key the running release refuses.
// ADR-0052: the commit has no config file. The config is the repository's approved `repo-config@1` (`system repo config show <repository> --approved`, asked of
// the Host that `system` reaches), or the YAML file `--config <file>`; the rehearsal stores its altered copy, approved, on the scratch Host of the last release,
// where the update reads it (`update.mjs` asks the running Host). With neither it stops and names `system repo add`.
//   node packages/install/bin/upgrade-rehearsal.mjs [--release <ref>] [--commit <ref>] [--repository <dir>] [--config <file>] [--add-check-key <name>] [--release-cache <dir>] [--keep]
//   `--release-cache <dir>` builds the last release once per commit in <dir>; a later rehearsal against the same commit copies the built
//   tree (and the pnpm store it filled) and runs no `pnpm install` or `pnpm build` for it. Both installs use one pnpm store in the scratch directory.
import { spawn, spawnSync } from 'node:child_process'
import { DatabaseSync } from 'node:sqlite'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readlinkSync, realpathSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { releaseEntry } from './service.mjs'
import { parse } from 'yaml'
import { PENDING } from './records.mjs'
import { releaseLock, takeLock } from './build-lock.mjs'

const argv = process.argv.slice(2)
const option = (name) => (argv.includes(name) ? argv[argv.indexOf(name) + 1] : undefined)
// The repository to rehearse: this one, or `--repository <dir>` (the test of the configured branch names uses a scratch repository).
const repo = resolve(option('--repository') ?? join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..'))
const keep = argv.includes('--keep')
const log = (line) => process.stdout.write(`upgrade-rehearsal: ${line}\n`)
class Failed extends Error {}

// The install's origin must look like GitHub (`system bootstrap check` refuses another), yet nothing may touch the network: git reaches
// `git@github.com:...` through this ssh stand-in, which runs the remote command (`git-upload-pack '<path>'`) on the local bare origin.
const ORIGIN_URL = 'git@github.com:rehearsal/system.git' // a stand-in: the rehearsal's own origin, named for no real owner
const SSH_STANDIN = (origin) =>
  [
    "import { spawnSync } from 'node:child_process'",
    `const origin = ${JSON.stringify(origin)}`,
    "const command = process.argv.at(-1).replace(/'[^']*'/, () => `'${origin}'`)",
    "process.exit(spawnSync('/bin/sh', ['-c', command], { stdio: 'inherit' }).status ?? 1)",
    '',
  ].join('\n')

const sh = (command, args, { cwd = repo, env = process.env, input } = {}) => {
  const ran = spawnSync(command, args, { cwd, env, input, encoding: 'utf8', maxBuffer: 1 << 28 })
  if (ran.status !== 0) throw new Error(`${command} ${args.join(' ')} failed (${ran.status ?? ran.signal}): ${ran.stderr || ran.stdout}`)
  return ran.stdout.trim()
}
const git = (...args) => sh('git', args)
const gitIn = (cwd, env, ...args) => sh('git', args, { cwd, env })

const ITEM_SKILL = '.agents/skills/item-line'

function itemSkillBlob(commit) {
  const entry = git('ls-tree', commit, '--', `${ITEM_SKILL}/SKILL.md`)
  if (!entry) return undefined // A prior release need not ship this skill.
  const [mode, type, blob] = entry.split(/\s+/, 4)
  if ((mode !== '100644' && mode !== '100755') || type !== 'blob' || !blob)
    throw new Failed(`release ${commit.slice(0, 12)} does not track a regular item-line SKILL.md`)
  return blob
}

/** Only the rehearsal's temporary HOME; verify the owned link and the exact bytes of the active release. */
function checkItemSkill(home, install, commit, blob) {
  const skill = join(home, '.claude', 'skills', 'item-line')
  const linked = (() => {
    try {
      return readlinkSync(skill)
    } catch {
      return undefined
    }
  })()
  if (linked !== join(install, 'current', ITEM_SKILL)) throw new Failed(`the update did not link the skill item-line: ${skill} is ${linked ?? 'missing'}`)
  if (!blob) return // Preserve the link check even if this pinned release has no skill to read.
  const file = join(skill, 'SKILL.md')
  try {
    if (realpathSync(file) !== join(realpathSync(install), 'releases', commit, ITEM_SKILL, 'SKILL.md') || !statSync(file).isFile())
      throw new Error('not a regular file in the expected release')
    const bytes = readFileSync(file)
    if (!bytes.toString('utf8').trim()) throw new Error('empty file')
    if (sh('git', ['hash-object', '--stdin'], { input: bytes }) !== blob) throw new Error('content differs from the pinned Git blob')
  } catch (error) {
    throw new Failed(`item-line SKILL.md check failed on release ${commit.slice(0, 12)}: ${error.code ?? error.message}`)
  }
  log(`ok: item-line SKILL.md matches the pinned release ${commit.slice(0, 12)}`)
}

/** The repository's approved config: `--config <file>`, else the Host's (`system repo config show <repository> --approved`; `SYSTEM_BIN` names another `system`). */
function loadConfig() {
  const file = option('--config')
  if (file) return parse(readFileSync(file, 'utf8')) ?? {}
  const ran = spawnSync(process.env.SYSTEM_BIN ?? 'system', ['repo', 'config', 'show', repo, '--approved'], { encoding: 'utf8', maxBuffer: 1 << 26 })
  if (ran.status !== 0)
    throw new Failed(
      `no approved config for ${repo}: \`system repo config show --approved\` exited ${ran.status ?? ran.error?.message}; add one with \`system repo add ${repo}\` or pass --config <file>`,
    )
  return parse(ran.stdout) ?? {}
}

/** The branch names and remote of the config, with the defaults for what it leaves out; the schema's refusal stops the rehearsal. */
async function repositoryNames(config) {
  let work
  try {
    work = await import('@system/work/contract')
  } catch (error) {
    throw new Failed(`@system/work is not built, and it holds the one reader of the branch settings: run \`corepack pnpm build\` first (${error.message})`)
  }
  try {
    return { ...work.settingsOf(config), remoteRef: work.remoteRef, localRef: work.localRef, branchRef: work.branchRef }
  } catch (error) {
    throw new Failed(`the config's settings are invalid: ${error.message}`)
  }
}

/** The last release: `--release`, else the first of the remote-tracking ref and the local ref of the release branch that names a commit. */
async function releaseRef(names) {
  const wanted = option('--release')
  const refs = wanted ? [wanted] : [names.remoteRef(names, names.releaseBranch), names.localRef(names.releaseBranch)]
  // `branchRef` of @system/work is the order of the refs (remote-tracking first); `--release` is any ref git can name.
  const found = wanted ? undefined : await names.branchRef(repo, names.releaseBranch, names.remote)
  if (found) return found
  for (const ref of wanted ? refs : []) {
    if (spawnSync('git', ['rev-parse', '--verify', '--quiet', `${ref}^{commit}`], { cwd: repo }).status === 0) return ref
  }
  throw new Failed(`no last release to rehearse from: none of ${refs.join(', ')} names a commit in this clone (pass --release <ref>)`)
}

/** The config the update runs with: each check's `run` replaced by `true` (see the header), and `--add-check-key` on the first. */
function rehearsalConfig(config) {
  const altered = { ...config, checks: (config.checks ?? []).map((check) => ({ ...check, run: 'true' })) }
  const key = option('--add-check-key')
  if (key && altered.checks[0]) altered.checks[0] = { ...altered.checks[0], [key]: 1 }
  return altered
}

/**
 * The commit under check; it has the last release's commit as a parent, so the install's
 * unforced `git fetch origin dev:refs/remotes/origin/dev` advances the `dev` that the last release's commit was published as (a fast-forward, as the operator's
 * dev is). A commit of the repository's own objects, in a scratch index. */
function rehearsalCommit(scratch, last) {
  const named = option('--commit')
  const head = git('rev-parse', 'HEAD')
  const index = { ...process.env, GIT_INDEX_FILE: join(scratch, 'index') }
  gitIn(repo, index, 'read-tree', named ?? head)
  if (!named) gitIn(repo, index, 'add', '-A') // the working tree as it is, so an uncommitted change is rehearsed too
  const tree = gitIn(repo, index, 'write-tree')
  const env = {
    ...process.env,
    GIT_AUTHOR_NAME: 'rehearsal',
    GIT_AUTHOR_EMAIL: 'rehearsal@localhost',
    GIT_COMMITTER_NAME: 'rehearsal',
    GIT_COMMITTER_EMAIL: 'rehearsal@localhost',
  }
  return gitIn(repo, env, 'commit-tree', tree, '-p', named ?? head, '-p', last, '-m', 'upgrade rehearsal: the commit under check')
}

/** Run `system host --supervise` of the install; resolves once the Host listens. */
function startHost(cli, env) {
  const child = spawn(process.execPath, [cli, 'host', '--supervise'], { env, stdio: ['ignore', 'ignore', 'pipe'] })
  let stderr = ''
  const exited = new Promise((done) => child.on('exit', (code) => done(code)))
  const listening = new Promise((ok, no) => {
    child.stderr.on('data', (data) => {
      stderr += data
      if (/listening on /.test(stderr)) ok()
    })
    void exited.then(() => no(new Error(`the Host exited before answering: ${stderr}`)))
  })
  return {
    listening,
    stderr: () => stderr,
    stop: async () => {
      child.kill('SIGTERM')
      const force = setTimeout(() => child.kill('SIGKILL'), 10_000)
      await exited
      clearTimeout(force)
    },
  }
}

async function rehearse(scratch) {
  const config = loadConfig()
  const names = await repositoryNames(config)
  const releaseBranch = names.releaseBranch
  const ref = await releaseRef(names)
  const old = git('rev-parse', ref)
  const next = rehearsalCommit(scratch, old)
  const oldSkill = itemSkillBlob(old)
  const nextSkill = itemSkillBlob(next)
  log(`the last release is ${ref} ${old.slice(0, 12)}; the commit under check, as rehearsed, ${next.slice(0, 12)}`)
  const origin = join(scratch, 'origin.git')
  const install = join(scratch, 'i')
  const home = join(scratch, 'h')
  sh('git', ['init', '-q', '--bare', origin])
  const ssh = join(scratch, 'ssh.mjs')
  writeFileSync(ssh, SSH_STANDIN(origin))
  const gitEnv = { GIT_SSH_COMMAND: `${process.execPath} ${ssh}`, GIT_SSH_VARIANT: 'simple' }
  git('-c', 'core.hooksPath=/dev/null', 'push', '-q', origin, `${old}:${names.localRef(releaseBranch)}`)
  // The install `system update` leaves: source/, releases/<commit>, current.
  mkdirSync(join(install, 'releases'), { recursive: true })
  sh('git', ['clone', '-q', '--no-checkout', ORIGIN_URL, join(install, 'source')], { env: { ...process.env, ...gitEnv } })
  const release = join(install, 'releases', old)
  sh('git', ['-C', join(install, 'source'), 'worktree', 'add', '-q', '--detach', release, old])
  // corepack beside this Node, and that Node first on PATH for its shim (Item ns-2). One pnpm store in the scratch directory serves
  // this build and the install of the update (Item ckt-5).
  const corepack = join(dirname(process.execPath), 'corepack')
  const store = join(scratch, 'pnpm-store')
  const nodeEnv = { ...process.env, PATH: [dirname(process.execPath), process.env.PATH].filter(Boolean).join(':'), npm_config_store_dir: store }
  const build = () => {
    log(`building the last release in ${release}`)
    sh(corepack, ['pnpm', 'install', '--frozen-lockfile'], { cwd: release, env: nodeEnv })
    sh(corepack, ['pnpm', 'build'], { cwd: release, env: nodeEnv })
  }
  const cache = option('--release-cache')
  if (!cache) build()
  else {
    const entry = join(cache, old)
    const lock = `${entry}.lock`
    mkdirSync(cache, { recursive: true })
    for (;;) {
      const taken = await takeLock(lock, { ready: () => existsSync(join(entry, 'tree')) })
      if (taken === 'ready') {
        log(`reusing the built last release ${old.slice(0, 12)}`)
        sh('cp', ['-a', '--reflink=auto', `${join(entry, 'tree')}/.`, release])
        if (existsSync(join(entry, 'store'))) sh('cp', ['-a', '--reflink=auto', join(entry, 'store'), store])
        break
      }
      try {
        build()
        const partial = `${entry}.partial-${process.pid}`
        rmSync(partial, { recursive: true, force: true })
        mkdirSync(partial, { recursive: true })
        sh('cp', ['-a', '--reflink=auto', release, join(partial, 'tree')])
        rmSync(join(partial, 'tree', '.git'), { force: true })
        if (existsSync(store)) sh('cp', ['-a', '--reflink=auto', store, join(partial, 'store')])
        renameSync(partial, entry)
      } finally {
        releaseLock(lock)
      }
      break
    }
  }
  sh('ln', ['-s', `releases/${old}`, join(install, 'current')])
  // The entry of the release `current` points to NOW: the `bin` field of its packages/cli/package.json, else the older paths (the last release
  // may be from before the field; the old paths go with release B of ADR-0024). It is asked again after the update, which changes `current`.
  const cliNow = () => releaseEntry(join(install, 'current'), existsSync)
  const cli = cliNow()
  const env = {
    ...process.env,
    DSH_HOME: home,
    // The home of the user's skills (`system update` links the skill item-line there): a temporary one, never the real home.
    HOME: join(scratch, 'u'),
    SYSTEM_INSTALL: install,
    SYSTEM_NO_SERVICE: '1',
    SYSTEM_OPERATOR_ID: 'rehearsal',
    npm_config_store_dir: store,
    ...gitEnv,
  }
  delete env.SYSTEM_CODE
  sh(process.execPath, [cli, 'init'], { env })
  const host = startHost(cli, env)
  try {
    await host.listening
    log(
      "the last release's Host is up; storing the config and migrating the install's repository to its store, as the operator's Host does (ADR-0049, ADR-0052)",
    )
    // The operator's repository is migrated, so the update runs on one: the last release's commit is the integration branch's tip while the
    // last release's Host migrates `<install>/source` over the operator socket (as the defect.add step below connects), when it serves items.migrate.
    git('-c', 'core.hooksPath=/dev/null', 'push', '-q', '--force', origin, `${old}:${names.localRef(names.integrationBranch)}`)
    const lastProtocol = join(release, 'packages', 'host-protocol', 'lib')
    const migrated = spawnSync(
      process.execPath,
      [
        '--input-type=module',
        '-e',
        `const { connectHello, VERSION } = await import(${JSON.stringify(pathToFileURL(join(lastProtocol, 'index.js')).href)})
const { operatorSocketPath } = await import(${JSON.stringify(pathToFileURL(join(lastProtocol, 'socket.js')).href)})
const { operations } = await import(${JSON.stringify(pathToFileURL(join(lastProtocol, 'operations.js')).href)})
const table = operations({})
if (!Object.hasOwn(table, 'repo.config.set') || !Object.hasOwn(table, 'repo.config.approve')) { console.error('the last release does not serve repo.config.set and repo.config.approve (ADR-0052)'); process.exit(2) }
const client = await connectHello(operatorSocketPath(process.env.DSH_HOME), { version: VERSION, caller: { type: 'human', operatorId: 'rehearsal' } })
const repository = process.argv[1]
try {
const set = await client.call('repo.config.set', { repository, config: JSON.parse(process.argv[2]), commandId: 'rehearsal-config-set' })
await client.call('repo.config.approve', { repository, artifact: set.artifact, commandId: 'rehearsal-config-approve' })
if (!Object.hasOwn(table, 'items.migrate')) { console.log('skipped'); process.exit(0) }
const done = await client.call('items.migrate', { repository, commandId: 'rehearsal-items-migrate' })
client.close()
console.log(done.items)
} catch (error) { console.error(String(error?.message ?? error)); process.exit(3) }`,
        join(install, 'source'),
        JSON.stringify(rehearsalConfig(config)),
      ],
      { env, encoding: 'utf8' },
    )
    if (migrated.status !== 0)
      throw new Failed(
        `the last release's Host refused the config or could not migrate the install's repository:\n${migrated.stderr.trim().split('\n').slice(-4).join('\n')}`,
      )
    log("ok: the last release's Host stored and approved the config of the install's repository")
    if (migrated.stdout.trim() === 'skipped') log("skipped: the last release's Host does not serve items.migrate")
    else log(`ok: the last release's Host migrated the install's repository to its store (${migrated.stdout.trim()} Items)`)
    log('publishing the commit under check as the release and integration branches of the local origin')
    const branches = [...new Set([releaseBranch, names.integrationBranch])]
    git('-c', 'core.hooksPath=/dev/null', 'push', '-q', '--force', origin, ...branches.map((b) => `${next}:${names.localRef(b)}`))
    const updateWith = (extra) =>
      new Promise((done) => {
        const child = spawn(process.execPath, [cliNow(), 'update', ...extra, '--wait', '5'], { env, stdio: ['ignore', 'pipe', 'pipe'] })
        let output = ''
        for (const stream of [child.stdout, child.stderr])
          stream.on('data', (data) => {
            output += data
            process.stdout.write(data)
          })
        // Wait for both streams to drain; the refusal evidence may arrive after exit.
        child.on('close', (code) => done({ code, output }))
      })
    const updateTo = (commit) => updateWith(['--to', commit])
    const updated = await updateWith([])
    const current = (() => {
      try {
        return readlinkSync(join(install, 'current'))
      } catch {
        return undefined
      }
    })()
    if (updated.code !== 0 || current !== `releases/${next}`) {
      const named = updated.output
        .trim()
        .split('\n')
        .filter((line) => /failed|invalid|refus|unknown|Unrecognized|error/i.test(line))
        .slice(-6)
        .join('\n')
      throw new Failed(
        `\`system update\` of the last release exited ${updated.code} with current ${current ?? 'unset'} (wanted releases/${next}):\n${named || updated.output.trim().split('\n').slice(-6).join('\n')}`,
      )
    }
    // A passed install check removes the Install record; a failed one switches back and leaves `installCheck: { verdict: 'failed' }` in it.
    if (existsSync(join(install, PENDING)))
      throw new Failed('the update kept the new release but its afterInstall Verdict did not pass (the Install record is still there)')
    log(`ok: current is ${next.slice(0, 12)} and its afterInstall checks passed`)
    // The previous release ran the update. Only require the skill when both ends ship it.
    if (oldSkill && nextSkill) checkItemSkill(env.HOME, install, next, nextSkill)
    // The Work the afterInstall check wrote: the update logs `...passed: <Work ID>` (its own format, update.mjs).
    const installWork = updated.output
      .split('\n')
      .map((line) => line.split('passed: ').at(1)?.trim())
      .findLast((id) => id?.startsWith('work:'))
    if (!installWork) throw new Failed('the update passed its afterInstall checks but named no Work for them')

    // Item i-52: the new release writes a row of its `commands` table (a `defect.add` with a commandId, over the operator socket) before the
    // revert, so the revert goes through a store that holds a table the previous release may not declare; it must still start and read.
    const protocol = join(install, 'current', 'packages', 'host-protocol', 'lib')
    const asked = spawnSync(
      process.execPath,
      [
        '--input-type=module',
        '-e',
        `const { connectHello, VERSION } = await import(${JSON.stringify(pathToFileURL(join(protocol, 'index.js')).href)})
const { operatorSocketPath } = await import(${JSON.stringify(pathToFileURL(join(protocol, 'socket.js')).href)})
const client = await connectHello(operatorSocketPath(process.env.DSH_HOME), { version: VERSION, caller: { type: 'human', operatorId: 'rehearsal' } })
const params = { subject: 'i-52', foundBy: 'rehearsal', reason: 'a row of the commands table', guardrail: 'none: rehearsal', date: '2026-12-13', commandId: 'rehearsal-i-52' }
const first = await client.call('defect.add', params)
const again = await client.call('defect.add', params)
client.close()
if (first.defect !== again.defect) throw new Error('the repeat gave another Artifact')
console.log(first.defect)`,
      ],
      { env, encoding: 'utf8' },
    )
    if (asked.status !== 0)
      throw new Failed(
        `the new release could not run a defect.add with a commandId before the revert:\n${asked.stderr.trim().split('\n').slice(-4).join('\n')}`,
      )
    log(`ok: the new release wrote a \`commands\` row with defect.add (${asked.stdout.trim().slice(0, 19)}...) before the revert`)

    // Item i-51: a revert asks the target release whether it reads the store. When the last release has `tolerant.ts` (it answers `unreadable`),
    // a Work the new release wrote with a key the last release does not know must make `update --to` refuse, `current` unchanged; with the
    // edit undone the revert below goes through.
    if (existsSync(join(release, 'packages', 'work', 'src', 'tolerant.ts'))) {
      const db = new DatabaseSync(join(home, 'system', 'state.sqlite'))
      db.exec('PRAGMA busy_timeout = 60000')
      const table = 'u_system_work_work'
      const row = db.prepare(`SELECT key, value FROM ${table} WHERE key = ?`).get(installWork)
      if (!row) throw new Failed(`the new release wrote no row for ${installWork} to give a future key`)
      const document = JSON.parse(row.value)
      const admitted = document.events?.find((event) => event.type === 'admitted')
      if (!admitted) throw new Failed(`${row.key} has no admitted event to give a future key`)
      admitted.futureKey = true
      const write = (text) => db.prepare(`UPDATE ${table} SET value = ? WHERE key = ?`).run(text, row.key)
      write(JSON.stringify(document))
      let refused
      try {
        refused = await updateTo(old)
      } finally {
        write(row.value)
        db.close()
      }
      const stayed = readlinkSync(join(install, 'current'))
      // This scratch store has exactly one injected unreadable Work. Neither a lock conflict nor a signal proves the target refused it.
      const evidence = JSON.stringify({ code: 'REVERT_STORE_UNREADABLE', target: old, unreadable: [installWork] })
      if (refused.code !== 1 || stayed !== `releases/${next}` || !refused.output.split('\n').includes(`system update: ${evidence}`))
        throw new Failed(
          `\`system update --to ${old.slice(0, 12)}\` with a future key in ${row.key} exited ${refused.code} with current ${stayed} (wanted exit 1, ${evidence} and releases/${next})`,
        )
      log(`ok: the revert was refused while ${row.key} had a key the last release does not know, and current stayed ${next.slice(0, 12)}`)
    } else log('skipped: the last release cannot read a newer store yet')

    // Item revert-1: the way back. The new release's `system update --to` (cli follows `current`) switches to the previous release
    // through the same drain and afterInstall check; the supervisor starts the old code again.
    log(`reverting to the previous release ${old.slice(0, 12)} with \`system update --to\``)
    const reverted = await updateTo(old)
    const back = (() => {
      try {
        return readlinkSync(join(install, 'current'))
      } catch {
        return undefined
      }
    })()
    if (reverted.code !== 0 || back !== `releases/${old}`) {
      const named = reverted.output
        .trim()
        .split('\n')
        .filter((line) => /failed|invalid|refus|unknown|not in|error/i.test(line))
        .slice(-6)
        .join('\n')
      throw new Failed(
        `\`system update --to ${old.slice(0, 12)}\` exited ${reverted.code} with current ${back ?? 'unset'} (wanted releases/${old}):\n${named || reverted.output.trim().split('\n').slice(-6).join('\n')}`,
      )
    }
    const hadChecks = Object.hasOwn(config, 'afterInstall')
    if (hadChecks && existsSync(join(install, PENDING)))
      throw new Failed('the revert switched to the previous release but its afterInstall Verdict did not pass (the Install record is still there)')
    // The new release ran the revert and must restore the link; the target supplies the expected bytes.
    checkItemSkill(env.HOME, install, old, oldSkill)
    // The previous release's own CLI (`current` is back on it): it reads the Work the new release wrote.
    const shown = spawnSync(process.execPath, [cliNow(), 'work', 'show', installWork], { env, encoding: 'utf8', maxBuffer: 1 << 28 })
    const record = (() => {
      try {
        return JSON.parse(shown.stdout)
      } catch {
        return undefined
      }
    })()
    if (shown.status !== 0 || record?.events?.at(-1)?.type !== 'terminal')
      throw new Failed(
        `the previous release ${old.slice(0, 12)} cannot show ${installWork} after the revert (exit ${shown.status}, last event ${record?.events?.at(-1)?.type ?? 'unreadable'}): ${shown.stderr.trim().split('\n').slice(-3).join('\n')}`,
      )
    log(`ok: the previous release read ${installWork} after the revert, with its terminal event`)
    log(`ok: reverted to ${old.slice(0, 12)}${hadChecks ? ' and its afterInstall checks passed' : ''}`)
  } finally {
    await host.stop()
  }
}

const scratch = mkdtempSync(join(tmpdir(), 'upg-'))
try {
  await rehearse(scratch)
  console.log('upgrade rehearsal passed')
} catch (error) {
  console.log(`upgrade rehearsal failed: ${error instanceof Failed ? error.message : (error.stack ?? error)}`)
  process.exitCode = 1
} finally {
  if (keep) log(`kept ${scratch}`)
  else {
    rmSync(scratch, { recursive: true, force: true })
  }
}
