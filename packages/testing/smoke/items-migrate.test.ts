/**
 * `system items migrate` (ADR-0049, Item i-223) replaces the retired STATUS.md migration (Item i-28; ADR-0033 decision 7). Through a real Host CLI:
 * `items --help` lists it, STATUS.md is never read, and a repository with no `.system/items/` is migrated with 0 Items and nothing written into the checkout,
 * not even for a STATUS.md whose lines are all checked (the shape of DNA's). The migration of a repository that has Items is `items-store.test.ts`.
 */
import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import { systemCli } from '../support/cli.ts'
import { gitIn } from '../support/repo.ts'

const cli = systemCli('system-items-migrate', { SYSTEM_OPERATOR_ID: 'tester' })
const home = cli.home
let project = ''

before(async () => {
  assert.equal(cli.run(['init']).status, 0)
  await cli.start()
  project = realpathSync(mkdtempSync(join(home, 'repo-')))
  gitIn(project, ['init', '--quiet', '-b', 'dev'])
  writeFileSync(join(project, 'STATUS.md'), '# Project\n\nAim: retired\n\n## Items\n\n- [x] m-1 Done one `STATUS.md`: "Aim"\n- [x] m-2 Done two (after: m-1)\n')
  gitIn(project, ['add', '.'])
  gitIn(project, ['commit', '--quiet', '-m', 'init'])
})

after(async () => {
  await cli.stop()
  rmSync(home, { recursive: true, force: true })
})

test('items migrate is listed in help and, for a STATUS.md-only repository, writes the marker with 0 Items and nothing into the checkout through a real Host CLI', () => {
  const help = cli.run(['items', '--help'])
  assert.equal(help.status, 0, help.stderr)
  assert.match(help.stdout, /carry/)
  assert.match(help.stdout, /migrate/)
  const migrated = cli.run(['items', 'migrate', '--repo', project], { terminal: true })
  assert.equal(migrated.status, 0, migrated.stdout + migrated.stderr)
  assert.match(migrated.stdout, /migrated 0 Items/)
  assert.equal(existsSync(join(project, '.system')), false, 'no Item file or directory is written, and STATUS.md is not read')
  const shown = JSON.parse(cli.run(['status', '--repo', project, '--json']).stdout) as { items: unknown[]; source?: string }
  assert.deepEqual([shown.items, shown.source], [[], 'store'], 'the marker is written: the repository is read from the store, with no Items')
  assert.match(cli.run(['items', 'migrate', '--repo', project], { terminal: true }).stdout, /already migrated/)
})
