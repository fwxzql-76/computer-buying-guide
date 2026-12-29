import { test } from 'node:test'
import assert from 'node:assert/strict'
import { normalizeOffer, eligible, effectivePrices, newOffer, fromCsv } from '../src/offers.js'
const make = (fields) => normalizeOffer({ ...newOffer(), base: 1599, ...fields })
test('retail prices combine exact cents and only explicit discounts', () => {
  assert.equal(make({ shipping: 20.8, tax: 5.05, discount: 30.15 }).price, 1594.7)
  assert.equal(make({ conditionText: '补贴 500 尚未领取' }).price, 1599)
  for (const bad of [
    { base: 0 },
    { base: -1 },
    { tax: -3 },
    { discount: 2000 },
    { base: 1.234 },
    { link: 'file:///a' },
    { link: 'https://user:pass@example.com' },
    { until: '2027-02-29' },
    { pack: '拆机' },
  ])
    assert.throws(() => make(bad))
})
test('dated, sold-out and used observations cannot leak into automatic selections', () => {
  const choice = { ...make({ until: '2026-12-29' }), key: 'test' }
  assert.equal(eligible(choice, '2026-12-29'), true)
  assert.equal(eligible(choice, '2026-12-30'), false)
  assert.equal(eligible(make({ stock: '缺货' })), false)
  assert.equal(eligible(make({ condition: '二手' })), false)
  const desk = { stores: { p: [choice] }, offerKeys: { p: 'test' }, custom: { p: 1599, q: 1 } }
  assert.deepEqual(effectivePrices(desk, '2026-12-30'), { q: 1 })
  assert.deepEqual(effectivePrices(desk, '2026-12-29'), { p: 1599, q: 1 })
})
test('CSV skips blank template lines and rejects duplicate and unknown SKUs', () => {
  const items = { a: {}, b: {} }
  const h = '商品编号,个人价格,名称\n'
  assert.deepEqual(fromCsv(h + 'a,13.51,"name"\nb,,"name"', items), { a: 13.51 })
  for (const x of ['c,1', 'a,1\na,2', '__proto__,2', 'a,0']) assert.throws(() => fromCsv(h + x, items))
})
