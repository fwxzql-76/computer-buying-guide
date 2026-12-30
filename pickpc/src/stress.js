import { benefit, conflicts, historyFor, round } from './engine.js'
import { validDate } from './offers.js'
import { fitsRequest } from './replacement.js'
import { validUnit } from './input.js'
const cents = (v) => Math.round(v * 100)
const fromCents = (v) => v / 100
const dayMs = 86400000
const minDays = 7
// Only observed values. Ambiguous duplicate days make that day unsuitable for comparison.
function observed(x, history, asOf) {
  const end = Date.parse(asOf)
  const map = new Map(),
    seen = new Set()
  if (x.used || x.bulk || x.priceHold || x.jump || x.ask || !validUnit(x.channel)) return map
  for (const [day, value] of historyFor(x.id, history) || []) {
    if (!validDate(day) || day > asOf || end - Date.parse(day) >= 90 * dayMs) continue
    if (seen.has(day)) {
      map.delete(day)
      continue
    }
    seen.add(day)
    if (!validUnit(value) || !Number.isFinite(value) || (day === asOf && cents(value) !== cents(x.channel)))
      continue
    map.set(day, cents(value))
  }
  return map
}
function summarize(rows, limit) {
  if (!rows.length) return { samples: [], enough: false }
  const samples = rows.map(({ day, fen }) => ({ day, total: fromCents(fen), margin: fromCents(limit - fen) }))
  const peak = samples.reduce((a, b) => (b.total > a.total ? b : a))
  const low = samples.reduce((a, b) => (b.total < a.total ? b : a))
  const over = samples.filter((x) => x.margin < 0)
  return { samples, peak, low, current: samples.at(-1), over: over.length, enough: samples.length >= minDays }
}
export function budgetHistory({ parts, own = {}, history, asOf, budget, reserve = 0 }) {
  const rows = Object.values(parts).filter((x) => x && own[x.cat] !== x.id)
  if (!rows.length) return { problem: '清单里没有待购配件，已有件无需再次购买。' }
  if (!validUnit(budget) || !validUnit(reserve, true) || +reserve >= +budget)
    return { problem: '预留金额须小于总预算，请调整后再试。' }
  const maps = rows.map((x) => observed(x, history, asOf))
  const absent = rows.filter((x, i) => !maps[i].has(asOf))
  if (absent.length) return { problem: '部分待买配件缺少当期可信的渠道报价，暂不合算。', absent }
  const days = [...maps[0].keys()].filter((day) => maps.every((m) => m.has(day))).sort()
  const totals = days.map((day) => ({ day, fen: maps.reduce((sum, m) => sum + m.get(day), 0) }))
  const limit = cents(budget) - cents(reserve)
  const result = summarize(totals, limit)
  const changes = rows
    .map((x, i) => {
      const atPeak = maps[i].get(result.peak.day),
        latest = maps[i].get(asOf)
      return { item: x, peak: fromCents(atPeak), now: fromCents(latest), delta: fromCents(atPeak - latest) }
    })
    .sort((a, b) => b.delta - a.delta)
  return {
    ...result,
    asOf,
    limit: fromCents(limit),
    changes,
    hasPersonal: rows.some((x) => x.custom),
    thin: rows.filter((x, i) => maps[i].size < minDays),
    rows,
    days,
    maps,
    totals,
  }
}
// Keep the actual intersection immutable. Estimates never enter recommendations.
export function sampleWindow(a, history) {
  if (!a?.maps) return null
  const end = Date.parse(a.asOf)
  const dates = new Set(
    Object.values(history)
      .flatMap((rows) => rows.map(([day]) => day))
      .filter((d) => validDate(d) && d <= a.asOf && end - Date.parse(d) < 90 * dayMs)
  )
  const span = dates.size
  const limits = a.maps.map((m, i) => ({ item: a.rows[i], count: m.size })).sort((x, y) => x.count - y.count)
  return {
    span,
    dates: [...dates].sort(),
    limits,
    percent: span ? Math.round((100 * a.days.length) / span) : 0,
  }
}
export function nearbyDays(a, dates) {
  if (!a?.maps) return []
  const rows = []
  for (const day of dates) {
    const time = Date.parse(day)
    const key = (d) => new Date(time + d * dayMs).toISOString().slice(0, 10)
    if (a.days.includes(key(0))) continue
    const entries = a.maps.map((m, j) => {
      const offset = [0, -1, 1, -2, 2, -3, 3].find((d) => m.has(key(d)))
      if (offset == null) return null
      return { item: a.rows[j], date: key(offset), fen: m.get(key(offset)), offset }
    })
    if (entries.every(Boolean))
      rows.push({ date: key(0), total: fromCents(entries.reduce((n, v) => n + v.fen, 0)), entries })
  }
  return rows
}
function protectedSpecs(a, b, o) {
  switch (a.cat) {
    case 'cpu':
      return (
        (!a.igpu || b.igpu) &&
        (o.use === 2 || o.use === 3 || o.workload === 'code'
          ? b.multi >= a.multi * 0.85
          : b.game >= a.game * 0.85)
      )
    case 'gpu':
      return b.vram >= a.vram && b.chip === a.chip && b.workstation === a.workstation
    case 'ssd':
    case 'hdd':
      return b.gb >= a.gb
    case 'ram':
      return (
        b.capacity >= a.capacity &&
        b.ddr === a.ddr &&
        (!(a.kit || a.quantity === 2) || b.kit || b.quantity === 2)
      )
    case 'mb':
      return (!a.wifi || b.wifi) && b.boardClass >= a.boardClass && (b.m2 || 0) >= (a.m2 || 0)
    case 'monitor':
      return b.res === a.res && b.hz >= a.hz
    case 'psu':
      return b.power >= a.power
    case 'cooler':
      return b.cooling >= a.cooling && (b.radiator || 0) === (a.radiator || 0)
    case 'case':
      return b.limit >= a.limit && b.height >= a.height
    default:
      return false
  }
}
// A cheaper model cannot win merely by missing the most expensive days.
export function oneSwap(test, { items, history, parts, prefs, locks = {}, own = {} }) {
  if (!test?.enough || !test.over || test.hasPersonal) return null
  const before = benefit(parts, prefs).score
  if (!before) return null
  const options = []
  for (const x of items) {
    const k = x.cat,
      a = parts[k]
    if (
      !a ||
      x.id === a.id ||
      own[k] ||
      locks[k] ||
      x.custom ||
      x.channel >= a.channel ||
      !fitsRequest(x, prefs) ||
      !protectedSpecs(a, x, prefs)
    )
      continue
    const trial = { ...parts, [k]: x }
    const check = conflicts(trial, prefs)
    if (check.errors.length || check.missing.length) continue
    const after = benefit(trial, prefs).score
    if (!(after >= before * 0.97)) continue
    const prices = observed(x, history, test.asOf)
    if (!test.days.every((d) => prices.has(d))) continue
    const was = test.maps[test.rows.findIndex((row) => row.id === a.id)]
    if (!was) continue
    const events = test.totals.map((r) => ({ day: r.day, fen: r.fen - was.get(r.day) + prices.get(r.day) }))
    const proposed = summarize(events, cents(test.limit))
    if (proposed.over >= test.over || proposed.current.margin < 0 || proposed.peak.total > test.peak.total)
      continue
    options.push({
      ...proposed,
      from: a,
      to: x,
      delta: fromCents(cents(a.channel) - cents(x.channel)),
      scoreDelta: round((after / before - 1) * 100),
      after,
    })
  }
  return (
    options.sort(
      (a, b) =>
        a.over - b.over ||
        b.after - a.after ||
        a.peak.total - b.peak.total ||
        b.delta - a.delta ||
        a.to.id.localeCompare(b.to.id)
    )[0] || null
  )
}
// Solve for one part while leaving every other same-day quote intact.
// A watch threshold is only a local rule for checking prices after the next manual sync.
export function targetFor(test, id) {
  if (!test?.enough || test.hasPersonal) return null
  const i = test.rows.findIndex((x) => x.id === id)
  if (i < 0) return null
  const other = test.totals.map((t) => ({ day: t.day, rest: t.fen - test.maps[i].get(t.day) }))
  const peak = other.reduce((a, b) => (a.rest < b.rest ? b : a))
  const limit = cents(test.limit)
  const safe = fromCents(limit - peak.rest)
  return {
    safe,
    day: peak.day,
    now: fromCents(limit - other.at(-1).rest),
    others: fromCents(peak.rest),
    needed: fromCents(cents(test.rows[i].channel) - cents(safe)),
    possible: validUnit(safe),
  }
}
export function alternativePlan(test, { frontier, history, parts, prefs, own = {}, locks = {} }) {
  if (!test?.enough || !test.over || test.hasPersonal) return null
  const before = benefit(parts, prefs)
  if (!before.score) return null
  const options = []
  for (const row of frontier.list) {
    if (row.cost > test.limit || row.cost >= test.current.total) continue
    const pc = row.parts
    if (Object.entries({ ...own, ...locks }).some(([cat, id]) => pc[cat]?.id !== id)) continue
    const check = conflicts(pc, prefs)
    if (check.errors.length || check.missing.length) continue
    if (Object.keys(parts).some((k) => parts[k] && !pc[k])) continue
    const purchased = Object.values(pc).filter((x) => x && own[x.cat] !== x.id)
    if (purchased.some((x) => x.custom || x.used || x.ask || x.priceHold || x.jump)) continue
    const after = benefit(pc, prefs)
    if (after.score < before.score * 0.9 || (prefs.use === 0 && before.fps && after.fps < before.fps * 0.8))
      continue
    const maps = purchased.map((x) => observed(x, history, test.asOf))
    if (!maps.every((m) => test.days.every((d) => m.has(d)))) continue
    const proposed = summarize(
      test.days.map((day) => ({ day, fen: maps.reduce((a, b) => a + b.get(day), 0) })),
      cents(test.limit)
    )
    if (proposed.over >= test.over || proposed.current.margin < 0 || proposed.peak.total > test.peak.total)
      continue
    const changed = Object.keys(pc).filter((k) => pc[k]?.id !== parts[k]?.id)
    options.push({
      ...proposed,
      pc,
      changed,
      after,
      before,
      delta: fromCents(cents(test.current.total) - cents(proposed.current.total)),
      scoreDelta: round((after.score / before.score - 1) * 100),
    })
  }
  return (
    options.sort(
      (a, b) =>
        a.over - b.over ||
        b.after.score - a.after.score ||
        a.changed.length - b.changed.length ||
        a.peak.total - b.peak.total
    )[0] || null
  )
}
