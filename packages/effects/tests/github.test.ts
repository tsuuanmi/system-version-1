/**
 * `git.publish` against a real bare git remote (file://) and a fake GitHub
 * REST/GraphQL API recording every call.
 */
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createServer, type Server } from 'node:http'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { after, before, test } from 'node:test'
import type { Artifacts } from '@system/artifacts/contract'
import { memoryArtifacts } from '../../testing/support/memory.ts'
import { git, gitIn, makeRepo } from '../../testing/support/repo.ts'
import { GIT_TREE_KIND, gitTreeSchema, pin, snapshot, type EffectIntent, type EffectOutcome } from '@system/work'
import { git as runGit } from '@system/git'
import { githubPublisher, type PublishConfig } from '../src/github.ts'

const root = mkdtempSync(join(tmpdir(), 'system-effects-'))
interface Pull {
  number: number
  head: string
  base: string
  draft: boolean
  title: string
  node_id: string
  merged?: boolean
  mergeCommit?: string
}
const calls: string[] = []
let pulls: Pull[] = []
let api = ''
let bareOf = ''
let server: Server
/** How long the fake API takes to answer each request. */
let delayMs = 0
/** When set, the fake returns this HTTP 200 response without changing the draft. */
let graphqlReply: unknown
let omitDraft = false
let omitBase = false
let pullLink: string | undefined

before(async () => {
  server = createServer((req, res) => {
    let body = ''
    req.on('data', (d) => {
      body += d
    })
    req.on('end', () =>
      setTimeout(() => {
        calls.push(`${req.method} ${req.url} auth=${req.headers.authorization ?? '-'}`)
        const url = new URL(req.url!, 'http://x')
        const send = (status: number, value: unknown) => {
          res.writeHead(status, { 'content-type': 'application/json' })
          res.end(JSON.stringify(value))
        }
        const headSha = (branch: string) => {
          try {
            return git(bareOf, 'rev-parse', `refs/heads/${branch}`)
          } catch {
            return ''
          }
        }
        const view = (p: Pull) => ({
          ...p,
          draft: omitDraft ? undefined : p.draft,
          html_url: `https://github.example/pull/${p.number}`,
          base: omitBase ? undefined : { ref: p.base },
          head: { ref: p.head, sha: headSha(p.head) },
          merged_at: p.merged ? '2026-11-06T00:00:00Z' : null,
          merge_commit_sha: p.mergeCommit ?? null,
        })
        if (req.method === 'GET' && url.pathname === '/repos/tester/scratch/pulls') {
          if (pullLink) res.setHeader('Link', pullLink)
          const head = url.searchParams.get('head')!.split(':')[1]
          const state = url.searchParams.get('state') ?? 'open'
          return send(200, pulls.filter((p) => p.head === head && (state === 'all' || !p.merged)).map(view))
        }
        if (req.method === 'POST' && url.pathname === '/repos/tester/scratch/pulls') {
          const input = JSON.parse(body) as { head: string; base: string; draft: boolean; title: string }
          const pull = { number: pulls.length + 1, ...input, node_id: `PR_${pulls.length + 1}` }
          pulls.push(pull)
          return send(201, view(pull))
        }
        if (req.method === 'POST' && url.pathname === '/graphql') {
          if (graphqlReply !== undefined) return send(200, graphqlReply)
          const { variables } = JSON.parse(body) as { variables: { id: string } }
          const pull = pulls.find((p) => p.node_id === variables.id)!
          pull.draft = false
          return send(200, { data: { markPullRequestReadyForReview: { pullRequest: { isDraft: false } } } })
        }
        send(404, { message: 'not found' })
      }, delayMs),
    )
  })
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r))
  api = `http://127.0.0.1:${(server.address() as { port: number }).port}`
})
after(() => {
  server.close()
  rmSync(root, { recursive: true, force: true })
})

/** A kind that takes any content: these tests read the pinned criteria and config as the publisher does, not the schemas of the verifiers. */
const loose = (kind: string, schemaVersion: number) =>
  ({ kind, schemaVersion, content: { safeParse: (v: unknown) => ({ success: true, data: v }) } }) as unknown as Parameters<typeof memoryArtifacts>[0]
const store = () => memoryArtifacts({ ...GIT_TREE_KIND, content: gitTreeSchema }, loose('checks', 1), loose('checks', 2), loose('repo-config', 1)).artifacts

/**
 * The criteria a Work's checks were pinned with (ADR-0052): `checks@2` naming a `repo-config@1` version that holds `gates` and `checks`; `v1` pins them as `checks@1`, from a file at a commit, as a record
 * stored before ADR-0052 does.
 */
async function pinnedCriteria(
  artifacts: Artifacts,
  work: string,
  commit: string,
  { gates = [], checks = [{ name: 't', run: 'true', timeoutSeconds: 60 }], v1 = false }: { gates?: string[]; checks?: object[]; v1?: boolean } = {},
): Promise<string> {
  const producer = { type: 'system' as const, ref: 't' }
  if (v1)
    return (
      await artifacts.put({
        kind: 'checks',
        schemaVersion: 1,
        classification: 'local-private',
        producer,
        content: { name: 'repo-checks-v2', source: { repository: work, commit, path: '.system/checks.yaml' }, checks },
      })
    ).id
  const config = (await artifacts.put({ kind: 'repo-config', schemaVersion: 1, classification: 'local-private', producer, content: { gates, checks } })).id
  return (
    await artifacts.put({
      kind: 'checks',
      schemaVersion: 2,
      classification: 'local-private',
      producer,
      inputs: [config],
      content: { name: 'repo-checks-v2', source: { repository: work, config }, base: commit, checks },
    })
  ).id
}
const requiring = (criteria: string) => [{ capability: 'unit', criteria, verifier: { ref: 'v', version: '1' } }]

/** A working repository whose `origin` is a fresh bare repository, and a commit to publish. */
function setup(text = 'change\n') {
  const bare = makeRepo({ tmp: root, bare: true }).dir
  // `hooks/` comes from git's template directory, which a check in the Sandbox cannot see when git is installed under the hidden home.
  mkdirSync(join(bare, 'hooks'), { recursive: true })
  const made = makeRepo({ tmp: root, files: { 'README.md': 'base\n' } })
  const work = made.dir
  const run = made.git
  run('remote', 'add', 'origin', `file://${bare}`)
  run('push', '--quiet', 'origin', 'main')
  made.commit('change', { 'CHANGE.md': text })
  bareOf = bare
  return { bare, work, run, remoteRef: (branch: string) => git(bare, 'rev-parse', '--verify', '--quiet', `refs/heads/${branch}`) }
}

/** The HEAD commit as an attempt's capture leaves it: a git-tree Artifact, pinned. */
async function subjectOf(artifacts: Artifacts, work: string): Promise<string> {
  const tree = await snapshot(work)
  await pin(tree.repository, tree.commit)
  return (await artifacts.put({ ...GIT_TREE_KIND, content: tree, classification: 'local-private', producer: { type: 'worker', ref: 't' } })).id
}

const config = (extra: Partial<PublishConfig> = {}): PublishConfig => ({
  remote: 'origin',
  base: 'main',
  mergeInto: [],
  apiUrl: api,
  repository: 'tester/scratch',
  ...extra,
})
const intent = (subject: string, params: EffectIntent['params'] = {}, workId = 'work:1111-aaaa'): EffectIntent => ({
  operationId: `op:${subject.slice(7)}`,
  workId,
  stepId: 'publish',
  capability: 'git.publish',
  subject,
  params,
})

function fresh() {
  calls.length = 0
  pulls = []
}

test('apply pushes the exact commit to system/<work> and opens one draft pull request', async () => {
  fresh()
  const artifacts = store()
  const { work, remoteRef } = setup()
  const subject = await subjectOf(artifacts, work)
  const publisher = githubPublisher(artifacts, { token: async () => 'ghs_secret' }, config())
  const outcome = await publisher.apply(intent(subject))
  const commit = (await snapshot(work)).commit
  assert.equal(outcome.state, 'applied', outcome.reason)
  assert.equal(remoteRef('system/1111-aaaa'), commit)
  assert.equal(pulls.length, 1)
  assert.deepEqual([pulls[0]!.head, pulls[0]!.base, pulls[0]!.draft], ['system/1111-aaaa', 'main', true])
  assert.deepEqual(outcome.detail, {
    repository: 'tester/scratch',
    branch: 'system/1111-aaaa',
    commit,
    pullRequest: '1',
    url: 'https://github.example/pull/1',
    draft: 'true',
  })
  assert.ok(calls.every((c) => c.endsWith('auth=Bearer ghs_secret')))
})

test('applying the same operation again and reconciling it never opens a second pull request', async () => {
  fresh()
  const artifacts = store()
  const { work } = setup()
  const publisher = githubPublisher(artifacts, { token: async () => undefined }, config())
  const i = intent(await subjectOf(artifacts, work))
  assert.equal((await publisher.reconcile(i)).state, 'absent')
  await publisher.apply(i)
  const again = await publisher.apply(i)
  assert.equal(again.state, 'applied')
  assert.equal(pulls.length, 1)
  const found = await publisher.reconcile(i)
  assert.equal(found.state, 'applied')
  assert.equal(found.state === 'applied' && found.detail.pullRequest, '1')
  assert.equal(again.reason, `branch system/1111-aaaa holds ${again.detail.commit}; pull request #1 is open (draft)`)
  assert.deepEqual(again, found)
})

