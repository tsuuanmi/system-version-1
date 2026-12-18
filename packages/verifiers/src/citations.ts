/**
 * `research.citation-check`: check a `sources` Artifact (JSON) against the
 * web as it is at verification time (ADR-0004 decision 13).
 *
 * Format: `{"sources": [{"id", "url", "quote", "claims": [..]}]}`. Each URL
 * is fetched and its text searched for the quote, ignoring markup, Markdown
 * marks, case and whitespace. Verdict: `fail` for a malformed file or too few
 * sources; `pass` when at least `minConfirmedRatio` of the sources are
 * confirmed; `inconclusive` when fewer are (the page may have changed: this
 * never proves what the Worker read). A pass can include unconfirmed quotes:
 * the reason names each with why, and the evidence lists every result with
 * the ratio and threshold used. Criteria pinned without `minConfirmedRatio`
 * mean 1.0: every quote must be found. `citations-v1` (exact match) was
 * removed (2026-11-16): a Work pinned to it cannot be retried, and verifying
 * against it gives an `error` verdict, never a pass; `work replay` reads events only.
 *
 * `citations-v2` to `citations-v6` were retired (2026-12-15, as v1 was): their rules below are v7's, and a name among them is refused as unknown.
 *
 * `citations-v2` (verifier version 4; the criteria name selects it): the quote need only be
 * loosely there (`looseMatch`), the report's `[id]`s and the sources must
 * agree (`completeness`), and a page that cannot be read (HTTP 4xx/5xx, a
 * fetch error) counts neither way: the ratio is over the readable sources, and
 * with none readable the verdict is `inconclusive`.
 *
 * `citations-v3` (verifier version 5): as v2, except that the completeness
 * check ignores text inside inline code and fenced code blocks when it collects
 * the report's `[id]`s. Quote matching is unchanged.
 *
 * `citations-v4` (verifier version 6): as v3, except that the `sources`
 * Artifact must declare `"answered": "full"` (one of `"full"`, `"partial"`,
 * `"none"`): missing or anything other than `"full"` fails the check.
 *
 * `citations-v5` (verifier version 7): as v4, except that a readable source whose quote
 * has a word share of 0 (none of its words found nearby) fails the check, naming it,
 * whatever the ratio. An unreadable source still counts neither way; a partial match
 * below `minWordMatch` stays unconfirmed.
 *
 * `citations-v6` (verifier version 9): as v5, except that a source whose response media type is
 * present, parsed and not text-like (a PDF), or whose status is 3xx with no `Location`, is
 * unreadable (not counted, status kept) rather than a readable page with no words. Also a body longer
 * than `maxBytes` whose quote is not confirmed in the part read is unreadable, with an `error` saying the
 * page was cut (the quote may stand after the cut); a quote confirmed in the part read stays confirmed.
 * Entities decode in one pass (numeric and the common named ones), and a quote is normalised as text, never
 * as markup: its `<...>` is kept, for the minimum length and for matching.
 * The page text is decoded with the charset the response names: a byte order mark, else the `charset` of
 * Content-Type, else (HTML) a `<meta>` charset in the first 1024 bytes, else UTF-8; a label the platform
 * does not know reads as UTF-8. `contentHash` stays the hash of the raw bytes.
 *
 * `citations-v7` (verifier version 10): as v6, except that when at least one source is readable and the
 * confirmed ratio is below `minConfirmedRatio` the verdict is `fail` (cause `below-ratio`, same reason), not
 * `inconclusive`, so the Workflow's retry gives the report back to the Worker. With no source readable it
 * stays `inconclusive` (`unreadable`).
 *
 * `citations-v8` (verifier version 11): as v7, except that a source whose response media type is
 * `application/pdf` has its text extracted by a PDF-to-text tool (`pdfToText`, default `pdftotext` on PATH) run on
 * the bytes already fetched, and its quote is matched on that text by v7's rule. A missing tool, a non-zero exit or
 * no text makes the source unreadable with an `error` (`pdf: pdftotext not found`), never a fail. The result records
 * the extractor and its version (the first line of `<tool> -v`, as printed).
 *
 * `citations-v9` (verifier version 12): as v8, except that `"answered": "partial"` is not a problem of the sources
 * file, so the quotes are read and checked by v8's rule and every result is recorded. The outcomes keep v8's order
 * (`no-quote-words` and `below-ratio` fail, no readable source is `inconclusive` `unreadable`); only where v8 would
 * pass, v9 gives `inconclusive` with cause `partial-answer`, never a pass. `"none"`, a missing `"answered"` and every
 * other problem stay `fail` (`sources-file`).
 *
 * `citations-v10` (opt-in verifier `research.citation-check-v10@1`): as v9, but duplicate source IDs fail before any fetch.
 */
import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { lookup } from 'node:dns/promises'
import { isIP } from 'node:net'
import { basename } from 'node:path'
import { MIMEType } from 'node:util'
import { describeIssues, type Artifacts } from '@system/artifacts/contract'
import type { VerifyResult } from '@system/work'
import { CLOCKS, type VerifierPort } from '@system/work/contract'
import { z } from 'zod'

