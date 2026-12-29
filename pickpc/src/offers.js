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
  if (x.stock === '缺货') return '缺货'
  if (x.until && x.until < today) return '已过期'
  return x.condition === '二手' ? '二手' : '可试算'
}
export function eligible(x, today) {
  return x?.condition === '全新' && x.price > 0 && offerState(x, today) === '可试算'
}
export function effectivePrices(desk, today) {
  const result = { ...desk.custom }
  for (const [id, key] of Object.entries(desk.offerKeys || {})) {
    const record = desk.stores?.[id]?.find((t) => t.key === key)
    if (!eligible(record, today)) delete result[id]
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
    warranty: '',
    until: '',
    link: '',
    region: '',
  }
}
export function fromCsv(csv, items) {
  const [header, ...rows] = csv
    .replace(/^\uFEFF/, '')
    .trim()
    .split(/\r?\n/)
  if (header !== '商品编号,个人价格,名称') throw Error('表头不匹配，请使用本页提供的模板。')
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