test('a branch pushed before a lost host opened the pull request reconciles as absent; apply then opens it once', async () => {
  fresh()
  const artifacts = store()
  const { work, run } = setup()
  const i = intent(await subjectOf(artifacts, work))
  run('push', '--quiet', 'origin', 'HEAD:refs/heads/system/1111-aaaa')
  const publisher = githubPublisher(artifacts, { token: async () => undefined }, config())
  const found = await publisher.reconcile(i)
  assert.equal(found.state, 'absent')
  assert.match(found.reason, /branch system\/1111-aaaa holds the commit, but no open pull request/)
  assert.equal((await publisher.apply(i)).state, 'applied')
  assert.equal(pulls.length, 1)
})

test('a new subject moves the system branch from the commit it last published, reusing the pull request', async () => {
  fresh()
  const artifacts = store()
  const { work, run, remoteRef } = setup()
  const publisher = githubPublisher(artifacts, { token: async () => undefined }, config())
  await publisher.apply(intent(await subjectOf(artifacts, work)))
  writeFileSync(join(work, 'CHANGE.md'), 'reworked\n')
  run('commit', '--quiet', '-am', 'rework')
  const second = await publisher.apply(intent(await subjectOf(artifacts, work)))
  assert.equal(second.state, 'applied')
  assert.equal(remoteRef('system/1111-aaaa'), (await snapshot(work)).commit)
  assert.equal(pulls.length, 1)
})

test('a system branch holding a commit System did not publish is refused, not overwritten', async () => {
  fresh()
  const artifacts = store()
  const { work, run, remoteRef } = setup()
  // Someone else's commit (the base, never captured by System) on the System branch.
  run('push', '--quiet', 'origin', 'HEAD~1:refs/heads/system/1111-aaaa')
  const foreign = remoteRef('system/1111-aaaa')
  const publisher = githubPublisher(artifacts, { token: async () => undefined }, config())
  const i = intent(await subjectOf(artifacts, work))
  await assert.rejects(() => publisher.apply(i), /system\/1111-aaaa holds .* which System did not publish/)
  assert.equal(remoteRef('system/1111-aaaa'), foreign)
  const found = await publisher.reconcile(i)
  assert.equal(found.state, 'absent')
  assert.equal(pulls.length, 0)
})

test('ready: true needs approval, then marks the draft ready; other parameters are refused', async () => {
  fresh()
  const artifacts = store()
  const { work } = setup()
  const publisher = githubPublisher(artifacts, { token: async () => undefined }, config())
  const i = intent(await subjectOf(artifacts, work), { ready: true })
  assert.equal(publisher.approval(intent('sha256:' + '0'.repeat(64))), undefined)
  assert.equal(publisher.approval(i), 'marking the pull request ready for review')
  const outcome = await publisher.apply(i)
  assert.equal(outcome.detail.draft, 'false')
  assert.equal(pulls[0]!.draft, false)
  const reused = await publisher.apply(intent(i.subject))
  assert.equal(reused.reason, `branch system/1111-aaaa holds ${outcome.detail.commit}; pull request #1 is open (ready for review)`)
  assert.deepEqual(reused, await publisher.reconcile(i))
  assert.throws(() => publisher.validate('git.publish', { branch: 'dev' }), /unknown parameter branch/)
  assert.throws(() => publisher.validate('git.publish', { ready: 'yes' }), /ready must be true or false/)
  assert.doesNotThrow(() => publisher.validate('git.publish', { ready: false }))
})

