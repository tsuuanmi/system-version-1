/**
 * The Cordis services System reads are typed on `Context` (RES-0060 B-b): `ctx.get` returns the declared service, never `any`.
 * Checked by `tsc` (the typecheck covers tests): each `@ts-expect-error` fails the typecheck if its `get` falls back to `any`.
 */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Context } from '@deepseek-ai/cordis'
import type { SubprocessRuntime } from '@deepseek-ai/dsh-subprocess'
import type { AttemptSetupHook } from '../src/lifecycle.ts'

export const typed = (ctx: Context) => {
  const hook: AttemptSetupHook | undefined = ctx.get('attemptSetup')
  // @ts-expect-error attemptSetup is the hook, not a number
  const notHook: number | undefined = ctx.get('attemptSetup')
  const subprocess: SubprocessRuntime | undefined = ctx.get('subprocess')
  // @ts-expect-error subprocess is the runtime, not a number
  const notSubprocess: number | undefined = ctx.get('subprocess')
  return [hook, notHook, subprocess, notSubprocess]
}

test('the Context declarations are type-level only: nothing runs', () => {
  assert.equal(typeof typed, 'function')
})
