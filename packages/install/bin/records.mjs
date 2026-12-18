/**
 * The two records `system update` leaves in the install directory for the Host and the cli, in one place (plain JavaScript, so
 * update.mjs runs unbuilt): their names, their shape, reading (an absent record is none; an unreadable one is reported, not taken
 * for absent), writing, removing, and whether the process that wrote one still lives.
 *
 * - the hold `upgrade-hold.json` (Item inst-2): `{ commit, pid, since }`, there from the update's first step until it ends;
 *   see packages/install/src/upgrade-hold.ts, the Host's follower.
 * - the Install record `pending-install-check.json` (Item inst-3; upd-1 before it): the commit being installed and each step it
 *   passed (`built`, `profile`, `task`, `releaseCheck`), then at the switch `previous`, `workflow`, `installCheck: 'pending'`, and
 *   `updatePid` of the writer. The name stays so a Host of an older release still finds a pending install check; the on-disk
 *   shape is that of the previous release (N-1), whose Host reads what this writes and the reverse.
 *
 * `io` is `{ read(path): string | undefined, write(path, text), remove(path) }`, the same functions update.mjs is given.
 */
import { randomUUID } from 'node:crypto'
import { closeSync, fchmodSync, linkSync, mkdirSync, openSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { basename, dirname, join } from 'node:path'

export const HOLD = 'upgrade-hold.json'
export const PENDING = 'pending-install-check.json'
export const LOCK = 'update.lock'

/** The io of a process that reads the install's files directly (the Host). An absent file reads as undefined; any other failure throws. */
export const fileIo = {
  read: (path) => {
    try {
      return readFileSync(path, 'utf8')
    } catch (error) {
      if (error?.code === 'ENOENT') return undefined
      throw error
    }
  },
  write: (path, text) => {
    mkdirSync(dirname(path), { recursive: true })
    if (basename(path) !== PENDING) return writeFileSync(path, text)

    // Publish each step by same-directory rename so a Host never reads a truncated Install record.
    const previous = statSync(path, { throwIfNoEntry: false })
    const temp = `${path}.${randomUUID()}.tmp`
    const fd = openSync(temp, 'wx', 0o600)
    try {
      try {
        writeFileSync(fd, text)
        if (previous?.isFile()) fchmodSync(fd, previous.mode & 0o777)
      } finally {
        closeSync(fd)
      }
      renameSync(temp, path)
    } catch (error) {
      rmSync(temp, { force: true })
      throw error
    }
  },
  remove: (path) => {
    rmSync(path, { force: true })
  },
}

/** Whether a process with this pid lives (a process of another user does: EPERM). */
export const isAlive = (pid) => {
  try {
    process.kill(pid, 0)
    return true
  } catch (error) {
    return error?.code === 'EPERM'
  }
}

const isObject = (value) => typeof value === 'object' && value !== null && !Array.isArray(value)

/** Parse a record's text and check its shape: `{}` when the file is absent, `{ record }` or `{ invalid: <reason> }`. */
function load(read, path, name, shape) {
  let text
  try {
    text = read(path)
  } catch (error) {
    return { invalid: `${name} cannot be read (${error.message})` }
  }
  if (text === undefined) return {}
  let record
  try {
    record = JSON.parse(text)
  } catch (error) {
    return { invalid: `${name} is not JSON (${error.message})` }
  }
  const bad = shape(record)
  return bad ? { invalid: `${name} ${bad}` } : { record }
}

/** The Install record: `{}` (none), `{ record }` or `{ invalid }`. A record names the commit being installed. */
export function readInstallRecord(io, install) {
  return load(io.read, join(install, PENDING), PENDING, (record) => (isObject(record) && typeof record.commit === 'string' ? undefined : 'has no `commit`'))
}
export function writeInstallRecord(io, install, record) {
  io.write(join(install, PENDING), JSON.stringify(record, null, 2))
}
export function removeInstallRecord(io, install) {
  io.remove(join(install, PENDING))
}

/** Whether the record's install check waits: the switch is done (or about to be) and its afterInstall verdict is not in. A record of upd-1 has no `installCheck`. */
export const installCheckPending = (record) => typeof record.previous === 'string' && (record.installCheck === undefined || record.installCheck === 'pending')

/** Whether the `system update` that wrote the Install record still lives. */
export const updateAlive = (record, alive = isAlive) => typeof record.updatePid === 'number' && alive(record.updatePid)

/** The hold: `{}` (none), `{ hold }` or `{ invalid }`. */
export function readHold(io, install) {
  const loaded = load(io.read, join(install, HOLD), HOLD, (hold) => {
    if (!isObject(hold) || typeof hold.commit !== 'string') return 'has no `commit`'
    // Zero and negative values can probe a process group instead of the updater.
    if (!Number.isInteger(hold.pid) || hold.pid <= 0) return 'has no valid `pid`'
    // The Host uses this timestamp to remember that it must lift the hold when the update ends.
    if (typeof hold.since !== 'string' || !Number.isFinite(Date.parse(hold.since))) return 'has no valid `since` timestamp'
  })
  return loaded.record ? { hold: loaded.record } : loaded
}
export function writeHold(io, install, hold) {
  io.write(join(install, HOLD), JSON.stringify(hold))
}
export function removeHold(io, install) {
  io.remove(join(install, HOLD))
}

/** Whether the process that wrote the hold still lives. */
export const holdAlive = (hold, alive = isAlive) => alive(hold.pid)

/**
 * The update lock `update.lock` (Item i-91): `{ pid, commit? }` of the `system update` (an upgrade or a `--to`) that runs on this install;
 * one at a time. A file of its own, so no stored record gains a key. Taking it is atomic: the content is written to a private file and
 * `link`ed to the lock name, which fails when the lock exists. A lock whose pid is gone is stale; taking one over moves it by `rename` to a
 * private name (one taker finds it, the other finds nothing), checks it is still the stale one that was read, and tries again to create.
 * A taker that moved a live lock by mistake (the lock was replaced between its read and its rename) links it back.
 * Result: `{ held: true, setCommit(commit), release() }` or `{ held: false, holder: { pid, commit? } }`.
 */
export function acquireUpdateLock(install, { pid = process.pid, commit, alive = isAlive } = {}) {
  mkdirSync(install, { recursive: true })
  const lock = join(install, LOCK)
  const mine = (suffix) => join(install, `${LOCK}.${pid}.${suffix}`)
  const content = (c) => JSON.stringify(c === undefined ? { pid } : { pid, commit: c })
  const create = () => {
    const temp = mine('new')
    writeFileSync(temp, content(commit))
    try {
      linkSync(temp, lock)
      return true
    } catch (error) {
      if (error?.code === 'EEXIST') return false
      throw error
    } finally {
      rmSync(temp, { force: true })
    }
  }
  const read = () => {
    try {
      return readFileSync(lock, 'utf8')
    } catch (error) {
      if (error?.code === 'ENOENT') return undefined
      throw error
    }
  }
  const holderOf = (text) => {
    try {
      const parsed = JSON.parse(text)
      // process.kill needs a signed 32-bit pid; a rejected probe is not evidence of a dead updater.
      if (!isObject(parsed) || !Number.isInteger(parsed.pid) || parsed.pid <= 0 || parsed.pid >= 2 ** 31) return undefined
      if (parsed.commit !== undefined && typeof parsed.commit !== 'string') return undefined
      return parsed
    } catch {
      return undefined
    }
  }
  const held = {
    held: true,
    setCommit(next) {
      const temp = mine('set')
      writeFileSync(temp, content(next))
      renameSync(temp, lock)
    },
    release() {
      // Only a lock that is still ours: a successor that took over ours after a stop of this process keeps its own.
      const holder = holderOf(read() ?? '')
      if (holder?.pid === pid) rmSync(lock, { force: true })
    },
  }
  for (let attempt = 0; attempt < 20; attempt++) {
    if (create()) return held
    const text = read()
    if (text === undefined) continue
    const holder = holderOf(text)
    // An unreadable lock cannot be shown dead: it refuses rather than guess.
    if (!holder || alive(holder.pid)) return { held: false, holder: holder ?? { pid: -1 } }
    const taken = mine('taken')
    try {
      renameSync(lock, taken)
    } catch (error) {
      if (error?.code === 'ENOENT') continue
      throw error
    }
    if (readFileSync(taken, 'utf8') === text) {
      rmSync(taken, { force: true })
      continue
    }
    // Not the lock that was read: someone replaced it in between. Put it back unless another is there already.
    try {
      linkSync(taken, lock)
    } catch (error) {
      if (error?.code !== 'EEXIST') throw error
    }
    rmSync(taken, { force: true })
  }
  return { held: false, holder: holderOf(read() ?? '') ?? { pid: -1 } }
}