test('ready: a mutation must confirm the draft is ready even on HTTP 200', async () => {
  fresh()
  const artifacts = store()
  const { work } = setup()
  const publisher = githubPublisher(artifacts, { token: async () => undefined }, config())
  const i = intent(await subjectOf(artifacts, work), { ready: true })
  graphqlReply = { data: null, errors: [{ message: 'Pull request is not ready: ' + 'x'.repeat(400) }, { message: 'second' }] }
  try {
    await assert.rejects(
      () => publisher.apply(i),
      (e: Error) =>
        e.constructor.name === 'GitHubError' && e.message.includes('Pull request is not ready') && !e.message.includes('second') && e.message.length < 400,
    )
    for (const data of [{ markPullRequestReadyForReview: { pullRequest: { isDraft: true } } }, null]) {
      graphqlReply = { data }
      await assert.rejects(() => publisher.apply(i), /did not confirm pull request #1 is ready/)
      assert.equal((await publisher.reconcile(i)).state, 'absent')
    }
  } finally {
    graphqlReply = undefined
  }
  assert.equal(pulls[0]!.draft, true)
})

test('ready: a REST response without draft cannot establish readiness on create, recovery or reuse', async () => {
  fresh()
  const artifacts = store()
  const { work } = setup()
  const publisher = githubPublisher(artifacts, { token: async () => undefined }, config())
  const i = intent(await subjectOf(artifacts, work), { ready: true })
  omitDraft = true
  try {
    await assert.rejects(() => publisher.apply(i), /draft status/)
    assert.equal((await publisher.reconcile(i)).state, 'unknown')
    await assert.rejects(() => publisher.apply(i), /draft status/)
    assert.equal(pulls.length, 1)
    assert.equal(pulls[0]!.draft, true)
  } finally {
    omitDraft = false
  }
  assert.equal((await publisher.reconcile(i)).state, 'absent')
})

test('reconcile: an open pull request with an unreadable base is not proof the publish is absent', async () => {
  fresh()
  const artifacts = store()
  const { work } = setup()
  const publisher = githubPublisher(artifacts, { token: async () => undefined }, config())
  const i = intent(await subjectOf(artifacts, work))
  assert.equal((await publisher.apply(i)).state, 'applied')
  calls.length = 0
  omitBase = true
  try {
    const read = await publisher.reconcile(i)
    assert.equal(read.state, 'unknown')
    assert.match(read.reason, /base.*#1/)
  } finally {
    omitBase = false
  }
  assert.equal((await publisher.reconcile(i)).state, 'applied')
  assert.ok(calls.every((call) => call.startsWith('GET ')))
})

test('a partial pull list can prove a match, not absence or permission to publish', async () => {
  fresh()
  const artifacts = store()
  const { work, run } = setup()
  run('push', '--quiet', 'origin', 'HEAD:refs/heads/system/1111-aaaa')
  const publisher = githubPublisher(artifacts, { token: async () => undefined }, config())
  const i = intent(await subjectOf(artifacts, work))
  pullLink = `<${api}/pulls?page=3>; rel="last", <${api}/pulls?page=2>; rel="next"`
  try {
    pulls.push(foreignPull())
    assert.equal((await publisher.reconcile(i)).state, 'unknown')
    pulls = []
    await assert.rejects(() => publisher.apply(i), /incomplete/)
    pulls.push(foreignPull({ base: 'main', draft: true }))
    assert.equal((await publisher.reconcile(i)).state, 'applied')
    await assert.rejects(() => publisher.apply({ ...i, params: { ready: true } }), /incomplete/)
    pullLink = `<${api}/pulls>; rel="alternate"`
    pulls = []
    assert.equal((await publisher.reconcile(i)).state, 'absent')
    assert.equal(calls.length, 5)
    assert.ok(calls.every((call) => call.startsWith('GET ')))
  } finally {
    pullLink = undefined
  }
})

test('an unreachable remote reconciles as unknown, and apply throws', async () => {
  fresh()
  const artifacts = store()
  const { work, run } = setup()
  run('remote', 'set-url', 'origin', `file://${join(root, 'no-such-remote')}`)
  const publisher = githubPublisher(artifacts, { token: async () => undefined }, config())
  const i = intent(await subjectOf(artifacts, work))
  const found = await publisher.reconcile(i)
  assert.equal(found.state, 'unknown')
  await assert.rejects(() => publisher.apply(i))
  assert.equal(pulls.length, 0)
})

test('the token reaches git only through its environment, never its arguments', async () => {
  fresh()
  const artifacts = store()
  const { work } = setup()
  const seen: { args: string[]; env: Record<string, string> }[] = []
  const recordingGit = async (_dir: string, args: string[], extra: Record<string, string> = {}) => {
    seen.push({ args, env: extra })
    return args[0] === 'remote' ? 'https://github.com/tester/scratch.git\n' : ''
  }
  const publisher = githubPublisher(artifacts, { token: async () => 'ghs_secret', git: recordingGit }, config())
  assert.equal((await publisher.apply(intent(await subjectOf(artifacts, work)))).state, 'applied')
  const header = `Authorization: Basic ${Buffer.from('x-access-token:ghs_secret').toString('base64')}`
  for (const s of seen) assert.ok(!s.args.join(' ').includes('ghs_secret'), s.args.join(' '))
  const network = seen.filter((s) => s.args[0] === 'push' || s.args[0] === 'ls-remote')
  assert.deepEqual(
    network.map((s) => s.args[0]),
    ['ls-remote', 'push'],
  )
  assert.ok(network.every((s) => s.env.GIT_CONFIG_VALUE_0 === header && s.env.GIT_CONFIG_KEY_0 === 'http.extraHeader'))
})

async function recordedApply(url: string, extra: Partial<PublishConfig>) {
  fresh()
  const artifacts = store()
  const { work } = setup()
  const seen: { args: string[]; env: Record<string, string> }[] = []
  const recordingGit = async (_dir: string, args: string[], env: Record<string, string> = {}) => {
    seen.push({ args, env })
    return args[0] === 'remote' ? `${url}\n` : ''
  }
  const publisher = githubPublisher(artifacts, { token: async () => 'ghs_secret', git: recordingGit }, config(extra))
  const result = await publisher.apply(intent(await subjectOf(artifacts, work)))
  return { result, seen }
}
const holdsToken = (seen: { env: Record<string, string> }[]) => seen.some((s) => Object.values(s.env).some((v) => v.includes('Authorization')))

test('a remote whose host only looks like github.com has no forge and gets no token header', async () => {
  for (const url of ['https://notgithub.com/a/b.git', 'https://example.org/github.com/a/b.git', 'https://github.com.evil.org/a/b.git', 'not a url']) {
    const { result, seen } = await recordedApply(url, { repository: undefined })
    assert.equal((result.detail as { forge?: string }).forge, 'none', url)
    assert.ok(!holdsToken(seen), url)
    assert.equal(calls.length, 0, url)
  }
})

test('with repository set, a remote off github.com gets no token header', async () => {
  const { seen } = await recordedApply('https://git.example.org/a/b.git', {})
  assert.ok(seen.some((s) => s.args[0] === 'push'))
  assert.ok(!holdsToken(seen))
})

test('github.com remotes in https, ssh and scp-like form are GitHub with their owner/name', async () => {
  for (const url of [
    'https://github.com/tester/scratch.git',
    'ssh://git@github.com/tester/scratch.git',
    'git@github.com:tester/scratch.git',
    'https://GitHub.com/tester/scratch',
  ]) {
    const { result, seen } = await recordedApply(url, { repository: undefined })
    const detail = result.detail as { forge?: string }
    assert.notEqual(detail.forge, 'none', url)
    assert.equal(holdsToken(seen), url.startsWith('https://'), url)
    assert.ok(
      calls.some((c) => c.includes('/repos/tester/scratch/')),
      url,
    )
  }
})

const mergeConfig = (extra: Partial<PublishConfig> = {}) => config({ mergeInto: ['main'], ...extra })
const merging = { merge: true }
const mergeCalls = () => calls.filter((c) => c.startsWith('PUT '))

test('merge: true is refused unless the base is on the mergeInto allowlist, naming it; and not with ready', () => {
  const artifacts = store()
  const open = githubPublisher(artifacts, { token: async () => undefined }, config({ base: 'dev', mergeInto: ['dev'] }))
  assert.doesNotThrow(() => open.validate('git.publish', { merge: true }))
  assert.doesNotThrow(() => open.validate('git.publish', { merge: false }))
  assert.throws(() => open.validate('git.publish', { merge: 'yes' }), /merge must be true or false/)
  assert.throws(() => open.validate('git.publish', { merge: true, ready: true }), /merge and ready cannot be combined/)
  for (const mergeInto of [[], ['dev']]) {
    const closed = githubPublisher(artifacts, { token: async () => undefined }, config({ base: 'main', mergeInto }))
    assert.throws(() => closed.validate('git.publish', { merge: true }), /base main is not in mergeInto \[.*\]/)
    assert.doesNotThrow(() => closed.validate('git.publish', { merge: false }))
  }
})

test('merge needs no approval; ready still does', async () => {
  const artifacts = store()
  const publisher = githubPublisher(artifacts, { token: async () => undefined }, mergeConfig())
  assert.equal(publisher.approval(intent('sha256:' + '0'.repeat(64), merging)), undefined)
  assert.equal(publisher.approval(intent('sha256:' + '0'.repeat(64), { ready: true })), 'marking the pull request ready for review')
})

/** A publisher whose merge queue checks a merge commit with `verdicts` in turn (pass when used up); what it checked is in `checked`. */
function queue(
  artifacts: Artifacts,
  verdicts: { verdict: 'pass' | 'fail' | 'hold'; reason: string; verdicts?: string[]; failure?: { kind: 'check'; check: string; test?: string } }[] = [],
  during?: () => void,
) {
  const checked: { commit: string; parent?: string }[] = []
  const publisher = githubPublisher(
    artifacts,
    {
      token: async () => undefined,
      async check(subject) {
        const read = artifacts.get(subject)
        const tree = read.state === 'stored' ? (read.envelope.content as { commit: string; parent?: string }) : { commit: '' }
        checked.push({ commit: tree.commit, parent: tree.parent })
        during?.()
        return { ...(verdicts.shift() ?? { verdict: 'pass', reason: 'all checks passed' }), evidence: [] }
      },
    },
    mergeConfig(),
  )
  return { publisher, checked }
}
const parents = (bare: string, commit: string) => git(bare, 'rev-list', '--parents', '-n', '1', commit).split(' ').slice(1)

test('merge: a change that already contains the tip moves main to it, with no merge call and no check again', async () => {
  fresh()
  const artifacts = store()
  const { work, remoteRef } = setup()
  const { publisher, checked } = queue(artifacts)
  const outcome = await publisher.apply(intent(await subjectOf(artifacts, work), merging))
  const commit = (await snapshot(work)).commit
  assert.equal(outcome.state, 'applied', outcome.reason)
  assert.equal(remoteRef('main'), commit, 'main is exactly the checked commit')
  assert.throws(() => remoteRef('system/1111-aaaa'), 'the merged branch is deleted')
  assert.deepEqual([outcome.detail.merged, outcome.detail.mergeCommit, outcome.detail.draft, outcome.detail.branchDeleted], ['true', commit, 'false', 'true'])
  assert.deepEqual([checked, mergeCalls()], [[], []])
  assert.equal(pulls[0]!.draft, false)
  // Again: main already holds it; nothing is pushed or checked.
  calls.length = 0
  const again = await publisher.apply(intent(await subjectOf(artifacts, work), merging))
  assert.equal(again.state, 'applied', again.reason)
  assert.equal(calls.filter((c) => !c.startsWith('GET ')).length, 0)
})

test('merge: two changes on the same tip; the second is merged only after its checks pass on a merge with the tip that has the first', async () => {
  fresh()
  const artifacts = store()
  const { work, run, bare, remoteRef } = setup()
  const first = await subjectOf(artifacts, work)
  const firstCommit = run('rev-parse', 'HEAD')
  run('checkout', '--quiet', '--detach', 'HEAD~1')
  writeFileSync(join(work, 'OTHER.md'), 'other\n')
  run('add', '.')
  run('commit', '--quiet', '-m', 'other')
  const second = await subjectOf(artifacts, work)
  const secondCommit = run('rev-parse', 'HEAD')
  const { publisher, checked } = queue(artifacts)
  // Both at once: the queue takes them one at a time.
  const [a, b] = await Promise.all([publisher.apply(intent(first, merging, 'work:1111-aaaa')), publisher.apply(intent(second, merging, 'work:2222-bbbb'))])
  assert.equal(a.state, 'applied', a.reason)
  assert.equal(b.state, 'applied', b.reason)
  // Whichever the queue took first went in as it is; the other was merged with it, checked, then pushed.
  const [ahead, after] = a.detail.checkedOn ? [b, a] : [b.detail.checkedOn ? a : b, a.detail.checkedOn ? a : b]
  assert.equal(ahead.detail.checkedOn, undefined)
  assert.deepEqual(checked, [{ commit: after.detail.mergeCommit, parent: ahead.detail.mergeCommit }], 'the later was checked on its merge with the earlier')
  assert.deepEqual(parents(bare, after.detail.mergeCommit!).sort(), [firstCommit, secondCommit].sort(), 'the merge commit joins exactly the two changes')
  assert.equal(parents(bare, after.detail.mergeCommit!)[0], ahead.detail.mergeCommit)
  assert.equal(remoteRef('main'), after.detail.mergeCommit)
  assert.equal(after.detail.checkedOn, ahead.detail.mergeCommit)
  assert.equal(after.detail.branchDeleted, 'true', 'the pinned merge is safe to clean up')
})

test("ADR-0050: the merge commit System writes repeats the change's subject and names its Work and branch in trailers", async () => {
  fresh()
  const artifacts = store()
  const { work, run, bare } = setup()
  const first = await subjectOf(artifacts, work)
  run('checkout', '--quiet', '--detach', 'HEAD~1')
  writeFileSync(join(work, 'OTHER.md'), 'other\n')
  run('add', '.')
  run('commit', '--quiet', '-m', 'web-5: Show the title in the commit', '-m', 'Item: web-5\nWork: work:2222-bbbb')
  const second = await subjectOf(artifacts, work)
  const { publisher } = queue(artifacts)
  const a = await publisher.apply(intent(first, merging, 'work:1111-aaaa'))
  assert.equal(a.state, 'applied', a.reason)
  const b = await publisher.apply(intent(second, merging, 'work:2222-bbbb'))
  assert.equal(b.state, 'applied', b.reason)
  const message = `${git(bare, 'log', '-1', '--format=%B', b.detail.mergeCommit!)}\n`
  assert.equal(message.split('\n')[0], 'Merge "web-5: Show the title in the commit" into main')
  const trailers = execFileSync('git', ['interpret-trailers', '--parse'], { input: message, encoding: 'utf8' }).trim()
  assert.equal(trailers, 'Work: work:2222-bbbb\nBranch: system/2222-bbbb')
})

test('merge: a conflict with the tip fails naming the files; a failed check on the merge fails; main does not move', async (t) => {
  fresh()
  const artifacts = store()
  const { work, run, remoteRef } = setup()
  const first = await subjectOf(artifacts, work)
  run('checkout', '--quiet', '--detach', 'HEAD~1')
  writeFileSync(join(work, 'CHANGE.md'), 'a different change\n')
  run('add', '.')
  run('commit', '--quiet', '-m', 'conflicting')
  const conflicting = await subjectOf(artifacts, work)
  run('checkout', '--quiet', '--detach', 'HEAD~1')
  writeFileSync(join(work, 'THIRD.md'), 'third\n')
  run('add', '.')
  run('commit', '--quiet', '-m', 'third')
  const third = await subjectOf(artifacts, work)
  const { publisher } = queue(artifacts, [
    { verdict: 'fail', reason: 'failed: unit: a.test.ts "x": 1 !== 2', failure: { kind: 'check', check: 'unit', test: 'a.test.ts "x"' } },
  ])
  const merged = await publisher.apply(intent(first, merging, 'work:1111-aaaa'))
  const tip = remoteRef('main')
  const conflict: EffectOutcome & { rejected?: string } = await publisher.apply(intent(conflicting, merging, 'work:2222-bbbb'))
  assert.equal(conflict.state, 'failed')
  assert.match(conflict.reason, /merge conflict with main at [0-9a-f]{12}: CHANGE\.md/)
  assert.equal(conflict.cause, 'conflict')
  const failed: EffectOutcome & { rejected?: string } = await publisher.apply(intent(third, merging, 'work:3333-cccc'))
  assert.equal(failed.state, 'failed')
  assert.equal(failed.cause, undefined, 'a failed merge check is not Outside')
  assert.deepEqual(failed.failure, { kind: 'check', check: 'unit', test: 'a.test.ts "x"' }, "the verdict's fields ride on the outcome")
  assert.match(failed.reason, /checks on the merge with main at [0-9a-f]{12}: fail: failed: unit: a\.test\.ts "x": 1 !== 2/)
  assert.equal(remoteRef('main'), tip)
  assert.equal(merged.detail.mergeCommit, tip)
  for (const [outcome, rejected] of [
    [conflict, 'conflict'],
    [failed, 'merge-check'],
  ] as const) {
    await t.test(`observed ${rejected} carries the pinned base tip`, () => {
      assert.equal(outcome.rejected, rejected)
      assert.equal(outcome.detail.baseCommit, tip)
      assert.ok(outcome.detail.base)
      const base = artifacts.get(outcome.detail.base)
      assert.ok(base.state === 'stored')
      assert.equal(base.envelope.kind, 'git-tree')
      assert.deepEqual(base.envelope.content, { repository: work, commit: tip, tree: run('rev-parse', `${tip}^{tree}`), parent: tip })
      assert.equal(run('rev-parse', `refs/system/artifacts/${tip}`), tip)
    })
  }
  const unchecked: EffectOutcome & { rejected?: string } = await githubPublisher(artifacts, { token: async () => undefined }, mergeConfig()).apply(
    intent(third, merging, 'work:4444-dddd'),
  )
  assert.equal(unchecked.state, 'failed')
  assert.match(unchecked.reason, /no checks to run/)
  assert.equal(unchecked.rejected, undefined)
})

test('merge: a held check leaves main alone and names the merge commit; once that commit is approved it is pushed as it is, with no check again', async () => {
  fresh()
  const artifacts = store()
  const { work, run, remoteRef } = setup()
  const first = await subjectOf(artifacts, work)
  run('checkout', '--quiet', '--detach', 'HEAD~1')
  writeFileSync(join(work, 'OTHER.md'), 'other\n')
  run('add', '.')
  run('commit', '--quiet', '-m', 'other')
  const second = await subjectOf(artifacts, work)
  // main moves on with the first change, so the second needs a merge.
  const ahead = queue(artifacts)
  assert.equal((await ahead.publisher.apply(intent(first, merging, 'work:1111-aaaa'))).state, 'applied')
  const tip = remoteRef('main')
  const verdict = 'sha256:' + 'b'.repeat(64)
  const { publisher, checked } = queue(artifacts, [{ verdict: 'hold', reason: 'inconclusive: flaky', verdicts: [verdict] }])
  const held: EffectOutcome & { held?: string } = await publisher.apply(intent(second, merging))
  assert.equal(held.state, 'failed')
  assert.equal(held.rejected, undefined)
  assert.ok(held.held, 'the outcome names the merge commit to approve')
  assert.equal(held.detail.verdicts, verdict)
  assert.equal(remoteRef('main'), tip)
  const read = artifacts.get(held.held!)
  assert.ok(read.state === 'stored')
  const merge = (read.envelope.content as { commit: string }).commit
  // Approved: the same merge commit goes in, and nothing is checked again.
  const done = await publisher.apply({ ...intent(second, merging), approvedMerge: held.held })
  assert.equal(done.state, 'applied', done.reason)
  assert.equal(checked.length, 1)
  assert.equal(remoteRef('main'), merge)
  assert.equal(done.detail.mergeCommit, merge)
  assert.equal(done.detail.checkedOn, undefined, 'operator approval alone is not a check')
})

test('merge: an approved merge commit that does not contain the change is not pushed', async () => {
  const w = await checkedMergeWorld()
  // A merge made on the tip for another subject: it parents the tip and lacks `second`.
  const tip = w.remoteRef('main')
  const stray = w.artifacts.put({
    ...GIT_TREE_KIND,
    content: { repository: w.work, commit: tip, tree: git(w.work, 'rev-parse', `${tip}^{tree}`).trim(), parent: tip },
    subject: { type: 'git-commit', ref: tip },
    classification: 'local-private',
    producer: { type: 'system', ref: 'git.publish' },
  })
  const { publisher, checked } = queue(w.artifacts)
  const done = await publisher.apply({ ...intent(w.second, merging), approvedMerge: (await stray).id })
  assert.equal(done.state, 'applied', done.reason)
  assert.equal(checked.length, 1)
  assert.notEqual(w.remoteRef('main'), tip)
  assert.doesNotMatch(done.reason, /approved by the operator/)
})

/** ADR-0027 decision 2 (speed-4): a checked merge (here the held one, a git-tree Artifact whose parent is the tip it was made on) as the checks step leaves it. */
async function checkedMergeWorld() {
  fresh()
  const artifacts = store()
  const w = setup()
  const first = await subjectOf(artifacts, w.work)
  w.run('checkout', '--quiet', '--detach', 'HEAD~1')
  writeFileSync(join(w.work, 'OTHER.md'), 'other\n')
  w.run('add', '.')
  w.run('commit', '--quiet', '-m', 'other')
  const second = await subjectOf(artifacts, w.work)
  assert.equal((await queue(artifacts).publisher.apply(intent(first, merging, 'work:1111-aaaa'))).state, 'applied')
  const held: EffectOutcome & { held?: string } = await queue(artifacts, [{ verdict: 'hold', reason: 'x' }]).publisher.apply(intent(second, merging))
  const merge = (artifacts.content(held.held!, 'git-tree') as { commit: string }).commit
  return { ...w, artifacts, second, checkedMerge: held.held!, merge }
}

test('merge: a publish whose base tip is unchanged pushes the checked merge and runs no check', async () => {
  const w = await checkedMergeWorld()
  const { publisher, checked } = queue(w.artifacts)
  const done = await publisher.apply({ ...intent(w.second, merging), checkedMerge: w.checkedMerge })
  assert.equal(done.state, 'applied', done.reason)
  assert.equal(checked.length, 0)
  assert.equal(w.remoteRef('main'), w.merge)
  assert.equal(done.detail.checkedOn, parents(w.bare, w.merge)[0])
  assert.match(done.reason, /pushed the checked merge/)
})

test('merge: a publish whose base tip moved checks a new merge once', async () => {
  const w = await checkedMergeWorld()
  const other = w.work + '-other'
  git(w.work, 'clone', '--quiet', `file://${w.bare}`, other)
  git(other, 'config', 'user.email', 't@t')
  git(other, 'config', 'user.name', 't')
  writeFileSync(join(other, 'MOVED.md'), 'moved\n')
  git(other, 'add', '.')
  git(other, 'commit', '--quiet', '-m', 'moved')
  git(other, 'push', '--quiet', 'origin', 'main')
  const { publisher, checked } = queue(w.artifacts)
  const done = await publisher.apply({ ...intent(w.second, merging), checkedMerge: w.checkedMerge })
  assert.equal(done.state, 'applied', done.reason)
  assert.equal(checked.length, 1)
  assert.notEqual(w.remoteRef('main'), w.merge)
  assert.equal(done.detail.checkedOn, git(other, 'rev-parse', 'HEAD'))
  assert.doesNotMatch(done.reason, /pushed the checked merge/)
})

/**
 * Item gate-1: the Work's checks are pinned from a config whose `gates` is a list of globs (`v1`: from a file, as before ADR-0052); main moves on by a commit of another file,
 * so the change merges cleanly; the change, made on the base, writes `files`.
 */
async function gatedChange(artifacts: Artifacts, files: Record<string, string>, gates = ['packages/effects/**'], v1 = false) {
  const w = setup()
  const base = w.run('rev-parse', 'HEAD~1')
  w.run('checkout', '--quiet', '--force', '--detach', base)
  const head = w.run('rev-parse', 'HEAD')
  writeFileSync(join(w.work, 'MAIN.md'), 'main\n')
  w.run('add', '.')
  w.run('commit', '--quiet', '-m', 'main moves on')
  w.run('push', '--quiet', 'origin', 'HEAD:main')
  const tip = w.run('rev-parse', 'HEAD')
  w.run('checkout', '--quiet', '--detach', head)
  for (const [file, text] of Object.entries(files)) {
    mkdirSync(dirname(join(w.work, file)), { recursive: true })
    writeFileSync(join(w.work, file), text)
  }
  w.run('add', '.')
  w.run('commit', '--quiet', '-m', 'change')
  const criteria = await pinnedCriteria(artifacts, w.work, head, { gates, v1 })
  return { ...w, tip, subject: await subjectOf(artifacts, w.work), required: requiring(criteria) }
}

test('gate-1: a Work whose criteria are a checks@1 (pinned from a file, before ADR-0052) cannot have its gates read, so every file of the change is held for approval (fail closed)', async () => {
  fresh()
  const artifacts = store()
  const { subject, tip, remoteRef, required } = await gatedChange(artifacts, { 'src/any.ts': 'x\n' }, ['docs/**'], true)
  const { publisher } = queue(artifacts)
  const held: EffectOutcome & { held?: string } = await publisher.apply({ ...intent(subject, merging, 'work:2222-bbbb'), required })
  assert.equal(held.state, 'failed')
  assert.ok(held.held, 'held for an approval')
  assert.match(held.reason, /cannot read the gates/)
  assert.equal(remoteRef('main'), tip, 'nothing merged')
})

test('gate-1: a change to a gate path is held after its checks pass, naming the paths and the approval; approving that commit merges it without a check', async () => {
  fresh()
  const artifacts = store()
  const { subject, tip, remoteRef, required } = await gatedChange(artifacts, { 'packages/effects/a.ts': 'x\n' })
  const verdict = 'sha256:' + 'c'.repeat(64)
  const { publisher, checked } = queue(artifacts, [{ verdict: 'pass', reason: 'checks passed', verdicts: [verdict] }])
  const held: EffectOutcome & { held?: string } = await publisher.apply({ ...intent(subject, merging, 'work:1111-aaaa'), required })
  assert.equal(held.state, 'failed')
  assert.ok(held.held, 'the outcome names the commit to approve')
  assert.match(held.reason, /gate paths packages\/effects\/a\.ts \(gates of the pinned config\)/)
  assert.match(held.reason, /`system approve work:1111-aaaa` approves commit [0-9a-f]{40}/)
  assert.equal(checked.length, 1, 'the checks ran first')
  assert.equal(held.detail.verdicts, verdict, 'the hold names the passing verdict for this merge')
  assert.equal(remoteRef('main'), tip, 'nothing merged')
  const done = await publisher.apply({ ...intent(subject, merging, 'work:1111-aaaa'), required, approvedMerge: held.held })
  assert.equal(done.state, 'applied', done.reason)
  assert.equal(checked.length, 1)
  assert.equal(remoteRef('main'), done.detail.mergeCommit)
})

test('gate-1: a change elsewhere merges as today', async () => {
  fresh()
  const artifacts = store()
  const { subject, remoteRef, required } = await gatedChange(artifacts, { 'docs/NOTE.md': 'note\n' })
  const { publisher } = queue(artifacts)
  const outcome = await publisher.apply({ ...intent(subject, merging), required })
  assert.equal(outcome.state, 'applied', outcome.reason)
  assert.equal(remoteRef('main'), outcome.detail.mergeCommit)
})

/** Main moves on after an Approval was asked for (a commit of another file); the work tree returns to the change. */
function moveMain(w: ReturnType<typeof setup>): string {
  const change = w.run('rev-parse', 'HEAD')
  w.run('fetch', '--quiet', 'origin')
  w.run('checkout', '--quiet', '--force', '--detach', 'origin/main')
  writeFileSync(join(w.work, 'MAIN2.md'), 'main again\n')
  w.run('add', '.')
  w.run('commit', '--quiet', '-m', 'main moves again')
  w.run('push', '--quiet', 'origin', 'HEAD:main')
  const tip = w.run('rev-parse', 'HEAD')
  w.run('checkout', '--quiet', '--detach', change)
  return tip
}

test('gate-3: an Approval of a gate-path change survives main moving: the merge is checked again and goes in without a second hold', async () => {
  fresh()
  const artifacts = store()
  const g = await gatedChange(artifacts, { 'packages/effects/a.ts': 'x\n' })
  const { publisher, checked } = queue(artifacts)
  const held: EffectOutcome & { held?: string } = await publisher.apply({ ...intent(g.subject, merging, 'work:1111-aaaa'), required: g.required })
  assert.ok(held.held)
  moveMain(g)
  const done = await publisher.apply({ ...intent(g.subject, merging, 'work:1111-aaaa'), required: g.required, approvedMerge: held.held })
  assert.equal(done.state, 'applied', done.reason)
  assert.equal(checked.length, 2, 'the merge checks ran on the new merge')
  assert.notEqual(done.detail.mergeCommit, held.held)
  assert.equal(g.remoteRef('main'), done.detail.mergeCommit)
})

test('gate-3: an Approval given for another commit of the change holds again', async () => {
  fresh()
  const artifacts = store()
  const g = await gatedChange(artifacts, { 'packages/effects/a.ts': 'x\n' })
  const { publisher } = queue(artifacts)
  const held: EffectOutcome & { held?: string } = await publisher.apply({ ...intent(g.subject, merging, 'work:1111-aaaa'), required: g.required })
  writeFileSync(join(g.work, 'packages/effects/a.ts'), 'y\n')
  g.run('commit', '--quiet', '-am', 'amended')
  moveMain(g)
  const amended = await subjectOf(artifacts, g.work)
  const again: EffectOutcome & { held?: string } = await publisher.apply({
    ...intent(amended, merging, 'work:1111-aaaa'),
    required: g.required,
    approvedMerge: held.held,
  })
  assert.ok(again.held, again.reason)
})

test('merge: main moving while the merge is checked is caught by the lease; the change is merged and checked again on the new tip', async () => {
  fresh()
  const artifacts = store()
  const { work, run, bare, remoteRef } = setup()
  run('checkout', '--quiet', '--detach', 'HEAD~1')
  writeFileSync(join(work, 'MINE.md'), 'mine\n')
  run('add', '.')
  run('commit', '--quiet', '-m', 'mine')
  const mine = await subjectOf(artifacts, work)
  // main is ahead of the change's base, so the change needs a merge; then someone merges by hand once while System checks it.
  const other = mkdtempSync(join(root, 'other-'))
  gitIn(root, ['clone', '--quiet', '-b', 'main', `file://${bare}`, other])
  const commitOther = (file: string) => {
    writeFileSync(join(other, file), `${file}\n`)
    for (const args of [
      ['add', '.'],
      ['commit', '--quiet', '-m', file],
      ['push', '--quiet', 'origin', 'HEAD:main'],
    ])
      git(other, ...args)
  }
  commitOther('AHEAD.md')
  let moved = false
  const byHand = () => {
    if (!moved) {
      moved = true
      commitOther('HAND.md')
    }
  }
  const { publisher, checked } = queue(artifacts, [], byHand)
  const draft = await publisher.apply(intent(mine))
  assert.equal(draft.detail.draft, 'true', draft.reason)
  const outcome = await publisher.apply(intent(mine, merging))
  assert.equal(outcome.state, 'applied', outcome.reason)
  assert.equal(checked.length, 2, 'checked again on the tip that moved')
  assert.equal(calls.filter((c) => c.startsWith('POST /graphql ')).length, 1, 'retrying the lease does not mark the same draft ready twice')
  assert.equal(checked[1]!.parent, git(other, 'rev-parse', 'HEAD').trim())
  assert.equal(remoteRef('main'), outcome.detail.mergeCommit)
})

test('merge: a push that landed but reported an error in the last round is applied, not failed as kept moving', async () => {
  fresh()
  const artifacts = store()
  const { work, run, bare, remoteRef } = setup()
  run('checkout', '--quiet', '--detach', 'HEAD~1')
  writeFileSync(join(work, 'MINE.md'), 'mine\n')
  run('add', '.')
  run('commit', '--quiet', '-m', 'mine')
  const mine = await subjectOf(artifacts, work)
  const other = mkdtempSync(join(root, 'other-'))
  gitIn(root, ['clone', '--quiet', '-b', 'main', `file://${bare}`, other])
  const commitOther = (file: string) => {
    writeFileSync(join(other, file), `${file}\n`)
    for (const args of [
      ['add', '.'],
      ['commit', '--quiet', '-m', file],
      ['push', '--quiet', 'origin', 'HEAD:main'],
    ])
      git(other, ...args)
  }
  commitOther('AHEAD.md')
  let pushes = 0
  // Rounds 0 and 1: others move main first, so the lease fails. Round 2: the push lands, then git reports an error.
  const wrapped: typeof runGit = async (dir, args, ...rest) => {
    if (args[0] !== 'push' || !args.some((a) => a.endsWith(':refs/heads/main'))) return runGit(dir, args, ...rest)
    const round = pushes++
    if (round < 2) commitOther(`MOVED-${round}.md`)
    const out = await runGit(dir, args, ...rest)
    if (round === 2) throw new Error('connection reset after the remote updated the ref')
    return out
  }
  const publisher = githubPublisher(
    artifacts,
    {
      token: async () => undefined,
      git: wrapped,
      check: async () => ({ verdict: 'pass', reason: 'all checks passed', evidence: [], verdicts: [`verdict-${pushes}`] }),
    },
    mergeConfig({ mergeRounds: 3 }),
  )
  const outcome = await publisher.apply(intent(mine, merging))
  assert.equal(pushes, 3)
  assert.equal(outcome.state, 'applied', outcome.reason)
  assert.equal(remoteRef('main'), outcome.detail.mergeCommit)
  assert.equal(outcome.detail.verdicts, 'verdict-2', 'the recorded verdict belongs to the exact merge that landed')
  assert.equal(outcome.detail.checkedOn, git(other, 'rev-parse', 'HEAD').trim())
  assert.equal(outcome.detail.pullRequest, '1')
})

test('reconcile with merge: true is applied once main holds the change, absent before, unknown when unreadable', async () => {
  fresh()
  const artifacts = store()
  const { work } = setup()
  const i = intent(await subjectOf(artifacts, work), merging)
  const { publisher } = queue(artifacts)
  const before = await publisher.reconcile(i)
  assert.equal(before.state, 'absent')
  assert.match(before.reason, /main does not hold/)
  await publisher.apply(i)
  calls.length = 0
  const merged = await publisher.reconcile(i)
  assert.equal(merged.state, 'applied', merged.reason)
  assert.equal(merged.state === 'applied' && merged.detail.merged, 'true')
  assert.equal(merged.detail.forge, undefined, 'a recovered GitHub merge is not a git-only publish')
  assert.equal(calls.filter((c) => !c.startsWith('GET ')).length, 0, 'reconcile only reads')
  const dead = githubPublisher(artifacts, { token: async () => undefined }, mergeConfig({ remote: 'nowhere' }))
  assert.equal((await dead.reconcile(i)).state, 'unknown')
})

/** The remote refuses to delete any branch (a pre-receive hook), as branch protection would. */
function refuseDeletion(bare: string) {
  const hook = join(bare, 'hooks', 'pre-receive')
  writeFileSync(
    hook,
    '#!/bin/sh\nwhile read old new ref; do [ "$new" = 0000000000000000000000000000000000000000 ] && { echo "protected branch" >&2; exit 1; }; done\nexit 0\n',
    { mode: 0o755 },
  )
}

test('merge: the system branch is deleted after the merge; without merge, or when the merge is refused, it stays', async () => {
  fresh()
  const artifacts = store()
  const kept = setup()
  const publisher = githubPublisher(artifacts, { token: async () => undefined }, mergeConfig())
  const draft = await publisher.apply(intent(await subjectOf(artifacts, kept.work)))
  assert.equal(draft.state, 'applied', draft.reason)
  assert.ok(kept.remoteRef('system/1111-aaaa'), 'no merge: kept')
  assert.equal(draft.detail.branchDeleted, undefined)
  assert.ok(
    calls.every((c) => !/merge/i.test(c)),
    'without merge: true, apply never calls the merge endpoint',
  )
  // A refused merge (conflict) keeps the branch.
  const clash = setup('one\n')
  const { publisher: queued } = queue(artifacts)
  const first = await queued.apply(intent(await subjectOf(artifacts, clash.work), merging, 'work:1111-aaaa'))
  assert.equal(first.state, 'applied', first.reason)
  const other = mkdtempSync(join(root, 'other-'))
  gitIn(root, ['clone', '--quiet', '-b', 'main', `file://${clash.bare}`, other])
  const o = (...args: string[]) => git(other, ...args)
  o('checkout', '--quiet', '-b', 'x', 'HEAD~1')
  writeFileSync(join(other, 'CHANGE.md'), 'two\n')
  o('add', '.')
  o('commit', '--quiet', '-m', 'two')
  const refused = (await queued.apply(intent(await subjectOf(artifacts, other), merging, 'work:2222-bbbb'))) as EffectOutcome & { rejected?: string }
  assert.equal(refused.rejected, 'conflict')
  assert.equal(refused.detail.branchDeleted, undefined)
})

test('merge: a remote that refuses the deletion leaves the effect applied, recording why; reconcile and a repeat delete once it allows', async () => {
  fresh()
  const artifacts = store()
  const { work, bare, remoteRef } = setup()
  refuseDeletion(bare)
  const { publisher } = queue(artifacts)
  const i = intent(await subjectOf(artifacts, work), merging)
  const outcome = await publisher.apply(i)
  assert.equal(outcome.state, 'applied', outcome.reason)
  assert.equal(outcome.detail.branchDeleted, 'false')
  assert.match(outcome.detail.branchDeleteReason!, /protected branch/)
  assert.ok(remoteRef('system/1111-aaaa'))
  rmSync(join(bare, 'hooks', 'pre-receive'))
  const reconciled = await publisher.reconcile(i)
  assert.equal(reconciled.state, 'applied')
  assert.equal(reconciled.state === 'applied' && reconciled.detail.branchDeleted, 'true')
  assert.throws(() => remoteRef('system/1111-aaaa'))
  const again = await publisher.apply(i)
  assert.equal(again.state, 'applied', again.reason)
  assert.equal(again.detail.branchDeleted, 'true', 'already gone is success')
})

/** A pull request for the System branch that someone opened against another base. */
const foreignPull = (extra: Partial<Pull> = {}): Pull => ({
  number: 1,
  head: 'system/1111-aaaa',
  base: 'other',
  draft: false,
  title: 'by hand',
  node_id: 'PR_1',
  ...extra,
})

test('an open pull request for the branch that targets another base fails, naming both, and is neither merged nor retargeted', async () => {
  for (const { params, matching } of [merging, {}].flatMap((params) => [
    { params, matching: false },
    { params, matching: true },
  ])) {
    fresh()
    const artifacts = store()
    const { work, run, remoteRef } = setup()
    const before = remoteRef('main')
    const branch = 'system/1111-aaaa'
    const previous = run('rev-parse', 'HEAD')
    await pin(work, previous)
    run('push', '--quiet', 'origin', `HEAD:refs/heads/${branch}`)
    commitFiles(run, work, { 'MORE.md': 'additional change' })
    pulls.push(foreignPull())
    if (matching) pulls.push(foreignPull({ number: 2, node_id: 'PR_2', base: 'main' }))
    const publisher = githubPublisher(artifacts, { token: async () => undefined }, mergeConfig())
    const outcome = await publisher.apply(intent(await subjectOf(artifacts, work), params))
    assert.equal(outcome.state, 'failed', outcome.reason)
    assert.match(outcome.reason, /#1/)
    assert.match(outcome.reason, /other/)
    assert.match(outcome.reason, /main/)
    assert.equal(mergeCalls().length, 0)
    assert.equal(pulls.length, matching ? 2 : 1)
    assert.equal(remoteRef('main'), before)
    assert.equal(remoteRef(branch), previous)
    assert.deepEqual([pulls[0]!.base, pulls[0]!.merged], ['other', undefined])
    assert.equal(calls.filter((c) => !c.startsWith('GET ')).length, 0)
  }
})

test("the pull request body lists the changed tests with the Worker's reasons, and says none when there are none", async () => {
  fresh()
  const artifacts = store()
  const { work } = setup()
  const publisher = githubPublisher(artifacts, { token: async () => undefined }, config())
  const subject = await subjectOf(artifacts, work)
  await publisher.apply({
    ...intent(subject),
    changedTests: [
      { path: 'tests/a.test.ts', change: 'modified', reason: 'the message changed' },
      { path: 'tests/b.test.ts', change: 'deleted', reason: 'no reason given' },
    ],
  })
  const body = (pulls[0] as unknown as { body: string }).body
  assert.match(body, /Changed tests/)
  assert.match(body, /- `tests\/a\.test\.ts` \(modified\): the message changed/)
  assert.match(body, /- `tests\/b\.test\.ts` \(deleted\): no reason given/)
  fresh()
  const other = setup('other\n')
  await publisher.apply({ ...intent(await subjectOf(artifacts, other.work)), changedTests: [] })
  assert.match((pulls[0] as unknown as { body: string }).body, /Changed tests: none/)
})

// fl-8: build and cache output is never published, whatever .gitignore says.
function commitFiles(run: (...args: string[]) => string, work: string, files: Record<string, string>) {
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(work, path)), { recursive: true })
    writeFileSync(join(work, path), text)
  }
  run('add', '-f', '.')
  run('commit', '--quiet', '-m', 'more')
}

