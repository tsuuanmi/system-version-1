/**
 * The identity of a repository, shared by all its checkouts (worktrees and clones): the URL of its remote, else its git common
 * directory. The one function by which two repository paths are matched (Item itemrepo): a Work records the path it was submitted
 * from, and the Items it carries are matched by this identity, so every checkout of a repository sees one state. A recorded path
 * that is gone or is not a repository has no identity and matches only itself (a stored record stays readable).
 */
import { existsSync, realpathSync } from 'node:fs'
import { resolve as resolvePath } from 'node:path'
import { gitSync, readAtSync } from '@system/git'
import { REPOSITORY_FILE, parseRepositoryConfig } from './repository.ts'
import { DEFAULTS } from './branch-names.ts'

/** The identity of the repository whose top directory is `top`, with `remote` as the remote to read the URL of. */
export function identityOf(top: string, remote: string): string {
  try {
    const url = gitSync(top, ['config', '--get', `remote.${remote}.url`]).trim()
    if (url) return url
  } catch {
    // no such remote: the common directory identifies the repository
  }
  return realpathSync(resolvePath(top, gitSync(top, ['rev-parse', '--git-common-dir']).trim()))
}

const known = new Map<string, string>()

/**
 * The key two repository paths match by: the identity of the repository at `path` (its remote per `.system/repository.yaml` at HEAD), or the
 * path itself when it does not exist or is not a repository. Remembered per process for a path that was a repository.
 */
export function repositoryKey(path: string | undefined): string {
  if (path === undefined) return ''
  const cached = known.get(path)
  if (cached !== undefined) return cached
  if (!existsSync(path)) return `path:${path}`
  try {
    const text = readAtSync(path, 'HEAD', REPOSITORY_FILE)
    const key = `id:${identityOf(path, text === undefined ? DEFAULTS.remote : parseRepositoryConfig(text).remote)}`
    known.set(path, key)
    return key
  } catch {
    return `path:${path}`
  }
}

/** Whether two recorded repository paths (or both absent) are the same repository. */
export const sameRepository = (a: string | undefined, b: string | undefined): boolean => a === b || repositoryKey(a) === repositoryKey(b)
