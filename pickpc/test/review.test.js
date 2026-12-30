import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { reviewLevel, inventory } from '../src/engine.js'
import { batchRows, priceContext } from '../src/market.js'
import {
  comparableOffers,
  offerGaps,
  normalizeOffer,
  parseSeller,
  sellerTemplate,
  splitFields,
} from '../src/offers.js'
const load = (k) => JSON.parse(readFileSync('data/' + k + '.json', 'utf8'))
const doc = { ...load('quotes'), history: load('history'), rules: load('rules'), audit: load('receipt') }
const day = '2026-12-30'
function sample(override = {}) {
  return normalizeOffer(
    {
      channel: '线下',
      shop: '甲',
      base: 900,
      region: '杭州',
      warranty: '三年',
      stock: '有货',
      condition: '全新',
      pack: '盒装',
      until: '2027-01-30',
      proof: '询价单 01',
      discount: 0,
      shipping: 0,
      tax: 0,
      ...override,
    },
    new Date(day)
  )
}
test('仅同条件、全新、有货、留有凭据的独立店家参加最低价比较', () => {
  const a = sample(),
    b = sample({ shop: '乙', base: 800 })
  const scores = comparableOffers([a, b], day)
  assert.deepEqual(scores.get(a), { count: 2, low: 800, delta: 100 })
  assert.equal(scores.get(b).delta, 0)
  for (const x of [
    { region: '上海' },
    { pack: '散片' },
    { warranty: '一年' },
    { conditionText: '会员' },
    { condition: '二手' },
    { shop: '甲' },
    { until: '2025-10-01' },
    { stock: '待确认' },
    { proof: '' },
    { tax: '' },
    { price: 600 },
  ]) {
    assert.equal(
      comparableOffers([a, { ...sample({ shop: '乙', ...x }), ...x }], day).size,
      0,
      JSON.stringify(x)
    )
  }
})
test('费用未填与明确免费分开，缺凭据、优惠条件或保修逐项提示', () => {
  assert.deepEqual(offerGaps(sample(), day), [])
  assert.deepEqual(offerGaps(sample({ tax: '' }), day), ['费用确认'])
  assert.deepEqual(offerGaps(sample({ discount: 10, warranty: '', proof: '' }), day), [
    '保修',
    '商品链接或凭据',
    '优惠条件',
  ])
  assert.ok(offerGaps({ ...sample(), price: 812 }, day).includes('分项金额'))
})
test('旧版十六列仍能导入，但优惠条件不自动当作凭据', () => {
  const items = [doc.items[0]]
  let [first, line] = sellerTemplate(items, true).trim().split('\r\n')
  let header = splitFields(first, ',').slice(0, 16)
  header[14] = '优惠条件或凭据说明'
  const cells = splitFields(line, ',')
    .slice(0, 3)
    .concat([
      '门店甲',
      '杭州',
      '全新',
      '盒装',
      '300',
      '20',
      '0',
      '0',
      '有货',
      '2027-01-01',
      '三年',
      '满 300 减 20',
      '',
    ])
  const row = parseSeller(header.join(',') + '\n' + cells.join(','), items, new Date(day), true)[0].row
  assert.equal(row.price, 280)
  assert.ok(offerGaps(row, day).includes('商品链接或凭据'))
  assert.throws(() => parseSeller(first + '\n' + cells.concat(['']).join(','), items, new Date(day), true))
})
test('按分比较跳价，涨 50% 或降 40% 按极端处理，正负 30% 触发复核', () => {
  for (const [price, state] of [
    [69.99, 'review'],
    [70, 'review'],
    [70.01, ''],
    [129.99, ''],
    [130, 'review'],
    [150, 'extreme'],
    [60, 'extreme'],
  ]) {
    assert.equal(reviewLevel({ price, prev: 100 }), state)
  }
  assert.equal(reviewLevel({ price: 5.6, prev: 8 }), 'review')
  assert.equal(reviewLevel({ price: 90, prev: 90 }, { price: 20 }), 'extreme')
  assert.equal(reviewLevel({ price: 0, ask: '缺货', prev: 100 }), '')
})
test('导出的变动明细与十个品类的六个计数逐一相符，不混入个人金额', () => {
  const rows = batchRows(doc)
  for (const [cat, m] of Object.entries(doc.audit.movement.categories)) {
    for (const [type, n] of Object.entries(m))
      assert.equal(rows.filter((x) => x.cat === cat && x.state === type).length, n)
  }
  assert.ok(rows.every((x) => !('custom' in x || 'shop' in x)))
  assert.ok(rows.filter((x) => x.state === 'added').every((x) => x.delta === null))
})
test('主库改名新增不能跨编号接价，复核只比较同组同报价日', () => {
  const items = inventory(doc)
  const x = items.find((row) => row.jump && row.dated)
  if (x) {
    const c = priceContext(x, items, x.dated.day)
    assert.ok(c && c.count > 0 && Number.isFinite(+c.median))
    assert.equal(priceContext(x, items, '1900-01-01'), null)
    assert.equal(x.auto, false)
  }
})
test('核对样本保留对应日期、来源与字段，不把没有观察的日子当作同价', () => {
  const sample = JSON.parse(readFileSync('../docs/source-check.json', 'utf8'))
  assert.equal(sample.updated, doc.updated)
  assert.equal(sample.rows.length, sample.checked)
  assert.equal(sample.checked, doc.audit.spotCheck.count)
  assert.equal(
    sample.rows.reduce((n, r) => n + r.extra, 0),
    doc.audit.spotCheck.added
  )
  for (const r of sample.rows) {
    const x = doc.items.find((i) => i.id === r.id)
    assert.equal(r.price, x.price)
    assert.equal(r.name, x.name)
    assert.deepEqual(r.conflicts, [])
    assert.ok(r.url.endsWith('/' + r.id + '.html'))
    assert.ok(r.fields.includes('name') && r.fields.includes('price'))
  }
})

test('离线简报按类别保留公开来源，转义源字段并隔离个人信息', async () => {
  const { publicReport } = await import('../src/publicReport.js')
  const input = {
    ...doc,
    items: [{ ...doc.items[0], name: '<b>标题</b>' }, ...doc.items.slice(1)],
    desk: { secret: '不应公开' },
  }
  const html = publicReport(input)
  assert.equal((html.match(/https:\/\/diannaobaojia[.]com\/p\//g) || []).length, doc.items.length)
  assert.ok(!html.includes('<b>标题') && !html.includes('不应公开') && !html.includes('<script'))
  assert.ok(html.includes('&#60;b&#62;标题'))
})
