import { clean } from './engine.js'

const field =
  /^(?:[·•\-\s│┃]*)?(?:\[\s*)?(处理器|中央处理器|cpu|显卡|独立显卡|核芯显卡|显示芯片|gpu|主板|主板型号|baseboard|内存(?:条)?|ram|硬盘|主硬盘|固态硬盘|存储|disk|显示器|电源|机箱|散热器|散热)(?:\s*\d{1,2}(?=\s*[:：]))?(?:\s*\])?(?:\s*[:：=]\s*|\s+)(.+)$/i
const privateData =
  /序列号|用户[名帐账]?|主机名|设备标识|机器码|密钥|产品\s*ID|mac\s*地址|主机编号|IP地址|S\/N|serial|uuid|hostname|computername|[A-Z]:\\|@/i

export function importReport(raw) {
  if (!raw.trim() || raw.length > 60000) throw Error('请只粘贴硬件概览，最多 60,000 字。')
  const items = []
  for (const original of raw.split(/[\r\n]+/)) {
    const line = original.normalize('NFKC').replace(/\s+@\s*\d+(?:[.,]\d+)?\s*(?:ghz|mhz)\b/gi, ' ')
    if (privateData.test(line)) continue
    const m = line.trim().match(field)
    if (!m) continue
    const name = m[2].trim().slice(0, 128)
    const cat = [
      ['cpu', /处理器|cpu/i],
      ['gpu', /显卡|gpu|显示芯片/i],
      ['mb', /主板|baseboard/i],
      ['ram', /内存|ram/i],
      ['disk', /盘|存储|disk/i],
      ['monitor', /显示器/],
      ['case', /机箱/],
      ['psu', /电源/],
      ['cooler', /散热/],
    ].find(([, r]) => r.test(m[1]))?.[0]
    if (!name || !cat || items.length >= 40) continue
    const info = cat === 'ram' ? memorySpec(name) : {}
    items.push({ cat, name, spec: '来自导入文本', ...info })
  }
  if (!items.length) throw Error('未读到硬件。请按“处理器 型号”“显卡 型号”每行一件粘贴。')
  return {
    source: '报告导入',
    portable: /笔记本|notebook|laptop|\d{4,5}(?:hx|h|hs|hk|u)\b/i.test(raw),
    system: '',
    items,
  }
}

export const sampleReport =
  '处理器 Intel Core i5-12400F\n主板 华硕 PRIME H610M-K D4\n显卡 NVIDIA GeForce RTX 3050 6GB\n内存 DDR4 16GB\n硬盘 金士顿 NV3 1T NVME\n电源 长城 华夏650HC\n机箱 华硕 A21白色'
