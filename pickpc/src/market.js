// The day on the publisher's site always uses Beijing time, regardless of browser locale.
export function freshness(doc, state = {}, now = Date.now()) {
  const local = new Date(now + 28800000).toISOString()
  const day = local.slice(0, 10)
  if (!doc) return ['pending', '准备中']
  if (state.offline) return ['offline', '离线快照']
  if (state.state === 'busy') return ['busy', '正在核对']
  if (state.state === 'error') return ['error', '核对失败']
  const age = now - Date.parse(doc.updated.replace(' ', 'T') + '+08:00')
  if (age >= 48 * 3600000) return ['error', '超过两天']
  if (doc.date === day && state.checkedAt?.startsWith(day)) return ['fresh', '今日已核渠道价']
  if (local.slice(11, 16) < '11:30' && age < 36 * 3600000) return ['pending', '待新批次']
  return ['stale', '待更新']
}
export function stableLabel(x, series) {
  if (!x.price) return '暂缺报价'
  if (!x.dated) return '仅 1 个报价日'
  if (x.dated.delta) return (x.dated.delta > 0 ? '+' : '') + x.dated.delta + ' 元'
  let count = 0
  for (let i = (series?.length || 0) - 1; i >= 0 && series[i][1] === x.channel; i--) count++
  return count > 1 ? '近 ' + count + ' 个报价日同价' : '本次同价'
}
export function moved(x, history, doc, range) {
  if (!range) return true
  if (range === 'short') return x.channel > 0 && (history[x.id]?.length || 0) < 14
  if (range === 'review') return !!(x.jump || x.priceHold)
  if (x.custom || !x.dated || !x.channel) return false
  if (range === 'batch') return !!x.dated.delta && x.dated.day === doc.audit?.movement?.previous
  const start = Date.parse(doc.date) - 6 * 86400000
  return history[x.id]?.some(([day, price]) => Date.parse(day) >= start && price !== x.channel)
}
export function movers(items, previous) {
  return items
    .filter(
      (x) =>
        x.verified &&
        x.auto !== false &&
        !x.custom &&
        !x.used &&
        !x.bulk &&
        !x.jump &&
        !x.priceHold &&
        !x.workstation &&
        x.channel > 0 &&
        x.dated?.delta &&
        x.dated.day === previous
    )
    .sort((a, b) => Math.abs(b.dated.delta) - Math.abs(a.dated.delta) || a.id.localeCompare(b.id))
}

// Price comparisons always use the published dates. User overrides must stay out.
export function batchRows(doc) {
  const m = doc.audit?.movement
  if (!m || m.date !== doc.date) return []
  const added = new Set(m.added)
  const current = doc.items.map((row) => {
    const series = doc.history[row.id] || []
    const old = series.find((point) => point[0] === m.previous)?.[1]
    const price = row.ask ? null : row.price
    const previous = added.has(row.id) ? null : old || null
    const delta = previous && price ? (Math.round(price * 100) - Math.round(previous * 100)) / 100 : null
    const state = added.has(row.id)
      ? 'added'
      : delta === null
        ? 'unavailable'
        : delta > 0
          ? 'up'
          : delta < 0
            ? 'down'
            : 'flat'
    return { id: row.id, name: row.name, cat: row.cat, previous, price, delta, state }
  })
  return [
    ...current,
    ...m.removed.map((id) => ({
      id,
      cat: id.split('-')[0],
      state: 'removed',
      name: id,
      previous: null,
      price: null,
      delta: null,
    })),
  ]
}
export function priceContext(x, items, day) {
  if (!x?.dated) return null
  const peers = items
    .filter(
      (p) => p.cat === x.cat && p.id !== x.id && p.dated?.day === day && p.channel > 0 && !p.used && !p.bulk
    )
    .map((p) => (100 * p.dated.delta) / p.dated.price)
    .sort((a, b) => a - b)
  const n = peers.length
  if (!n) return null
  return {
    count: n,
    median: ((peers[Math.floor((n - 1) / 2)] + peers[Math.floor(n / 2)]) / 2).toFixed(1),
    up: peers.filter((v) => v > 0).length,
  }
}
