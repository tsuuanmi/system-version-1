/**
 * `item@1` (ADR-0033 decision 2): the schema of an Item file, `.system/items/<id>.yaml`. The file's location is its
 * repository, and its state (todo, doing, done) is computed from Works, so neither is a field. Its JSON Schema 2020-12
 * is generated into `schema/item.schema.json`, written by `bin/item-schema.ts` and kept equal by `tests/item.test.ts`.
 */
import { z } from 'zod'

/** An Item's ID, such as `df-3` or `dna-13`. */
export const ITEM_ID = /^[a-z][a-z0-9-]*-[0-9]+$/

export const ITEM_KIND = { kind: 'item', schemaVersion: 1 } as const

const text = z.string().min(1)
export const TITLE_MAX = 100
const itemId = z.string().regex(ITEM_ID)
const testRef = z.object({ path: text, name: text }).strict()

const itemShape = {
  id: itemId,
  /** One short line. */
  title: z
    .string()
    .min(1)
    .max(TITLE_MAX)
    .regex(/^[^\r\n]*$/, 'a title is one line'),
  goal: text,
  /** Where the Item's change starts: a path and an excerpt that must hold at the integration tip. */
  anchors: z.array(z.object({ path: text, excerpt: text }).strict()),
  files: z.array(z.object({ path: text, why: text, new: z.boolean().optional() }).strict()),
  tests: z.array(z.object({ path: text, name: text, redFirst: z.boolean().optional() }).strict()),
  /** The operation a Host smoke test goes through; `entryNone` says why there is none. Never both. */
  entry: text.optional(),
  entryNone: text.optional(),
  doneWhen: z.array(z.object({ text, test: testRef.optional() }).strict()),
  after: z.array(itemId).optional(),
  released: z.array(itemId).optional(),
  /** The first 12 hex digits of the `intent@1` Artifact this Item serves. */
  intent: z
    .string()
    .regex(/^[0-9a-f]{12}$/)
    .optional(),
  workflow: text.optional(),
  branch: text.optional(),
  /** A tier, never a model name. */
  tier: z.enum(['economy', 'standard', 'frontier']).optional(),
  runtimes: z.array(text).optional(),
  invariants: z.array(text).optional(),
  outOfScope: z.array(text).optional(),
}

const exactlyOneEntry = { message: 'exactly one of entry and entryNone' }
const hasOneEntry = (item: { entry?: unknown; entryNone?: unknown }) => (item.entry === undefined) !== (item.entryNone === undefined)

export const itemSchema = z.object(itemShape).strict().refine(hasOneEntry, exactlyOneEntry)
/** The parameter of `item.new` (ADR-0041): an `item@1` whose `id` may be left out for the Host to allocate. A stored file always has its `id`. */
export const newItemSchema = z
  .object({ ...itemShape, id: itemId.optional() })
  .strict()
  .refine(hasOneEntry, exactlyOneEntry)
export type ItemFile = z.infer<typeof itemSchema>

/** The JSON Schema 2020-12 of `itemSchema`, as `schema/item.schema.json` holds it. */
export const itemJsonSchema = (): Record<string, unknown> => ({
  ...z.toJSONSchema(itemSchema, { io: 'input' }),
  // Zod does not export the hasOneEntry refinement to JSON Schema.
  oneOf: [{ required: ['entry'] }, { required: ['entryNone'] }],
})

/** An Item as the status reads it from an Item file: neutral of the file schema. */
export interface Item {
  id: string
  /** The Item's title. */
  title: string
  done: boolean
  /** The IDs of the Items this one comes after; absent when it has none. */
  after?: string[]
  /** The IDs of the Items this one waits to be released; absent when it has none. */
  released?: string[]
  /** The first 12 hex characters of the `intent@1` Artifact ID the Item carries out; absent when it has none. */
  intent?: string
  /** The Workflow name (without `.yaml`); absent when it has none. */
  workflow?: string
  /** The Batch branch (`<batchPrefix><name>`, `m/<name>` by default) the Item's Work takes its base from and merges into instead of `dev`; absent when it has none. Kept as written even when it is not `m/<name>`: `task.new` refuses that. */
  branch?: string
}