export const CITATION_CRITERIA_KIND = { kind: 'citation-criteria', schemaVersion: 1 } as const
export const citationCriteriaSchema = z
  .object({
    name: z.string(),
    minSources: z.number().int().positive(),
    minQuoteChars: z.number().int().positive(),
    fetchTimeoutMs: z.number().int().positive(),
    maxBytes: z.number().int().positive(),
    minConfirmedRatio: z.number().min(0).max(1).optional(),
    /** `citations-v2`: the share of a quote's words that must appear in order near each other; a criteria without it is refused with an `error` verdict. */
    minWordMatch: z.number().min(0).max(1).optional(),
  })
  .strict()
type CitationCriteria = z.infer<typeof citationCriteriaSchema>

const V2_CRITERIA: Omit<CitationCriteria, 'name'> = {
  minWordMatch: 0.8,
  minSources: 1,
  minQuoteChars: 8,
  fetchTimeoutMs: 20_000,
  maxBytes: 2 * 1024 * 1024,
  minConfirmedRatio: 0.5,
}

const sourcesSchema = z
  .object({
    sources: z.array(
      z
        .object({
          id: z.string().min(1),
          url: z
            .string()
            .url()
            .refine((u) => /^https?:\/\//.test(u), 'http or https'),
          quote: z.string(),
          claims: z.array(z.string().min(1)).min(1),
        })
        .strict(),
    ),
  })
  .strict()

const sourcesSchemaV4 = sourcesSchema
  .extend({
    answered: z.enum(['full', 'partial', 'none']).optional(),
  })
  .strict()

export const CITATION_CHECK_KIND = { kind: 'citation-check', schemaVersion: 1 } as const
export const citationCheckSchema = z
  .object({
    problems: z.array(z.string()),
    minConfirmedRatio: z.number().optional(),
    minWordMatch: z.number().optional(),
    confirmedRatio: z.number().optional(),
    results: z.array(
      z
        .object({
          id: z.string(),
          url: z.string(),
          status: z.number().int().nullable(),
          found: z.boolean(),
          contentHash: z.string().optional(),
          error: z.string().optional(),
          /** v2 only: whether the page could be read; the share of the quote's words found (0 to 1); the nearest passage, at most 300 characters. */
          readable: z.boolean().optional(),
          wordRatio: z.number().optional(),
          passage: z.string().optional(),
          /** v8: the PDF-to-text tool and its version, the first line of `-v` as it printed it. */
          extractor: z.string().optional(),
        })
        .strict(),
    ),
  })
  .strict()
type CheckResult = z.infer<typeof citationCheckSchema>['results'][number]

/** A tag name of the inline-tag regex of the previous release, found at the start of a tag only when `>` or whitespace follows (the regex tries the alternatives in turn until that holds). */
const INLINE_TAG_START = /<\/?(?:a|abbr|b|bdi|bdo|cite|code|data|dfn|em|i|kbd|mark|q|s|samp|small|span|strong|sub|sup|time|u|var)(?=[\s>])/gi
const BLOCK_START = /<(script|style)/gi

/**
 * The text with its tags removed, in linear time. It gives what these three
 * regexes in turn gave (a stored Verdict stays what it was), which rescan to
 * the end of the text from every `<` that no `>` follows, so a page of
 * unclosed `<` took quadratic time:
 * `<(script|style)[\s\S]*?<\/\1>` to one space, `<\/?(?:inline names)(?:\s[^>]*)?>`
 * to nothing, `<[^>]+>` to one space. Each pass remembers that no closer is left.
 */
function removeTags(text: string): string {
  const closed = { script: /<\/script>/gi, style: /<\/style>/gi }
  const gone = { script: false, style: false }
  const blocks = replaceMatches(text, BLOCK_START, ' ', (m, from) => {
    const name = m[1]!.toLowerCase() as 'script' | 'style'
    if (gone[name]) return -1
    const closer = closed[name]
    closer.lastIndex = from
    const found = closer.exec(text)
    if (!found) {
      gone[name] = true
      return -1
    }
    return found.index + found[0].length
  })
  let noGt = false
  const inline = replaceMatches(blocks, INLINE_TAG_START, '', (m, from) => {
    if (blocks[from] === '>') return from + 1
    if (noGt) return -1
    const gt = blocks.indexOf('>', from + 1)
    if (gt < 0) {
      noGt = true
      return -1
    }
    return gt + 1
  })
  let noClose = false
  return replaceMatches(inline, /</g, ' ', (_m, from) => {
    if (noClose) return -1
    const gt = inline.indexOf('>', from)
    if (gt < 0) {
      noClose = true
      return -1
    }
    return gt === from ? -1 : gt + 1
  })
}

/** Replaces each span that starts at a match of the global `start` and ends where `end` says (the index after it, or -1 for no span here), left to right, never overlapping. */
function replaceMatches(text: string, start: RegExp, replacement: string, end: (m: RegExpExecArray, from: number) => number): string {
  let out = ''
  let last = 0
  start.lastIndex = 0
  for (let m = start.exec(text); m; m = start.exec(text)) {
    const to = end(m, m.index + m[0].length)
    if (to < 0) continue
    out += text.slice(last, m.index) + replacement
    last = to
    start.lastIndex = to
  }
  start.lastIndex = 0
  return out + text.slice(last)
}

/** Text for matching: scripts and styles removed, inline tags (`a`, `span`, `em`...) removed with nothing because they are not word boundaries, every other tag read as a space, Markdown links reduced to their text and code/emphasis marks dropped, common entities decoded, `|` read as whitespace, case and whitespace folded, and no space before `,.;:!?)`. */
export function normalize(text: string, html = true, v6 = false): string {
  const marked = text.replace(/\[([^\]]*)\]\([^)\s]*\)/g, '$1').replace(/[`*_]/g, '')
  // Tags are markup only in HTML: a page of another media type keeps every `<` and `>` (Item citetext-1).
  const tagless = html ? removeTags(marked) : marked
  return (v6 ? decodeEntities(tagless) : decodeCommon(tagless))
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[–—]/g, '-')
    .replace(/[\s|]+/g, ' ')
    .replace(/ ([,.;:!?)])/g, '$1')
    .trim()
    .toLowerCase()
}

/** `citations-v6`: every numeric reference (a valid code point) and the named ones of `NAMED_ENTITIES`, decoded in one pass so `&amp;lt;` is the text `&lt;`; any other reference stays as written. */
function decodeEntities(text: string): string {
  return text.replace(/&(?:#(\d{1,7})|#[xX]([0-9a-fA-F]{1,6})|([A-Za-z][A-Za-z0-9]{1,8}));/g, (whole, dec?: string, hex?: string, name?: string) => {
    if (name !== undefined) return NAMED_ENTITIES[name] ?? whole
    const code = dec !== undefined ? Number(dec) : parseInt(hex!, 16)
    return code > 0 && code <= 0x10ffff && (code < 0xd800 || code > 0xdfff) ? String.fromCodePoint(code) : whole
  })
}

const NAMED_ENTITIES: Record<string, string> = {
  nbsp: ' ',
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  lsquo: '\u2018',
  rsquo: '\u2019',
  ldquo: '\u201c',
  rdquo: '\u201d',
  sbquo: '\u201a',
  bdquo: '\u201e',
  mdash: '\u2014',
  ndash: '\u2013',
  hellip: '\u2026',
  middot: '\u00b7',
  bull: '\u2022',
  trade: '\u2122',
  euro: '\u20ac',
  ensp: ' ',
  emsp: ' ',
  thinsp: ' ',
  // Latin-1 (ISO 8859-1) named references: U+00A1 to U+00FF in the HTML order.
  ...Object.fromEntries(
    'iexcl cent pound curren yen brvbar sect uml copy ordf laquo not shy reg macr deg plusmn sup2 sup3 acute micro para middot cedil sup1 ordm raquo frac14 frac12 frac34 iquest Agrave Aacute Acirc Atilde Auml Aring AElig Ccedil Egrave Eacute Ecirc Euml Igrave Iacute Icirc Iuml ETH Ntilde Ograve Oacute Ocirc Otilde Ouml times Oslash Ugrave Uacute Ucirc Uuml Yacute THORN szlig agrave aacute acirc atilde auml aring aelig ccedil egrave eacute ecirc euml igrave iacute icirc iuml eth ntilde ograve oacute ocirc otilde ouml divide oslash ugrave uacute ucirc uuml yacute thorn yuml'
      .split(' ')
      .map((n, i) => [n, String.fromCharCode(0xa1 + i)]),
  ),
}

/** `citations-v2` to `v5`: the few entities they have always decoded, in their order. */
function decodeCommon(text: string): string {
  return text
    .replace(/&nbsp;|&#160;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;|&#34;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
}

const KNOWN_CRITERIA = ['citations-v7', 'citations-v8', 'citations-v9']
const V10_CRITERIA = ['citations-v10']
const USER_AGENT_V2 = 'System-citation-check/1.0 (+https://github.com/tsuuanmi/System)'
const MAX_PASSAGE = 300

/** Cells of the matcher's table computed between two turns of the event loop: the Host serves other work while a long match goes on. */
const YIELD_CELLS = 200_000
const WORD = /[\p{L}\p{N}]+(?:'[\p{L}\p{N}]+)*/gu

/**
 * How much of `quote` (normalised) is on `page` (normalised), loosely: the
 * share of the quote's words that appear in the same order within one window
 * of the page's words, a window being 1.5 x the quote's words long. Words are
 * letters and digits, so punctuation never matters. Per window start the best
 * in-order match is a longest common subsequence. The search is bounded: a
 * window starts only at a page word equal to one of the quote's first
 * `n - ceil(n x minWordMatch) + 1` words (a match reaching `minWordMatch`
 * can skip no more leading words than that), and the page is capped at
 * `maxBytes`. `passage` is the best window's text, cut to 300 characters.
 */
export async function looseMatch(page: string, quote: string, minWordMatch: number): Promise<{ ratio: number; passage: string }> {
  const q = [...quote.matchAll(WORD)].map((m) => m[0])
  const words = [...page.matchAll(WORD)].map((m) => ({ word: m[0], start: m.index!, end: m.index! + m[0].length }))
  if (!q.length) return { ratio: 0, passage: '' }
  const size = Math.ceil(q.length * 1.5)
  const leading = new Set(q.slice(0, q.length - Math.ceil(q.length * minWordMatch) + 1))
  let best = { matched: 0, from: 0, to: 0 }
  let cells = 0
  for (let i = 0; i < words.length && best.matched < q.length; i++) {
    if (!leading.has(words[i]!.word)) continue
    const end = Math.min(words.length, i + size)
    // Longest common subsequence of the quote and words[i, end), one row at a time.
    let row = new Array<number>(end - i + 1).fill(0)
    for (const w of q) {
      const next = [0]
      for (let j = 1; j <= end - i; j++) next[j] = words[i + j - 1]!.word === w ? row[j - 1]! + 1 : Math.max(row[j]!, next[j - 1]!)
      row = next
      cells += end - i
      if (cells >= YIELD_CELLS) {
        cells = 0
        await new Promise<void>((resolve) => setImmediate(resolve))
      }
    }
    const matched = row[end - i]!
    if (matched > best.matched) best = { matched, from: i, to: end }
  }
  if (!best.matched) return { ratio: 0, passage: '' }
  const passage = page.slice(words[best.from]!.start, words[best.to - 1]!.end).slice(0, MAX_PASSAGE)
  // Unicode mode keeps a complete pair and drops only a surrogate left by the cut.
  return { ratio: best.matched / q.length, passage: passage.replace(/\p{Surrogate}$/u, '') }
}

/** `report` without fenced code blocks (``` or ~~~, closed or running to the end) and inline code spans (a backtick run closed by a run of the same length). */
function stripCode(report: string): string {
  return report.replace(/^ {0,3}(`{3,}|~{3,})[^\n]*\n[\s\S]*?(?:^ {0,3}\1[`~]*[ \t]*$|(?![\s\S]))/gm, ' ').replace(/(`+)(?!`)[\s\S]*?(?<!`)\1(?!`)/g, ' ')
}

