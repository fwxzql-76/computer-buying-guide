import { brandFor } from './segments.js'
import { processorCode, identityKey, stripCategory, matchesPrint } from './identity.js'
import { findMoney, intent, profiles, budgetChanges } from './needs.js'
export const names = {
  cpu: '处理器',
  gpu: '显卡',
  mb: '主板',
  ram: '内存',
  ssd: '固态硬盘',
  psu: '电源',
  cooler: '散热器',
  case: '机箱',
  monitor: '显示器',
  hdd: '机械硬盘',
}
export const cats = Object.keys(names),
  base = cats.slice(0, 8)
export const scenes = ['游戏娱乐', '学习办公', '剪辑创作', '本地 AI']
export const resolutions = ['1080p', '2K', '4K']
export const initial = {
  budget: 8000,
  use: 0,
  workload: '',
  secondary: -1,
  cuda: true,
  proGPU: false,
  res: 1,
  monitor: false,
  monitorHz: 0,
  hdd: 0,
  cooler: '',
  minM2: 0,
  wifi: false,
  black: false,
  white: false,
  glass: false,
  ram: 16,
  ssd: 1000,
  vram: 0,
  platform: '',
  gpuBrand: '',
  ban: '',
  prefer: '',
  modelGPU: '',
  gpuMemory: 0,
  ddr: 0,
  integrated: false,
  modelCPU: '',
  style: 0,
  fps: 0,
  rt: false,
  quiet: false,
}
export const money = (v) =>
  Number.isFinite(v)
    ? (v < 0 ? '−¥' : '¥') + Math.abs(v).toLocaleString('zh-CN', { maximumFractionDigits: 2 })
    : '—'
