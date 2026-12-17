/**
 * The test sets of package.json's scripts, from one data file (scripts/test-sets.json) and the directories' contents, so no script holds a hand-written file list:
 *   unit        every packages/<package>/tests/*.test.ts except those of the `web` set (they need a headed Chrome: `test:web`) and the `upgrade` file (the `upgrade` check);
 *   smoke       the core smoke set (tagged `smoke`);
 *   smoke-full  every packages/testing/smoke/*.test.ts not tagged `smoke`, `web` or `install-guide`;
 *   web         the Website Worker's offline tests (tagged `web`);
 *   upgrade and install-guide  offline release rehearsals (their own tags);
 *   live        real provider qualification, tagged `live-agents` or `live-web`; never part of `check`.
 * The tags are the only list: a new smoke file is in `smoke-full` unless a tag moves it (packages/testing/tests/smoke-sets.test.ts).
 * Usage (repository root): node scripts/test-sets.ts <unit|smoke|smoke-full|web|upgrade|install-guide|live>   (prints the files, one per line)
 *                          node scripts/test-sets.ts run <smoke|smoke-full|upgrade|install-guide|live>    (one `node --test`; live requires explicit opt-in)
 * Item i-42: the one home of the reporter arguments a check run by `runCheck` gets when `SYSTEM_CHECK_REPORT` is set (spec text on stdout, JUnit XML
 * in that file). They are arguments, never NODE_OPTIONS: a nested `node --test` (every smoke file starts `system` and Hosts) would inherit it.
 */
import { spawnSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync } from 'node:fs'

/** The `node --test` arguments that also write the JUnit report named by `env.SYSTEM_CHECK_REPORT`; none when it is unset or empty. */
export function reporterArgs(env: NodeJS.ProcessEnv = process.env): string[] {
  const path = env.SYSTEM_CHECK_REPORT
  return path ? ['--test-reporter=spec', '--test-reporter-destination=stdout', '--test-reporter=junit', `--test-reporter-destination=${path}`] : []
}

const DATA = 'scripts/test-sets.json'
export const SMOKE_DIR = 'packages/testing/smoke'
export type Tags = Record<'smoke' | 'web' | 'install-guide' | 'upgrade' | 'live-agents' | 'live-web', string[]>

export const tags = (): Tags => JSON.parse(readFileSync(DATA, 'utf8')) as Tags
export const testFiles = (dir: string): string[] =>
  existsSync(dir)
    ? readdirSync(dir)
        .sort()
        .filter((f) => f.endsWith('.test.ts'))
        .map((f) => `${dir}/${f}`)
    : []

/** The unit tests of the packages in `dirs` (every package by default), minus the files of the `web` set and the upgrade rehearsal (the `upgrade` check runs that one). scripts/unit-affected.ts selects with it too. */
export function unit(dirs: string[] = existsSync('packages') ? readdirSync('packages').sort() : []): string[] {
  const web = new Set([...tags().web, ...tags().upgrade])
  return dirs.flatMap((dir) => testFiles(`packages/${dir}/tests`)).filter((f) => !web.has(f))
}
/** The smoke files no tag claims. */
export function smokeFull(): string[] {
  const claimed = new Set(Object.values(tags()).flat())
  return testFiles(SMOKE_DIR).filter((f) => !claimed.has(f))
}
export function set(name: string): string[] {
  const t = tags()
  if (name === 'unit') return unit()
  if (name === 'smoke' || name === 'web' || name === 'upgrade' || name === 'install-guide') return t[name]
  if (name === 'smoke-full') return smokeFull()
  if (name === 'live') return [...t['live-agents'], ...t['live-web']]
  throw new Error(`unknown set ${name} (unit, smoke, smoke-full, web, upgrade, install-guide, live)`)
}

/** Never let an empty selection trigger Node's default discovery or a missing token turn into green skipped tests. */
function liveFiles(): string[] {
  const t = tags()
  const agents = process.env.SYSTEM_REAL_AGENTS === '1'
  const web = process.env.SYSTEM_REAL_WEB === '1'
  if (!agents && !web) throw new Error('test:live requires SYSTEM_REAL_AGENTS=1 or SYSTEM_REAL_WEB=1')
  if (agents && !process.env.CLAUDE_CODE_OAUTH_TOKEN?.trim()) throw new Error('live agent qualification requires CLAUDE_CODE_OAUTH_TOKEN')
  return [...(agents ? t['live-agents'] : []), ...(web ? t['live-web'] : [])]
}

function runnerEnv(name: string): NodeJS.ProcessEnv {
  if (name === 'upgrade' || name === 'install-guide') {
    // Each rehearsal supplies a clean HOME. Keep tool locations and cache settings, not provider or CI credentials.
    const env: NodeJS.ProcessEnv = { SYSTEM_NO_BROWSER: '1' }
    for (const key of [
      'PATH',
      'HOME',
      'USER',
      'LOGNAME',
      'TMPDIR',
      'LANG',
      'LC_ALL',
      'XDG_CACHE_HOME',
      'XDG_DATA_HOME',
      'XDG_RUNTIME_DIR',
      'COREPACK_HOME',
      'COREPACK_ENABLE_NETWORK',
      'PNPM_HOME',
      'PNPM_CONFIG_STORE_DIR',
      'PNPM_CONFIG_OFFLINE',
      'npm_config_store_dir',
      'SYSTEM_REQUIRE_SANDBOX',
      'SYSTEM_TEST_RELEASE',
    ])
      env[key] = process.env[key]
    return env
  }
  if (name === 'live' && process.env.SYSTEM_REAL_WEB === '1') return process.env
  return { ...process.env, SYSTEM_NO_BROWSER: '1' }
}

if (import.meta.main) {
  try {
    const run = process.argv[2] === 'run'
    const name = process.argv[run ? 3 : 2] ?? ''
    const files = run && name === 'live' ? liveFiles() : set(name)
    if (run) {
      if (files.length === 0) throw new Error(`empty test set: ${name}`)
      const r = spawnSync(process.execPath, ['--import', './packages/testing/support/clean-git-env.mjs', '--test', ...reporterArgs(), ...files], {
        stdio: 'inherit',
        env: runnerEnv(name),
      })
      process.exit(r.status ?? 1)
    }
    for (const file of files) console.log(file)
  } catch (error) {
    console.error((error as Error).message)
    process.exit(2)
  }
}
