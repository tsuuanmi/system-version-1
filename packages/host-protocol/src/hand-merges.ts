/**
 * meas-2: merges no Work made. The first-parent merges of the repository's integration branch and Batch branches in a report's range
 * whose commit no Work recorded (`factsOf`'s `mergeCommit`) are a person's: each assists every distinct Item its commits name (`<item>: ...`
 * at the start of a subject on the merged side, leaving out commits a recorded Work merge brought in). A merge naming no Item is left out.
 */
import { git } from '@system/git'
import { ITEM_ID, localRef, remoteRef, repoRef } from '@system/work/contract'

interface HandMerge {
  repository: string
  item: string
  commit: string
  at: string
}

const SUBJECT_ITEM = /^([a-z][a-z0-9-]*-[0-9]+):/

async function refs(repository: string): Promise<string[]> {
  const { top, config } = await repoRef(repository)
  const { integrationBranch, batchPrefix } = config
  const out = await git(top, [
    'for-each-ref',
    '--format=%(refname)',
    localRef(integrationBranch),
    remoteRef(config, integrationBranch),
    localRef(batchPrefix),
    remoteRef(config, batchPrefix),
  ])
  const names = out
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
  // Prefer the remote ref of a branch when both exist: it is the published one.
  return names.filter((n) => !n.startsWith(localRef('')) || !names.includes(remoteRef(config, n.slice(localRef('').length))))
}

/** The hand merges of `repositories` at or after `since` and before `until`, those whose commit is not in `recorded` (full hashes). */
export async function handMerges(
  repositories: readonly string[],
  since: string,
  until: string | undefined,
  recorded: ReadonlySet<string>,
): Promise<HandMerge[]> {
  const found: HandMerge[] = []
  for (const repository of repositories) {
    try {
      const seen = new Set<string>()
      for (const ref of await refs(repository)) {
        const log = await git(repository, ['log', '--merges', '--first-parent', '--format=%H%x1f%cI%x1f%P%x1e', ref])
        for (const entry of log.split('\x1e')) {
          const [commit, time, parents] = entry.trim().split('\x1f')
          const [first, ...merged] = parents?.split(/\s+/) ?? []
          if (!commit || !time || !first || !merged.length || seen.has(commit)) continue
          seen.add(commit)
          const at = new Date(time).toISOString()
          if (at < new Date(since).toISOString() || (until !== undefined && at >= new Date(until).toISOString()) || recorded.has(commit)) continue
          // Commits a recorded Work merge brought in (a caller's sync merge of dev carries them) are not a person's.
          const range = [...merged, `^${first}`]
          const brought = (await git(repository, ['log', '--format=%H', ...range])).split('\n').filter((h) => h && recorded.has(h))
          const subjects = (await git(repository, ['log', '--format=%s', ...range, ...brought.map((h) => `^${h}`)])).split('\n')
          const items = new Set(subjects.map((s) => SUBJECT_ITEM.exec(s)?.[1]))
          for (const item of items) {
            if (item && ITEM_ID.test(item)) found.push({ repository, item, commit, at })
          }
        }
      }
    } catch {
      /* not a repository: no merges known */
    }
  }
  return found
}
