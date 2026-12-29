import { names, sourceId, rawURL, money } from './engine.js'
import { sumYuan } from './input.js'
import { validDate } from './offers.js'

// Compare the same provider ID AND original display name. A paired memory line owns one source SKU.
export function referenceRows(item, rows) {
  const id = sourceId(item.id)
  return rows.filter(
    (r) => r.id === id && r.cat === item.cat && r.sourceName === (item.sourceName || item.name)
  )
}
export function validReference(r, item) {
  return (
    !r.id ||
    (!!item && item.id === r.id && item.cat === r.cat && r.sourceName === (item.sourceName || item.name))
  )
}
export function ageDays(day, now = new Date()) {
  if (!validDate(day)) return null
  const beijing = new Date(+now + 8 * 3600000).toISOString().slice(0, 10)
  return Math.round((Date.parse(beijing) - Date.parse(day)) / 86400000)
}
export function asOf(day, now) {
  const age = ageDays(day, now)
  return age == null
    ? '日期待核'
    : age < 0
      ? '请检查设备日期'
      : age === 0
        ? '当日快照'
        : age === 1
          ? '前一日报价'
          : '距报价 ' + age + ' 天'
}
export function evidenceFor(x, own, history, refs, desk) {
  const id = sourceId(x.id),
    qty = x.quantity || 1
  const held = own[x.cat] === x.id
  const personal = x.custom && !held
  const raw = x.ask || !x.channel ? null : x.channel
  const selected = held ? 0 : x.price > 0 ? x.price : null
  const key = desk.custom?.[x.id] ? x.id : id
  const store =
    personal && desk.offerKeys?.[key]
      ? desk.stores?.[key]?.find((row) => row.key === desk.offerKeys[key])
      : null
  const label = held
    ? '已有，免购'
    : personal
      ? store?.channel || '个人填写'
      : x.priceHold || x.jump
        ? '报价待核'
        : x.ask || (!raw ? '待询价' : '渠道未税')
  return {
    x,
    id,
    qty,
    held,
    personal,
    selected,
    raw,
    store,
    label,
    points: history[x.id]?.length || 0,
    link: rawURL(x),
    refs: referenceRows(x, refs),
    warning:
      x.priceHold ||
      (x.jump
        ? '与原页或历史参照相差至少 30%，先确认实际售价。'
        : x.used
          ? '含拆封或二手提示，需核对成色和保修。'
          : x.bulk
            ? '工包，须向商家核对保修与附件。'
            : x.note || ''),
  }
}
export function priceLedger(parts, own, history, refs, desk) {
  const lines = Object.keys(names).flatMap((k) =>
    parts[k] ? [evidenceFor(parts[k], own, history, refs, desk)] : []
  )
  const purchases = lines.filter((x) => !x.held)
  const missing = purchases.filter((x) => x.selected == null)
  const manual = purchases.filter((x) => x.personal)
  const channel = purchases.filter((x) => !x.personal && x.raw != null)
  const subtotal = sumYuan(purchases.map((x) => x.selected || 0))
  const baseline = purchases.every((x) => x.raw != null) ? sumYuan(purchases.map((x) => x.raw)) : null
  const diff = missing.length || baseline == null ? null : sumYuan([subtotal, -baseline])
  return {
    lines,
    purchases,
    missing,
    manual,
    channel,
    subtotal,
    baseline,
    diff,
    coverage: purchases.filter((x) => x.refs.some((r) => r.price)).length,
    warning: purchases.filter((r) => r.x.priceHold || r.x.used || r.x.bulk || r.x.jump || r.selected == null),
  }
}
// Only public model information is needed for asking a store. No price, seller or personal information.
export function quoteRequest(ledger) {
  return [
    '您好，想请您按下列清单逐项报价。',
    ...ledger.purchases.map(
      ({ x, qty }, i) => i + 1 + '. ' + names[x.cat] + ' · ' + (x.sourceName || x.name) + ' × ' + qty
    ),
    '请分别写明完整型号、包装、成色、保修、含税单价与现货情况。',
    '请另列运费、装机费、全套到手总价和报价有效期。如需换件，请先确认。',
  ].join('\n')
}
export function ledgerText(ledger, doc, partial = false) {
  return [
    '装机雷达 · 逐项核价单',
    '渠道更新 ' + doc.updated + ' （北京时间）',
    '电脑报价网 · 渠道参考价 / 未税 / 非最终售价。已有件不计入采购。',
    ...ledger.lines.map((r) =>
      [
        names[r.x.cat],
        r.x.name,
        r.label,
        money(r.selected),
        '原渠道 ' + money(r.raw),
        r.id,
        r.link,
        r.warning,
      ]
        .filter(Boolean)
        .join(' ｜ ')
    ),
    (partial || ledger.missing.length ? '已知小计 ' : '采购参考合计 ') + money(ledger.subtotal),
    '单独对照的商家公开样本不计入总额。请向商家另行确认税费、运费与保修。',
  ].join('\n')
}
