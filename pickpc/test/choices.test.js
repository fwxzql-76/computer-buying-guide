import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {
  initial,
  choose,
  shellUpgrade,
  frontier,
  inventory,
  conflicts,
  cost,
  parseWish,
  psNeed,
  rawURL,
} from '../src/engine.js'
import { referenceCard, FE_ID, FE, feSource } from '../src/flagship.js'
import {
  readNotebook,
  portableRequest,
  rankNotebooks,
  quoteBook,
  findBook,
  brands,
  notebookDefaults,
  notebooks,
} from '../src/notebooks.js'
import { appearanceOf } from '../src/appearance.js'
import { readBackup } from '../src/backup.js'
import { MAX_BUDGET } from '../src/budget.js'
const read = (k) => JSON.parse(fs.readFileSync('data/' + k + '.json', 'utf8'))
const items = inventory({ ...read('quotes'), history: read('history'), rules: read('rules') })
test('办公本、办公主机和游戏本走各自流程', () => {
  for (const q of ['办公本', '轻薄本', '游戏本', '笔记本电脑', 'MacBook']) assert.ok(portableRequest(q))
  for (const q of ['办公', '办公主机', '不要笔记本', '预算 25000 配台式机']) assert.ok(!portableRequest(q))
  const f = readNotebook('我预算25000配办公本')
  assert.equal(f.budget, 25000)
  assert.equal(f.job, 0)
  const office = rankNotebooks(f).ok[0]
  assert.ok(office.paid <= f.budget && office.ram >= 48 && office.disk >= 1024)
  assert.notEqual(office.id, rankNotebooks({ ...f, budget: 8000 }).ok[0].id)
  const closest = rankNotebooks({ ...f, sort: 'near' }).ok[0]
  assert.ok(closest.paid >= 24000 && closest.paid <= f.budget)
  assert.equal(readNotebook('预算八千，游戏本').job, 2)
  assert.ok(readNotebook('预算20000到25000，办公本').error)
})
test('笔记本筛选、预算边界、个人价与空状态', () => {
  assert.equal(new Set(notebooks.map((x) => x.id)).size, notebooks.length)
  assert.ok(notebooks.length > 600 && brands.length >= 28)
  for (const x of notebooks) {
    assert.ok(x.url.startsWith('https://') && x.size && x.cpu && x.ram && x.disk)
    if (x.snapshot) assert.equal(x.snapshot.id, x.id)
  }
  const f = { ...notebookDefaults, job: 2, budget: 50000, gpu: '5090', sort: 'price' }
  const top = rankNotebooks(f).ok[0]
  assert.ok(top.gpu.includes('5090') && top.gpu.includes('24GB') && top.selected)
  f.budget = top.paid - 1
  assert.equal(rankNotebooks(f).above.id, top.id)
  assert.equal(rankNotebooks(f, { [top.id]: f.budget }).ok[0].paid, f.budget)
  assert.equal(quoteBook(findBook('neo')).paid, null)
  assert.equal(quoteBook(findBook('neo'), { neo: 4200 }).paid, 4200)
  const a = rankNotebooks({ ...notebookDefaults, budget: 25000, weight: 1.6, os: 'Windows' }).ok
  assert.ok(a.length > 0 && a.every((x) => x.os === 'Windows' && x.kg <= 1.6 && x.specs))
})
test('同配置核价只在有效期内标新，撤价不回填，核价失败明确标记存档', () => {
  const x = notebooks.find((b) => b.snapshot?.offers[0]?.kind === 'dealer')
  const checked = '2027-01-01T00:00:00+08:00'
  const now = Date.parse(checked)
  const live = { [x.id]: { ...x.snapshot, checked } }
  assert.equal(quoteBook(x, {}, live, { now }).fresh, true)
  assert.equal(quoteBook(x, {}, live, { now: now + 900000 }).fresh, false)
  assert.equal(quoteBook(x, {}, live, { now: now - 1 }).fresh, false)
  assert.equal(quoteBook(x, {}, {}).fresh, false)
  assert.equal(quoteBook(x, {}, { [x.id]: { checked, offers: [] } }).paid, null)
  const fail = quoteBook(x, {}, { [x.id]: { checked, failed: true } }, { now })
  assert.ok(!fail.fresh && fail.paid > 0 && fail.basis.includes('失败'))
  const f = { ...notebookDefaults, budget: 500000 }
  assert.deepEqual(
    rankNotebooks(f, {}, live, { freshOnly: true, now }).ok.map((b) => b.id),
    [x.id]
  )
  assert.equal(rankNotebooks(f, { [x.id]: 2100 }, live, { freshOnly: true, now }).ok.length, 0)
})
test('平台卡需要主动选择，商家报价、未报价和个人价互不冒充', () => {
  const f = { ...notebookDefaults, budget: 500000 }
  const { ok, pending } = rankNotebooks(f)
  assert.ok(ok.length > 120 && ok.every((x) => ['dealer', 'direct'].includes(x.selected.kind) && x.paid > 0))
  assert.equal(ok.length + pending.length, notebooks.length)
  assert.ok(pending.every((x) => x.paid === null))
  const card = pending.find((x) => x.offers.length)
  assert.equal(quoteBook(card, {}, {}, { platform: true }).selected.kind, 'platform')
  assert.ok(rankNotebooks(f, { [card.id]: 5999 }).ok.some((b) => b.id === card.id && b.personal))
})
test('价位、型号与品牌筛选始终约束结果，换档后预算生效', () => {
  const f = { ...notebookDefaults }
  const ids = new Set()
  for (const [minPrice, budget] of [
    [0, 4000],
    [4000, 6000],
    [6000, 8000],
    [8000, 12000],
    [12000, 20000],
    [20000, 50000],
  ]) {
    const { ok } = rankNotebooks({ ...f, minPrice, budget })
    assert.ok(ok.length && ok.every((b) => b.paid >= minPrice && b.paid <= budget))
    ids.add(ok[0].id)
  }
  assert.equal(ids.size, 6)
  assert.equal(readNotebook('联想游戏本预算30000，RTX 5090').brand, '联想')
  assert.equal(rankNotebooks({ ...f, budget: 50000, search: 'DA14260_REG_01' }).ok[0].id, 'x14')
  const list = rankNotebooks({ ...f, budget: 50000, brand: '华硕', gpu: 'integrated' })
  assert.ok(
    [...list.ok, ...list.pending].every((b) => !/(RTX|GTX|MX|待核)/.test(b.gpu) && b.brand === '华硕')
  )
})
test('同配置多种颜色只计一次，指定货号不能借用其他颜色的价格', () => {
  const x = notebooks.find((x) => x.provider === 'mi' && x.snapshot.offers.length >= 2)
  const variant = x.snapshot.offers[1].variant
  const filters = { ...notebookDefaults, search: variant, budget: 50000 }
  const { ok } = rankNotebooks(filters)
  assert.equal(ok.length, 1)
  assert.equal(ok[0].selected.variant, variant)
  const missing = { [x.id]: { ...x.snapshot, offers: x.snapshot.offers.slice(0, 1) } }
  assert.equal(rankNotebooks(filters, {}, missing).ok.length, 0)
  assert.equal(rankNotebooks(filters, {}, missing).pending.length, 1)
  assert.equal(quoteBook(x, {}, { [x.id]: { failed: true, rejected: true, offers: [] } }).paid, null)
})
test('四个重点品牌均有官网在售记录，条件价不计入可推荐商家价', () => {
  const { ok, pending } = rankNotebooks({ ...notebookDefaults, budget: 500000 })
  for (const brand of ['小米', 'Redmi', '惠普', '荣耀', '机械革命']) {
    const direct = ok.filter((x) => x.brand === brand && x.selected.kind === 'direct')
    assert.ok(direct.length > 0, brand)
    for (const x of direct) assert.ok(x.variants[x.selected.variant] && x.selected.link === x.url)
  }
  assert.ok(pending.some((b) => b.conditional.length && !b.paid))
})
test('预算不能把 5090 当金额，桌面公版不能替代 D 版或移动版', () => {
  for (const text of ['5090', '预算50000，5090，4K游戏', '预算25万，我要RTX 5090 32G']) {
    const f = parseWish(text)
    assert.equal(f.modelGPU, FE)
    assert.equal(f.gpuMemory, 32)
  }
  for (const text of ['5090 D', 'RTX 5090D V2', '5090 24GB', 'RTX 5090 Laptop', '不需要5090'])
    assert.ok(parseWish(text).unsupported, text)
  assert.equal(parseWish('预算5090元，办公').modelGPU, undefined)
})
test('5090 未核价不作零元，填价或沿用时复查功耗与尺寸', () => {
  const o = { ...initial, modelGPU: FE, res: 2 }
  assert.equal(choose(frontier([...items, referenceCard()], o), 50000), null)
  const c = referenceCard(31111)
  assert.equal(rawURL(c), feSource)
  const f = frontier([...items, c], o)
  for (const v of f.list) {
    assert.equal(v.parts.gpu.id, FE_ID)
    assert.equal(v.cost, cost(v.parts))
    assert.ok(v.parts.psu.power >= psNeed(v.parts.cpu, c))
    assert.ok(v.parts.case.limit >= 304)
    assert.deepEqual(conflicts(v.parts, o).errors, [])
  }
  assert.ok(f.list.length > 0)
  assert.equal(choose(f, 30000), null)
  const owned = { gpu: FE_ID }
  const r = choose(frontier([...items, referenceCard()], o, owned, owned), 25000)
  assert.equal(r.cost, cost(r.parts, owned))
  assert.equal(r.parts.gpu.id, FE_ID)
  assert.ok(!frontier([...items, c], initial).list.some((v) => v.parts.gpu?.id === FE_ID))
})
test('四种用途预算变动有实际升级，锁件、最低容量和合计正确', () => {
  for (const use of [0, 1, 2, 3]) {
    const o = { ...initial, use }
    const f = frontier(items, o)
    const seen = new Set()
    for (const n of [5000, 8000, 10000, 15000, 20000, 25000, 50000, 150000, MAX_BUDGET]) {
      const v = choose(f, n)
      assert.ok(v && v.cost <= n)
      assert.equal(cost(v.parts), v.cost)
      assert.deepEqual(conflicts(v.parts, o).errors, [])
      seen.add(v.cost)
    }
    assert.ok(seen.size >= 5)
    const r = choose(f, 25000)
    if (use === 1) {
      assert.ok(r.cost > 10000 && r.parts.ram.capacity >= 64 && r.parts.ssd.gb >= 4000 && !r.parts.gpu)
    }
    const keep = { cpu: r.parts.cpu.id }
    const owned = choose(frontier(items, o, keep, keep), 50000)
    assert.equal(owned.parts.cpu.id, keep.cpu)
    assert.equal(owned.cost, cost(owned.parts, keep))
  }
})
test('旧备份兼容，外观和笔记本选择可恢复，损坏参数不进入预览', () => {
  const look = { ...appearanceOf(), color: 'light', glass: true, airflow: true, tint: '#abdced' }
  const pref = { ...initial, budget: 180000 }
  const src = {
    builds: [],
    favorites: [],
    alerts: {},
    custom: {},
    last: { pref, appearance: look },
    books: {
      favorites: ['neo', 'unknown'],
      compared: ['tb14', 'neo'],
      prices: { neo: 4200 },
      filters: { ...notebookDefaults, budget: 25000 },
    },
  }
  const desk = readBackup(JSON.stringify(src))
  assert.deepEqual(desk.last.appearance, look)
  assert.equal(desk.books.filters.budget, 25000)
  assert.deepEqual(desk.books.favorites, ['neo'])
  assert.deepEqual(desk.books.prices, { neo: 4200 })
  assert.deepEqual(appearanceOf({ color: 'pink', tint: 'unsafe' }), appearanceOf())
  delete src.books
  delete src.last.appearance
  assert.deepEqual(readBackup(JSON.stringify(src)).last.appearance, appearanceOf())
})

