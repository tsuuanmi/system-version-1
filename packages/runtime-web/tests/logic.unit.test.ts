/**
 * Pure logic of the web Worker: the outputs of an answer, the prompt, the error of a response, cookies, launch flags, profile
 * preparation. None of these starts Chrome, Xvfb or a Host, so they run in the unit run; the tests that do are in attempt-*.test.ts.
 */
import assert from 'node:assert/strict'
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { hostname, tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, test } from 'node:test'
import type { WorkerRequest } from '@system/work'
import { errors } from 'patchright-core'
import { ask, askError, type AskErrorCode } from '../src/ask.ts'
import { ProviderError, type ProviderErrorKind } from '../src/driver/index.ts'
import { TimedOut, webDefaults } from '../src/config.ts'
import { Failure } from '../src/failure.ts'
import { CHROME_ARGS, IGNORED_DEFAULT_ARGS, prepareProfile, profileLockPid } from '../src/launch.ts'
import { fillMarkdownOutputs, fillOutputs, parseBlocks, stripLanguageLabel, stripLeaked, unblocked } from '../src/outputs.ts'
import { webPrompt } from '../src/prompt.ts'
import { parseCookies } from '../src/login.ts'
import { failureOf } from '../src/worker.ts'
import { decodeStream } from '../src/stream.ts'
import { geminiStream } from './fake-gemini.ts'
import { standInChrome } from './stand-in-chrome.ts'
import { CHATGPT, MAP } from './chatgpt-site.ts'

const DOMAINS = MAP.site!.cookieDomains!

const root = mkdtempSync(join(tmpdir(), 'system-web-logic-'))
after(() => rmSync(root, { recursive: true, force: true }))

const request = (inputs: Record<string, string>, outputs: string[]): WorkerRequest => ({
  workId: 'work:test',
  attemptId: 'attempt:0',
  stepId: 'research',
  capabilities: ['research'],
  inputs,
  outputs,
  signal: new AbortController().signal,
})

const NOTE = `Notes of the review:\n${Array.from({ length: 200 }, (_, i) => `note ${i}: the quick brown fox jumps over the lazy dog`).join('\n')}`

test('parseBlocks reads the labelled blocks by CommonMark: a longer fence or a tilde fence holds shorter ones, a shorter closing line is content', () => {
  const review = '## Verdict\nok\n```ts\nconst a = 1\n```'
  const cases: Array<[string, string, string[], { blocks: Record<string, string>; missing: string[] }]> = [
    [
      'longer fences around shorter ones',
      ['intro', '', '```report', 'a', '```', '', '````sources', '```js', 'x', '```', '````', '```other', 'z', '```'].join('\n'),
      ['report', 'sources', 'missing'],
      { blocks: { report: 'a', sources: '```js\nx\n```' }, missing: ['missing'] },
    ],
    ['a four-backtick fence holding a block', `\`\`\`\`review\n${review}\n\`\`\`\``, ['review'], { blocks: { review }, missing: [] }],
    ['closed by a longer fence', `intro\n\`\`\`\`\`review\n${review}\n\`\`\`\`\`\`\n`, ['review'], { blocks: { review }, missing: [] }],
    ['a bare long fence fills no slot', `\`\`\`\`\n${review}\n\`\`\`\``, ['review'], { blocks: {}, missing: ['review'] }],
    ['CRLF fences', '~~~~review\r\nx\r\ny\r\n~~~~', ['review'], { blocks: { review: 'x\ny' }, missing: [] }],
    ['a shorter closing line is content: never closed', '````review\nx\n```', ['review'], { blocks: {}, missing: ['review'] }],
    ['tilde fence holding backticks', `intro\n~~~~review\n${review}\n~~~~\n`, ['review'], { blocks: { review }, missing: [] }],
    ['a tilde fence closed by its equal', '~~~~~review\nx\n~~~~\ny\n~~~~~', ['review'], { blocks: { review: 'x\n~~~~\ny' }, missing: [] }],
    ['a backtick line does not close a tilde fence', '~~~~review\nx\n````', ['review'], { blocks: {}, missing: ['review'] }],
  ]
  for (const [what, markdown, slots, expected] of cases) assert.deepEqual(parseBlocks(markdown, slots), expected, what)
})

// The shape of work:bbbf12bc's `sources` output (web-1): an empty line, the block's header label, an empty line, the object.
const SOURCES_WITH_LABEL = '\nJSON\n\n{"sources": [{"id": "s1", "url": "https://example.org/a", "title": "A"}]}'

test('stripLanguageLabel drops a leading language label line before valid JSON, and nothing else (web-1)', () => {
  const stored = stripLanguageLabel(SOURCES_WITH_LABEL)
  assert.equal(stored, '{"sources": [{"id": "s1", "url": "https://example.org/a", "title": "A"}]}')
  assert.doesNotThrow(() => JSON.parse(stored))
  assert.equal(stripLanguageLabel('JSON\nnot json'), 'JSON\nnot json')
  assert.equal(stripLanguageLabel('Sources\n{"a": 1}'), 'Sources\n{"a": 1}')
})

