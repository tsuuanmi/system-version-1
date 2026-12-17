/**
 * The checks a Work's checks step skips (ct-2, ADR-0014): those of the repository's config (its approved version in the Host's store, ADR-0052) whose `on:` lacks `pull_request`.
 * `work report` counts a failed release verdict on one of them as a late-caught defect.
 */
import { storedConfig } from '@system/work/contract'

export async function lateChecks(repositories: readonly string[]): Promise<Set<string>> {
  const names = new Set<string>()
  for (const repository of repositories) {
    // A report count, best effort: a repository with no row, or that git cannot read, adds no late checks rather than failing `work report`.
    const stored = await storedConfig(repository).catch(() => undefined)
    for (const c of stored?.approved?.config.checks ?? []) if (c.on && !c.on.includes('pull_request')) names.add(c.name)
  }
  return names
}
