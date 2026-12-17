/**
 * A fake gemini.google.com (webconf-1): the page the shipped map `ui/gemini.ui.yaml` binds, built from that map's
 * elements and nothing else, so a binding that drifts from this page fails a test. No real Site is contacted.
 * - the app is at `/app` (`/` is a landing page); the corner has a Google Account link, or a Sign in link when signed out;
 * - `rich-textarea` with a contenteditable `ql-editor`; the Send button (named "Send message") is enabled only with text
 *   in the composer, Enter in the composer sends too, and while an answer runs it is replaced by Stop;
 * - a mode picker button opens a `gem-menu` of `menuitemradio` items (a name line, a description line); a choice closes it;
 * - `temp-chat-button` turns the temporary chat on (the `chat-window` gets `is-temporary-chat`);
 * - a turn is `user-query` then `model-response`; the row `message-actions` shows in it only once it is finished; a
 *   heading only a screen reader shows ("Gemini said") starts it; a fence becomes `code-block`, headed by its name in
 *   `.code-block-decoration > span` (none with `plainBlocks`); a pasted text stays text (the map pastes nothing);
 * - `tip` puts a `gem-discovery-tooltip` over a `cdk-overlay-backdrop-showing` that takes every click until it is clicked.
 * - after a send the page opens a long-poll `GET /v1/processSession` (a WebChannel session, as the live page does) that answers
 *   with the answer it renders in the live framing: a decimal length line, then a JSON array of entries `[aid, [payload]]`, a
 *   payload being base64 protobuf (the answer's Markdown at `2.7.1.4.4.5.2.1`, the conversation id at `2.7.1.4.4.2.1`) or a
 *   keep-alive; `stream` makes it differ, not decode, or not come;
 * Each send is a `POST /api/send`, counted with the model it went out under and whether the Send button was clicked.
 */
import { type IncomingMessage, type Server, type ServerResponse, createServer } from 'node:http'

export interface GeminiOptions {
  signedIn?: boolean
  /** The answer, or a function of the prompt (default "OK"). */
  answer?: string | ((prompt: string) => string)
  /** Delay before the answer starts, in ms (default 200). */
  thinkMs?: number
  /** The Site's own error sentence in place of the answer, the row of actions shown. */
  failAnswer?: boolean
  /** The send reaches the Site and the composer clears, but no turn and no Stop ever show. */
  dropSend?: boolean
  challenge?: boolean
  challengeWithApp?: boolean
  plainBlocks?: boolean
  /** The model menu is open when the page loads. */
  menuOpen?: boolean
  models?: string[]
  tip?: 'shown' | 'onHover' | 'onSendHover' | 'none'
  /** The Send button does nothing when clicked (Enter still sends), so a test can tell which way a prompt went. */
  buttonDead?: boolean
  /** The long-poll stream beside the page: carries the answer the page renders (default), a different answer, a payload that is no protobuf, or never comes. */
  stream?: 'same' | 'differs' | 'garbled' | 'none'
}

const varint = (n: number): number[] => {
  const out: number[] = []
  for (; n > 127; n = Math.floor(n / 128)) out.push((n % 128) | 128)
  return [...out, n]
}
/** A length-delimited field of a protobuf message. */
const field = (number: number, data: Buffer): Buffer => Buffer.concat([Buffer.from(varint(number * 8 + 2)), Buffer.from(varint(data.length)), data])
/** The nested messages at `path` (field numbers, outermost first) ending in the string `value`. */
const nested = (path: number[], value: string): Buffer => path.reduceRight<Buffer>((inner, number) => field(number, inner), Buffer.from(value))
const frame = (entries: unknown[]): string => {
  const json = JSON.stringify(entries)
  return `${json.length + 1}\n${json}\n`
}

/** What the live page's long-poll answers (ADR-0051, captured 2026-12-16): a keep-alive, then the answer and the conversation id as base64 protobuf. */
export function geminiStream(answer: string, conversation: string): string {
  const message = Buffer.concat([nested([2, 7, 1, 4, 4, 5, 2, 1], answer), nested([2, 7, 1, 4, 4, 2, 1], conversation)])
  // The two paths share the outer messages in the live stream; the decoder reads the last value at each path.
  return frame([[1, ['noop']]]) + frame([[2, [message.toString('base64')]]])
}

const LANDING = '<!doctype html><title>Gemini</title><main><h1>Meet Gemini</h1></main>'

