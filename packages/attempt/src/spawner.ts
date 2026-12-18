/** The DSH subprocess service as the Spawner the agents use, and the lazy `--version` ask. */
import type { SubprocessRuntime } from '@deepseek-ai/dsh-subprocess'
import { CLOCKS } from '@system/work/contract'
import { recordingPid, type Spawner } from './process.ts'

const MAX_CAPTURE_BYTES = 64 * 1024 * 1024
const MAX_STDERR_BYTES = 64 * 1024
export const CAPTURE_CUT_MARKER = '[… truncated at 64 MiB spawner capture limit …]'

const STDERR_CUT_MARKER = '[… truncated at 64 KiB spawner capture limit …]'

function rendered(read: { text: string; lossy: boolean } | undefined, marker: string): string {
  if (!read) return ''
  if (!read.lossy) return read.text
  const sep = read.text.length > 0 && !read.text.endsWith('\n') ? '\n' : ''
  return `${read.text}${sep}${marker}\n`
}

/** A `Spawner` over the DSH subprocess service, which owns each process range. */
export function subprocessSpawner(subprocess: SubprocessRuntime): Spawner {
  return {
    spawn(spec) {
      const handle = subprocess.spawn({
        argv: recordingPid(spec),
        cwd: spec.cwd,
        env: spec.env,
        signal: spec.signal,
        graceMs: spec.graceMs,
        stdio: { stdin: 'ignore', stdout: { maxBytes: MAX_CAPTURE_BYTES }, stderr: { maxBytes: MAX_STDERR_BYTES } },
      })
      return {
        // The agent's exit ends the attempt. Its range gets a bounded time to empty (and its output to arrive); what a leaked
        // process (an Xvfb of its own tests) still holds after that is terminated, never waited for: 33 min on 2026-11-07.
        done: handle.done.then(async (outcome) => {
          const drained = await handle.waitForExit(AbortSignal.timeout(spec.drainMs ?? CLOCKS.drainMs)).catch(() => false)
          if (!drained) handle.terminate()
          return { exitCode: outcome.exitCode, signal: outcome.signal }
        }),
        stdout: () => rendered(handle.collected.stdout?.readFrom(0), CAPTURE_CUT_MARKER),
        stderr: () => rendered(handle.collected.stderr?.readFrom(0), STDERR_CUT_MARKER),
      }
    },
  }
}

/** `<command> --version`, asked lazily until the first successful, intact reading. */
export function lazyVersion(subprocess: SubprocessRuntime, command: string): () => Promise<string> {
  let asked: Promise<string> | undefined
  return () => {
    // A probe that read nothing is not kept: the next call asks again.
    const probe = (asked ??= (async () => {
      try {
        const handle = subprocess.spawn({
          argv: [command, '--version'],
          cwd: process.cwd(),
          graceMs: CLOCKS.versionProbeGraceMs,
          stdio: { stdin: 'ignore', stdout: { maxBytes: 4096 }, stderr: { maxBytes: 4096 } },
        })
        if ((await handle.done).exitCode !== 0) return ''
        const read = handle.collected.stdout?.readFrom(0)
        // A lossy read contains only the tail, not the first line we record.
        return !read || read.lossy ? '' : (read.text.trim().split('\n')[0] ?? '')
      } catch {
        // A managed Chrome that is not installed yet has no version to report.
        return ''
      }
    })())
    void probe.then((text) => {
      if (text === '' && asked === probe) asked = undefined
    })
    return probe
  }
}
