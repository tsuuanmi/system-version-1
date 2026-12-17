/**
 * Gate paths (Item gate-1, RES-0057 section 3.5): a change touching one is held for the Operator's Approval of that commit after
 * its checks pass. The list is configuration: the `gates:` of the `repo-config@1` version the Work's checks were pinned from (ADR-0052 decision 4), or for a repository
 * with no row (N-1, release N+1 removes it) the `gates:` list of `.system/checks.yaml`, read from the base commit (like the checks), so a list the Work itself changes does not apply to it.
 */
import { matchesGlob } from 'node:path'
import type { Artifacts } from '@system/artifacts/contract'
import { parseChecksFile } from '@system/work/contract'

/**
 * The gates of the config version a Work's pinned criteria (`checks@2`) name, or undefined when none is pinned from the store (`checks@1`, from a file).
 * A version that cannot be read is unreadable: the caller fails closed.
 */
export function pinnedGates(artifacts: Artifacts, criteria: readonly string[]): string[] | 'unreadable' | undefined {
  for (const id of criteria) {
    const source = artifacts.content<{ source?: { config?: string } }>(id, 'checks')?.source
    if (!source?.config) continue
    return artifacts.content<{ gates?: string[] }>(source.config, 'repo-config')?.gates ?? (artifacts.content(source.config, 'repo-config') ? [] : 'unreadable')
  }
  return undefined
}

/**
 * The `gates:` globs of a `.system/checks.yaml` text (`!` excludes, the last pattern matching a file decides, as `paths` of a check):
 * empty when the file has none; undefined when the text is not a checks file the format's parser accepts, so a caller that gates
 * a merge holds it (fail closed) rather than reading "no gates".
 */
export function gatesOf(text: string): string[] | undefined {
  try {
    const parsed = parseChecksFile(text)
    return 'problem' in parsed ? undefined : (parsed.gates ?? [])
  } catch {
    return undefined
  }
}

/** Of `files` (relative to the repository), those a gate glob selects. */
export function gatedFiles(files: readonly string[], gates: readonly string[]): string[] {
  return files.filter((file) =>
    gates.reduce((in_, glob) => (glob.startsWith('!') ? (matchesGlob(file, glob.slice(1)) ? false : in_) : matchesGlob(file, glob) ? true : in_), false),
  )
}
