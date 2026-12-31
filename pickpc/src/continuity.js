import { sourceId } from './engine.js'
const DAY = 86400000

// Each date counts at most once. Never extend the last known quote through a gap.
export function seriesHealth(history, day, keys) {
  const end = Date.parse(day)
  const series = [...new Set(keys)].map((id) => {
    const seen = new Set(),
      valid = new Set()
    for (const [d, p] of history[sourceId(id)] || []) {
      if (
        d > day ||
        !/^\d{4}-\d{2}-\d{2}$/.test(d) ||
        !Number.isFinite(Date.parse(d)) ||
        new Date(d).toISOString().slice(0, 10) !== d
      )
        continue
      const at = Date.parse(d)
      if (seen.has(at)) valid.delete(at)
      else if (Number.isFinite(p) && p > 0) valid.add(at)
      seen.add(at)
    }
    return valid
  })
  const counts = Array.from({ length: 14 }, (_, i) => {
    const t = end - (13 - i) * DAY
    return { date: new Date(t).toISOString().slice(0, 10), count: series.filter((v) => v.has(t)).length }
  })
  const runs = series.map((times) => {
    let t = end
    while (times.has(t)) t -= DAY
    return (end - t) / DAY
  })
  const common = series.length ? [...series[0]].filter((t) => series.every((v) => v.has(t))).length : 0
  return {
    counts,
    common,
    total: series.length,
    accumulated: series.filter((v) => v.size >= 14).length,
    longest: runs.reduce((n, v) => Math.max(n, v), 0),
    thresholds: [3, 7, 14].map((n) => ({ days: n, models: runs.filter((r) => r >= n).length })),
  }
}
