import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  referenceRows,
  priceLedger,
  ledgerText,
  quoteRequest,
  asOf,
  validReference,
} from '../src/evidence.js'
import { budgetHistory, oneSwap, targetFor, alternativePlan } from '../src/stress.js'
import {
  initial,
  inventory,
  choose,
  frontier,
  unionHistory,
  historyFor,
  memoryPairs,
  cost,
  conflicts,
} from '../src/engine.js'
const read = (name) => JSON.parse(readFileSync('data/' + name + '.json', 'utf8'))
const doc = read('quotes'),
  rules = read('rules'),
  history = read('history'),
  refs = read('crosscheck').rows
const all = inventory({ ...doc, rules })
const active = all.filter((x) => x.verified)
const items = [...active, ...memoryPairs(active)]
const day = doc.date
function setup(budget = 8000, reserve = 200) {
  const prefs = { ...initial, budget }
  const grid = frontier(items, prefs)
  const pc = choose(grid, budget)
  return {
    parts: pc.parts,
    prefs,
    frontier: grid,
    items,
    history,
    asOf: day,
    budget,
    reserve,
    own: {},
    locks: {},
  }
}
test('日报使用北京时间，即使浏览器在另一个时区也不把旧数据当成今天', () => {
  assert.equal(asOf('2026-12-29', new Date('2026-12-29T15:59:59Z')), '当日快照')
  assert.equal(asOf('2026-12-29', new Date('2026-12-29T16:00:00Z')), '前一日报价')
  assert.equal(asOf('2026-12-29', new Date('2027-01-01T15:59:59Z')), '距报价 3 天')
  assert.equal(asOf('2026-02-30'), '日期待核')
})
test('零售对照按主库编号和原名绑定，散片盒装保留各自来源', () => {
  const x = items.find((v) => v.code === 'i5-14600KF')
  const rows = referenceRows(x, refs)
  assert.deepEqual(new Set(rows.map((r) => r.pack)), new Set(['散片', '原盒']))
  assert.notEqual(rows[0].price, rows[1].price)
  assert.ok(rows.every((r) => r.detail.startsWith('https://jinyingpc.com/')))
  assert.equal(referenceRows({ ...x, sourceName: '另一个后缀' }, refs).length, 0)
  assert.equal(validReference(rows[0], null), false)
  assert.equal(validReference(rows[0], { ...x, name: '另一个后缀', sourceName: undefined }), false)
  const byid = new Map(all.map((x) => [x.id, x]))
  for (const r of refs) {
    if (r.kind === 'review') {
      assert.equal(r.price, undefined)
      assert.equal(byid.get(r.id).auto, false)
    } else if (r.kind === 'example') assert.equal(r.id, undefined)
    else assert.ok(validReference(r, byid.get(r.id)))
  }
})
test('核价单不合并第二份价格，持有件扣款，询价文本不带预算、店铺与历史报价', () => {
  const { parts } = setup()
  const mine = { gpu: parts.gpu.id }
  const mixed = { ...parts, cpu: { ...parts.cpu, price: 1999.22, custom: true } }
  const ledger = priceLedger(mixed, mine, history, refs, {})
  assert.equal(ledger.subtotal, cost(mixed, mine))
  assert.equal(ledger.baseline, cost(parts, mine))
  assert.equal(ledger.manual.length, 1)
  assert.equal(ledger.lines.length - ledger.purchases.length, 1)
  assert.equal(ledger.subtotal, priceLedger(mixed, mine, history, [], {}).subtotal)
  assert.ok(ledgerText(ledger, doc).includes(parts.cpu.id))
  assert.doesNotMatch(quoteRequest(ledger), /¥|预算|1999\.22|https:|^2\. 显卡/m)
  assert.ok(!quoteRequest(ledger).includes(parts.gpu.name))
})
test('已有配件分摊、手填单价和缺货不会生成虚假的渠道总额', () => {
  const { parts } = setup()
  const missing = { ...parts.gpu, channel: 0, price: 0, ask: '缺货' }
  const incomplete = priceLedger({ ...parts, gpu: missing }, {}, history, refs, {})
  assert.equal(incomplete.baseline, null)
  assert.equal(incomplete.missing.length, 1)
  assert.match(ledgerText(incomplete, doc), /已知小计/)
  const custom = priceLedger(
    { ...parts, gpu: { ...missing, price: 1020.12, custom: true } },
    {},
    history,
    refs,
    {}
  )
  assert.equal(custom.baseline, null)
  assert.equal(custom.missing.length, 0)
  assert.equal(custom.diff, null)
})
test('组合内存只翻倍一次，历史和询价单中的数量一致，分位相加精确', () => {
  const x = items.find((x) => x.quantity === 2)
  const history = { [x.sourceId]: [[day, x.channel / 2]] }
  const ram = { ram: x }
  const info = budgetHistory({ parts: ram, history, asOf: day, budget: 20000 })
  assert.equal(info.current.total, x.channel)
  const ledger = priceLedger(ram, {}, { [x.id]: historyFor(x.id, history) }, refs, {})
  assert.equal(ledger.lines[0].id, x.sourceId)
  assert.equal(ledger.lines[0].raw, x.channel)
  assert.match(quoteRequest(ledger), /× 2$/m)
  assert.doesNotMatch(quoteRequest(ledger), /64 GB/)
  assert.deepEqual(unionHistory(['a', 'b'], { a: [[day, 1.01]], b: [[day, 2.22]] }), [[day, 3.23]])
})
test('超预算只数所有待购件同日有价的日期，任意缺天不能填补', () => {
  const ctx = setup()
  const t = budgetHistory(ctx)
  const expected = unionHistory(
    Object.values(ctx.parts).map((x) => x.id),
    history
  )
  assert.deepEqual(
    t.samples.map((r) => [r.day, r.total]),
    expected
  )
  assert.equal(t.over, expected.filter(([, n]) => n > ctx.budget - ctx.reserve).length)
  assert.equal(t.peak.total, Math.max(...expected.map((x) => x[1])))
  assert.equal(t.current.total, cost(ctx.parts))
  assert.equal(
    t.changes.reduce((n, x) => n + Math.round(x.delta * 100), 0),
    Math.round((t.peak.total - t.current.total) * 100)
  )
  const id = ctx.parts.gpu.id
  const sparse = {
    ...history,
    [id]: [
      [t.peak.day, 120],
      [day, ctx.parts.gpu.channel],
    ],
  }
  const result = budgetHistory({ ...ctx, history: sparse })
  assert.ok(!result.enough)
  assert.equal(targetFor(result, id), null)
  assert.equal(oneSwap(result, ctx), null)
  const conflicting = { ...sparse, [id]: [...sparse[id], [day, 2]] }
  assert.ok(budgetHistory({ ...ctx, history: conflicting }).problem)
})
test('复用和个人价不污染历史，缺价、超额预留、重复日与伪造未来值被挡住', () => {
  const ctx = setup()
  const cpu = ctx.parts.cpu
  const test1 = budgetHistory({ ...ctx, own: { cpu: cpu.id } })
  assert.equal(test1.current.total, cost(ctx.parts) - cpu.channel)
  const test2 = budgetHistory({
    ...ctx,
    parts: { ...ctx.parts, cpu: { ...cpu, price: 25.23, custom: true } },
  })
  assert.ok(test2.hasPersonal)
  assert.equal(test2.current.total, cost(ctx.parts))
  assert.equal(targetFor(test2, cpu.id), null)
  assert.equal(oneSwap(test2, ctx), null)
  for (const reserve of [ctx.budget, -20, 0.001, NaN, ''])
    assert.ok(budgetHistory({ ...ctx, reserve }).problem)
  assert.ok(budgetHistory({ ...ctx, parts: {} }).problem)
  assert.ok(budgetHistory({ ...ctx, parts: { cpu: { ...cpu, ask: '缺货' } } }).problem)
  const poisoned = {
    ...history,
    [cpu.id]: [...history[cpu.id], ['2999-01-01', 22222], ['1980-01-01', 66666]],
  }
  assert.equal(budgetHistory({ ...ctx, history: poisoned }).samples.length, budgetHistory(ctx).samples.length)
})
test('倒推目标价必须覆盖其余零件同日合计的最高值，加一分就至少超出一天', () => {
  const ctx = setup(),
    t = budgetHistory(ctx)
  for (const [i, x] of t.rows.entries()) {
    const target = targetFor(t, x.id)
    const balances = t.totals.map(
      (r) => Math.round(t.limit * 100) - (r.fen - t.maps[i].get(r.day)) - Math.round(target.safe * 100)
    )
    assert.equal(Math.min(...balances), 0)
    assert.equal(target.safe, target.now - (target.others - (t.current.total - x.channel)))
  }
  assert.equal(targetFor(t, 'unknown'), null)
})
test('同日重算的换件建议不能回避高价日，也不能覆盖锁定与复用', () => {
  const ctx = setup(),
    before = JSON.stringify(ctx.parts),
    t = budgetHistory(ctx)
  assert.ok(t.enough && t.over > 0)
  const candidate = oneSwap(t, ctx)
  assert.ok(candidate && candidate.over < t.over && candidate.current.margin >= 0)
  assert.deepEqual(
    candidate.samples.map((d) => d.day),
    t.days
  )
  const k = candidate.to.cat
  const changed = { ...ctx.parts, [k]: candidate.to }
  assert.equal(candidate.current.total, cost(changed))
  assert.equal(conflicts(changed, ctx.prefs).errors.length, 0)
  assert.equal(oneSwap(t, { ...ctx, items: [candidate.to], locks: { [k]: candidate.from.id } }), null)
  assert.equal(oneSwap(t, { ...ctx, items: [candidate.to], own: { [k]: candidate.from.id } }), null)
  const thin = { ...history, [candidate.to.id]: history[candidate.to.id].filter(([d]) => t.peak.day !== d) }
  assert.equal(oneSwap(t, { ...ctx, items: [candidate.to], history: thin }), null)
  assert.equal(JSON.stringify(ctx.parts), before)
})
test('跨多件备选保留所有日期和用户锁定要求，预算充足不诱导换件', () => {
  const ok = setup(8000, 0),
    t = budgetHistory(ok)
  assert.equal(t.over, 0)
  assert.equal(oneSwap(t, ok), null)
  assert.equal(alternativePlan(t, ok), null)
  const ctx = setup(10000, 500),
    stress = budgetHistory(ctx)
  const a = alternativePlan(stress, ctx)
  assert.ok(a && a.over < stress.over && a.after.score >= a.before.score * 0.9)
  assert.deepEqual(
    a.samples.map((x) => x.day),
    stress.days
  )
  assert.equal(a.current.total, cost(a.pc))
  const locks = Object.fromEntries(Object.entries(ctx.parts).map(([k, x]) => [k, x.id]))
  assert.equal(alternativePlan(stress, { ...ctx, locks }), null)
})
test('名称末尾拆字和工包不混入普通零售，缺货记录不能当免费商品', () => {
  const stripped = all.filter((x) => /野兽.*拆$/.test(x.name))
  assert.ok(stripped.length && stripped.every((x) => x.used))
  const oem = all.filter((x) => /工包/.test(x.name))
  assert.ok(oem.length && oem.every((x) => x.bulk && x.auto === false))
  const unavailable = all.filter((x) => x.ask)
  assert.ok(unavailable.every((x) => x.price === 0))
  for (const x of unavailable) {
    const ledger = priceLedger({ [x.cat]: x }, {}, history, refs, {})
    assert.equal(ledger.missing.length, 1)
    assert.equal(ledger.lines[0].selected, null)
  }
})
test('来源上次字段与有日期的历史价不同，涨跌只引用后者', async () => {
  const { baselineReview, datedChange } = await import('../src/engine.js')
  const snap = inventory({ ...doc, rules, history }, { 'cpu-50a2249f8f': 780.25 })
  const report = baselineReview(snap)
  const mismatch = snap.find((x) => x.id === 'cpu-50a2249f8f')
  const local = history[mismatch.id].at(-2)
  assert.equal(mismatch.dated.price, local[1])
  assert.equal(mismatch.dated.day, local[0])
  assert.equal(mismatch.dated.delta, mismatch.channel - local[1])
  assert.equal(mismatch.price, 780.25)
  if (doc.date === '2026-12-29') {
    assert.equal(mismatch.prev, 666)
    assert.equal(mismatch.dated.delta, -12)
    assert.equal(report.compared, 301)
    assert.equal(report.different, 29)
    assert.equal(report.direction, 20)
  }
  assert.equal(datedChange({ price: 88, prev: 67 }, day, [[day, 88]]), null)
  assert.equal(
    datedChange({ price: 88, prev: 67 }, day, [
      ['2025-01-01', 78],
      [day, 90],
    ]),
    null
  )
  assert.equal(
    datedChange({ price: 0, ask: '缺货' }, day, [
      ['2025-01-01', 88],
      [day, 0],
    ]),
    null
  )
  assert.ok(!JSON.stringify(report).includes('780.25'))
})
test('虚拟双条内存的涨跌也按数量换算，不混入个人金额', () => {
  const pair = memoryPairs(inventory({ ...doc, rules, history })).find((x) => x.dated)
  assert.ok(pair)
  const last = history[pair.sourceId].at(-2)
  assert.equal(pair.dated.day, last[0])
  assert.equal(pair.dated.price, last[1] * 2)
  assert.equal(pair.dated.delta, pair.channel - last[1] * 2)
})
