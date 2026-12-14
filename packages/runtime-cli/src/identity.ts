/**
 * The provider's own account ID of an agent account, read from files on disk without a model turn. Each reader
 * returns the one ID field or `undefined` (a missing file, bad JSON, a missing field); it never throws and never
 * returns or logs another field, so no token leaves the file.
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

function readJson(file: string): unknown {
  try {
    return JSON.parse(readFileSync(file, 'utf8'))
  } catch {
    return undefined
  }
}

const field = (value: unknown, key: string): unknown => (value && typeof value === 'object' ? (value as Record<string, unknown>)[key] : undefined)
const text = (value: unknown): string | undefined => (typeof value === 'string' && value.trim() ? value : undefined)

/** Claude Code: `<dir>/.claude.json` `oauthAccount.accountUuid`, else `oauthAccount.emailAddress`. */
export function readClaudeAccountId(dir: string): string | undefined {
  const oauth = field(readJson(join(dir, '.claude.json')), 'oauthAccount')
  return text(field(oauth, 'accountUuid')) ?? text(field(oauth, 'emailAddress'))
}

/**
 * The email an Account is signed in with, for display only (never trusted for a decision): one field each, `undefined` for anything else.
 * Claude Code: `oauthAccount.emailAddress`.
 */
export const readClaudeEmail = (dir: string): string | undefined => text(field(field(readJson(join(dir, '.claude.json')), 'oauthAccount'), 'emailAddress'))

/** Codex: the `email` claim of the JWT payload in `<codexHome>/auth.json` `tokens.id_token` (base64url-decoded, signature not verified). */
export function readCodexEmail(codexHome: string): string | undefined {
  const token = text(field(field(readJson(join(codexHome, 'auth.json')), 'tokens'), 'id_token'))
  const payload = token?.split('.')[1]
  if (!payload) return undefined
  try {
    return text(field(JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')), 'email'))
  } catch {
    return undefined
  }
}

/** Antigravity: the top-level `id_token_email` of `<agyHome>/.gemini/antigravity-cli/antigravity-oauth-token`. */
export const readAntigravityEmail = (agyHome: string): string | undefined =>
  text(field(readJson(join(agyHome, '.gemini', 'antigravity-cli', 'antigravity-oauth-token')), 'id_token_email'))

/** Codex: `<codexHome>/auth.json` `tokens.account_id`. */
export function readCodexAccountId(codexHome: string): string | undefined {
  return text(field(field(readJson(join(codexHome, 'auth.json')), 'tokens'), 'account_id'))
}