test('fl-8: a change adding scripts/__pycache__/x.pyc is refused, names the file, publishes nothing and is not a rejection of the base', async () => {
  fresh()
  const artifacts = store()
  const { work, run, remoteRef } = setup()
  commitFiles(run, work, { 'scripts/__pycache__/docs.cpython-38.pyc': 'x', 'scripts/docs.py': 'ok\n' })
  const publisher = githubPublisher(artifacts, { token: async () => undefined }, config())
  const outcome: EffectOutcome & { rejected?: string } = await publisher.apply(intent(await subjectOf(artifacts, work)))
  assert.equal(outcome.state, 'failed')
  assert.equal(outcome.rejected, 'build-output')
  assert.match(outcome.reason, /scripts\/__pycache__\/docs\.cpython-38\.pyc/)
  assert.doesNotMatch(outcome.reason, /scripts\/docs\.py/)
  assert.equal(outcome.detail.base, undefined)
  assert.equal(pulls.length, 0)
  assert.throws(() => remoteRef('system/1111-aaaa'))
})

test('fl-8: other build and cache output is refused, also when merging', async () => {
  for (const path of ['a.pyc', 'pkg/node_modules/x/index.js', 'docs/.DS_Store']) {
    fresh()
    const artifacts = store()
    const { work, run } = setup()
    commitFiles(run, work, { [path]: 'x' })
    const publisher = githubPublisher(artifacts, { token: async () => undefined }, config({ mergeInto: ['main'] }))
    const outcome: EffectOutcome & { rejected?: string } = await publisher.apply(intent(await subjectOf(artifacts, work), { merge: true }))
    assert.equal(outcome.rejected, 'build-output', path)
    assert.match(outcome.reason, new RegExp(path.replace(/\./g, '\\.')))
  }
})

