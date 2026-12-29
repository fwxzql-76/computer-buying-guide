import assert from 'node:assert/strict'
import { test } from 'node:test'
import { optimizeOrders, orderText, storeRows, sameTerms } from '../src/split.js'
import { names } from '../src/engine.js'
const subset = Object.keys(names).map((cat) => ({ id: cat, cat, name: names[cat] }))
const items = subset.slice(0, 3)
const shops = [
  { label: '甲店', prices: { cpu: 665.1, gpu: 1700, mb: 535.25 } },
  { label: '乙店', prices: { cpu: 699, gpu: 1600.15, mb: 400 } },
]
test('拆单按分相加，多店额外成本达到临界值时优先同店', () => {
  const result = optimizeOrders(items, shops, { limit: 3, fee: 20 })
  assert.equal(result.single.price, 2699.15)
  assert.equal(result.winner.price, 2665.25)
  assert.equal(result.winner.total, 2685.25)
  assert.equal(result.gain, 13.9)
  assert.equal(result.breakEven, 33.89)
  assert.equal(optimizeOrders(items, shops, { limit: 2, fee: 33.9 }).winner.count, 1)
  assert.equal(optimizeOrders(items, shops, { limit: 2, fee: 33.89 }).winner.count, 2)
  const text = orderText(result, { label: '验收', date: '2026-12-29', fee: 20 })
  assert.ok(text.includes('2,685.25') && text.includes('甲店') && text.includes('乙店'))
})
test('板 U 同店按完整组合求解，不能买到两家最低价拼起来的套餐', () => {
  assert.equal(optimizeOrders(items, shops, { limit: 3, together: true }).winner.count, 1)
  const strict = optimizeOrders(
    items,
    [
      { label: '甲', prices: { cpu: 1 } },
      { label: '乙', prices: { mb: 1, gpu: 1 } },
    ],
    { together: true }
  )
  assert.match(strict.problem, /同一家/)
})
test('报价未报齐时不补渠道价，无法整单比较时不显示节省金额', () => {
  const data = [
    { label: '甲', prices: { cpu: 500 } },
    { label: '乙', prices: { mb: 300 } },
    { label: '丙', prices: { gpu: 2000 } },
  ]
  const miss = optimizeOrders(items, data.slice(0, 2))
  assert.deepEqual(
    miss.missing.map((x) => x.id),
    ['gpu']
  )
  assert.match(optimizeOrders(items, data, { limit: 2 }).problem, /店数/)
  const allowed = optimizeOrders(items, data, { limit: 3, fee: 25 })
  assert.equal(allowed.winner.total, 2850)
  assert.equal(allowed.single, undefined)
  assert.equal(allowed.gain, null)
  assert.equal(allowed.breakEven, null)
  assert.equal(new Set(allowed.winner.orders.flatMap((g) => g.lines.map((r) => r.item.id))).size, 3)
})
test('同店名称规范化，不接受免费、过量小数或负成本', () => {
  const [a, b] = shops
  assert.match(optimizeOrders(items, [a, { ...b, label: ' 甲店 ' }]).problem, /名字/)
  assert.match(optimizeOrders(items, [a, { ...b, prices: { ...b.prices, cpu: 0 } }]).problem, /单价/)
  assert.match(optimizeOrders(items, shops, { fee: 0.001 }).problem, /额外/)
  assert.match(optimizeOrders(items, shops, { fee: -2 }).problem, /额外/)
  assert.match(optimizeOrders(items, shops, { limit: 4 }).problem, /额外/)
  assert.match(optimizeOrders([], shops).problem, /待购/)
  assert.throws(() => optimizeOrders([...items, items[0]], shops))
})
test('门店需同地区、同包装、全新有货且有效。补贴、缺货及较旧记录不会复活', () => {
  const base = {
    date: '2026-12-26',
    channel: '线下',
    region: '杭州',
    condition: '全新',
    stock: '有货',
    pack: '盒装',
    price: 300,
    shop: '甲',
  }
  const data = {
    cpu: [
      { ...base, stock: '缺货' },
      { ...base, price: 1 },
      { ...base, shop: '乙', pack: '散片', price: 320 },
      { ...base, shop: '乙', pack: '盒装', price: 350 },
      { ...base, shop: '丙', region: '宁波', price: 220 },
      { ...base, shop: '丁', condition: '二手' },
      { ...base, shop: '戊', stock: '待确认' },
      { ...base, shop: '己', until: '2026-12-27' },
      { ...base, shop: '庚', date: '2027-01-02' },
      { ...base, shop: '辛', pack: '翻新' },
    ],
    mb: [base],
    gpu: [base],
  }
  const rows = storeRows(items, data, '2026-12-29')
  assert.equal(rows.length, 5)
  const notReady = sameTerms(items, rows, '杭州')
  assert.equal(notReady.collisions[0].ready, false)
  assert.equal(optimizeOrders(items, notReady.vendors).missing.length, 1)
  const resolved = sameTerms(items, rows, '杭州', { cpu: '盒装' })
  assert.equal(resolved.collisions[0].ready, true)
  const result = optimizeOrders(items, resolved.vendors)
  assert.equal(result.winner.total, 950)
  assert.equal(result.winner.count, 2)
  assert.equal(optimizeOrders(items, sameTerms(items, rows, '宁波').vendors).missing.length, 2)
})
// A separate exhaustive search assigns each item to a store; it never calls the subset optimizer.
function brute(list, stores, { limit, fee, together }) {
  let best = Infinity,
    steps = Infinity
  function visit(i, used, amount, cpu) {
    if (i === list.length) {
      const complete = amount + Math.round(fee * 100) * (used.size - 1)
      if (complete < best || (complete === best && used.size < steps)) {
        best = complete
        steps = used.size
      }
      return
    }
    for (const [j, vendor] of stores.entries()) {
      const x = list[i],
        price = vendor.prices[x.id]
      if (!price || (together && x.cat === 'mb' && cpu !== j)) continue
      const next = new Set(used)
      next.add(j)
      if (next.size <= limit) visit(i + 1, next, amount + Math.round(price * 100), x.cat === 'cpu' ? j : cpu)
    }
  }
  visit(0, new Set(), 0, null)
  return [best, steps]
}
test('独立穷举 720 种缺价、分位费用、店数上限和板 U 约束组合', () => {
  let seed = 516391
  function rnd(n) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return Math.floor((seed / 4294967296) * n)
  }
  for (let sample = 0; sample < 120; sample++) {
    const list = subset.slice(0, 3 + rnd(4))
    const stores = Array.from({ length: 2 + rnd(3) }, (_, i) => ({
      label: String(i + 1),
      prices: Object.fromEntries(list.map((x) => [x.id, rnd(4) ? (1100 + rnd(5000)) / 100 : null])),
    }))
    for (const limit of [1, 2, 3])
      for (const together of [false, true]) {
        const opts = { limit, together, fee: rnd(1100) / 100 }
        const [value, count] = brute(list, stores, opts)
        const { winner } = optimizeOrders(list, stores, opts)
        assert.equal(winner ? Math.round(winner.total * 100) : Infinity, value)
        assert.equal(winner?.count ?? Infinity, count)
        if (winner) {
          assert.equal(
            winner.orders.reduce((s, g) => s + g.lines.length, 0),
            list.length
          )
          assert.equal(winner.orders.reduce((s, g) => s + g.fen, 0) + Math.round(winner.fee * 100), value)
        }
      }
  }
})