test('stripLeaked removes a listed token at the very start or end of an output, repeatedly, and never inside it', () => {
  assert.deepEqual(stripLeaked('<escape>{"a": 1}', ['<escape>']), { content: '{"a": 1}', removed: ['<escape>'] })
  assert.deepEqual(stripLeaked('<escape>\n<escape>{"a": 1}\n<escape>', ['<escape>']), { content: '{"a": 1}', removed: ['<escape>', '<escape>', '<escape>'] })
  assert.deepEqual(stripLeaked('first <escape> last', ['<escape>']), { content: 'first <escape> last', removed: [] })
  assert.deepEqual(stripLeaked('<escape>x <escape> y', ['<escape>']), { content: 'x <escape> y', removed: ['<escape>'] })
  // Live on second, 2026-11-08 (canary work:7fb04a70, work:8d9e3c45): the JSON ended in a closing form of the token.
  assert.deepEqual(stripLeaked('{"a": 1}</escape>', ['<escape>', '</escape>']), { content: '{"a": 1}', removed: ['</escape>'] })
  assert.deepEqual(stripLeaked(' a\n', ['<escape>']), { content: ' a\n', removed: [] })
  assert.deepEqual(stripLeaked('<escape>x', []), { content: '<escape>x', removed: [] })
})

test('unblocked counts the page text outside the label and the code of the blocks that fill outputs', () => {
  const text = 'Done, here it is.\nreview\nthe review\nAnd a closing remark.'
  assert.equal(unblocked(text, [{ label: 'review', code: 'the review' }]), 'Done,hereitis.Andaclosingremark.'.length)
  assert.equal(unblocked(text, []), text.replace(/\s/g, '').length)
  // Code that begins with the label does not hide the separate label above it.
  const block = { label: 'report', code: 'report summary' }
  assert.equal(unblocked('Intro.\nreport\nreport summary\nEnd.', [block]), 'Intro.End.'.length)
  assert.equal(unblocked('report summary\nEnd.', [block]), 'End.'.length)
  // A short answer can itself appear inside the label; the label is not the code.
  for (const code of ['report', 'port']) {
    const blocks = [{ label: 'report', code }]
    assert.equal(unblocked(`Intro.\nreport\n${code}\nEnd.`, blocks), 'Intro.End.'.length)
    assert.equal(unblocked(`${code}\nEnd.`, blocks), 'End.'.length)
  }
  assert.equal(unblocked('report\nSee report.', [{ label: 'report', code: 'report' }]), 'Seereport.'.length)
  // A label that is not shown, or code that is not in the text, takes nothing out.
  assert.equal(unblocked('x y', [{ label: '', code: 'y' }]), 1)
  assert.equal(unblocked('x y', [{ label: 'a', code: 'nope' }]), 2)
})

test('unblocked takes out a last block whose code ends in a space the rendered text trimmed', () => {
  // A ChatGPT answer (2026-12-15) had both outputs filled and failed outside-blocks: the rendered block's code ended in a
  // space, the page's text ended without it, so the whole sources block counted as outside.
  const text = 'report\nthe report\nsources\n{"sources":[{"id":"s1"}]}'
  const blocks = [
    { label: 'report', code: 'the report' },
    { label: 'sources', code: '{"sources":[{"id":"s1"}]} ' },
  ]
  assert.equal(unblocked(text, blocks), 0)
  assert.equal(unblocked('x\n y \n', [{ label: '', code: '\n y \n' }]), 1)
})

test('webPrompt asks for each output in a four-tilde fence and nothing after the last', () => {
  const dir = join(root, 'prompt-fmt')
  mkdirSync(dir, { recursive: true })
  const ws = { root: dir, home: dir, inputs: dir, outputs: dir, work: dir, instructions: 'Review it.', listed: [], context: [] }
  const { header } = webPrompt(ws, request({}, ['report', 'sources']), 4000)
  assert.match(header, /^- report: a line "~~~~report", the output, a line "~~~~"$/m)
  assert.match(header, /^- sources: a line "~~~~sources", the output, a line "~~~~"$/m)
  assert.match(header, /more tildes/)
  assert.match(header, /nothing after the last/i)
  assert.ok(!header.includes('longer fence'))
})

test('parseCookies reads a browser-extension JSON export and a Netscape file, for chatgpt.com only', () => {
  const json = JSON.stringify([
    { name: 's', value: 'v1', domain: '.chatgpt.com', path: '/', secure: true, httpOnly: true, expirationDate: 1900000000, sameSite: 'no_restriction' },
    { name: 'o', value: 'v2', domain: 'auth.openai.com', path: '/', session: true, sameSite: 'unspecified' },
    { name: 'x', value: 'v3', domain: '.example.org', path: '/' },
  ])
  assert.deepEqual(parseCookies(json, DOMAINS), {
    cookies: [
      { name: 's', value: 'v1', domain: '.chatgpt.com', path: '/', secure: true, httpOnly: true, expires: 1900000000, sameSite: 'None' },
      { name: 'o', value: 'v2', domain: 'auth.openai.com', path: '/', secure: false, httpOnly: false, expires: -1 },
    ],
    skipped: 1,
  })
  const netscape = [
    '# Netscape HTTP Cookie File',
    '.chatgpt.com\tTRUE\t/\tTRUE\t1900000000\ts\tv1',
    '#HttpOnly_.chatgpt.com\tTRUE\t/\tTRUE\t0\th\tv2',
    '.example.org\tTRUE\t/\tFALSE\t0\tx\tv3',
  ].join('\n')
  assert.deepEqual(parseCookies(netscape, DOMAINS), {
    cookies: [
      { name: 's', value: 'v1', domain: '.chatgpt.com', path: '/', secure: true, httpOnly: false, expires: 1900000000 },
      { name: 'h', value: 'v2', domain: '.chatgpt.com', path: '/', secure: true, httpOnly: true, expires: -1 },
    ],
    skipped: 1,
  })
  assert.throws(() => parseCookies('not cookies', DOMAINS), /neither a JSON/)
  assert.throws(() => parseCookies('[]', DOMAINS), /no cookie for chatgpt\.com/)
})