test("fl-8: a file the base's .gitignore ignores is refused; a file the change itself un-ignores is not trusted, a normal change publishes", async () => {
  fresh()
  const artifacts = store()
  const { work, run } = setup()
  writeFileSync(join(work, '.gitignore'), 'dist/\n*.log\n')
  run('add', '.gitignore')
  run('commit', '--quiet', '-m', 'ignore')
  run('push', '--quiet', 'origin', 'main')
  commitFiles(run, work, { 'dist/app.js': 'x', 'src/ok.ts': 'ok\n', 'build.log': 'x' })
  const publisher = githubPublisher(artifacts, { token: async () => undefined }, config())
  const outcome = await publisher.apply(intent(await subjectOf(artifacts, work)))
  assert.equal(outcome.state, 'failed')
  assert.match(outcome.reason, /dist\/app\.js/)
  assert.match(outcome.reason, /build\.log/)
  assert.doesNotMatch(outcome.reason, /src\/ok\.ts/)
  // The same change without the ignored files publishes as before.
  fresh()
  run('reset', '--quiet', '--hard', 'HEAD~1')
  commitFiles(run, work, { 'src/ok.ts': 'ok\n' })
  const ok = await publisher.apply(intent(await subjectOf(artifacts, work), {}, 'work:5555-eeee'))
  assert.equal(ok.state, 'applied', ok.reason)
  assert.equal(pulls.length, 1)
})

