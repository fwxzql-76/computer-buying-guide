import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { freshness, stableLabel, moved, movers } from '../src/market.js'
import { inventory } from '../src/engine.js'
import { sellerTemplate, splitFields, parseSeller, eligible } from '../src/offers.js'
const read = (k) => JSON.parse(readFileSync('data/' + k + '.json', 'utf8'))
const q = read('quotes'),
  h = read('history'),
  r = read('receipt')
const parts = inventory({ ...q, history: h, rules: read('rules') })

test('核对时间和批次分离，跨时区、未发布、离线、过期和失败有不同提示', () => {
  const doc = { date: '2026-12-29', updated: '2026-12-29 11:00:00' },
    s = { checkedAt: '2026-12-29T11:05:00+08:00' }
  for (const [t, expected] of [
    ['2026-12-29T04:00Z', 'fresh'],
    ['2026-12-30T02:50Z', 'pending'],
    ['2026-12-30T04:00Z', 'stale'],
    ['2026-12-31T04:00Z', 'error'],
  ]) {
    assert.equal(freshness(doc, s, Date.parse(t))[0], expected)
  }
  assert.equal(freshness(doc, { offline: true })[0], 'offline')
  assert.equal(freshness(doc, { state: 'busy' })[0], 'busy')
  assert.equal(freshness(doc, { state: 'error' })[0], 'error')
})
test('不把三个报价日说成连续三个自然日，单日不判涨跌', () => {
  const x = { id: 'a', price: 89, channel: 89, dated: { day: '2026-12-24', delta: 0 } }
  const v = [
    ['2026-12-23', 90],
    ['2026-12-24', 89],
    ['2026-12-30', 89],
  ]
  assert.equal(stableLabel(x, v), '连续 2 次同价')
  assert.equal(stableLabel({ ...x, dated: null }, v.slice(-1)), '仅 1 个报价日')
  assert.ok(!moved(x, { a: v }, { date: '2026-12-30' }, 'week'))
  assert.ok(moved(x, { a: [['2026-12-24', 90], ...v.slice(-1)] }, { date: '2026-12-30' }, 'week'))
})
test('十类同步结果与逐件有日期价格独立对账，新编号不伪造涨跌', () => {
  const m = r.movement
  assert.ok(m.previous < q.date)
  assert.equal(m.date, q.date)
  const changed = parts.filter((x) => x.dated?.day === m.previous)
  assert.equal(changed.filter((x) => x.dated.delta > 0).length, m.total.up)
  assert.equal(changed.filter((x) => x.dated.delta < 0).length, m.total.down)
  assert.equal(changed.filter((x) => x.dated.delta === 0).length, m.total.flat)
  assert.equal(changed.length + m.total.unavailable + m.total.added, parts.length)
  for (const key of Object.keys(m.total)) {
    assert.equal(
      Object.values(m.categories).reduce((v, c) => v + c[key], 0),
      m.total[key]
    )
  }
  assert.ok(m.removed.every((id) => !parts.some((x) => x.id === id)))
})
test('主流榜仅包含全新可装入的有价变动，不串个人输入', () => {
  const list = movers(parts, r.movement.previous)
  assert.ok(list.every((x) => x.price > 0 && x.verified && !x.bulk && !x.used && !x.jump && x.auto !== false))
  if (list.length)
    for (const props of [
      { bulk: true },
      { custom: true },
      { used: true },
      { priceHold: '待核' },
      { auto: false },
      { workstation: true },
      { jump: true },
    ]) {
      assert.deepEqual(movers([{ ...list[0], ...props }], r.movement.previous), [])
    }
})
test('批量门店核验保留凭据、地区和费用，优惠门槛、漏税费与危险链接受检', () => {
  const items = [parts[0]]
  const [header, line] = sellerTemplate(items, true).trim().split('\r\n')
  const fields = splitFields(line, ',')
  fields.splice(
    3,
    13,
    '测试门店',
    '杭州',
    '全新',
    '盒装',
    '900',
    '50',
    '6',
    '0',
    '有货',
    '2027-01-01',
    '三年',
    '满 800 元',
    'https://example.org/test'
  )
  function readRow(cells) {
    return parseSeller(
      header + '\n' + cells.map((x) => JSON.stringify(x)).join(','),
      items,
      new Date('2026-12-30T00:00:00Z'),
      true
    )[0].row
  }
  const row = readRow(fields)
  assert.equal(row.price, 856)
  assert.equal(row.conditionText, '满 800 元')
  assert.equal(row.link, fields.at(-1))
  assert.equal(eligible({ ...row, pack: '工包' }, '2026-12-30'), false)
  assert.equal(eligible(row, '2027-01-02'), false)
  for (const [i, bad] of [
    [4, ''],
    [10, ''],
    [14, ''],
    [15, 'javascript:alert(1)'],
    [11, '待确认'],
    [6, '未说明'],
  ]) {
    const copy = [...fields]
    copy[i] = bad
    assert.throws(() => readRow(copy))
  }
})