test('the browser is launched without the flags that advertise automation, and never headless', () => {
  assert.deepEqual([...IGNORED_DEFAULT_ARGS].sort(), ['--enable-automation', '--no-sandbox', '--password-store=basic', '--use-mock-keychain'])
  assert.ok(!CHROME_ARGS.some((arg) => /headless|enable-automation|user-agent/.test(arg)))
})

const ARTIFACT = `sha256:${'a'.repeat(64)}`

test('webPrompt splits a prompt into its header and its fenced body, keeps a short one whole, and names the Artifact ID and kind of each context Artifact', () => {
  const dir = join(root, 'prompt-ws')
  mkdirSync(dir, { recursive: true })
  const file = join(dir, 'context-1')
  writeFileSync(file, NOTE)
  const ws = {
    root: dir,
    home: dir,
    inputs: dir,
    outputs: dir,
    work: dir,
    instructions: 'Review it.',
    listed: [],
    context: [{ name: 'context-1', where: file, artifact: ARTIFACT, kind: 'file@1' }],
  }
  const req = request({}, ['report'])
  const split = webPrompt(ws, req, 4000)
  assert.ok(split.body)
  assert.match(split.header, /^You are a Worker for System/)
  assert.match(split.header, /Review it\./)
  assert.match(split.header, /"~~~~report"/)
  assert.match(split.header, /follow in the same message/, 'the header names the attached inputs')
  assert.ok(!split.header.includes('note 0:'))
  assert.match(split.body, /^\nContext \(read-only\)/)
  assert.ok(split.body.includes('note 199:'))
  assert.equal(split.text, split.header + split.body)
  assert.ok(split.body.includes(`context-1 (artifact ${ARTIFACT}, file@1):`))
  const small = webPrompt(ws, req, 1_000_000)
  assert.equal(small.body, undefined)
  assert.ok(small.header.includes('note 199:'))
  assert.ok(small.header.includes(`context-1 (artifact ${ARTIFACT}, file@1):`))
  assert.ok(!small.header.includes('follow in the same message'))
  assert.equal(webPrompt({ ...ws, context: [] }, req, 0).body, undefined)
})

test('webPrompt keeps the shortest safe input fence and splits at the framed input length', () => {
  const dir = join(root, 'prompt-fences')
  mkdirSync(dir)
  const file = join(dir, 'note')
  const ws = { root: dir, home: dir, inputs: dir, outputs: dir, work: dir, listed: [{ name: 'note', where: file }], context: [] }
  const req = request({}, ['report'])
  const tick = '`'
  for (const [run, width] of [
    [0, 3],
    [2, 3],
    [3, 4],
    [4, 5],
    [4096, 4097],
  ] as const) {
    const original = 'a' + tick.repeat(Math.min(run, 2)) + '🧪\r\n' + tick.repeat(run) + '\n尾' + tick.repeat(Math.min(run, 3))
    writeFileSync(file, original)
    const fence = tick.repeat(width)
    const framed = ['Inputs (read-only):', '- note:', fence, original, fence, ''].join('\n')
    for (const threshold of [framed.length - 1, framed.length]) {
      const split = webPrompt(ws, req, threshold)
      assert.equal(split.body, '\n' + framed)
      assert.equal(split.text, split.header + split.body)
      assert.ok(!split.header.includes(original))
    }
    const whole = webPrompt(ws, req, framed.length + 1)
    assert.equal(whole.body, undefined)
    assert.equal(whole.text, whole.header)
    assert.ok(whole.header.includes(framed))
  }
})

test('webPrompt inlines valid UTF-8 even with a replacement character, not invalid bytes or NULs', () => {
  const dir = join(root, 'prompt-bytes')
  mkdirSync(dir)
  const listed = ['note', 'invalid', 'binary'].map((name) => ({ name, where: join(dir, name) }))
  writeFileSync(join(dir, 'note'), 'marked \uFFFD here')
  writeFileSync(join(dir, 'invalid'), Buffer.from([0xff]))
  writeFileSync(join(dir, 'binary'), Buffer.from([65, 0, 66]))
  const ws = { root: dir, home: dir, inputs: dir, outputs: dir, work: dir, listed, context: [] }
  const { text } = webPrompt(ws, request({}, ['report']), 4000)
  assert.deepEqual(text.match(/^- .*: \(binary, not inlined\)$/gm), ['- invalid: (binary, not inlined)', '- binary: (binary, not inlined)'])
  assert.ok(text.includes('marked \uFFFD here'))
})

// WW1 defect 1: a profile that held 14 tabs (5.5 GB) stalled Chrome's launch for the 60 s limit, so restore is prevented before launch.

