/**
 * rt-4 (ADR-0018 decisions 3 to 5): a profile that still patches the rows `agents` or `web-worker`, or lists a `runtime: web` Account under the
 * CLI row, is refused with the exact YAML to write instead. The refusal names the rows and never rewrites anything.
 */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { parse } from 'yaml'
import { profileMigration } from '../src/profile-migration.ts'

const cli = { ref: 'claude-code/c2', runtime: 'claude-code', capabilities: ['develop.implement'], command: '/bin/claude' }
const web = { ref: 'web/chatgpt/1', runtime: 'web', site: 'chatgpt', capabilities: ['research.lane-a'] }

/** The rows the refusal prints: the YAML after its first blank line. */
const printed = (
  message: string,
): { id: string; name?: string; disabled?: boolean; config?: { accounts?: { ref: string }[]; attemptTimeoutMinutes?: number } }[] =>
  parse(message.slice(message.indexOf('\n\n') + 2).split('\n\n')[0]!) as never

test('a profile with the new rows and no web Account under the CLI row is not refused', () => {
  assert.equal(profileMigration([]), undefined)
  assert.equal(
    profileMigration([
      { id: 'runtime-cli', config: { accounts: [cli] } },
      { id: 'runtime-web', disabled: false, config: { accounts: [web] } },
    ]),
    undefined,
  )
  assert.equal(profileMigration([{ id: 'effects', config: { base: 'dev' } }]), undefined)
})

test('the old row ids are refused naming both rows, with the new rows to write', () => {
  const message = profileMigration([
    { id: 'agents', name: '@system/agents', config: { attemptTimeoutMinutes: 30, accounts: [cli, web] } },
    { id: 'web-worker', name: '@system/web-worker', disabled: false, config: { registerWaitSeconds: 10 } },
  ])!
  assert.match(message, /\bagents\b/)
  assert.match(message, /\bweb-worker\b/)
  const rows = printed(message)
  assert.deepEqual(
    rows.map(({ id, name }) => [id, name]),
    [
      ['runtime-cli', '@system/runtime-cli'],
      ['runtime-web', '@system/runtime-web'],
    ],
  )
  assert.deepEqual(
    rows[0]!.config!.accounts!.map((a) => a.ref),
    ['claude-code/c2'],
  )
  assert.equal(rows[0]!.config!.attemptTimeoutMinutes, 30)
  assert.equal(rows[1]!.disabled, false)
  assert.deepEqual(
    rows[1]!.config!.accounts!.map((a) => a.ref),
    ['web/chatgpt/1'],
  )
  assert.doesNotMatch(message, /registerWaitSeconds: 10/, 'the 30 s and 60 s waits are gone')
})

test('a web-only patch turns the web row on without clearing inherited CLI Accounts', () => {
  const rows = printed(profileMigration([{ id: 'agents', config: { accounts: [web] } }])!)
  assert.deepEqual(
    rows.map((row) => row.id),
    ['runtime-cli', 'runtime-web'],
  )
  assert.equal(rows[0]!.config!.accounts, undefined)
  assert.equal(rows[1]!.disabled, false)
  assert.deepEqual(rows[1]!.config!.accounts, [web])
})

test('an explicit patch still removes inherited CLI Accounts', () => {
  const [removed] = printed(profileMigration([{ id: 'agents', config: { accounts: null } }])!)
  assert.deepEqual(removed!.config, { accounts: null })
  for (const config of [{ accounts: [] }, { $patch: 'replace', accounts: [web] }]) {
    const [row] = printed(profileMigration([{ id: 'agents', config }])!)
    assert.deepEqual(row!.config, { ...config, accounts: [] })
  }
})

test('a web Account under the new CLI row is refused, and its row moves', () => {
  const message = profileMigration([{ id: 'runtime-cli', config: { accounts: [cli, web] } }])!
  assert.match(message, /runtime-cli/)
  assert.match(message, /web\/chatgpt\/1/)
  const rows = printed(message)
  assert.deepEqual(
    rows.map((row) => row.id),
    ['runtime-cli', 'runtime-web'],
  )
  assert.deepEqual(
    rows[0]!.config!.accounts!.map((a) => a.ref),
    ['claude-code/c2'],
  )
  assert.deepEqual(
    rows[1]!.config!.accounts!.map((a) => a.ref),
    ['web/chatgpt/1'],
  )
})

test('a patch of the old web-worker row alone is refused with the same fields under the new id', () => {
  const rows = printed(profileMigration([{ id: 'web-worker', disabled: false }])!)
  assert.deepEqual(rows, [{ id: 'runtime-web', disabled: false }])
})
