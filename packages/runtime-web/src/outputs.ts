/**
 * The outputs of an answer: each output slot is a labelled fenced block of it. Pure text functions, no page and no Site.
 */

// CommonMark treats CRLF, CR and LF as line endings. Compare the page and its blocks on the same lines, not the raw bytes.
const normalizeLineEndings = (text: string): string => text.replace(/\r\n?/g, '\n')

/**
 * The fenced blocks of Markdown by CommonMark's rule: a backtick or a tilde fence, closed by a line of the same character at
 * least as long (so a longer fence, or the other character, holds shorter ones). The blocks that fill `slots` (the first of a
 * name wins), and `outside`: the text of every other line, an unclosed fence included.
 */
function readBlocks(markdown: string, slots: readonly string[]): { blocks: Record<string, string>; outside: string } {
  const lines = markdown.split('\n')
  const blocks: Record<string, string> = {}
  const outside: string[] = []
  let cursor = 0
  for (const block of fencedBlocks(lines)) {
    if (!slots.includes(block.label) || Object.hasOwn(blocks, block.label)) continue
    blocks[block.label] = block.code
    if (cursor < block.start) outside.push(lines.slice(cursor, block.start).join('\n'))
    cursor = block.end + 1
  }
  if (cursor < lines.length) outside.push(lines.slice(cursor).join('\n'))
  return { blocks, outside: outside.join('\n') }
}

/**
 * Every closed fenced block of Markdown, in order, labelled with the whole info string of its opening line (a page headers a
 * block by it: "Code snippet"), by the same CommonMark rule as above: what a page would render as its code blocks.
 */
