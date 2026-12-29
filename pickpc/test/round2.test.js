import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { choose, frontier, initial, inventory, parseWish, assess, memoryPairs, cost } from '../src/engine.js'
import { planQuestion, evaluate, clarification } from '../src/agent.js'
import { yuan, budgetChanges } from '../src/needs.js'
import { validUnit, sumYuan, readTextFile, percent } from '../src/input.js'
import { retailQuery, effectivePrices } from '../src/offers.js'
import { readBackup } from '../src/backup.js'
import { comparison, possibleMatches } from '../src/device.js'

const read = (name) => JSON.parse(readFileSync('data/' + name + '.json', 'utf8'))
const raw = read('quotes'),
  rules = read('rules')
const catalog = inventory({ ...raw, rules }).filter((x) => x.verified)
const items = [...catalog, ...memoryPairs(catalog)]
const o = { ...initial, budget: 10000 }
const parts = choose(frontier(items, o), o.budget).parts
const ctx = { items, o, parts, history: read('history'), own: {}, locks: {} }

test('已有显示器后的购卡要求与复用显卡分开处理', () => {
  for (const q of ['已有显示器想买RTX5060', '已有2K显示器想要5060显卡', '我有一台4K屏幕，想要RTX 5060']) {
    const wish = parseWish(q)
    assert.equal(wish.modelGPU, 'RTX 5060', q)
    assert.equal(wish.monitor, false)
    assert.match(clarification(planQuestion(q), { q }).text, /预算/)
  }
  assert.equal(parseWish('已有2K显示器想要5060显卡').res, 1)
  for (const q of ['已有显卡想换CPU', '已有显示器和显卡', '我有RTX5070要换机箱', '复用一张5060'])
    assert.match(parseWish(q).unsupported, /已有配件/, q)
})
test('十开头、口语与多个金额不会混淆总预算和变化额', () => {
  for (const [t, n] of [
    ['十万', 100000],
    ['十二', 12],
    ['十五千', 15000],
    ['十', 10],
    ['一万三千五', 13500],
    ['一万零三十', 10030],
    ['一点五万', 15000],
  ])
    assert.equal(yuan(t), n, t)
  assert.equal(parseWish('预算十万').budget, 100000)
  assert.equal(planQuestion('预算八千再添两千块').changes.budget, 8000)
  assert.equal(planQuestion('预算八千再添两千块').delta, 2000)
  for (const verb of [
    '添',
    '补',
    '凑',
    '攒',
    '拔高',
    '拉高',
    '加',
    '增加',
    '缩',
    '压低',
    '扣',
    '砍',
    '砍掉',
    '减少',
    '省下',
    '降低',
  ]) {
    const q = '再' + verb + '两千块'
    const plan = planQuestion(q)
    assert.equal(plan.delta, /缩|压|扣|砍|减|省|降/.test(verb) ? -2000 : 2000, q)
    assert.equal(plan.changes.budget, undefined, q)
    assert.deepEqual(plan.calls, ['compare_budget'])
  }
  assert.match(planQuestion('先加2000再减1000').problem, /多个/)
  for (const q of [
    '加32G内存',
    '加2T硬盘',
    '补贴2000',
    '增加144Hz',
    '加到8000',
    '最多花7000',
    '再加一个显卡',
    '加750W电源',
  ])
    assert.deepEqual(budgetChanges(q), [], q)
  assert.equal(parseWish('预算加到8000').budget, 8000)
})
test('万元游戏清单升级处理器，保持其他配件，主指标严格提升', () => {
  const plan = planQuestion('帮我换一个更好的处理器')
  const answer = evaluate(plan, ctx)
  assert.equal(plan.direction, 'upgrade')
  const x = items.find((row) => row.id === answer.replaceId)
  assert.ok(x?.game > parts.cpu.game)
  assert.ok(cost({ ...parts, cpu: x }) <= o.budget)
  assert.match(answer.text, /游戏参考分/)
  assert.equal(evaluate(plan, { ...ctx, locks: { cpu: parts.cpu.id } }).replaceId, null)
  assert.equal(evaluate(plan, { ...ctx, own: { cpu: parts.cpu.id } }).replaceId, null)
})
test('无更好候选或超预算时，不提供可应用的降级或高价方案', () => {
  for (const q of ['处理器升级', '升级显卡', '换成更大的内存', '固态升级']) {
    const plan = planQuestion(q)
    const answer = evaluate(plan, { ...ctx, items: Object.values(parts) })
    assert.equal(answer.replaceId, null)
    assert.match(answer.text, /没有能证明升级/)
  }
  const result = evaluate(planQuestion('升级显卡'), { ...ctx, o: { ...o, budget: 500 } })
  assert.equal(result.replaceId, null)
  assert.match(result.text, /超过预算|没有能证明升级/)
})
test('平替保留至少九成主指标，省钱方向可降档但要说清楚', () => {
  const same = evaluate(planQuestion('处理器有没有便宜平替'), ctx)
  const cheaper = evaluate(planQuestion('处理器换一个便宜的'), ctx)
  if (same.replaceId) {
    const x = items.find((row) => row.id === same.replaceId)
    assert.ok(x.price < parts.cpu.price && x.game >= parts.cpu.game * 0.9)
  } else assert.match(same.text, /没有/)
  const x = items.find((row) => row.id === cheaper.replaceId)
  assert.ok(x.price < parts.cpu.price)
  if (x.game < parts.cpu.game) assert.match(cheaper.text, /下降/)
})
test('专业卡推理按存储、主板与多线程打分，不虚构游戏成绩', () => {
  const ai = { ...o, use: 3, budget: 40000, proGPU: true, vram: 24 }
  const c = choose(frontier(items, ai), ai.budget).parts
  assert.ok(c.gpu.workstation)
  const row = assess(c, ai).rows.find((x) => x.label === '搭配均衡')
  assert.ok(row.value > 0)
  assert.match(row.why, /多线程/)
  assert.equal(assess(c, { ...ai, use: 0 }).rows.find((x) => x.label === '搭配均衡').value, null)
})
test('主板同系列缩写只在品牌及关键后缀相同时归并', () => {
  const item = { cat: 'mb', name: '华硕 PRIME H610M-K D4' }
  const board = catalog.find((x) => x.id === 'mb-815ac99da5')
  assert.equal(possibleMatches(item, items)[0]?.id, board.id)
  assert.equal(possibleMatches({ ...item, name: 'ASUS PRIME H610M-K DDR4' }, [board])[0]?.id, board.id)
  for (const name of [
    '微星 H610M-K D4',
    '华硕 PRIME H610M-K D5',
    '华硕 H610M-K WIFI D4',
    '华硕 H610M-K D4 II',
  ])
    assert.equal(possibleMatches({ ...item, name }, [board]).length, 0, name)
  const cpu = { cat: 'cpu', name: 'Intel Core i5-12400F' }
  const get = (code) => catalog.find((x) => x.code === code)
  assert.match(comparison(cpu, get('i5-13400F')), /型号不同/)
  assert.match(comparison(cpu, get('i5-12400')), /后缀/)
  assert.match(comparison(cpu, get('i5-12400F')), /相符/)
})
test('TXT 和 CSV 共用中文编码识别，二进制拒绝导入', async () => {
  for (const payload of [
    '主板',
    new Uint8Array([0xd6, 0xf7, 0xb0, 0xe5]),
    new Uint8Array([0xff, 0xfe, 0x3b, 0x4e, 0x7f, 0x67]),
  ])
    assert.equal(await readTextFile(new Blob([payload])), '主板')
  await assert.rejects(readTextFile(new Blob([new Uint8Array([0, 1, 0])])))
})
test('购物关键词去重，不把两条合计的标签当成单条型号', () => {
  assert.equal(retailQuery({ brand: '华硕', name: '华硕 B760M' }), '华硕 B760M')
  assert.equal(retailQuery({ brand: 'Intel', name: 'i5-14600KF' }), 'Intel i5-14600KF')
  for (const pair of memoryPairs(catalog)) assert.doesNotMatch(retailQuery(pair), /× 2 条|64 GB/)
})
test('分位精度、临界单价以及恢复备份采用同一范围', () => {
  assert.equal(sumYuan([0.1, 0.2]), 0.3)
  const restore = (price) =>
    readBackup(JSON.stringify({ builds: [], favorites: [], alerts: {}, custom: { 'cpu-e8af': price } }))
  for (const n of [-1, 0, 0.001, 1000000, 9000000, NaN, Infinity]) {
    assert.equal(validUnit(n), false)
    assert.throws(() => restore(n))
  }
  assert.equal(restore(999999.99).custom['cpu-e8af'], 999999.99)
  assert.equal(effectivePrices({ custom: { x: 1000000 } }).x, undefined)
  assert.equal(percent(500, -1000, 500), '100%')
  assert.equal(percent(1000, -1000, 500), '100%')
  assert.equal(percent(1000, 0, 2000), '50%')
})
test('含拆字备注与异常跳价型号保留可查，禁止默认推荐', () => {
  const used = catalog.filter((x) => x.note === '拆')
  assert.ok(used.length && used.every((x) => x.used))
  assert.ok(Object.values(parts).every((x) => !x.used))
  const row = raw.items.find((x) => x.id === parts.cpu.id)
  const [odd] = inventory({ items: [{ ...row, price: 1 }], rules })
  assert.ok(odd.jump)
  assert.equal(odd.auto, false)
  assert.equal(odd.price, 1)
})
