/** `system items carry`: the command line over the functions of `@system/schedule`, which the thin client's program takes as an `Extension`. */
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { parse as parseYaml } from 'yaml'
import { itemJsonSchema } from '@system/work/contract'
import { carryItem, carryPass, carrySchedule } from '@system/schedule'
import type { Extension } from './cli.ts'
import { collect } from './io.ts'
import { versionBase } from './program.ts'

export const itemsCommand: Extension = ({ program, host, io, select, home }) => {
  const items = program.command('items').description("carry out Items, and keep them in the Host's store (ADR-0049)")
  items
    .command('carry [id]')
    .description('carry one Item, or without an Item ID run one pass over the given repositories in order (up to free Accounts and --max-parallel)')
    .option('--repo <path>', 'a git repository of the project (repeatable for a pass)', collect, [])
    .option('--max-parallel <n>', 'maximum Works to run in parallel during a pass')
    .option('--schedule <file>', 'a Schedule file (~/.system/schedules/<name>.yaml): its repositories and maxParallel')
    .option('--check', 'with --schedule: start nothing; say what would stop the pass (silent when all is well, else exit 1 and notify)')
    .action((id: string | undefined, options: { repo: string[]; maxParallel?: string; schedule?: string; check?: boolean }) => {
      select(async () => {
        if (options.check && options.schedule === undefined) throw new Error('--check goes with --schedule')
        if (options.schedule !== undefined) {
          if (id !== undefined || options.repo.length > 0 || options.maxParallel !== undefined)
            throw new Error('--schedule is a pass of its own: give no Item ID, --repo or --max-parallel')
          return carrySchedule(host, options.schedule, { check: options.check, home }, io)
        }
        if (id !== undefined) {
          if (options.repo.length > 1) throw new Error('give one --repo with an Item ID')
          if (options.maxParallel !== undefined) throw new Error('--max-parallel goes with a pass (no Item ID)')
          return carryItem(host, id, options.repo[0] ?? '.', io, home)
        }
        const maxParallel = options.maxParallel === undefined ? undefined : Number(options.maxParallel)
        if (maxParallel !== undefined && !(Number.isInteger(maxParallel) && maxParallel >= 1)) {
          throw new Error('--max-parallel is a positive integer')
        }
        return carryPass(host, options.repo, { maxParallel, home }, io)
      })
    })
  const repo = (path: string): string => resolve(path)
  items
    .command('schema')
    .description('print the JSON Schema of item@1 (for editors; the same text as packages/work/schema/item.schema.json); needs no Host')
    .action(() => {
      select(async () => {
        io.out(`${JSON.stringify(itemJsonSchema(), null, 2)}\n`)
        return 0
      })
    })
  items
    .command('migrate')
    .description(
      "move the repository's Items into the Host's store (ADR-0049): each .system/items/ file at the fetched tip becomes an item@1 Artifact and a row, then the repository's marker is written last. Idempotent; refused when an ID already has different content. Operator socket",
    )
    .option('--repo <path>', 'a git repository of the project', '.')
    .action((options: { repo: string }) => {
      select(async () => {
        const done = await host.call('items.migrate', { repository: repo(options.repo) })
        io.out(
          done.already
            ? `${done.repository}: already migrated at ${done.commit.slice(0, 12)} (${done.items} Items); nothing changed\n`
            : `${done.repository}: migrated ${done.items} Items from ${done.commit.slice(0, 12)} (${done.stored} stored now)\n`,
        )
        return 0
      })
    })
  items
    .command('show <id>')
    .description("print an Item's current YAML (from the store for a migrated repository, else its file at the tip)")
    .option('--repo <path>', 'a git repository of the project', '.')
    .action((id: string, options: { repo: string }) => {
      select(async () => {
        const shown = await host.call('items.show', { repository: repo(options.repo), item: id })
        if (shown.artifact) io.err(`artifact ${shown.artifact}\n`)
        io.out(shown.yaml)
        return 0
      })
    })
  items
    .command('history <id>')
    .description('the versions of an Item of a migrated repository, oldest first: Artifact, producer and time; the current one is marked')
    .option('--repo <path>', 'a git repository of the project', '.')
    .action((id: string, options: { repo: string }) => {
      select(async () => {
        const { versions } = await host.call('items.history', { repository: repo(options.repo), item: id })
        for (const v of versions) io.out(`${v.artifact} ${v.producer.type}:${v.producer.ref} ${v.at}${v.current ? ' (current)' : ''}\n`)
        return 0
      })
    })
  items
    .command('update <id> <file>')
    .description('replace an Item with the YAML in <file> (item.update: checked like item.new; a new version for a migrated repository, nothing committed)')
    .option('--repo <path>', 'a git repository of the project', '.')
    .option('--base <artifact>', 'the Artifact of the version you read (items show prints it): refused when the Item has moved')
    .action((id: string, file: string, options: { repo: string; base?: string }) => {
      select(async () => {
        const item = parseYaml(readFileSync(file, 'utf8')) as { id?: string }
        if (item.id !== id) throw new Error(`${file} holds Item ${item.id ?? '(no id)'}, not ${id}`)
        const done = await host.call('item.update', { repository: repo(options.repo), item: item as never, ...versionBase(options.base) })
        for (const warning of done.warnings) io.err(`warning: ${warning}\n`)
        io.out(`${done.id}${done.artifact ? ` ${done.artifact}` : ''}\n`)
        return 0
      })
    })
}
