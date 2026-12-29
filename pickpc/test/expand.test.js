import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import * as e from '../src/engine.js'
const raw = (n) => JSON.parse(readFileSync('data/' + n + '.json', 'utf8'))
const items = e.inventory({ ...raw('quotes'), rules: raw('rules') })
const rules = items.filter((x) => x.verified)
const find = (cat, name) => rules.find((x) => x.cat === cat && x.name.includes(name))
function run(overrides, locks = {}) {
  const o = { ...e.initial, budget: 22000, ...overrides }
  return e.choose(e.frontier(rules, o, locks), o.budget)
}
test('paired RAM is a quantity, with doubled prices, history and stable source links', () => {
  for (const ddr of [4, 5]) {
    const pc = run({ ram: 64, ddr })
    const r = pc.parts.ram
    assert.equal(r.ddr, ddr)
    assert.equal(r.quantity, 2)
    assert.ok(e.rawURL(r).endsWith(r.sourceId + '.html'))
    const points = raw('history')
    assert.equal(e.unionHistory([r.id], points).at(-1)[1], r.price)
    assert.equal(e.suggest(r.name, [...items, ...e.memoryPairs(items)])[0].r.id, r.id)
    const m = { ...pc.parts.mb, maxRam: 32 }
    assert.ok(e.conflicts({ ...pc.parts, mb: m }).errors.some((x) => x.s.includes('容量')))
    assert.ok(e.conflicts(pc.parts).warnings.some((x) => x.includes('同批次')))
  }
})
test('liquid cooling only fits confirmed top positions', () => {
  const small = find('case', 'PA401 木艺')
  const solution = run({ cooler: '240' }, { case: small.id })
  assert.equal(solution.parts.cooler.radiator, 240)
  assert.equal(run({ cooler: '360' }, { case: small.id }), null)
  const aio = run({ cooler: '360' })
  assert.ok(aio.parts.case.top.includes(360))
  assert.ok(e.conflicts({ ...aio.parts, case: small }).errors.some((x) => x.s.includes('冷排')))
})
test('separate SATA disk, high refresh screen and spare M.2 constraints', () => {
  const opts = e.parseWish('预算 25000，2K游戏，含显示器 180Hz，2TB固态，4T机械盘，240 水冷')
  assert.equal(opts.ssd, 2000)
  assert.equal(opts.hdd, 4000)
  const pc = run({ ...opts, minM2: 2 })
  assert.ok(pc.parts.mb.m2 >= 2)
  assert.ok(pc.parts.hdd.gb >= 4000)
  assert.equal(pc.parts.cooler.radiator, 240)
  assert.equal(pc.parts.monitor.res, 1)
  assert.ok(pc.parts.monitor.hz >= 180)
  assert.equal(e.cost(pc.parts), pc.cost)
  assert.equal(e.conflicts(pc.parts, opts).errors.length, 0)
  assert.equal(run({ monitor: true, res: 2, monitorHz: 360 }), null)
})
test('multibrand graphics card dimensions and URLs are explicitly recorded', () => {
  const cards = rules.filter((x) => x.cat === 'gpu' && x.auto !== false)
  assert.ok(new Set(cards.map((g) => g.brand)).size >= 4)
  assert.ok(cards.every((g) => g.length > 100 && g.power > 0 && g.ref?.startsWith('https:')))
})
test('new product rules do not automatically survive a renamed channel listing', () => {
  const item = items.find((x) => x.evidence)
  const row = e.inventory({ items: [{ ...item, name: '新版本' + item.name }], rules: raw('rules') })[0]
  assert.equal(row.verified, false)
})
test('monetary sums are exact to fen for a fully custom quote', () => {
  const row = run({ budget: 9000 })
  const fees = [100.11, 200.22, 300.33, 400.44, 500.55, 600.66, 700.77, 800.88]
  const locks = Object.fromEntries(Object.entries(row.parts).map(([k, r]) => [k, r.id]))
  const custom = Object.fromEntries(Object.values(row.parts).map((x, i) => [x.id, fees[i]]))
  const subset = e.inventory({ ...raw('quotes'), rules: raw('rules') }, custom)
  const f = e.frontier(subset, e.initial, locks)
  const limit = fees.reduce((a, b) => a + Math.round(b * 100), 0) / 100
  assert.equal(e.choose(f, limit - 0.01), null)
  assert.equal(e.cost(e.choose(f, limit).parts), limit)
})
test('workstation GPU requires a separate opt-in, respects the budget and has no invented FPS', () => {
  const off = run({ use: 3, budget: 22000, vram: 24 })
  assert.equal(off, null)
  for (const [vram, budget] of [
    [24, 20000],
    [32, 32000],
    [48, 50000],
  ]) {
    const pc = run({ use: 3, budget, vram, proGPU: true })
    assert.ok(pc.parts.gpu.workstation && pc.parts.gpu.vram >= vram && pc.cost <= budget)
    assert.equal(e.rates(pc.parts.gpu, { res: 1 }), 0)
    assert.ok(e.conflicts(pc.parts, { ...e.initial, use: 3 }).warnings.some((v) => v.includes('裸包')))
    assert.equal(run({ use: 0, proGPU: true, vram, budget }), null)
  }
})
test('model memory estimate responds to weight width and reserve; does not promise throughput', async () => {
  const { estimateWeights } = await import('../src/modelBudget.js')
  assert.deepEqual(estimateWeights(32, 4, 4, rules), { weights: 16, minimum: 20, tier: 24 })
  assert.equal(estimateWeights(70, 8, 4, rules).tier, null)
  assert.equal(estimateWeights(-1, 8, 4, rules), null)
})
