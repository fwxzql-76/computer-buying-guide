import { DatabaseSync } from 'node:sqlite'
import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { catalog } from './catalog.mjs'
import { channels, sampleQuotes } from './demo-source.mjs'

const DAY = 86_400_000
const historyDays = 90
const dateOf = day => new Date(day * DAY).toISOString().slice(0, 10)
const beijingDay = now => Math.floor((now.getTime() + 8 * 3600_000) / DAY)

function summarize(part, series) {
  const { id, name, category, brand, spec } = part
  const offers = series.map(({ channel, history }) => ({
    channel, condition: channel === '闲鱼' ? 'used' : 'new', price: history.at(-1).price,
  }))
  const fresh = series.filter(({ channel }) => channel !== '闲鱼')
  const history = fresh[0].history.map(({ date }, i) =>
    ({ date, price: Math.min(...fresh.map(s => s.history[i].price)) }))
  const price = history.at(-1).price
  const change7d = Number(((price / history.at(-8).price - 1) * 100).toFixed(1))
  return { id, name, category, brand, spec, price, change7d, offers, history }
}

// Least-squares slope over the past 14 days, anchored at today's low.
// Bound the extrapolation so a single promotion cannot dominate the week.
export function forecast(history) {
  const tail = history.slice(-14)
  const meanX = (tail.length - 1) / 2
  const { price, date } = tail.at(-1)
  const numerator = tail.reduce((sum, p, i) => sum + (i - meanX) * p.price, 0)
  const denominator = tail.reduce((sum, _, i) => sum + (i - meanX) ** 2, 0)
  const slope = Math.max(-0.008 * price, Math.min(0.008 * price, numerator / denominator))
  return Array.from({ length: 7 }, (_, i) => ({
    date: dateOf(Date.parse(date) / DAY + i + 1),
    price: Math.round(price + slope * (i + 1)),
  }))
}

function demoEvents(product) {
  const { history, offers, price } = product
  const newOffers = offers.filter(o => o.condition === 'new')
  const spread = Math.max(...newOffers.map(o => o.price)) - price
  return [
    { date: history.at(-1).date, title: '渠道比价更新',
      summary: `模拟报价中，全新渠道最高价与最低价相差 ${spread} 元。` },
    { date: history.at(-5).date, title: '限时促销（模拟）',
      summary: '示例电商平台发放品类券，部分型号参与，优惠结束后价格可能回升。' },
    { date: history.at(-13).date, title: '到货动态（模拟）',
      summary: '示例经销商公布新一批到货计划，库存变化可能影响渠道报价。' },
  ]
}

export function openMarket(path = ':memory:', now = () => new Date()) {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true })
  const db = new DatabaseSync(path)
  db.exec(`
    PRAGMA busy_timeout = 5000;
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS demo_metadata (
      key TEXT PRIMARY KEY, number INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS demo_quotes (
      sku TEXT NOT NULL, day INTEGER NOT NULL, channel TEXT NOT NULL,
      price INTEGER NOT NULL CHECK(price > 0),
      PRIMARY KEY (sku, day, channel)
    );
  `)
  db.prepare("INSERT OR IGNORE INTO demo_metadata VALUES ('origin', ?)").run(beijingDay(now()))
  const origin = db.prepare("SELECT number FROM demo_metadata WHERE key = 'origin'").get().number
  const insert = db.prepare('INSERT OR IGNORE INTO demo_quotes VALUES (?, ?, ?, ?)')
  const query = db.prepare(`
    SELECT day, channel, price FROM demo_quotes
    WHERE sku = ? AND day BETWEEN ? AND ? ORDER BY day
  `)

  let cached = null
  function refresh() {
    const today = beijingDay(now())
    const asOf = dateOf(today)
    if (cached?.market.asOf === asOf) return cached.market
    const first = today - historyDays + 1
    const details = new Map()
    db.exec('BEGIN IMMEDIATE')
    try {
      const products = catalog.map(part => {
        const existing = query.all(part.id, first, today)
        const complete = existing.length === channels.length * historyDays
        if (!complete) {
          for (let day = first; day <= today; day++) {
            for (const { channel, price } of sampleQuotes(part, day - origin)) {
              insert.run(part.id, day, channel, price)
            }
          }
        }
        const rows = complete ? existing : query.all(part.id, first, today)
        const series = channels.map(channel => ({
          channel, history: rows.filter(row => row.channel === channel)
            .map(row => ({ date: dateOf(row.day), price: row.price })),
        }))
        const product = summarize(part, series)
        details.set(part.id, {
          demo: true, product, channels: series, forecast: forecast(product.history),
          events: demoEvents(product),
        })
        return product
      })
      db.exec('COMMIT')
      cached = { market: { asOf, demo: true, products }, details }
      return cached.market
    } catch (error) {
      db.exec('ROLLBACK')
      throw error
    }
  }

  return {
    refresh,
    detail(id) {
      refresh()
      return cached.details.get(id)
    },
    close() { db.close() },
  }
}
