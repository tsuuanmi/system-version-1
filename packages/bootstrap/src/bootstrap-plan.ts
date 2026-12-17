/**
 * `system bootstrap plan --repo <path>` (Item bs-3): everything a human needs to make a repository ready for System, printed.
 * It writes no file and creates no branch or commit: the draft and the commands are text. It reuses `bootstrapCheck` (bs-2)
 * and `scripts/bootstrap_docs.py --plan` (bs-1, of the running release) and runs nothing else of the target.
 */
import { execFile } from 'node:child_process'
import { readFileSync, readdirSync } from 'node:fs'
import { basename, dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { toplevel } from '@system/git'
import { draftChecks, settingsOf, storedConfig, type DraftChecks, type RepoConfigFile } from '@system/work/contract'
import { bootstrapCheck, formatBootstrap } from './bootstrap.ts'

/** The System checkout or release this file runs from (`packages/bootstrap/{src,lib}`). */
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')

interface BootstrapPlan extends DraftChecks {
  text: string
}

const shell = (s: string): string => (/^[\w@%+=:,./-]+$/.test(s) ? s : `'${s.replace(/'/g, `'\\''`)}'`)

export async function bootstrapPlan(path: string, readConfig?: (top: string) => Promise<RepoConfigFile | undefined>): Promise<BootstrapPlan> {
  const top = await toplevel(path)
  const files = await promisify(execFile)('python3', [join(ROOT, 'scripts', 'bootstrap_docs.py'), '--out', top, '--name', basename(top), '--plan'], {
    maxBuffer: 1 << 20,
  }).then(
    (r) => r.stdout,
    (e: Error) => `could not run bootstrap_docs.py --plan: ${e.message}\n`,
  )
  // The thin CLI supplies the Host lookup. Keep the check lines and commands on one snapshot.
  const stored = readConfig ? await readConfig(top) : (await storedConfig(top))?.config
  const results = formatBootstrap(await bootstrapCheck(top, { stored: async () => stored }))

  const dir = join(top, '.github', 'workflows')
  const workflows = []
  const unreadable: string[] = []
  try {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const { name } = entry
      if ((!entry.isFile() && !entry.isSymbolicLink()) || !/\.ya?ml$/.test(name)) continue
      try {
        workflows.push({ name, text: readFileSync(join(dir, name), 'utf8') })
      } catch (error) {
        unreadable.push(`not translated: ${name}: ${(error as Error).message}`)
      }
    }
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
  }
  const draft = draftChecks(workflows)
  draft.notTranslated.push(...unreadable.sort())

  const repo = shell(top)
  // The names come from the repository's config in the Host's store (the defaults dev, main and origin when it has none or no Host answers).
  const { integrationBranch, releaseBranch, remote } = settingsOf(stored ?? {})
  const [integration, release] = [shell(integrationBranch), shell(releaseBranch)]
  const draftText = draft.draft ?? `(no draft: ${draft.note ?? 'nothing to translate'})\n`
  const skipped = [...draft.setup, ...draft.notTranslated].map((l) => l + '\n').join('')
  const commands =
    [
      `# 1. Create ${integrationBranch} from ${releaseBranch} (ask the owner first; skip if ${integrationBranch} already exists):`,
      `git -C ${repo} branch ${integration} ${release}`,
      `git -C ${repo} switch ${integration}`,
      '# 2. Push:',
      `git -C ${repo} push -u ${shell(remote)} ${integration}`,
      ...(stored
        ? ['# 3. Review the existing repository config:', `system repo config show ${repo}`]
        : [
            "# 3. Review the draft above and store it as the repository's config in the Host's store (it drafts again, shows it and stores it on your confirmation), then approve it at a terminal:",
            `system repo add ${repo}`,
            `system approve --config ${repo}`,
          ]),
      '# 4. Create each Item with the MCP tool item_new; the Host stores it at once and nothing is committed (its Anchors are checked at the pushed tip):',
      '# 5. Check the result:',
      `system bootstrap check --repo ${repo}`,
    ].join('\n') + '\n'
  const text = `== files ==\n${files}\n== checks ==\n${results}\n== draft checks ==\n${draftText}${skipped}\n== commands ==\n${commands}`
  return { ...draft, text }
}
