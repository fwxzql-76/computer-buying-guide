// Manufacturer links are signposts, not warranties or seller ratings.
export const support = Object.fromEntries(
  [
    [
      '华硕',
      'https://www.asus.com.cn/support/article/636/',
      '确认购买渠道、附件和凭证，按产品类别检查换新、送修范围。',
    ],
    ['微星', 'https://www.msi.cn/page/warranty', '核对当前型号的保修书、延保登记和个人送修入口。'],
    ['七彩虹', 'https://www.colorful.cn/service/bxtl', '先选择所属产品线，再核对个人送保、凭证和起算日期。'],
    ['影驰', 'https://galax.com/zh/warranty/', '核对地区与经销商条款。中国大陆具体型号须再与本地售后确认。'],
    [
      'Intel',
      'https://www.intel.cn/content/www/cn/zh/support/articles/000024255/processors.html',
      '先分清盒装和散片，整机随附的处理器向整机商确认保修途径。',
    ],
    [
      'AMD',
      'https://www.amd.com/zh-cn/resources/support-articles/warranty/RMA-03.html',
      '该条款适用于盒装处理器。散片、整机和显卡需另核实际服务方。',
    ],
    [
      '金士顿',
      'https://www.kingston.com/cn/company/warranty',
      '确认标签和购买凭证是否完整，再核实二手转让后的适用条件。',
    ],
    [
      '希捷',
      'https://www.seagate.com/cn/zh/support/warranty-and-replacements/',
      '通过厂商页面核对质保状态。仅在厂商页面填写序列号。',
    ],
    [
      '三星',
      'https://semiconductor.samsung.com/consumer-storage/support/warranty/',
      '按固态盘具体型号查看年限与写入量限制。其他品类另查相应条款。',
    ],
  ].map(([name, url, note]) => [name, { url, note }])
)
export function summary(items) {
  const prices = items
    .map((x) => x.channel)
    .filter((n) => n > 0)
    .sort((a, b) => a - b)
  const ruled = items.filter((r) => r.verified)
  return {
    low: prices[0],
    high: prices.at(-1),
    checked: ruled.length,
    eligible: ruled.filter((x) => x.auto !== false && !x.used && x.channel > 0).length,
    links: new Set(items.filter((x) => x.ref && !x.ref.includes('diannaobaojia.com')).map((x) => x.ref)).size,
  }
}
export function seriesList(items) {
  const counts = new Map()
  for (const p of items) {
    const name =
      p.chip ||
      p.socket ||
      p.style ||
      p.name.match(/TUF|ROG|Prime|Ultra|Ventus|星曜|战斧|魔刃|火神|Gaming|海景房|酷鱼|银爵|复仇者|黑刃/i)?.[0]
    if (name) counts.set(name, (counts.get(name) || 0) + 1)
  }
  return [...counts].sort((a, b) => b[1] - a[1]).slice(0, 6)
}