// ckt-6: the merge re-check is skipped when no check of the pinned checks selects both a file the Work changed and a file the target changed.

/** A change under `change`, then main moved by a commit under `target`; the intent requires the pinned checks `unit-web-driver`, `unit-verifiers`, `unit-work` (each limited to its package) and `docs` (no `paths`, only `pull_request`). */
async function movedTarget(change: string, target: string) {
  const artifacts = store()
  const w = setup()
  w.run('reset', '--quiet', '--hard', 'origin/main')
  mkdirSync(join(w.work, dirname(change)), { recursive: true })
  writeFileSync(join(w.work, change), 'x\n')
  w.run('add', '.')
  w.run('commit', '--quiet', '-m', 'work')
  const subject = await subjectOf(artifacts, w.work)
  const head = w.run('rev-parse', 'HEAD')
  w.run('reset', '--quiet', '--hard', 'origin/main')
  mkdirSync(join(w.work, dirname(target)), { recursive: true })
  writeFileSync(join(w.work, target), 'y\n')
  w.run('add', '.')
  w.run('commit', '--quiet', '-m', 'target moves')
  w.run('push', '--quiet', 'origin', 'HEAD:main')
  w.run('checkout', '--quiet', '--detach', head)
  const criteria = await pinnedCriteria(artifacts, w.work, head, {
    checks: [
      { name: 'unit-web-driver', run: 'true', timeoutSeconds: 60, paths: ['packages/web-driver/**', 'packages/work/**'] },
      { name: 'unit-verifiers', run: 'true', timeoutSeconds: 60, paths: ['packages/verifiers/**'] },
      { name: 'unit-work', run: 'true', timeoutSeconds: 60, paths: ['packages/work/**'] },
      { name: 'docs', run: 'true', timeoutSeconds: 60, on: ['pull_request'] },
    ],
  })
  return { ...w, artifacts, subject, required: requiring(criteria) }
}