test('before launch the profile is told to open a new tab and its last exit is marked clean; sessions go, the signed-in state stays', async () => {
  const dir = join(root, 'prepare')
  const keep = {
    Cookies: 'cookies',
    'Login Data': 'logins',
    'Local Storage/leveldb/000003.log': 'ls',
    'IndexedDB/https_x/1.ldb': 'idb',
    'Session Storage/000003.log': 'ss',
  }
  for (const [name, data] of Object.entries(keep)) {
    mkdirSync(join(dir, 'Default', name, '..'), { recursive: true })
    writeFileSync(join(dir, 'Default', name), data)
  }
  mkdirSync(join(dir, 'Default', 'Sessions'), { recursive: true })
  writeFileSync(join(dir, 'Default', 'Sessions', 'Session_13'), 'tabs')
  writeFileSync(
    join(dir, 'Default', 'Preferences'),
    JSON.stringify({
      session: { restore_on_startup: 1, startup_urls: ['https://a.test/'] },
      profile: { exit_type: 'Crashed', exited_cleanly: false, name: 'kept' },
      other: { x: 1 },
    }),
  )
  await prepareProfile(dir)
  const prefs = JSON.parse(readFileSync(join(dir, 'Default', 'Preferences'), 'utf8'))
  assert.deepEqual(prefs, {
    session: { restore_on_startup: 5, startup_urls: ['https://a.test/'] },
    profile: { exit_type: 'Normal', exited_cleanly: true, name: 'kept' },
    other: { x: 1 },
  })
  assert.ok(!existsSync(join(dir, 'Default', 'Sessions')))
  for (const [name, data] of Object.entries(keep)) assert.equal(readFileSync(join(dir, 'Default', name), 'utf8'), data, name)
  assert.deepEqual(
    readdirSync(join(dir, 'Default')).filter((name) => /tmp/i.test(name)),
    [],
    'the atomic write leaves nothing behind',
  )
  await prepareProfile(join(root, 'fresh-profile'))
  assert.ok(!existsSync(join(root, 'fresh-profile', 'Default', 'Preferences')), 'a profile with no Preferences yet is left for Chrome to create')
})

test('a profile that a running Chrome holds is left alone', async () => {
  const dir = join(root, 'held')
  mkdirSync(join(dir, 'Default', 'Sessions'), { recursive: true })
  const chrome = await standInChrome(dir)
  try {
    assert.equal(profileLockPid(dir), chrome)
    await prepareProfile(dir)
    assert.ok(existsSync(join(dir, 'Default', 'Sessions')))
    assert.ok(lstatSync(join(dir, 'SingletonLock')).isSymbolicLink(), 'the lock of a live Chrome stays')
  } finally {
    process.kill(chrome)
  }
})

test('a lock that names a live process that is not a Chrome is stale: it is removed and the launch goes on', async () => {
  const dir = join(root, 'stale-pid')
  mkdirSync(join(dir, 'Default', 'Sessions'), { recursive: true })
  symlinkSync(`${hostname()}-${process.pid}`, join(dir, 'SingletonLock'))
  await prepareProfile(dir)
  assert.ok(!existsSync(join(dir, 'Default', 'Sessions')))
  assert.throws(() => lstatSync(join(dir, 'SingletonLock')))
})

test('failureOf maps a failed request to the failure fields routing reads, and nothing else', () => {
  const error = (code: AskErrorCode) => ({ code, message: 'x' })
  assert.deepEqual(failureOf(error('rate_limited')), { kind: 'quota', cause: 'quota_exhausted' })
  assert.deepEqual(failureOf(error('signed_out')), { kind: 'signed-out', cause: 'reauth_required' })
  assert.deepEqual(failureOf(error('challenge')), { kind: 'signed-out', cause: 'challenge' })
  assert.deepEqual(failureOf(error('attach_failed')), { kind: 'attach' })
  for (const code of ['send_unknown', 'site_error'] as const) assert.deepEqual(failureOf(error(code)), { kind: 'site', cause: code })
  assert.deepEqual(failureOf({ code: 'timeout', message: 'x', stage: 'wait' }), { kind: 'site', cause: 'timeout' })
  assert.deepEqual(failureOf({ code: 'timeout', message: 'x', stage: 'launch' }), { kind: 'adapter', cause: 'timeout' })
  assert.deepEqual(failureOf(error('browser_failed')), { kind: 'adapter', cause: 'browser_failed' })
  for (const code of ['ui_drift', 'invalid_request'] as const) assert.deepEqual(failureOf(error(code)), { kind: 'process', cause: code })
  // `failed` is placed by `ProviderError.kind` (when one caused it) or as an unexpected exception.
  assert.deepEqual(failureOf({ code: 'failed', kind: 'session_broken', message: 'x' }), { kind: 'adapter', cause: 'session_broken' })
  assert.deepEqual(failureOf({ code: 'failed', kind: 'network', message: 'x' }), { kind: 'site', cause: 'network' })
  assert.deepEqual(failureOf(error('failed')), { kind: 'process', cause: 'exception' })
  assert.equal(failureOf({ code: 'failed', kind: 'aborted', message: 'x' }), undefined)
})

test('fillOutputs: a missing output is listed and the others kept; an empty one is `empty`; two blocks with one label are ambiguous', () => {
  const block = (label: string, code: string) => ({ label, code })
  const found = fillOutputs({ text: 'report\nA', blocks: [block('report', 'A')] }, ['report', 'sources'], [])
  assert.deepEqual([found.contents, found.missing, found.empty, found.filled], [{ report: 'A' }, ['sources'], [], { report: 'block' }])
  const empty = fillOutputs({ text: '', blocks: [block('report', 'A'), block('sources', '  \n')] }, ['report', 'sources'], [])
  assert.deepEqual([empty.contents, empty.empty], [{ report: 'A' }, ['sources']])
  const twice = fillOutputs({ text: '', blocks: [block('report', 'A'), block('report', 'B')] }, ['report'], [])
  assert.deepEqual(twice.ambiguous, { slot: 'report', blocks: 2 })
  assert.deepEqual(twice.contents, {})
})

