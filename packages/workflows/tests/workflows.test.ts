import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { bundledWorkflowPath, bundledWorkflowsDir, isWorkflowName } from '../src/index.ts'

test('the bundled Workflows are found beside this package, and under SYSTEM_CODE when it is set', () => {
  const own = bundledWorkflowsDir({})
  assert.ok(existsSync(join(own, 'develop.yaml')))
  assert.equal(bundledWorkflowsDir({ SYSTEM_CODE: '/i/current' }), '/i/current/packages/workflows')
  assert.equal(bundledWorkflowPath('develop'), join(bundledWorkflowsDir(), 'develop.yaml'))
})

test('a bare name is a name; a path is not', () => {
  assert.ok(isWorkflowName('develop'))
  assert.ok(!isWorkflowName('./develop.yaml'))
  assert.ok(!isWorkflowName('Develop'))
})

test('only bundled files with usable bare names are resolved and suggested', (t) => {
  const previous = process.env.SYSTEM_CODE
  const code = mkdtempSync(join(tmpdir(), 'workflow-code-'))
  t.after(() => {
    if (previous === undefined) delete process.env.SYSTEM_CODE
    else process.env.SYSTEM_CODE = previous
    rmSync(code, { recursive: true, force: true })
  })
  process.env.SYSTEM_CODE = code
  const dir = bundledWorkflowsDir()
  mkdirSync(join(dir, 'nope.yaml'), { recursive: true })
  for (const file of ['develop.yaml', 'checks.yaml', 'research-source.yaml', 'draft.copy.yaml']) writeFileSync(join(dir, file), '')
  symlinkSync('develop.yaml', join(dir, 'alias.yaml'))
  symlinkSync('nope.yaml', join(dir, 'folder.yaml'))
  symlinkSync('missing.yaml', join(dir, 'dangling.yaml'))
  symlinkSync('loop.yaml', join(dir, 'loop.yaml'))
  assert.equal(bundledWorkflowPath('develop'), join(dir, 'develop.yaml'))
  assert.equal(bundledWorkflowPath('alias'), join(dir, 'alias.yaml'))
  for (const name of ['research-source', 'nope', 'folder', 'dangling', 'loop']) {
    assert.throws(() => bundledWorkflowPath(name), {
      message: `unknown workflow "${name}": the bundled Workflows are alias, develop; or give the path of a Workflow .yaml file`,
    })
  }
})

test('a broken install reports the directory error, not an unknown Workflow', (t) => {
  const previous = process.env.SYSTEM_CODE
  t.after(() => {
    if (previous === undefined) delete process.env.SYSTEM_CODE
    else process.env.SYSTEM_CODE = previous
  })
  process.env.SYSTEM_CODE = import.meta.filename // A file, not a release directory.
  assert.throws(() => bundledWorkflowPath('develop'), { code: 'ENOTDIR', path: bundledWorkflowsDir() })
})

test('retired research-source is refused with the list of bundled names', () => {
  assert.throws(
    () => bundledWorkflowPath('research-source'),
    (error: unknown) => {
      assert.ok(error instanceof Error)
      assert.match(error.message, /unknown workflow "research-source": the bundled Workflows are .*develop/)
      assert.doesNotMatch(error.message, /the bundled Workflows are .*research-source/)
      return true
    },
  )
})

test('develop.yaml and maintain.yaml tell the Worker to run the Preflight, not the hand-listed docs commands (ADR-0027 decision 4)', async () => {
  const { readFileSync } = await import('node:fs')
  const texts = [
    ['develop.yaml', readFileSync(join(bundledWorkflowsDir(), 'prompts/implement.md'), 'utf8')],
    ['maintain.yaml', readFileSync(join(bundledWorkflowsDir(), 'maintain.yaml'), 'utf8')],
  ]
  for (const [name = '', text = ''] of texts) {
    assert.match(text, /system checks preflight --base <base>/, `${name} runs the Preflight`)
    assert.doesNotMatch(text, /docs\.py (check|sync)/, `${name} no longer lists the docs commands`)
    assert.match(text, /rule against running the full suite/, `${name} keeps the rule against the full suite`)
  }
  assert.match(readFileSync(join(bundledWorkflowsDir(), 'develop.yaml'), 'utf8'), /prompts\/implement\.md/)
})

