export function brandFor(row) {
  const brand = row.brand
    ?.trim()
    .replace(/^Intel .*/, 'Intel')
    .replace(/^AMD .*/, 'AMD')
  if (brand && brand !== '(空)') return brand
  return row.cat === 'monitor' && /^AGP?(?:27|32|45|49)\d[A-Z]/i.test(row.name) ? 'AOC' : '未标品牌'
}

export function mainstream(x) {
  if (!x.channel || x.ask || x.used || x.bulk || x.workstation || x.priceHold || x.jump) return false
  const raw = [x.name, x.note, x.spec].join(' ')
  if (
    /裸包|拆机|翻新|二手|工包|充新|工作站|矿卡|至强|Xeon|\bE5[- ]|X(?:79|99)|DDR[23]\b|DDR4\s*(?:2133|2400)|(?:2133|2400)\w*\s*DDR4/i.test(
      raw
    )
  )
    return false
  if (x.cat === 'gpu') return /(?:RTX\s*[345]\d{3}|RX\s*[6789]\d{3}|Arc\s*[AB]\d{3})/i.test(raw)
  if (x.cat === 'cpu') return /LGA\s*(1700|1851)|AM[45]|Ultra|锐龙|Ryzen|i[3579][ -]1[234]\d{3}/i.test(raw)
  return true
}
