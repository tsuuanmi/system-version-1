import { homedir } from 'node:os'
import { join, resolve } from 'node:path'
import type { Context } from '@deepseek-ai/cordis'

/**
 * `$DSH_HOME`, else `~/.dsh`, resolved as the Host's launcher resolves it: a blank value is unset, a leading `~` is expanded and a
 * relative path made absolute, so a `system` command and the Host it talks to agree on one home. The same rule as DSH's
 * `resolveDshHome` (`@deepseek-ai/dsh-home-paths` 0.2.2-rc.5, `resolveRoot` and `expandHomePath`), copied because the thin client
 * loads no `@deepseek-ai` module (ADR-0022 decision 3); `tests/home.test.ts` checks both give the same path.
 */
export function dshHomeFromEnv(env: Record<string, string | undefined> = process.env): string {
  const given = env.DSH_HOME?.trim() ? env.DSH_HOME : '~/.dsh'
  return resolve(given === '~' ? homedir() : given.startsWith('~/') ? join(homedir(), given.slice(2)) : given)
}

/** `$SYSTEM_INSTALL` (an empty value is unset), else `~/.system`: where `system` keeps its releases and `current` link. */
export function installDir(env: Record<string, string | undefined> = process.env): string {
  return env.SYSTEM_INSTALL || join(homedir(), '.system')
}

/** `$DSH_HOME`: the launcher's home resolver when present. */
export function dshHome(ctx: Context): string {
  const homePath = ctx.get('dshHomePath' as never) as ((...s: string[]) => string) | undefined
  return homePath ? homePath() : dshHomeFromEnv()
}

/** `$DSH_HOME/system/...`: the launcher's home resolver when present. */
export function systemPath(ctx: Context, ...segments: string[]): string {
  const homePath = ctx.get('dshHomePath' as never) as ((...s: string[]) => string) | undefined
  return homePath ? homePath('system', ...segments) : join(dshHomeFromEnv(), 'system', ...segments)
}
