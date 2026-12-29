import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  initial,
  assess,
  choose,
  frontier,
  parseWish,
  inventory,
  memoryPairs,
  conflicts,
  cost,
} from '../src/engine.js'
import { repairPlans } from '../src/repair.js'
const read = (k) => JSON.parse(readFileSync('data/' + k + '.json', 'utf8'))
const catalog = inventory({ ...read('quotes'), rules: read('rules') }).filter((x) => x.verified)
const items = [...catalog, ...memoryPairs(catalog)]
const prefs = {
  ...initial,
  ...parseWish('预算 25000 2K游戏，含显示器 180Hz，2TB固态，4T机械盘，240 水冷，64GB内存'),
}
const exact = (k) => items.find((r) => r.id === k)
const standard = choose(frontier(items, prefs), prefs.budget).parts
const parts = { ...standard, gpu: exact('gpu-29e823eb1d'), case: exact('case-bd8c88894e') }
const ctx = { items, prefs, parts }
test('换机箱能修复显卡超长，保留显卡与其余九件的编号', () => {
  const locked = { gpu: parts.gpu.id }
  const before = JSON.stringify(parts)
  const result = repairPlans({ ...ctx, locks: locked })
  const first = result.options[0]
  assert.deepEqual(first.changed, ['case'])
  assert.equal(first.kept, 9)
  assert.equal(first.removed, 1)
  assert.equal(first.cost, cost(first.parts))
  assert.ok(!first.over && first.cost <= prefs.budget)
  assert.ok(!conflicts(first.parts, prefs).errors.length)
  assert.equal(first.parts.gpu.id, parts.gpu.id)
  assert.ok(first.parts.case.limit >= first.parts.gpu.length)
  assert.ok(first.parts.case.top.includes(240))
  assert.equal(JSON.stringify(parts), before)
})
test('固定的冲突双方不能被静默解锁，已有件不重复计价', () => {
  const own = { case: parts.case.id }
  const locked = repairPlans({ ...ctx, locks: { gpu: parts.gpu.id }, own })
  assert.ok(!locked.options.length)
  assert.deepEqual(new Set(locked.blocked), new Set(['gpu', 'case']))
  const first = repairPlans({ ...ctx, own }).options[0]
  assert.equal(first.parts.case.id, own.case)
  assert.equal(first.cost, cost(first.parts, own))
})
test('缺少的空位优先补齐，同时解决主板插槽与内存代际冲突', () => {
  const original = choose(frontier(items, initial), initial.budget).parts
  const changed = { ...original, mb: items.find((x) => x.cat === 'mb' && x.socket === 'AM5') }
  delete changed.psu
  const result = repairPlans({ items, prefs: initial, parts: changed })
  const fix = result.options[0]
  assert.equal(fix.removed, 1)
  assert.deepEqual(fix.changed, ['mb', 'psu'])
  assert.ok(assess(fix.parts, initial).complete)
  assert.ok(!conflicts(fix.parts, initial).errors.length)
  assert.ok(!repairPlans({ items, prefs: initial, parts: original }).options.length)
})
test('预算不够只展示可比较的缺口，不出现可直接应用的建议', () => {
  const result = repairPlans({ ...ctx, prefs: { ...prefs, budget: 500 }, locks: { gpu: parts.gpu.id } })
  assert.ok(result.options.length > 0 && result.options.every((x) => x.over > 0))
  assert.ok(result.options.every((x) => x.parts.gpu.id === parts.gpu.id))
  assert.match(result.reason, /比较/)
})
test('机箱空间精确到半毫米，风扇位不能当作冷排位，净空有说明', () => {
  const h = exact('cooler-46346d43da')
  const c = exact('case-1dcbe9508b')
  const cc = exact('case-210a41b16a')
  assert.equal(h.height, 156.5)
  assert.equal(c.height, 155)
  assert.deepEqual(c.top, [240])
  const air = conflicts({ ...standard, case: c, cooler: h }, { ...prefs, cooler: 'air' })
  assert.ok(air.errors.some((e) => e.keys.includes('cooler') && e.s.includes('156.5')))
  assert.ok(air.warnings.some((x) => x.includes('42.5')))
  assert.ok(
    !conflicts({ ...standard, case: cc, cooler: h }, { ...prefs, cooler: 'air' }).errors.some((x) =>
      x.keys.includes('cooler')
    )
  )
  const cooler = items.find((x) => x.cat === 'cooler' && x.radiator === 360)
  assert.ok(conflicts({ case: c, cooler }).errors.some((e) => e.keys.includes('case')))
  assert.ok(conflicts({ case: cc, cooler }).warnings.some((x) => x.includes('冷排')))
  assert.ok(cc.psuLimit === 190 && cc.top.includes(360))
})
test('拓展的厂商品牌有规格来源与实际历史日，未确认颜色的版本只供手选', () => {
  const hist = read('history')
  for (const cat of ['case', 'cooler']) {
    const group = catalog.filter((r) => r.cat === cat)
    assert.ok(new Set(group.map((r) => r.brand)).size >= 4)
    for (const x of group) {
      assert.match(x.ref, /^https:/)
      assert.ok(hist[x.id]?.length >= 2)
      assert.equal(hist[x.id].at(-1)[1], x.channel)
    }
  }
  assert.equal(exact('case-ce35744904').auto, false)
})