/** The `[id]`s a report cites: bracketed ids that are not the text of a Markdown link; with `ignoreCode` (`citations-v3`) not those inside code. */
function citedIds(report: string, ignoreCode: boolean): Set<string> {
  return new Set([...(ignoreCode ? stripCode(report) : report).matchAll(/\[([A-Za-z0-9][\w.-]*)\](?!\()/g)].map((m) => m[1]!))
}

/** What is wrong between a report and its sources, naming the ids; the sources' claims count too. */
function completeness(report: string, sources: z.infer<typeof sourcesSchema>['sources'], ignoreCode = false): string[] {
  const cited = citedIds(report, ignoreCode)
  const known = new Set(sources.map((x) => x.id))
  const problems: string[] = []
  const unknown = [...cited].filter((id) => !known.has(id))
  if (unknown.length) problems.push(`the report cites ${unknown.map((id) => `[${id}]`).join(', ')}, not in sources`)
  const unused = sources.filter((x) => !cited.has(x.id)).map((x) => x.id)
  if (unused.length) problems.push(`sources not cited in the report: ${unused.join(', ')}`)
  const bare = sources.filter((x) => !x.claims.some((c) => c.trim())).map((x) => x.id)
  if (bare.length) problems.push(`sources without a claim: ${bare.join(', ')}`)
  return problems
}

const MAX_REDIRECTS = 10

export interface CitationOptions {
  /** Host names or addresses that may be fetched although internal (`citationInternalHosts`); none by default. */
  internalHosts?: string[]
  /** Every address of a host name (default `dns.lookup`, all addresses); tests give one in code. */
  resolve?: (host: string) => Promise<string[]>
  /** `citations-v8`: the PDF-to-text tool (a name found on PATH, or a path); default `pdftotext`. */
  pdfToText?: string
  /** `citations-v8`: milliseconds one run of the tool may take (a backstop read from Config); default `CLOCKS.pdfToTextBackstopMs`. */
  pdfToTextTimeoutMs?: number
}

const DEFAULT_PDF_TOOL = 'pdftotext'

type Run = { stdout: string; stderr: string; code: number | null; signal: string | null } | { failed: string }

/** Runs `tool args` with `input` on stdin, no shell; a spawn error is `failed` with its `code` (ENOENT is `not found`). */
function runTool(tool: string, args: string[], input: Uint8Array | undefined, timeoutMs: number): Promise<Run> {
  return new Promise((resolve) => {
    const child = spawn(tool, args, { stdio: ['pipe', 'pipe', 'pipe'], timeout: timeoutMs, killSignal: 'SIGKILL' })
    const out: Buffer[] = []
    const err: Buffer[] = []
    child.stdout.on('data', (c: Buffer) => out.push(c))
    child.stderr.on('data', (c: Buffer) => err.push(c))
    // A tool that exits before it reads all of stdin closes the pipe; its exit code says what happened.
    child.stdin.on('error', () => undefined)
    child.on('error', (e: NodeJS.ErrnoException) => resolve({ failed: e.code === 'ENOENT' ? 'not found' : (e.code ?? e.message) }))
    child.on('close', (code, signal) => resolve({ stdout: Buffer.concat(out).toString('utf8'), stderr: Buffer.concat(err).toString('utf8'), code, signal }))
    child.stdin.end(input)
  })
}

/** The text of a PDF by the tool, run on bytes already fetched; `error` says why not. The extractor is the first line `<tool> -v` printed (stdout, else stderr, as poppler prints it on stderr). */
async function pdfText(bytes: Uint8Array, options: CitationOptions): Promise<{ text?: string; error?: string; extractor?: string }> {
  const tool = options.pdfToText ?? DEFAULT_PDF_TOOL
  const name = basename(tool)
  const timeoutMs = options.pdfToTextTimeoutMs ?? CLOCKS.pdfToTextBackstopMs
  const version = await runTool(tool, ['-v'], undefined, timeoutMs)
  if ('failed' in version) return { error: `pdf: ${name} ${version.failed}` }
  const first = (version.stdout || version.stderr).split('\n')[0]?.trim()
  const extractor = first ? first : undefined
  const run = await runTool(tool, ['-', '-'], bytes, timeoutMs)
  const found = extractor === undefined ? {} : { extractor }
  if ('failed' in run) return { ...found, error: `pdf: ${name} ${run.failed}` }
  if (run.signal !== null) return { ...found, error: `pdf: ${name} ${run.signal === 'SIGKILL' ? `stopped after ${timeoutMs} ms` : `killed by ${run.signal}`}` }
  if (run.code !== 0) return { ...found, error: `pdf: ${name} exited ${run.code}` }
  if (run.stdout.trim() === '') return { ...found, error: `pdf: ${name} gave no text` }
  return { ...found, text: run.stdout }
}

const resolveAll = async (host: string): Promise<string[]> => (await lookup(host, { all: true })).map((a) => a.address)

/** The 16 bytes of an IPv6 address, or undefined when it is not one. */
function ipv6Bytes(address: string): number[] | undefined {
  let text = address.toLowerCase()
  const tail = /(\d+)\.(\d+)\.(\d+)\.(\d+)$/.exec(text)
  if (tail) text = text.slice(0, tail.index) + [(+tail[1]! << 8) | +tail[2]!, (+tail[3]! << 8) | +tail[4]!].map((n) => n.toString(16)).join(':')
  const halves = text.split('::')
  if (halves.length > 2) return undefined
  const part = (h: string) => (h ? h.split(':') : [])
  const head = part(halves[0]!)
  const rest = halves.length === 2 ? part(halves[1]!) : []
  const fill = halves.length === 2 ? 8 - head.length - rest.length : 0
  const groups = [...head, ...Array<string>(Math.max(fill, 0)).fill('0'), ...rest]
  if (groups.length !== 8) return undefined
  return groups.flatMap((g) => [parseInt(g, 16) >> 8, parseInt(g, 16) & 255])
}

/** Whether `address` is loopback, private, link-local, unique-local, unspecified, carrier-grade NAT, benchmarking, IETF-protocol, multicast or reserved (IPv4, IPv6, IPv4-mapped, or NAT64 by its embedded IPv4); an address that cannot be read counts as internal. */
function isInternalAddress(address: string): boolean {
  const kind = isIP(address)
  if (kind === 0) return true
  const v4 = (a: number, b: number, c: number) =>
    a === 0 ||
    a === 10 ||
    a === 127 ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 198 && (b === 18 || b === 19)) ||
    (a === 192 && b === 0 && c === 0) ||
    a >= 224
  if (kind === 4) {
    const [a, b, c] = address.split('.').map(Number)
    return v4(a!, b!, c!)
  }
  const bytes = ipv6Bytes(address)
  if (!bytes) return true
  if (bytes.slice(0, 10).every((b) => b === 0) && bytes[10] === 255 && bytes[11] === 255) return v4(bytes[12]!, bytes[13]!, bytes[14]!)
  if (bytes[0] === 0 && bytes[1] === 0x64 && bytes[2] === 0xff && bytes[3] === 0x9b && bytes.slice(4, 12).every((b) => b === 0))
    return v4(bytes[12]!, bytes[13]!, bytes[14]!) // NAT64
  if (bytes.slice(0, 15).every((b) => b === 0) && bytes[15]! <= 1) return true // :: and ::1
  return (bytes[0] === 0xfe && (bytes[1]! & 0xc0) === 0x80) || (bytes[0]! & 0xfe) === 0xfc || bytes[0] === 0xff
}

