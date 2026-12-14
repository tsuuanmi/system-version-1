// Item safeup-2: resolve every plugin's `config` through that plugin's own `Config` Schema, as the Host does at start.
// DSH's `--dump-config` composes the profile and prints it without validating (and `--dump-config-schema` only prints a
// JSON Schema), so `system --check-config` runs the dump and then validates each entry here. A value the Schema
// rejects is named by plugin id and key; `system update` uses it before it switches.
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'
import { parse } from 'yaml'

const INERT = '__jsExpr'

/** A `!!js` scalar stays inert: its value exists only at runtime, so an entry that holds one is not checked. */
const js = { tag: 'tag:yaml.org,2002:js', resolve: (source: string): Record<string, string> => ({ [INERT]: source }) }

type Entry = { id?: unknown; name?: unknown; config?: unknown; disabled?: unknown; plugins?: unknown }

const holdsExpression = (value: unknown): boolean =>
  typeof value === 'object' && value !== null && (Object.hasOwn(value, INERT) || Object.values(value).some(holdsExpression))

/** The rejected values of a composed profile (the text of `dsh --dump-config`), one message each: `<id>: <key>: <what is wrong>`. */
export async function rejectedConfigs(dump: string, load: (name: string) => Promise<unknown>): Promise<string[]> {
  const rejected: string[] = []
  const visit = async (entries: unknown): Promise<void> => {
    if (!Array.isArray(entries)) return
    for (const entry of entries as Entry[]) {
      if (typeof entry !== 'object' || entry === null || entry.disabled === true) continue
      const id = typeof entry.id === 'string' ? entry.id : String(entry.name)
      if (typeof entry.name === 'string' && entry.config !== undefined && !holdsExpression(entry.config)) {
        const module = (await load(entry.name)) as { Config?: unknown; default?: { Config?: unknown } } | undefined
        const schema = module?.Config ?? module?.default?.Config
        if (typeof schema === 'function') {
          try {
            ;(schema as (config: unknown) => unknown)(entry.config)
          } catch (error) {
            // Schemastery's message is `$.approval.confirm expected boolean but got maybe`: the key path comes first.
            rejected.push(`${id}: ${(error as Error).message.replace(/^\$\.?/, '')}`)
          }
        }
      }
      await visit(entry.plugins)
    }
  }
  await visit(parse(dump, { customTags: [js] }))
  return rejected
}

/** Load a plugin module the way the profile does: resolved from the first of `anchors` (directories) that can see it, the bundle among them. */
export function profileLoader(anchors: string[]): (name: string) => Promise<unknown> {
  return async (name) => {
    for (const anchor of anchors) {
      try {
        return await import(pathToFileURL(createRequire(`${anchor}/package.json`).resolve(name)).href)
      } catch {
        // Not visible from this directory: try the next. A module no directory sees is the Host's failure to report at start, not a config value.
      }
    }
    return undefined
  }
}
