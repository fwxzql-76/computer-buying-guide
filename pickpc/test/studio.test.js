import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { initial, inventory, frontier, choose, conflicts } from '../src/engine.js'
import { brandFor, mainstream } from '../src/segments.js'
import { gameUpgrade } from '../src/selection.js'
import { budgetHistory, sampleWindow, nearbyDays } from '../src/stress.js'
import { parseListing } from '../src/quickQuote.js'
import { keys, groupFor, direction } from '../src/navigation.js'
const read = (k) => JSON.parse(readFileSync('data/' + k + '.json'))
const quotes = read('quotes'),
  history = read('history'),
  rules = read('rules')
const items = inventory({ ...quotes, rules, history })
const f = frontier(items, initial)
test('三个预算档展示不同取舍，优先性能受上限限制', () => {
  const values = [15000, 20000, 25000].map((n) => choose(f, n))
  assert.equal(new Set(values.map((v) => v.cost)).size, 3)
  assert.ok(values[1].cost < 20000 * 0.92)
  const peak = choose(f, 20000, 2)
  assert.ok(peak.cost >= 18000 && peak.cost <= 20000)
  assert.deepEqual(conflicts(peak.parts, initial).errors, [])
})
test('游戏均衡档加预算带来有效扩容，锁定和已有件不变', () => {
  const low = choose(f, 15000),
    high = choose(f, 20000),
    peak = choose(f, 20000, 2)
  assert.equal(low.cost, 14889)
  assert.equal(high.cost, 16869)
  assert.equal(low.parts.ssd.gb, 2000)
  assert.equal(high.parts.ssd.gb, 4000)
  assert.equal(high.storageUpgrade.extra, 1920)
  for (const key of ['cpu', 'gpu', 'ram']) assert.equal(low.parts[key].id, high.parts[key].id)
  assert.equal(peak.parts.gpu.code, 'RTX 5070 Ti 16GB')
  assert.ok(peak.parts.gpu.rt[1] > high.parts.gpu.rt[1])
  assert.deepEqual(conflicts(high.parts, initial).errors, [])
  const lock = { ssd: low.parts.ssd.id }
  for (const own of [{}, lock]) {
    const x = choose(frontier(items, initial, lock, own), 20000)
    assert.equal(x.parts.ssd.id, lock.ssd)
    assert.ok(!x.storageUpgrade)
  }
  assert.equal(choose(f, 8000).cost, 7629)
  assert.ok(!choose(f, 20000, 1).storageUpgrade)
  const office = choose(frontier(items, { ...initial, use: 1 }), 20000)
  assert.ok(!office.storageUpgrade)
})
test('只有扩容可负担时才启用，稳态预算和已选件不被改写', () => {
  const fixed = {
    list: [{ cost: 10000, u: 10, parts: { ssd: { price: 1400, gb: 2000 } } }],
    storageOptions: [{ price: 2900, gb: 4000 }],
  }
  assert.equal(choose(fixed, 11499.99).cost, 10000)
  assert.equal(choose(fixed, 11500).cost, 11500)
  assert.equal(fixed.list[0].parts.ssd.gb, 2000)
  fixed.storageOptions[0].price = 2900.01
  assert.equal(choose(fixed, 20000).cost, 10000)
})
test('加价优先显卡综合基准，同帧优先低价，非游戏不改排序', () => {
  const pc = choose(f, 8000).parts
  const next = gameUpgrade(f.list, pc, 10000, initial)
  assert.equal(next.cost, 9754)
  assert.equal(next.fps, 116.5)
  assert.equal(gameUpgrade(f.list, pc, 10000, { ...initial, use: 1 }), null)
  assert.equal(gameUpgrade(f.list, pc, 8000, initial), null)
  assert.equal(gameUpgrade([next, { ...next, cost: 9800 }], pc, 10000, initial).cost, 9754)
})
test('共同日分母只含有观测的日期，估算不污染原数据', () => {
  const a = budgetHistory({
    parts: choose(f, 8000).parts,
    history,
    asOf: quotes.date,
    budget: 8000,
    reserve: 200,
  })
  const sample = sampleWindow(a, history)
  assert.equal(sample.span, 67)
  assert.equal(sample.limits[0].item.cat, 'ssd')
  const extra = nearbyDays(a, sample.dates)
  assert.ok(extra.length > 0)
  assert.ok(extra.every((r) => !a.days.includes(r.date) && r.entries.every((x) => Math.abs(x.offset) <= 3)))
  assert.equal(a.samples.length, 27)
  assert.equal(a.over, 4)
})
test('来源不明不补品牌，AG 系列在目录显示层归类', () => {
  const missing = quotes.items.filter((x) => !x.brand && x.cat === 'monitor')
  assert.equal(missing.length, 25)
  assert.ok(missing.every((x) => brandFor(x) === 'AOC' && !x.brand))
  assert.equal(brandFor({ cat: 'monitor', name: '未知' }), '未标品牌')
  for (const name of ['华南X99', 'Xeon E5', '二手充新', 'NVIDIA 裸包', 'DDR4 2133', '工包'])
    assert.equal(mainstream({ channel: 100, name }), false)
  assert.ok(mainstream({ channel: 3000, cat: 'gpu', name: 'RTX 5070' }))
})
test('商品链接清除追踪参数，链接数字不当金额，多价不猜', () => {
  assert.deepEqual(
    parseListing('京东 RTX 5070 标价 ¥3,400 券后价 3199 https://item.jd.com/103.html?utm_source=xx'),
    {
      channel: '京东',
      price: 3199,
      model: 'RTX 5070',
      final: true,
      ambiguous: false,
      link: 'https://item.jd.com/103.html',
    }
  )
  assert.equal(parseListing('https://item.jd.com/2234.html').price, null)
  assert.equal(parseListing('¥299 ¥399').price, null)
  assert.throws(() => parseListing('https://jd.com.example.org/6'))
})
test('导航归属无重复，预算压力可直接进入', () => {
  assert.equal(new Set(keys).size, keys.length)
  assert.equal(groupFor('stress').label, '决策')
  assert.equal(direction('home', 'build'), 'push')
  assert.equal(direction('coverage', 'home'), 'pop')
})
test('手选规格有出处，未核供电的主板不会自动入选', () => {
  const derived = items.filter((x) => x.derived)
  assert.ok(derived.length > 0)
  assert.ok(derived.every((x) => x.ref.includes(x.id) && x.observed && x.evidence))
  assert.ok(derived.filter((x) => x.cat === 'mb').every((x) => x.auto === false && x.boardClass === 0))
  assert.ok(f.list.every((x) => Object.values(x.parts).every((part) => part.auto !== false)))
})
