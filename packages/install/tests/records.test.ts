import assert from 'node:assert/strict'
import { closeSync, existsSync, mkdirSync, mkdtempSync, openSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import {
  HOLD,
  LOCK,
  acquireUpdateLock,
  fileIo,
  PENDING,
  installCheckPending,
  readHold,
  readInstallRecord,
  updateAlive,
  writeHold,
  writeInstallRecord,
} from '../bin/records.mjs'

const memory = (files: Record<string, string>) => ({
  read: (path: string) => files[path],
  write: (path: string, text: string) => {
    files[path] = text
  },
  remove: (path: string) => {
    delete files[path]
  },
})

test('the records keep the names and the on-disk shape of the last release', () => {
  assert.equal(HOLD, 'upgrade-hold.json')
  assert.equal(PENDING, 'pending-install-check.json')
  const files: Record<string, string> = {}
  const io = memory(files)
  writeHold(io, '/i', { commit: 'c', pid: 1, since: 's' })
  assert.equal(files['/i/upgrade-hold.json'], '{"commit":"c","pid":1,"since":"s"}')
  writeInstallRecord(io, '/i', { commit: 'c', previous: 'p' })
  assert.equal(files['/i/pending-install-check.json'], JSON.stringify({ commit: 'c', previous: 'p' }, null, 2))
})

test('an open Install record stays complete when the updater publishes its next step', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'install-record-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const path = join(dir, PENDING)
  const before = { commit: 'c', built: true }
  const next = { ...before, previous: 'p', installCheck: 'pending' }
  writeFileSync(path, JSON.stringify(before), { mode: 0o600 })
  const reader = openSync(path, 'r')
  try {
    writeInstallRecord(fileIo, dir, next)
    assert.deepEqual(JSON.parse(readFileSync(reader, 'utf8')), before)
    assert.deepEqual(readInstallRecord(fileIo, dir), { record: next })
    assert.equal(statSync(path).mode & 0o777, 0o600)
    assert.deepEqual(readdirSync(dir), [PENDING])
  } finally {
    closeSync(reader)
  }
})

test('a failed Install record publication leaves no temporary file and preserves the destination', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'install-record-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const path = join(dir, PENDING)
  mkdirSync(path)
  assert.throws(() => writeInstallRecord(fileIo, dir, { commit: 'c' }))
  assert.ok(statSync(path).isDirectory())
  assert.deepEqual(readdirSync(dir), [PENDING])
})

test('a record is absent, valid or invalid; an unreadable one is reported, never taken for absent', () => {
  assert.deepEqual(readInstallRecord(memory({}), '/i'), {})
  assert.deepEqual(readHold(memory({}), '/i'), {})
  assert.deepEqual(readInstallRecord(memory({ '/i/pending-install-check.json': '{"commit":"c"}' }), '/i'), { record: { commit: 'c' } })
  for (const text of ['{not json', 'null', '[]', '{"commit":3}'])
    assert.ok(readInstallRecord(memory({ '/i/pending-install-check.json': text }), '/i').invalid, text)
  for (const text of ['{not json', '{"commit":"c"}', '{"pid":1}']) assert.ok(readHold(memory({ '/i/upgrade-hold.json': text }), '/i').invalid, text)
  const failing = {
    read: (): string => {
      throw new Error('EACCES')
    },
  }
  assert.match(readHold(failing, '/i').invalid!, /cannot be read.*EACCES/)
})

test('liveness of the writer and whether the install check waits', () => {
  assert.equal(
    updateAlive({ commit: 'c', updatePid: 5 }, (pid) => pid === 5),
    true,
  )
  assert.equal(
    updateAlive({ commit: 'c' }, () => true),
    false,
    'no pid, no writer',
  )
  assert.equal(installCheckPending({ commit: 'c', previous: 'p' }), true)
  assert.equal(installCheckPending({ commit: 'c', previous: 'p', installCheck: 'pending' }), true)
  assert.equal(installCheckPending({ commit: 'c', previous: 'p', installCheck: { work: 'w', verdict: 'failed' } }), false)
  assert.equal(installCheckPending({ commit: 'c' }), false)
})

test('an update lock: a live holder refuses and is named; a stale one is taken over; the lock ends with release', () => {
  const dir = mkdtempSync(join(tmpdir(), 'lock-'))
  try {
    const live = new Set([1, 2])
    const alive = (pid: number) => live.has(pid)
    const a = acquireUpdateLock(dir, { pid: 1, commit: 'ca', alive })
    assert.equal(a.held, true)
    const refused = acquireUpdateLock(dir, { pid: 2, commit: 'cb', alive })
    assert.deepEqual(refused.held ? undefined : refused.holder, { pid: 1, commit: 'ca' })
    live.delete(1)
    const b = acquireUpdateLock(dir, { pid: 2, commit: 'cb', alive })
    assert.equal(b.held, true)
    ;(a as { release(): void }).release()
    assert.ok(existsSync(join(dir, LOCK)), 'a dead update releasing does not remove the lock of its successor')
    ;(b as { release(): void }).release()
    assert.equal(existsSync(join(dir, LOCK)), false)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('two takers of one stale exclusion: exactly one proceeds', () => {
  const dir = mkdtempSync(join(tmpdir(), 'lock-'))
  try {
    const DEAD = 9
    writeFileSync(join(dir, LOCK), JSON.stringify({ pid: DEAD, commit: 'old' }))
    let started = false
    let inner: ReturnType<typeof acquireUpdateLock> | undefined
    // Taker 2 runs completely inside taker 1's look at the stale lock: both read the same stale holder.
    const alive = (pid: number) => {
      if (pid === DEAD) {
        if (!started) {
          started = true
          inner = acquireUpdateLock(dir, { pid: 2, commit: 'c2', alive })
        }
        return false
      }
      return true
    }
    const outer = acquireUpdateLock(dir, { pid: 1, commit: 'c1', alive })
    assert.equal([outer, inner!].filter((taker) => taker.held).length, 1)
    assert.equal(JSON.parse(readFileSync(join(dir, LOCK), 'utf8')).pid, inner!.held ? 2 : 1)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
