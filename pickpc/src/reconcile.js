import { MAX_BUDGET } from './budget.js'
import { validUnit, sumYuan } from './input.js'
import { money, names } from './engine.js'
import { splitFields } from './offers.js'

// Only explicit amounts. Bare numbers (including model numbers, capacities, dates or RPM) stay in the description.
const number = '(?:\\d{1,3}(?:,\\d{3})+|0|[1-9]\\d{0,5})(?:\\.\\d{1,2})?'
const label = '(?:单价|到手价|含税价|报价|价格|售价|行金额|金额|小计|单项合计|行合计)'
const suffix = new RegExp(
  '(?:(' + label + ')\\s*[:=]?\\s*¥?\\s*|¥\\s*)(' + number + ')\\s*(?:元|人民币|RMB)?\\s*$',
  'i'
)
const yuanSuffix = new RegExp('(?:^|[\\s:|])(' + number + ')\\s*(?:元|人民币|RMB)\\s*$', 'i')
const feeType =
  /^(装机服务费|装机费|装配费|安装费|运费|快递费|物流费|邮费|开票费|税费|服务费|上门费|已确认优惠|优惠金额|已减|优惠券|整单优惠|优惠|立减|满减)(?:用)?\s*[:=]?\s*/i
const byItself = new RegExp('^¥?\\s*(' + number + ')\\s*(?:元|人民币|RMB)?$', 'i')
export function chargeLine(source) {
  const raw = source.normalize('NFKC').trim()
  const kind = raw.match(feeType)
  if (!kind) return null
  const minus = /优惠|满减|已减|立减/.test(kind[1])
  const rest = raw.slice(kind[0].length).trim()
  const match = rest.replace(minus ? /^[−-]\s*/ : /^\+\s*/, '').match(byItself)
  // A conditional coupon is not an actual reduction. Keep the line visible until the buyer confirms the terms.
  const clear = match && (!minus || /已减|已确认优惠/.test(kind[1]))
  return {
    label: kind[1],
    raw,
    discount: minus,
    amount: clear ? +match[1].replaceAll(',', '') : '',
    review: !clear,
  }
}
export function lineMoney(source) {
  const raw = source.normalize('NFKC').trim()
  const explicit = raw.match(suffix)
  const found = explicit || raw.match(yuanSuffix)
  const empty = { model: raw, amount: '', issue: '' }
  if (!found || !found.index) return empty
  const model = raw.slice(0, found.index).replace(/[\s:|,]+$/, '')
  if (
    !model ||
    /¥|单价|小计|到手价|返点|立减|券|补贴|搭售|每满|满减|返现|退款|换购|满赠|再减|抵扣|加价|差价|优惠|押金|定金|订金|装机费|含运费|预估|每月|分期|运费|另收|缺货|无货|售罄|待询|单号|编号|订单|[0-9]\s*元|(?:19|20)\d{2}[-/]\d\d?[-/]\d\d?/.test(
      model
    )
  )
    return { ...empty, issue: '同一行有多个价格或附加条件，请核对整行金额。' }
  const amount = +(explicit ? found[2] : found[1]).replaceAll(',', '')
  if (!validUnit(amount)) return { model, amount: '', issue: '请填写大于零且最多两位小数的行金额。' }
  if (
    !/行金额|小计|行合计|单项合计/.test(explicit?.[1] || '') &&
    /(?:[x×*]\s*[2-9](?:\D|$)|[2-9]\s*(?:条|块|件|张|根)|数量\s*[:=]?\s*[2-9])/i.test(model)
  )
    return { model, amount: '', issue: '多件商品请填整行合计，不直接采用单价。' }
  return { model, amount, issue: '' }
}

