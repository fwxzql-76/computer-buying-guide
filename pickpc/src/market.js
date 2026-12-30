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
  if (doc.date === day && state.checkedAt?.startsWith(day)) return ['fresh', '今日已核']
  if (local.slice(11, 16) < '11:30' && age < 36 * 3600000) return ['pending', '待新批次']
  return ['stale', '待更新']
}
export function stableLabel(x, series) {
  if (!x.price) return '暂缺报价'
  if (!x.dated) return '仅 1 个报价日'
  if (x.dated.delta) return (x.dated.delta > 0 ? '+' : '') + x.dated.delta + ' 元'
  let count = 0
  for (let i = (series?.length || 0) - 1; i >= 0 && series[i][1] === x.channel; i--) count++
  return count > 1 ? '连续 ' + count + ' 次同价' : '本次同价'
}
export function moved(x, history, doc, range) {
  if (!range) return true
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
