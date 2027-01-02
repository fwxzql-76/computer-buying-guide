import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {
  initial,
  choose,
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
  assert.ok(rankNotebooks(f).ok[0].paid > 15000)
  assert.equal(readNotebook('预算八千，游戏本').job, 2)
  assert.ok(readNotebook('预算20000到25000，办公本').error)
})
test('笔记本筛选、预算边界、个人价与空状态', () => {
  assert.equal(new Set(notebooks.map((x) => x.id)).size, notebooks.length)
  for (const x of notebooks) {
    assert.ok(x.url.startsWith('https://') && x.price > 0 && x.size && x.cpu && x.ram && x.disk)
  }
  const f = { ...notebookDefaults, job: 2, budget: 50000, gpu: '5090' }
  assert.equal(rankNotebooks(f).ok.length, 0)
  f.allowEdu = true
  const top = rankNotebooks(f).ok[0]
  assert.ok(top.gpu.includes('5090') && top.gpu.includes('24GB'))
  f.budget = top.price - 1
  assert.equal(rankNotebooks(f).above.id, top.id)
  assert.equal(rankNotebooks(f, { [top.id]: f.budget }).ok[0].paid, f.budget)
  assert.equal(top.price, 49999)
  const a = rankNotebooks({ ...notebookDefaults, budget: 25000, weight: 1.6, os: 'Windows' }).ok
  assert.ok(a.length > 0 && a.every((x) => x.os === 'Windows' && x.kg <= 1.6 && x.specs))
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