test('prompts/implement.md tells the Worker to build before writing the test and report when red was not seen', async () => {
  const { readFileSync } = await import('node:fs')
  const text = readFileSync(join(bundledWorkflowsDir(), 'prompts/implement.md'), 'utf8')
  assert.match(text, /build before\s+writing the test[\s\S]*a failure to load or to compile is not\s+that reason[\s\S]*when the red was not seen/)
})

test('prompts/implement.md asks for the smallest complete change: reuse before new code, no unasked layers, never cutting a test or validation', async () => {
  const { readFileSync } = await import('node:fs')
  const text = readFileSync(join(bundledWorkflowsDir(), 'prompts/implement.md'), 'utf8').replace(/\s+/g, ' ')
  assert.match(text, /smallest complete change/)
  assert.match(text, /already does it, and reuse it[\s\S]*no dependency for a few lines[\s\S]*[Nn]o abstraction, wrapper, option or config/)
  assert.match(text, /deleting beats adding[\s\S]*at its root[\s\S]*every caller/)
  assert.match(text, /never cut validation at a trust boundary[\s\S]*never a reason to skip a test or a check/)
  assert.match(text, /what you left out on purpose and what you did not check/)
})

test('prompts/implement.md tells the Worker to end `blocked`, changing no test, when the Item contradicts a test or needs a pinned test weakened, and marks it durable (output contract)', async () => {
  const { readFileSync } = await import('node:fs')
  const text = readFileSync(join(bundledWorkflowsDir(), 'prompts/implement.md'), 'utf8').replace(/\s+/g, ' ')
  assert.match(
    text,
    /contradicts an existing test[\s\S]*weakening a test that pins an invariant[\s\S]*change no test[\s\S]*final result `blocked`[\s\S]*names the test and the contradiction/,
  )
  assert.match(text, /durable \(output contract\), not scaffolding/)
})

test('plan.yaml v5 uses the caller-provided schema and current entryTests, and only proposes Item YAML', async () => {
  const { readFileSync } = await import('node:fs')
  const text = readFileSync(join(bundledWorkflowsDir(), 'plan.yaml'), 'utf8').replace(/\s+/g, ' ')
  assert.match(text, /`anchors` \(list of `\{path, excerpt\}`, verbatim excerpts/)
  assert.match(text, /read the item@1 JSON Schema from the context Artifact/i)
  assert.match(text, /current `entryTests` from the Task instructions/i)
  assert.match(text, /`entry` \(the operation under test;[^)]*\) or `entryNone`/)
  assert.match(text, /YAML stream/)
  assert.match(text, /Do not change any file/)
  assert.match(text, /version: 5 steps:/)
  assert.doesNotMatch(text, /\.system\/(item\.schema\.json|repository\.yaml)|STATUS\.md|- \[ \]/)
})

test('synthesis does not assume source quotes from investigation were checked', async () => {
  const { readFileSync } = await import('node:fs')
  const text = readFileSync(join(bundledWorkflowsDir(), 'prompts/synthesise.md'), 'utf8').replace(/\s+/g, ' ')
  assert.match(text, /Do not assume the supplied quotes have already been checked\./)
  assert.match(text, /The citation check applies to the merged report and sources\./)
})

test('citepin: research.yaml pins citations-v9 (partialhold); research-lanes.yaml (each citation step) and synthesise.yaml pin citations-v8 until a held partial answer has been seen on the Host', async () => {
  const { readFileSync } = await import('node:fs')
  const pins = (file: string) => [...readFileSync(join(bundledWorkflowsDir(), file), 'utf8').matchAll(/criteria: (citations-v\d+)/g)].map((m) => m[1])
  assert.deepEqual(pins('research.yaml'), ['citations-v9'])
  assert.deepEqual(pins('research-lanes.yaml'), ['citations-v8', 'citations-v8', 'citations-v8'])
  assert.deepEqual(pins('synthesise.yaml'), ['citations-v8'])
  for (const [file, pinned] of [
    ['research-lanes.yaml', 'citations-v8'],
    ['synthesise.yaml', 'citations-v8'],
    ['prompts/synthesise.md', 'citations-v8'],
    ['prompts/investigate.md', 'citations-v9'],
  ] as const) {
    const named = new Set(readFileSync(join(bundledWorkflowsDir(), file), 'utf8').match(/citations-v\d+/g))
    assert.deepEqual([...named], [pinned], `${file} names the criteria it pins`)
  }
})
