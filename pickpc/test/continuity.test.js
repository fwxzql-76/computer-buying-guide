import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { initial, inventory, frontier, choose, conflicts, parseWish } from '../src/engine.js'
import { seriesHealth } from '../src/continuity.js'

const read = (k) => JSON.parse(readFileSync('data/' + k + '.json'))
const data = { ...read('quotes'), rules: read('rules'), history: read('history') }
const items = inventory(data)
test('同价重复、未来记录、无效金额和日期都不能延长连续期', () => {
  const result = seriesHealth(
    {
      a: [
        ['2026-02-27', 1],
        ['2026-02-28', 2],
        ['2026-02-28', 2],
        ['2026-02-29', 1],
        ['2026-03-01', 2],
        ['2026-03-02', 9],
      ],
      b: [['2026-03-01', 0]],
    },
    '2026-03-01',
    ['a', 'b']
  )
  assert.equal(result.longest, 1)
  assert.equal(result.common, 0)
  assert.deepEqual(
    result.counts.slice(-3).map((x) => x.count),
    [1, 0, 1]
  )
})
test('断档后新增真实日期会自然滚动跨过 3、7 和 14 天', () => {
  const points = Array.from({ length: 14 }, (_, i) => [
    new Date(Date.UTC(2026, 11, 29 + i)).toISOString().slice(0, 10),
    100,
  ])
  for (const n of [2, 3, 6, 7, 13, 14]) {
    const a = seriesHealth({ a: points }, points[n - 1][0], ['a'])
    assert.equal(a.longest, n)
    assert.deepEqual(
      a.thresholds.map((x) => x.models),
      [3, 7, 14].map((v) => Number(n >= v))
    )
  }
})
test('当前主机只计算有相同日期的报价', () => {
  const ids = Object.values(choose(frontier(items, initial), 8000).parts).map((x) => x.id)
  const result = seriesHealth(data.history, data.date, ids)
  assert.equal(result.total, 8)
  assert.equal(result.common, 27)
  assert.equal(result.longest, 2)
  assert.equal(result.counts.at(-3).count, 0)
})
test('自动筛选按有效日期、规格和数据质量判断', () => {
  const key = 'ssd-a171e01320',
    source = data.items.find((x) => x.id === key)
  const check = (row, series) => inventory({ ...data, items: [row], history: { [key]: series } })[0].auto
  const points = data.history[key].slice(-14)
  assert.equal(check(source, points), true)
  assert.equal(check(source, [points[1], ...points.slice(1)]), false)
  for (const change of [
    { name: '换代型号' },
    { brand: '新品牌' },
    { spec: 'SATA' },
    { price: 0, ask: '缺货' },
    { note: '拆机' },
    { prev: 20 },
  ]) {
    assert.equal(check({ ...source, ...change }, points), false)
  }
})
test('未锁件的 DDR5 自动组合可实际选中 24 与 48 GB 新候选', () => {
  for (const [ram, budget] of [
    [24, 8000],
    [48, 13000],
  ]) {
    const o = { ...initial, ram, budget, ddr: 5 }
    const r = choose(frontier(items, o), budget)
    assert.equal(r.parts.ram.capacity, ram)
    assert.equal(r.parts.ram.derived, 'channel-v1')
    assert.ok(r.parts.mb.maxRam / r.parts.mb.dimm >= 48)
    assert.equal(r.parts.mb.ddr, 5)
    assert.ok(r.cost <= budget)
    assert.deepEqual(conflicts(r.parts, o).errors, [])
    assert.equal(parseWish(ram + 'GB内存').ram, ram)
  }
})
test('两万元以下的真实求解会使用新固态，手选主板不参与', () => {
  const r = choose(frontier(items, initial), 10000)
  assert.equal(r.parts.ssd.id, 'ssd-a171e01320')
  assert.equal(r.cost, 9439)
  assert.match(r.parts.ssd.title, /N5000S.*2TB/)
  assert.ok(items.filter((x) => x.derived && x.auto).length >= 27)
  assert.equal(items.filter((x) => x.derived && ['mb', 'psu'].includes(x.cat) && x.auto).length, 0)
})