/** Throws `internal address` unless `url` is http(s) and its host resolves only to public addresses (or is listed in `internalHosts`). */
async function refuseInternal(url: URL, options: CitationOptions): Promise<void> {
  if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new Error('internal address')
  const host = url.hostname.replace(/^\[|\]$/g, '').toLowerCase()
  const allowed = new Set((options.internalHosts ?? []).map((h) => h.toLowerCase().replace(/^\[|\]$/g, '')))
  if (allowed.has(host)) return
  const addresses = await (options.resolve ?? resolveAll)(host)
  if (!addresses.length) throw new Error('no address')
  if (addresses.some((a) => isInternalAddress(a)) && !addresses.every((a) => allowed.has(a.toLowerCase()))) throw new Error('internal address')
}

/** The page is HTML when its media type (type/subtype, lower-cased, read by node:util's MIMEType) is text/html or application/xhtml+xml, or when there is none or the parser refuses it (what the release before did for every page). */
function isHtml(contentType: string | null): boolean {
  if (contentType === null) return true
  let essence: string
  try {
    essence = new MIMEType(contentType).essence
  } catch {
    return true
  }
  return essence === 'text/html' || essence === 'application/xhtml+xml'
}

/** The media type that is present and parsed but not text-like (text/*, application/json, application/xml, application/xhtml+xml, any +xml or +json), else undefined: a missing or unparseable type stays readable, as `isHtml` treats it. */
function nonTextMediaType(contentType: string | null): string | undefined {
  if (contentType === null) return undefined
  let essence: string
  try {
    essence = new MIMEType(contentType).essence
  } catch {
    return undefined
  }
  const textLike =
    essence.startsWith('text/') ||
    essence === 'application/json' ||
    essence === 'application/xml' ||
    essence === 'application/xhtml+xml' ||
    essence.endsWith('+xml') ||
    essence.endsWith('+json')
  return textLike ? undefined : essence
}

