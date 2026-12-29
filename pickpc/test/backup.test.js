import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readBackup } from '../src/backup.js'
import { initial } from '../src/engine.js'
const sample = { builds: [], favorites: [], alerts: {}, custom: {}, last: { pref: initial } }
test('current and old desk backups can be restored without untrusted extra fields', () => {
  const a = readBackup(
    JSON.stringify({
      format: 'radar-backup-v1',
      desk: { ...sample, last: { pref: { ...initial, extra: 1 } } },
    })
  )
  assert.equal(a.last.pref.extra, undefined)
  assert.equal(readBackup(JSON.stringify(sample)).last.pref.budget, initial.budget)
})
test('invalid backups are rejected before any SQL statement', () => {
  for (const value of [
    null,
    { ...sample, builds: [{}] },
    { ...sample, custom: { 'cpu-12': -1 } },
    {
      ...sample,
      stores: { 'gpu-17': [{ condition: '全新', price: 300, channel: '虚构', link: 'file:///tmp' }] },
    },
    { ...sample, last: { pref: { use: 99 } } },
  ]) {
    assert.throws(() => readBackup(JSON.stringify(value)))
  }
  assert.throws(() => readBackup('{"constructor":{}}'))
})
