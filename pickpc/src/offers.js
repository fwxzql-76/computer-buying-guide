import { validUnit } from './input.js'
export function retailQuery(item) {
  const base = String(item.sourceName || item.name || '')
    .replace(/\s*×\s*2\s*条[（(]64\s*GB[）)]$/i, '')
    .trim()
  const brand = item.brand === '未标品牌' ? '' : String(item.brand || '').trim()
  const normalized = (s) =>
    s
      .normalize('NFKC')
      .toLowerCase()
      .replace(/[\s\-]/g, '')
  return normalized(base).includes(normalized(brand)) ? base : brand + ' ' + base
}
export const platforms = ['京东', '淘宝', '天猫', '拼多多', '闲鱼', '品牌官网', '线下', '其他']
export const packages = ['未说明', '盒装', '散片', '工包', '拆机', '翻新']
export const stockStates = ['待确认', '有货', '缺货']
export const sellerKinds = ['未核实', '平台自营', '品牌店', '第三方店', '个人']
export function localDate(now = new Date()) {
  return [
    now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, '0'),
    String(now.getDate()).padStart(2, '0'),
  ].join('-')
}
export function validDate(s) {
  if (!/^\d{4}-\d\d-\d\d$/.test(s)) return false
  const d = new Date(s + 'T00:00:00Z')
  return Number.isFinite(+d) && d.toISOString().slice(0, 10) === s
}
export function safeUrl(raw = '') {
  if (!raw.trim()) return ''
  try {
    const u = new URL(raw)
    if (
      u.protocol === 'https:' &&
      !u.username &&
      !u.password &&
      u.hostname.includes('.') &&
      u.href.length <= 480
    )
      return u.href
  } catch {}
  throw Error('商品链接请使用不含账号密码的 HTTPS 网址。')
}
function cents(value, key) {
  if (!/^(0|[1-9]\d{0,5})(?:\.\d{1,2})?$/.test(String(value)))
    throw Error(key + '必须为非负金额，最多两位小数。')
  return Math.round(Number(value) * 100)
}
export function settled(row) {
  const base = cents(row.base, '商品价')
  const shipping = cents(row.shipping || 0, '运费')
  const tax = cents(row.tax || 0, '补税')
  const discount = cents(row.discount || 0, '已确认优惠')
  const net = base + shipping + tax - discount
  if (base === 0 || discount > base || !(net > 0 && net < 100000000))
    throw Error('请核对标价和优惠，到手价须在 0 到 100 万元之间。')
  return {
    base: base / 100,
    shipping: shipping / 100,
    tax: tax / 100,
    discount: discount / 100,
    price: net / 100,
  }
}
export function normalizeOffer(row, now = new Date()) {
  const price = settled(row)
  const { channel, condition, pack = '未说明', stock = '待确认', sellerKind = '未核实' } = row
  if (
    !platforms.includes(channel) ||
    !['全新', '二手'].includes(condition) ||
    !packages.includes(pack) ||
    !stockStates.includes(stock) ||
    !sellerKinds.includes(sellerKind)
  )
    throw Error('平台、成色、包装、商家或库存不在支持列表中。')
  if (condition === '全新' && ['拆机', '翻新'].includes(pack))
    throw Error('拆机或翻新请选二手，不能按全新价比较。')
  const clean = (v, n = 70) =>
    String(v ?? '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, n)
  const until = clean(row.until, 32)
  if (until && !validDate(until)) throw Error('请核对报价有效期。')
  return {
    ...price,
    costsKnown: ['discount', 'shipping', 'tax'].every((k) => String(row[k] ?? '').trim() !== ''),
    proof: clean(row.proof),
    channel,
    condition,
    pack,
    stock,
    sellerKind,
    until,
    shop: clean(row.shop, 50),
    region: clean(row.region, 30),
    conditionText: clean(row.conditionText),
    warranty: clean(row.warranty),
    link: safeUrl(row.link || ''),
    date: localDate(now),
    at: now.toISOString(),
  }
}
export function offerState(x, today = localDate()) {
  if (x.pack === '工包') return '工包待核'
  if (x.stock === '缺货') return '缺货'
  if (x.until && x.until < today) return '已过期'
  return x.condition === '二手' ? '二手' : '可试算'
}
export function eligible(x, today) {
  return x?.condition === '全新' && validUnit(x.price) && offerState(x, today) === '可试算'
}
// Manual trial prices remain usable. A "low" badge needs evidence and comparable terms.
export function offerGaps(row, day = localDate()) {
  const gaps = []
  if (!eligible(row, day)) gaps.push(offerState(row, day) === '可试算' ? '金额待核' : offerState(row, day))
  if (!row.shop) gaps.push('店名')
  if (!row.region) gaps.push('地区')
  if (!packages.includes(row.pack) || row.pack === '未说明') gaps.push('包装')
  if (row.stock !== '有货' && row.stock !== '缺货') gaps.push('库存')
  if (!validDate(row.until)) gaps.push('有效期')
  if (!row.warranty) gaps.push('保修')
  if (!row.link && !row.proof) gaps.push('商品链接或凭据')
  if (row.discount > 0 && !row.conditionText) gaps.push('优惠条件')
  if (row.costsKnown !== true) gaps.push('费用确认')
  try {
    if (settled(row).price !== row.price) gaps.push('分项金额')
  } catch {
    gaps.push('分项金额')
  }
  return gaps
}

export function comparableOffers(rows, day = localDate()) {
  const groups = new Map()
  for (const row of latestOffers(rows)) {
    if (offerGaps(row, day).length) continue
    const key = JSON.stringify([
      row.region,
      row.pack,
      row.warranty,
      row.conditionText || '',
      row.sellerKind || '未核实',
    ])
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key).push(row)
  }
  const result = new Map()
  for (const group of groups.values()) {
    if (group.length < 2) continue
    const low = Math.min(...group.map((r) => r.price))
    for (const row of group)
      result.set(row, { count: group.length, low, delta: Math.round((row.price - low) * 100) / 100 })
  }
  return result
}

