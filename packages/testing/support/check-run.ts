/** The `check-run` Artifact kinds and their schemas, as `@system/verifiers` records them, for a test of a lower package that reads a stored check run (Attempt's failure files) without importing the verifiers itself. */
export { CHECK_OUTPUT_KIND, CHECK_RUN_KIND, CHECK_RUN_V2_KIND, checkRunSchema, checkRunV2Schema } from '../../verifiers/src/checks.ts'

/** The text of one output of a stored `check-run@2` (its `check-output@1` blob); '' when the run has none. */
export async function checkOutput(
  artifacts: { get(id: string): { state: string; envelope?: { content?: unknown } }; readBytes(id: string): Promise<Uint8Array> },
  runId: string,
  stream: 'stdout' | 'stderr',
): Promise<string> {
  const read = artifacts.get(runId)
  const id = read.state === 'stored' ? (read.envelope?.content as Record<string, string | undefined>)[stream] : undefined
  return id === undefined ? '' : Buffer.from(await artifacts.readBytes(id)).toString('utf8')
}
