/** The citation check (research.citation-check) against a local HTTP server and the real Artifact store over in-memory tables. */
import assert from 'node:assert/strict'
import { chmodSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { createServer, type Server } from 'node:http'
import { createServer as createNetServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import type { Artifacts } from '@system/artifacts/contract'
import { Capabilities } from '@system/work'
import {
  CITATION_CRITERIA_KIND,
  citationCheck,
  citationCheckV10,
  type CitationOptions,
  citationCriteriaSchema,
  looseMatch,
  normalize,
} from '../src/citations.ts'
import { RUN, store, producer } from './support.ts'

/** The test listener is on 127.0.0.1, an internal address: the verifier may fetch it only when told so. */
const LOCAL = { internalHosts: ['127.0.0.1'] }

let server: Server

let base = ''
let duplicateFixtureRequests = 0

before(async () => {
  server = createServer((req, res) => {
    if (req.url === '/article') {
      res.writeHead(200, { 'content-type': 'text/html' })
      res.end(
        '<html><body><p>System verifies <b>citations</b>&nbsp;exactly &amp; carefully.</p><script>var hidden = "secret quote here"</script></body></html>',
      )
    } else if (req.url === '/paris') {
      res.writeHead(200, { 'content-type': 'text/html' })
      res.end(
        '<p>Its capital, largest city and main cultural and economic centre is <a href="/wiki/Paris">Paris</a>, with a metropolitan population of over 13 million.</p>',
      )
    } else if (req.url === '/ent') {
      res.writeHead(200, { 'content-type': 'text/html' })
      res.end('<p>We don&#8217;t guess the value &mdash; we measure it. Also &#x27;quoted&#x27; caf&eacute; &hellip; done.</p>')
    } else if (req.url === '/lt') {
      res.writeHead(200, { 'content-type': 'text/html' })
      res.end('<p>the check is x &lt; y and z &gt; w in general</p>')
    } else if (req.url === '/amp-lt') {
      res.writeHead(200, { 'content-type': 'text/html' })
      res.end('<p>write &amp;lt; for a less-than sign in html</p>')
    } else if (req.url === '/duplicate-fixture') {
      duplicateFixtureRequests++
      res.writeHead(200, { 'content-type': 'text/plain' })
      res.end('A measurement was recorded at noon.')
    } else if (req.url === '/france') {
      res.writeHead(200, { 'content-type': 'text/html' })
      res.end('<p>Paris is the capital and most populous city of France.</p>')
    } else if (req.url === '/code-plain' || req.url === '/code-html' || req.url === '/code-bare') {
      if (req.url === '/code-bare') res.writeHead(200)
      else res.writeHead(200, { 'content-type': req.url === '/code-plain' ? 'text/plain; charset=utf-8' : 'text/html' })
      res.end('if (a < b) {\n  // Paris is the capital and largest city of France.\n  run()\n} else if (c > d) {}\n')
    } else if (req.url?.startsWith('/cs-')) {
      // Charset cases: bytes are latin-1 / windows-1252 (0xE9 is é, 0x92 a curly apostrophe).
      const meta = (c: string) => `<html><head><meta charset="${c}"></head><body><p>`
      const pages: Record<string, [string | undefined, Buffer]> = {
        '/cs-latin1': [
          'text/html; charset=iso-8859-1',
          Buffer.from([...Buffer.from('<p>caf'), 0xe9, ...Buffer.from(' soci'), 0xe9, ...Buffer.from('t quote text here</p>')]),
        ],
        '/cs-1252': ['text/html; charset=windows-1252', Buffer.from([...Buffer.from('<p>the owner'), 0x92, ...Buffer.from('s society quote text here</p>')])],
        '/cs-meta': [
          'text/html',
          Buffer.from([...Buffer.from(`${meta('iso-8859-1')}caf`), 0xe9, ...Buffer.from(' soci'), 0xe9, ...Buffer.from('t quote text here</p>')]),
        ],
        '/cs-conflict': [
          'text/html; charset=iso-8859-1',
          Buffer.from([...Buffer.from(`${meta('utf-8')}caf`), 0xe9, ...Buffer.from(' soci'), 0xe9, ...Buffer.from('t quote text here</p>')]),
        ],
        '/cs-unknown': ['text/html; charset=no-such-charset', Buffer.from('<p>café sociét quote text here</p>')],
        '/cs-utf8': ['text/html', Buffer.from('<p>café sociét quote text here</p>')],
      }
      const [type, body] = pages[req.url]!
      res.writeHead(200, type ? { 'content-type': type } : {})
      res.end(body)
    } else if (req.url === '/pdf') {
      res.writeHead(200, { 'content-type': 'application/pdf' })
      res.end('%PDF-1.4 Paris is the capital and largest city of France.')
    } else if (req.url === '/pdf-quote') {
      res.writeHead(200, { 'content-type': 'application/pdf' })
      res.end(readFileSync(new URL('./fixtures/quote.pdf', import.meta.url)))
    } else if (req.url?.startsWith('/big-')) {
      // 2 MiB is the default maxBytes of the criteria the verifier pins itself.
      const max = 2 * 1024 * 1024
      const quote = 'Paris is the capital and largest city of France.'
      const filler = (n: number) => 'zebra '.repeat(Math.ceil(n / 6)).slice(0, n)
      const bodies: Record<string, string> = {
        '/big-late': `${filler(max + 100)} ${quote}`,
        '/big-early': `${quote} ${filler(max + 100)}`,
        '/big-exact': filler(max),
        '/big-plus1': filler(max + 1),
      }
      res.writeHead(200, { 'content-type': 'text/plain' })
      res.end(bodies[req.url])
    } else if (req.url === '/multiple') {
      res.writeHead(300)
      res.end()
    } else if (req.url === '/forbidden') {
      res.writeHead(403)
      res.end('no bots')
    } else {
      res.writeHead(404)
      res.end('not found')
    }
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  base = `http://127.0.0.1:${(server.address() as { port: number }).port}`
})

after(() => {
  server.close()
})

async function sources(artifacts: Artifacts, raw: unknown): Promise<string> {
  // citations-v7 needs `answered: "full"`; a test that is not about it leaves it to this default.
  const json = typeof raw === 'object' && raw !== null && !Array.isArray(raw) && !('answered' in raw) ? { answered: 'full', ...raw } : raw
  return (
    await artifacts.putBytes({
      kind: 'file',
      schemaVersion: 1,
      data: Buffer.from(JSON.stringify(json)),
      mediaType: 'application/json',
      classification: 'public',
      producer,
    })
  ).id
}

/** `criteria` pins other criteria content instead of the verifier's own defaults. */
async function cite(json: unknown, pinned?: Record<string, unknown>) {
  const artifacts = store()
  const verifier = citationCheck(artifacts, LOCAL)
  const criteria = pinned
    ? (await artifacts.put({ ...CITATION_CRITERIA_KIND, content: pinned, classification: 'public', producer })).id
    : await verifier.criteria({ capability: 'research.citation-check', name: 'citations-v7', operatorId: 't' })
  const subject = await sources(artifacts, json)
  const result = await verifier.verify({ workId: 'w', attemptId: `${RUN}-a`, stepId: 'citations', capability: 'research.citation-check', subject, criteria })
  const evidence = artifacts.get(result.evidence[0]!)
  return {
    result,
    evidence:
      evidence.state === 'stored'
        ? (evidence.envelope.content as {
            problems: string[]
            minConfirmedRatio?: number
            confirmedRatio?: number
            results: { found: boolean; status: number | null; contentHash?: string }[]
          })
        : undefined,
  }
}

/** A listener counting the requests that reach it, and a page on `base` redirecting to it. */
async function withListener(run: (hits: string[], port: number) => Promise<void>) {
  const hits: string[] = []
  const listener = createServer((req, res) => {
    hits.push(req.url ?? '')
    res.writeHead(200)
    res.end('System verifies citations')
  })
  await new Promise<void>((r) => listener.listen(0, '127.0.0.1', r))
  try {
    await run(hits, (listener.address() as { port: number }).port)
  } finally {
    listener.close()
  }
}

async function citeWith(options: CitationOptions | undefined, url: string) {
  const artifacts = store()
  const verifier = citationCheck(artifacts, options)
  const criteria = await verifier.criteria({ capability: 'research.citation-check', name: 'citations-v7', operatorId: 't' })
  const subject = await sources(artifacts, { sources: [{ id: 's1', url, quote: 'system verifies citations', claims: ['c'] }] })
  const result = await verifier.verify({ workId: 'w', attemptId: `${RUN}-a`, stepId: 'citations', capability: 'research.citation-check', subject, criteria })
  const evidence = artifacts.get(result.evidence[0]!)
  return {
    result,
    results: (evidence.state === 'stored' ? evidence.envelope.content : { results: [] }) as { results: { status: number | null; error?: string }[] },
  }
}

test('a URL on an internal address is not fetched: unreachable, internal address, no request reaches the listener', async () => {
  await withListener(async (hits, port) => {
    const { result, results } = await citeWith(undefined, `http://127.0.0.1:${port}/x`)
    assert.equal(result.verdict, 'inconclusive')
    assert.match(results.results[0]!.error ?? '', /internal address/)
    assert.equal(results.results[0]!.status, null)
    assert.deepEqual(hits, [])
  })
})

test('a redirect to a local listener is not followed: no request reaches the listener', async () => {
  await withListener(async (hits, port) => {
    const redirector = createServer((_req, res) => {
      res.writeHead(302, { location: `http://localhost:${port}/secret` })
      res.end()
    })
    await new Promise<void>((r) => redirector.listen(0, '127.0.0.1', r))
    try {
      // A resolver in code: the redirector's address reads as public, `localhost` as what it is.
      const resolve = async (host: string) => (host === 'localhost' ? ['127.0.0.1'] : ['93.184.216.34'])
      const { results } = await citeWith({ resolve }, `http://127.0.0.1:${(redirector.address() as { port: number }).port}/go`)
      assert.match(results.results[0]!.error ?? '', /internal address/)
      assert.deepEqual(hits, [])
    } finally {
      redirector.close()
    }
  })
})

test('internal addresses of every kind are refused, a relative redirect to a public page is followed, a redirect loop ends', async () => {
  const addresses = [
    '127.0.0.1',
    '127.1.2.3',
    '10.0.0.1',
    '172.16.0.1',
    '172.31.255.1',
    '192.168.1.1',
    '169.254.169.254',
    '0.0.0.0',
    '::1',
    '::',
    'fe80::1',
    'fc00::1',
    'fd12:3456::1',
    '::ffff:127.0.0.1',
    '::ffff:10.0.0.1',
    '::ffff:7f00:1',
  ]
  for (const address of addresses) {
    const { results } = await citeWith({ resolve: async () => [address] }, 'http://example.test/x')
    assert.match(results.results[0]!.error ?? '', /internal address/, address)
  }
  // One internal address among several is enough.
  assert.match(
    (await citeWith({ resolve: async () => ['93.184.216.34', '10.0.0.1'] }, 'http://example.test/x')).results.results[0]!.error ?? '',
    /internal address/,
  )
  // The allow list lets a named internal host through.
  assert.equal((await citeWith({ resolve: async () => ['10.0.0.1'], internalHosts: ['127.0.0.1'] }, `${base}/article`)).result.verdict, 'pass')
  // A relative redirect to a public page is followed; a loop ends.
  const site = createServer((req, res) => {
    if (req.url === '/a') {
      res.writeHead(301, { location: '/article' })
      res.end()
    } else if (req.url === '/article') {
      res.writeHead(200)
      res.end('System verifies citations')
    } else {
      res.writeHead(302, { location: req.url })
      res.end()
    }
  })
  await new Promise<void>((r) => site.listen(0, '127.0.0.1', r))
  const port = (site.address() as { port: number }).port
  try {
    const pub = { resolve: async () => ['93.184.216.34'] }
    assert.equal((await citeWith(pub, `http://127.0.0.1:${port}/a`)).result.verdict, 'pass')
    assert.match((await citeWith(pub, `http://127.0.0.1:${port}/loop`)).results.results[0]!.error ?? '', /redirect/)
  } finally {
    site.close()
  }
})

test('carrier-grade NAT, benchmarking, multicast, reserved and NAT64 addresses are refused, and the addresses just outside those ranges are not', async () => {
  for (const address of [
    '100.64.0.1',
    '100.100.100.200',
    '100.127.255.255',
    '192.0.0.1',
    '198.18.0.1',
    '198.19.255.255',
    '224.0.0.1',
    '240.0.0.1',
    '255.255.255.255',
    'ff02::1',
    '64:ff9b::7f00:1',
    '64:ff9b::a00:1',
    '::ffff:100.64.0.1',
  ]) {
    const { results } = await citeWith({ resolve: async () => [address] }, 'http://example.test/x')
    assert.match(results.results[0]!.error ?? '', /internal address/, address)
  }
  assert.equal((await citeWith({ resolve: async () => ['100.64.0.1'], internalHosts: ['100.64.0.1'] }, `${base}/article`)).result.verdict, 'pass')
  for (const address of [
    '100.63.255.255',
    '100.128.0.0',
    '198.17.255.255',
    '198.20.0.0',
    '223.255.255.255',
    '64:ff9b::5db8:d822',
    '93.184.216.34',
    '2606:2800:220:1::1',
  ]) {
    const { results } = await citeWith({ resolve: async () => [address] }, 'http://127.0.0.1:1/x')
    assert.doesNotMatch(results.results[0]!.error ?? '', /internal address/, address)
  }
})

test('a quote found at its URL passes, ignoring markup, entities, case and whitespace; evidence keeps the page hash', async () => {
  const { result, evidence } = await cite({
    sources: [{ id: 's1', url: `${base}/article`, quote: 'system verifies CITATIONS exactly & carefully', claims: ['c'] }],
  })
  assert.equal(result.verdict, 'pass', result.reason)
  assert.equal(evidence?.results[0]?.status, 200)
  assert.match(evidence?.results[0]?.contentHash ?? '', /^sha256:/)
})

// 0 of 1 confirmed is below the default ratio of 0.5, so a lone unconfirmed source fails the Work.
test('a quote not on the page, or only inside a script, is not confirmed: fail when it is the only source', async () => {
  assert.equal((await cite({ sources: [{ id: 's1', url: `${base}/article`, quote: 'a sentence the page never says', claims: ['c'] }] })).result.verdict, 'fail')
  assert.equal((await cite({ sources: [{ id: 's1', url: `${base}/article`, quote: 'secret quote here', claims: ['c'] }] })).result.verdict, 'fail')
})

test('an unreachable or missing page is inconclusive', async () => {
  assert.equal((await cite({ sources: [{ id: 's1', url: `${base}/gone`, quote: 'system verifies citations', claims: ['c'] }] })).result.verdict, 'inconclusive')
  const closed = await cite({ sources: [{ id: 's1', url: 'http://127.0.0.1:1/x', quote: 'system verifies citations', claims: ['c'] }] })
  assert.equal(closed.result.verdict, 'inconclusive')
  assert.equal(closed.evidence?.results[0]?.status, null)
})

test('an unknown criteria version, citations-v1 among them, is refused at admission and gives an error verdict, never a pass', async () => {
  const artifacts = store()
  const verifier = citationCheck(artifacts, LOCAL)
  const subject = await sources(artifacts, { sources: [{ id: 's1', url: `${base}/article`, quote: 'system verifies citations', claims: ['c'] }] })
  for (const name of ['citations-v1', 'citations-v10', 'v1']) {
    await assert.rejects(
      verifier.criteria({ capability: 'research.citation-check', name, operatorId: 't' }),
      /unknown criteria .* known: citations-v7, citations-v8, citations-v9$/,
      name,
    )
    // Criteria already pinned under that name (a Work admitted before its removal), with or without the loose-match setting.
    for (const extra of [{}, { minWordMatch: 0.8 }]) {
      const criteria = (
        await artifacts.put({
          ...CITATION_CRITERIA_KIND,
          content: { name, minSources: 1, minQuoteChars: 8, fetchTimeoutMs: 20_000, maxBytes: 1 << 20, ...extra },
          classification: 'public',
          producer,
        })
      ).id
      const result = await verifier.verify({
        workId: 'w',
        attemptId: `${RUN}-a`,
        stepId: 'citations',
        capability: 'research.citation-check',
        subject,
        criteria,
      })
      assert.equal(result.verdict, 'error', name)
      assert.match(result.reason, /unknown criteria/)
    }
  }
})

test('citeretire: a stored criteria Artifact of a retired citations version gives an error verdict, never a pass', async () => {
  const artifacts = store()
  const verifier = citationCheck(artifacts, LOCAL)
  const subject = await sources(artifacts, {
    answered: 'full',
    sources: [{ id: 's1', url: `${base}/article`, quote: 'system verifies citations', claims: ['c'] }],
  })
  for (const name of ['citations-v2', 'citations-v3', 'citations-v4', 'citations-v5', 'citations-v6']) {
    await assert.rejects(
      verifier.criteria({ capability: 'research.citation-check', name, operatorId: 't' }),
      /unknown criteria .* known: citations-v7, citations-v8, citations-v9$/,
      name,
    )
    const criteria = (
      await artifacts.put({
        ...CITATION_CRITERIA_KIND,
        content: { name, minWordMatch: 0.8, minSources: 1, minQuoteChars: 8, fetchTimeoutMs: 20_000, maxBytes: 1 << 20 },
        classification: 'public',
        producer,
      })
    ).id
    const result = await verifier.verify({ workId: 'w', attemptId: `${RUN}-a`, stepId: 'citations', capability: 'research.citation-check', subject, criteria })
    assert.equal(result.verdict, 'error', name)
    assert.match(result.reason, /unknown criteria .* known: citations-v7, citations-v8, citations-v9$/)
  }
})

test('a malformed sources file, no sources, or an empty quote fails', async () => {
  assert.equal((await cite({ sources: [] })).result.verdict, 'fail')
  assert.equal((await cite({ sources: [{ id: 's1', url: 'ftp://x/y', quote: 'long enough quote', claims: ['c'] }] })).result.verdict, 'fail')
  assert.equal((await cite({ sources: [{ id: 's1', url: `${base}/article`, quote: 'short', claims: ['c'] }] })).result.verdict, 'fail')
  assert.equal((await cite({ sources: [{ id: 's1', url: `${base}/article`, quote: 'system verifies citations', claims: [] }] })).result.verdict, 'fail')
  assert.equal((await cite('not an object')).result.verdict, 'fail')
})

/** Like `cite`, with the `citations-v7` criteria the verifier pins itself, and the report as a second input when given. */
async function citeV2(json: unknown, report?: string, name = 'citations-v7') {
  const artifacts = store()
  const verifier = (name === 'citations-v10' ? citationCheckV10 : citationCheck)(artifacts, LOCAL)
  const criteria = await verifier.criteria({ capability: verifier.ref, name, operatorId: 't' })
  const subject = await sources(artifacts, json)
  const reportId =
    report === undefined
      ? undefined
      : (
          await artifacts.putBytes({
            kind: 'file',
            schemaVersion: 1,
            data: Buffer.from(report),
            mediaType: 'text/markdown',
            classification: 'public',
            producer,
          })
        ).id
  const result = await verifier.verify({
    workId: 'w',
    attemptId: `${RUN}-a`,
    stepId: 'citations',
    capability: verifier.ref,
    subject,
    criteria,
    ...(reportId ? { inputs: { report: reportId } } : {}),
  })
  const evidence = artifacts.get(result.evidence[0]!)
  return {
    result,
    evidence:
      evidence.state === 'stored'
        ? (evidence.envelope.content as {
            problems: string[]
            confirmedRatio?: number
            results: { id: string; status?: number | null; found: boolean; readable?: boolean; wordRatio?: number; passage?: string }[]
          })
        : undefined,
  }
}

const parisQuote = 'Its capital, largest city and main cultural and economic centre is Paris.'

const franceQuote = 'Paris is the capital and largest city of France.'

test('v7: the shortened and the reworded canary quotes pass', async () => {
  for (const [path, quote] of [
    ['paris', parisQuote],
    ['france', franceQuote],
  ] as const) {
    const json = { sources: [{ id: 's1', url: `${base}/${path}`, quote, claims: ['c'] }] }
    const v2 = await citeV2(json)
    assert.equal(v2.result.verdict, 'pass', v2.result.reason)
    assert.ok((v2.evidence?.results[0]?.wordRatio ?? 0) >= 0.8)
    assert.match(v2.evidence?.results[0]?.passage ?? '', /paris/)
    assert.ok((v2.evidence?.results[0]?.passage ?? '').length <= 300)
  }
})

test('v7: a quote of other words is not confirmed; the reason names the source with its ratio', async () => {
  const { result, evidence } = await citeV2({
    sources: [{ id: 's1', url: `${base}/france`, quote: 'Berlin is the largest metropolis on the river Spree', claims: ['c'] }],
  })
  assert.equal(result.verdict, 'fail')
  assert.match(result.reason, /s1 \(HTTP 200, 22% of the quote/)
  assert.equal(evidence?.results[0]?.found, false)
})

test('v7: the words must come in order', async () => {
  const { evidence } = await citeV2({
    sources: [{ id: 's1', url: `${base}/france`, quote: 'France of city populous most and capital the is Paris', claims: ['c'] }],
  })
  assert.equal(evidence?.results[0]?.found, false)
})

test('v7: a report citing [s2] with only s1 in sources fails, naming s2', async () => {
  const { result } = await citeV2(
    { sources: [{ id: 's1', url: `${base}/france`, quote: franceQuote, claims: ['c'] }] },
    'Paris is the capital [s1]. It is big [s2].',
  )
  assert.equal(result.verdict, 'fail')
  assert.match(result.reason, /s2/)
  assert.doesNotMatch(result.reason, /s1/)
})

test('v7: a source the report never cites fails, naming it; Markdown links are not citations', async () => {
  const two = {
    sources: [
      { id: 's1', url: `${base}/france`, quote: franceQuote, claims: ['c'] },
      { id: 's2', url: `${base}/paris`, quote: parisQuote, claims: ['c'] },
    ],
  }
  const unused = await citeV2(two, 'Paris is the capital [s1]. See [the guide](https://example.com).')
  assert.equal(unused.result.verdict, 'fail')
  assert.match(unused.result.reason, /s2/)
  assert.equal((await citeV2(two, 'Paris [s1] [s2], [s1].')).result.verdict, 'pass')
})

test('v7: a 403 source is unreadable, not wrong: with one confirmed readable source it passes', async () => {
  const { result, evidence } = await citeV2({
    sources: [
      { id: 's1', url: `${base}/france`, quote: franceQuote, claims: ['c'] },
      { id: 's2', url: `${base}/forbidden`, quote: parisQuote, claims: ['c'] },
    ],
  })
  assert.equal(result.verdict, 'pass', result.reason)
  assert.equal(evidence?.confirmedRatio, 1)
  assert.equal(evidence?.results[1]?.readable, false)
  assert.match(result.reason, /s2 \(HTTP 403/)
})

test('v7: when no source is readable the verdict is inconclusive', async () => {
  const { result, evidence } = await citeV2({
    sources: [
      { id: 's1', url: `${base}/forbidden`, quote: franceQuote, claims: ['c'] },
      { id: 's2', url: 'http://127.0.0.1:1/x', quote: parisQuote, claims: ['c'] },
    ],
  })
  assert.equal(result.verdict, 'inconclusive')
  assert.equal(evidence?.confirmedRatio, undefined)
})

test('normalize folds markup, entities, typographic quotes and whitespace', () => {
  assert.equal(normalize('<p>It’s  &quot;A&quot;\n<b>B</b></p>'), 'it\'s "a" b')
})

/** The previous release's tag removal, verbatim: the reference the linear form must equal. */
const oldNormalize = (text: string, html = true): string => {
  const INLINE = /<\/?(?:a|abbr|b|bdi|bdo|cite|code|data|dfn|em|i|kbd|mark|q|s|samp|small|span|strong|sub|sup|time|u|var)(?:\s[^>]*)?>/gi
  const marked = text.replace(/\[([^\]]*)\]\([^)\s]*\)/g, '$1').replace(/[`*_]/g, '')
  const tagless = html
    ? marked
        .replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ')
        .replace(INLINE, '')
        .replace(/<[^>]+>/g, ' ')
    : marked
  return tagless
    .replace(/&nbsp;|&#160;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;|&#34;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[–—]/g, '-')
    .replace(/[\s|]+/g, ' ')
    .replace(/ ([,.;:!?)])/g, '$1')
    .trim()
    .toLowerCase()
}

test('normalize gives the same text as the tag regexes on generated inputs and takes linear time on unclosed tags', () => {
  let seed = 12345
  const next = (n: number) => {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff
    return (seed >>> 8) % n
  }
  const pieces = [
    '<',
    '>',
    '/',
    ' ',
    '"',
    "'",
    'a',
    'b',
    'x',
    'script',
    'style',
    'SCRIPT',
    'Style',
    '</script>',
    '</style>',
    '<script',
    '<style',
    '<a ',
    '</a>',
    '<b>',
    '<span ',
    '\n',
    'abbr',
    'i',
    's',
  ]
  for (let n = 0; n < 6000; n++) {
    let text = ''
    for (let k = next(14); k > 0; k--) text += pieces[next(pieces.length)]
    for (const html of [true, false]) assert.equal(normalize(text, html), oldNormalize(text, html), JSON.stringify(text))
  }
  for (const unit of ['<a ', '<script ', '<style ', '<', '</script', '<span x="', '<a>< ']) {
    const page = unit.repeat(Math.ceil(2_000_000 / unit.length))
    const started = Date.now()
    normalize(page)
    assert.ok(Date.now() - started < 2000, `${JSON.stringify(unit)} took ${Date.now() - started} ms`)
  }
  const small = '<a '.repeat(300) + '<script '.repeat(300)
  assert.equal(normalize(small), oldNormalize(small))
})

test('normalize drops Markdown code and emphasis marks and keeps link text (real cases from held research Works)', () => {
  // The Worker read pages as Markdown; the page text is rendered, so the marks must not matter.
  assert.equal(normalize('the `"input"` field'), normalize('the "input" field'))
  assert.equal(normalize('**bold** and *italic* and __strong__ and _em_'), 'bold and italic and strong and em')
  assert.equal(normalize('see [the guide](https://example.com/a_b?x=1) now'), 'see the guide now')
  assert.equal(normalize('[`fetch`](https://example.com) returns **`ok`**'), 'fetch returns ok')
})

test('normalize finds a quote whose punctuation follows a link (France, Wikipedia)', () => {
  const page =
    '<p>Its capital, largest city and main cultural and economic centre is <a href="/wiki/Paris">Paris</a>, with a metropolitan population of over 13 million.</p>'
  const quote = 'Its capital, largest city and main cultural and economic centre is Paris, with a metropolitan population of over 13 million.'
  assert.ok(normalize(page).includes(normalize(quote)))
})

test('normalize finds a quote that ends a link before a full stop (Paris, Wikipedia)', () => {
  const page =
    '<p>As the capital of France, Paris is the seat of France\'s national government<a href="#cite">.</a> As the capital of France, Paris is the seat of France\'s <a href="/wiki/Government">national government</a>.</p>'
  const quote = "As the capital of France, Paris is the seat of France's national government."
  assert.ok(normalize(page).includes(normalize(quote)))
  assert.ok(normalize('see (<a href="/x">this</a> ) one').includes(normalize('see (this) one')))
})

test('normalize treats inline elements as no word boundary (RFC 9113, RFC 9001)', () => {
  const tcp = '<p>HTTP/2 runs over a TCP connection\n (<span>[<a href="#RFC0793" class="xref">TCP</a>]</span>).</p>'
  assert.ok(normalize(tcp).includes(normalize('runs over a TCP connection ([TCP]).')))
  const alpn = '<p>negotiated <span>in TLS</a></span> [<a href="#TLS-ALPN" class="xref">TLS-ALPN</a>].</p>'
  assert.ok(normalize(alpn).includes(normalize('in TLS [TLS-ALPN].')))
  const quic = '<p>TLS 1.3 <span>[<a href="#TLS13" class="xref">TLS13</a>]</span> is used with QUIC.</p>'
  assert.ok(normalize(quic).includes(normalize('TLS 1.3 [TLS13] is used with QUIC.')))
})

test('normalize keeps block elements as word boundaries', () => {
  assert.ok(!normalize('<p>alpha</p><p>beta</p>').includes(normalize('alphabeta')))
  assert.ok(normalize('<p>alpha</p><p>beta</p>').includes(normalize('alpha beta')))
})

test('normalize reads a Markdown table cell separator as whitespace (France infobox)', () => {
  const page = '<tr><th>Capital and largest city</th><td><a href="/wiki/Paris">Paris</a> (de facto)</td></tr>'
  const quote = 'Capital and largest city | Paris (de facto)'
  assert.ok(normalize(page).includes(normalize(quote)))
})

test('normalize does not find a quote with different words', () => {
  const page = '<p>The capital is <a href="/wiki/Paris">Paris</a>, with many people.</p>'
  assert.ok(!normalize(page).includes(normalize('The capital is Lyon, with many people.')))
})

test('a quote that differs from the page only in Markdown formatting is found', async () => {
  const { result } = await cite({
    sources: [{ id: 's1', url: `${base}/article`, quote: '**System** verifies [`citations`](https://example.com/x) _exactly_', claims: ['c'] }],
  })
  assert.equal(result.verdict, 'pass', result.reason)
})

const twoOfThree = () => ({
  sources: [
    { id: 's1', url: `${base}/article`, quote: 'system verifies citations', claims: ['c'] },
    { id: 's2', url: `${base}/article`, quote: 'exactly & carefully', claims: ['c'] },
    { id: 's3', url: `${base}/gone`, quote: 'a quote on a missing page', claims: ['c'] },
  ],
})

const threeReadable = () => ({
  sources: [...twoOfThree().sources.slice(0, 2), { id: 's3', url: `${base}/article`, quote: 'system verifies zebra quartz mango violin', claims: ['c'] }],
})

const criteriaWith = (extra: Record<string, unknown>) => ({
  name: 'citations-v7',
  minWordMatch: 0.8,
  minSources: 1,
  minQuoteChars: 8,
  fetchTimeoutMs: 20_000,
  maxBytes: 1 << 20,
  ...extra,
})

test('2 of 3 readable confirmed passes at the default 0.5, naming the unconfirmed source; evidence has ratio and threshold', async () => {
  const { result, evidence } = await cite(threeReadable())
  assert.equal(result.verdict, 'pass', result.reason)
  assert.match(result.reason, /2 of 3/)
  assert.match(result.reason, /s3 \(HTTP 200, 33% of the quote's words/)
  assert.doesNotMatch(result.reason, /s1 |s2 /)
  assert.equal(evidence?.minConfirmedRatio, 0.5)
  assert.equal(evidence?.confirmedRatio, 2 / 3)
})

test('2 of 3 readable confirmed fails at 1.0, and the reason still lists the unconfirmed source', async () => {
  const { result, evidence } = await cite(threeReadable(), criteriaWith({ minConfirmedRatio: 1 }))
  assert.equal(result.verdict, 'fail')
  assert.match(result.reason, /s3/)
  assert.equal(evidence?.minConfirmedRatio, 1)
})

test('an unreadable page is not counted: 2 readable confirmed and one 404 pass', async () => {
  const { result, evidence } = await cite(twoOfThree(), criteriaWith({ minConfirmedRatio: 1 }))
  assert.equal(result.verdict, 'pass', result.reason)
  assert.match(result.reason, /unreadable, not counted: s3/)
  assert.equal(evidence?.confirmedRatio, 1)
})

/** A loopback port nothing listens on (port 1 is a fetch-restricted "bad port", which fails without a code). */
const closedPort = () =>
  new Promise<number>((resolve) => {
    const s = createNetServer().listen(0, '127.0.0.1', () => {
      const { port } = s.address() as { port: number }
      s.close(() => resolve(port))
    })
  })

test('the reason names every unconfirmed source with why: quote not found, or unreadable', async () => {
  const port = await closedPort()
  const { result } = await cite(
    {
      sources: [
        { id: 'ok', url: `${base}/article`, quote: 'system verifies citations', claims: ['c'] },
        { id: 'nf', url: `${base}/article`, quote: 'system verifies zebra quartz mango violin', claims: ['c'] },
        { id: 'ff', url: `http://127.0.0.1:${port}/x`, quote: 'system verifies citations', claims: ['c'] },
      ],
    },
    criteriaWith({ minConfirmedRatio: 0.3 }),
  )
  assert.equal(result.verdict, 'pass', result.reason)
  assert.match(result.reason, /nf \(HTTP 200, 33% of the quote's words/)
  assert.match(result.reason, /unreadable, not counted: ff \(fetch failed: ECONNREFUSED\)/)
})

test('a ratio outside 0 to 1 is not valid criteria', () => {
  assert.equal(citationCriteriaSchema.safeParse(criteriaWith({ minConfirmedRatio: 1.5 })).success, false)
  assert.equal(citationCriteriaSchema.safeParse(criteriaWith({ minConfirmedRatio: 0 })).success, true)
})

const codeReport = 'Paris is the capital [s1]. Optional chaining `a?.[1]` is unrelated.\n\n```js\nconst x = a?.[1]\n```\n'

const oneSource = () => ({ sources: [{ id: 's1', url: `${base}/france`, quote: franceQuote, claims: ['c'] }] })

test('v7: brackets inside inline code and fenced blocks are not source ids', async () => {
  const v7 = await citeV2(oneSource(), codeReport)
  assert.equal(v7.result.verdict, 'pass', v7.result.reason)
})

test('v7: a prose [s9] not in sources still fails, and a citation only inside code does not count', async () => {
  const bad = await citeV2(oneSource(), `${codeReport}\nAlso [s9].`)
  assert.equal(bad.result.verdict, 'fail')
  assert.match(bad.result.reason, /\[s9\], not in sources/)
  const hidden = await citeV2(oneSource(), 'See `[s1]` only.')
  assert.equal(hidden.result.verdict, 'fail')
  assert.match(hidden.result.reason, /sources not cited in the report: s1/)
})

test('i-45: every non-pass citation verdict carries failure kind check, check citations and its cause code; a pass carries none', async () => {
  const check = (cause: string) => ({ kind: 'check', check: 'citations', cause })
  const report = 'A [s1] and B [s2].'
  const one = (quote: string, url = `${base}/france`) => ({ answered: 'full', sources: [{ id: 's1', url, quote, claims: ['c'] }] })
  const two = (quote2: string) => ({
    answered: 'full',
    sources: [
      { id: 's1', url: `${base}/france`, quote: franceQuote, claims: ['c'] },
      { id: 's2', url: `${base}/paris`, quote: quote2, claims: ['c'] },
    ],
  })
  const file = await citeV2('not an object', undefined, 'citations-v7')
  assert.equal(file.result.verdict, 'fail')
  assert.deepEqual(file.result.failure, check('sources-file'))
  const empty = await citeV2(two('zebra quartz mango violin'), report, 'citations-v7')
  assert.equal(empty.result.verdict, 'fail')
  assert.deepEqual(empty.result.failure, check('no-quote-words'))
  const unreadable = await citeV2(one(franceQuote, `${base}/forbidden`), 'A [s1].', 'citations-v7')
  assert.equal(unreadable.result.verdict, 'inconclusive')
  assert.deepEqual(unreadable.result.failure, check('unreadable'))
  const below = await citeV2(one('Paris is the zebra quartz mango violin'), 'A [s1].', 'citations-v7')
  assert.equal(below.result.verdict, 'fail')
  assert.deepEqual(below.result.failure, check('below-ratio'))
  const pass = await citeV2(one(franceQuote), 'A [s1].', 'citations-v7')
  assert.equal(pass.result.verdict, 'pass', pass.result.reason)
  assert.equal('failure' in pass.result, false)
})

test('citations-v7 fails below the ratio and keeps its other verdicts', async () => {
  const check = (cause: string) => ({ kind: 'check', check: 'citations', cause })
  const src = (id: string, url: string, quote: string) => ({ id, url, quote, claims: ['c'] })
  const hit = src('s1', `${base}/article`, 'system verifies citations')
  // Partly found: some of the words, below minWordMatch, none missing entirely.
  const part = (id: string) => src(id, `${base}/france`, 'Paris is the zebra quartz mango violin')
  const report = 'A [s1] B [s2] C [s3].'
  const a = { answered: 'full', sources: [hit, part('s2'), part('s3')] }
  const v7 = await citeV2(a, report, 'citations-v7')
  assert.equal(v7.result.verdict, 'fail', v7.result.reason)
  assert.deepEqual(v7.result.failure, check('below-ratio'))
  // (b) all confirmed: pass.
  const b = await citeV2({ answered: 'full', sources: [hit] }, 'A [s1].', 'citations-v7')
  assert.equal(b.result.verdict, 'pass', b.result.reason)
  // (c) none readable: inconclusive unreadable.
  const c = await citeV2({ answered: 'full', sources: [src('s1', `${base}/forbidden`, franceQuote)] }, 'A [s1].', 'citations-v7')
  assert.equal(c.result.verdict, 'inconclusive')
  assert.deepEqual(c.result.failure, check('unreadable'))
  // (d) zero quote words come first.
  const d = await citeV2({ answered: 'full', sources: [hit, src('s2', `${base}/france`, 'zebra quartz mango violin')] }, 'A [s1] B [s2].', 'citations-v7')
  assert.equal(d.result.verdict, 'fail')
  assert.deepEqual(d.result.failure, check('no-quote-words'))
  // (e) malformed file.
  const e = await citeV2('not an object', undefined, 'citations-v7')
  assert.equal(e.result.verdict, 'fail')
  assert.deepEqual(e.result.failure, check('sources-file'))
})

test('citations-v7: a PDF body and a 300 without Location are unreadable and not counted', async () => {
  const three = (name: string) => ({
    answered: 'full',
    sources: [
      { id: 's1', url: `${base}/france`, quote: franceQuote, claims: ['c'] },
      { id: 's2', url: `${base}/pdf`, quote: franceQuote, claims: ['c'] },
      { id: 's3', url: `${base}/multiple`, quote: franceQuote, claims: ['c'] },
    ],
  })
  const report = 'A [s1] B [s2] C [s3].'
  const v6 = await citeV2(three('citations-v7'), report, 'citations-v7')
  assert.equal(v6.result.verdict, 'pass', v6.result.reason)
  assert.match(v6.result.reason, /unreadable, not counted: s2 \(application\/pdf\), s3 \(HTTP 300 without Location\)/)
  const byId = Object.fromEntries((v6.evidence?.results ?? []).map((r) => [r.id, r]))
  assert.equal(byId.s1?.readable, true)
  assert.equal(byId.s2?.readable, false)
  assert.equal(byId.s2?.status, 200)
  assert.equal(byId.s3?.readable, false)
  assert.equal(byId.s3?.status, 300)
  // With every source unreadable the verdict is inconclusive.
  const none = await citeV2({ answered: 'full', sources: three('x').sources.slice(1) }, 'B [s2] C [s3].', 'citations-v7')
  assert.equal(none.result.verdict, 'inconclusive')
})

test('citations-v7: a quote not found on a page cut at maxBytes leaves the source unreadable, one found in the part read is confirmed', async () => {
  const two = (path: string) => ({
    answered: 'full',
    sources: [
      { id: 's1', url: `${base}/france`, quote: franceQuote, claims: ['c'] },
      { id: 's2', url: `${base}${path}`, quote: franceQuote, claims: ['c'] },
    ],
  })
  const report = 'A [s1] B [s2].'
  const byId = (r: Awaited<ReturnType<typeof citeV2>>) => Object.fromEntries((r.evidence?.results ?? []).map((x) => [x.id, x]))
  // Late quote on a cut page: unreadable, status kept, not counted, so the good source carries a pass.
  const late = await citeV2(two('/big-late'), report, 'citations-v7')
  assert.equal(late.result.verdict, 'pass', late.result.reason)
  assert.match(late.result.reason, /unreadable, not counted: s2 \(.*cut.*2097152/)
  assert.equal(byId(late).s2?.readable, false)
  assert.equal(byId(late).s2?.status, 200)
  assert.equal(byId(late).s2?.found, false)
  // With only that source nothing is readable.
  const only = await citeV2({ answered: 'full', sources: [two('/big-late').sources[1]!] }, 'B [s2].', 'citations-v7')
  assert.equal(only.result.verdict, 'inconclusive')
  // Early quote on a cut page is confirmed.
  const early = await citeV2(two('/big-early'), report, 'citations-v7')
  assert.equal(early.result.verdict, 'pass', early.result.reason)
  assert.equal(byId(early).s2?.readable, true)
  assert.equal(byId(early).s2?.found, true)
  // Exactly maxBytes is not cut (a readable miss); one byte more is.
  const exact = await citeV2(two('/big-exact'), report, 'citations-v7')
  assert.equal(byId(exact).s2?.readable, true)
  assert.equal(byId(exact).s2?.found, false)
  const plus1 = await citeV2(two('/big-plus1'), report, 'citations-v7')
  assert.equal(byId(plus1).s2?.readable, false)
})

test('citations-v7: a page in iso-8859-1 or windows-1252 or with a meta charset is decoded with it, a bad label falls back to utf-8', async () => {
  const one = (path: string, quote: string) => ({ answered: 'full', sources: [{ id: 's1', url: `${base}${path}`, quote, claims: ['c'] }] })
  const found = async (path: string, quote: string, name: string) => {
    const r = await citeV2(one(path, quote), 'A [s1].', name)
    return { verdict: r.result.verdict, found: r.evidence?.results[0]?.found, readable: r.evidence?.results[0]?.readable }
  }
  const cafe = 'café sociét quote text here'
  for (const path of ['/cs-latin1', '/cs-meta', '/cs-conflict', '/cs-unknown', '/cs-utf8']) {
    const v6 = await found(path, cafe, 'citations-v7')
    assert.equal(v6.verdict, 'pass', path)
    assert.equal(v6.found, true, path)
  }
  assert.equal((await found('/cs-1252', 'the owner\u2019s society quote text here', 'citations-v7')).verdict, 'pass')
})

test('citations-v7: numeric and named entities decode once, a quote with < and > keeps its words', async () => {
  const check = async (path: string, quote: string, name: string) => {
    const r = await citeV2(
      {
        sources: [{ id: 's1', url: `${base}${path}`, quote, claims: ['c'] }],
      },
      'A [s1].',
      name,
    )
    return { verdict: r.result.verdict, found: r.evidence?.results[0]?.found, reason: r.result.reason }
  }
  const ent = 'We don\u2019t guess the value \u2014 we measure it.'
  assert.equal((await check('/ent', ent, 'citations-v7')).found, true)
  assert.equal((await check('/ent', 'Also \u2018quoted\u2019 caf\u00e9 \u2026 done.', 'citations-v7')).found, true)
  // normalize's default decoding keeps `&#8217;` as text.
  assert.equal(normalize('don&#8217;t &mdash; x'), 'don&#8217;t &mdash; x')
  assert.equal(normalize('don&#8217;t &mdash; x', true, true), "don't - x")
  const lt = 'the check is x < y and z > w in general'
  const v6lt = await check('/lt', lt, 'citations-v7')
  assert.equal(v6lt.verdict, 'pass', v6lt.reason)
  assert.equal(v6lt.found, true)
  assert.equal(normalize(lt), 'the check is x w in general')
  assert.equal(normalize(lt, false, true), lt)
  // A quote that is a tag counts its characters for the minimum.
  const tag = await check('/lt', '<div class="x">', 'citations-v7')
  assert.doesNotMatch(tag.reason, /shorter than/)
  // One pass: &amp;lt; is the text &lt;, not <.
  assert.equal((await check('/amp-lt', 'write &lt; for a less-than sign in html', 'citations-v7')).found, true)
  assert.equal(normalize('write &amp;lt; x', false, true), 'write &lt; x')
  assert.equal(normalize('write &amp;lt; x', false), 'write < x')
  // An invalid reference stays as written; v2 to v5 normalize is unchanged.
  assert.equal(normalize('a &#1114112; b &#xD800; c', true, true), 'a &#1114112; b &#xd800; c')
  assert.equal(normalize('don&#8217;t &amp;lt;'), 'don&#8217;t <')
  assert.equal(normalize('x <b>y</b>', false, true), 'x <b>y</b>')
})

test('citetext-1: a quote that stands between a < and a later > is found on a text/plain page and on a page with no Content-Type it is matched as before; the same bytes as text/html lose their tags as before', async () => {
  const one = (path: string, name: string) => ({
    sources: [{ id: 's1', url: `${base}${path}`, quote: franceQuote, claims: ['c'] }],
  })
  for (const name of ['citations-v7']) {
    const plain = await citeV2(one('/code-plain', name), 'A [s1].', name)
    assert.equal(plain.result.verdict, 'pass', `${name}: ${plain.result.reason}`)
    // As HTML, or with no Content-Type, the tags are removed as before and the quote is not found.
    for (const path of ['/code-html', '/code-bare']) {
      const html = await citeV2(one(path, name), 'A [s1].', name)
      assert.notEqual(html.result.verdict, 'pass', `${name} ${path}`)
    }
  }
})

/** `looseMatch` as the previous release ran it, synchronously: the reference. */
function looseMatchBefore(page: string, quote: string, minWordMatch: number): { ratio: number; passage: string } {
  const WORD = /[\p{L}\p{N}]+(?:'[\p{L}\p{N}]+)*/gu
  const q = [...quote.matchAll(WORD)].map((m) => m[0])
  const words = [...page.matchAll(WORD)].map((m) => ({ word: m[0], start: m.index!, end: m.index! + m[0].length }))
  if (!q.length) return { ratio: 0, passage: '' }
  const size = Math.ceil(q.length * 1.5)
  const leading = new Set(q.slice(0, q.length - Math.ceil(q.length * minWordMatch) + 1))
  let best = { matched: 0, from: 0, to: 0 }
  for (let i = 0; i < words.length && best.matched < q.length; i++) {
    if (!leading.has(words[i]!.word)) continue
    const end = Math.min(words.length, i + size)
    let row = new Array<number>(end - i + 1).fill(0)
    for (const w of q) {
      const next = [0]
      for (let j = 1; j <= end - i; j++) next[j] = words[i + j - 1]!.word === w ? row[j - 1]! + 1 : Math.max(row[j]!, next[j - 1]!)
      row = next
    }
    const matched = row[end - i]!
    if (matched > best.matched) best = { matched, from: i, to: end }
  }
  if (!best.matched) return { ratio: 0, passage: '' }
  return { ratio: best.matched / q.length, passage: page.slice(words[best.from]!.start, words[best.to - 1]!.end).slice(0, 300) }
}

test('citation evidence never cuts a mathematical symbol in half at the passage limit', async () => {
  for (const size of [298, 299]) {
    const prefix = 'alpha '.repeat(50).slice(0, size)
    const page = `${prefix}𝛼 varies`
    const passage = size === 298 ? `${prefix}𝛼` : prefix
    assert.deepEqual(await looseMatch(page, page, 0.8), { ratio: 1, passage })
  }
})

test('a long quote matched against a long page lets a timer tick and gives the same ratio and passage as before', async () => {
  let seed = 777
  const next = (n: number) => {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff
    return (seed >>> 8) % n
  }
  const vocab = ['the', 'of', 'and', 'to', 'a', 'in', 'zebra', 'Straße', 'x1']
  const text = (n: number) => Array.from({ length: n }, () => vocab[next(vocab.length)]).join(next(2) ? ' ' : ', ')
  for (let i = 0; i < 40; i++) {
    const page = text(next(300))
    const quote = next(3) ? text(1 + next(30)) : ''
    for (const min of [0.5, 0.8, 1]) assert.deepEqual(await looseMatch(page, quote, min), looseMatchBefore(page, quote, min), `${i} ${min}`)
  }
  const page = 'the of and to a in '.repeat(300)
  const quote = `${'the of and to a in '.repeat(50)}zebra`
  let ticks = 0
  const timer = setInterval(() => ticks++, 1)
  const got = await looseMatch(page, quote, 0.8)
  clearInterval(timer)
  assert.ok(ticks > 0, 'the event loop ran during the match')
  assert.deepEqual(got, looseMatchBefore(page, quote, 0.8))
})

/** One PDF source checked under `name` with the given extractor options. */
async function citePdf(name: string, options: CitationOptions, url = `${base}/pdf-quote`) {
  const artifacts = store()
  const verifier = citationCheck(artifacts, { ...LOCAL, ...options })
  const criteria = await verifier.criteria({ capability: 'research.citation-check', name, operatorId: 't' })
  const subject = await sources(artifacts, { answered: 'full', sources: [{ id: 's1', url, quote: franceQuote, claims: ['c'] }] })
  const result = await verifier.verify({ workId: 'w', attemptId: `${RUN}-a`, stepId: 'citations', capability: 'research.citation-check', subject, criteria })
  const evidence = artifacts.get(result.evidence[0]!)
  const content =
    evidence.state === 'stored'
      ? (evidence.envelope.content as { results: { found: boolean; readable?: boolean; error?: string; extractor?: string }[] })
      : undefined
  return { result, first: content?.results[0] }
}

test('citations-v8: a PDF source whose text holds the quote is confirmed; v7 on the same source is unreadable', async () => {
  const v8 = await citePdf('citations-v8', {})
  assert.equal(v8.result.verdict, 'pass', v8.result.reason)
  assert.equal(v8.first?.found, true)
  assert.match(v8.first?.extractor ?? '', /^pdftotext version /)
  const v7 = await citePdf('citations-v7', {})
  assert.equal(v7.result.verdict, 'inconclusive')
  assert.equal(v7.first?.readable, false)
  assert.equal(v7.first?.error, 'application/pdf')
  assert.equal(v7.first?.extractor, undefined)
})

test('citations-v8: with no PDF tool on PATH, or a tool that exits non-zero, the PDF source is unreadable with the reason, never a fail', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'pdftool-'))
  const failing = join(dir, 'failing-pdf')
  writeFileSync(failing, '#!/bin/sh\nexit 1\n')
  chmodSync(failing, 0o755)
  const empty = join(dir, 'empty-pdf')
  writeFileSync(empty, '#!/bin/sh\nexit 0\n')
  chmodSync(empty, 0o755)
  const cases: [string, RegExp][] = [
    ['no-such-pdf-tool-anywhere', /^pdf: no-such-pdf-tool-anywhere not found$/],
    [failing, /^pdf: failing-pdf exited 1$/],
    [empty, /^pdf: empty-pdf gave no text$/],
  ]
  for (const [tool, error] of cases) {
    const r = await citePdf('citations-v8', { pdfToText: tool })
    assert.equal(r.result.verdict, 'inconclusive', `${tool}: ${r.result.reason}`)
    assert.equal(r.first?.readable, false)
    assert.equal(r.first?.found, false)
    assert.match(r.first?.error ?? '', error)
  }
})

/** v9: the sources file the criteria `name` is pinned to, with `answered` as given. */
async function citeAs(name: string, json: unknown) {
  const artifacts = store()
  const verifier = citationCheck(artifacts, LOCAL)
  const criteria = await verifier.criteria({ capability: 'research.citation-check', name, operatorId: 't' })
  const subject = await sources(artifacts, json)
  const result = await verifier.verify({ workId: 'w', attemptId: `${RUN}-a`, stepId: 'citations', capability: 'research.citation-check', subject, criteria })
  const evidence = artifacts.get(result.evidence[0]!)
  const content = evidence.state === 'stored' ? (evidence.envelope.content as { problems: string[]; results: { id: string; found: boolean }[] }) : undefined
  return { result, content }
}
const twoSources = (quote2: string) => ({
  sources: [
    { id: 's1', url: `${base}/article`, quote: 'system verifies citations', claims: ['c'] },
    { id: 's2', url: `${base}/paris`, quote: quote2, claims: ['c'] },
  ],
})

test('citations-v9: a partial answer whose quotes are all confirmed is inconclusive (partial-answer) and records a result for each source', async () => {
  const { result, content } = await citeAs('citations-v9', { answered: 'partial', ...twoSources('Paris, with a metropolitan population of over 13 million') })
  assert.equal(result.verdict, 'inconclusive', result.reason)
  assert.deepEqual(result.failure, { kind: 'check', check: 'citations', cause: 'partial-answer' })
  assert.match(result.reason, /part of the question/)
  assert.match(result.reason, /2 of 2/)
  assert.deepEqual(content?.problems, [])
  assert.deepEqual(
    content?.results.map((r) => [r.id, r.found]),
    [
      ['s1', true],
      ['s2', true],
    ],
  )
  const full = await citeAs('citations-v9', { answered: 'full', ...twoSources('Paris, with a metropolitan population of over 13 million') })
  assert.equal(full.result.verdict, 'pass', full.result.reason)
})

test('citations-v9: a partial answer with a quote of no words, or below the ratio, fails as v8 does', async () => {
  const none = await citeAs('citations-v9', { answered: 'partial', ...twoSources('zebra quantum xylophone marmalade') })
  assert.equal(none.result.verdict, 'fail', none.result.reason)
  assert.equal(none.result.failure?.cause, 'no-quote-words')
  const below = await citeAs('citations-v9', {
    answered: 'partial',
    sources: [
      { id: 's1', url: `${base}/article`, quote: 'system verifies citations', claims: ['c'] },
      { id: 's2', url: `${base}/paris`, quote: 'Its capital is Paris and nothing about zebras quantum xylophone marmalade', claims: ['c'] },
      { id: 's3', url: `${base}/paris`, quote: 'Its capital is Paris and nothing about zebras quantum xylophone marmalade', claims: ['c'] },
    ],
  })
  assert.equal(below.result.verdict, 'fail', below.result.reason)
  assert.equal(below.result.failure?.cause, 'below-ratio')
  const unreadable = await citeAs('citations-v9', {
    answered: 'partial',
    sources: [{ id: 's1', url: `${base}/multiple`, quote: 'system verifies citations', claims: ['c'] }],
  })
  assert.equal(unreadable.result.verdict, 'inconclusive')
  assert.equal(unreadable.result.failure?.cause, 'unreadable')
})

test('citations-v9: none, a missing answered and a value outside the enum fail as sources-file; v8 still fails partial with no result recorded', async () => {
  const one = [{ id: 's1', url: `${base}/article`, quote: 'system verifies citations', claims: ['c'] }]
  for (const raw of [
    { answered: 'none', sources: one },
    { answered: 'maybe', sources: one },
    { answered: undefined, sources: one },
  ]) {
    const { result, content } = await citeAs('citations-v9', raw)
    assert.equal(result.verdict, 'fail', JSON.stringify(raw))
    assert.equal(result.failure?.cause, 'sources-file', JSON.stringify(raw))
    assert.deepEqual(content?.results, [], JSON.stringify(raw))
  }
  for (const name of ['citations-v7', 'citations-v8']) {
    const { result, content } = await citeAs(name, { answered: 'partial', sources: one })
    assert.equal(result.verdict, 'fail', name)
    assert.equal(result.failure?.cause, 'sources-file', name)
    assert.deepEqual(content?.results, [], name)
  }
})

test('citations-v10: duplicate source IDs fail before requesting a page', async () => {
  const hit = { id: 's1', url: `${base}/duplicate-fixture`, quote: 'A measurement was recorded at noon.', claims: ['measurement time'] }
  const part = (id: string) => ({
    id,
    url: `${base}/france`,
    quote: 'Paris is the zebra quartz mango violin',
    claims: ['a claim'],
  })
  const report = 'Time [s1]. A [s2]. B [s3].'
  const duplicate = { answered: 'full', sources: [hit, part('s2'), part('s3'), hit] }
  const checked = await citeV2(duplicate, report, 'citations-v10')
  assert.equal(checked.result.verdict, 'fail', checked.result.reason)
  assert.deepEqual(checked.result.failure, { kind: 'check', check: 'citations', cause: 'sources-file' })
  assert.deepEqual(checked.evidence?.problems, ['duplicate source id: s1'])
  assert.deepEqual(checked.evidence?.results, [])
  assert.equal(duplicateFixtureRequests, 0)

  const unpadded = await citeV2({ answered: 'full', sources: [hit, part('s2'), part('s3')] }, report, 'citations-v9')
  assert.equal(unpadded.result.verdict, 'fail')
  assert.equal(unpadded.evidence?.confirmedRatio, 1 / 3)
  const legacy = await citeV2(duplicate, report, 'citations-v9')
  assert.equal(legacy.result.verdict, 'pass', legacy.result.reason)
  assert.equal(legacy.evidence?.confirmedRatio, 0.5)
  assert.equal(duplicateFixtureRequests, 3)
})

test('citations-v10: repeated report references and distinct quotes at one source URL are still allowed', async () => {
  const checked = await citeV2(
    {
      sources: [
        { id: 's1', url: `${base}/article`, quote: 'system verifies citations', claims: ['verification'] },
        { id: 's2', url: `${base}/article`, quote: 'exactly & carefully', claims: ['use of verification'] },
      ],
    },
    'A [s1]. B [s1][s2].',
    'citations-v10',
  )
  assert.equal(checked.result.verdict, 'pass', checked.result.reason)
  assert.equal(checked.evidence?.confirmedRatio, 1)
})

test('citations-v10: separate capability does not take old pins, and verifier rejects criteria of the other capability', async () => {
  const artifacts = store()
  const legacy = citationCheck(artifacts, LOCAL)
  const next = citationCheckV10(artifacts, LOCAL)
  const capabilities = new Capabilities()
  capabilities.registerVerifier(next)
  capabilities.registerVerifier(legacy)
  assert.equal(capabilities.routeVerifier(legacy.ref).selected, legacy)
  assert.equal(legacy.version, '12')
  assert.equal(capabilities.routeVerifier(next.ref).selected, next)
  assert.equal(next.version, '1')
  const oldPin = await legacy.criteria({ capability: legacy.ref, name: 'citations-v9', operatorId: 't' })
  const nextPin = await next.criteria({ capability: next.ref, name: 'citations-v10', operatorId: 't' })
  const subject = await sources(artifacts, { sources: [] })
  const request = { workId: 'w', attemptId: `${RUN}-a`, stepId: 'citations', subject }
  await assert.rejects(legacy.criteria({ capability: legacy.ref, name: 'citations-v10', operatorId: 't' }), /unknown criteria citations-v10/)
  await assert.rejects(next.criteria({ capability: next.ref, name: 'citations-v9', operatorId: 't' }), /unknown criteria citations-v9/)
  assert.equal((await legacy.verify({ ...request, capability: legacy.ref, criteria: nextPin })).verdict, 'error')
  assert.equal((await next.verify({ ...request, capability: next.ref, criteria: oldPin })).verdict, 'error')
})
