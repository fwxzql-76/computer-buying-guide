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
import { latestOffers, parseSeller, sellerTemplate, storeBaskets } from '../src/offers.js'
const nextRow = (p) => make({ shop: '甲店', stock: '有货', ...p })
test('whole build only uses compatible stock from a single merchant, never an expired or used entry', () => {
  const items = [{ id: 'a' }, { id: 'b' }]
  const rows = {
    a: [nextRow({ base: 300 })],
    b: [nextRow({ base: 600 }), nextRow({ shop: '乙店', base: 550 })],
  }
  const result = storeBaskets(items, rows, '2026-12-29')
  assert.equal(result.length, 2)
  assert.equal(result[0].complete, true)
  assert.equal(result[0].subtotal, 900)
  assert.equal(result[1].complete, false)
  assert.equal(result[1].subtotal, 550)
  rows.b.unshift(nextRow({ base: 500, until: '2026-12-28' }))
  assert.equal(latestOffers(rows.b).length, 2)
  assert.ok(!storeBaskets(items, rows, '2026-12-29').some((s) => s.complete))
  rows.a.unshift(nextRow({ shop: '乙店', condition: '二手', base: 123 }))
  assert.ok(!storeBaskets(items, rows, '2026-12-29').some((s) => s.complete))
})
test('seller table roundtrips commas and quotes; stale SKU, repeated rows and unmatched titles block the import', () => {
  const items = [{ id: 'gpu-abc', name: '卡 "A", 32G' }]
  const raw = sellerTemplate(items)
  const [head, line] = raw.split('\r\n')
  const good = line.replace('"线下",""', '"线下","甲"').replace('"未说明",""', '"未说明","1000"')
  const body = [head, good].join('\n')
  assert.equal(parseSeller(body, items)[0].row.price, 1000)
  assert.throws(() => parseSeller(body + '\n' + good, items))
  assert.throws(() => parseSeller(body, []))
  assert.throws(() => parseSeller(body.replace('32G', '16G'), items))
  assert.throws(() => parseSeller(raw, items))
})
test('different packages require review and a newer named quote cannot silently change an adopted price', () => {
  const a = nextRow({ key: 'first', pack: '盒装' })
  const b = nextRow({ pack: '散片' })
  assert.equal(storeBaskets([{ id: 'cpu' }], { cpu: [a, b] })[0].subtotal, 0)
  const d = {
    stores: {
      cpu: [
        { ...a, key: 'second', price: 200 },
        { ...a, key: 'first' },
      ],
    },
    offerKeys: { cpu: 'first' },
    custom: { cpu: 1599 },
  }
  assert.deepEqual(effectivePrices(d, '2026-12-29'), {})
})

import { personalTemplate, importImpact } from '../src/offers.js'
test('个人价模板保持空白，只读参考价不导入，旧模板同价默认略过', () => {
  const items = {
    a: { id: 'a', name: 'A,1', channel: 123, verified: true },
    b: { id: 'b', name: 'B', channel: 230, verified: true },
  }
  const csv = personalTemplate(items)
  assert.ok(csv.includes('a,,"A,1",123'))
  assert.throws(() => fromCsv(csv, items), /没有填写/)
  const entered = fromCsv(csv.replace('a,,', 'a,145.25,'), items)
  assert.deepEqual(entered, { a: 145.25 })
  const old = fromCsv('商品编号,个人价格,名称\na,123,A\nb,200,B', items)
  assert.deepEqual(importImpact(old, items, { a: 100, b: 180 }), {
    updates: { b: 200 },
    added: 0,
    replaced: 1,
    same: ['a'],
    unchanged: [],
  })
  assert.equal(importImpact(entered, items, {}).added, 1)
})
