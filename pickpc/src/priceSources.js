// Keep reference prices separate from listings that a user can confirm.
export const providers = {
  jd: '京东',
  store: '商家商品页',
  supplier: '金英科技',
  east: '东际 PC',
  zol: '中关村在线',
  promo: '虎窝淘',
  pc: '太平洋电脑网',
}
export function quoteRows(data, id) {
  return Object.entries(providers)
    .flatMap(([source, provider]) => {
      const group = data[source]
      return (group?.items || [])
        .filter((v) => v.candidate === id)
        .map((v) => ({
          ...v,
          sourceKey: v.market === 'jd' ? 'jd' : source,
          provider:
            v.market === 'jd'
              ? '京东'
              : v.market === 'tb'
                ? '淘宝 / 天猫 · ' + v.seller
                : v.market === 'pdd'
                  ? '拼多多 · ' + v.seller
                  : provider,
          retail: source === 'jd' || v.market === 'jd',
          observed: v.readAt || group.checkedAt,
          stale: !!(group.error || group.stale),
          note: ['pdd', 'tb'].includes(v.market)
            ? 'RM 采集于 ' + v.collected + ' · 下单前核对规格、运费与优惠'
            : source === 'zol'
              ? '参考价，更新时间未知'
              : source === 'promo'
                ? '促销条件和有效期待核'
                : source === 'pc'
                  ? '不作为黑色款的确认价'
                  : '',
        }))
    })
    .sort((a, b) => Number(a.stale) - Number(b.stale))
    .filter((v, i, a) => {
      const same = (x) => x.sourceKey === v.sourceKey && x.seller === v.seller && x.link === v.link
      if (a.findIndex(same) !== i) return false
      return !a.some((x) => same(x) && !v.stale && !x.stale && (x.title !== v.title || x.price !== v.price))
    })
}
export function availableSources(cat, id, storeLinks = []) {
  const sources = ['channel', 'jd', 'supplier', 'east']
  if (['cpu', 'hdd', 'mb', 'monitor', 'case', 'gpu', 'ram'].includes(cat)) sources.push('zol')
  if (id === 'psu-e6c252ed29') sources.push('promo')
  if (id === 'case-897e6f1d61') sources.push('pc')
  if (storeLinks.includes(id)) sources.push('store')
  return sources
}
