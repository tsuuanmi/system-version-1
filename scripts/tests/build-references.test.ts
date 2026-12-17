/** `corepack pnpm build` is one `tsc -b`: each package's tsconfig.build.json references exactly the `@system/*` packages its src imports (packages/README.md, "Build"). */
import assert from 'node:assert/strict'
import { existsSync, globSync, readdirSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { test } from 'node:test'
import { ESLint } from 'eslint'
import ts from 'typescript'

interface BuildConfig {
  compilerOptions: { composite?: boolean }
  references?: { path: string }[]
}

const built = readdirSync('packages')
  .filter((p) => existsSync(join('packages', p, 'tsconfig.build.json')))
  .sort()
const config = (p: string): BuildConfig => JSON.parse(readFileSync(join('packages', p, 'tsconfig.build.json'), 'utf8'))
const imports = (p: string): string[] => {
  const found = new Set<string>()
  for (const f of readdirSync(join('packages', p, 'src'), { recursive: true, encoding: 'utf8' })) {
    if (!f.endsWith('.ts')) continue
    for (const m of readFileSync(join('packages', p, 'src', f), 'utf8').matchAll(/['"]@system\/([a-z-]+)/g)) {
      const name = m[1] as string
      if (name !== p && built.includes(name)) found.add(name)
    }
  }
  return [...found].sort()
}

test('the build script builds every package in one tsc -b', () => {
  const scripts: Record<string, string> = JSON.parse(readFileSync('package.json', 'utf8')).scripts
  assert.match(scripts.build ?? '', /tsc -b packages\/\*\/tsconfig\.build\.json/)
})

test('each package references the @system packages its src imports, and each referenced package is composite', () => {
  for (const p of built) {
    const refs = (config(p).references ?? []).map((r) => r.path.replace(/^\.\.\/([^/]+)\/tsconfig\.build\.json$/, '$1')).sort()
    assert.deepEqual(refs, imports(p), `packages/${p}/tsconfig.build.json references`)
    for (const r of refs) assert.equal(config(r).compilerOptions.composite, true, `packages/${r} is referenced by ${p}, so it is composite`)
  }
})

// A package's bin scripts run unbuilt, so only the root project and the type-aware lint rules check them.
test('package TypeScript entry scripts are included in typecheck and lint', async () => {
  const project = ts.parseJsonConfigFileContent(ts.readConfigFile('tsconfig.json', ts.sys.readFile).config, ts.sys, process.cwd())
  const eslint = new ESLint()
  for (const file of globSync('packages/*/bin/**/*.ts')) {
    assert.ok(project.fileNames.includes(resolve(file)), `typecheck includes ${file}`)
    assert.ok(!(await eslint.isPathIgnored(file)), `lint includes ${file}`)
  }
})