test('fillOutputs counts only actual claims on an output named constructor', () => {
  const slots = ['constructor']
  const block = { label: 'constructor', code: 'A' }
  const fence = '~~~~constructor\nB\n~~~~'
  assert.deepEqual(fillOutputs({ text: '', blocks: [] }, slots, []).missing, slots)
  assert.deepEqual(fillOutputs({ text: fence, blocks: [] }, slots, []).contents, { constructor: 'B' })
  assert.deepEqual(fillOutputs({ text: 'constructor\nA', blocks: [block] }, slots, []).contents, { constructor: 'A' })
  assert.deepEqual(fillOutputs({ text: `constructor\nA\n${fence}`, blocks: [block] }, slots, []).ambiguous, { slot: 'constructor', blocks: 2 })
})

test('fillOutputs counts the characters outside the blocks, strips and records a leaked token, and drops a JSON block’s language label', () => {
  const text = 'Here it is.\nsources\n<escape>JSON {"a":1}\nBye.'
  const found = fillOutputs({ text, blocks: [{ label: 'sources', code: '<escape>JSON {"a":1}' }] }, ['sources'], ['<escape>'])
  assert.equal(found.outside, 'Hereitis.Bye.'.length)
  assert.deepEqual(found.stripped, { sources: ['<escape>'] })
  assert.equal(found.contents.sources, 'JSON {"a":1}')
  const labelled = fillOutputs({ text: 'x', blocks: [{ label: 'sources', code: '\nJSON\n\n{"a":1}' }] }, ['sources'], [])
  assert.equal(labelled.contents.sources, '{"a":1}')
  // A rendered label may end with CR alone. Strip the label, not the JSON's own line endings.
  const body = '{\r"items": []\r}'
  const code = `JSON\r${body}`
  const rendered = fillOutputs({ text: `sources\n${code}`, blocks: [{ label: 'sources', code }] }, ['sources'], [])
  assert.equal(rendered.contents.sources, body)
  // The Site showed the fences as text: they are read from it.
  const shown = fillOutputs({ text: '~~~~report\nA\n~~~~', blocks: [] }, ['report'], [])
  assert.deepEqual([shown.contents, shown.filled, shown.outside], [{ report: 'A' }, { report: 'rendered' }, 0])
})

// chatgpt.com showed the fences as text with a fence line joined to the line next to it (live 2026-12-07, work:74f52a8c): the
// closing line of one output and the opening line of the next as one run of tildes, in one answer the content's first and last lines too.
test('fillOutputs: fences the page joined to the line next to them fill their outputs, marked `joined`; an answer that reads as it is stays as it was', () => {
  const report = '\nHTTP/3 runs on QUIC. [s1]\n'
  const joined = `~~~~report\n${report}\n~~~~~~~~sources\n{\n"sources": []\n}\n~~~~`
  const glued = `~~~~report\n${report}\n~~~~~~~~sources{\n"sources": []\n}~~~~`
  for (const text of [joined, glued, glued.replaceAll('\n', '\r\n')]) {
    const found = fillOutputs({ text, blocks: [] }, ['report', 'sources'], [])
    assert.deepEqual(
      [found.contents, found.missing, found.filled, found.outside],
      [{ report, sources: '{\n"sources": []\n}' }, [], { report: 'joined', sources: 'joined' }, 0],
      text,
    )
  }
  // One output asked: the same text reads as it is, so the long line is the report's own.
  const one = fillOutputs({ text: joined, blocks: [] }, ['report'], [])
  assert.deepEqual([one.filled, one.contents.report], [{ report: 'rendered' }, joined.split('\n').slice(1, -1).join('\n')])
  // No joined fence names the missing output: nothing is read twice.
  const missing = fillOutputs({ text: '~~~~report\nA\n~~~~', blocks: [] }, ['report', 'sources'], [])
  assert.deepEqual([missing.missing, missing.filled], [['sources'], { report: 'rendered' }])
  // A name that only starts like an output's is not that output, whatever follows it; only JSON was seen joined after a name.
  for (const label of ['sources2', 'sources-notes', 'sources.json', 'sources:']) {
    const other = fillOutputs({ text: `~~~~report\nA\n~~~~~~~~${label}\nB\n~~~~`, blocks: [] }, ['report', 'sources'], [])
    assert.deepEqual([other.missing, other.filled], [['sources'], { report: 'rendered' }], label)
  }
  const first = fillOutputs({ text: '~~~~report-notes\nN\n~~~~~~~~sources\n[]\n~~~~', blocks: [] }, ['report', 'sources'], [])
  assert.deepEqual([first.missing, first.contents], [['report', 'sources'], {}])
  // A line of a megabyte of tildes that is no fence is read in a moment (the closing run is found from the line's end).
  const started = Date.now()
  fillOutputs({ text: `~~~~report\n${'~'.repeat(1_000_000)}x\n~~~~`, blocks: [] }, ['report', 'sources'], [])
  assert.ok(Date.now() - started < 1000, `${Date.now() - started} ms`)
})

