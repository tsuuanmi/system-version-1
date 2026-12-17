/**
 * `system repo import|add|config` and `system approve --config` (ADR-0052, Item i-230): a repository's checks and settings in the Host's store as `repo-config@1`.
 * Only the Host stores them; a command here asks, and an approval is typed by a human at a terminal.
 */
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { parse as parseYaml, stringify } from 'yaml'
import type { HostClient } from '@system/host-protocol/client'
import type { CliIo, Extension } from './cli.ts'
import { versionBase } from './program.ts'

/** What the operator types to approve a version: the first 7 hex digits of its Artifact ID. */
const codeOf = (artifact: string): string => artifact.replace(/^sha256:/, '').slice(0, 7)

/** `system approve --config <repository>`: show the version that waits and, after the typed confirmation, approve exactly that one. */
export async function approveConfig(host: HostClient, io: CliIo, repository: string): Promise<number> {
  const repo = resolve(repository)
  const shown = await host.call('repo.config.show', { repository: repo })
  if (!shown.pending) {
    io.out(`${shown.repository}: the current config ${shown.artifact} is approved already\n`)
    return 0
  }
  io.out(`${shown.repository}: config ${shown.artifact} waits for approval (approved so far: ${shown.approved ?? 'none'})\n${stringify(shown.config)}`)
  const code = codeOf(shown.artifact)
  await io.confirmHuman(`To approve the checks, gates and afterInstall of this config, type its short code and press Enter, exactly: ${code}\n> `, code)
  const done = await host.call('repo.config.approve', { repository: repo, artifact: shown.artifact })
  io.out(`approved ${done.artifact} for ${done.repository}\n`)
  return 0
}

export const repoCommand: Extension = ({ program, host, io, select }) => {
  const repo = program.command('repo').description("a repository's checks and settings in the Host's store (ADR-0052)")
  repo
    .command('import <path>')
    .description(
      "store the repository's .system/repository.yaml and .system/checks.yaml at the fetched integration tip as its first repo-config@1 version, approved by you. Operator socket",
    )
    .action((path: string) => {
      select(async () => {
        const done = await host.call('repo.import', { repository: resolve(path) })
        io.out(
          done.already
            ? `${done.repository}: already imported (${done.artifact}); nothing changed\n`
            : `${done.repository}: imported ${done.artifact} from ${done.commit.slice(0, 12)}\n`,
        )
        return 0
      })
    })
  repo
    .command('add <path>')
    .description("draft the repository's config from its CI workflows, print it and, on a typed confirmation at a terminal, store it as its first version")
    .action((path: string) => {
      select(async () => {
        const drafted = await host.call('repo.add', { repository: resolve(path) })
        for (const note of drafted.notes) io.err(`${note}\n`)
        if (drafted.exists) throw new Error(`${drafted.repository} has a config in the store already (system repo config show, system repo config set)`)
        if (drafted.draft === undefined || drafted.config === undefined)
          throw new Error(`no draft for ${drafted.repository}: write the config as YAML and store it with system repo config set`)
        io.out(drafted.draft)
        await io.confirmHuman(`To store this as the config of ${drafted.repository}, type add and press Enter, exactly: add\n> `, 'add')
        const set = await host.call('repo.config.set', { repository: drafted.repository, config: drafted.config as never })
        await host.call('repo.config.approve', { repository: drafted.repository, artifact: set.artifact })
        io.out(`${drafted.repository}: added ${set.artifact}\n`)
        return 0
      })
    })
  const config = repo.command('config').description("a repository's stored config")
  config
    .command('show <path>')
    .description('print the current config as YAML; stderr names its Artifact (give it to `config set --base`) and whether it waits for approval')
    .option('--approved', 'print the approved version (its checks, gates and afterInstall are what runs) instead of the current one')
    .action((path: string, options: { approved?: boolean }) => {
      select(async () => {
        const shown = await host.call('repo.config.show', { repository: resolve(path) })
        if (options.approved) {
          if (!shown.approved || !shown.approvedConfig)
            throw new Error(`${shown.repository} has no approved config yet (system approve --config ${shown.repository})`)
          io.err(`artifact ${shown.approved}\napproved\n`)
          if (shown.pending) io.err(`current ${shown.artifact} waits for approval (system approve --config ${shown.repository})\n`)
          io.out(stringify(shown.approvedConfig))
          return 0
        }
        io.err(`artifact ${shown.artifact}\n`)
        io.err(shown.pending ? `waits for approval (system approve --config ${shown.repository}); approved: ${shown.approved ?? 'none'}\n` : 'approved\n')
        io.out(stringify(shown.config))
        return 0
      })
    })
  config
    .command('set <path> <file>')
    .description(
      'store the YAML in <file> as the next version (compare-and-set on --base); new checks, gates or afterInstall wait for `system approve --config`',
    )
    .option('--base <artifact>', 'the Artifact of the version you read (`config show` prints it): refused when the config has moved')
    .action((path: string, file: string, options: { base?: string }) => {
      select(async () => {
        const done = await host.call('repo.config.set', {
          repository: resolve(path),
          config: parseYaml(readFileSync(file, 'utf8')) as never,
          ...versionBase(options.base),
        })
        io.out(`${done.artifact} ${done.approved ? 'approved' : `waits for approval (system approve --config ${done.repository})`}\n`)
        return 0
      })
    })
}