test('ckt-6: a Work changing packages/web-driver while the target changed only packages/verifiers merges with no re-check', async () => {
  fresh()
  const m = await movedTarget('packages/web-driver/a.ts', 'packages/verifiers/b.ts')
  const { publisher, checked } = queue(m.artifacts)
  const done = await publisher.apply({ ...intent(m.subject, merging), required: m.required })
  assert.equal(done.state, 'applied', done.reason)
  assert.deepEqual(checked, [])
  assert.equal(done.detail.checkedOn, undefined)
  assert.match(done.reason, /re-check skipped: disjoint \(unit-web-driver\)/)
  assert.equal(parents(m.bare, m.remoteRef('main')).length, 2, 'main is the merge commit')
})

test('ckt-6: a Work changing packages/web-driver while the target changed packages/work re-checks', async () => {
  fresh()
  const m = await movedTarget('packages/web-driver/a.ts', 'packages/work/b.ts')
  const { publisher, checked } = queue(m.artifacts)
  const done = await publisher.apply({ ...intent(m.subject, merging), required: m.required })
  assert.equal(done.state, 'applied', done.reason)
  assert.equal(checked.length, 1)
  assert.doesNotMatch(done.reason, /re-check skipped/)
})

test('ckt-6: a conflict is still refused, and criteria that are not a checks file re-check', async () => {
  fresh()
  const m = await movedTarget('packages/web-driver/a.ts', 'packages/verifiers/b.ts')
  const { publisher, checked } = queue(m.artifacts)
  const other = await publisher.apply({
    ...intent(m.subject, merging),
    required: [{ capability: 'unit', criteria: m.subject, verifier: { ref: 'v', version: '1' } }],
  })
  assert.equal(other.state, 'applied', other.reason)
  assert.equal(checked.length, 1)
})

test('ckt-7: params.base m/<name> merges into that branch and leaves the configured base alone; any other base is refused', async () => {
  fresh()
  const artifacts = store()
  const open = githubPublisher(artifacts, { token: async () => undefined }, mergeConfig())
  assert.doesNotThrow(() => open.validate('git.publish', { merge: true, base: 'm/demo' }))
  for (const bad of ['main', 'dev', 'm/', 7])
    assert.throws(() => open.validate('git.publish', { merge: true, base: bad }), /base must be a Batch branch/, String(bad))
  // A profile that does not let System merge into its base lets it into no milestone branch either.
  assert.throws(
    () => githubPublisher(artifacts, { token: async () => undefined }, config()).validate('git.publish', { merge: true, base: 'm/demo' }),
    /not in mergeInto/,
  )

  const { work, bare, remoteRef, run } = setup()
  run('push', '--quiet', 'origin', 'origin/main:refs/heads/m/demo')
  const { publisher } = queue(artifacts)
  const main = remoteRef('main')
  const outcome = await publisher.apply(intent(await subjectOf(artifacts, work), { merge: true, base: 'm/demo' }))
  const commit = (await snapshot(work)).commit
  assert.equal(outcome.state, 'applied', outcome.reason)
  assert.match(outcome.reason, /into m\/demo/)
  assert.equal(remoteRef('m/demo'), commit)
  assert.equal(remoteRef('main'), main, 'the configured base did not move')
  assert.equal(pulls[0]!.base, 'm/demo')
  assert.equal(outcome.detail.merged, 'true')
  const again = await publisher.reconcile(intent(await subjectOf(artifacts, work), { merge: true, base: 'm/demo' }))
  assert.equal(again.state, 'applied')
  void bare
})

test('ckt-7: a base with the shape of a Batch branch but not the repository prefix is refused when applied', async () => {
  fresh()
  const artifacts = store()
  const { work } = setup()
  const { publisher } = queue(artifacts)
  assert.doesNotThrow(() => publisher.validate('git.publish', { merge: true, base: 'x/y' }))
  await assert.rejects(publisher.apply(intent(await subjectOf(artifacts, work), { merge: true, base: 'x/y' })), /base must be m\/<name>/)
})

test("the GitHub API backstop is the row's `apiBackstopMs`, and an API that is slow within it is waited for", async () => {
  fresh()
  const artifacts = store()
  const { work } = setup()
  const subject = await subjectOf(artifacts, work)
  delayMs = 150
  try {
    const patient = await githubPublisher(artifacts, { token: async () => 't' }, config({ apiBackstopMs: 5_000 })).apply(intent(subject))
    assert.equal(patient.state, 'applied', patient.reason)
    pulls = []
    const impatient = await githubPublisher(artifacts, { token: async () => 't' }, config({ apiBackstopMs: 40 }))
      .apply(intent(subject, {}, 'work:2222-bbbb'))
      .then(
        (o) => o,
        (e: Error) => e,
      )
    assert.ok(impatient instanceof Error || impatient.state !== 'applied', 'a 40 ms backstop ends a 150 ms answer')
  } finally {
    delayMs = 0
  }
})