/** The `charset` of a `<meta charset>` or `<meta http-equiv="Content-Type" content="...; charset=">` in the first 1024 bytes (read as latin-1, which keeps ASCII markup intact). */
function metaCharset(bytes: Uint8Array): string | undefined {
  const head = Buffer.from(bytes.subarray(0, 1024)).toString('latin1')
  for (const tag of head.matchAll(/<meta\s[^>]*>/gi)) {
    const found = /charset\s*=\s*["']?\s*([^\s"';>/]+)/i.exec(tag[0])
    if (found) return found[1]
  }
  return undefined
}

/** `citations-v6`: the text decoded with the charset the response names (BOM, else Content-Type, else a meta of an HTML page, else UTF-8); an unknown label reads as UTF-8. */
function decodeText(bytes: Buffer, contentType: string | null, html: boolean): string {
  let label: string | undefined
  if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) label = 'utf-8'
  else if (bytes[0] === 0xff && bytes[1] === 0xfe) label = 'utf-16le'
  else if (bytes[0] === 0xfe && bytes[1] === 0xff) label = 'utf-16be'
  else {
    if (contentType !== null) {
      try {
        label = new MIMEType(contentType).params.get('charset') || undefined
      } catch {
        label = undefined
      }
    }
    if (label === undefined && html) label = metaCharset(bytes)
  }
  try {
    return new TextDecoder(label ?? 'utf-8').decode(bytes)
  } catch {
    return bytes.toString('utf8')
  }
}

