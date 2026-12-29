import { clean } from './engine.js'

const field =
  /^(?:[·•\-\s│┃]*)?(?:\[\s*)?(处理器|中央处理器|cpu|显卡|独立显卡|核芯显卡|显示芯片|gpu|主板|主板型号|baseboard|内存(?:条)?|ram|硬盘|主硬盘|固态硬盘|存储|disk|显示器|电源|机箱|散热器|散热)(?:\s*\d{1,2}(?=\s*[:：]))?(?:\s*\])?(?:\s*[:：=]\s*|\s+)(.+)$/i
const privateData =
  /序列号|用户[名帐账]?|主机名|设备标识|机器码|密钥|产品\s*ID|mac\s*地址|主机编号|IP地址|S\/N|serial|uuid|hostname|computername|[A-Z]:\\|@/i

export function importReport(raw) {
  if (!raw.trim() || raw.length > 60000) throw Error('请只粘贴硬件概览，最多 60,000 字。')
  const items = []
  for (const line of raw.split(/[\r\n]+/)) {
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
    items.push({ cat, name, spec: '来自导入文本' })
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
  const [maker, a] = boardIdentity(item.name)
  const [vendor, b] = boardIdentity(x.name, x.brand)
  return (!maker || !vendor || maker === vendor) && a.length >= 6 && a === b
}
function processorModel(name) {
  const s = clean(name.replace(/\(R\)|\(TM\)/gi, ''))
  return s.match(/(?:[ir][3579]\d{4,5}|ultra[579]\d{3})/)?.[0]
}
// A driver can identify a GPU chip, but cannot certify its board dimensions.
export function possibleMatches(item, items) {
  const code = clean(item.name.replace(/\(R\)|\(TM\)/gi, '')).replace(/gb/g, 'g')
  return items
    .flatMap((x) => {
      if (!x.verified || !(x.cat === item.cat || (item.cat === 'disk' && ['ssd', 'hdd'].includes(x.cat))))
        return []
      if (x.cat === 'mb') return sameBoard(item, x) ? [{ x, score: 4 }] : []
      const title = clean(x.name).replace(/gb/g, 'g')
      const cpu = x.cat === 'cpu' ? clean(x.code) : ''
      const chip = x.cat === 'gpu' ? clean(x.chip) : ''
      const memory = reportedVRAM(item)
      if (x.cat === 'gpu' && memory && Math.abs(x.vram - memory) > 0.75) return []
      const specific =
        title.length > 4 && (code.includes(title) || (code.length >= 8 && title.includes(code)))
      const processor =
        cpu && new RegExp(cpu + '(?![a-z0-9])').test(code.replace(/processor$|cpu$|withradeongraphics$/, ''))
      const graphics = chip && new RegExp(chip + '(?!ti|super|xt|[0-9]{4})').test(code)
      const ram =
        x.cat === 'ram' && item.capacity === x.capacity && !x.kit && item.spec?.includes('DDR' + x.ddr)
      const score = x.cat === 'cpu' ? (processor ? 3 : 0) : specific ? 4 : graphics || ram ? 1 : 0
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
  const name = clean(item.name)
  if (item.cat === 'gpu' && x.chip) {
    const model = name.match(/(?:rtx|gtx|rx)\d{4}(?:ti|xtx|xt|gre|super)?/)?.[0]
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
    const from = processorModel(item.name),
      to = processorModel(x.code)
    if (!from || !to) return '需核对处理器具体型号'
    return from === to ? '需核对处理器后缀' : '处理器型号不同'
  }
  if (item.cat === 'mb' && possibleMatches(item, [x]).length) return '主板型号相近，需核对版本'
  return possibleMatches(item, [x]).length ? '有相近型号，需核对' : '手动核对具体版本'
}
