// Keep the model suffix separated from a subsequent core count, clock or the word Processor.
export function processorCode(name) {
  const raw = String(name || '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/\(r\)|\(tm\)|®|™/g, ' ')
    .replace(/amd|intel|英特尔|酷睿|core/g, ' ')
    .replace(/ryzen|锐龙/g, 'r')
    .replace(/[‐‑–—]/g, '-')
  const found = raw.match(
    /(?:^|[^a-z\d])((?:i|r|ultra)\s*[3579])[\s-]*(\d{3,5})(x3d|[a-z]{1,5})?(?![a-z\d])(?:\s+(x3d|kf|ks|hx|hk|hs|gt|k|f|g|x|u|h)\b)?(?:\s+(plus)\b)?/i
  )
  if (!found) return null
  const family = found[1].replace(/\s+/g, '') + found[2]
  return { family, full: family + (found[3] || found[4] || '') + (found[5] || '') }
}
// An exact match keeps variant-bearing +, PRO, XT, Wi-Fi, capacity and packaging labels.
export function identityKey(value) {
  return String(value || '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/(\d+)gb/g, '$1g')
    .replace(/[×*]/g, 'x')
    .replace(/[‐‑–—\s()_:\-/、,\\]/g, '')
}
const prefixes = [
  ['cooler', /^(?:cpu\s*)?(?:散热器|散热|风冷|水冷|冷排|cooler)/i],
  ['hdd', /^(?:机械硬盘|机械盘|hdd)/i],
  ['ssd', /^(?:固态硬盘|固态盘|固态|ssd)/i],
  ['cpu', /^(?:处理器|中央处理器|cpu)/i],
  ['gpu', /^(?:独立显卡|独显|显卡|gpu)/i],
  ['mb', /^(?:主板|motherboard|mb)/i],
  ['ram', /^(?:内存条?|ram)/i],
  ['case', /^(?:机箱|case)/i],
  ['psu', /^(?:电源|psu)/i],
  ['monitor', /^(?:显示器|屏幕|monitor)/i],
]
export function stripCategory(line) {
  const start = line.normalize('NFKC').trim()
  for (const [cat, pattern] of prefixes) {
    const label = start.match(pattern)
    if (label)
      return {
        cat,
        text: start
          .slice(label[0].length)
          .replace(/^\s*[:=/|]\s*/, '')
          .trim(),
      }
  }
  return { cat: '', text: start }
}
// A clipped OCR name may lose a non-numeric leading glyph. Never ignore a different length,
// SKU sequence, capacity or CPU suffix just because the printed identifier looks valid.
export function matchesPrint(record, text) {
  const a = identityKey(text),
    b = identityKey(record.name)
  if (a === b || a === identityKey(record.brand) + b) return true
  if (record.cat === 'cpu') return false
  if (a.length < 10 || Math.abs(a.length - b.length) > 2) return false
  const nums = (s) => (s.match(/\d+/g) || []).join('/')
  return (
    nums(a) === nums(b) && b.endsWith(a) && /^[\u4e00-\u9fff]{1,2}$/.test(b.slice(0, b.length - a.length))
  )
}
