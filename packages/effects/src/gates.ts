/**
 * Gate paths (Item gate-1, RES-0057 section 3.5): a change touching one is held for the Operator's Approval of that commit after
 * its checks pass. The list is configuration: the `gates:` of the `repo-config@1` version the Work's checks were pinned from (ADR-0052 decision 4), so a list the Work itself changes does not apply to it.
 */
import { matchesGlob } from 'node:path'
import type { Artifacts } from '@system/artifacts/contract'

/**
 * The gates of the config version a Work's pinned criteria (`checks@2`) name, or undefined when none is pinned from a version (no criteria).
 * A version that cannot be read, and a `checks@1` (pinned from a file at a commit before ADR-0052; its gates are no longer read), are unreadable: the caller fails closed.
 */
export function pinnedGates(artifacts: Artifacts, criteria: readonly string[]): string[] | 'unreadable' | undefined {
  for (const id of criteria) {
    const source = artifacts.content<{ source?: { config?: string; path?: string } }>(id, 'checks')?.source
    if (source?.path) return 'unreadable'
    if (!source?.config) continue
    return artifacts.content<{ gates?: string[] }>(source.config, 'repo-config')?.gates ?? (artifacts.content(source.config, 'repo-config') ? [] : 'unreadable')
  }
  return undefined
}

/** Of `files` (relative to the repository), those a gate glob selects. */
export function gatedFiles(files: readonly string[], gates: readonly string[]): string[] {
  return files.filter((file) =>
    gates.reduce((in_, glob) => (glob.startsWith('!') ? (matchesGlob(file, glob.slice(1)) ? false : in_) : matchesGlob(file, glob) ? true : in_), false),
  )
}
