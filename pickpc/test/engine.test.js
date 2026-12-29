import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import * as pc from '../src/engine.js'
const file = (k) => JSON.parse(readFileSync('data/' + k + '.json'))
const raw = file('quotes'),
  rules = file('rules'),
  history = file('history')
const inv = pc.inventory({ ...raw, rules }),
  list = inv.filter((x) => x.verified),
  o = pc.initial
const match = (k, t) => list.find((x) => x.cat === k && (x.name.includes(t) || x.code === t))
const solve = (p = {}, l = {}, a = {}) => pc.frontier(list, { ...o, ...p }, l, a)
const f = solve(),
  x = pc.choose(f, 8000),
  g = x.parts.gpu
test('quote ids unique, prices traceable, no unpriced item in candidates', () => {
  assert.equal(inv.length, new Set(inv.map((v) => v.id)).size)
  assert.equal(list.length, Object.keys(rules).length)
  for (const v of list) {
    assert.ok(v.channel > 0 && !v.ask)
    assert.equal(history[v.id].at(-1)[1], v.price)
  }
})
test('series contain only dated, sorted observations', () => {
  for (const t of Object.values(history))
    for (let i = 0; i < t.length; i++) {
      assert.ok(t[i][1] > 0 && t[i][0] <= raw.date)
      if (i) assert.ok(t[i][0] > t[i - 1][0])
    }
})
test('blank and partial quotes yield intervals, no invented 100', () => {
  assert.equal(pc.assess({}, o).score, '0–100')
  const p = pc.assess({ cpu: x.parts.cpu }, o)
  assert.ok(p.missing.length > 2)
})
test('Chinese needs, resolution and price parsed independently', () => {
  const v = pc.parseWish(
    '预算8000元，主要玩黑神话、永劫无间，偶尔剪辑视频，希望能流畅运行2K游戏，喜欢白色海景房，不需要显示器，最好安静一点'
  )
  assert.equal(v.budget, 8000)
  assert.equal(v.use, 0)
  assert.equal(v.res, 1)
  assert.ok(v.white && v.glass && v.quiet && !v.monitor)
  assert.equal(pc.parseWish('预算12K 玩游戏').res, undefined)
  assert.equal(pc.parseWish('预算8千 4K 剪辑 32GB内存').ram, 32)
})
test('explicit 16 GB GPU cannot silently fall back to 8 GB', () => {
  const params = pc.parseWish('5060 Ti 16G，DDR4，32G内存')
  assert.equal(params.gpuMemory, 16)
  assert.equal(params.ddr, 4)
  assert.equal(params.budget, undefined)
  const pool = solve(params)
  assert.equal(pc.choose(pool, 6000), null)
  assert.equal(pc.choose(pool, 14000).parts.gpu.vram, 16)
  assert.equal(pc.choose(pool, 14000).parts.ram.ddr, 4)
})
test('office permits integrated graphics and stays below 5000', () => {
  const a = pc.choose(solve({ use: 1 }), 5000)
  assert.ok(a.cost <= 5000 && a.parts.cpu.igpu && !a.parts.gpu)
})
test('all four modes have non-dominated valid outputs and stay within budget', () => {
  for (const use of [0, 1, 2, 3])
    for (const res of [0, 1, 2]) {
      const prefs = { ...o, use, res }
      const space = solve(prefs)
      assert.ok(space.list.length > 1)
      for (let i = 0; i < space.list.length; i++) {
        const v = space.list[i]
        assert.equal(pc.cost(v.parts), v.cost)
        assert.deepEqual(pc.conflicts(v.parts, prefs).errors, [])
        if (i) {
          const a = space.list[i - 1]
          assert.ok(a.u < v.u && a.cost < v.cost)
        }
      }
      for (let b = 1000; b < 26000; b += 100) {
        let v = pc.choose(space, b)
        assert.ok(!v ? space.list[0].cost > b : v.cost <= b)
      }
    }
})
test('no overspend and no fake solution', () => {
  assert.equal(pc.choose(f, 300), null)
  const p = pc.choose(solve({ ram: 64 }), 18000)
  assert.equal(p.parts.ram.quantity, 2)
  assert.equal(p.parts.ram.capacity, 64)
  assert.equal(p.parts.ram.price, 2 * inv.find((x) => x.id === p.parts.ram.sourceId).price)
  assert.equal(pc.cost(p.parts), p.cost)
  assert.equal(solve({ ram: 128 }).list.length, 0)
  assert.equal(solve({ vram: 24 }).list.length, 0)
  assert.equal(solve({ fps: 999 }).list.length, 0)
})
test('plus 2000 and minus 1000 recalculated', () => {
  assert.ok(pc.choose(f, 10000).u >= x.u)
  assert.ok(pc.choose(f, 7000).cost <= 7000)
})
test('locked, owned graphics card not charged twice', () => {
  const l = { gpu: g.id },
    p = pc.choose(solve({}, l, l), 5000)
  assert.equal(p.parts.gpu.id, g.id)
  assert.equal(pc.cost(p.parts) - p.cost, g.price)
})
test('a 338 mm card is not a fit for 315 mm', () => {
  const card = match('gpu', 'GAMING TRIO'),
    case1 = match('case', 'PA401')
  assert.equal(card.length, 338)
  assert.equal(case1.limit, 315)
  assert.ok(pc.conflicts({ gpu: card, case: case1 }).errors.some((x) => x.s.includes('23 mm')))
  assert.equal(solve({}, { gpu: card.id, case: case1.id }).list.length, 0)
})
test('DDR and socket mismatches are blocked', () => {
  const cpu = match('cpu', 'i5-12400F'),
    mb = match('mb', 'B650M-K'),
    ram = match('ram', '银爵16G DDR4')
  assert.equal(solve({}, { cpu: cpu.id, mb: mb.id }).list.length, 0)
  assert.equal(solve({}, { mb: mb.id, ram: ram.id }).list.length, 0)
})
test('PSU, cooling, integrated video and board size', () => {
  const c = {
    psu: match('psu', '650HC'),
    cpu: match('cpu', 'i5-14600KF'),
    gpu: match('gpu', 'RTX 5080 16GB'),
    mb: match('mb', 'Z790-P WIFI'),
    case: match('case', 'A21白色'),
  }
  assert.equal(pc.conflicts(c).errors.length, 2)
  assert.equal(pc.conflicts({ cpu: c.cpu }).errors.length, 1)
})
test('white glass case, Wi-Fi, display and render constraints', () => {
  const a = pc.choose(
    solve({ white: true, glass: true, wifi: true, monitor: true, rt: true, fps: 25 }),
    17000
  )
  assert.ok(
    a.parts.case.style === 'glass' && a.parts.case.white && a.parts.mb.wifi && a.parts.monitor.res === 1
  )
  assert.ok(a.parts.gpu.rt[1] >= 25)
})
test('model matching guards ambiguous labels and trailing F variants', () => {
  assert.equal(pc.suggest('i5-12400F', inv)[0].r.code, 'i5-12400F')
  assert.equal(pc.suggest('华硕 DUAL RTX 5060 8G A', inv)[0].r.id, match('gpu', '5060-8G-A').id)
  assert.ok(!pc.suggest('电源 750W', inv).some((x) => x.exact))
  assert.ok(!pc.suggest('显卡 RTX 9999', inv).some((x) => x.exact))
})
test('history is intersection, not forward fill', () => {
  assert.deepEqual(
    pc.unionHistory(['a', 'b'], {
      a: [
        ['x', 9],
        ['y', 10],
      ],
      b: [['y', 3]],
    }),
    [['y', 13]]
  )
  assert.equal(
    pc.forecast([
      [1, 2],
      [3, 4],
    ]),
    null
  )
  assert.equal(
    pc.trend([
      ['x', 1],
      ['y', 3],
    ]).mid,
    2
  )
})
test('changing local price actually changes results', () => {
  const fresh = pc.inventory({ ...raw, rules }, { [g.id]: 90000 })
  assert.notEqual(
    pc.choose(
      pc.frontier(
        fresh.filter((x) => x.verified),
        o
      ),
      8000
    ).parts.gpu.id,
    g.id
  )
  assert.equal(fresh.find((x) => x.id === g.id).channel, g.channel)
})
test('reusing the same complete computer costs zero', () => {
  const ids = Object.fromEntries(Object.entries(x.parts).map(([k, r]) => [k, r.id]))
  const space = pc.frontier(list, o, {}, {}, ids)
  assert.equal(space.list[0].cost, 0)
})
test('tiny search space agrees with exhaustive optimum', () => {
  const inv2 = [...Object.values(x.parts), match('gpu', 'RTX 5060 8GB'), match('ram', '银爵16G DDR4')]
  const f = pc.frontier(inv2, o)
  for (const money of [6000, 7500, 8000, 10000]) {
    const all = []
    for (const r of inv2.filter((v) => v.cat === 'ram'))
      for (const g of inv2.filter((v) => v.cat === 'gpu')) {
        const c = { ...x.parts, ram: r, gpu: g }
        if (!pc.conflicts(c, o).errors.length && pc.cost(c) <= money) all.push(pc.benefit(c, o).score)
      }
    const best = pc.choose(f, money, 2)
    if (all.length) assert.equal(pc.benefit(best.parts, o).score, Math.max(...all))
    else assert.equal(best, null)
  }
})
