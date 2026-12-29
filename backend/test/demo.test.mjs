import test from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { randomUUID } from 'node:crypto'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { unlinkSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { catalog } from '../src/catalog.mjs'
import { forecast, openMarket } from '../src/market.mjs'
import { InputError, recommend } from '../src/build.mjs'
import { createApi } from '../src/server.mjs'

const firstDay = () => new Date('2026-02-28T15:59:59Z')
const fixture = openMarket(':memory:', firstDay)
const { products } = fixture.refresh()
fixture.close()
const config = { budget: 8000, usage: 'gaming', allowUsed: false }
const plan = options => recommend({ ...config, ...options }, products)

test('90-day histories use only new-condition daily lows, on all SKUs', t => {
  const db = openMarket(':memory:', firstDay)
  t.after(() => db.close())
  const { asOf, demo, products } = db.refresh()
  assert.equal(demo, true)
  assert.equal(asOf, '2026-02-28')
  assert.equal(products[0].id, 'rtx-5070')
  assert.ok(products[0].change7d < 0)
  assert.equal(new Set(products.map(p => p.id)).size, catalog.length)
  for (const p of products) {
    const detail = db.detail(p.id)
    assert.equal(detail.channels.length, 4)
    assert.deepEqual(detail.channels.map(s => s.channel), ['京东', '淘宝', '拼多多', '闲鱼'])
    assert.equal(p.history.length, 90)
    assert.equal(p.history.at(-1).date, asOf)
    assert.equal(p.history.at(-1).price, p.price)
    assert.equal(p.change7d, Number(((p.price / p.history.at(-8).price - 1) * 100).toFixed(1)))
    p.history.forEach(({ price, date }, i) => {
      if (i) assert.equal(Date.parse(date) - Date.parse(p.history[i - 1].date), 86_400_000)
      assert.equal(price, Math.min(...detail.channels.slice(0, 3).map(s => s.history[i].price)))
    })
    assert.ok(p.offers.find(o => o.condition === 'used').price < p.price)
    for (const offer of p.offers) {
      const history = detail.channels.find(s => s.channel === offer.channel).history
      assert.equal(history.length, 90)
      assert.equal(offer.price, history.at(-1).price)
    }
    assert.equal(detail.forecast.length, 7)
    assert.equal(detail.forecast[0].date, '2026-03-01')
    assert.equal(detail.forecast.at(-1).date, '2026-03-07')
  }
})

test('refresh persists exactly one quote per SKU, day and channel across Beijing midnight and restarts', t => {
  const path = join(tmpdir(), `pc-demo-${randomUUID()}.sqlite`)
  let date = firstDay()
  const db = openMarket(path, () => date)
  t.after(() => unlinkSync(path))
  const first = db.refresh()
  assert.equal(db.refresh(), first)
  date = new Date('2026-02-28T16:00:00Z')
  const next = db.refresh()
  assert.equal(next.asOf, '2026-03-01')
  assert.deepEqual(first.products[0].history.slice(1), next.products[0].history.slice(0, -1))
  db.close()
  const restarted = openMarket(path, () => date)
  assert.deepEqual(restarted.refresh(), next)
  restarted.close()
  const persisted = new DatabaseSync(path, { readOnly: true })
  assert.equal(persisted.prepare('SELECT count(*) AS n FROM demo_quotes').get().n, 91 * 4 * catalog.length)
  persisted.close()
})

test('forecast is anchored and its daily slope is capped at 0.8%', () => {
  const history = Array.from({ length: 14 }, (_, i) => ({
    price: i === 13 ? 1000 : 10000, date: `2026-01-${String(i + 1).padStart(2, '0')}`,
  }))
  assert.equal(forecast(history).at(-1).price, 944)
  assert.equal(forecast(history.map(row => ({ ...row, price: 2000 }))).at(-1).price, 2000)
})

test('every returned configuration matches the budget, catalog offers and platform rules', () => {
  for (const usage of ['office', 'gaming', 'creation', 'ai']) {
    for (const allowUsed of [false, true]) {
      for (const budget of [5000, 6500, 8000, 10000, 15000, 50000]) {
        const { items, total, watts } = plan({ usage, allowUsed, budget })
        assert.equal(total, items.reduce((sum, item) => sum + item.price, 0))
        assert.ok(total <= budget)
        const parts = {}
        for (const { id, price, channel } of items) {
          const p = catalog.find(part => part.id === id)
          const q = products.find(part => part.id === id).offers.find(o => o.channel === channel)
          assert.equal(q.price, price)
          if (q.condition === 'used') assert.ok(allowUsed && ['cpu', 'gpu'].includes(p.category))
          assert.ok(!parts[p.category])
          parts[p.category] = p
        }
        const { cpu, gpu, board, ram, cooler, psu, case: chassis } = parts
        assert.equal(cpu.socket, board.socket)
        assert.equal(board.memory, ram.memory)
        assert.ok(chassis.sizes.includes(board.size))
        assert.ok(cooler.height <= chassis.coolerLimit)
        assert.ok(cooler.capacity >= cpu.power)
        assert.ok((gpu?.length ?? 0) <= chassis.gpuLimit)
        assert.ok(gpu || cpu.integrated)
        assert.equal(psu.watts >= Math.max(watts * 1.25, gpu?.minPsu ?? 0), true)
        if (usage === 'office') assert.equal(gpu, undefined)
        if (usage === 'ai') assert.ok(gpu.brand === 'NVIDIA' && gpu.vram >= 12)
      }
    }
  }
})

test('recognized preferences filter the results and all-new overrides the used flag', () => {
  const selection = plan({ budget: 20000, allowUsed: true, notes: '全新 AMD 处理器，N卡，64GB 内存，4T SSD，静音' })
  assert.ok(selection.items.every(item => item.channel !== '闲鱼'))
  const ids = selection.items.map(item => item.id)
  assert.ok(ids.some(id => id.startsWith('r7-')))
  assert.ok(ids.some(id => id.startsWith('rtx-')))
  assert.ok(ids.includes('trident-64'))
  assert.ok(ids.includes('sn850x'))
  const used = plan({ allowUsed: true, notes: 'Intel 处理器、AMD 显卡、32G 内存' })
  assert.equal(used.items.filter(item => item.channel === '闲鱼').length, 2)
  assert.ok(used.items.some(item => item.id.startsWith('rx-')))
  assert.ok(used.items.some(item => item.id.startsWith('i5-')))
  assert.equal(plan({ notes: '核显' }).items.length, 7)
})

test('unsatisfiable requirements fail explicitly', () => {
  for (const options of [{ budget: 1000 }, { notes: '128G 内存' }, { notes: '核显 N卡' },
    { usage: 'ai', notes: 'A卡' }, { notes: '不要 AMD' }]) {
    assert.throws(() => plan(options), error => error instanceof InputError && error.status === 422)
  }
})

test('HTTP contract, malformed JSON, oversized body, CORS and validation', async t => {
  const db = openMarket(':memory:', firstDay)
  const api = createApi(db, 'https://demo.test')
  api.listen(0, '127.0.0.1')
  await once(api, 'listening')
  t.after(() => {
    api.close()
    db.close()
  })
  const base = `http://127.0.0.1:${api.address().port}/api`
  const post = (body, type = 'application/json') =>
    fetch(base + '/build', { method: 'POST', headers: { 'Content-Type': type }, body })
  const health = await fetch(base + '/health', { headers: { Origin: 'https://demo.test' } })
  assert.equal(health.headers.get('Access-Control-Allow-Origin'), 'https://demo.test')
  assert.equal((await health.json()).status, 'ok')
  const market = await fetch(base + '/market', { headers: { Origin: 'https://other.test' } })
  assert.equal(market.headers.get('Access-Control-Allow-Origin'), null)
  assert.deepEqual((await market.json()).products, products)
  const detail = await fetch(base + '/products/rtx-5070')
  assert.equal((await detail.json()).product.id, 'rtx-5070')
  assert.equal((await fetch(base + '/products/unknown')).status, 404)
  assert.equal((await post('{')).status, 400)
  assert.equal((await post('{}', 'text/plain')).status, 415)
  assert.equal((await post('x'.repeat(9000))).status, 413)
  for (const bad of [null, {}, { budget: 50001 }, { budget: 2000.5 }, { budget: '5000' },
    { usage: '__proto__' }, { usage: ['gaming'] }, { allowUsed: 1 }, { notes: 'a'.repeat(301) }]) {
    const response = await post(JSON.stringify(bad && Object.keys(bad).length ? { ...config, ...bad } : bad))
    assert.equal(response.status, 400)
    assert.ok((await response.json()).error)
  }
  assert.equal((await post(JSON.stringify({ ...config, budget: 1000 }))).status, 422)
  const response = await post(JSON.stringify(config))
  assert.equal(response.status, 200)
  assert.deepEqual(await response.json(), plan({}))
})