/** Follows redirects itself (at most 10), checking every URL before the request. */
/** Why a fetch threw, from structured fields only: Node's fetch always says `fetch failed` and keeps the cause in `cause` (a `code`, or an AggregateError's `errors`). */
function fetchFailure(error: unknown): string {
  const codeOf = (e: unknown): string | undefined => {
    const code = (e as { code?: unknown } | null)?.code
    return typeof code === 'string' && code !== '' ? code : undefined
  }
  const cause = (error as { cause?: unknown } | null)?.cause
  const own = codeOf(cause)
  if (own !== undefined) return own
  const nested = (cause as { errors?: unknown } | null)?.errors
  if (Array.isArray(nested)) {
    const codes = [...new Set(nested.map(codeOf).filter((c): c is string => c !== undefined))]
    if (codes.length > 0) return codes.join(', ')
  }
  const name = (error as Error | null)?.name
  if (name === 'TimeoutError') return name
  return (error as Error).message
}

async function fetchText(
  start: string,
  criteria: CitationCriteria,
  options: CitationOptions,
): Promise<{ status: number; bytes: Buffer; text: string; contentHash: string; html: boolean; nonText?: string; noLocation: boolean; truncated: boolean }> {
  const signal = AbortSignal.timeout(criteria.fetchTimeoutMs)
  let url = new URL(start)
  let response: Response
  for (let hops = 0; ; hops++) {
    await refuseInternal(url, options)
    response = await fetch(url, { redirect: 'manual', signal, headers: { 'user-agent': USER_AGENT_V2 } })
    const location = response.headers.get('location')
    if (response.status < 300 || response.status >= 400 || !location) break
    await response.body?.cancel().catch(() => undefined)
    if (hops >= MAX_REDIRECTS) throw new Error('too many redirects')
    url = new URL(location, url)
  }
  const reader = response.body?.getReader()
  const chunks: Uint8Array[] = []
  let size = 0
  // One byte past maxBytes (at most one chunk more) tells whether the body went on.
  while (reader && size <= criteria.maxBytes) {
    const { done, value } = await reader.read()
    if (done) break
    chunks.push(value)
    size += value.byteLength
  }
  await reader?.cancel().catch(() => undefined)
  const nonText = nonTextMediaType(response.headers.get('content-type'))
  const bytes = Buffer.concat(chunks).subarray(0, criteria.maxBytes)
  return {
    status: response.status,
    bytes,
    text: decodeText(bytes, response.headers.get('content-type'), isHtml(response.headers.get('content-type'))),
    html: isHtml(response.headers.get('content-type')),
    ...(nonText === undefined ? {} : { nonText }),
    truncated: size > criteria.maxBytes,
    noLocation: response.status >= 300 && response.status < 400 && !response.headers.get('location'),
    contentHash: `sha256:${createHash('sha256').update(bytes).digest('hex')}`,
  }
}

