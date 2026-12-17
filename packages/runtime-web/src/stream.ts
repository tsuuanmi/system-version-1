/**
 * The answer stream a page receives (ADR-0051), read by the Site's map: its frames, each entry's payload, the payload's
 * protobuf by field path. Pure functions over text; no Site is named and nothing here touches a page.
 */
import type { StreamSection } from './driver/ui-ops/map.ts'

/** The values the map's `fields` name, as found in one response's text. */
export interface Decoded {
  /** The last value found at `fields.answer`. */
  answer?: string
  /** The last value found at `fields.conversation`. */
  conversation?: string
  /** The first line of what failed to decode, when no answer was found. */
  error?: string
}

/**
 * `length-prefixed-json`: a decimal length line, then that many UTF-16 units holding one JSON array (the entries), the
 * newline after it counted or not. A frame cut short of its length, or not JSON, ends the reading: what came before it stays.
 */
function frames(body: string): { frames: unknown[][]; error?: string } {
  const out: unknown[][] = []
  let at = 0
  for (;;) {
    while (at < body.length && /\s/.test(body[at]!)) at += 1
    if (at >= body.length) return { frames: out }
    const eol = body.indexOf('\n', at)
    const length = eol < 0 ? NaN : Number(body.slice(at, eol))
    if (!Number.isInteger(length) || length < 0) return { frames: out }
    const text = body.slice(eol + 1, eol + 1 + length)
    let entries: unknown
    try {
      entries = JSON.parse(text)
    } catch {
      return { frames: out }
    }
    if (Array.isArray(entries)) out.push(entries)
    at = eol + 1 + length
  }
}

/** The fields of one protobuf message, by the wire format: varint, 64-bit, length-delimited, 32-bit. A cut or unknown field throws. */
function* fieldsOf(buffer: Buffer): Generator<{ number: number; data?: Buffer }> {
  let at = 0
  const varint = (): number => {
    let value = 0
    for (let shift = 0; shift < 70; shift += 7) {
      if (at >= buffer.length) throw new Error('protobuf: a varint is cut short')
      const byte = buffer[at++]!
      value += (byte & 127) * 2 ** shift
      if (byte < 128) return value
    }
    throw new Error('protobuf: a varint is too long')
  }
  while (at < buffer.length) {
    const tag = varint()
    const number = Math.floor(tag / 8)
    const wire = tag % 8
    if (number === 0) throw new Error('protobuf: field number 0')
    if (wire === 0) varint()
    else if (wire === 1 || wire === 5) {
      const size = wire === 1 ? 8 : 4
      if (at + size > buffer.length) throw new Error('protobuf: a fixed field is cut short')
      at += size
    } else if (wire === 2) {
      const size = varint()
      if (at + size > buffer.length) throw new Error('protobuf: a length-delimited field is cut short')
      yield { number, data: buffer.subarray(at, (at += size)) }
      continue
    } else throw new Error(`protobuf: wire type ${wire}`)
    yield { number }
  }
}

/** The last length-delimited value at `path` (field numbers, outermost first): a message is entered where the path goes on. */
function valueAt(buffer: Buffer, path: readonly number[]): Buffer | undefined {
  let found: Buffer | undefined
  for (const { number, data } of fieldsOf(buffer)) {
    if (number !== path[0] || !data) continue
    found = path.length === 1 ? data : (valueAt(data, path.slice(1)) ?? found)
  }
  return found
}

const pathOf = (dotted: string): number[] => dotted.split('.').map(Number)

/** What the map's `fields` find in a response's text; `error` is kept only when no answer was found, since a keep-alive is no protobuf either. */
export function decodeStream(body: string, section: StreamSection): Decoded {
  const paths = { answer: pathOf(section.fields.answer), conversation: section.fields.conversation ? pathOf(section.fields.conversation) : undefined }
  const found: Decoded = {}
  const fail = (message: string): void => {
    found.error ??= message.split('\n')[0]
  }
  for (const entries of frames(body).frames) {
    for (const entry of entries) {
      let payload: unknown = entry
      for (const step of section.payload) payload = Array.isArray(payload) ? payload[step] : undefined
      // A keep-alive is a short word, not a protobuf message: it fails to decode, and counts only when no answer was found at all.
      if (typeof payload !== 'string') continue
      try {
        const buffer = Buffer.from(payload, 'base64')
        const answer = valueAt(buffer, paths.answer)
        if (answer) found.answer = answer.toString('utf8')
        const conversation = paths.conversation && valueAt(buffer, paths.conversation)
        if (conversation) found.conversation = conversation.toString('utf8')
      } catch (error) {
        fail((error as Error).message)
      }
    }
  }
  if (found.answer !== undefined) delete found.error
  if (found.answer !== undefined) delete found.error
  return found
}
