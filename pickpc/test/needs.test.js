import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { parseWish, inventory, frontier, choose, initial, conflicts, benefit, assess } from '../src/engine.js'
import { describeNeeds } from '../src/needs.js'
import { parseQuote, inquiry } from '../src/quotes.js'
const data = (f) => JSON.parse(readFileSync('data/' + f + '.json'))
const items = inventory({ ...data('quotes'), rules: data('rules') })
const solve = (options) => {
  const o = { ...initial, ...options }
  return choose(frontier(items, o), o.budget)
}
test('Chinese quantities, shorthand and thousands separators', () => {
  for (const [t, n] of [
    ['七千', 7000],
    ['一万五', 15000],
    ['两千五百块', 2500],
    ['预算六千五', 6500],
    ['7,500 元', 7500],
    ['1.5万', 15000],
    ['一万二千三百四十五元', 12345],
    ['8500玩游戏', 8500],
    ['预算 6.5k', 6500],
    ['预算八千五百', 8500],
  ])
    assert.equal(parseWish(t).budget, n, t)
})
test('explicit 2K and 4K budgets never alter screen resolution', () => {
  for (const n of [2, 4]) {
    const x = parseWish('预算 ' + n + 'K 办公')
    assert.equal(x.budget, n * 1000)
    assert.equal(x.res, undefined)
    assert.ok(!solve(x) || solve(x).cost <= n * 1000)
  }
  assert.equal(parseWish('预算 4K，2K 游戏').res, 1)
  assert.equal(parseWish('4K 剪辑').budget, undefined)
  assert.equal(parseWish('8千 4K 剪辑').res, 2)
  assert.equal(parseWish('预算 6000，最多花 7000').budget, undefined)
})
test('models and screen dimensions are never silently used as budgets', () => {
  for (const t of [
    'RTX 5070',
    '5060 Ti 16G',
    '显卡 4060',
    'DDR5 6000',
    '1080p 游戏',
    'i5-12400F',
    '电源 750W',
    '2K 游戏，144 帧',
  ])
    assert.equal(parseWish(t).budget, undefined, t)
})
test('negated options remain off and excluded CPU brand never appears', () => {
  const w = parseWish('预算4500 办公不玩游戏，不要白色，不需要Wi-Fi，不要光追，不含显示器')
  assert.equal(w.use, 1)
  for (const k of ['white', 'wifi', 'rt', 'monitor']) assert.equal(w[k], false, k)
  assert.equal(solve(w).parts.gpu, undefined)
  const r = solve(parseWish('不要 AMD，想用 N 卡，预算 12000'))
  assert.equal(r.parts.cpu.brand, 'Intel')
  assert.match(r.parts.gpu.chip, /^RTX/)
  assert.ok(!/false|true|[{}]/.test(describeNeeds(w).join()))
})
test('secondary use and game-specific priorities survive classification', () => {
  const w = parseWish('写代码，偶尔玩黑神话，已有显示器')
  assert.equal(w.workload, 'code')
  assert.equal(w.secondary, 0)
  assert.equal(w.monitor, false)
  const a = parseWish('预算 8000 三角洲'),
    b = parseWish('预算 8000 黑神话')
  assert.equal(a.workload, 'esports')
  assert.equal(b.workload, 'aaa')
  const r = solve(a)
  assert.notEqual(benefit(r.parts, { ...initial, ...a }).score, benefit(r.parts, { ...initial, ...b }).score)
  assert.ok(parseWish('我有一张 RTX 5060 显卡，预算6000').unsupported)
})
test('AI defaults to CUDA, allows explicit alternative', () => {
  const v = solve({ ...parseWish('预算 16000 本地AI 16G显存') })
  assert.ok(v.parts.gpu.chip.startsWith('RTX'))
  assert.ok(v.parts.gpu.vram >= 16)
  const a = solve({ use: 3, cuda: false, gpuBrand: 'RX', budget: 20000 })
  assert.ok(a.parts.gpu.chip.startsWith('RX'))
  assert.ok(conflicts(a.parts, { ...initial, use: 3 }).errors.some((e) => e.s.includes('CUDA')))
})
test('single modules trigger advisory and missing components have Chinese names', () => {
  const ram = items.find((x) => x.cat === 'ram' && x.verified && !x.kit)
  assert.ok(conflicts({ ram }).warnings.some((s) => s.includes('单条')))
  assert.ok(assess({}, initial).missing.includes('电源'))
})
test('order ID or timestamp never substitutes for a total price', () => {
  for (const t of [
    '报价单号 20261229',
    '报价 2026-12-29',
    '订单 20261229',
    '商家报价 单号20261229',
    '日期：2026/12/29',
  ])
    assert.equal(parseQuote(t).total, '', t)
  const q = parseQuote('商家报价 单号20261229\nCPU i5-12400F\n主板 华硕 B550M-K\n电源 750W\n总价 7999')
  assert.equal(q.total, 7999)
  assert.equal(q.items.length, 3)
  assert.equal(parseQuote(q.items.join('\n')).total, '')
  assert.equal(parseQuote('合计 ￥9,099.50 元').total, 9099.5)
  assert.ok(parseQuote('合计 5000\n总价 5200').problem)
  assert.equal(parseQuote('商家总价 199999').total, 199999)
  assert.equal(parseQuote('商家总价 500001').total, '')
})
test('quote input limits and checklist preserve relevant details only', () => {
  assert.throws(() => parseQuote('   '))
  assert.throws(() => parseQuote('型号\n'.repeat(51)))
  const q = parseQuote('订单号123456\n电源 750W\n总价 7000')
  const content = inquiry(q.items, ['核对品牌', '核对品牌'])
  assert.ok(content.includes('750W') && !content.includes('123456'))
  assert.equal(content.match(/核对品牌/g).length, 1)
})
test('ambiguous budget ranges stop, not silently read as 56000', () => {
  for (const q of ['五六千办公', '5k到7k玩三角洲', '预算7000-8500', '三千五到七千'])
    assert.ok(parseWish(q).unsupported, q)
  assert.equal(parseWish('预算 8000，i5-12400F').budget, 8000)
})
test('monitor ownership is different from buying a screen, preserves resolution', () => {
  for (const q of ['我有显示器了', '已有显示器', '显示器我有了', '自带屏幕', '有显示器了'])
    assert.equal(parseWish(q).monitor, false, q)
  assert.equal(parseWish('已有2K显示器').res, 1)
  assert.equal(parseWish('我还没有显示器').monitor, true)
})
test('GPU brand and negative AMD preferences do not contaminate CPU choice', () => {
  const v = parseWish('预算8000，显卡要AMD，CPU要Intel')
  assert.equal(v.gpuBrand, 'RX')
  assert.equal(v.platform, 'Intel')
  const x = parseWish('预算6000，不要AMD显卡，打瓦')
  assert.equal(x.gpuBrand, 'RTX')
  assert.equal(x.ban, undefined)
  assert.equal(x.workload, 'esports')
  assert.equal(parseWish('预算一万二，本地AI，24GB显存').vram, 24)
  assert.equal(parseWish('预算一万五，剪辑，64G，2T').ram, 64)
})

