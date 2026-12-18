/** `system checks preflight` takes its checks from the Attempt's pinned config or the Host's approved one, never from `.system/` of the checkout (ADR-0052 decision 6). */
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, test } from 'node:test'
import { makeRepo } from '../../testing/support/repo.ts'
import { preflight } from '../src/preflight.ts'

const root = mkdtempSync(join(tmpdir(), 'system-preflight-'))
after(() => rmSync(root, { recursive: true, force: true }))

const CHECKS = 'checks:\n  - name: tidy\n    run: "true"\n    preflight: true\n'

test('with no SYSTEM_CHECKS and no Host config, preflight stops naming `system repo add`, though the checkout holds a .system/checks.yaml', async () => {
  const made = makeRepo({ tmp: root, files: { '.system/checks.yaml': CHECKS } })
  await assert.rejects(
    preflight(
      made.dir,
      'HEAD',
      () => {},
      async () => undefined,
      {},
    ),
    /system repo add/,
  )
  await assert.rejects(
    preflight(made.dir, 'HEAD', () => {}, undefined, {}),
    /system repo add/,
  )
})

test("the Host's approved config and the Attempt's pinned file are what it runs", async () => {
  // The trailing space distinguishes this checkout from its sibling `repo`.
  const made = makeRepo({ tmp: root, files: { 'README.md': 'x\n' } }).clone('repo ')
  const lines: string[] = []
  const config = { checks: [{ name: 'tidy', run: 'true', timeoutSeconds: 60, preflight: true }] }
  assert.equal(
    await preflight(
      made.dir,
      'HEAD',
      (t) => lines.push(t),
      async (top) => {
        assert.equal(top, made.dir)
        return config
      },
      {},
    ),
    0,
  )
  assert.match(lines.join(''), /^tidy: ok/)
  const file = join(root, 'pinned.json')
  writeFileSync(file, JSON.stringify(config))
  const pinned: string[] = []
  assert.equal(await preflight(made.dir, 'HEAD', (t) => pinned.push(t), undefined, { SYSTEM_CHECKS: file }), 0)
  assert.match(pinned.join(''), /^tidy: ok/)
})
