import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, test } from 'node:test'
import { git } from '@system/git'
import { clearConfigs, storeConfig } from '../../testing/support/repo-config.ts'
import { remoteUrl } from '../src/remote-url.ts'

const root = mkdtempSync(join(tmpdir(), 'system-remote-url-'))
after(() => rmSync(root, { recursive: true, force: true }))

async function repository(remote: string | undefined): Promise<string> {
  const dir = mkdtempSync(join(root, 'r-'))
  await git(dir, ['init', '-q', '-b', 'dev'])
  await git(dir, ['remote', 'add', 'origin', 'https://example.test/origin.git'])
  await git(dir, ['remote', 'add', 'upstream', 'https://example.test/upstream.git'])
  await git(dir, ['commit', '-q', '--allow-empty', '-m', 'c'])
  // The remote a repository names is a setting of its config in the Host's store (ADR-0052).
  if (remote) storeConfig(dir, 'checks:\n  - name: t\n    run: "true"\n', { settings: `remote: ${remote}\n` })
  return dir
}

test('remoteUrl is the url of the remote its stored config names, origin by default', async () => {
  assert.equal(await remoteUrl(await repository('upstream')), 'https://example.test/upstream.git')
  clearConfigs() // both repositories share an origin URL, so they share a key
  assert.equal(await remoteUrl(await repository(undefined)), 'https://example.test/origin.git')
})