export class FakeGemini {
  readonly sent: string[] = []
  readonly models: string[] = []
  /** The answer the next long-poll carries: the one of the last send. */
  private streamed = ''
  /** Long-polls answered. */
  polls = 0
  /** Sends that were made by a click on the Send button. */
  clicks = 0
  private server: Server | undefined
  private readonly options: Required<GeminiOptions>
  origin = ''

  constructor(options: GeminiOptions = {}) {
    this.options = {
      signedIn: true,
      answer: 'OK',
      thinkMs: 200,
      failAnswer: false,
      dropSend: false,
      challenge: false,
      challengeWithApp: false,
      plainBlocks: false,
      menuOpen: false,
      models: ['Fast', 'Thinking', 'Pro'],
      tip: 'none',
      buttonDead: false,
      stream: 'same',
      ...options,
    }
  }

  async start(): Promise<string> {
    this.server = createServer((req, res) => void this.handle(req, res))
    await new Promise<void>((resolve) => this.server!.listen(0, '127.0.0.1', resolve))
    this.origin = `http://127.0.0.1:${(this.server.address() as { port: number }).port}`
    return this.origin
  }

  async stop(): Promise<void> {
    this.server?.closeAllConnections()
    await new Promise<void>((resolve) => this.server?.close(() => resolve()) ?? resolve())
  }

