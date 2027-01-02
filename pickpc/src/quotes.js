import { MAX_BUDGET } from './budget.js'
import { chargeLine, lineMoney } from './reconcile.js'
// Only explicit quote totals get a value. A model, date or order ID is never a price.
const amount = '(?:[¥￥]\\s*)?((?:\\d{1,3}(?:,\\d{3})+|\\d{3,6})(?:\\.\\d{1,2})?)'
const totalPattern = new RegExp(
  '(?:商家总价|报价总额|整机(?:总价|报价|合计)|应付(?:金额)?|总价(?:格)?|合计(?:金额)?|总计|到手价|(?:^|\\s)报价)\\s*(?:为|是|[:：=])?\\s*' +
    amount +
    '\\s*(?:元|人民币|RMB)?(?=$|[\\s,;()])',
  'i'
)
function splitInlineQuote(text) {
  if (/[\r\n;]/.test(text)) return text
  // Do not split '显卡 RTX 5060' into a detached category and an anonymous model.
  // Use named fields first, and only infer model boundaries for unlabelled lists.
  const labelled = text.split(
    /(?:[,、|]\s*|\s+)(?=(?:CPU\b|GPU\b|显卡|处理器|主板|内存|固态(?:硬盘)?|电源|硬盘|机箱|显示器|散热|风冷|水冷|商家总价|整机总价|整机报价|总价|总计|合计|报价(?=\s*[¥￥]?\d)))/i
  )
  const field = /^(?:CPU\b|GPU\b|显卡|处理器|主板|内存|固态|电源|硬盘|机箱|显示器|散热|风冷|水冷)/i
  if (labelled.filter((v) => field.test(v)).length >= 2) return labelled.join('\n')
  if (/[,、|]/.test(text.replace(/(\d),(?=\d{3}(?!\d))/g, '$1'))) return text
  const parts = text
    .replace(
      /\s+(?=(?:CPU|GPU|显卡|处理器|主板|内存|固态|电源|硬盘|机箱|显示器|SSD|散热|风冷|水冷|商家总价|整机总价|整机报价|总价|总计|合计|报价(?=\s*[¥￥]?\d)|i[3579][-\s]?\d{4,5}|r[3579][-\s]?\d{4}|ultra\s*[579]|(?:华硕|微星|技嘉|七彩虹|华擎|铭瑄|影驰|索泰|蓝宝石|映泰)?\s*[abxzh]\d{3}m?|rtx\s*\d{4}|rx\s*\d{4}|gtx\s*\d{4}|(?:8|16|24|32|48|64)\s*g(?:b)?\s*ddr|[1248]\s*t(?:b)?\s*(?:固态|ssd|nvme|机械)|[3-9]\d0\s*w|1\d{3}\s*w))/gi,
      '\n'
    )
    .split('\n')
  const merged = []
  for (const part of parts) {
    const prev = merged.at(-1) || ''
    if (
      /^(?:CPU|GPU|显卡|处理器|内存|主板|固态|电源|硬盘|SSD|散热|机箱|显示器)\s*:?$/i.test(prev) ||
      (/^\d+\s*(?:T|G)B?$/i.test(prev) && /^(?:SSD|固态|内存)/i.test(part))
    )
      merged[merged.length - 1] += ' ' + part
    else merged.push(part)
  }
  return merged.length >= 3 ? merged.join('\n') : text
}
export function parseQuote(input) {
  const raw = input.normalize('NFKC').trim()
  if (!raw) throw Error('先粘贴文字或上传图片。')
  if (raw.length > 15000) throw Error('报价内容过长，请只保留配件和金额。')
  const internal = /装机雷达/.test(raw) && /采购参考合计|电脑报价网.*未税/.test(raw)
  const expanded = internal ? raw : splitInlineQuote(raw)
  const lines = expanded
    .replace(
      /[,、|]\s*(?=(?:CPU|GPU|显卡|处理器|内存|主板|固态|电源|硬盘|机箱|显示器|SSD|散热|总价|总计|合计|报价|商家总价)(?:\s|:|\d))/gi,
      '\n'
    )
    .split(/[\r\n;]+/)
    .map((t) => t.trim())
    .filter(Boolean)
  if (lines.length > 50) throw Error('一次最多核对 50 行。')
  const items = [],
    amounts = [],
    fees = [],
    values = new Set()
  for (let line of lines) {
    if (
      internal &&
      /^(?:装机雷达|游戏娱乐|学习办公|剪辑创作|本地\s*AI|采购参考|已有配件|电脑报价网|有冲突|信息待补全|核对\s*BIOS|渠道参考)/i.test(
        line
      )
    )
      continue
    if (internal && /^(?:ID|1D|编号|商品编号|[a-z]{2,7}[-—])/i.test(line) && items.length) {
      const code = line
        .toLowerCase()
        .replace(/[—–_]/g, '-')
        .match(/(cpu|gpu|mb|ram|ssd|hdd|psu|case|cooler|monitor)\s*-\s*([0-9a-f]{10})(-x2)?/)
      if (code) items[items.length - 1] += ' #' + code[1] + '-' + code[2] + (code[3] || '')
      continue
    }
    if (!internal) {
      const charge = chargeLine(line)
      if (charge) {
        fees.push(charge)
        continue
      }
    }
    let found = line.match(totalPattern)
    if (
      found?.index > 0 &&
      /^(到手价|应付)/.test(found[0]) &&
      !/^(?:全套|整机|合计|本次|整单|总计|最终|实际|订单|商家报价)\s*$/.test(line.slice(0, found.index))
    )
      found = null
    if (found?.index > 0 && /(?:单项|行|小|分项)$/.test(line.slice(0, found.index))) found = null
    if (found) {
      const n = +found[1].replaceAll(',', '')
      if (n > 0 && n <= MAX_BUDGET) values.add(n)
      else values.add(null)
    }
    if (
      /^(?:报价单|(?:商家|店铺)?报价|合计|总价|总计|整机报价|整机合计|整机总价|整机到手价|实际应付|最终应付|整单到手价|应付|到手价|日期|单号|订单号|订单|编号|店铺名|联系方式|客户名称|姓名|时间|地址|联系电话|手机号|电话|商家总价|报价总额|配置清单|序号|演示报价|示例报价)/.test(
        line
      )
    )
      continue
    const item = line
      .slice(0, found?.index ?? line.length)
      .replace(/((?:处理器|CPU)\s*(?:intel\s*)?)[1Il](?=[3579][- ]?\d{4,5}[kf]?\b)/i, '$1i')
      .trim()
    if (item && !(found && /^(?:全套|整机|本次|整单|最终|实际)$/.test(item))) {
      const info = internal ? { model: item, amount: '', issue: '' } : lineMoney(item)
      items.push(info.model)
      amounts.push({ raw: item, amount: info.amount, issue: info.issue })
    }
  }
  return {
    items,
    amounts,
    fees,
    internal,
    total: values.size === 1 ? ([...values][0] ?? '') : '',
    problem:
      values.size > 1
        ? '发现多个总价，请手动确认最终应付金额。'
        : values.has(null)
          ? '总价超出范围，请核对后手动填写。'
          : '',
  }
}
function safeDescription(text) {
  return String(text)
    .replace(/[\r\n]+/g, ' ')
    .replace(
      /https?:\/\/\S+|[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}|(?:\+?86[- ]?)?1[3-9]\d[- ]?\d{4}[- ]?\d{4}\b/gi,
      ''
    )
    .replace(
      /(?:电话|联系人|地址|收货人|序列号|单号|姓名|微信|客户|邮箱|手机号|身份证|设备标识|支付账号|隐私|安全码|提取码|密码|密钥|账号)\s*[:：]?.*$/,
      ''
    )
    .trim()
    .slice(0, 145)
}
export function inquiry(items, questions) {
  const list = items.map(safeDescription).filter(Boolean)
  return [
    '您好，请按以下配置逐项确认完整型号与到手价。',
    ...list.map((n, i) => i + 1 + '. ' + n),
    '',
    ...new Set(questions),
    '请分别注明全新或二手、盒装或散片、发票税费、运费、装机费、保修方式和报价有效期。未经确认请勿替换型号。',
  ].join('\n')
}
