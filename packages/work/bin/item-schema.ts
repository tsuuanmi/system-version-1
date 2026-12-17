/**
 * Writes `packages/work/schema/item.schema.json` from `itemSchema` (ADR-0052 decision 8); `system items schema` prints the same text. Usage: node packages/work/bin/item-schema.ts [--check]
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { itemJsonSchema } from '../src/item.ts'

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
const target = join(root, 'packages', 'work', 'schema', 'item.schema.json')
const generated = `${JSON.stringify(itemJsonSchema(), null, 2)}\n`
if (process.argv.includes('--check')) {
  if (readFileSync(target, 'utf8') !== generated) {
    console.error(`${target} is out of date: run node packages/work/bin/item-schema.ts`)
    process.exit(1)
  }
} else writeFileSync(target, generated)
