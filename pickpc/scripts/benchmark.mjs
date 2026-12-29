// Repeatable enumeration benchmark. Profile, display mode, style and optional extras vary independently.
import { readFileSync } from 'node:fs'
import { inventory, initial, frontier, cost, conflicts } from '../src/engine.js'
import assert from 'node:assert/strict'
const data = (f) => JSON.parse(readFileSync(new URL('../data/' + f + '.json', import.meta.url)))
const items = inventory({ ...data('quotes'), rules: data('rules') }).filter((x) => x.verified)
const times = []
let count = 0
for (let use = 0; use < 4; use++)
  for (let style = 0; style < 4; style++)
    for (let res = 0; res < 3; res++)
      for (let extra = 0; extra < 2; extra++) {
        const prefs = {
          ...initial,
          use,
          style,
          res,
          ...(extra
            ? { monitor: true, ram: 64, wifi: true, white: true, quiet: true, cooler: 'liquid' }
            : {}),
        }
        const start = performance.now()
        const f = frontier(items, prefs)
        times.push(performance.now() - start)
        for (const row of f.list) {
          assert.equal(cost(row.parts), row.cost)
          assert.deepEqual(conflicts(row.parts, prefs).errors, [])
          count++
        }
      }
times.sort((a, b) => a - b)
console.log(
  JSON.stringify({
    scenarios: times.length,
    checked: count,
    medianMs: +times[Math.floor(times.length * 0.5)].toFixed(2),
    p95Ms: +times[Math.floor(times.length * 0.95)].toFixed(2),
  })
)
