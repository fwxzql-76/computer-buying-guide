import { validUnit } from './input.js'
import { eligible, latestOffers, validDate } from './offers.js'
import { money, names } from './engine.js'

const fen = (n) => Math.round(Number(n) * 100)
const yuan = (n) => n / 100
const bitIndex = (bit) => 31 - Math.clz32(bit)
const trim = (s) =>
  String(s || '')
    .normalize('NFKC')
    .replace(/\s+/g, ' ')
    .trim()

export function storeRows(items, stores, today) {
  const records = []
  for (const item of items) {
    const list = (stores[item.id] || []).map((x) => ({
      ...x,
      shop: trim(x.shop),
      region: trim(x.region),
      pack: trim(x.pack) || '未说明',
    }))
    for (const x of latestOffers(list)) {
      if (
        !x.shop ||
        !x.channel ||
        !validDate(x.date) ||
        x.date > today ||
        !eligible(x, today) ||
        x.stock !== '有货' ||
        (x.until && !validDate(x.until)) ||
        ['拆机', '翻新'].includes(x.pack)
      )
        continue
      records.push({ item, offer: x })
    }
  }
  return records
}

export function sameTerms(items, records, region, selected = {}) {
  const local = records.filter(({ offer }) => offer.region === region)
  const collisions = []
  const suppliers = new Map()
  for (const item of items) {
    const available = local.filter((r) => r.item.id === item.id)
    const packs = [...new Set(available.map((r) => r.offer.pack))]
    if (packs.length > 1) collisions.push({ item, packs, ready: packs.includes(selected[item.id]) })
    for (const { offer } of available) {
      if (packs.length > 1 && selected[item.id] !== offer.pack) continue
      const key = JSON.stringify([offer.channel, offer.shop, region])
      if (!suppliers.has(key))
        suppliers.set(key, { key, label: offer.channel + ' · ' + offer.shop, prices: {}, terms: {} })
      const vendor = suppliers.get(key)
      vendor.prices[item.id] = offer.price
      vendor.terms[item.id] = offer
    }
  }
  return { collisions, vendors: [...suppliers.values()] }
}