const isNumber = (v) => typeof v === 'number' || typeof v === 'string'
export function reconcile(lines, fees, total) {
  const parts = lines.filter((x) => x.amount !== '' && x.amount != null)
  const unresolved = lines.filter((x) => !x.id)
  const invalid =
    parts.some((x) => !isNumber(x.amount) || !validUnit(x.amount)) ||
    fees.some((x) => x.amount !== '' && !validUnit(x.amount, true)) ||
    (total !== '' && total != null && (!validUnit(total) || Number(total) > MAX_BUDGET))
  const missing = lines.length - parts.length + fees.filter((x) => x.amount === '' || x.amount == null).length
  const items = invalid ? null : sumYuan(parts.map((x) => +x.amount))
  const added = invalid ? null : sumYuan(fees.filter((x) => !x.discount).map((x) => +x.amount || 0))
  const savings = invalid ? null : sumYuan(fees.filter((x) => x.discount).map((x) => +x.amount || 0))
  const sum = invalid ? null : sumYuan([items, added, -savings])
  const complete = !!lines.length && !invalid && !missing && sum > 0
  const delta = complete && validUnit(total) ? sumYuan([+total, -sum]) : null
  return {
    rows: parts.length,
    items,
    added,
    savings,
    missing,
    unresolved: unresolved.length,
    invalid: invalid || (!missing && sum <= 0 && !!lines.length),
    complete,
    sum,
    delta,
  }
}
export function calculationText(lines, fees, total, index, checked) {
  const res = reconcile(lines, fees, total)
  return [
    checked ? '装机雷达 · 商家分项核对' : '装机雷达 · 分项草稿（请复核）',
    ...lines.map(
      (x, i) =>
        i +
        1 +
        '. ' +
        (index[x.id] ? names[index[x.id].cat] + ' ' + index[x.id].name : '型号待确认') +
        '　' +
        (validUnit(x.amount) ? money(+x.amount) : '金额待核')
    ),
    ...fees.map(
      (x) =>
        x.label + ' ' + (validUnit(x.amount, true) ? (x.discount ? '−' : '+') + money(+x.amount) : '金额待核')
    ),
    res.complete ? '按分项合计 ' + money(res.sum) : '金额未齐，不计算整单差额',
    '商家总价 ' + (validUnit(total) ? money(+total) : '未确认'),
    res.delta == null
      ? ''
      : res.delta === 0
        ? '金额相符'
        : '商家总价比明细' + (res.delta > 0 ? '高 ' : '低 ') + money(Math.abs(res.delta)),
    '只核算录入的金额，另行确认包装、成色、库存、运费、发票和售后。',
  ]
    .filter(Boolean)
    .join('\r\n')
}

// A spreadsheet can provide amounts without a currency symbol, but only under explicit headers.
export function fromColumns(table) {
  if (!Array.isArray(table) || table.length < 2 || table.length > 51 || !Array.isArray(table[0])) return null
  const rows = table.map((line) =>
    line.map((v) =>
      String(v ?? '')
        .normalize('NFKC')
        .trim()
    )
  )
  const columns = rows[0].map((s) => s.replace(/[\s()元¥]/g, ''))
  if (columns.includes('商品编号')) return null
  const model = columns.findIndex((x) =>
    /^(型号|配件型号|商品型号|完整型号|产品型号|商品名称|配件名称|名称)$/.test(x)
  )
  const cat = columns.findIndex((x) => /^(品类|类别|配件|分类)$/.test(x))
  const qty = columns.findIndex((x) => /^(数量|件数|个数)$/.test(x))
  const totals = columns
    .map((s, i) => (/^(金额|合价|行金额|小计|行合计|含税小计|到手价)$/.test(s) ? i : -1))
    .filter((i) => i >= 0)
  const units = columns
    .map((s, i) => (/^(单价|含税单价|标价|报价|价格)$/.test(s) ? i : -1))
    .filter((i) => i >= 0)
  const chosen = totals.length ? totals : units
  if (model < 0 || !chosen.length) return null
  if (chosen.length !== 1) throw Error('表格有多列金额，请只保留要比较的行合计或单价列。')
  const output = []
  for (const row of rows.slice(1)) {
    if (!row.some(Boolean)) continue
    const label = row[model] || row[cat] || ''
    const key = (row[cat] || '') + ' ' + (row[model] || '')
    const raw = row[chosen[0]] || ''
    const match = raw.match(byItself)
    const value = match ? match[1].replaceAll(',', '') : ''
    const note = /^(?:总价|合计|总计|应付|商家总价|整机合计)$/.test(label)
      ? '商家总价'
      : feeType.test(label)
        ? label
        : ''
    if (!label) throw Error('有一行缺少型号，请先补齐表格。')
    if (note) {
      output.push(note + ' ' + (value || '待核'))
      continue
    }
    const count = qty < 0 ? '' : row[qty]
    const multiple = !!count && count !== '1'
    const desc = key.trim() + (multiple ? ' 数量 ' + count : '')
    output.push(desc + (value && (!multiple || totals.length) ? ' 行金额 ' + value + ' 元' : ''))
  }
  return output.join('\n')
}
export function fromDelimited(text) {
  const lines = text
    .replace(/^\uFEFF/, '')
    .trimEnd()
    .split(/\r?\n/)
  if (!lines.length || !/[,\t]/.test(lines[0]) || !/(?:型号|名称)/.test(lines[0])) return null
  const sep = lines[0].includes('\t') ? '\t' : ','
  return fromColumns(lines.map((s) => splitFields(s, sep)))
}