test('askError gives each failure its code: a ProviderError by its kind, attach, a timeout by its stage, a Failure its own', () => {
  const provider = (kind: ProviderErrorKind, extra?: { attach: true }) => new ProviderError(kind, 'boom', extra)
  const kinds: Array<[ProviderErrorKind, AskErrorCode]> = [
    ['reauth_required', 'signed_out'],
    ['challenge', 'challenge'],
    ['quota_exhausted', 'rate_limited'],
    ['overloaded', 'site_error'],
    ['ui_drift', 'ui_drift'],
    ['invalid_input', 'invalid_request'],
    ['config_error', 'invalid_request'],
    ['timeout', 'timeout'],
    ['provider_stalled', 'timeout'],
  ]
  for (const [kind, code] of kinds) {
    const res = askError(provider(kind), 'wait', 5, 'web/x/y')
    assert.equal(res.code, code, kind)
    assert.equal(res.kind, kind, kind)
  }
  for (const kind of ['session_broken', 'network', 'aborted'] as const) {
    const res = askError(provider(kind), 'wait', 5, 'web/x/y')
    assert.equal(res.code, 'failed', kind)
    assert.equal(res.kind, kind, kind)
  }
  assert.equal(askError(provider('invalid_input', { attach: true }), 'send', undefined, 'web/x/y').code, 'attach_failed')
  const patchright = new errors.TimeoutError('Timeout 5000ms exceeded')
  assert.equal(askError(patchright, 'wait', 5, 'web/x/y').code, 'timeout')
  assert.equal(askError(patchright, 'launch', 120, 'web/x/y').code, 'browser_failed')
  const cutOff = askError(new TimedOut(), 'wait', 30, 'web/x/y')
  assert.equal(cutOff.code, 'timeout')
  assert.match(cutOff.message, /30 s/)
  assert.equal(askError(new TimedOut(), 'launch', 120, 'web/x/y').code, 'browser_failed')
  assert.equal(askError(new Failure('bad', 'invalid_request'), undefined, undefined, 'web/x/y').code, 'invalid_request')
  assert.equal(askError(new Failure('bad'), undefined, undefined, 'web/x/y').code, 'failed')
  assert.equal(askError(new Failure('bad'), undefined, undefined, 'web/x/y').kind, undefined)
  assert.equal(askError(new Error('x'), 'launch', undefined, 'web/x/y').code, 'browser_failed')
  assert.equal(askError(new Error('x'), 'wait', undefined, 'web/x/y').kind, undefined)
  const error = askError(provider('reauth_required'), 'auth', undefined, 'web/x/y')
  assert.ok(error.message.startsWith('web/x/y'), error.message)
  assert.equal(error.stage, 'auth')
})

const blk = (label: string, code: string) => ({ label, code })

// Guardrail of webfence-3's Escaped defect: it read this answer as ambiguous.
test('fillOutputs: a block whose label is followed by widget text is the block, though prose later quotes its code after the label (wfguard-1)', () => {
  const fenced = '~~~~report\nsample\n~~~~'
  const quoted = fillOutputs({ text: `report\nCopy code\n${fenced}\nQuoted report ${fenced}`, blocks: [blk('report', fenced)] }, ['report'], [])
  assert.equal(quoted.ambiguous, undefined)
  assert.deepEqual([quoted.contents, quoted.filled], [{ report: fenced }, { report: 'block' }])

  const sourcesFenced = '~~~~sources\n[]\n~~~~'
  const multi = fillOutputs(
    {
      text: `report\nCopy code\n${fenced}\nQuoted report ${fenced}\nsources\nCopy code\n${sourcesFenced}\nQuoted sources ${sourcesFenced}`,
      blocks: [blk('report', fenced), blk('sources', sourcesFenced)],
    },
    ['report', 'sources'],
    [],
  )
  assert.equal(multi.ambiguous, undefined)
  assert.deepEqual(
    [multi.contents, multi.filled],
    [
      { report: fenced, sources: sourcesFenced },
      { report: 'block', sources: 'block' },
    ],
  )
})
// Live on gemini.google.com (2026-12-06): a fence's name is shown nowhere, every block is headed "Code snippet".
const UNNAMED = { text: 'Code snippet\nA [s1]\n\nCode snippet\n{"a":1}', blocks: [blk('Code snippet', 'A [s1]'), blk('Code snippet', '{"a":1}')] }

test('fillOutputs: on a Site that shows no fence name the blocks fill the outputs in the order asked, only when there are exactly as many', () => {
  const found = fillOutputs(UNNAMED, ['report', 'sources'], [], { inOrder: true })
  assert.deepEqual(found.contents, { report: 'A [s1]', sources: '{"a":1}' })
  assert.deepEqual([found.filled, found.missing, found.outside], [{ report: 'order', sources: 'order' }, [], 0])
  // Not asked of the Site: the blocks stay unnamed.
  assert.deepEqual(fillOutputs(UNNAMED, ['report', 'sources'], []).missing, ['report', 'sources'])
  // One block more or less than the outputs: which is which is not known.
  assert.deepEqual(fillOutputs(UNNAMED, ['report'], [], { inOrder: true }).missing, ['report'])
  assert.deepEqual(fillOutputs(UNNAMED, ['report', 'sources', 'notes'], [], { inOrder: true }).missing, ['report', 'sources', 'notes'])
  // A block that carries a name is taken by its name, and nothing by order.
  const named = fillOutputs({ text: '', blocks: [blk('sources', '{"a":1}'), blk('Code snippet', 'A')] }, ['report', 'sources'], [], { inOrder: true })
  assert.deepEqual([named.filled, named.missing], [{ sources: 'block' }, ['report']])
})

