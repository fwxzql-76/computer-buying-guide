import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  lineMoney,
  chargeLine,
  reconcile,
  calculationText,
  fromColumns,
  fromDelimited,
} from '../src/reconcile.js'
import { parseQuote } from '../src/quotes.js'
function invoice(content) {
  const x = parseQuote(content)
  const lines = x.amounts.map((r, i) => ({ ...r, id: 'x' + i }))
  return { ...x, lines, summary: reconcile(lines, x.fees, x.total) }
}
test('逐行金额和整机到手价分开，中文全角货币及千分位支持到分', () => {
  const r = invoice(
    'CPU i5-14600KF 单价 1145.20元\n显卡 RTX 5060 到手价￥3,399.50\n电源 750W ¥299\n装机费 80\n邮费 ￥15.50\n已确认优惠 -50元\n整机到手价 4919.20 元'
  )
  assert.deepEqual(r.items, ['CPU i5-14600KF', '显卡 RTX 5060', '电源 750W'])
  assert.deepEqual(
    r.amounts.map((x) => x.amount),
    [1145.2, 3399.5, 299]
  )
  assert.equal(r.total, 4919.2)
  assert.equal(r.summary.items, 4843.7)
  assert.equal(r.summary.sum, 4889.2)
  assert.equal(r.summary.delta, 30)
})
test('容量、日期、数量、瓦数、歧义券、多个价格和小数越界不自行补价', () => {
  for (const text of [
    '电源 750W',
    '订单号 123456',
    '报价 2026-12-29',
    'SSD 2TB',
    '显卡 RTX 5060 Ti 16G',
    'CPU 9800X3D 2999',
    '内存 32G × 2 单价 1250',
    '主板 2026-12-24 单价 800',
    '显卡 原价 ¥3999 到手价 ¥3399',
    '机箱 ¥0',
    '显卡 赠品 0 元',
    '电源 750W 价格 200.999 元',
    '硬盘 ￥1,20元',
    '主板 有券再减 300 元',
  ]) {
    assert.equal(lineMoney(text).amount, '', text)
  }
  assert.equal(lineMoney('内存 32G × 2 行合计 ￥2,300.50').amount, 2300.5)
  assert.equal(chargeLine('已减 20.50').amount, 20.5)
  assert.equal(chargeLine('优惠券 100元').amount, '')
  assert.equal(chargeLine('运费已含').amount, '')
})
test('分项不全、不合法、超额优惠及总价冲突均不背书', () => {
  const r = invoice('CPU i5-13400F 635元\n显卡 5060 Ti\n合计 4000 元')
  assert.equal(r.summary.missing, 1)
  assert.equal(r.summary.delta, null)
  assert.equal(r.summary.items, 635)
  assert.ok(reconcile([{ amount: '1.001' }], [], 1200).invalid)
  assert.ok(reconcile([{ amount: '1' }], [{ discount: true, amount: '2' }], 1200).invalid)
  assert.equal(invoice('电源 550W 199元\n总价 200\n合计 300').summary.delta, null)
  assert.equal(invoice('电源 550W 199元\n装机费 0\n合计 199').summary.delta, 0)
})
test('未注明金额列和有多个候选价格列的报价表不会静默取数', () => {
  assert.equal(
    fromColumns([
      ['品类', '型号'],
      ['显卡', 'RTX 5070'],
    ]),
    null
  )
  assert.equal(
    fromColumns([
      ['商品编号', '型号', '金额'],
      ['cpu-abc', '123', '999'],
    ]),
    null
  )
  assert.throws(() =>
    fromColumns([
      ['型号', '单价', '标价'],
      ['RAM', '50', '60'],
    ])
  )
  assert.throws(() =>
    fromColumns([
      ['型号', '金额'],
      ['', '998'],
    ])
  )
  const multi = invoice(
    fromColumns([
      ['配件', '型号', '数量', '单价'],
      ['内存', 'Vengeance', '2', '899'],
    ])
  )
  assert.equal(multi.amounts[0].amount, '')
  const subtotal = invoice(
    fromColumns([
      ['型号', '数量', '单价', '行合计'],
      ['内存 3200', '2', '899', '1798'],
    ])
  )
  assert.equal(subtotal.amounts[0].amount, 1798)
})
test('中文表格和 Excel 粘贴的制表符按表头识别、按分对账', () => {
  const txt = fromDelimited(
    '品类\t型号\t金额（元）\n处理器\ti5-12400F\t590.11\n显卡\tRTX 5060\t3200\n\t合计\t3790.11'
  )
  const x = invoice(txt)
  assert.equal(x.items.length, 2)
  assert.equal(x.summary.delta, 0)
  const csv = fromDelimited('类别,商品名称,单价\n显卡,"RTX 5060,8GB","3,180.01"\n,运费,10\n,合计,3190.01')
  assert.equal(invoice(csv).summary.delta, 0)
})
test('导出核价明细只包含确认的型号和数字，不转存无关原始文字', () => {
  const x = invoice('订单号123456\n联系电话 10000000000\n显卡 RTX 5060 3389.99元\n应付 3390元')
  const txt = calculationText(x.lines, x.fees, x.total, {}, false)
  assert.match(txt, /高 ¥0.01/)
  assert.doesNotMatch(txt, /10000000000|123456|联系电话/)
})
test('网站自产的渠道清单回导不会被当成商家分项报价', () => {
  const x = invoice('装机雷达\nCPU i5-12400F ¥598\nID cpu-112233aabb\n采购参考合计 598 元')
  assert.deepEqual(x.items, ['CPU i5-12400F ¥598 #cpu-112233aabb'])
  assert.equal(x.total, '')
  assert.equal(x.summary.rows, 0)
})
test('询价草稿去掉自由文本中的联系方式与订单号', async () => {
  const { inquiry } = await import('../src/quotes.js')
  const text = inquiry(
    [
      '电源 750W 联系人 测试甲 电话 13800000001',
      '显卡 RTX 5070 test@example.org',
      '主板 B650M 单号 987654',
      'SSD https://example.org/path?k=demo',
    ],
    []
  )
  assert.doesNotMatch(text, /138000|@|987654|example\.org|测试甲/)
  assert.match(text, /750W/)
})