export const gpuSource = 'https://www.tomshardware.com/reviews/gpu-hierarchy,4388.html'
export const cpuSource = 'https://www.tomshardware.com/reviews/cpu-hierarchy,4312.html'
export const sourceId = (id) => id.replace(/-x2$/, '')
export const rawURL = (x) => (x.specOnly ? x.ref : 'https://diannaobaojia.com/p/' + sourceId(x.id) + '.html')
// The provider's undated "prev" can differ from the last dated observation.
// Never treat it as yesterday's price or substitute it into a time series.
export function datedChange(row, day, series) {
  if (!row || row.ask || !(row.price > 0) || !Array.isArray(series) || series.length < 2) return null
  const [when, current] = series.at(-1),
    [prior, price] = series.at(-2)
  if (when !== day || current !== row.price || !(price > 0) || !(Date.parse(when) > Date.parse(prior)))
    return null
  const delta = (Math.round(current * 100) - Math.round(price * 100)) / 100
  const mismatch = row.prev > 0 && price !== row.prev
  return {
    day: prior,
    price,
    delta,
    interval: Math.round((Date.parse(when) - Date.parse(prior)) / 86400000),
    mismatch,
  }
}
export function baselineReview(items) {
  const usable = items.filter((x) => !x.quantity && x.dated && x.prev > 0)
  const rows = usable
    .filter((x) => x.dated.mismatch)
    .map((x) => ({
      id: x.id,
      cat: x.cat,
      name: x.name,
      channel: x.channel,
      field: x.prev,
      previousDay: x.dated.day,
      observed: x.dated.price,
      delta: x.dated.delta,
      directionChanged: Math.sign(x.channel - x.prev) !== Math.sign(x.dated.delta),
    }))
  return {
    compared: usable.length,
    different: rows.length,
    direction: rows.filter((r) => r.directionChanged).length,
    rows,
  }
}
// Two identical modules form a procurement line, never a new source SKU.
export function memoryPairs(items, custom = {}) {
  return items
    .filter((x) => x.cat === 'ram' && x.verified && x.pairable && !x.kit && !x.quantity && x.capacity === 32)
    .map((x) => {
      const id = x.id + '-x2',
        label = ' × 2 条（64 GB）'
      return {
        ...x,
        id,
        sourceId: x.id,
        quantity: 2,
        capacity: 64,
        kit: false,
        price: custom[id] || x.price * 2,
        channel: x.channel * 2,
        prev: x.prev ? x.prev * 2 : null,
        dated: x.dated ? { ...x.dated, price: x.dated.price * 2, delta: x.dated.delta * 2 } : null,
        custom: !!custom[id] || x.custom,
        name: x.name + label,
        matchName: identityKey(x.name + label),
        title: x.title + label,
        short: x.short + label,
        key: x.key + '64g64gb双条',
        spec: '32 GB × 2 · 按两条计价',
      }
    })
}
export function historyFor(id, observed) {
  const points = observed[sourceId(id)]
  return id.endsWith('-x2') ? points?.map(([day, value]) => [day, value * 2]) : points
}
export const round = (n) => Math.round(n * 10) / 10
export const clean = (s) =>
  String(s || '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/英特尔/g, 'intel')
    .replace(/锐龙|ryzen/g, 'r')
    .replace(/nvidia|geforce|radeon|intel|amd/g, '')
    .replace(/[\s()×＊*+。·_:,，.—/\\-]/g, '')
export function reviewLevel(row, dated) {
  if (row.ask || !row.price) return ''
  const price = Math.round(row.price * 100)
  let level = ''
  for (const ref of [row.prev, dated?.price]) {
    if (!ref) continue
    const old = Math.round(ref * 100)
    if (price * 10 >= old * 15 || price * 10 <= old * 6) return 'extreme'
    if (Math.abs(price - old) * 10 >= old * 3) level = 'review'
  }
  return level
}
export function inventory(data, custom = {}) {
  return data.items.map((row) => {
    const r = data.rules[row.id],
      verified = r?.sourceName === row.name
    let x = {
      ...row,
      ...(verified ? r : {}),
      verified,
      brand: brandFor(row),
      inferredBrand: !row.brand && brandFor(row) !== '未标品牌',
      channel: row.price,
      matchName: identityKey(row.name),
      custom: !!custom[row.id],
    }
    x.price = x.custom ? custom[x.id] : x.ask ? 0 : row.price
    const description = [row.name, row.brand, row.spec, row.note].join(' ')
    x.used = /二手|拆机|冲新|充新|翻新|拆卡|拆封|矿卡|拆包|返修|官翻|拆(?=$|[\s）)])/u.test(description)
    x.bulk = /工包/.test(description)
    x.dated = datedChange(row, data.date, data.history?.[row.id])
    x.review = reviewLevel(row, x.dated)
    x.jump = !!x.review
    if (r?.derived) {
      const points = data.history?.[row.id] || []
      const last = points.at(-1)
      x.auto = !!(
        r.minimumDays &&
        r.expectedBrand === row.brand &&
        r.expectedSpec === row.spec &&
        verified &&
        row.price > 0 &&
        !row.ask &&
        !x.used &&
        new Set(points.filter(([d, p]) => d <= data.date && Number.isFinite(p) && p > 0).map(([d]) => d))
          .size >= r.minimumDays &&
        last?.[0] === data.date &&
        last?.[1] === row.price
      )
    }
    if (x.jump || x.bulk) x.auto = false
    x.short =
      x.code && x.cat === 'cpu'
        ? x.code
        : x.name
            .replace(/（([^）]*)）/g, (_, text) =>
              ['ssd', 'hdd'].includes(x.cat) && /^\d+\s*[TG]B?$/i.test(text.trim())
                ? ' ' + text.trim() + ' '
                : ''
            )
            .replace(/(双|三)风扇.*$/, '')
            .replace(/盒包|集显|台式机/g, '')
            .trim()
    x.title = (x.short.includes(x.brand) ? '' : x.brand + ' ') + x.short
    x.key = clean([x.name, x.brand, x.code, x.spec, x.chip, x.socket].join(' '))
    return x
  })
}
export function matchQuery(x, s) {
  return s
    .trim()
    .split(/\s+/)
    .every((q) =>
      /^(amd|intel|nvidia)$/i.test(q)
        ? q.toLowerCase() === 'nvidia'
          ? /RTX|GTX/i.test(x.name)
          : x.brand.toLowerCase() === q.toLowerCase() ||
            (q.toLowerCase() === 'amd' && /RX\s?\d/i.test(x.name))
        : x.key.includes(clean(q))
    )
}
export function parseWish(s) {
  s = s.normalize('NFKC')
  if (/5090\s*(?:d|ti|super|24\s*g|laptop|移动|笔记本)/i.test(s))
    return { unsupported: '当前台式机仅支持 RTX 5090 FE 32 GB，D 版、移动版或其他规格不能套用公版参数。' }
  if (/(?:不要|不考虑|排除|不需要|不用|不想要?)\s*(?:英伟达|nvidia)?\s*(?:rtx\s*)?5090/i.test(s))
    return { unsupported: '要排除 5090，请清除显卡指定或更换系列。' }
  if (
    /(?:^|[^\d零〇一二两三四五六七八九十百千万])[一二两三四五六七八九]{2}[千万]/.test(s) ||
    /(?:\d{3,6}|\d+(?:\.\d+)?[k千万]|[一二两三四五六七八九][千万][零一二三四五六七八九]?)\s*(?:元|块)?\s*(?:到|至|[~\-—])\s*(?:\d{3,6}|\d+[k千万]|[一二两三四五六七八九][千万])/i.test(
      s
    )
  )
    return { unsupported: '预算是一个区间，请只写最高可接受金额，例如 6000 元。' }
  if (/(?:不要|不用|排除|拒绝|不考虑)\s*(?:rtx|gtx|rx|i[3579]|r[3579]|[34]0[6789]0|50[56789]0)/i.test(s))
    return { unsupported: '请到「详细需求」选择需要的系列，暂不自动判断排除的具体型号。' }
  if (/(?:想|要|配|接受|可以用|考虑|来一套)(?:用)?二手/.test(s) && !/不要二手|不接受二手|不考虑二手/.test(s))
    return { unsupported: '自动方案不使用未核实的二手报价。可去行情雷达比较二手记录或使用模拟区。' }
  const price = findMoney(s)
  const request = intent(price.text)
  if (request.flags.unsupported) return { unsupported: request.flags.unsupported }
  const t = request.text.replace(/[，。]/g, ' '),
    o = { ...request.flags }
  if (price.conflict != null) return { unsupported: '发现多个预算金额，请保留一个总预算，或直接填写数字。' }
  if (price.budget != null) o.budget = price.budget
  if (
    /(?:我有|已有|已经有|手上有|自带|复用|保留)[^想要买选换，。！？,;]{0,16}(?:显卡|独显|rtx|rx\s*\d|内存|主板|处理器|cpu|硬盘|电源|机箱|(?:50[5-9]0|40[6-9]0|30[5-9]0)(?:ti)?)/i.test(
      s.replace(
        /(?:我有|已有|已经有|手上有|自己有|自带|保留|复用)(?:一台|一个|了)?\s*(?:\d+寸\s*)?(?:[24]k\s*)?(?:显示器|屏幕)(?!\s*(?:和|及|、))/gi,
        ' '
      )
    )
  )
    return { unsupported: '已有配件需要核对具体型号，去「升级旧电脑」勾选保留项，避免重复计费。' }
  if (
    price.budget == null &&
    !budgetChanges(s).length &&
    /(?:预算|总价)\s*(?:为|约|是|在)?\s*[\d一二两三四五六七八九十]/.test(t)
  )
    return { unsupported: '没读懂预算，请用数字填写，例如 6000 元。' }
  if (/1080|(?:^|\D)[24]k|1440|2160/.test(t))
    o.res = /(?:^|\D)4k|2160/.test(t) ? 2 : /(?:^|\D)2k|1440/.test(t) ? 1 : 0
  if (/只要主机|仅主机/.test(t)) o.monitor = false
  if (/白色|纯白|全白/.test(t)) o.white = true
  if (/黑色/.test(t)) {
    o.white = false
    o.glass = false
    o.black = true
  }
  if (o.white) o.black = false
  if (/海景/.test(t)) {
    o.glass = true
    if (!/黑色/.test(t) && !o.black) {
      o.white = true
      o.black = false
    }
  }
  if (/安静|静音|噪音|低功耗/.test(t)) o.quiet = true
  if (/英特尔|intel|锐龙|amd|am5/i.test(t))
    o.platform = /intel|英特尔/i.test(t) ? 'Intel' : /am5/.test(t) ? 'AM5' : 'AMD'
  if (/英伟达|n\s*卡|nvidia|cuda/.test(t)) o.gpuBrand = 'RTX'
  if (/a\s*卡/.test(t)) o.gpuBrand = 'RX'
  if (/cuda/.test(t)) o.cuda = true
  if (o.gpuBrand === 'RX' || /rocm|vulkan/.test(t)) o.cuda = false
  const hdd = t.match(/([1248])\s*tb?\s*(?:机械|仓库盘|hdd)|(?:机械(?:硬盘|盘)?|仓库盘|hdd)\s*([1248])\s*tb?/)
  if (hdd) o.hdd = +(hdd[1] || hdd[2]) * 1000
  const rad = t.match(/(240|360)\s*(?:一体)?水冷|水冷\s*(240|360)/)
  if (/风冷|水冷/.test(t)) o.cooler = rad ? rad[1] || rad[2] : t.includes('水冷') ? 'liquid' : 'air'
  const hz = t.match(/(60|75|100|120|144|165|180|200|240|360)\s*hz/)
  if (hz) o.monitorHz = +hz[1]
  const disk = t.replace(hdd?.[0] || '', '').match(/(?:^|\D)([124])\s*t(?:b|\b|固态|硬盘)/),
    m = t.match(/(?:内存|\bram)\s*(16|24|32|48|64)\s*g|(16|24|32|48|64)\s*g(?:b)?\s*内存/),
    v = t.match(/显存\s*(8|12|16|24|32|48)\s*g|(8|12|16|24|32|48)\s*g(?:b)?\s*显存/),
    fps = t.match(/(\d{2,3})\s*(帧|fps)/)
  if (disk) o.ssd = +disk[1] * 1000
  if (m) o.ram = +(m[1] || m[2])
  else {
    const bareRam = t.match(/(?:^|[ ,、+])(16|24|32|48|64)\s*gb?(?=\s*[,、+]|$)/)
    if (bareRam && !/(?:rtx|rx|gtx|显卡|显存|[na]\s*卡|50[5-9]0|40[6-9]0)/.test(t)) o.ram = +bareRam[1]
  }
  if (v) o.vram = +(v[1] || v[2])
  if (fps) o.fps = +fps[1]
  if (/性价比|省钱/.test(t)) o.style = 1
  if (/性能优先/.test(t)) o.style = 2
  if (/升级空间/.test(t)) o.style = 3
  if (/ddr\s*[45]/.test(t)) o.ddr = +t.match(/ddr\s*([45])/)[1]
  const bare = t.match(
    /(?:^|\s|\+)(50[5-9]0|40[6-9]0|90[67]0|30[5-9]0)\s*(ti|xtx|xt|gre|super)?(?=\s*(?:\d{1,2}\s*g|显卡|\+|$))/
  )
  const wantGPU =
    t.match(
      /(?:rtx|rx|gtx)\s*[- ]?(\d{4})\s*(ti|xtx|xt|gre|super)?|(?:要|配|选|用|显卡|锁定|上|换成)\s*(50[5-9]0|40[6-9]0|90[67]0|30[5-9]0)\s*(ti|xtx|xt|gre|super)?/i
    ) || bare
  if (wantGPU) {
    const n = wantGPU[1] || wantGPU[3],
      suffix = wantGPU[2] || wantGPU[4]
    const core =
      (wantGPU[0]
        .trim()
        .match(/^(rtx|gtx|rx)/i)?.[1]
        .toUpperCase() || (n[0] === '9' ? 'RX' : 'RTX')) +
      ' ' +
      n +
      (suffix ? ' ' + (suffix === 'ti' ? 'Ti' : suffix.toUpperCase()) : '')
    const tail = t.slice(wantGPU.index + wantGPU[0].trimEnd().length)
    if (
      /^\s*(?:super|xtx|ti|gre)/.test(tail) ||
      (/^[a-z0-9]/.test(tail) &&
        !/^(?:(?:6|8|12|16|20|24|32)\s*g|[24]k|1080p|1440p|2160p|\d{2,3}hz|gpu)/.test(tail))
    )
      return { unsupported: '显卡完整后缀或容量未能核实，请保留准确的系列与版本。' }
    o.modelGPU = core
    o.integrated = false
    const size = t
      .slice(wantGPU.index + wantGPU[0].length)
      .match(/^\s*[-/（(]?\s*(6|8|12|16|20|24|32)\s*g(?:b)?(?!\s*内存)/)
    o.gpuMemory = size ? +size[1] : 0
    if (core.startsWith('RX')) o.cuda = false
    if (t.match(/amd\s*(显卡|rx)/)) o.platform = ''
  }
  if (/(?:^|[^\d])5090(?!\d)/.test(price.text) && !wantGPU && !/(?:预算|元|块钱?)\s*5090|5090\s*元/.test(s)) {
    o.modelGPU = 'RTX 5090'
    o.gpuMemory = 32
    o.integrated = false
  }
  if (o.modelGPU === 'RTX 5090' && o.gpuMemory && o.gpuMemory !== 32)
    return { unsupported: 'RTX 5090 FE 为 32 GB，请核实显卡版本。' }
  const pro = t.match(/\brtx\s*(?:pro\s*(4000|4500|5000)|a\s*(5000))\b/i)
  if (pro) {
    o.modelGPU = pro[1] ? 'RTX PRO ' + pro[1] + ' Blackwell' : 'RTX A5000'
    o.use ??= 3
    o.gpuBrand = 'RTX'
  }
  if (/(?:考虑|接受|允许|可以用|可以接受)专业卡/.test(t) && !/不.{0,6}专业卡/.test(t)) o.proGPU = true
  if (/不.{0,6}专业卡/.test(t)) o.proGPU = false
  const cpuId = processorCode(t)
  if (cpuId) {
    const parts = cpuId.full.match(/^(i|r|ultra)([3579])(.+)$/)
    o.modelCPU =
      (parts[1] === 'i'
        ? 'i' + parts[2] + '-'
        : parts[1] === 'r'
          ? 'R' + parts[2] + ' '
          : 'Ultra ' + parts[2] + ' ') + parts[3].toUpperCase()
  } else if (/(?:[ir][3579]|ryzen\s*[3579]|锐龙\s*[3579]|ultra\s*[579])\s*[- ]?\d{3,}/i.test(t)) {
    return { unsupported: '处理器型号后缀未能核实，请检查完整型号。' }
  } else {
    const rest = wantGPU ? t.slice(0, wantGPU.index) + ' ' + t.slice(wantGPU.index + wantGPU[0].length) : t
    const shortCPU = rest.match(/(?:^|\D)(\d{4,5}(?:x3d|kf|ks|gt|xt|x|k|f))(?=\s|[，。+]|$|[\u4e00-\u9fff])/i)
    if (shortCPU) o.modelCPU = shortCPU[1].toUpperCase()
  }
  if (o.modelGPU === 'RTX 5090') o.gpuMemory = 32
  if (o.integrated || /(?:只用|只要|使用)核显|核显办公/.test(t)) {
    o.use ??= 1
    o.gpuBrand = ''
    o.modelGPU = ''
    o.gpuMemory = 0
    o.integrated = true
    o.fps = 0
    o.vram = 0
  }
  if (/(?:笔记本|轻薄本|游戏本)/.test(t)) o.unsupported = '当前只支持台式主机，不能以台式机参数代替笔记本。'
  return o
}
export const rates = (g, o) => (o.rt ? g?.rt : g?.fps)?.[o.res] || 0
export const draw = (a, g) => (a?.watts || 0) + (g?.watts || 0) + 65
export const psNeed = (a, g) => Math.max(g?.power || 0, Math.ceil((draw(a, g) * 1.25) / 50) * 50)
const v = (x, y) => x?.verified && y?.verified
function fitsProcessor(code, requested) {
  const full = processorCode(requested)
  return full ? processorCode(code)?.full === full.full : code.split(/[- ]/).pop().toUpperCase() === requested
}
export function conflicts(c, o = {}) {
  const { cpu: a, gpu: g, mb: m, ram: r, case: b, psu: p, cooler: h, monitor: l } = c
  const errors = [],
    warnings = [],
    missing = []
  function fail(keys, s) {
    errors.push({ keys, s })
  }
  for (let k of [...base, ...(o.monitor ? ['monitor'] : []), ...(o.hdd ? ['hdd'] : [])]) {
    if (!c[k] && !(k === 'gpu' && a?.igpu)) missing.push(names[k])
  }
  for (const x of Object.values(c).filter(Boolean)) {
    if (x.specOnly)
      warnings.push(
        'RTX 5090 FE 仅核对公版规格，须确认 600 W PCIe 5 线材或四根独立 8-pin 转接线、侧板余量和库存。'
      )
    if (x.derived) warnings.push(names[x.cat] + '按渠道原文提取，需复核厂商规格与实际兼容。')
    if (!x.verified) warnings.push(names[x.cat] + '仅有报价，需人工核对 ' + x.name)
    if (x.priceHold) warnings.push(x.priceHold)
    if (x.bulk) warnings.push(names[x.cat] + '为工包，请单独确认配件、保修与成色。')
    if (x.jump) warnings.push('单项价格与原页或历史参照价相差至少 30%，请先向商家核实。')
    if (x.used) warnings.push('来源含拆封、拆机或二手等提示，请核对成色和保修。')
  }
  if (g?.workstation)
    warnings.push('专业卡裸包，须核对工作站版、成色、保修、驱动和供电转接线，不能用服务器版替代。')
  if (v(a, m) && a.socket !== m.socket)
    fail(['cpu', 'mb'], a.socket + ' 处理器无法装入 ' + m.socket + ' 主板。')
  if (v(r, m) && r.ddr !== m.ddr) fail(['mb', 'ram'], 'DDR' + r.ddr + ' 内存与 DDR' + m.ddr + ' 插槽不匹配。')
  if (v(m, b) && m.size === 'ATX' && b.size === 'MATX')
    fail(['mb', 'case'], 'ATX 大板超出这款机箱的主板规格。')
  if (v(g, b) && g.length > b.limit)
    fail(
      ['gpu', 'case'],
      '显卡长 ' + g.length + ' mm，机箱限长 ' + b.limit + ' mm，超出 ' + (g.length - b.limit) + ' mm。'
    )
  if (v(h, b) && h.radiator && !b.top?.includes(h.radiator))
    fail(['cooler', 'case'], '未核到机箱顶部可装 ' + h.radiator + ' mm 冷排，请改用已确认的冷排或风冷。')
  if (v(h, a) && h.sockets && !h.sockets.includes(a.socket))
    fail(['cooler', 'cpu'], '散热器扣具与平台不匹配。')
  if (h?.ramClearance && r)
    warnings.push('散热器标称内存净空 ' + h.ramClearance + ' mm。内存更高时，请核对风扇上移后的整塔高度。')
  if (b?.psuLimit && p) warnings.push('机箱电源限长 ' + b.psuLimit + ' mm，请核对电源本体与模组线折弯空间。')
  if (h?.radiator) warnings.push('冷排按顶部安装筛选，需核对厚度、主板散热装甲和内存避让。')
  if (v(m, r) && !supportsMemory(m, r))
    fail(
      ['mb', 'ram'],
      r.derived && [24, 48].includes(r.capacity)
        ? '请换用已核对插槽数、单槽容量至少 48 GB 的 DDR5 主板。'
        : '内存容量或所需插槽数超出主板已知上限。'
    )
  if (r?.derived && [24, 48].includes(r.capacity))
    warnings.push('24 / 48 GB 单条内存请先核对主板 BIOS 与内存支持清单，标称频率不保证能开启。')
  if (r?.quantity === 2)
    warnings.push(
      '64 GB 按两条同型号 32 GB 计算。请核实同批次、主板插槽、CPU 及内存兼容表，不能保证超频稳定。'
    )
  if (o.minM2 && m?.verified && !(m.m2 >= o.minM2)) fail(['mb'], '未确认主板有足够的 M.2 插槽。')
  if (m?.m2) warnings.push('主板有 ' + m.m2 + ' 个 M.2 插槽，核实协议、CPU 限制与 SATA 通道共享。')
  if (c.hdd) warnings.push('机械硬盘需确认 3.5 英寸盘位、SATA 接口与电源线。')
  if (
    o.cooler &&
    h?.verified &&
    !(o.cooler === 'liquid' ? !!h.radiator : o.cooler === 'air' ? !h.radiator : h.radiator === +o.cooler)
  )
    fail(['cooler'], '与指定散热方式不符。')
  if (o.hdd && c.hdd?.verified && c.hdd.gb < o.hdd) fail(['hdd'], '机械硬盘容量不足。')
  if (b?.fans == null && b) warnings.push('机箱风扇数量待核，留意是否需要另购。')
  if (v(h, b) && h.height > b.height)
    fail(['cooler', 'case'], '散热塔高 ' + h.height + ' mm，机箱限高 ' + b.height + ' mm。')
  if (p?.verified && a?.verified && (!g || g.verified) && p.power < psNeed(a, g))
    fail(
      ['psu', 'gpu', 'cpu'],
      '电源 ' + p.power + ' W 低于本方案建议 ' + psNeed(a, g) + ' W，需更换或重新核算。'
    )
  if (v(a, h) && a.watts > h.cooling * 55 + 95)
    warnings.push('处理器功耗预留较高，建议升级散热并确认功耗墙。')
  if (v(a, m) && a.watts > boardMax(m)) warnings.push('高负载供电余量需复核，优先选择更高规格的供电。')
  if (v(p, g) && g.pins === '16-pin' && !p.modern)
    warnings.push('需核对原生 16-pin 线材或随卡转接线及独立供电线数量。')
  if (g?.pins?.includes('3 ×')) warnings.push('需要三个 8-pin，逐一确认电源线材与接口数量。')
  if (!g && a?.verified && !a.igpu) fail(['cpu', 'gpu'], '处理器没有核显，必须配独立显卡才有正常视频输出。')
  if (g && b && v(g, b) && b.limit >= g.length && b.limit - g.length <= 15)
    warnings.push('显卡与机箱标称余量只有 ' + (b.limit - g.length) + ' mm，请确认风扇及前置冷排位置。')
  if (r?.verified && !r.kit && !r.quantity)
    warnings.push('当前内存为单条。核显和部分游戏更看重带宽，可比较同容量双条套装并核对插槽。')
  if (o.use === 3 && o.cuda !== false && g && !/^(RTX|GTX)/.test(g.chip || ''))
    fail(['gpu'], '未确认支持 CUDA，请选 NVIDIA 显卡或关闭 CUDA 限制。')
  if (o.wifi && m?.verified && !m.wifi) fail(['mb'], '当前主板没有满足内置 Wi-Fi 要求。')
  if (o.black && b?.verified && b.white) fail(['case'], '机箱不符合黑色要求。')
  if (o.white && b?.verified && !b.white) fail(['case'], '机箱不符合指定的白色外观。')
  if (o.glass && b?.verified && b.style !== 'glass') fail(['case'], '机箱不符合海景房要求。')
  if (r?.verified && r.capacity < o.ram) fail(['ram'], '内存低于要求的 ' + o.ram + ' GB。')
  if (c.ssd?.verified && c.ssd.gb < o.ssd) fail(['ssd'], '硬盘低于要求的 ' + o.ssd + ' GB。')
  if (o.platform && a?.verified && a.brand !== o.platform && a.socket !== o.platform)
    fail(['cpu'], '处理器不符合指定平台。')
  if (o.integrated && g) fail(['gpu'], '指定只用核显，请移除独立显卡。')
  if (o.gpuMemory && g?.vram !== o.gpuMemory) fail(['gpu'], '显存容量与指定显卡版本不符。')
  if (o.ddr && r?.ddr !== o.ddr) fail(['ram'], '不符合指定内存代际。')
  if (o.modelGPU && g?.verified && g.chip !== o.modelGPU) fail(['gpu'], '与指定的显卡核心不符。')
  if (o.modelCPU && a?.verified && !fitsProcessor(a.code, o.modelCPU)) fail(['cpu'], '与指定的处理器不符。')
  if (o.gpuBrand && g?.verified && !g.chip.startsWith(o.gpuBrand)) fail(['gpu'], '显卡系列不符。')
  if (o.vram && (!g || (g.verified && g.vram < o.vram))) fail(['gpu'], '显存不满足 ' + o.vram + ' GB 要求。')
  if (o.fps && rates(g, o) < o.fps) fail(['gpu'], '没有达到所选综合帧率门槛的依据。')
  if (o.monitor && o.monitorHz && l?.verified && !(l.hz >= o.monitorHz))
    fail(['monitor'], '未确认显示器达到目标刷新率。')
  if (o.monitor && l?.verified && l.res !== o.res) warnings.push('显示器与目标分辨率不一致。')
  if (v(a, m)) warnings.push('装机前核对主板 CPU 支持列表和 BIOS 版本、内存兼容表、散热扣具与机箱风扇。')
  if (g) warnings.push('还需确认插槽厚度、侧板线材净距和电源接头。')
  return { errors, warnings, missing }
}
export const cost = (x, own = {}) =>
  Object.entries(x).reduce((s, [k, r]) => s + (r && own[k] !== r.id ? Math.round(r.price * 100) : 0), 0) / 100
const addPrice = (a, b) => (Math.round(a * 100) + Math.round(b * 100)) / 100
const boardMax = (m) => [0, 155, 205, 260][m?.boardClass] || 0
const cap = (n) => Math.min(1, Math.max(0, n))
export function benefit(c, o) {
  const a = c.cpu,
    g = c.gpu,
    m = c.mb
  const fps = rates(g, o),
    game = a?.game || 0,
    multi = a?.multi || 0
  const raster = g ? (fps ? Math.sqrt(fps / [166.9, 128.3, 77.4][o.res]) * 100 : 0) : 0
  const gb = g?.vram || 0
  const ai = cap(gb / 16) * 60 + cap((gb - 16) / 16) * 15 + cap((gb - 32) / 16) * 8 + 0.25 * raster
  const render = multi * 0.57 + raster * 0.23 + cap((g?.vram || 0) / 16) * 20
  const daily = Math.min(85, game * 1.6) + Math.min(15, multi * 0.55)
  const task = profiles[o.workload]?.use === o.use ? o.workload : ''
  const cpuWeight = profiles[task]?.cpu ?? 0.28
  const work = [
    raster * (1 - cpuWeight) + game * cpuWeight,
    task === 'daily'
      ? daily
      : task === 'code'
        ? daily * 0.28 + multi * 0.72
        : daily * 0.47 + multi * 0.46 + game * 0.07,
    task === 'render' ? multi * 0.25 + raster * 0.45 + cap(gb / 16) * 30 : render,
    ai * 0.85 + multi * 0.15,
  ]
  const main =
    o.secondary >= 0 && o.secondary !== o.use ? work[o.use] * 0.8 + work[o.secondary] * 0.2 : work[o.use]
  const mem = cap((c.ram?.capacity || 0) / (o.use === 1 ? 16 : 32)),
    disk = cap((c.ssd?.gb || 0) / (o.use === 1 ? 1000 : 2000))
  const platform = (m?.socket === 'AM5' ? 4 : 0) + (m?.wifi ? 1.2 : 0) + (m?.boardClass || 0) * 0.6
  return {
    score: round(
      main * 0.78 +
        resources(o, c.ram?.capacity || 0, 0).memory +
        resources(o, 0, c.ssd?.gb || 0).storage +
        platform * 0.8
    ),
    fps,
    game,
    multi,
    mem,
    disk,
    platform,
  }
}
// The first GB matter most; large builds retain smaller gains for project files and concurrent tasks.
// No bonus for price itself. A light office profile deliberately stops at everyday requirements.
function resources(o, ram, gb) {
  const light = o.use === 1 && o.workload === 'daily'
  const extra = o.use !== 0 && !light
  return {
    memory:
      11 * cap(ram / (o.use === 1 ? 16 : 32)) +
      (extra ? (o.use === 1 ? 4 * cap((ram - 16) / 16) : 0) + 5 * cap((ram - 32) / 32) : 0),
    storage:
      5 * cap(gb / (o.use === 1 ? 1000 : 2000)) +
      (extra ? (o.use === 1 ? 2 * cap((gb - 1000) / 1000) : 0) + 2.5 * cap((gb - 2000) / 2000) : 0),
  }
}
// Keep only non-dominated candidates. Monotonic constraints are resolved before each merge.
function skyline(list) {
  list.sort((a, b) => a.cost - b.cost || b.u - a.u)
  let peak = -Infinity
  const ok = []
  for (const x of list)
    if (x.u > peak + 1e-7) {
      peak = x.u
      ok.push(x)
    }
  return ok
}
const supportsMemory = (m, r) =>
  (!(r.derived && [24, 48].includes(r.capacity)) || (m.ddr === 5 && m.dimm > 0 && m.maxRam / m.dimm >= 48)) &&
  (!m.maxRam || r.capacity <= m.maxRam) &&
  (!m.dimm || m.dimm >= (r.kit || r.quantity === 2 ? 2 : 1))
export function frontier(items, o, locks = {}, own = {}, reuse = {}) {
  if (
    ((o.use !== 0 && o.workload !== 'daily') ||
      o.ram > 32 ||
      locks.ram?.endsWith('-x2') ||
      reuse.ram?.endsWith('-x2')) &&
    !items.some((x) => x.quantity === 2)
  )
    items = [...items, ...memoryPairs(items)]
  const groups = {},
    expense = (x) => (!x || own[x.cat] === x.id || reuse[x.cat] === x.id ? 0 : x.price)
  const pref = (x) => (!x ? 0 : (o.prefer === x.brand ? 1 : 0) + (o.white && x.white ? 0.75 : 0))
  const valid = (key, fn = () => true) =>
    items.filter(
      (x) =>
        x.cat === key &&
        x.verified &&
        (!locks[key] ? x.auto !== false && !x.used && x.brand !== o.ban : locks[key] === x.id) &&
        (x.price > 0 || own[key] === x.id) &&
        fn(x)
    )
  groups.cpu = valid(
    'cpu',
    (x) =>
      (!o.integrated || x.igpu) &&
      (!o.platform || x.brand === o.platform || x.socket === o.platform) &&
      (!o.modelCPU || fitsProcessor(x.code, o.modelCPU))
  )
  groups.mb = valid('mb', (x) => (!o.wifi || x.wifi) && (!o.minM2 || x.m2 >= o.minM2))
  groups.ram = valid('ram', (x) => (!o.ddr || x.ddr === o.ddr) && x.capacity >= o.ram)
  groups.ssd = valid('ssd', (x) => x.gb >= o.ssd)
  groups.cooler = valid(
    'cooler',
    (x) =>
      !o.cooler ||
      (o.cooler === 'air' ? !x.radiator : o.cooler === 'liquid' ? !!x.radiator : x.radiator === +o.cooler)
  )
  groups.case = valid(
    'case',
    (x) => (!o.black || !x.white) && (!o.white || x.white) && (!o.glass || x.style === 'glass')
  )
  groups.psu = valid('psu')
  groups.gpu = valid(
    'gpu',
    (g) =>
      (!g.specOnly || o.modelGPU === g.chip || locks.gpu === g.id) &&
      (!g.workstation || locks.gpu === g.id || (o.use === 3 && o.proGPU)) &&
      (o.use !== 3 || o.cuda === false || /^(RTX|GTX)/.test(g.chip)) &&
      (!o.gpuMemory || o.gpuMemory === g.vram) &&
      (!o.modelGPU || g.chip === o.modelGPU) &&
      (!o.gpuBrand || g.chip.startsWith(o.gpuBrand)) &&
      g.vram >= o.vram &&
      rates(g, o) >= o.fps
  )
  if (
    !groups.gpu.length &&
    !o.modelGPU?.includes('5090') &&
    !o.integrated &&
    o.use === 3 &&
    !o.proGPU &&
    (o.vram > 16 || /^RTX (?:PRO|A\d)/.test(o.modelGPU))
  )
    return {
      list: [],
      reason: '已核消费卡没有满足高显存要求的型号。当前另有裸包专业卡，需要你先确认是否纳入。',
    }
  groups.monitor =
    o.monitor || locks.monitor
      ? valid('monitor', (x) => !o.monitor || (x.res === o.res && (!o.monitorHz || x.hz >= o.monitorHz)))
      : [null]
  if (o.integrated && locks.gpu) return { list: [], reason: '核显模式与锁定的独显冲突，请解除其中一项。' }
  if (o.integrated && (o.fps || o.vram || o.gpuBrand || o.modelGPU))
    return { list: [], reason: '核显模式无法同时满足独立显卡的条件。' }
  if (o.integrated) groups.gpu = [null]
  if (
    o.use === 1 &&
    ![0, 2, 3].includes(o.secondary) &&
    !locks.gpu &&
    !o.gpuBrand &&
    !o.modelGPU &&
    !o.vram &&
    !o.fps &&
    !o.rt
  )
    groups.gpu = groups.cpu.some((a) => a.igpu) ? [null] : groups.gpu
  if (locks.hdd || o.hdd) groups.hdd = valid('hdd', (x) => !o.hdd || x.gb >= o.hdd)
  for (let [k, rows] of Object.entries(groups))
    if (!rows.length && k === 'gpu' && o.modelGPU === 'RTX 5090')
      return {
        list: [],
        reason: 'RTX 5090 FE 需要单独核价。请填写实际报价或选择已有显卡，并核对显存、品牌与锁定条件。',
      }
    else if (!rows.length)
      return {
        list: [],
        reason:
          names[k] +
          (k === 'gpu' && o.modelGPU
            ? ' ' + o.modelGPU + (o.gpuMemory ? ' ' + o.gpuMemory + ' GB' : '')
            : k === 'cpu' && o.modelCPU
              ? ' ' + o.modelCPU
              : '') +
          '没有符合条件的已核对选项。请放宽要求或解除锁定。',
      }
  const pack = (k, x, u) => ({ parts: { [k]: x }, cost: expense(x), u: u + pref(x) })
  function join(a, b) {
    const rows = []
    for (const x of a)
      for (const y of b)
        rows.push({ cost: addPrice(x.cost, y.cost), u: x.u + y.u, parts: { ...x.parts, ...y.parts } })
    return skyline(rows)
  }
  const mem = groups.ram.map((x) =>
    pack(
      'ram',
      x,
      resources(o, x.capacity, 0).memory +
        (x.kit || x.quantity === 2 ? (o.integrated || o.workload === 'esports' ? 2 : 0.5) : 0)
    )
  )
  const storage = skyline(groups.ssd.map((x) => pack('ssd', x, resources(o, 0, x.gb).storage)))
  let misc = join(
    storage,
    skyline(
      groups.monitor.map((x) => pack('monitor', x, o.use === 0 || !x?.hz ? 0 : cap((x.hz - 60) / 120) * 1.8))
    )
  )
  if (groups.hdd)
    misc = join(
      misc,
      groups.hdd.map((x) => pack('hdd', x, 0))
    )
  const basis = new Map(),
    cool = new Map(),
    power = new Map(),
    cases = new Map()
  function boards(a, size) {
    const key = a.socket + size + '-' + a.watts
    if (!basis.has(key)) {
      const rows = []
      for (const m of groups.mb) {
        if (a.socket !== m.socket || a.watts > boardMax(m) || (size === 'MATX' && m.size === 'ATX')) continue
        const merit = benefit({ mb: m }, o).platform * (o.style === 3 ? 2.5 : 0.8)
        for (const r of mem)
          if (r.parts.ram.ddr === m.ddr && supportsMemory(m, r.parts.ram))
            rows.push({
              cost: addPrice(r.cost, expense(m)),
              u: r.u + merit + pref(m),
              parts: { mb: m, ram: r.parts.ram },
            })
      }
      basis.set(key, skyline(rows))
    }
    return basis.get(key)
  }
  // The rest of the build depends on clearance classes, not on the exact
  // millimetre length. Memoize each legal case set and merge it with PSU once.
  const lengths = [...new Set(groups.case.map((b) => b.limit))].sort((a, b) => a - b)
  const assemblies = new Map()
  const bestAtCost = new Map()
  let combos = 0
  for (const a of groups.cpu)
    for (const g of groups.gpu) {
      if (!g && !a.igpu) continue
      const need = psNeed(a, g),
        modern = g?.pins === '16-pin' || g?.pins?.includes('3 ×')
      const pkey = need + ':' + modern
      if (!power.has(pkey))
        power.set(
          pkey,
          skyline(
            groups.psu
              .filter((x) => x.power >= need && (!modern || x.modern))
              .map((x) => pack('psu', x, o.style === 3 ? x.power / 400 : 0))
          )
        )
      const supplies = power.get(pkey)
      if (!supplies.length) continue
      const ckey = [a.socket, a.watts, lengths.findIndex((n) => n >= (g?.length || 0))].join('-')
      if (!cases.has(ckey)) {
        const sides = []
        for (const b of groups.case) {
          if (g && g.length > b.limit) continue
          const parts = boards(a, b.size)
          if (!parts.length) continue
          const ckey2 = [a.watts, a.socket, b.height, ...(b.top || [])].join('-')
          if (!cool.has(ckey2))
            cool.set(
              ckey2,
              skyline(
                groups.cooler
                  .filter(
                    (x) =>
                      (x.radiator ? b.top?.includes(x.radiator) : x.height <= b.height) &&
                      (!x.sockets || x.sockets.includes(a.socket)) &&
                      a.watts <= x.cooling * 55 + 95
                  )
                  .map((x) => pack('cooler', x, o.quiet ? x.cooling * 0.65 : 0))
              )
            )
          for (const v of join(parts, cool.get(ckey2)))
            sides.push({
              parts: { ...v.parts, case: b },
              u: v.u + pref(b),
              cost: addPrice(v.cost, expense(b)),
            })
        }
        cases.set(ckey, skyline(sides))
      }
      const b = cases.get(ckey)
      if (!b.length) continue
      const util = benefit({ cpu: a, gpu: g }, o).score + pref(a) + pref(g) - (o.quiet ? draw(a, g) / 55 : 0)
      const fixed = addPrice(expense(a), expense(g))
      const key = ckey + '|' + pkey
      if (!assemblies.has(key)) assemblies.set(key, join(join(b, supplies), misc))
      for (const combo of assemblies.get(key)) {
        combos++
        const price = addPrice(combo.cost, fixed),
          u = combo.u + util
        if ((bestAtCost.get(price)?.u ?? -Infinity) >= u) continue
        bestAtCost.set(price, { combo, a, g, cost: price, u })
      }
    }
  const list = skyline([...bestAtCost.values()]).map(({ combo, a, g, cost, u }) => {
    const parts = { ...combo.parts, cpu: a, gpu: g }
    for (const k of Object.keys(parts)) if (!parts[k]) delete parts[k]
    return { parts, cost, u }
  })
  // Storage utility saturates at 2 TB. Keep separately validated larger drives
  // available for a second pass, without changing the CPU/GPU frontier.
  const storageOptions =
    o.use === 0 && !locks.ssd && !own.ssd && !reuse.ssd
      ? groups.ssd
          .filter((x) => x.gb >= 4000 && !x.bulk && !x.jump && !x.used)
          .sort((a, b) => a.price - b.price || b.gb - a.gb)
      : []
  const qualityCases =
    !locks.case && !own.case && !reuse.case
      ? groups.case
          .filter((x) => x.price >= 180 && x.price <= 650 && !x.bulk && !x.used && !x.jump)
          .sort((a, b) => a.price - b.price)
      : []
  const qualityCoolers =
    !locks.cooler && !own.cooler && !reuse.cooler
      ? groups.cooler
          .filter((x) => x.price >= 140 && x.price <= 500 && !x.bulk && !x.used && !x.jump)
          .sort((a, b) => (b.cooling || 0) - (a.cooling || 0) || a.price - b.price)
      : []
  return {
    list,
    usage: o.use,
    storageOptions,
    qualityCases,
    qualityCoolers,
    preferences: o,
    combos,
    reason: !combos ? '没有同时满足接口、供电、空间及锁定条件的组合。试试解锁配件或放宽品牌限制。' : '',
  }
}
export function choose(f, budget, mode = 0) {
  if (!f?.list?.length || !Number.isFinite(+budget) || budget <= 0) return null
  const viable = f.list.filter((x) => x.cost <= budget)
  if (!viable.length) return null
  const best = viable.at(-1),
    loss = [1.5, 9, 0, 1][mode] ?? 1.5
  let selected = viable.find((x) => x.u >= best.u - loss)
  if (f.usage === 1 && mode === 0) return viable.find((x) => x.u >= best.u - 0.55)
  if (mode === 0 && f.storageOptions?.length && selected.parts.ssd?.gb === 2000) {
    const before = selected.parts.ssd
    const drive = f.storageOptions.find((x) => x.gb >= 2 * before.gb)
    if (drive) {
      const extra = addPrice(drive.price, -before.price)
      const cost = addPrice(selected.cost, extra)
      // Do not move down a CPU or GPU tier, or charge over 15% extra for capacity.
      if (cost <= budget && extra > 0 && extra <= selected.cost * 0.15)
        selected = {
          ...selected,
          cost,
          parts: { ...selected.parts, ssd: drive },
          storageUpgrade: { before, extra },
        }
    }
  }
  if (mode === 0 && budget >= 25000 && selected.cost >= 21000)
    return shellUpgrade(f, selected, budget) ?? selected
  return selected
}

// Both automatic upgrades and the optional button use the same filtered candidates.
// Preserve previously owned items and never charge them again.
export function shellUpgrade(f, selected, budget) {
  if (!selected || !Number.isFinite(+budget)) return null
  const parts = { ...selected.parts }
  const changed = {}
  let total = selected.cost
  for (const key of ['case', 'cooler']) {
    const current = parts[key]
    if (!current || current.price >= (key === 'case' ? 150 : 120)) continue
    const candidates = key === 'case' ? f.qualityCases : f.qualityCoolers
    const next = candidates?.find((item) => {
      if (item.price <= current.price || addPrice(total, item.price - current.price) > budget) return false
      if (
        key === 'cooler' &&
        (!parts.cpu || item.cooling <= current.cooling || parts.cpu.watts > item.cooling * 55 + 95)
      )
        return false
      if (key === 'case' && item.limit < current.limit && item.height < current.height) return false
      return !conflicts({ ...parts, [key]: item }, f.preferences).errors.length
    })
    if (!next) continue
    total = addPrice(total, next.price - current.price)
    parts[key] = next
    changed[key] = next.id
  }
  return Object.keys(changed).length ? { ...selected, parts, cost: total, shellChanges: changed } : null
}

// Only matched rows with sufficient metadata contribute to the known part of a score.
export function assess(c, o, quoted = 0, own = {}, best = null, partial = false) {
  const check = conflicts(c, o),
    amount = cost(c, own),
    b = benefit(c, o)
  const need = base
    .filter((k) => k !== 'gpu' || !c.cpu?.igpu || o.use !== 1 || c.gpu)
    .concat(o.monitor ? ['monitor'] : [])
    .concat(o.hdd || c.hdd ? ['hdd'] : [])
  const missing = need.filter((k) => !c[k] || !c[k].verified || (!c[k].price && own[k] !== c[k].id))
  // A missing quote line does not prove a part is absent from the PC.
  if (partial) check.errors = check.errors.filter((issue) => issue.keys.every((k) => c[k]?.verified))
  const complete = !missing.length
  const paid = quoted > 0 ? quoted : amount
  const rows = []
  function item(label, max, ready, value, why) {
    rows.push({ label, max, value: ready ? Math.round(cap(value) * max) : null, why })
  }
  const full = (...ks) => ks.every((k) => !missing.includes(k))
  const fit =
    o.use === 1
      ? cap(b.game / 48)
      : o.use === 2
        ? cap(b.multi / 54) * 0.65 + cap((c.gpu?.vram || 0) / 12) * 0.35
        : o.use === 3
          ? cap((c.gpu?.vram || 0) / 16)
          : cap(b.fps / (o.fps || 60))
  item(
    '用途匹配',
    25,
    full('cpu', 'gpu', 'ram') && (o.use !== 0 || b.fps > 0),
    fit * 0.8 + b.mem * 0.2,
    '按所选用途的目标能力与内存容量估计'
  )
  item(
    '预算与价格',
    25,
    complete && amount > 0,
    Math.min(cap(o.budget / paid), cap(amount / paid)) *
      (best ? Math.min(1, (b.score || 1) / (benefit(best.parts, o).score || 1)) : 1),
    '与预算、有效报价合计及可行备选比较，不含服务费'
  )
  // This is a relative headroom indicator, never a claim about measured bottlenecks.
  const raster = c.gpu?.fps?.[o.res] || (o.use === 1 || o.use === 2 ? c.gpu?.fps?.[0] || 0 : 0)
  const gpuDemand = (raster / [166.9, 128.3, 77.4][o.res]) * [75, 62, 46][o.res]
  const inference = o.use === 3
  const nonGamingFallback = (o.use === 1 || o.use === 2) && !!c.gpu && !raster
  const balance =
    inference || nonGamingFallback
      ? cap(b.multi / 54)
      : !c.gpu
        ? 1
        : raster
          ? cap(b.game / Math.max(1, gpuDemand))
          : 0
  item(
    '搭配均衡',
    15,
    full('cpu', 'gpu', 'mb', 'ssd') &&
      (inference || nonGamingFallback
        ? b.multi > 0 && !!boardMax(c.mb) && !!c.cpu?.watts && !!c.ssd?.gb && (!inference || !!c.gpu?.vram)
        : !c.gpu || !!raster),
    b.disk * 0.3 + 0.35 * cap(boardMax(c.mb) / c.cpu?.watts) + 0.35 * balance,
    inference
      ? '按处理器多线程分档、主板供电余量和存储容量估计。显存计入用途匹配，未测算推理速度'
      : '按板卡余量、存储及分辨率下的显卡参考与处理器分档估计，非瓶颈实测'
  )
  item(
    '规格适配',
    15,
    complete || check.errors.length,
    !check.errors.length ? 1 : 0,
    '只覆盖已建规则，仍需人工确认线材、扣具与 BIOS'
  )
  item(
    '散热供电',
    10,
    full('cooler', 'psu', 'cpu', 'gpu'),
    0.5 * cap((c.cooler?.cooling * 55 + 95) / c.cpu?.watts) + 0.5 * cap(c.psu?.power / psNeed(c.cpu, c.gpu)),
    '采用保守功耗预留值，非实测'
  )
  item(
    '扩展余量',
    5,
    full('mb', 'psu', 'cpu', 'gpu'),
    cap((b.platform + 1) / 7) * 0.6 + cap((c.psu?.power - psNeed(c.cpu, c.gpu)) / 150) * 0.4,
    '主板平台分档及电源余量'
  )
  item(
    '外观与偏好',
    5,
    full('case', 'mb', 'cpu', 'gpu'),
    (!o.white || c.case?.white) && (!o.glass || c.case?.style === 'glass') && (!o.wifi || c.mb?.wifi)
      ? o.quiet
        ? cap(350 / draw(c.cpu, c.gpu))
        : 1
      : 0,
    '只核对已填写偏好，低功耗作为静音潜力参考'
  )
  let low = rows.reduce((s, x) => s + (x.value || 0), 0),
    unclear = rows.reduce((s, x) => s + (x.value == null ? x.max : 0), 0)
  return {
    ...check,
    missing: missing.map((k) => names[k]),
    amount,
    b,
    rows,
    low,
    high: low + unclear,
    score: check.errors.length ? '需调整' : unclear ? low + '–' + (low + unclear) : String(low),
    complete,
  }
}
export function suggest(line, list) {
  const printed = line.match(/#([a-z]{2,7}-[a-f0-9]{10}(?:-x2)?)\s*$/i)
  if (printed) line = line.slice(0, printed.index)
  line = line.replace(/\s*[￥¥]\s*\d[\d.,]*\s*元?\s*$/, '').trim()
  const { cat, text } = stripCategory(line)
  const fast = (r, score = 990) => ({ r, score, exact: !printed, conflict: !!printed })
  if (printed) {
    const row = list.find((x) => x.id === printed[1].toLowerCase())
    if (row && cat === row.cat && matchesPrint(row, text)) return [{ r: row, score: 999, exact: true }]
  }
  const s = clean(line).replace(/(\d+)gb/g, '$1g')
  if (!s) return []
  const direct = text.match(
    /^(?:https?:\/\/)?diannaobaojia\.com\/p\/([a-z]+-[a-z0-9]+)\.html(?:[?#][^\s]*)?$/i
  )
  if (direct) {
    const item = list.find((x) => x.id === direct[1].toLowerCase())
    return item && (!cat || cat === item.cat) ? [fast(item, 999)] : []
  }
  if (/https?:\/\//i.test(line)) return []
  const allKey = identityKey(line),
    shortKey = identityKey(text)
  const full = list.filter((x) => {
    const label = x.matchName || identityKey(x.name)
    if (!label) return false
    if (label === allKey) return true
    if (cat && x.cat !== cat) return false
    return label === shortKey || (shortKey.endsWith(label) && shortKey === identityKey(x.brand) + label)
  })
  if (full.length) return full.slice(0, 6).map((x) => fast(x))
  const processor = processorCode(text)
  const forced =
    cat ||
    [
      ['hdd', /机械硬盘|机械盘|^hdd/i],
      ['cooler', /散热|水冷|风冷/],
      ['case', /机箱|海景房/],
      ['mb', /主板|^mb|[abxzh]\d{3}m?|h610|z790/i],
      ['gpu', /显卡|^gpu|rtx|gtx|\brx\s*\d{4}/i],
      ['psu', /电源|^psu|\d{3}w/i],
      ['monitor', /显示器|屏幕/],
      ['ram', /内存|ddr|^ram/i],
      ['ssd', /ssd|固态|硬盘|nvme/i],
      ['cpu', /cpu|处理器|锐龙|ryzen|^i[3579]|^r[3579]/i],
    ].find((z) => z[1].test(line))?.[0]
  const multiCPU =
    (text.match(/(?:[ir]\s*[3579]|ryzen\s*[3579]|ultra\s*[579])\s*[- ]?\d{3,5}/gi) || []).length > 1
  const wantServerRam = /ecc|recc|服务器|笔记本|so-?dimm|2rx4/i.test(line)
  const isServerOrLaptopRam = (r) =>
    r.cat === 'ram' &&
    !wantServerRam &&
    /ecc|recc|2rx4|pc[345]-\d{4}[pr]|服务器|笔记本|so-?dimm/i.test(r.name)
  const matched = []
  for (const r of list) {
    if (forced && r.cat !== forced) continue
    if (isServerOrLaptopRam(r)) continue
    const n = clean(r.name).replace(/(\d+)gb/g, '$1g'),
      code = clean(r.code).replace(/gb$/, 'g')
    let score = 0,
      exact = false
    const boardSKU = r.cat === 'gpu' && r.name.match(/(?:DUAL|PRIME|TUF|ATS)-(?:RTX|RX)[A-Za-z0-9-]+/i)?.[0]
    const branded = !!clean(r.brand) && s.includes(clean(r.brand))
    if (boardSKU && clean(text) === clean(r.brand + boardSKU)) {
      score = 240 + boardSKU.length
      exact = true
    } else if (
      processor &&
      !multiCPU &&
      code &&
      r.cat === 'cpu' &&
      processor.full === processorCode(r.code)?.full
    ) {
      score = 180 + code.length
      exact = !/二手|拆机|工包|翻新|散片|原盒|盒装/.test(text) && !r.used
    } else {
      const digits = s.match(/\d{3,5}[afxk]?/g) || []
      const model = digits.some((x) => r.key.includes(x))
      if (!model && !branded && !s.includes(n)) continue
      score = model ? 30 : 0
      if (branded) score += 20
      if (code && s.includes(code)) score += 50
      const terms = s.match(/[a-z]{2,}|[\u4e00-\u9fff]{2,4}|\d{1,4}[gtw]/g) || []
      for (const q of terms) if (n.includes(q)) score += 8
      for (let i = 0; i < s.length - 2; i++) if (n.includes(s.slice(i, i + 3))) score += 2
      // Penalize Ti/XT/Super mismatch when user explicitly named a non-Ti/non-XT GPU
      if (r.cat === 'gpu') {
        const wantTi = /ti\b|ti\d/.test(s),
          isTi = /ti\b|ti\d/i.test(n)
        if (!wantTi && isTi) score -= 24
        if (wantTi && !isTi) score -= 24
      }
      if (r.verified) score += 6
    }
    if (score > 15) matched.push({ r, score, exact: exact && !printed, conflict: !!printed })
  }
  // Fallback generic spec suggestions (e.g. "RTX5060Ti 16G", "32G DDR5", "1T固态", "650W电源", "内存 32GB")
  if (!matched.length && forced) {
    const capGb = +(s.match(/(\d{1,3})g/)?.[1] || 0)
    const capTb = +(s.match(/(\d)t/)?.[1] || 0)
    const ddr = +(s.match(/ddr([45])|d([45])/)?.[1] || s.match(/ddr([45])|d([45])/)?.[2] || 0)
    const watts = +(s.match(/(\d{3,4})w/)?.[1] || 0)
    const gpuNum = s.match(/(?:rtx|rx|gtx)?(\d{4})(ti|xt|gre)?/)?.[0] || ''
    const fallback = list
      .filter((r) => {
        if (r.cat !== forced || !r.price || r.used || r.bulk || isServerOrLaptopRam(r)) return false
        if (forced === 'gpu' && gpuNum) {
          const wantTi = /ti/.test(s),
            wantXt = /xt/.test(s)
          const rn = clean(r.name + ' ' + (r.chip || ''))
          return (
            rn.includes(gpuNum.replace(/^(?:rtx|rx|gtx)/, '')) &&
            (!capGb || r.vram === capGb || rn.includes(capGb + 'g')) &&
            wantTi === /ti/.test(rn) &&
            wantXt === /xt/.test(rn)
          )
        }
        if (forced === 'ram')
          return (
            (!capGb || r.capacity === capGb || clean(r.name).includes(capGb + 'g')) && (!ddr || r.ddr === ddr)
          )
        if (forced === 'ssd') {
          const needGb = capTb ? capTb * 1000 : capGb
          return !needGb || r.gb === needGb || clean(r.name).includes(capTb ? capTb + 't' : capGb + 'g')
        }
        if (forced === 'psu') return !watts || r.power === watts || clean(r.name).includes(watts + 'w')
        return false
      })
      .sort((a, b) => +b.verified - +a.verified || a.price - b.price)
      .slice(0, 6)
      .map((r) => ({ r, score: 25, exact: false, conflict: false }))
    if (fallback.length) return fallback
  }
  return matched.sort((a, b) => b.score - a.score || +b.r.verified - +a.r.verified).slice(0, 6)
}
export function med(arr) {
  const x = arr.slice().sort((a, b) => a - b)
  return x.length ? (x[Math.floor(x.length / 2)] + x[Math.floor((x.length - 1) / 2)]) / 2 : null
}
export function trend(arr) {
  const values = arr.map((x) => x[1]),
    cur = values.at(-1)
  if (!arr.length) return null
  const percentile = Math.round((values.filter((y) => y < cur).length * 100) / values.length)
  const low = Math.min(...values),
    high = Math.max(...values)
  return {
    cur,
    mid: med(values),
    low,
    high,
    percentile,
    advice:
      arr.length < 7
        ? '记录尚少，先核对零售价'
        : high === low
          ? '观察期报价持平'
          : cur === low
            ? '处于记录低点'
            : percentile > 75
              ? '处于相对高位'
              : percentile <= 25
                ? '低于多数历史报价'
                : '接近常见区间',
  }
}
// Use only actual observations from each seven-calendar-day window.
// Compare to the same target day for both rules. Never infer a missing future price.
export function forecast(arr, horizon = 7) {
  if (arr.length < 20 || !Number.isInteger(horizon) || horizon < 1) return null
  const days = arr.map(([d]) => Date.parse(d) / 86400000)
  const mapped = new Map(days.map((d, i) => [d, arr[i][1]]))
  const errors = [],
    naive = []
  let near = 0,
    at = 0,
    latest = [],
    exactImprovement = 0
  for (let i = 0; i < arr.length; i++) {
    while (days[at] < days[i] - 6) at++
    latest = arr.slice(at, i + 1).map((x) => x[1])
    if (latest.length < 3) continue
    const target = days[i] + horizon
    const shift = [0, -1, 1].find((diff) => target + diff > days[i] && mapped.has(target + diff))
    if (shift == null || target > days.at(-1)) continue
    if (shift !== 0) near++
    const truth = mapped.get(target + shift)
    errors.push(Math.abs(med(latest) - truth))
    naive.push(Math.abs(arr[i][1] - truth))
    if (!shift) exactImprovement += naive.at(-1) - errors.at(-1)
  }
  if (errors.length < 8) return null
  const mean = (a) => round(a.reduce((s, x) => s + x, 0) / a.length)
  const mae = mean(errors),
    base = mean(naive)
  const delta = errors.sort((a, b) => a - b)[Math.ceil(errors.length * 0.9) - 1]
  return {
    n: errors.length,
    near,
    mae,
    base,
    point: latest.length >= 3 ? med(latest) : null,
    delta,
    observed: latest.length,
    ok:
      latest.length >= 3 &&
      mae < base &&
      delta > 0 &&
      errors.length - near >= 6 &&
      exactImprovement > 0 &&
      near * 2 <= errors.length,
  }
}
export function unionHistory(keys, hist) {
  if (!keys.length) return []
  const maps = keys.map((k) => new Map(historyFor(k, hist) || []))
  return [...maps[0].keys()]
    .filter((d) => maps.every((m) => m.has(d)))
    .sort()
    .map((d) => [d, maps.reduce((s, m) => s + Math.round(m.get(d) * 100), 0) / 100])
}
