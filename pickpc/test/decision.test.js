import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { pricePlot } from '../../frontend/src/chartMath.ts'
import { createDemoSnapshot } from '../radar.mjs'
import * as d from '../src/decision.js'
import * as e from '../src/engine.js'
const data = (f) => JSON.parse(readFileSync('data/' + f + '.json'))
const items = e.inventory({ ...data('quotes'), rules: data('rules') })
test('sparse history uses calendar geometry and nearest observation', () => {
  const p = pricePlot(['04', '08', '16'].map((day, i) => ({ date: '2026-12-' + day, price: 125 + i })))
  assert.deepEqual(p.labels, [0, 1, 2])
  assert.equal(p.nearest(0.61), 1)
  assert.equal(p.nearest(0.74), 2)
  assert.ok(Math.abs(3 * p.points[1][0] - 1000) < 1e-6)
  assert.throws(() => pricePlot([{ date: 'unknown', price: 10 }]))
})
test('demo is fully reproducible and derived from team market module', () => {
  const a = createDemoSnapshot('2026-12-27')
  assert.equal(a.asOf, '2026-12-27')
  assert.equal(a.demo, true)
  assert.deepEqual(a, createDemoSnapshot('2026-12-27'))
  assert.equal(a.details[0].product.history.length, 90)
  assert.equal(a.details[0].channels.length, 4)
})
test('landmarks are nondominated, inside the budget and collapse duplicates', () => {
  const rows = [
    { cost: 2, u: 2 },
    { cost: 3, u: 9 },
    { cost: 5, u: 10 },
    { cost: 6, u: 100 },
  ]
  assert.deepEqual(
    d.landmarks(rows, 5).map((x) => x.cost),
    [2, 3, 5]
  )
  assert.deepEqual(d.landmarks(rows, 1), [])
  assert.equal(d.landmarks(rows, 2).length, 1)
})
test('an optional higher benchmark is feasible, not a random number or a fabricated upgrade', () => {
  const f = e.frontier(items, e.initial)
  const a = e.choose(f, 8000),
    b = e.choose(f, 10000)
  const better = d.opportunity(f.list, a.parts, b, 10000, e.initial)
  if (better) {
    assert.ok(better.cost <= 10000 && better.metric > d.metric(b.parts, e.initial))
    assert.equal(e.choose(f, better.cost, 2).cost, better.cost)
  }
  const demo = (cost, fps) => ({ cost, parts: { gpu: { fps: [0, fps, 0] } }, u: cost })
  const x = demo(5, 30),
    y = demo(8, 30),
    z = demo(9, 45)
  assert.equal(d.opportunity([x, y, z], x.parts, y, 8, e.initial), null)
  assert.equal(d.opportunity([x, y, z], x.parts, y, 10, e.initial).cost, 9)
})
test('backtest uses trailing calendar week and refuses stale coverage', () => {
  const start = Date.UTC(2026, 1, 1)
  const t = Array.from({ length: 36 }, (_, i) => [
    new Date(start + i * 86400000).toISOString().slice(0, 10),
    200 + i,
  ])
  const f = e.forecast(t)
  assert.equal(f.base, 7)
  assert.equal(f.point, 232)
  assert.equal(f.ok, false)
  const sparse = t.filter((v, i) => i < 29 || [29, 35].includes(i))
  assert.equal(e.forecast(sparse).ok, false)
  assert.equal(e.forecast(sparse).point, null)
  const missing = t.filter((v, i) => i !== 18)
  assert.ok(e.forecast(missing).near > 0)
})