import { unhandled } from '../src/needs.js'
test('中文否定、无要求和未指定分别保留，分句之间互不影响', () => {
  for (const v of ['没有', '不要', '不需要', '无需', '不考虑', '不想要', '不用', '不要求']) {
    for (const [k, n] of [
      ['rt', '光追'],
      ['wifi', 'Wi-Fi'],
      ['monitor', '显示器'],
    ]) {
      const q = '预算8000元，2K游戏，' + v + n + '需求'
      const w = parseWish(q)
      assert.equal(w[k], false, q)
      assert.equal(w.budget, 8000)
      assert.equal(w.use, 0)
      assert.equal(w.res, 1)
    }
  }
  assert.equal(parseWish('预算七千，游戏').wifi, undefined)
  const mixed = parseWish('不要光追和无线，但需要显示器')
  assert.deepEqual([mixed.rt, mixed.wifi, mixed.monitor], [false, false, true])
  assert.equal(parseWish('不要光追游戏').use, 0)
  assert.equal(parseWish('光追不用，WiFi要').rt, false)
  assert.equal(parseWish('我还没有显示器').monitor, true)
  assert.equal(parseWish('不要显卡').integrated, true)
})
test('双重否定和相反需求停下澄清，防止猜测硬件选项', () => {
  for (const q of [
    '不是不需要光追',
    '不需要WiFi，但要WiFi',
    '不能没有无线',
    '光追不是不需要',
    '显示器要不要',
    '不确定是否要光追',
  ])
    assert.match(parseWish(q).unsupported, /请明确/, q)
})
test('区分外观偏好和可执行条件，不把显卡编号当预算', () => {
  assert.deepEqual(unhandled('预算8000元，2K游戏，RGB灯效，要好看一点'), ['RGB灯效', '要好看一点'])
  assert.deepEqual(unhandled('预算8000，打游戏，要个白色海景房，32GB内存，没有光追需求'), [])
  assert.deepEqual(unhandled('预算8000，无光追要求，但要wifi'), [])
  assert.ok(unhandled('预算8000，游戏，要便携').includes('要便携'))
  assert.equal(parseWish('预算8000，RTX5060，不需要WiFi').budget, 8000)
})
test('不完整报价不推定显卡缺失，已确认的插槽冲突仍报错', () => {
  const cpu = items.find((x) => x.verified && x.cat === 'cpu' && !x.igpu)
  const mb = items.find((x) => x.verified && x.cat === 'mb' && x.socket !== cpu.socket)
  assert.ok(conflicts({ cpu }, initial).errors.some((x) => x.keys.includes('gpu')))
  const report = assess({ cpu }, initial, 0, {}, null, true)
  assert.equal(report.complete, false)
  assert.deepEqual(report.errors, [])
  assert.ok(assess({ cpu, mb }, initial, 0, {}, null, true).errors.some((x) => x.keys.includes('mb')))
})

test('一行报价中的品类、型号与规格保持在一起', () => {
  const q = parseQuote(
    'CPU i5-13400F 主板 B760M 显卡 RTX 5060 Ti 16G 内存 32G DDR5 固态 1T SSD 电源 650W 总价 7,599'
  )
  assert.deepEqual(q.items, [
    'CPU i5-13400F',
    '主板 B760M',
    '显卡 RTX 5060 Ti 16G',
    '内存 32G DDR5',
    '固态 1T SSD',
    '电源 650W',
  ])
  assert.equal(q.total, 7599)
  assert.equal(parseQuote('i5 12400F B760M RTX 5060 1T SSD 650W 报价 5999').items.length, 5)
})
