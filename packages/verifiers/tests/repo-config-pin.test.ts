/** ADR-0052 decisions 3 and 6: admission must not pin a different config than the one the Task carries to the Worker. */
import assert from 'node:assert/strict'
import { afterEach, test } from 'node:test'
import { WorkController, WorkService, specStore, type GitTreeContent } from '@system/work'
import { REPO_CONFIG_KIND, installRepoConfigSource, repoConfigSchema } from '@system/work/contract'
import { caller, fixture } from '../../testing/support/fixture.ts'
import { processSpawner } from '../../testing/support/process.ts'
import { CHECKS_V2_KIND, checksV2Schema, pinChecks, requiredChecks, type ChecksV2 } from '../src/checks.ts'
import { attemptSetup } from '../src/attempt-setup.ts'
import { INSTALL_CHECK_V1 } from '../src/install-check.ts'
import { CHECKS, change, producer, repo, store, taskOn } from './support.ts'

afterEach(() => installRepoConfigSource(undefined))

// Real Task creation, config approvals and verifier. Only the tables, Worker and publisher are stand-ins.
function setup(file = CHECKS) {
  const artifacts = store()
  artifacts.registerKind({ ...REPO_CONFIG_KIND, content: repoConfigSchema })
  artifacts.registerKind({ ...CHECKS_V2_KIND, content: checksV2Schema })
  const repository = repo(file)
  const f = fixture()
  type Storage = ConstructorParameters<typeof WorkService>[2]
  type Table = NonNullable<Storage['repoConfig']>
  const rows = new Map<string, Parameters<Table['put']>[1]>()
  const repoConfig: Table = { get: (key) => rows.get(key), put: async (key, row) => void rows.set(key, row), unreadable: () => false }
  const work = new WorkService(f.capabilities, artifacts, { repoConfig } as Storage)
  const task = async (context?: string[]) => (await work.newTask('implement', repository, 'HEAD', caller, context)).task
  const set = (name: string, claimIdleDays = 7) =>
    work.repoSet(
      repository,
      {
        checks: [
          { name, run: 'true', setup: true },
          { name: 'unit', run: 'true' },
        ],
        afterInstall: [{ name: 'installed', run: 'true' }],
        claimIdleDays,
      },
      caller,
    )
  const approve = (artifact: string) => work.repoApprove(repository, artifact)
  const criteria = (id: string) => artifacts.requireContent<ChecksV2>(id, 'checks')
  const controller = new WorkController(f.table, specStore(artifacts, []), f.capabilities)
  f.capabilities.routeVerifier('code.required-checks').selected!.criteria = requiredChecks({ artifacts, spawner: processSpawner }).criteria
  const admit = (input: string) => controller.admit({ ...f.admission('develop.yaml'), input })
  return { artifacts, repository, f, task, set, approve, criteria, admit }
}

test('develop refuses stale or ambiguous Task config before validating the publisher or recording Work; a pending edit still pins the approved version', async (t) => {
  const { f, task, set, approve, criteria, admit } = setup()
  const validate = t.mock.method(f.capabilities.routeEffect('git.publish').selected!, 'validate')
  const a = await set('first')
  await approve(a.artifact)
  const earlier = await task()
  const b = await set('second')
  const accepted = await admit(earlier)
  assert.equal(criteria(accepted.state.criteria['integrate.checks']!).source.config, a.artifact)
  assert.equal(validate.mock.callCount(), 1)
  await approve(b.artifact)
  await assert.rejects(admit(earlier), /repo-config@1.*new Task/)
  await assert.rejects(admit(await task([a.artifact])), /repo-config@1.*new Task/)
  await assert.rejects(admit(await task([b.artifact, a.artifact])), /repo-config@1.*new Task/)
  const beforeSettings = await task()
  const settings = await set('second', 3)
  assert.equal(settings.approved, true)
  await assert.rejects(admit(beforeSettings), /repo-config@1.*new Task/)
  assert.equal(validate.mock.callCount(), 1)
  assert.equal(f.table.rows.size, 1)
  assert.deepEqual(f.attempts, [])
  const fresh = await admit(await task())
  assert.equal(criteria(fresh.state.criteria['integrate.checks']!).source.config, settings.artifact)
})

