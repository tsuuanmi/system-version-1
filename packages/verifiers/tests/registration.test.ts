/** Failed activation must leave the next verifiers row free to use the same live services. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Context } from '@deepseek-ai/cordis'
import { Capabilities } from '@system/work'
import { memoryArtifacts } from '../../testing/support/memory.ts'
import { apply, CHECKS_V2_KIND, checksV2Schema, Config } from '../src/index.ts'

test('failed verifier registrations roll back only their own kinds and ports; corrected activation succeeds', async () => {
  const ctx = new Context()
  const { artifacts } = memoryArtifacts()
  const capabilities = new Capabilities()
  ctx.provide('artifacts', artifacts)
  ctx.provide('capabilities', capabilities)
  ctx.provide('subprocess', {} as never)
  const config = Config()
  const kind = { ...CHECKS_V2_KIND, content: checksV2Schema }
  try {
    const freeKind = artifacts.registerKind(kind)
    assert.throws(() => apply(ctx, config), TypeError)
    assert.throws(() => artifacts.registerKind(kind), TypeError, 'the conflicting owner survives')
    freeKind()
    assert.throws(() => apply(ctx, { ...config, checkWritable: ['FOO'] }), /checkWritable/)

    const freeSetup = ctx.provide('attemptSetup', async () => ({ ran: [] }))
    assert.throws(() => apply(ctx, config))
    assert.equal(capabilities.available().verifiers.size, 0)
    await freeSetup()

    apply(ctx, config)
    assert.ok(capabilities.available().verifiers.has('code.required-checks'))
    assert.equal(capabilities.routeVerifier('research.citation-check').selected?.version, '12')
    assert.equal(capabilities.routeVerifier('research.citation-check-v10').selected?.version, '1')
  } finally {
    await ctx.fiber.dispose()
  }
  assert.equal(capabilities.available().verifiers.size, 0)
})