export function citationCheck(artifacts: Artifacts, options: CitationOptions = {}): VerifierPort {
  return citationCheckFor(artifacts, options, 'research.citation-check', '12', KNOWN_CRITERIA)
}

/** Separate routing keeps Works pinned to research.citation-check@12 on their original verifier. */
export function citationCheckV10(artifacts: Artifacts, options: CitationOptions = {}): VerifierPort {
  return citationCheckFor(artifacts, options, 'research.citation-check-v10', '1', V10_CRITERIA)
}

function citationCheckFor(artifacts: Artifacts, options: CitationOptions, ref: string, version: string, names: readonly string[]): VerifierPort {
  const producer = { type: 'verifier' as const, ref }
  return {
    ref,
    version,
    capabilities: [ref],
    accepts: ['file'],
    async criteria({ name }) {
      if (!names.includes(name)) throw new Error(`unknown criteria ${name} for ${ref}; known: ${names.join(', ')}`)
      return (await artifacts.put({ ...CITATION_CRITERIA_KIND, content: { name, ...V2_CRITERIA }, classification: 'public', producer })).id
    },
    async verify(request): Promise<VerifyResult> {
      const criteriaRead = artifacts.get(request.criteria)
      const criteria = criteriaRead.state === 'stored' ? citationCriteriaSchema.parse(criteriaRead.envelope.content) : undefined
      if (!criteria)
        return { verdict: 'error', reason: 'the pinned criteria are not stored', subject: request.subject, criteria: request.criteria, evidence: [] }
      const loose = criteria.minWordMatch
      // A version this verifier no longer knows (citations-v1 to v6 were retired) is never judged by another version's rule.
      if (!names.includes(criteria.name) || loose === undefined)
        return {
          verdict: 'error',
          reason: `unknown criteria ${criteria.name} for ${ref}; known: ${names.join(', ')}`,
          subject: request.subject,
          criteria: request.criteria,
          evidence: [],
        }
      const problems: string[] = []
      const results: CheckResult[] = []
      const isV10 = criteria.name === 'citations-v10'
      const checksPartialAnswers = criteria.name === 'citations-v9' || isV10
      const extractsPdf = criteria.name === 'citations-v8' || checksPartialAnswers
      let parsed: z.infer<typeof sourcesSchemaV4> | undefined
      try {
        const raw = JSON.parse(Buffer.from(await artifacts.readBytes(request.subject)).toString('utf8')) as unknown
        const checked = sourcesSchemaV4.safeParse(raw)
        if (checked.success) parsed = checked.data
        else problems.push(describeIssues(checked.error, ''))
      } catch (error) {
        problems.push(`not JSON: ${(error as Error).message}`)
      }
      if (parsed) {
        if (parsed.answered === undefined) problems.push('missing "answered" (must be "full")')
        else if (parsed.answered !== 'full' && !(checksPartialAnswers && parsed.answered === 'partial'))
          problems.push(`"answered" is "${parsed.answered}", not "full"`)
      }
      if (parsed) {
        if (parsed.sources.length < criteria.minSources) problems.push(`${parsed.sources.length} source(s); at least ${criteria.minSources} required`)
        const seen = new Set<string>()
        for (const source of parsed.sources) {
          if (isV10) {
            if (seen.has(source.id)) problems.push(`duplicate source id: ${source.id}`)
            seen.add(source.id)
          }
          if (normalize(source.quote, false, true).length < criteria.minQuoteChars)
            problems.push(`source ${source.id}: the quote is shorter than ${criteria.minQuoteChars} characters`)
        }
      }
      const reportId = request.inputs?.report
      if (parsed && reportId) {
        const read = await artifacts.readBytes(reportId).then(
          (b) => Buffer.from(b).toString('utf8'),
          (error: Error) => {
            problems.push(`the report cannot be read: ${error.message}`)
            return undefined
          },
        )
        if (read !== undefined) problems.push(...completeness(read, parsed.sources, true))
      }
      if (parsed && !problems.length) {
        for (const source of parsed.sources) {
          try {
            const page = await fetchText(source.url, criteria, options)
            // A non-text body or a 3xx without Location is unreadable, not a page with no words.
            // v8: a PDF is read as the text its extractor gives.
            const pdf = extractsPdf && page.status < 400 && page.nonText === 'application/pdf' ? await pdfText(page.bytes, options) : undefined
            const unreadableV6 = pdf ? pdf.error : (page.nonText ?? (page.noLocation ? `HTTP ${page.status} without Location` : undefined))
            let readable = page.status < 400 && unreadableV6 === undefined
            const text = pdf?.text ?? page.text
            const html = pdf ? false : page.html
            let near = readable ? await looseMatch(normalize(text, html, true), normalize(source.quote, false, true), loose) : { ratio: 0, passage: '' }
            // An unconfirmed quote on a page cut at maxBytes may stand after the cut, so the source is unreadable.
            let cut: string | undefined
            if (readable && page.truncated && near.ratio < loose) {
              cut = `page cut at ${criteria.maxBytes} bytes`
              readable = false
              near = { ratio: 0, passage: '' }
            }
            results.push({
              id: source.id,
              url: source.url,
              status: page.status,
              found: readable && near.ratio >= loose,
              contentHash: page.contentHash,
              readable,
              ...(unreadableV6 === undefined && cut === undefined ? {} : { error: unreadableV6 ?? cut }),
              ...(readable ? { wordRatio: near.ratio, passage: near.passage } : {}),
              ...(pdf?.extractor === undefined ? {} : { extractor: pdf.extractor }),
            })
          } catch (error) {
            results.push({ id: source.id, url: source.url, status: null, found: false, error: `fetch failed: ${fetchFailure(error)}`, readable: false })
          }
        }
      }
      const minConfirmedRatio = criteria.minConfirmedRatio ?? 1
      // The readable sources only.
      const counted = results.filter((r) => r.readable)
      const confirmed = counted.filter((r) => r.found).length
      const confirmedRatio = counted.length ? confirmed / counted.length : undefined
      const evidence = (
        await artifacts.put({
          ...CITATION_CHECK_KIND,
          content: { problems, minConfirmedRatio, minWordMatch: loose, confirmedRatio, results },
          inputs: [request.subject, request.criteria, ...Object.values(request.inputs ?? {})],
          classification: 'local-private',
          producer,
        })
      ).id
      /** A verdict that is not a pass records why as `check: citations` and a cause code, so the report places it as a failure of the change. */
      const result = (verdict: VerifyResult['verdict'], reason: string, cause?: string): VerifyResult => ({
        ...(cause ? { failure: { kind: 'check', check: 'citations', cause } } : {}),
        verdict,
        reason,
        subject: request.subject,
        criteria: request.criteria,
        evidence: [evidence],
      })
      if (problems.length) return result('fail', `the sources file is not acceptable: ${problems.join('; ')}`, 'sources-file')
      const percent = (r: CheckResult) => `${Math.round((r.wordRatio ?? 0) * 100)}%`
      const unreadable = results.filter((r) => !r.readable).map((r) => `${r.id} (${r.error ?? `HTTP ${r.status}`})`)
      const wrong = counted.filter((r) => !r.found).map((r) => `${r.id} (HTTP ${r.status}, ${percent(r)} of the quote's words, needs ${loose * 100}%)`)
      const note = [wrong.length ? `not confirmed: ${wrong.join(', ')}` : '', unreadable.length ? `unreadable, not counted: ${unreadable.join(', ')}` : '']
        .filter(Boolean)
        .join('; ')
      const tally = `${confirmed} of ${counted.length} readable confirmed (needs ${minConfirmedRatio})`
      const empty = counted.filter((r) => (r.wordRatio ?? 0) === 0)
      if (empty.length)
        return result(
          'fail',
          `a readable source holds none of its quote's words: ${empty.map((r) => `${r.id} (HTTP ${r.status}, 0%)`).join(', ')}; ${tally}`,
          'no-quote-words',
        )
      if (confirmedRatio === undefined) return result('inconclusive', `no source could be read: ${unreadable.join(', ')}`, 'unreadable')
      if (confirmedRatio < minConfirmedRatio) return result('fail', `${tally}; ${note}`, 'below-ratio')
      if (checksPartialAnswers && parsed?.answered === 'partial')
        return result(
          'inconclusive',
          `the report answers part of the question; ${confirmed} of ${counted.length} readable quote(s) confirmed${note ? `; ${note}` : ''}`,
          'partial-answer',
        )
      return result('pass', note ? `${tally}; ${note}` : `all ${counted.length} quote(s) found at their URLs`)
    },
  }
}