test('fillOutputs: an output shown as fenced text fills a missing slot even when another came as a named block', () => {
  const mixed = fillOutputs(
    { text: 'Intro.\nreport\nThe report.\n~~~~sources\n{"sources": []}\n~~~~\nBye.', blocks: [blk('report', 'The report.')] },
    ['report', 'sources'],
    [],
  )
  assert.deepEqual(mixed.contents, { report: 'The report.', sources: '{"sources": []}' })
  assert.deepEqual([mixed.missing, mixed.empty, mixed.filled], [[], [], { report: 'block', sources: 'rendered' }])
  assert.equal(mixed.outside, 'Intro.Bye.'.length)

  // Joined fences also fill the still-missing outputs without touching what a rendered block gave.
  const joined = fillOutputs(
    { text: 'report\nThe report.\n~~~~sources{\n"sources": []\n}~~~~', blocks: [blk('report', 'The report.')] },
    ['report', 'sources'],
    [],
  )
  assert.deepEqual(joined.contents, { report: 'The report.', sources: '{\n"sources": []\n}' })
  assert.deepEqual([joined.missing, joined.filled, joined.outside], [[], { report: 'block', sources: 'joined' }, 0])

  // A fenced text and a rendered block that name one output are ambiguous: neither is chosen silently.
  for (const text of ['~~~~report\nfrom fence\n~~~~\n~~~~sources\n[]\n~~~~', 'report\nfrom block\n~~~~report\nfrom fence\n~~~~\n~~~~~~~~sources\n[]\n~~~~']) {
    const kept = fillOutputs({ text, blocks: [blk('report', 'from block')] }, ['report', 'sources'], [])
    assert.deepEqual(kept.ambiguous, { slot: 'report', blocks: 2 })
    assert.deepEqual([kept.contents, kept.filled], [{}, {}])
  }

  // The outside count of a mixed answer is the characters outside both blocks, and nothing of either.
  const counted = fillOutputs(
    { text: 'Hi.\nreport\nThe report\nlines.\n~~~~sources\n[1, 2]\n~~~~\nBye now.', blocks: [blk('report', 'The report\nlines.')] },
    ['report', 'sources'],
    [],
  )
  assert.deepEqual(counted.contents, { report: 'The report\nlines.', sources: '[1, 2]' })
  assert.equal(counted.outside, 'Hi.Byenow.'.length)

  const report = 'The report\r\nlines.'
  const crlf = fillOutputs({ text: `report\r\n${report}\r\n~~~~sources\r\n[]\r\n~~~~`, blocks: [blk('report', report)] }, ['report', 'sources'], [])
  assert.deepEqual([crlf.contents, crlf.outside], [{ report, sources: '[]' }, 0])

  // Two rendered blocks of one name stay ambiguous even when fenced text is present.
  const twice = fillOutputs({ text: '~~~~sources\n[]\n~~~~', blocks: [blk('report', 'A'), blk('report', 'B')] }, ['report', 'sources'], [])
  assert.deepEqual(twice.ambiguous, { slot: 'report', blocks: 2 })
  assert.deepEqual(twice.contents, {})
})

test('fillOutputs: a fence inside a rendered block’s content is content, not a second claim on the output', () => {
  const example = 'Example:\n~~~~report\nsample\n~~~~\nDone.'
  // (1) the block's content holds a fenced example that carries the output's own name: accepted, content whole.
  const inside = fillOutputs({ text: `report\n${example}`, blocks: [blk('report', example)] }, ['report'], [])
  assert.equal(inside.ambiguous, undefined)
  assert.deepEqual([inside.contents, inside.filled], [{ report: example }, { report: 'block' }])
  assert.deepEqual(fillOutputs({ text: `report\r\n${example.replaceAll('\n', '\r\n')}`, blocks: [blk('report', example)] }, ['report'], []), inside)
  // The page may trim the last block's trailing space. Its example still belongs to that block.
  const trimmed = fillOutputs({ text: `report\n${example}`, blocks: [blk('report', example + ' ')] }, ['report'], [])
  assert.equal(trimmed.ambiguous, undefined)
  assert.deepEqual(trimmed.contents, { report: example + ' ' })
  // (2) An example of another slot cannot supply it or take precedence over an actual output after the block.
  const report = 'Example:\n~~~~sources\n[]\n~~~~\nDone.'
  const mixed = (tail: string) => fillOutputs({ text: `report\n${report}${tail}`, blocks: [blk('report', report)] }, ['report', 'sources'], [])
  const absent = mixed('')
  assert.deepEqual([absent.contents, absent.missing, absent.outside], [{ report }, ['sources'], 0])
  const present = mixed('\n~~~~sources\n[1]\n~~~~')
  assert.deepEqual([present.contents, present.missing, present.outside], [{ report, sources: '[1]' }, [], 0])
  // A bare fence line from a later block is not taken out of an earlier output.
  const before = fillOutputs({ text: '~~~~sources\n[1]\n~~~~\nreport\n~~~~sources', blocks: [blk('report', '~~~~sources')] }, ['report', 'sources'], [])
  assert.deepEqual([before.contents, before.outside], [{ report: '~~~~sources', sources: '[1]' }, 0])
  // (3) a block whose code is one bare fence line that opens a fenced text for the same output is ambiguous.
  const bare = fillOutputs({ text: 'report\n~~~~report\n~~~~report\nbody\n~~~~', blocks: [blk('report', '~~~~report')] }, ['report'], [])
  assert.deepEqual(bare.ambiguous, { slot: 'report', blocks: 2 })
})

test('fillOutputs: a fence with a multiword info string keeps an example from filling another slot', () => {
  const example = '~~~~markdown example\n```sources\n[123]\n```\n~~~~'
  const read = (tail: string) => fillOutputs({ text: example + tail, blocks: [] }, ['sources'], [])
  assert.deepEqual(read('').missing, ['sources'])
  assert.deepEqual(fillOutputs({ text: example.replaceAll('\n', '\r\n'), blocks: [] }, ['sources'], []).missing, ['sources'])
  const result = read('\n```sources\n[456]\n```')
  assert.deepEqual(result.contents, { sources: '[456]' })
  assert.equal(result.outside, example.replace(/\s/g, '').length)
})

