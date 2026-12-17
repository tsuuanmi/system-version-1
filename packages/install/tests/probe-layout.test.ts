import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, test } from 'node:test'
import { loadHostApi } from '../src/update-command.ts'

const base = mkdtempSync(join(tmpdir(), 'probe-layout-'))
after(() => rmSync(base, { recursive: true, force: true }))

/** A release's host lib as a release lays it: `index.js` plus the module that names the socket (`socket.js`). */
function release(name: string): string {
  const lib = join(base, name, 'packages', 'host-protocol', 'lib')
  mkdirSync(lib, { recursive: true })
  writeFileSync(join(lib, 'index.js'), "export const VERSION = 'code-x'\nexport const connectHello = async () => ({ close() {} })\n")
  writeFileSync(join(lib, 'socket.js'), "export const socketPath = (home) => home + '/socket.js'\n")
  return join(base, name)
}

test('a release laid with socket.js answers the probe by it', async () => {
  const api = await loadHostApi(release('new'))
  assert.equal(api.socketPath('/h'), '/h/socket.js')
  assert.equal(api.VERSION, 'code-x')
})

test('a release with no socket module is an error, not a silent false', async () => {
  const lib = join(base, 'none', 'packages', 'host-protocol', 'lib')
  mkdirSync(lib, { recursive: true })
  writeFileSync(join(lib, 'index.js'), 'export const VERSION = 1\n')
  await assert.rejects(loadHostApi(join(base, 'none')))
})
