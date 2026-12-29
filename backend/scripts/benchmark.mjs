// Only a new temporary database inside the workspace .cache is used.
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, readFileSync, rmdirSync, statSync, unlinkSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { fileURLToPath } from 'node:url'

const schema = readFileSync(new URL('../../docs/real-prices.sql', import.meta.url), 'utf8')
const skuCount = 1000
const days = 30
const perDay = 4
const channels = ['jd', 'taobao', 'pdd', 'xianyu']
const start = Date.parse('2026-04-01T00:00:00+08:00') / 1000
const end = start + days * 86400
const trend = `
  SELECT date(p.observed_at, 'unixepoch', '+8 hours') AS day,
         min(p.payable_fen) AS low_fen
  FROM listing AS l JOIN price_snapshot AS p ON p.listing_id = l.id
  WHERE l.sku_id = ? AND p.region = ?
    AND p.observed_at >= ? AND p.observed_at < ?
    AND p.item_condition = 'new' AND p.tier = 'public'
    AND p.availability = 'available' AND p.payable_fen IS NOT NULL
  GROUP BY day ORDER BY day`

function populateListings(db, count) {
  const sku = db.prepare("INSERT INTO sku VALUES (?, ?, 'Demo', ?, '{}')")
  const listing = db.prepare(`INSERT INTO listing
    (sku_id, channel, item_key, variant_key, source_url, authorization_ref)
    VALUES (?, ?, ?, 'default', ?, 'synthetic-only')`)
  db.exec('BEGIN IMMEDIATE')
  for (let id = 1; id <= count; id++) {
    sku.run(id, 'sku-' + id, 'Part ' + id)
    for (const channel of channels) {
      listing.run(id, channel, String(id), `https://example.invalid/${channel}/${id}`)
    }
  }
  db.exec('COMMIT')
}

function checkSchema() {
  const db = new DatabaseSync(':memory:')
  try {
    db.exec(schema)
    populateListings(db, 1)
    const insert = db.prepare(`INSERT INTO price_snapshot
      (listing_id, sample_key, observed_at, region, item_condition, availability,
       tier, terms, price_fen, shipping_fen, discount_fen, parser_version)
      VALUES (?, ?, ?, 'CN', ?, ?, ?, ?, ?, ?, 100, 'v1')`)
    const one = [1, 'seed', start, 'new', 'available', 'public', null, 10000, 300]
    insert.run(...one)
    assert.throws(() => insert.run(...one), /UNIQUE/)
    assert.throws(() => insert.run(99, ...one.slice(1)), /FOREIGN KEY/)
    assert.throws(() => insert.run(1, 'special', start, 'new', 'available', 'coupon', null, 1000, 0), /CHECK/)
    insert.run(1, 'seed', start, 'new', 'available', 'coupon', '需领券', 3000, 0)
    insert.run(4, 'seed', start, 'used', 'available', 'public', null, 2500, 0)
    insert.run(2, 'seed', start, 'new', 'available', 'public', null, 1500, null)
    insert.run(3, 'seed', start, 'new', 'sold_out', 'public', null, 2000, 0)
    const lows = db.prepare(trend).all(1, 'CN', start, end)
    assert.equal(lows.length, 1)
    assert.equal(lows[0].low_fen, 10200)
  } finally {
    db.close()
  }
}

function measure(db, file) {
  db.exec(schema)
  assert.equal(db.prepare('PRAGMA journal_mode').get().journal_mode, 'wal')
  populateListings(db, skuCount)
  const insert = db.prepare(`INSERT INTO price_snapshot
    (listing_id, sample_key, observed_at, region, item_condition, availability,
     tier, price_fen, shipping_fen, discount_fen, parser_version)
    SELECT id, ?, ?, 'CN', CASE WHEN channel = 'xianyu' THEN 'used' ELSE 'new' END,
           'available', 'public', 100000 + (id * 37 + ? * 189) % 200000, 0, 0, 'v1'
    FROM listing`)
  const t0 = performance.now()
  for (let i = 0; i < days * perDay; i++) {
    const epoch = start + i * (86400 / perDay)
    db.exec('BEGIN IMMEDIATE')
    insert.run('run-' + epoch, epoch, i)
    db.exec('COMMIT')
  }
  const insertSeconds = (performance.now() - t0) / 1000
  db.exec('ANALYZE')
  assert.equal(db.prepare('PRAGMA wal_checkpoint(TRUNCATE)').get().busy, 0)
  const bytes = statSync(file).size
  const rows = db.prepare('SELECT count(*) AS n FROM price_snapshot').get().n
  assert.equal(rows, skuCount * channels.length * perDay * days)
  const args = sku => [sku, 'CN', start, end]
  const plan = db.prepare('EXPLAIN QUERY PLAN ' + trend).all(...args(1)).map(p => p.detail)
  const query = db.prepare(trend)
  const durations = []
  // Prime all SKUs. Time warm sequential queries without HTTP.
  for (let sku = 1; sku <= skuCount; sku++) query.all(...args(sku))
  for (let sku = 1; sku <= skuCount; sku++) {
    const begin = performance.now()
    const result = query.all(...args(sku))
    durations.push(performance.now() - begin)
    assert.equal(result.length, days)
  }
  durations.sort((a, b) => a - b)
  const quantile = p => Number(durations[Math.ceil(p * durations.length) - 1].toFixed(3))
  console.log(JSON.stringify({
    node: process.version, sqlite: db.prepare('SELECT sqlite_version() AS v').get().v,
    skuCount, days, perDay, channels, rows, bytes, insertSeconds: Number(insertSeconds.toFixed(3)),
    warmQueries: durations.length, p50ms: quantile(0.50), p95ms: quantile(0.95), plan,
  }, null, 2))
}

checkSchema()
const cache = fileURLToPath(new URL('../../.cache/', import.meta.url))
mkdirSync(cache, { recursive: true })
const scratch = mkdtempSync(join(cache, 'price-bench-'))
const file = join(scratch, 'synthetic.sqlite')
const db = new DatabaseSync(file)
try {
  measure(db, file)
} finally {
  db.close()
  unlinkSync(file)
  rmdirSync(scratch)
}