test('fillOutputs: a block’s code that is part of a real second fenced claim’s fence line stays ambiguous', () => {
  const text = 'report\nCopy code\nreport\n~~~~report\nsecond\n~~~~'
  for (const code of ['report', 'p']) {
    const found = fillOutputs({ text, blocks: [blk('report', code)] }, ['report'], [])
    assert.deepEqual(found.ambiguous, { slot: 'report', blocks: 2 }, code)
  }
})

test('fillOutputs: a JSON output keeps a URL alone where the Site wrote it as a Markdown link to itself', () => {
  const linked =
    '{"sources": [{"id": "s1", "url": "[https://en.wikipedia.org/wiki/France](https://en.wikipedia.org/wiki/France)", "quote": "see [1](https://a.example)"}]}'
  const found = fillOutputs(
    { text: '', blocks: [blk('sources', linked), blk('report', 'Read [https://a.example](https://a.example).')] },
    ['report', 'sources'],
    [],
  )
  assert.equal(found.contents.sources, '{"sources": [{"id": "s1", "url": "https://en.wikipedia.org/wiki/France", "quote": "see [1](https://a.example)"}]}')
  // Markdown is left as it is: there the link is the Site's answer.
  assert.equal(found.contents.report, 'Read [https://a.example](https://a.example).')
})

test('a reasoning.effort that is not one of the efforts is answered invalid_request before any tab opens', async () => {
  const session = {
    tab: () => {
      throw new Error('a tab was opened')
    },
  }
  const deps = { site: CHATGPT, web: webDefaults(join(root, 'effort-profile'), MAP), session: session as never }
  const response = await ask(deps, { input: 'hello', reasoning: { effort: 'maximum' as never } })
  assert.equal(response.status, 'failed')
  assert.equal(response.error?.code, 'invalid_request')
  assert.match(response.error?.message ?? '', /reasoning\.effort is maximum; it is one of/)
})

test('a ProviderError has a kind and its optional markers and no disposition', () => {
  const plain = new ProviderError('network', 'x')
  assert.equal('disposition' in plain, false)
  assert.equal(plain.kind, 'network')
  assert.equal(plain.feature, undefined)
  assert.equal('siteError' in plain, false)
  assert.equal('attach' in plain, false)
  const marked = new ProviderError('quota_exhausted', 'y', { feature: 'f', siteError: true, attach: true })
  assert.equal(marked.feature, 'f')
  assert.equal(marked.siteError, true)
  assert.equal(marked.attach, true)
})

test('webstream-2: length-prefixed frames of base64 protobuf give the value at a field path; a keep-alive and a truncated frame give none', () => {
  const section = {
    response: { url: '/v1/processSession' },
    framing: 'length-prefixed-json' as const,
    payload: [1, 0],
    encoding: 'base64-protobuf' as const,
    fields: { answer: '2.7.1.4.4.5.2.1', conversation: '2.7.1.4.4.2.1' },
  }
  const body = geminiStream('Hello — wörld\n```a\nx\n```', 'c_42')
  assert.deepEqual(decodeStream(body, section), { answer: 'Hello — wörld\n```a\nx\n```', conversation: 'c_42' })
  // The last value wins: a later frame carries the longer answer.
  assert.equal(decodeStream(geminiStream('first', 'c_1') + geminiStream('first and more', 'c_1'), section).answer, 'first and more')
  // A keep-alive entry gives no value.
  const alive = decodeStream('15\n[[1,["noop"]]]\n', section)
  assert.equal(alive.answer, undefined)
  assert.equal(alive.conversation, undefined)
  // A frame cut short of its length is not read.
  const cut = decodeStream(body.slice(0, body.length - 5), section)
  assert.equal(cut.answer, undefined)
  assert.equal(cut.conversation, undefined)
  // Even complete JSON is short when its declared length includes the missing final newline.
  const short = body.slice(0, -1)
  assert.deepEqual(decodeStream(geminiStream('first', 'c_1') + short, section), { answer: 'first', conversation: 'c_1' })
  assert.deepEqual(decodeStream('', section), {})
  // A payload that is no protobuf is named when nothing else gave an answer, and the later frames are still read.
  const bad = '[[1,["/////w=="]]]'
  const broken = `${bad.length + 1}\n${bad}\n`
  assert.match(decodeStream(broken, section).error ?? '', /protobuf/)
  assert.deepEqual(decodeStream(broken + body, section), { answer: 'Hello — wörld\n```a\nx\n```', conversation: 'c_42' })
})

test('stream Markdown counts each fence once and retains unclaimed blocks and prose', () => {
  const text = 'intro\n~~~~report\nAlpha\n~~~~\n```other\nBeta\n```'
  const result = fillMarkdownOutputs(text, ['report'], [])
  assert.equal(result.ambiguous, undefined)
  assert.deepEqual(result.contents, { report: 'Alpha' })
  assert.deepEqual(fillMarkdownOutputs(text.replaceAll('\n', '\r\n'), ['report'], []), result)
  assert.equal(result.outside, 'intro```otherBeta```'.length)
  assert.deepEqual(fillMarkdownOutputs(text + '\n~~~~report\nGamma\n~~~~', ['report'], []).ambiguous, { slot: 'report', blocks: 2 })
  assert.deepEqual(fillMarkdownOutputs('~~~~report\nAlpha', ['report'], []).missing, ['report'])
  const ordered = fillMarkdownOutputs('intro\n~~~~\nAlpha\n~~~~', ['report'], [], { inOrder: true })
  assert.deepEqual(ordered.contents, { report: 'Alpha' })
  assert.equal(ordered.outside, 'intro'.length)
})
