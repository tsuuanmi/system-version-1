import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { CHECK_LOAD_KIND, checkLoadSchema, overBound, readLoadAverage, readPressure } from '../src/load-evidence.ts'

const psi = (avg10: string) => `some avg10=${avg10} avg60=0.00 avg300=0.00 total=12\nfull avg10=99.00 avg60=0.00 avg300=0.00 total=1\n`

test('i-40: pressure readings come from a fake /proc root, a missing /proc/pressure gives no reading, and the kind round-trips', () => {
  const root = mkdtempSync(join(tmpdir(), 'proc-'))
  try {
    assert.equal(readPressure(root), undefined)
    assert.equal(readLoadAverage(root), undefined)
    mkdirSync(join(root, 'pressure'))
    writeFileSync(join(root, 'pressure', 'cpu'), psi('1.50'))
    writeFileSync(join(root, 'pressure', 'io'), psi('0.00'))
    writeFileSync(join(root, 'pressure', 'memory'), psi('12.25'))
    writeFileSync(join(root, 'loadavg'), '99.50 50.00 20.00 1/200 123\n')
    const reading = readPressure(root)
    assert.deepEqual(reading, { cpu: 1.5, io: 0, memory: 12.25 })
    assert.equal(readLoadAverage(root), 99.5)
    for (const invalid of ['', '  \n', '-1.00 1.00', '0x10 2.00']) {
      writeFileSync(join(root, 'loadavg'), invalid)
      assert.equal(readLoadAverage(root), undefined, JSON.stringify(invalid))
    }
    writeFileSync(join(root, 'loadavg'), '0.00 0.00 0.00 1/12 345\n')
    assert.equal(readLoadAverage(root), 0)
    assert.equal(overBound(reading, 12.25), false)
    assert.equal(overBound(reading, 12), true)
    assert.equal(overBound(undefined, 0), false)
    writeFileSync(join(root, 'pressure', 'memory'), psi('99.00%'))
    const partial = readPressure(root)
    assert.deepEqual(partial, { cpu: 1.5, io: 0 })
    assert.equal(overBound(partial, 12), false)
    const content = { bound: 12, start: reading ?? null, decision: null, loadAverage1m: 99.5 }
    assert.deepEqual(checkLoadSchema.parse(content), content)
    assert.equal(CHECK_LOAD_KIND.kind, 'check-load')
    assert.equal(CHECK_LOAD_KIND.schemaVersion, 1)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})
