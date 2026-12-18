import { Command } from 'commander'
import { CONTENT_ID_RE } from '@system/artifacts/contract'

/** The `system` program, with no command yet: the thin client's here, the process that boots DSH's in this package's `bin.ts`. */
export const newProgram = () => new Command('system').description('System: a durable work control plane for replaceable AI Workers')

/** Only an omitted --base requests an update without a version check. */
export function versionBase(base?: string) {
  if (base === undefined) return {}
  if (!CONTENT_ID_RE.test(base)) throw new Error('--base requires an Artifact ID')
  return { base }
}
