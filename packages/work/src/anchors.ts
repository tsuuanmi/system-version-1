/**
 * The Anchor rule of ADR-0029 decision 2, pure functions over an `item@1` file (Item anchor-1). No imports, so the `items` check
 * runs it before an install. An Anchor is a `path` and an `excerpt` that must hold in the file.
 */

/** The part of an `item@1` file `itemFileAnchorProblems` reads. */
export interface AnchorFileItem {
  anchors: readonly { path: string; excerpt: string }[]
  files: readonly { path: string; new?: boolean | undefined }[]
  tests?: readonly { path: string }[]
  entryNone?: string | undefined
  workflow?: string | undefined
}

const normalise = (text: string): string => text.replace(/\s+/g, ' ').trim()

export function checkAnchors(anchors: readonly { path: string; excerpt: string }[], read: (path: string) => string | undefined, emptyReason: string): string[] {
  const problems: string[] = []
  if (!anchors.length) problems.push(emptyReason)
  for (const { path, excerpt } of anchors) {
    const text = read(path)
    if (text === undefined) problems.push(`Anchor \`${path}\` is missing`)
    else if (!normalise(excerpt)) problems.push(`Anchor \`${path}\` has an empty excerpt (quote the text that must be there)`)
    else if (!normalise(text).includes(normalise(excerpt))) problems.push(`Anchor \`${path}\` does not hold "${excerpt}"`)
  }
  return problems
}

function checkEntryTests(
  named: readonly string[],
  workflow: string | undefined,
  entryTests: readonly string[],
  hasEntryNone: boolean,
  noneHint: string,
  problems: string[],
): void {
  if (!entryTests.length || (workflow !== undefined && workflow !== 'develop')) return
  const source = named.some((p) => !p.endsWith('/') && !/\.md$/i.test(p))
  const dirs = entryTests.map((d) => (d.endsWith('/') ? d : `${d}/`))
  if (source && !named.some((p) => dirs.some((d) => p.startsWith(d))) && !hasEntryNone)
    problems.push(`names a source file but no test under ${dirs.join(' or ')} (${noneHint})`)
}

/** The Anchor rule for an `item@1` file: its `anchors[]`, its `files[]` that are not `new`, and `entryTests` when applicable. */
export function itemFileAnchorProblems(item: AnchorFileItem, read: (path: string) => string | undefined, entryTests: readonly string[]): string[] {
  const problems = checkAnchors(item.anchors, read, 'no Anchor (anchors[] is empty)')
  for (const file of item.files) {
    if (!file.new && read(file.path) === undefined && !file.path.endsWith('/'))
      problems.push(`path \`${file.path}\` is missing (mark it new: true for a file to create)`)
  }
  const named = [...item.anchors.map((a) => a.path), ...item.files.map((f) => f.path), ...(item.tests?.map((t) => t.path) ?? [])]
  checkEntryTests(named, item.workflow, entryTests, item.entryNone !== undefined, 'name one, or set entryNone', problems)
  return problems
}

const underDirs = (path: string, entryTests: readonly string[]): boolean =>
  !path.endsWith('/') && entryTests.some((d) => path.startsWith(d.endsWith('/') ? d : `${d}/`))

/** donetest-1: the test files an Item's `doneWhen` names under `entryTests`: the `test` path of each `doneWhen` entry under `entryTests`; none when it says `entryNone`. */
export function doneWhenFileTests(
  item: { doneWhen: readonly { test?: { path: string } | undefined }[]; entryNone?: string | undefined },
  entryTests: readonly string[],
): string[] {
  if (item.entryNone !== undefined) return []
  return [...new Set(item.doneWhen.flatMap((d) => (d.test && underDirs(d.test.path, entryTests) ? [d.test.path] : [])))]
}