// Keep revision, radio and DDR suffixes. Strip only recognized vendor/series or port descriptions.
const makers = [
  ['华硕', /华硕|asustek(?: computer inc\.?)?|asus/i],
  ['微星', /微星|micro-star international|msi/i],
  ['技嘉', /技嘉|gigabyte(?: technology co\.?,? ltd\.?)?/i],
  ['华擎', /华擎|asrock/i],
  ['映泰', /映泰|biostar/i],
  ['影驰', /影驰|galax/i],
]
function boardIdentity(name, brand = '') {
  const maker = makers.find(([, pattern]) => pattern.test(name)) || makers.find(([label]) => label === brand)
  const short = name
    .normalize('NFKC')
    .replace(maker?.[1] || /$^/, '')
    .replace(/^\s*prime\s*/i, '')
    .replace(/[(\s](VGA|HDMI|DP\+|\d\*HDMI).*$/i, '')
    .replace(/DDR([45])/gi, 'D$1')
  return [maker?.[0] || brand, clean(short)]
}
function sameBoard(item, x) {
  const hardwareBrand = makers.find(([, pattern]) => pattern.test(item.spec || ''))?.[0]
  const [maker, a] = boardIdentity(item.name, hardwareBrand)
  const [vendor, b] = boardIdentity(x.name, x.brand)
  return (!maker || !vendor || maker === vendor) && a.length >= 6 && a === b
}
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
export function memorySpec(name) {
  const text = name.normalize('NFKC')
  const ddr = +text.match(/(?:^|[^a-z])ddr\s*([345])/i)?.[1] || null
  const kit = text.match(/(?:^|\D)(\d{1,3})\s*g(?:b)?\s*[×x*]\s*([2-8])(?:\D|$)/i)
  const reversed = text.match(/(?:^|\D)([2-8])\s*[×x*]\s*(\d{1,3})\s*g(?:b)?(?!hz|bit)/i)
  const count = +(kit?.[2] || reversed?.[1] || 1)
  const each = +(kit?.[1] || reversed?.[2] || text.match(/(?:^|\D)(\d{1,3})\s*g(?:b)?(?!hz|bit|\/s)/i)?.[1])
  return { ddr, sticks: count, capacity: each > 0 && each * count <= 512 ? each * count : null }
}
function graphicsCore(value) {
  const t = clean(value)
  return t.match(/rtxpro\d{4}blackwell|rtxa\d{4}|(?:rtx|gtx|rx)\d{4}(?:tisuper|ti|xtx|xt|gre|super)?/)?.[0]
}
// A driver can identify a GPU chip, but cannot certify its board dimensions.
export function possibleMatches(item, items) {
  const processor = processorCode(item.name)
  const gpu = graphicsCore(item.name)
  const deviceText = item.name + ' ' + (item.spec || '')
  if (item.cat === 'gpu' && /laptop|mobile|移动版|笔记本/i.test(deviceText)) return []
  if (item.cat === 'ram' && /lpddr|so[- ]?dimm|笔记本|ecc|rdimm/i.test(deviceText)) return []
  const code = clean(item.name.replace(/\(R\)|\(TM\)/gi, '')).replace(/gb/g, 'g')
  return items
    .flatMap((x) => {
      if (!x.verified || !(x.cat === item.cat || (item.cat === 'disk' && ['ssd', 'hdd'].includes(x.cat))))
        return []
      if (x.cat === 'mb') return sameBoard(item, x) ? [{ x, score: 4 }] : []
      const title = clean(x.name).replace(/gb/g, 'g')
      if (x.cat === 'cpu')
        return processor && processor.full === processorCode(x.code)?.full ? [{ x, score: 3 }] : []
      const chip = x.cat === 'gpu' ? clean(x.chip) : ''
      const memory = reportedVRAM(item)
      if (x.cat === 'gpu' && memory && Math.abs(x.vram - memory) > 0.75) return []
      if (x.cat === 'gpu' && gpu && chip !== gpu) return []
      const specific =
        title.length > 4 && (code.includes(title) || (code.length >= 8 && title.includes(code)))
      const graphics = chip && gpu === chip
      if (x.cat === 'ram') {
        const type = item.ddr || +(item.spec?.match(/\bDDR([345])\b/i)?.[1] || 0)
        const qty = x.quantity || (x.kit ? 2 : 1)
        if (
          (item.capacity && x.capacity !== item.capacity) ||
          (type && type !== x.ddr) ||
          (item.sticks || 1) !== qty
        )
          return []
        if (!specific && (!item.capacity || !type)) return []
        return [{ x, score: specific ? 4 : 1 }]
      }
      const score = specific ? 4 : graphics ? 1 : 0
      return !score ? [] : [{ x, score }]
    })
    .sort((a, b) => b.score - a.score || a.x.price - b.x.price)
    .slice(0, 12)
    .map((v) => v.x)
}

function reportedVRAM(item) {
  const size = item.spec?.match(/专用显存\s*([\d,]+)\s*MiB/i)
  if (size) return +size[1].replaceAll(',', '') / 1024
  const named = item.name.match(/(?:\s|\()(\d{1,2})\s*GB\b/i)
  return named ? +named[1] : null
}
export function comparison(item, x) {
  if (!x) return '清单未列出'
  if (item.cat === 'gpu' && x.chip) {
    const model = graphicsCore(item.name)
    if (/laptop|mobile|移动版|笔记本/i.test(item.name)) return '移动显卡请按整机核对'
    const mb = reportedVRAM(item)
    if (mb && Math.abs(x.vram - mb) > 0.75) return '显存容量可能不同，请核对版本'
    return !model
      ? '请核对显卡版本'
      : model === clean(x.chip)
        ? '核心相符，显存和板卡待核'
        : '显卡核心可能不同'
  }
  if (item.cat === 'cpu' && x.code) {
    if (possibleMatches(item, [x]).length) return '处理器型号相符'
    const from = processorCode(item.name)?.family,
      to = processorCode(x.code)?.family
    if (!from || !to) return '需核对处理器具体型号'
    return from === to ? '需核对处理器后缀' : '处理器型号不同'
  }
  if (item.cat === 'ram' && item.capacity) {
    if (item.ddr && item.ddr !== x.ddr) return '内存代际不同'
    if (item.capacity !== x.capacity) return '本行容量不同，需核对整组内存'
    return '容量相同，需核对代际、条数与具体型号'
  }
  if (item.cat === 'mb' && possibleMatches(item, [x]).length) return '主板型号相近，需核对版本'
  return possibleMatches(item, [x]).length ? '有相近型号，需核对' : '手动核对具体版本'
}