export function effectivePrices(desk, today) {
  const result = Object.fromEntries(
    Object.entries(desk.custom).filter(([, v]) => Number.isFinite(v) && validUnit(v))
  )
  for (const [id, key] of Object.entries(desk.offerKeys || {})) {
    const record = latestOffers(desk.stores?.[id] || []).find((t) => t.key === key)
    if (!eligible(record, today) || record.price !== result[id]) delete result[id]
  }
  return result
}
export function newOffer() {
  return {
    base: '',
    channel: '京东',
    condition: '全新',
    shipping: '',
    tax: '',
    discount: '',
    shop: '',
    sellerKind: '未核实',
    pack: '未说明',
    stock: '待确认',
    conditionText: '',
    proof: '',
    warranty: '',
    until: '',
    link: '',
    region: '',
  }
}
export const personalHeader = '商品编号,个人价格,名称,渠道参考价（未税，仅供参考）'
export function personalTemplate(items) {
  const rows = Object.values(items)
    .filter((x) => x.verified)
    .map((x) => {
      const name = String(x.name)
        .replace(/[\r\n]+/g, ' ')
        .replace(/^[\s]*[=+@-]/, (m) => "'" + m)
        .replaceAll('"', '""')
      return [x.id, '', '"' + name + '"', !x.ask && x.channel > 0 ? x.channel : ''].join(',')
    })
  return '\uFEFF' + [personalHeader, ...rows].join('\r\n')
}
export function importImpact(prices, items, custom) {
  const updates = {},
    same = [],
    unchanged = []
  let replaced = 0
  for (const [id, price] of Object.entries(prices)) {
    if (price === items[id].channel && !items[id].ask) {
      same.push(id)
      continue
    }
    if (price === custom[id]) {
      unchanged.push(id)
      continue
    }
    if (Object.hasOwn(custom, id)) replaced++
    updates[id] = price
  }
  return { updates, added: Object.keys(updates).length - replaced, replaced, same, unchanged }
}
export function fromCsv(csv, items) {
  const [header, ...rows] = csv
    .replace(/^\uFEFF/, '')
    .trim()
    .split(/\r?\n/)
  if (![personalHeader, '商品编号,个人价格,名称'].includes(header))
    throw Error('表头不匹配，请使用本页提供的模板。')
  const result = {}
  for (const [i, line] of rows.entries()) {
    if (!line.trim()) continue
    const [id, raw] = line.split(',').map((v) => v.trim().replaceAll('"', ''))
    if (raw === '' || (!raw && items[id])) continue
    if (!Object.hasOwn(items, id) || Object.hasOwn(result, id) || !raw)
      throw Error('第 ' + (i + 2) + ' 行编号无效或重复，未写入。')
    result[id] = settled({ base: raw }).price
  }
  if (!Object.keys(result).length) throw Error('没有填写任何价格，请先在模板第二列输入金额。')
  return result
}
// Named-store observations are kept in entry order. A later offer supersedes
// an earlier one from the same shop, region, packaging and condition.
export function latestOffers(rows) {
  const seen = new Set()
  return rows.filter((row) => {
    if (!row.shop) return true
    const key = JSON.stringify([row.channel, row.shop, row.region || '', row.condition, row.pack || '未说明'])
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}
const columns = [
  '商品编号',
  '完整型号',
  '平台',
  '商家',
  '地区',
  '成色',
  '包装',
  '标价',
  '已确认优惠',
  '运费',
  '额外税费',
  '库存',
  '有效至',
  '保修',
]
const safeCell = (v) =>
  '"' +
  String(v)
    .replace(/^[=+@-]/, "'$&")
    .replaceAll('"', '""') +
  '"'
const legacyColumns = [...columns, '优惠条件或凭据说明', '来源链接']
const retailColumns = [...columns, '优惠条件', '来源链接', '凭据编号']
export function sellerTemplate(items, pilot = false) {
  return (
    '\uFEFF' +
    [
      pilot ? retailColumns : columns,
      ...items.map((x) => [
        x.id,
        x.name,
        '线下',
        '',
        '',
        '全新',
        '未说明',
        '',
        '',
        '',
        '',
        '待确认',
        '',
        '',
        ...(pilot ? ['', '', ''] : []),
      ]),
    ]
      .map((c) => c.map(safeCell).join(','))
      .join('\r\n')
  )
}
export function splitFields(line, sep) {
  const out = []
  let quoted = false,
    buf = ''
  for (let i = 0; i < line.length; i++) {
    const c = line[i]
    if (c === '"') {
      if (quoted && line[i + 1] === '"') {
        buf += '"'
        i++
      } else quoted = !quoted
    } else if (c === sep && !quoted) {
      out.push(buf.trim())
      buf = ''
    } else buf += c
  }
  if (quoted) throw Error('引号不成对，不支持跨行单元格。')
  out.push(buf.trim())
  return out
}
export function parseSeller(text, items, now = new Date(), pilot = false) {
  let required = pilot ? retailColumns : columns
  if (!text.trim() || text.length > 120000) throw Error('请选择不超过 120,000 字的 CSV。')
  const [header, ...lines] = text
    .replace(/^\uFEFF/, '')
    .trimEnd()
    .split(/\r?\n/)
  const sep = header.includes('\t') ? '\t' : ','
  const names = splitFields(header, sep)
  if (pilot && names.join('|') === legacyColumns.join('|')) required = legacyColumns
  if (names.length !== required.length || names.some((name, i) => name !== required[i]))
    throw Error('需要本页的整单模板，请保留表头与编号。')
  if (lines.length > 100) throw Error('每次最多 100 行。')
  const prepared = [],
    seen = new Set()
  for (const [index, line] of lines.entries()) {
    if (!line.trim()) continue
    try {
      const fields = splitFields(line, sep)
      if (fields.length !== required.length) throw Error('列数不符，金额不要带千位逗号。')
      const [
        id,
        name,
        channel,
        shop,
        region,
        condition,
        pack,
        base,
        discount,
        shipping,
        tax,
        stock,
        until,
        warranty,
        conditionText = '',
        link = '',
        proof = '',
      ] = fields
      if (base === '') continue
      if (pilot) {
        if (
          !region ||
          region.length > 30 ||
          !warranty ||
          warranty.length > 70 ||
          pack === '未说明' ||
          stock === '待确认' ||
          !until
        )
          throw Error('请核对地区、包装、保修、库存和有效期。')
        if (!discount || !tax || !shipping) throw Error('优惠、运费和税费需明确，免费请填 0。')
        if (
          (!link && !proof && !(required === legacyColumns && conditionText)) ||
          proof.length > 70 ||
          conditionText.length > 70 ||
          (+discount > 0 && !conditionText)
        )
          throw Error('请保留来源或凭据说明，有优惠时请注明条件。')
      }
      const sku = items.find((x) => x.id === id)
      if (!sku || sku.name.replace(/^[=+@-]/, "'$&") !== name) throw Error('编号或型号与当前采购清单不符。')
      if (!shop || shop.length > 50 || !channel) throw Error('请填写平台和商家，店名限 50 字。')
      const key = JSON.stringify([id, channel, shop, region, pack, condition])
      if (seen.has(key)) throw Error('同一商家和条件的报价重复。')
      seen.add(key)
      const row = normalizeOffer(
        {
          base,
          channel,
          shop,
          region,
          condition,
          pack,
          discount,
          shipping,
          tax,
          stock,
          until,
          warranty,
          conditionText,
          link,
          proof,
        },
        now
      )
      prepared.push({ item: sku, row })
    } catch (err) {
      throw Error('第 ' + (index + 2) + ' 行 · ' + err.message)
    }
  }
  if (!prepared.length) throw Error('请至少填写一行商品标价和商家。')
  return prepared
}
export function storeBaskets(items, stores, today) {
  const groups = new Map()
  for (const item of items) {
    for (const offer of latestOffers(stores?.[item.id] || [])) {
      if (!offer.shop || offer.condition !== '全新') continue
      const label = [offer.channel, offer.shop, offer.region || ''].filter(Boolean).join(' · ')
      const key = JSON.stringify([offer.channel, offer.shop, offer.region || ''])
      if (!groups.has(key)) groups.set(key, { label, offers: new Map() })
      const row = groups.get(key)
      if (!eligible(offer, today) || offer.stock !== '有货') continue
      const choice = row.offers.get(item.id)
      if (!choice) row.offers.set(item.id, offer)
      else if (offer.pack !== choice.pack) row.offers.set(item.id, { ambiguous: true })
    }
  }
  return [...groups.values()]
    .map(({ label, offers }) => {
      const missing = items.filter((x) => !offers.has(x.id) || offers.get(x.id).ambiguous)
      const included = items.filter((x) => offers.has(x.id) && !offers.get(x.id).ambiguous)
      const subtotal = included.reduce((n, x) => n + Math.round(offers.get(x.id).price * 100), 0) / 100
      return { label, missing, included, subtotal, offers, complete: items.length > 0 && !missing.length }
    })
    .sort((a, b) => b.included.length - a.included.length || a.subtotal - b.subtotal)
}
