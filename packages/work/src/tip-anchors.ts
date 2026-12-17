/**
 * The Anchor rule of ADR-0029 over `item@1` files at one commit, the one home `task.new` and `status` both call: the excerpts of `anchors[]`,
 * every `files[]` path that is not `new` present, and `entryTests`. Per call: one listing of the tree (`listTree`) says which paths exist, one
 * batch read (`readManyAt`) gives each anchored path once, however many Items name it. Nothing is kept between calls.
 */
import { listTree, readManyAt } from '@system/git'
import { itemFileAnchorProblems, type AnchorFileItem } from './anchors.ts'
import { storedConfig } from './repo-config-source.ts'
import { parseRepositoryConfig } from './repository.ts'

const REPOSITORY_FILE = '.system/repository.yaml'

/** The git reads the rule makes; a test replaces them. */
export interface TipReaders {
  listTree: (repo: string, rev: string) => Promise<{ path: string; type: string }[]>
  readManyAt: (repo: string, rev: string, paths: string[]) => Promise<(string | undefined)[]>
}

/** The problems of each file (by position) at `commit` of the repository at `top`; throws what git throws when the tip cannot be read. */
export async function anchorProblemsOfFiles(
  top: string,
  commit: string,
  items: readonly AnchorFileItem[],
  readers: TipReaders = { listTree, readManyAt },
): Promise<string[][]> {
  const blobs = new Set((await readers.listTree(top, commit)).filter((e) => e.type === 'blob').map((e) => e.path))
  const paths = [...new Set(items.flatMap((i) => i.anchors.map((a) => a.path)))]
  // ADR-0052: a repository with a row in the store takes its entryTests from it and has its file ignored (N-1: the file is read otherwise, release N+1 removes that)
  const stored = await storedConfig(top)
  const all = stored || paths.includes(REPOSITORY_FILE) ? paths : [...paths, REPOSITORY_FILE]
  const read = await readers.readManyAt(top, commit, all)
  const texts = new Map(all.map((path, i) => [path, read[i]]))
  let entryTests: string[] = stored?.config.entryTests ?? []
  const entryText = stored ? undefined : texts.get(REPOSITORY_FILE)
  try {
    entryTests = entryText === undefined ? entryTests : parseRepositoryConfig(entryText).entryTests
  } catch {
    // a file this release cannot read turns rule 4 off; the repository's own config read has already refused an invalid one
  }
  // an anchored path is read as its text; a `files[]` path as '' when the tree holds it
  const reader = (path: string) => (paths.includes(path) ? texts.get(path) : blobs.has(path) ? '' : undefined)
  return items.map((item) => itemFileAnchorProblems(item, reader, entryTests))
}
