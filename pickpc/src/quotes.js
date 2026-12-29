// Only explicit quote totals get a value. A model, date or order ID is never a price.
const amount = '(?:[¥￥]\\s*)?((?:\\d{1,3}(?:,\\d{3})+|\\d{3,6})(?:\\.\\d{1,2})?)'
const totalPattern = new RegExp(
  '(?:商家总价|报价总额|整机(?:总价|报价|合计)|应付(?:金额)?|总价(?:格)?|合计(?:金额)?|总计|到手价|^报价)\\s*(?:为|是|[:：=])?\\s*' +
    amount +
    '\\s*(?:元|人民币|RMB)?(?=$|[\\s,;()])',
  'i'
)
export function parseQuote(input) {
  const raw = input.normalize('NFKC').trim()
  if (!raw) throw Error('先粘贴文字或上传图片。')
  if (raw.length > 15000) throw Error('报价内容过长，请只保留配件和金额。')
  const lines = raw
    .replace(
      /[,、|]\s*(?=(?:CPU|GPU|显卡|处理器|内存|主板|固态|电源|硬盘|机箱|显示器|SSD|散热|总价|总计|合计|报价|商家总价)(?:\s|:|\d))/gi,
      '\n'
    )
    .split(/[\r\n;]+/)
    .map((t) => t.trim())
    .filter(Boolean)
  if (lines.length > 50) throw Error('一次最多核对 50 行。')
  const items = [],
    values = new Set()
  for (const line of lines) {
    const found = line.match(totalPattern)
    if (found) {
      const n = +found[1].replaceAll(',', '')
      if (n > 0 && n <= 100000) values.add(n)
      else values.add(null)
    }
    if (
      /^(?:报价单|(?:商家|店铺)?报价|合计|总价|总计|整机报价|整机合计|应付|到手价|日期|单号|订单号|编号|店铺名|联系方式|客户名称|时间|地址|联系电话|商家总价|配置清单|序号)/.test(
        line
      )
    )
      continue
    const item = line.slice(0, found?.index ?? line.length).trim()
    if (item) items.push(item)
  }
  return {
    items,
    total: values.size === 1 ? ([...values][0] ?? '') : '',
    problem:
      values.size > 1
        ? '发现多个总价，请手动确认最终应付金额。'
        : values.has(null)
          ? '总价超出范围，请核对后手动填写。'
          : '',
  }
}
export function inquiry(items, questions) {
  const list = items.filter(Boolean)
  return [
    '您好，请按以下配置逐项确认完整型号与到手价。',
    ...list.map((n, i) => i + 1 + '. ' + n),
    '',
    ...new Set(questions),
    '请分别注明全新或二手、盒装或散片、发票税费、运费、装机费、保修方式和报价有效期。未经确认请勿替换型号。',
  ].join('\n')
}