function fencedBlocks(lines: readonly string[]): Array<{ label: string; code: string; start: number; end: number }> {
  const blocks: Array<{ label: string; code: string; start: number; end: number }> = []
  let open: { char: string; length: number; label: string; start: number } | undefined
  for (const [index, line] of lines.entries()) {
    if (!open) {
      const start = /^ {0,3}(?:(`{3,})([^`]*)|(~{3,})([^\n]*))$/.exec(line)
      if (start) open = { char: start[1] ? '`' : '~', length: (start[1] ?? start[3])!.length, label: (start[2] ?? start[4])!.trim(), start: index }
      continue
    }
    const end = /^ {0,3}(`{3,}|~{3,})\s*$/.exec(line)
    if (end && end[1]![0] === open.char && end[1]!.length >= open.length) {
      blocks.push({ label: open.label, code: lines.slice(open.start + 1, index).join('\n'), start: open.start, end: index })
      open = undefined
    }
  }
  return blocks
}

/** The labelled fenced blocks of Markdown that fill `slots`; the first block with a name wins. */
export function parseBlocks(markdown: string, slots: readonly string[]): { blocks: Record<string, string>; missing: string[] } {
  const { blocks } = readBlocks(normalizeLineEndings(markdown), slots)
  return { blocks, missing: slots.filter((slot) => !Object.hasOwn(blocks, slot)) }
}

/**
 * The rendered text with the fences of `slots` each on a line of its own. A page that shows the fences as text may join a fence
 * line to the line next to it (chatgpt.com, live 2026-12-07): the closing line of one output and the opening line of the next
 * as one run (`~~~~~~~~sources`), a JSON output's first line after the name (`~~~~sources{`) and its last before the closing run
 * (`}~~~~`). Only a run that names one of `slots` is taken apart, and a closing run only inside such a block.
 */
function unjoin(text: string, slots: readonly string[]): string {
  const lines: string[] = []
  let open: { char: string; length: number } | undefined
  for (const line of text.split('\n')) {
    const start = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line)
    const run = start?.[1] ?? ''
    // The name alone, or a JSON output's first line right after it: nothing else was seen joined, and `report-notes` is another name.
    const slot = start ? slots.find((name) => start[2]!.startsWith(name) && /^\s*$|^[{[]/.test(start[2]!.slice(name.length))) : undefined
    if (slot && (!open || (run[0] === open.char && run.length >= open.length + 3))) {
      // Inside a block the run is its closing line and the next block's opening line.
      if (open) lines.push(run.slice(0, open.length))
      const opening = open ? run.slice(open.length) : run
      const rest = start![2]!.slice(slot.length)
      lines.push(opening + slot, ...(rest.trim() ? [rest] : []))
      open = { char: run[0]!, length: opening.length }
      continue
    }
    // The closing run is counted back from the line's end.
    const body = line.trimEnd()
    let at = body.length
    while (open && at > 0 && body[at - 1] === open.char) at -= 1
    if (open && body.length - at >= open.length) {
      lines.push(...(body.slice(0, at).trim() ? [body.slice(0, at)] : []), body.slice(at))
      open = undefined
      continue
    }
    lines.push(line)
  }
  return lines.join('\n')
}

/**
 * An output without the control tokens its site leaks (the UI map's `answer.leakedTokens`), removed only where one sits at the very
 * start or end (whitespace around it ignored), repeatedly; one inside the content is kept. `removed` lists each removal; content
 * with none is returned as it was (WW6b).
 */
export function stripLeaked(content: string, tokens: readonly string[]): { content: string; removed: string[] } {
  const removed: string[] = []
  let text = content
  for (let found = true; found; ) {
    found = false
    for (const token of tokens) {
      const trimmed = text.trim()
      const rest = trimmed.startsWith(token) ? trimmed.slice(token.length) : trimmed.endsWith(token) ? trimmed.slice(0, -token.length) : undefined
      if (rest === undefined) continue
      text = rest
      removed.push(token)
      found = true
    }
  }
  return { content: removed.length ? text.trim() : content, removed }
}

const LANGUAGE_LABELS = new Set(['json', 'jsonc', 'json5', 'yaml', 'yml', 'toml', 'xml', 'csv', 'markdown', 'md', 'text', 'plaintext', 'txt'])

/**
 * A JSON output without the code block's language label (web-1): when the content, after blank lines, opens with a line that is
 * exactly a known language name and the rest is valid JSON, the label line and the blank lines around it are dropped. Anything
 * else is returned as it was.
 */
export function stripLanguageLabel(content: string): string {
  const found = /^\s*([A-Za-z0-9]+)[ \t]*(?:\r\n?|\n)/.exec(content)
  if (!found || !LANGUAGE_LABELS.has(found[1]!.toLowerCase())) return content
  const rest = content.slice(found[0].length).trim()
  try {
    JSON.parse(rest)
  } catch {
    return content
  }
  return rest
}

/**
 * A JSON output without the Markdown a Site writes around a URL (gemini.google.com, live 2026-12-06): where a URL is written as a
 * link to itself, `[https://a](https://a)`, the URL alone is kept. Only when the content is JSON before and after; a link whose
 * text is not its address is the Site's answer and stays.
 */
export function unlinkUrls(content: string): string {
  const isJson = (text: string): boolean => {
    try {
      JSON.parse(text)
      return true
    } catch {
      return false
    }
  }
  if (!isJson(content)) return content
  const plain = content.replace(/\[(https?:\/\/[^\]\s"\\]+)\]\(\1\)/g, '$1')
  return plain !== content && isJson(plain) ? plain : content
}

/** How many characters of the page's rendered text, whitespace ignored, are not the label or the code of `blocks` (the generic turn's WW5c). */
export function unblocked(rendered: string, blocks: ReadonlyArray<{ label: string; code: string }>): number {
  return withoutBlocks(rendered, blocks).replace(/\s/g, '').length
}

function withoutBlocks(rendered: string, blocks: ReadonlyArray<{ label: string; code: string }>): string {
  let text = rendered
  for (const { label, code: block } of blocks) {
    // The page's text may trim whitespace the block's code keeps (a last block ending in a space): whitespace is not counted, so match without it.
    const code = text.includes(block) ? block : block.trim()
    let at = code ? text.indexOf(code) : -1
    if (at < 0) continue
    // When the first match is inside the label, prefer the code just after it. A later prose quote is not a second block.
    const offset = label.indexOf(code)
    if (offset >= 0 && at >= offset && text.startsWith(label, at - offset)) {
      const end = at - offset + label.length
      const next = text.indexOf(code, end)
      if (next >= 0 && !text.slice(end, next).trim()) at = next
    }
    const named = label ? text.slice(0, at).lastIndexOf(label) : -1
    text =
      named >= 0 ? text.slice(0, named) + text.slice(named + label.length, at) + text.slice(at + code.length) : text.slice(0, at) + text.slice(at + code.length)
  }
  return text
}

/** Whether the text is Markdown with its characters escaped (a line of escaped tildes or backticks, or "\\:"), which never gives an output exactly (WW5d). */
function escapedMarkdown(markdown: string): boolean {
  return /^ {0,3}\\[~`]/m.test(markdown) || /\\:/.test(markdown)
}

/** The outputs an answer fills, and what it leaves outside them. */
export interface FilledOutputs {
  /** Each output's content, cleaned at its edges; one with no content is in `empty` instead. */
  contents: Record<string, string>
  missing: string[]
  empty: string[]
  /** Where each output came from: the rendered block that carries its name, the rendered text's own fences (`joined`: taken apart from the line next to them first), or the blocks in the order asked. */
  filled: Record<string, 'block' | 'rendered' | 'joined' | 'order'>
  /** Characters of the answer, whitespace ignored, outside the output blocks: many means an output may be cut short. */
  outside: number
  /** Per output, the leaked tokens removed from its edges. */
  stripped: Record<string, string[]>
  /** An output that several rendered blocks claim: none of them is taken. */
  ambiguous?: { slot: string; blocks: number }
}

/**
 * Fill each of `slots` from the answer: the rendered code block labelled with its name, verbatim; for any slot still
 * missing (the Site showed its fences as text), the fenced blocks of the rendered text, read once more with its joined
 * fence lines taken apart when an output is still missing. With `inOrder` (the map's `answer.blocksInOrder`: the Site
 * shows a fence's name nowhere), when neither found an output and there are exactly as many rendered blocks as outputs,
 * the blocks in the order the outputs were asked. The Site's leaked control tokens are removed at each output's edges,
 * a JSON output never starts with its block's language label, and its URLs are plain.
 */
export function fillOutputs(
  answer: { text: string; blocks: ReadonlyArray<{ label: string; code: string }> },
  slots: readonly string[],
  leakedTokens: readonly string[],
  options: { inOrder?: boolean } = {},
): FilledOutputs {
  const filled: FilledOutputs['filled'] = {}
  const contents: Record<string, string> = {}
  let missing: string[] = []
  for (const slot of slots) {
    const named = answer.blocks.filter((block) => block.label === slot)
    if (named.length > 1) return { contents: {}, missing: [], empty: [], filled: {}, outside: 0, stripped: {}, ambiguous: { slot, blocks: named.length } }
    if (named.length) [contents[slot], filled[slot]] = [named[0]!.code, 'block']
    else missing.push(slot)
  }
  let text = normalizeLineEndings(answer.text)
  const displayed = answer.blocks.map(({ label, code }) => ({ label, code: normalizeLineEndings(code) }))
  // A fenced text that names an output a rendered block already gave is a second claim on it: neither is chosen. The rendered
  // blocks' own code is taken out first, so a fence inside an output's content is not one.
  const given = slots.filter((slot) => filled[slot] === 'block')
  if (given.length && !escapedMarkdown(text)) {
    const bare = displayed.reduce((rest, { code }) => {
      if (rest.includes(code)) return rest.replace(code, '')
      // The page trims its last block's trailing whitespace. Do not remove a shorter match elsewhere in the answer.
      const end = code.trimEnd()
      return end && rest.endsWith(end) ? rest.slice(0, -end.length) : rest
    }, text)
    const claims = readBlocks(unjoin(bare, given), given).blocks
    const slot = given.find((name) => Object.hasOwn(claims, name))
    if (slot) return { contents: {}, missing: [], empty: [], filled: {}, outside: 0, stripped: {}, ambiguous: { slot, blocks: 2 } }
  }
  // A fence inside a named block is an example, not a missing output. Only take out multiline blocks with fences
  // before parsing: a short block (even a bare fence line) could also occur inside an actual output.
  let rendered = displayed.filter((block) => filled[block.label] === 'block')
  if (missing.length) {
    const nested = rendered.filter(({ code }) => code.trim().includes('\n') && /^ {0,3}(?:~~~|```)/m.test(code))
    text = withoutBlocks(text, nested)
    rendered = rendered.filter((block) => !nested.includes(block))
  }
  if (missing.length && !escapedMarkdown(text)) {
    let shown = parseBlocks(text, missing)
    // An output is missing: the page may have joined its fence line to the line next to it.
    const apart = shown.missing.length ? unjoin(text, missing) : text
    const again = apart === text ? shown : parseBlocks(apart, missing)
    const joined = again.missing.length < shown.missing.length
    if (joined) [text, shown] = [apart, again]
    for (const [slot, content] of Object.entries(shown.blocks)) {
      contents[slot] = content
      filled[slot] = joined ? 'joined' : 'rendered'
    }
    missing = shown.missing
  }
  const inOrder = options.inOrder === true && !Object.keys(contents).length && answer.blocks.length === slots.length
  if (inOrder) {
    missing = []
    slots.forEach((slot, index) => ([contents[slot], filled[slot]] = [answer.blocks[index]!.code, 'order']))
  }
  // Take out the fenced outputs and the remaining rendered blocks: what stays is outside.
  const fencedSlots = slots.filter((slot) => filled[slot] === 'rendered' || filled[slot] === 'joined')
  const outside = inOrder ? unblocked(text, displayed) : unblocked(fencedSlots.length ? readBlocks(text, fencedSlots).outside : text, rendered)
  const stripped: Record<string, string[]> = {}
  for (const [slot, content] of Object.entries(contents)) {
    const clean = stripLeaked(content, leakedTokens)
    if (clean.removed.length) stripped[slot] = clean.removed
    contents[slot] = unlinkUrls(stripLanguageLabel(clean.content))
  }
  // An output with no content (only whitespace) fails like a missing one, naming it.
  const empty = Object.keys(contents).filter((slot) => !contents[slot]!.trim())
  for (const slot of empty) delete contents[slot]
  return { contents, missing, empty, filled, outside, stripped }
}

/** Fill raw stream Markdown, rather than text and code blocks extracted independently from the page. */
export function fillMarkdownOutputs(
  markdown: string,
  slots: readonly string[],
  leakedTokens: readonly string[],
  options: { inOrder?: boolean } = {},
): FilledOutputs {
  const lines = normalizeLineEndings(markdown).split('\n')
  const blocks = fencedBlocks(lines)
  const result = fillOutputs({ text: '', blocks }, slots, leakedTokens, options)
  if (result.ambiguous) return result
  const inOrder = Object.values(result.filled).includes('order')
  const outside: string[] = []
  let cursor = 0
  for (const block of blocks) {
    if (!inOrder && result.filled[block.label] !== 'block') continue
    outside.push(lines.slice(cursor, block.start).join('\n'))
    cursor = block.end + 1
  }
  outside.push(lines.slice(cursor).join('\n'))
  return { ...result, outside: outside.join('\n').replace(/\s/g, '').length }
}