export interface ParsedStatus {
  aim: string[]
  items: Item[]
  /** One line for each Item problem, such as an unreadable file or a dependency problem (`cycle: a -> b -> a`). */
  problems: string[]
}

/** The IDs of Items this one depends on (via `after` or `released`), deduplicated. */
const deps = (item: Item | undefined): string[] => (item ? [...new Set([...(item.after ?? []), ...(item.released ?? [])])] : [])

/** The cycles of the dependency relation (`after` and `released`, each once, as `a -> b -> a`), found from the Items in file order. */
function cycles(items: Item[]): string[][] {
  const by = new Map(items.map((i) => [i.id, i]))
  const found: string[][] = []
  const seen = new Set<string>()
  const walk = (id: string, path: string[]): void => {
    const at = path.indexOf(id)
    if (at >= 0) {
      found.push([...path.slice(at), id])
      return
    }
    if (seen.has(id)) return
    seen.add(id)
    for (const next of deps(by.get(id))) if (by.has(next)) walk(next, [...path, id])
  }
  for (const item of items) walk(item.id, [])
  return found
}

/** The IDs of Items that come after themselves, directly or through others (`after` or `released`). */
export function cyclic(items: Item[]): Set<string> {
  const by = new Map(items.map((i) => [i.id, i]))
  const result = new Set<string>()
  for (const item of items) {
    const seen = new Set<string>()
    const stack = deps(item)
    while (stack.length) {
      const id = stack.pop()!
      if (id === item.id) {
        result.add(id)
        break
      }
      if (!seen.has(id)) {
        seen.add(id)
        stack.push(...deps(by.get(id)))
      }
    }
  }
  return result
}

export type BlockedReason = 'cycle' | { after?: string[]; released?: string[] }

/** Dependency problems of `items`: unknown `after` / `released` IDs and dependency cycles. */
export function dependencyProblems(items: Item[], where: (id: string) => string): string[] {
  const ids = new Set(items.map((i) => i.id))
  const problems: string[] = []
  for (const item of items) {
    for (const id of item.after ?? []) {
      if (!ids.has(id)) problems.push(`${where(item.id)}: Item ${item.id} comes after unknown id ${id}`)
    }
    for (const id of item.released ?? []) {
      if (!ids.has(id)) problems.push(`${where(item.id)}: Item ${item.id} waits for release of unknown id ${id}`)
    }
  }
  for (const cycle of cycles(items)) problems.push(`cycle: ${cycle.join(' -> ')}`)
  return problems
}

/**
 * Why an Item that is not done is Blocked, or undefined when it is Ready: `cycle`, or the IDs of the Items it comes after
 * that are not done and/or the IDs it waits to be released that are not done and in the running release (an ID with no line
 * is never done or released). `done` says which listed Items are done; `isReleased` defaults to `done`.
 */
export function blockedBy(
  items: Item[],
  item: Item,
  done: (id: string) => boolean,
  isReleased: (id: string) => boolean = done,
  /** Whether the Item comes after itself; a read of many Items passes one memoized answer (`statusContext`) instead of `cyclic` for each. */
  isCyclic: (id: string) => boolean = (id) => cyclic(items).has(id),
): BlockedReason | undefined {
  if (!item.after?.length && !item.released?.length) return undefined
  if (isCyclic(item.id)) return 'cycle'
  const after = (item.after ?? []).filter((id) => !done(id))
  const released = (item.released ?? []).filter((id) => !isReleased(id))
  if (!after.length && !released.length) return undefined
  return { ...(after.length ? { after } : {}), ...(released.length ? { released } : {}) }
}

/** The text a Blocked Item's state carries: `blocked: cycle`, `blocked by cm-1, cm-3`, or `blocked until released: cm-1`. */
export function blockedText(why: BlockedReason): string {
  if (why === 'cycle') return 'blocked: cycle'
  const parts = [...(why.after?.length ? [`by ${why.after.join(', ')}`] : []), ...(why.released?.length ? [`until released: ${why.released.join(', ')}`] : [])]
  return `blocked ${parts.join('; ')}`
}