  private async handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const url = new URL(req.url ?? '/', this.origin)
    if (url.pathname === '/api/send' && req.method === 'POST') {
      let body = ''
      for await (const chunk of req) body += String(chunk)
      const { prompt, model, clicked } = JSON.parse(body) as { prompt: string; model: string; clicked: boolean }
      this.sent.push(prompt)
      this.models.push(model)
      if (clicked) this.clicks += 1
      const answer = typeof this.options.answer === 'function' ? this.options.answer(prompt) : this.options.answer
      this.streamed = answer
      return void res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ answer }))
    }
    if (url.pathname === '/v1/processSession' && req.method === 'GET') {
      this.polls += 1
      const { stream } = this.options
      const body =
        stream === 'garbled' ? frame([[2, ['/////w==']]]) : geminiStream(stream === 'differs' ? this.streamed.toUpperCase() : this.streamed, 'c_fake')
      await new Promise((resolve) => setTimeout(resolve, 30))
      return void res.writeHead(200, { 'content-type': 'application/json; charset=utf-8' }).end(body)
    }
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(url.pathname === '/app' ? this.page() : LANDING)
  }

  private page(): string {
    const o = this.options
    if (o.challenge) return '<!doctype html><title>Sorry</title><main><form id="captcha-form"><p>Are you a robot?</p></form></main>'
    const corner = o.signedIn
      ? '<a href="https://accounts.google.com/SignOutOptions?hl=en" aria-label="Google Account: Test">T</a>'
      : '<a href="https://accounts.google.com/ServiceLogin?hl=en">Sign in</a>'
    return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Gemini</title>
<style>
chat-window,rich-textarea,gem-menu,user-query,model-response,code-block,message-actions,temp-chat-button,uploader-file-preview,gem-discovery-tooltip{display:block}
.ql-editor{min-height:40px;border:1px solid #888;padding:4px}
.cdk-visually-hidden{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)}
[hidden]{display:none !important}
pre{margin:0 0 8px}
gem-menu{border:1px solid #888}
button[aria-label]{min-width:24px;min-height:24px}
</style></head><body>
<header>${corner}</header>
<chat-window id="chat">${o.challengeWithApp ? '<form id="captcha-form"><p>Are you a robot?</p></form>' : ''}
<temp-chat-button><button type="button" id="temp" aria-label="Turn on temporary chat">Temporary</button></temp-chat-button>
<section id="log"></section>
<div id="veil" class="cdk-overlay-backdrop cdk-overlay-backdrop-showing" hidden style="position:fixed;inset:0;z-index:10"></div>
<gem-discovery-tooltip id="tip" role="tooltip" hidden style="position:fixed;top:50%;left:50%;transform:translate(-50%,-50%);z-index:11;width:320px;height:200px;background:#eee">New: try another mode</gem-discovery-tooltip>
<div id="picker"><button type="button" id="mode" data-test-id="bard-mode-menu-button" aria-expanded="false">Mode: <span id="mode-name"></span></button>
<gem-menu data-test-id="gem-mode-menu" hidden></gem-menu></div>
<div id="files"></div>
<rich-textarea><div class="ql-editor" contenteditable="true" role="textbox" aria-label="Enter a prompt here" id="box"></div></rich-textarea>
<button type="button" class="send-button" aria-label="Send message" id="send" disabled>Go</button>
<button type="button" aria-label="Stop response" id="stop" hidden>Stop</button>
</chat-window>
<script>const OPT = ${JSON.stringify({ ...o, answer: undefined })}</script>
<script>${SCRIPT}</script></body></html>`
  }
}

const SCRIPT = String.raw`
const $ = (id) => document.getElementById(id)
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const FENCE = String.fromCharCode(96).repeat(3)
const FENCES = new RegExp(FENCE + '([^\\n]*)\\n([\\s\\S]*?)\\n' + FENCE)
function render(text) {
  const parts = text.split(FENCES)
  let html = ''
  for (let i = 0; i < parts.length; i += 3) {
    html += esc(parts[i]).split('\n').filter((line) => line.trim()).map((line) => '<p>' + line.replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<a href="$2">$1</a>') + '</p>').join('')
    if (i + 2 < parts.length) html += '<code-block>' + (OPT.plainBlocks ? '' : '<div class="code-block-decoration"><span>' + esc(parts[i + 1]) + '</span></div>') + '<pre><code data-test-id="code-content">' + esc(parts[i + 2]) + '</code></pre></code-block>'
  }
  return html
}
let model = OPT.models[0]
const closeMenu = () => { $('mode').nextElementSibling.hidden = true; $('mode').setAttribute('aria-expanded', 'false') }
function renderModels() {
  $('mode-name').textContent = model
  const menu = document.querySelector('gem-menu')
  menu.innerHTML = '<div role="menu">' + OPT.models.map((m) => '<button type="button" role="menuitemradio" aria-checked="' + (m === model) + '"><div>' + esc(m) + '</div><div>about ' + esc(m) + '</div></button>').join('') + '</div>'
  for (const [i, item] of menu.querySelectorAll('[role=menuitemradio]').entries()) item.onclick = () => { model = OPT.models[i]; closeMenu(); renderModels() }
}
renderModels()
$('mode').onclick = () => { const menu = document.querySelector('gem-menu'); const open = menu.hidden; menu.hidden = !open; $('mode').setAttribute('aria-expanded', String(open)) }
if (OPT.menuOpen) $('mode').click()
document.addEventListener('keydown', (event) => { if (event.key === 'Escape') closeMenu() })
$('temp').onclick = () => {
  const on = $('chat').classList.toggle('is-temporary-chat')
  $('temp').setAttribute('aria-label', on ? 'Turn off temporary chat' : 'Turn on temporary chat')
}
const showTip = () => { $('veil').hidden = false; $('tip').hidden = false }
$('veil').onclick = () => { $('veil').hidden = true; $('tip').hidden = true }
if (OPT.tip === 'shown') showTip()
if (OPT.tip === 'onHover') $('mode').addEventListener('mouseover', showTip, { once: true })
if (OPT.tip === 'onSendHover') $('send').addEventListener('mouseover', showTip, { once: true })
const typed = () => $('box').innerText.replace(/\n+$/, '')
$('box').addEventListener('input', () => { $('send').disabled = !typed().trim() })
$('box').addEventListener('keydown', (event) => { if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); submit(false) } })
$('send').onclick = () => { if (!OPT.buttonDead) submit(true) }
async function submit(clicked) {
  const prompt = typed().trim()
  if (!prompt) return
  $('box').textContent = ''
  $('send').disabled = true
  const res = await fetch('/api/send', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ prompt, model, clicked }) })
  const { answer } = await res.json()
  // The long-poll of the session, opened once the send is made; its body is read to the end before the answer is shown as finished.
  const streamed = OPT.stream === 'none' ? undefined : fetch('/v1/processSession?SID=1&RID=rpc').then((r) => r.text()).catch(() => '')
  if (OPT.dropSend) return
  $('send').hidden = true
  $('stop').hidden = false
  const me = document.createElement('user-query')
  me.textContent = prompt
  $('log').append(me)
  await wait(OPT.thinkMs)
  const bot = document.createElement('model-response')
  bot.innerHTML = '<h2 class="cdk-visually-hidden">Gemini said</h2><div class="body"></div>'
  $('log').append(bot)
  const words = answer.split(/(?<= )/)
  for (let i = 1; i <= words.length; i++) {
    bot.querySelector('.body').textContent = words.slice(0, i).join('')
    await wait(40)
  }
  await streamed
  bot.querySelector('.body').innerHTML = OPT.failAnswer ? '<p>I encountered an error doing what you asked. Could you try again?</p>' : render(answer)
  const actions = document.createElement('message-actions')
  actions.innerHTML = '<button type="button" aria-label="Copy"></button>'
  bot.append(actions)
  $('stop').hidden = true
  $('send').hidden = false
}
`
