/**
 * A repository's config on a test Host (ADR-0052): `system repo config set` stores the YAML as the repository's `repo-config@1` and the operator's
 * `system approve --config` (a human at a terminal) approves it, so no `.system/` file is committed into the scratch repository.
 */
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

interface Run {
  run(args: string[], options?: { terminal?: boolean; input?: string }): { status: number | null; stdout: string; stderr: string }
}

/** Store and approve `yaml` (the keys of a checks file and of a repository settings file) as the config of the repository at `dir`; return the approved Artifact ID. */
export function storeHostConfig(cli: Run, dir: string, yaml: string): string {
  const scratch = mkdtempSync(join(tmpdir(), 'host-config-'))
  try {
    const file = join(scratch, 'config.yaml')
    writeFileSync(file, yaml)
    const set = cli.run(['repo', 'config', 'set', dir, file])
    assert.equal(set.status, 0, set.stdout + set.stderr)
    const id = /artifact (sha256:[0-9a-f]+)/.exec(cli.run(['repo', 'config', 'show', dir]).stderr)![1]!
    const approved = cli.run(['approve', '--config', dir], { terminal: true, input: `${id.slice('sha256:'.length, 'sha256:'.length + 7)}\n` })
    assert.equal(approved.status, 0, approved.stdout + approved.stderr)
    return id
  } finally {
    rmSync(scratch, { recursive: true, force: true })
  }
}
