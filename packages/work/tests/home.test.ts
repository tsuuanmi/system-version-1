import assert from 'node:assert/strict'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'
import { test } from 'node:test'
import { resolveDshHome } from '@deepseek-ai/dsh-home-paths'
import { dshHomeFromEnv, installDir } from '../src/home.ts'

test('the DSH home is DSH_HOME, and ~/.dsh when it is unset or empty', () => {
  assert.equal(dshHomeFromEnv({ DSH_HOME: '/data/dsh' }), '/data/dsh')
  assert.equal(dshHomeFromEnv({}), join(homedir(), '.dsh'))
  assert.equal(dshHomeFromEnv({ DSH_HOME: '' }), join(homedir(), '.dsh'))
})

test("the DSH home resolves as the Host's launcher resolves it (dsh-home-paths resolveDshHome): ~ expanded, relative made absolute, blank unset", () => {
  assert.equal(dshHomeFromEnv({ DSH_HOME: '~/x' }), join(homedir(), 'x'))
  assert.equal(dshHomeFromEnv({ DSH_HOME: 'rel/x' }), resolve('rel/x'))
  assert.equal(dshHomeFromEnv({ DSH_HOME: '   ' }), join(homedir(), '.dsh'))
  assert.equal(dshHomeFromEnv({ DSH_HOME: '/data/dsh/' }), '/data/dsh')
  // DSH's own resolver is the oracle: every case gives the path the Host's launcher would.
  for (const DSH_HOME of [undefined, '', '   ', '~', '~/x', 'rel/x', '/data/dsh', '/data/dsh/', '/a/../b']) {
    assert.equal(dshHomeFromEnv({ DSH_HOME }), resolveDshHome(undefined, { DSH_HOME }), String(DSH_HOME))
  }
})

test('the install directory is SYSTEM_INSTALL, and ~/.system when it is unset or empty', () => {
  assert.equal(installDir({ SYSTEM_INSTALL: '/opt/system' }), '/opt/system')
  assert.equal(installDir({}), join(homedir(), '.system'))
  assert.equal(installDir({ SYSTEM_INSTALL: '' }), join(homedir(), '.system'))
})

test('both default to the process environment', () => {
  assert.equal(dshHomeFromEnv(), dshHomeFromEnv(process.env))
  assert.equal(installDir(), installDir(process.env))
})
