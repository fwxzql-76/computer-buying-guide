import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { conflicts, cost, inventory, initial, memoryPairs } from '../src/engine.js'
import { upgradeOptions, upgradeSpace } from '../src/upgrade.js'
const read = (k) => JSON.parse(readFileSync('data/' + k + '.json', 'utf8'))
const raw = inventory({ ...read('quotes'), rules: read('rules') }).filter((x) => x.verified)
const all = [...raw, ...memoryPairs(raw)]
const ids = [
  'cpu-b5ec219953',
  'gpu-5242cedfb7',
  'mb-815ac99da5',
  'ram-bcebc51866',
  'case-df135752fa',
  'psu-e6c252ed29',
  'cooler-7519f3e34a',
]
const demo = Object.fromEntries(ids.map((id) => [id.split('-')[0], all.find((x) => x.id === id)]))
demo.ssd = all.find((x) => x.cat === 'ssd' && x.name.includes('NV3 1T NVME'))
test('旧机升级仅为新件付费，保留范围一致，等价方案不重复', () => {
  const space = upgradeSpace(all, demo, [], initial)
  assert.ok(space.complete)
  assert.equal(space.details.length, 6)
  for (const budget of [0, 200, 2000, 3500, 7200, 23000]) {
    const answer = upgradeOptions(space, budget)
    assert.equal(new Set(answer.choices.map((x) => x.id)).size, answer.choices.length)
    for (const v of answer.choices) {
      assert.equal(cost(v.pc, v.keep), v.total)
      assert.ok(v.total <= budget && v.gain > 0)
      assert.equal(v.changes.length + v.kept, 8)
      assert.equal(conflicts(v.pc, space.options).errors.length, 0)
      assert.ok(v.pc.ram.capacity >= demo.ram.capacity && v.pc.ssd.gb >= demo.ssd.gb)
      for (const [k, id] of Object.entries(v.keep)) assert.equal(demo[k].id, id)
    }
  }
  const plan = upgradeOptions(space, 3500).choices[0]
  assert.deepEqual(plan.changes, ['gpu'])
  assert.ok(plan.metric > space.beforeMetric)
  assert.equal(upgradeOptions(space, 0).choices.length, 0)
  assert.equal(upgradeOptions(space, 1.555).invalid, true)
})
test('锁定显卡、全锁、保留额外屏幕和机械硬盘', () => {
  const full = {
    ...demo,
    hdd: all.find((x) => x.cat === 'hdd' && x.auto !== false),
    monitor: all.find((x) => x.cat === 'monitor' && x.res === 1 && x.auto !== false),
  }
  const pinned = upgradeSpace(all, full, ['gpu'], initial)
  assert.ok(pinned.pool.length)
  assert.ok(pinned.pool.every((v) => v.keep.gpu === demo.gpu.id && v.pc.monitor && v.pc.hdd))
  const fixed = upgradeSpace(all, full, Object.keys(full), initial)
  assert.equal(upgradeOptions(fixed, 100000).choices.length, 0)
})
test('设备只有一个已确认型号时只显示补齐预算，不虚构旧机性能', () => {
  const part = { cpu: demo.cpu }
  const missing = upgradeSpace(all, part, ['cpu'], initial)
  assert.equal(missing.complete, false)
  assert.equal(missing.details.length, 2)
  assert.equal(missing.beforeMetric, null)
  const result = upgradeOptions(missing, 2000)
  assert.ok(result.next?.total > 2000)
  const choices = upgradeOptions(missing, result.next.total).choices
  assert.ok(choices.length)
  for (const option of choices) {
    assert.equal(option.keep.cpu, demo.cpu.id)
    assert.equal(option.gain, null)
    assert.equal(option.changes.length, 7)
  }
})
test('四类用途都不自动改写原设备，缺少基准测试时不捏造帧率', () => {
  const originals = { ...demo, gpu: all.find((x) => x.code === 'RTX 3050 6GB') }
  const saved = JSON.stringify(originals)
  for (let use = 0; use < 4; use++) {
    const s = upgradeSpace(all, originals, [], { ...initial, use })
    if (use === 0) assert.equal(s.beforeMetric, 0)
    for (const x of s.pool) assert.equal(x.total, cost(x.pc, x.keep))
  }
  assert.equal(JSON.stringify(originals), saved)
})