// At most ten shopping lines. Compute the cheapest single-shop quote for each subset.
// All components in a grouped set (e.g. CPU+board) must be bought together.
// Costs are in whole fen. Never fill a missing quote with a wholesale price.
export function optimizeOrders(items, vendors, { limit = 2, fee = 0, together = false } = {}) {
  if (!items.length) return { problem: '暂无待购件。标为已有的配件不会重复购买。' }
  if (items.length > 10 || new Set(items.map((x) => x.id)).size !== items.length)
    throw Error('清单最多十项，每项只能出现一次。')
  if (![1, 2, 3].includes(limit) || !validUnit(fee, true))
    return { problem: '额外开销须为非负数，最多两位小数。' }
  const size = 1 << items.length,
    full = size - 1
  const packageBits = together
    ? items.reduce((m, x, i) => (['cpu', 'mb'].includes(x.cat) ? m | (1 << i) : m), 0)
    : 0
  const base = Array(size).fill(Infinity),
    source = new Int32Array(size).fill(-1)
  const partial = new Float64Array(size)
  let coverage = 0
  const labels = new Set()
  for (const [i, vendor] of vendors.entries()) {
    const label = trim(vendor.label).toLowerCase()
    if (!label || labels.has(label)) return { problem: '每家店需要不同且非空的名字。' }
    labels.add(label)
    const cost = items.map(({ id }) => {
      const n = vendor.prices[id]
      if (n == null || n === '') return Infinity
      return validUnit(n) ? fen(n) : NaN
    })
    if (cost.some(Number.isNaN)) return { problem: '单价必须大于 0 且小于 100 万元，最多两位小数。' }
    for (let k = 0; k < items.length; k++) if (Number.isFinite(cost[k])) coverage |= 1 << k
    for (let mask = 1; mask < size; mask++) {
      const bit = mask & -mask
      partial[mask] = partial[mask ^ bit] + cost[bitIndex(bit)]
      if ((mask & packageBits) !== 0 && (mask & packageBits) !== packageBits) continue
      if (partial[mask] < base[mask]) {
        base[mask] = partial[mask]
        source[mask] = i
      }
    }
  }
  const missing = items.filter((x, i) => !(coverage & (1 << i)))
  if (missing.length) return { missing, problem: '还缺 ' + missing.length + ' 项有效报价，不能算整单。' }
  if (packageBits && source[packageBits] < 0)
    return { problem: '没有同一家能提供处理器和主板。可补充同店报价或取消同店要求。' }
  // Anchor one item to avoid counting permutations of identical orders. Each split uses a disjoint subset.
  // A repeated seller can be merged without cost, so ties are resolved in favor of the smaller count.
  const memo = new Map()
  function best(mask, count) {
    const key = mask * 4 + count
    if (memo.has(key)) return memo.get(key)
    let win = Number.isFinite(base[mask]) ? { cost: base[mask], sets: [mask] } : null
    if (count > 1) {
      const first = mask & -mask
      for (let part = (mask - 1) & mask; part; part = (part - 1) & mask) {
        if (!(part & first) || !Number.isFinite(base[part])) continue
        const rest = best(mask ^ part, count - 1)
        if (!rest) continue
        const total = base[part] + rest.cost
        if (!win || total < win.cost || (total === win.cost && 1 + rest.sets.length < win.sets.length))
          win = { cost: total, sets: [part, ...rest.sets] }
      }
    }
    memo.set(key, win)
    return win
  }
  const levels = []
  for (let n = 1; n <= limit; n++) {
    const candidate = best(full, n)
    if (!candidate) continue
    const groups = new Map()
    for (const mask of candidate.sets) {
      const i = source[mask]
      const vendor = vendors[i]
      const basket = groups.get(i) || { label: trim(vendor.label), index: i, lines: [], fen: 0 }
      for (const [idx, item] of items.entries()) {
        if (mask & (1 << idx)) {
          const amount = fen(vendor.prices[item.id])
          basket.lines.push({ item, price: yuan(amount), offer: vendor.terms?.[item.id] })
          basket.fen += amount
        }
      }
      groups.set(i, basket)
    }
    if (levels.some((x) => x.count === groups.size)) continue
    const orders = [...groups.values()].map((g) => ({ ...g, total: yuan(g.fen) }))
    const extra = fen(fee) * (orders.length - 1)
    levels.push({
      orders,
      count: orders.length,
      price: yuan(candidate.cost),
      fee: yuan(extra),
      total: yuan(candidate.cost + extra),
    })
  }
  if (!levels.length) return { missing: [], problem: '每件都有价，但在所选店数内无法配齐。请提高店数上限。' }
  const winner = [...levels].sort((a, b) => a.total - b.total || a.count - b.count)[0]
  const single = levels.find((v) => v.count === 1)
  const gain = single ? yuan(fen(single.total) - fen(winner.total)) : null
  const threshold = single
    ? Math.max(
        0,
        ...levels
          .filter((x) => x.count > 1)
          .map((x) => Math.floor((fen(single.price) - fen(x.price) - 1) / (x.count - 1)))
      )
    : null
  return { winner, levels, single, gain, breakEven: threshold == null ? null : yuan(threshold) }
}

export function orderText(result, { label, region, date, fee, together }) {
  const { winner } = result
  return [
    '装机雷达 · 分店采购草稿',
    date + ' · ' + label + (region ? ' · ' + region : ''),
    '仅按录入的全新现货报价计算，需向商家确认独买条件、保修、发票和有效期。',
    ...(together ? ['处理器与主板要求同店。'] : []),
    ...winner.orders.flatMap((g, i) => [
      '',
      '店铺 ' + (i + 1) + '　' + g.label + '　商品合计 ' + money(g.total),
      ...g.lines.map(
        ({ item, price, offer }) =>
          names[item.cat] +
          '　' +
          item.name +
          '　' +
          money(price) +
          (offer
            ? '　' +
              [offer.pack, offer.date, offer.until && '有效至 ' + offer.until, offer.warranty]
                .filter(Boolean)
                .join(' · ')
            : '')
      ),
    ]),
    '',
    '商品合计 ' + money(winner.price),
    '每多一家另计 ' + money(+fee) + '，合计 ' + money(winner.fee) + '。这笔额外成本不属于店铺标价。',
    '含额外成本共 ' + money(winner.total),
    '到手价确认前请勿据此下单。',
  ].join('\r\n')
}
