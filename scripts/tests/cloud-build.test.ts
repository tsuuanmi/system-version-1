/** Exercise the cloud-only release guard with a local git fixture, before any privileged runner setup. */
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { test } from 'node:test'
import { parse } from 'yaml'
import { makeRepo } from '../../packages/testing/support/repo.ts'

const workflow = parse(readFileSync('.github/workflows/build.yml', 'utf8'))
test('the read-only Build gates all test lanes, with both install rehearsals only on manual dispatch', () => {
  const { jobs } = workflow
  assert.deepEqual(workflow.permissions, { contents: 'read' })
  assert.equal(workflow.on.workflow_dispatch.inputs.release.required, true)
  assert.equal(jobs.rehearsals.if, "github.event_name == 'workflow_dispatch'")
  assert.deepEqual(jobs.rehearsals.strategy.matrix.check, ['upgrade', 'install-guide'])
  for (const lane of ['static', 'unit', 'tools', 'smoke', 'smoke-full', 'web', 'rehearsals']) {
    assert.ok(jobs.build.needs.includes(lane), lane)
    const steps = jobs[lane].steps
    assert.equal(steps[0].with['persist-credentials'], false)
    if (['unit', 'rehearsals'].includes(lane)) assert.equal(steps[0].with['fetch-depth'], 0)
    if (lane !== 'static')
      assert.ok(
        steps.some((s: { run?: string }) => s.run?.includes('scripts/ci-prerequisites.sh')),
        lane,
      )
  }
})

test('the release guard refuses a missing release, a stale origin/main and a self-upgrade', (t) => {
  const repo = makeRepo({ files: { a: 'one' } })
  t.after(() => repo.cleanup())
  const older = repo.git('rev-parse', 'HEAD')
  const main = repo.commit('release')
  const candidate = repo.commit('candidate')
  const guard = (release: string) =>
    spawnSync('bash', ['-c', 'source "$1"; release_ref', 'bash', resolve('scripts/ci-prerequisites.sh')], {
      cwd: repo.dir,
      encoding: 'utf8',
      env: { PATH: process.env.PATH, SYSTEM_TEST_RELEASE: release, GITHUB_EVENT_NAME: 'workflow_dispatch' },
    })
  assert.notEqual(guard(main).status, 0)
  repo.git('update-ref', 'refs/remotes/origin/main', main)
  assert.equal(guard(main).stdout.trim(), main)
  for (const invalid of ['', older, 'main', candidate]) assert.notEqual(guard(invalid).status, 0)
  repo.git('update-ref', 'refs/remotes/origin/main', candidate)
  assert.notEqual(guard(candidate).status, 0)
  assert.equal(guard(main).stdout.trim(), main)
})