// ADR-0043: a remote that is not on GitHub (and no `repository` set) has no forge: git.publish pushes and merges over git alone.
/** The fake API's calls about this Work's branch, or that write: a slow answer of an earlier test can still land in `calls`. */
const ours = () => calls.filter((c) => c.includes('1111-aaaa') || !c.startsWith('GET '))
test('no forge: apply pushes the exact commit to system/<work> and opens nothing; reconcile reads the branch alone', async () => {
  fresh()
  const artifacts = store()
  const { work, remoteRef } = setup()
  const publisher = githubPublisher(artifacts, { token: async () => 'ghs_secret' }, config({ repository: undefined }))
  const i = intent(await subjectOf(artifacts, work))
  assert.equal((await publisher.reconcile(i)).state, 'absent')
  const outcome = await publisher.apply(i)
  const commit = (await snapshot(work)).commit
  assert.equal(outcome.state, 'applied', outcome.reason)
  assert.equal(remoteRef('system/1111-aaaa'), commit)
  assert.equal(outcome.detail.pullRequest, undefined)
  assert.equal(outcome.detail.forge, 'none')
  assert.equal(outcome.detail.branch, 'system/1111-aaaa')
  const found = await publisher.reconcile(i)
  assert.equal(found.state, 'applied', found.reason)
  assert.deepEqual(await publisher.apply(i), found)
  assert.deepEqual([ours(), pulls], [[], []], 'no forge API is called')
})

test('no forge: reconciliation reads only the exact branch in a multi-ref ls-remote result', async () => {
  const artifacts = store()
  const commit = 'a'.repeat(40)
  const other = 'b'.repeat(40)
  const subject = await artifacts.put({
    ...GIT_TREE_KIND,
    content: { repository: root, commit, tree: 'c'.repeat(40) },
    classification: 'local-private',
    producer: { type: 'worker', ref: 't' },
  })
  const ref = 'refs/heads/system/1111-aaaa'
  const sibling = `refs/heads/archive/${ref}`
  const state = async (listing: string) => {
    const read: typeof runGit = async (_dir, [op]) => (op === 'remote' ? 'file:///origin' : listing)
    const publisher = githubPublisher(artifacts, { token: async () => undefined, git: read }, config({ repository: undefined }))
    return (await publisher.reconcile(intent(subject.id))).state
  }
  assert.equal(await state(`${other}\t${sibling}\n${commit}\t${ref}\n`), 'applied')
  assert.equal(await state(`${commit}\t${sibling}\n${other}\t${ref}\n`), 'absent')
  assert.equal(await state(`${commit}\t${sibling}\n`), 'absent')
  assert.equal(await state(`${commit}\t${ref}\n${other}\t${ref}\n`), 'unknown')
  assert.equal(await state(`${commit}\n`), 'unknown')
})

test('no forge: a held merge, failed merge check and rejected build output still identify a git-only remote', async () => {
  fresh()
  const artifacts = store()
  const { work, run, subject, required, remoteRef, tip } = await gatedChange(artifacts, { 'packages/effects/a.ts': 'x' })
  const i = { ...intent(subject, merging), required }
  const publisher = (verdict: 'pass' | 'fail') =>
    githubPublisher(
      artifacts,
      { token: async () => undefined, check: async () => ({ verdict, reason: verdict, evidence: [] }) },
      mergeConfig({ repository: undefined }),
    )
  const held = await publisher('pass').apply(i)
  const rejected = await publisher('fail').apply(i)
  commitFiles(run, work, { 'cache.pyc': 'x' })
  const output = await publisher('pass').apply(intent(await subjectOf(artifacts, work)))
  assert.ok(held.held)
  assert.equal(rejected.rejected, 'merge-check')
  assert.equal(output.rejected, 'build-output')
  assert.deepEqual(
    [held, rejected, output].map((o) => o.detail.forge),
    ['none', 'none', 'none'],
  )
  assert.equal(remoteRef('main'), tip)
  assert.deepEqual(ours(), [])
})

test('no forge: merge: true merges into the base over git, deletes the branch and calls no API', async () => {
  fresh()
  const artifacts = store()
  const { work, remoteRef } = setup()
  const publisher = githubPublisher(
    artifacts,
    { token: async () => undefined, check: async () => ({ verdict: 'pass', reason: 'ok', evidence: [] }) },
    mergeConfig({ repository: undefined }),
  )
  const i = intent(await subjectOf(artifacts, work), merging)
  const outcome = await publisher.apply(i)
  const commit = (await snapshot(work)).commit
  assert.equal(outcome.state, 'applied', outcome.reason)
  assert.equal(remoteRef('main'), commit)
  assert.deepEqual([outcome.detail.merged, outcome.detail.branchDeleted, outcome.detail.pullRequest], ['true', 'true', undefined])
  assert.equal(outcome.detail.forge, 'none')
  for (const operation of [publisher.reconcile, publisher.apply]) {
    const recovered = await operation(i)
    assert.equal(recovered.state, 'applied', recovered.reason)
    assert.deepEqual(recovered.detail, outcome.detail)
  }
  assert.deepEqual([ours(), pulls], [[], []], 'no forge API is called')
})

test('merge cleanup keeps a branch moved before deletion, including on recovery', async () => {
  const artifacts = store()
  const { work, run, remoteRef } = setup()
  const i = intent(await subjectOf(artifacts, work), merging)
  const merged = run('rev-parse', 'HEAD')
  const branch = 'system/1111-aaaa'
  writeFileSync(join(work, 'CHANGE.md'), 'unmerged work\n')
  run('commit', '--quiet', '-am', 'another change')
  const moved = run('rev-parse', 'HEAD')
  await pin(work, moved) // A pinned commit still must not be deleted if it is not in the base.
  let deletes = 0
  const wrapped: typeof runGit = async (dir, args, ...rest) => {
    if (args[0] === 'push' && args.includes('--delete') && ++deletes === 1) run('push', '--quiet', 'origin', `HEAD:refs/heads/${branch}`)
    return runGit(dir, args, ...rest)
  }
  const publisher = githubPublisher(artifacts, { token: async () => undefined, git: wrapped }, mergeConfig({ repository: undefined }))
  for (const operation of [publisher.apply, publisher.reconcile, publisher.apply]) {
    const outcome = await operation(i)
    assert.equal(outcome.state, 'applied', outcome.reason)
    assert.equal(outcome.detail.branchDeleted, 'false')
    assert.ok(outcome.detail.branchDeleteReason)
    assert.equal(remoteRef('main'), merged)
    assert.equal(remoteRef(branch), moved)
  }
  assert.equal(deletes, 1, 'a stale lease is not retried against an unmerged commit')
})

test('no forge: ready: true has no pull request to mark and still applies', async () => {
  fresh()
  const artifacts = store()
  const { work } = setup()
  const publisher = githubPublisher(artifacts, { token: async () => undefined }, config({ repository: undefined }))
  const outcome = await publisher.apply(intent(await subjectOf(artifacts, work), { ready: true }))
  assert.equal(outcome.state, 'applied', outcome.reason)
  assert.deepEqual(ours(), [])
})

test('merge: a base that moves in five rounds is followed and merged; a configured bound ends the loop as failed', async () => {
  const run = async (mergeRounds: number | undefined, movingRounds: number) => {
    fresh()
    const artifacts = store()
    const { work, run: wgit, bare, remoteRef } = setup()
    wgit('checkout', '--quiet', '--detach', 'HEAD~1')
    writeFileSync(join(work, 'MINE.md'), 'mine\n')
    wgit('add', '.')
    wgit('commit', '--quiet', '-m', 'mine')
    const mine = await subjectOf(artifacts, work)
    const other = mkdtempSync(join(root, 'other-'))
    gitIn(root, ['clone', '--quiet', '-b', 'main', `file://${bare}`, other])
    const commitOther = (file: string) => {
      writeFileSync(join(other, file), `${file}\n`)
      for (const args of [
        ['add', '.'],
        ['commit', '--quiet', '-m', file],
        ['push', '--quiet', 'origin', 'HEAD:main'],
      ])
        git(other, ...args)
    }
    commitOther('AHEAD.md')
    let pushes = 0
    const wrapped: typeof runGit = async (dir, args, ...rest) => {
      if (args[0] === 'push' && args.some((a) => a.endsWith(':refs/heads/main')) && pushes++ < movingRounds) commitOther(`MOVED-${pushes}.md`)
      return runGit(dir, args, ...rest)
    }
    const publisher = githubPublisher(
      artifacts,
      { token: async () => undefined, git: wrapped, check: async () => ({ verdict: 'pass', reason: 'all checks passed', evidence: [] }) },
      mergeConfig(mergeRounds === undefined ? {} : { mergeRounds }),
    )
    return { outcome: await publisher.apply(intent(mine, merging)), remoteRef, pushes }
  }
  const followed = await run(undefined, 5)
  assert.equal(followed.outcome.state, 'applied', followed.outcome.reason)
  assert.equal(followed.remoteRef('main'), followed.outcome.state === 'applied' ? followed.outcome.detail.mergeCommit : '')
  const bounded = await run(2, 100)
  assert.equal(bounded.outcome.state, 'failed')
  assert.match(bounded.outcome.reason, /during 2 merges/)
  assert.equal(bounded.pushes, 2)
})
