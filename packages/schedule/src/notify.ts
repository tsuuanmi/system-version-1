/** The notifier: one line to `SYSTEM_SCHEDULE_NOTIFY_URL` and `SYSTEM_SCHEDULE_NOTIFY_COMMAND`, each failing on stderr only. */
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { CLOCKS } from '@system/work/contract'
import type { ItemsIo } from './io.ts'
import { singleLine } from './report.ts'

const runCommand = promisify(execFile)

export async function notifyPass(message: string, io: ItemsIo): Promise<void> {
  // Linux abstract socket names start with NUL. Show that byte without putting it in a process argument.
  const line = singleLine(message).replaceAll('\0', '\\0')
  const url = process.env.SYSTEM_SCHEDULE_NOTIFY_URL
  if (url) {
    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'content-type': 'text/plain; charset=utf-8' },
        body: line,
        signal: AbortSignal.timeout(CLOCKS.notifyBackstopMs),
      })
      if (!response.ok) {
        io.err(`notifier URL failed: HTTP ${response.status} ${response.statusText}\n`)
      }
    } catch (error) {
      io.err(`notifier URL failed: ${(error as Error).message}\n`)
    }
  }
  const command = process.env.SYSTEM_SCHEDULE_NOTIFY_COMMAND
  if (command) {
    try {
      await runCommand('sh', ['-c', command, '--', line], { timeout: CLOCKS.notifyBackstopMs })
    } catch (error) {
      const failure = error as Error & { stderr?: string }
      io.err(`notifier command failed: ${failure.stderr?.trim() || failure.message}\n`)
    }
  }
}
