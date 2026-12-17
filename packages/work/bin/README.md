# @system/work scripts

[item-schema.ts](item-schema.ts): writes `packages/work/schema/item.schema.json` (and `.system/item.schema.json` until release N+1), the JSON Schema of `item@1` ([item.ts](../src/item.ts)); run `node packages/work/bin/item-schema.ts` after changing the schema.