test('migration refuses a pre-store Task but preserves file pins without a row, direct git-tree checks and afterInstall', async () => {
  const { artifacts, repository, task, set, approve, criteria } = setup()
  const pin = (input: string) => pinChecks(artifacts, input, { name: 'repo-checks-v2', pick: 'checks' })
  const old = await task()
  const legacy = await pin(old)
  const a = await set('stored')
  await assert.rejects(pin(old), /system approve --config/)
  await approve(a.artifact)
  await assert.rejects(pin(old), /repo-config@1.*new Task/)
  assert.equal(artifacts.requireContent<{ source: { path: string } }>(legacy, 'checks').source.path, '.system/checks.yaml')
  const { tree } = await taskOn(artifacts, repository)
  const subject = await change(artifacts, repository, tree.commit, { 'value.txt': 'different' })
  assert.equal(criteria(await pin(subject)).source.config, a.artifact)
  assert.equal(criteria(await pinChecks(artifacts, old, { name: INSTALL_CHECK_V1, pick: 'afterInstall' })).checks[0]!.name, 'installed')
  const migrated = await task()
  installRepoConfigSource(undefined)
  await assert.rejects(pin(migrated), /repo-config@1.*new Task/)
})

const required = (criteria: string) => ({ capability: 'code.required-checks', criteria })

test('setup and linked attempts keep both develop pins on approval A at a newer base; unpinned setup still follows B', async () => {
  const { artifacts, repository, task, set, approve, criteria, admit } = setup()
  const a = await set('setup-a')
  await approve(a.artifact)
  const { state } = await admit(await task())
  const first = state.criteria['satisfied-check']!
  const second = state.criteria['integrate.checks']!
  const tip = await change(artifacts, repository, criteria(first).base, { 'value.txt': 'new tip' })
  const base = artifacts.requireContent<GitTreeContent>(tip, 'git-tree')
  assert.notEqual(base.commit, criteria(first).base)
  const b = await set('setup-b')
  await approve(b.artifact)
  const run = attemptSetup({ artifacts, spawner: processSpawner })
  const other = { capability: 'release.install-check', criteria: await pinChecks(artifacts, await task(), { name: INSTALL_CHECK_V1, pick: 'afterInstall' }) }
  assert.deepEqual(await run(repository, { base, verificationCriteria: [other] }), { ran: ['setup-b'] })
  installRepoConfigSource(() => assert.fail('a pinned attempt must not reread the current config'))
  const verificationCriteria = [other, required(first), required(second), required(first)]
  assert.deepEqual(await run(repository, { base, verificationCriteria }), { ran: ['setup-a'], config: a.artifact })
  assert.deepEqual(await run(repository, { base, verificationCriteria, linked: true }), { ran: [], config: a.artifact })
})

test('file checks remain authoritative after migration, including the Preflight artifact for a linked attempt', async () => {
  const { artifacts, repository, task, admit, set, approve } = setup('checks: [{ name: from-file, run: "true", setup: true }]')
  const { state } = await admit(await task())
  const pins = [state.criteria['satisfied-check']!, state.criteria['integrate.checks']!]
  await approve((await set('stored')).artifact)
  const run = attemptSetup({ artifacts, spawner: processSpawner })
  const options = { base: { repository, commit: 'HEAD' }, verificationCriteria: pins.map(required) }
  assert.deepEqual(await run(repository, options), { ran: ['from-file'], config: pins[0] })
  assert.deepEqual(await run(repository, { ...options, linked: true }), { ran: [], config: pins[0] })
})

test('invalid, mismatched and conflicting required-checks pins stop before any setup command, including on linked attempts', async (t) => {
  const { artifacts, repository, task, set, approve, criteria, admit } = setup()
  const pin = async () => (await admit(await task())).state.criteria['integrate.checks']!
  const a = await set('first')
  await approve(a.artifact)
  const first = await pin()
  const b = await set('second')
  await approve(b.artifact)
  const second = await pin()
  const different = (
    await artifacts.put({ ...CHECKS_V2_KIND, classification: 'operator-shared', producer, content: { ...criteria(first), source: criteria(second).source } })
  ).id
  const install = await pinChecks(artifacts, await task(), { name: INSTALL_CHECK_V1, pick: 'afterInstall' })
  const base = { repository, commit: 'HEAD' }
  const run = attemptSetup({ artifacts, spawner: processSpawner })
  const spawn = t.mock.method(processSpawner, 'spawn')
  for (const ids of [[first, second], [different], [a.artifact], [install], [`sha256:${'0'.repeat(64)}`]]) {
    const options = { base, verificationCriteria: ids.map(required) }
    assert.ok('failed' in (await run(repository, options)))
    assert.ok('failed' in (await run(repository, { ...options, linked: true })))
  }
  assert.ok('failed' in (await run(repository, { base: { ...base, repository: repo(CHECKS) }, verificationCriteria: [required(first)] })))
  assert.equal(spawn.mock.callCount(), 0)
})