test('升级机箱和散热保留外观、散热约束、已有件和预算', () => {
  const opt = { ...initial, budget: 8000 }
  const f = frontier(items, opt)
  const current = choose(f, opt.budget)
  assert.ok(current)
  for (const [key, options] of [
    ['case', 'qualityCases'],
    ['cooler', 'qualityCoolers'],
  ]) {
    const locks = { [key]: current.parts[key].id }
    assert.equal(frontier(items, opt, locks)[options].length, 0)
    assert.equal(frontier(items, opt, locks, locks)[options].length, 0)
  }
  assert.equal(shellUpgrade(f, current, current.cost), null)
  const up = shellUpgrade(f, current, 12000)
  assert.ok(up && up.cost > current.cost && up.cost <= 12000)
  assert.equal(up.cost, cost(up.parts))
  assert.equal(conflicts(up.parts, opt).errors.length, 0)
  const preferred = frontier(items, { ...opt, white: true, glass: true, cooler: 'air' })
  assert.ok(preferred.qualityCases.every((x) => x.white && x.style === 'glass'))
  assert.ok(preferred.qualityCoolers.every((x) => !x.radiator))
})
test('笔记本关键词按已记录的机身重量筛选', () => {
  const f = readNotebook('预算一万，轻薄本')
  assert.equal(f.weight, 1.6)
  const ok = rankNotebooks({ ...notebookDefaults, search: '轻薄本', budget: 30000 }).ok
  assert.ok(ok.length > 0 && ok.every((x) => x.kg && x.kg <= 1.6))
})
