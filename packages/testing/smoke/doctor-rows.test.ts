/**
 * Item split-3: `system doctor` reads the mounted rows from the Loader, not from a list in the code. A row a test profile patch adds
 * (the `fakes` plugin, which no list of the doctor names) is reported by id, and a patch that disables a required row still fails it.
 */
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import { copyRelease, entryOf, systemCli } from '../support/cli.ts'
import { withFakes } from '../support/fakes.ts'

const cli = systemCli('system-doctor-rows', {})
const patch = join(cli.home, 'profiles', 'system', 'cordis.patch.yml')

before(() => {
  const ran = cli.run(['init'])
  assert.equal(ran.status, 0, ran.stderr)
})

after(() => {
  rmSync(cli.home, { recursive: true, force: true })
})

test('doctor names a row a test profile patch added', () => {
  writeFileSync(patch, withFakes({ workers: [] }))
  try {
    const ran = cli.run(['doctor', '--json'])
    const report = JSON.parse(ran.stdout) as { rows: { id: string; mounted: boolean; required: boolean }[] }
    assert.deepEqual(
      report.rows.find((row) => row.id === 'fakes'),
      { id: 'fakes', mounted: true, required: false, name: '@system/testing' },
    )
    assert.equal(report.rows.find((row) => row.id === 'verifiers')?.mounted, false)
    assert.equal(report.rows.find((row) => row.id === 'system-doctor')?.mounted, true)
  } finally {
    writeFileSync(patch, '[]\n')
  }
})

/** An install laid out as `system update` leaves it: `releases/<commit>`, `current` and `profile.yml` beside them, run on this test's home. */
function installCli() {
  const base = join(cli.home, 'install')
  const release = join(base, 'releases', 'c1')
  if (!existsSync(release)) {
    mkdirSync(join(base, 'releases'), { recursive: true })
    copyRelease(release)
    symlinkSync('releases/c1', join(base, 'current'))
  }
  return { profile: join(base, 'profile.yml'), cli: systemCli('system-doctor-install', {}, cli.home, entryOf(release)) }
}

type Report = { rows: { id: string; mounted: boolean }[] }
const mounted = (ran: { stdout: string }, id: string) => (JSON.parse(ran.stdout) as Report).rows.find((row) => row.id === id)?.mounted

test("doctor on an install boots with the install's profile.yml as the Host unit does", () => {
  const install = installCli()
  writeFileSync(install.profile, '- id: verifiers\n  disabled: true\n')
  const ran = install.cli.run(['doctor', '--json'])
  assert.equal(mounted(ran, 'verifiers'), false, ran.stderr)
  // The profile.yml in the old row ids refuses the Host, so the doctor names it too.
  writeFileSync(install.profile, '- id: web-worker\n  disabled: true\n')
  const old = install.cli.run(['doctor', '--json'])
  assert.notEqual(old.status, 0)
  assert.match(old.stderr, /runtime-web/)
})

test("doctor with an explicit --patch uses that patch and not the install's profile.yml", () => {
  const install = installCli()
  writeFileSync(install.profile, '- id: verifiers\n  disabled: true\n')
  const own = join(cli.home, 'own.yml')
  writeFileSync(own, '- id: effects\n  disabled: true\n')
  const ran = install.cli.run(['--patch', own, 'doctor', '--json'])
  assert.equal(mounted(ran, 'effects'), false, ran.stderr)
  assert.equal(mounted(ran, 'verifiers'), true)
})
