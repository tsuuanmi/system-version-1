import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { test } from 'node:test'
import { fakeClaudeHome, fakeCodexHome, tempDir } from '../../testing/support/accounts.ts'
import { adapterFor } from '../src/adapters/index.ts'

const readClaudeAccountId = (dir: string) => adapterFor('claude-code')!.accountId(dir)
const readCodexAccountId = (dir: string) => adapterFor('codex')!.accountId(dir)

test('Claude: accountUuid wins over emailAddress; the email alone is used without a uuid', () => {
  assert.equal(readClaudeAccountId(fakeClaudeHome(undefined, { accountUuid: 'u', emailAddress: 'e@x' })), 'u')
  assert.equal(readClaudeAccountId(fakeClaudeHome(undefined, { emailAddress: 'e@x' })), 'e@x')
})

test('Claude: no file, bad JSON, no oauthAccount or an empty string is unknown', () => {
  const dir = tempDir()
  assert.equal(readClaudeAccountId(dir), undefined)
  writeFileSync(join(dir, '.claude.json'), '{nope')
  assert.equal(readClaudeAccountId(dir), undefined)
  writeFileSync(join(dir, '.claude.json'), '{}')
  assert.equal(readClaudeAccountId(dir), undefined)
  assert.equal(readClaudeAccountId(fakeClaudeHome(undefined, { accountUuid: '' })), undefined)
})

test('Codex: tokens.account_id is read and nothing else; missing pieces are unknown', () => {
  const id = readCodexAccountId(fakeCodexHome(undefined, 'acct'))
  assert.equal(id, 'acct')
  assert.doesNotMatch(id!, /SECRET-/)
  assert.equal(readCodexAccountId(tempDir()), undefined)
  const dir = tempDir()
  writeFileSync(join(dir, 'auth.json'), 'x')
  assert.equal(readCodexAccountId(dir), undefined)
  assert.equal(readCodexAccountId(fakeCodexHome(undefined)), undefined)
})

const jwt = (claims: unknown) => `h.${Buffer.from(JSON.stringify(claims)).toString('base64url')}.SECRET-SIG`
const emailOf = (runtime: 'codex' | 'antigravity' | 'claude-code', dir: string) => adapterFor(runtime)!.email?.(dir)
const putJson = (dir: string, parts: string[], value: unknown) => {
  const file = join(dir, ...parts)
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(file, typeof value === 'string' ? value : JSON.stringify(value))
}

test('the email readers return the one email field or undefined, never another field', () => {
  const agy = ['.gemini', 'antigravity-cli', 'antigravity-oauth-token']
  const cases: { runtime: 'codex' | 'antigravity' | 'claude-code'; parts: string[]; make: (v: string | undefined, extra?: boolean) => unknown }[] = [
    {
      runtime: 'codex',
      parts: ['auth.json'],
      make: (v) => ({
        tokens: { id_token: v === undefined ? jwt({ sub: 's' }) : jwt({ email: v, sub: 'SECRET-SUB' }), access_token: 'SECRET-ACCESS', account_id: 'a' },
      }),
    },
    {
      runtime: 'antigravity',
      parts: agy,
      make: (v) => ({ ...(v === undefined ? {} : { id_token_email: v }), access_token: 'SECRET-ACCESS', refresh_token: 'SECRET-REFRESH' }),
    },
    {
      runtime: 'claude-code',
      parts: ['.claude.json'],
      make: (v) => ({ oauthAccount: { ...(v === undefined ? {} : { emailAddress: v }), accountUuid: 'SECRET-UUID' } }),
    },
  ]
  for (const { runtime, parts, make } of cases) {
    const dir = tempDir()
    assert.equal(emailOf(runtime, dir), undefined, `${runtime}: no file`)
    putJson(dir, parts, make('me@example.com'))
    assert.equal(emailOf(runtime, dir), 'me@example.com', runtime)
    putJson(dir, parts, make(undefined))
    assert.equal(emailOf(runtime, dir), undefined, `${runtime}: missing claim`)
    putJson(dir, parts, '{nope')
    assert.equal(emailOf(runtime, dir), undefined, `${runtime}: bad JSON`)
    putJson(dir, parts, make(''))
    assert.equal(emailOf(runtime, dir), undefined, `${runtime}: empty`)
  }
  const dir = tempDir()
  for (const id_token of ['nodots', 'a.!!!.c', 'a.bm90IGpzb24.c', `a.${Buffer.from('[]').toString('base64url')}.c`, 7])
    putJson(dir, ['auth.json'], { tokens: { id_token } })
  assert.equal(emailOf('codex', dir), undefined)
  putJson(dir, ['auth.json'], { tokens: { id_token: jwt({ email: 5 }) } })
  assert.equal(emailOf('codex', dir), undefined)
})
