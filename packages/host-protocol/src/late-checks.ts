import { checksFileSchema, contentIdSchema, REPO_CHECKS_RELEASE, repositoryKey, z } from '@system/work/contract'
import type { Services } from './operations.ts'

// The fields shared by checks@1 and checks@2. A missing, unreadable or unrelated pin is not evidence of a late check.
const releasePin = z.object({
  state: z.literal('stored'),
  envelope: z.object({
    kind: z.literal('checks'),
    schemaVersion: z.literal([1, 2]),
    content: z.object({ name: z.literal(REPO_CHECKS_RELEASE), source: z.object({ repository: z.string() }), checks: checksFileSchema.shape.checks }),
  }),
})

/** ct-2 (ADR-0014): use the failed verdict's own policy, not today's config or another repository's same-named check. */
export function isLateCheck(services: Pick<Services, 'artifact'>, criteria: string, check: string, repository?: string): boolean {
  if (!contentIdSchema.safeParse(criteria).success) return false
  const pin = releasePin.safeParse(services.artifact(criteria))
  if (!pin.success) return false
  const { source, checks } = pin.data.envelope.content
  if (repository !== undefined && repositoryKey(repository) !== repositoryKey(source.repository)) return false
  return checks.some((c) => c.name === check && c.on?.includes('release') && !c.on.includes('pull_request'))
}
