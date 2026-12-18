/** A repository's identity for the schedule: its canonical path, and whether a Work belongs to it. */
import { realpathSync } from 'node:fs'
import { resolve } from 'node:path'
import type { WorkRecord } from '@system/work'
import { factsOf, repositoryKey } from '@system/work/contract'

export function canonicalRepo(path: string): string {
  const abs = resolve(path)
  try {
    return realpathSync(abs)
  } catch {
    return abs
  }
}

export function sameRepository(record: WorkRecord, repository: string): boolean {
  const named = factsOf(record).item?.repository
  // Match status.items across checkouts. A Work without a repository belongs to no repository's Pass.
  return named === repository || repositoryKey(named) === repositoryKey(repository)
}
