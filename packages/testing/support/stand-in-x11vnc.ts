/**
 * A stand-in `x11vnc` for a test that only needs the Machine probe (machine.ts) to pass: the probe asks that `x11vnc` be on the
 * remote PATH, and the ssh stand-in (fake-ssh.mjs) runs the probe against this computer's own PATH, which a CI runner may not have it on.
 * The test chooses it: `standInX11vncDir` returns a directory to put on PATH, or undefined when a real `x11vnc` is already there.
 * A test that really runs x11vnc skips on `hasX11vnc` instead.
 */
import { accessSync, chmodSync, constants, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, join } from 'node:path'

/** Whether a real `x11vnc` is an executable on the PATH of this process. */
export function hasX11vnc(path = process.env.PATH ?? ''): boolean {
  for (const dir of path.split(delimiter)) {
    if (!dir) continue
    try {
      accessSync(join(dir, 'x11vnc'), constants.X_OK)
      return true
    } catch {
      continue
    }
  }
  return false
}

/** A new directory that holds an executable `x11vnc` that does nothing, or undefined when the real one is on PATH. */
export function standInX11vncDir(): string | undefined {
  if (hasX11vnc()) return undefined
  const dir = mkdtempSync(join(tmpdir(), 'system-x11vnc-'))
  writeFileSync(join(dir, 'x11vnc'), '#!/bin/sh\nexit 0\n')
  chmodSync(join(dir, 'x11vnc'), 0o755)
  return dir
}
