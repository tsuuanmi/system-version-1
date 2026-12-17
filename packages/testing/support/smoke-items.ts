/**
 * ADR-0049 N+1: a smoke test that builds Items as files in a scratch repository commits them, migrates the repository as the operator does
 * (`cli.migrate`) and, for a Pass, confirms the current version of each Item (`artifact.confirm`, ADR-0049 decision 6c), which a Pass waits for.
 */
import { hostClient, openCurrent } from '@system/host-protocol/client'
import type { SystemCli } from './cli.ts'
import { gitIn } from './repo.ts'

/** Commit everything in `dir`, migrate it into the Host's store, and confirm each Item's current version when `confirm` is not false. */
export async function commitAndMigrate(cli: SystemCli, dir: string, options: { confirm?: boolean } = {}): Promise<void> {
  gitIn(dir, ['add', '.'])
  gitIn(dir, ['commit', '--quiet', '-m', 'init'])
  cli.migrate(dir)
  if (options.confirm !== false) await confirmItems(cli, dir)
}

/** `artifact.confirm` of the current version of every Item of `dir`, so that a Pass takes them. */
export async function confirmItems(cli: SystemCli, dir: string): Promise<void> {
  const host = hostClient({ open: (who, opts) => openCurrent(cli.home, who, opts), err: () => undefined })
  const status = await host.call('status.items', { repository: dir })
  for (const item of status.items) {
    const shown = await host.call('items.show', { repository: dir, item: item.id })
    await host.call('artifact.confirm', { subject: shown.artifact as string, note: 'a fixture Item' })
  }
}
