// Keep reference prices separate from listings that a user can confirm.
export const providers = {
  jd: '京东',
  supplier: '金英科技',
  east: '东际 PC',
  zol: '中关村在线',
  promo: '虎窝淘',
  pc: '太平洋电脑网',
}
export function quoteRows(data, id) {
  return Object.entries(providers).flatMap(([source, provider]) => {
    const group = data[source]
    return (group?.items || [])
      .filter((v) => v.candidate === id)
      .map((v) => ({
        ...v,
        sourceKey: source,
        provider,
        retail: source === 'jd',
        observed: group.checkedAt,
        stale: !!(group.error || group.stale),
        note:
          source === 'zol'
            ? '参考价，更新时间未知'
            : source === 'promo'
              ? '促销条件和有效期待核'
              : source === 'pc'
                ? '不作为黑色款的确认价'
                : '',
      }))
  })
}
export function availableSources(cat, id) {
  const sources = ['channel', 'jd', 'supplier', 'east']
  if (['cpu', 'hdd', 'mb', 'monitor', 'case', 'gpu', 'ram'].includes(cat)) sources.push('zol')
  if (id === 'psu-e6c252ed29') sources.push('promo')
  if (id === 'case-897e6f1d61') sources.push('pc')
  return sources
}
