// Financial amounts are parsed separately so "4K" cannot also set resolution.
const digits = { 零: 0, 〇: 0, 一: 1, 二: 2, 两: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 }
const units = { 十: 10, 百: 100, 千: 1000, 万: 10000, k: 1000, w: 10000 }
export function yuan(value) {
  const raw = String(value)
    .toLowerCase()
    .replace(/\s|,/g, '')
    .replace(/[零〇一二两三四五六七八九]/g, (d) => digits[d])
    .replace('点', '.')
    .replace(
      /(^|万)([1-9]?)十([0-9]?)(?=[万千百]|$)/g,
      (_, prefix, n, d) => prefix + (10 * Number(n || 1) + Number(d || 0))
    )
    .replace(/(^|万)十/, (_, prefix) => prefix + '1十')
  let subtotal = 0,
    total = 0,
    last = 1
  const parts = [...raw.matchAll(/(\d+(?:\.\d+)?)([十百千万kw]?)/g)]
  if (!parts.length || parts.map((m) => m[0]).join('') !== raw) return NaN
  for (const [, n, u] of parts) {
    if (u === '万' || u === 'w') {
      total += (subtotal + Number(n)) * 10000
      subtotal = 0
      last = 10000
      continue
    }
    // 一万五 / 六千五, but 六千零五 is 6005.
    const factor = units[u] || (last >= 100 && n.length === 1 ? last / 10 : 1)
    if (u && last > 1 && factor >= last) return NaN
    subtotal += Number(n) * factor
    last = factor
  }
  return Math.round(total + subtotal)
}
const token =
  '[0-9零〇一二两三四五六七八九十百千万]+(?:[.点][0-9零〇一二两三四五六七八九]+)?(?:\\s*[千万kw])?'
const movement =
  /(?:再|还可以|还能|能不能)?((?<!最)多花|多出|增加|加价|加上|添上|添|加|补|凑|攒|提高|拔高|拉高|少花|减少|降低|省下?|减掉|减|砍掉|砍|缩减|缩|扣除|扣|压低|降|少)\s*(?:点|个|预算|费用|成本|大约|大概|约|人民币|[¥￥]|\s){0,6}$/
const hardwareUnit =
  /^\s*(?:帧|p\b|hz|fps|gb?|tb?|ti|xt|屏|分辨率|显示器|核|瓦|寸|w\b|根|条|块(?:硬盘|固态)|张|个|%|倍|级|档)/
function normalized(text) {
  return text
    .normalize('NFKC')
    .toLowerCase()
    .replace(/(?<=\d),(?=\d{3}(?:[^\d]|$))/g, '')
}
function deltaFor(prefix, number, suffix) {
  const action = prefix.match(movement)
  if (
    !action ||
    hardwareUnit.test(suffix) ||
    /^\s*(?:元)?(?:内存|显卡|处理器|硬盘)/.test(suffix) ||
    /^\d{3,}w$/.test(number) ||
    (/^(?:5060|5070|5080|5090|4060|4070|4080|4090)$/.test(number) && !/^\s*(元|块)/.test(suffix))
  )
    return 0
  const n = yuan(number)
  if (!Number.isFinite(n) || n <= 0 || (n < 10 && !/^\s*(元|块)/.test(suffix))) return 0
  return (/少|减|降|省|砍|缩|扣|压/.test(action[1]) ? -1 : 1) * n
}
export function budgetChanges(text) {
  const raw = normalized(text)
  return [...raw.matchAll(new RegExp(token, 'g'))]
    .map((m) => deltaFor(raw.slice(0, m.index), m[0], raw.slice(m.index + m[0].length)))
    .filter(Boolean)
}
const priceLabel =
  /(?:预算|限价|总价|控制在|最多花|不超过|不高于|不多于|准备花|计划花|^大概|^大约|^花|上限|[¥￥])(?:大约|不超过|最多|大概|差不多|只有|是|为|约|在|有|控制在|不高于|[:：\s]){0,8}$/
export function findMoney(text) {
  const candidates = []
  const raw = normalized(text)
  for (const m of raw.matchAll(new RegExp(token, 'g'))) {
    const prefix = raw.slice(0, m.index),
      suffix = raw.slice(m.index + m[0].length)
    if (deltaFor(prefix, m[0], suffix)) continue
    const labelled =
      priceLabel.test(prefix) || /(?:加|涨|提高|升|提升|降|砍|减|调|改|压|补|凑|攒)到\s*$/.test(prefix)
    const explicit = /^\s*(?:元|块|rmb|人民币|左右|上下|以内|预算)/.test(suffix)
    const hasUnit = /[百千万kw]/.test(m[0])
    const n = yuan(m[0].replace('点', '.'))
    if (!Number.isFinite(n)) continue
    if (
      !labelled &&
      (/(?:rtx|rx|i[3579]|r[3579]|gtx|显卡|电源|硬盘|内存|加|多花|减少|再省|另有|优惠|省|减|增加|多出|提高|降|便宜|涨)\s*[-+]?\s*$/.test(
        prefix
      ) ||
        /[a-z0-9]$/.test(prefix))
    )
      continue
    if (
      !explicit &&
      (/^\s*(?:帧|p\b|hz|fps|g[b]?|tb|ti|xt|屏|分辨率|显示器|核|瓦|寸|w\b)/.test(suffix) ||
        /(?:\d{3,})[kw]$/.test(m[0]))
    )
      continue
    if (
      !labelled &&
      !explicit &&
      (/^[24]\s*k$/.test(m[0]) || /^(1080|1440|2160|50[5-9]0|40[6-9]0|90[67]0|30[5-9]0)$/.test(m[0]))
    )
      continue
    if (
      !labelled &&
      !explicit &&
      !((hasUnit && n >= 500) || (/^\d{4,5}$/.test(m[0]) && !prefix.trim() && !/^\s*[a-z+\d]/.test(suffix)))
    )
      continue
    if (!hasUnit && n < 100 && !explicit) continue
    candidates.push({ n, start: m.index, end: m.index + m[0].length, rank: labelled ? 3 : explicit ? 2 : 1 })
  }
  const chosen = candidates.sort((a, b) => b.rank - a.rank)[0]
  if (!chosen) return { text: raw }
  const other = candidates.find((x) => x !== chosen && x.n !== chosen.n && x.rank >= 2)
  return {
    text: raw.slice(0, chosen.start) + ' ' + raw.slice(chosen.end),
    budget: chosen.n,
    conflict: other?.n,
    withBudget: (n) => raw.slice(0, chosen.start) + n + raw.slice(chosen.end),
  }
}

export const profiles = {
  esports: {
    label: '竞技高帧',
    use: 0,
    cpu: 0.46,
    hint: '更看重处理器和低帧表现。综合帧率不能保证某个地图的表现。',
  },
  aaa: { label: '高画质单机', use: 0, cpu: 0.2, hint: '同分辨率优先显卡和显存，光追要求会单独筛选。' },
  daily: { label: '仅文档与网课', use: 1, hint: '优先选择低成本核显平台，日常文档无需堆满预算。' },
  code: { label: '编程与多开', use: 1, hint: '兼顾编译时的多线程能力与内存，核显可以节省采购成本。' },
  edit: { label: '视频剪辑', use: 2, hint: '优先多线程、内存与素材盘。下单前确认项目编码和硬件解码支持。' },
  render: { label: '三维渲染', use: 2, hint: '侧重显卡和显存，渲染器若要求 CUDA 请选 NVIDIA。' },
  infer: { label: '本地推理', use: 3, hint: '优先显存容量，仍需核对量化方式、上下文长度和软件支持。' },
}
const jobs = [
  ['daily', /仅文档|只做文档|轻办公|只上网课|写论文|毕业论文|写报告|做\s*ppt/i],
  ['esports', /三角洲|打瓦|瓦[罗洛]兰特|无畏契约|lol\b|英雄联盟|电竞|高帧|cs\s*2|永劫|吃鸡|守望先锋/],
  ['aaa', /黑神话(?:悟空)?|3a|赛博朋克|荒野大镖客|高画质|单机游戏/],
  ['code', /计算机专业|写代码|编程|编译|开发环境|大表格|虚拟机|开发软件|软件开发|多开/],
  ['edit', /剪辑|剪片子?|剪映|剪点?短视频|短视频|剪视频|做视频|premiere|达芬奇|影视/],
  ['render', /建模|渲染|blender|c4d|3ds\s*max/],
  ['infer', /推理|大模型|深度学习|机器学习|stable diffusion|pytorch|训练|ollama|本地\s*ai/],
]
// Resolve the polarity of one option at a time. Do not let a negation leak past
// a separately requested feature. Absent keys retain the existing form setting.
function readOptions(text) {
  const flags = {},
    issues = new Set()
  const labels = { rt: '光追', wifi: '内置无线', monitor: '显示器' }
  const pattern = /(光线追踪|光追|wi[\s-]?fi|无线(?:网卡|网络)?|蓝牙|显示器|屏幕)/gi
  let last = 0,
    previous = null
  const rest = text.replace(pattern, (word, _, index) => {
    const key = /光/.test(word) ? 'rt' : /显示器|屏幕/.test(word) ? 'monitor' : 'wifi'
    const before = text
      .slice(last, index)
      .split(/[,。;.!?但]|不过|只是|可是/)
      .pop()
      .replace(/\s/g, '')
    last = index + word.length
    const after = text.slice(last).replace(/^\s+/, '')
    const tail =
      /^(?:也)?(?:不需要|不想要|不考虑|不要|不用|无需|无所谓|可有可无|没必要|没要求|没有需求|不要求|不开启?)(?=$|[\s,;。.!?]|了|的|也)/
    let value = true
    const negative =
      /(?:没有|没|不需要|不考虑|不要求|不想要?|不打算|不喜欢|不用|不要|不带|不含|不买|不配|不用考虑|不必|没有必要|不|拒绝|无须|无需|排除|别|去掉|免|无)(?:再|另外|买|开|开启|用|选|加|带|配|支持|内置|主板|自带|任何|对|含|要|的|有|包含|一台|2k|4k){0,6}$/
    if (
      /(?:不是不|并非不|不能不|不得不|不可能不|并非没有|不是没有|不能没有|不可没有|不要没有|不想不|不一定|没说要|不确定|要不要|需不需要|是否|不排除|不反对|不介意|没有说不)[^,;。]{0,8}$/.test(
        before
      ) ||
      /^(?:不是不|并非不|不能不|不得不|要不要|不一定|需不需要|不能没有|要吗)/.test(after)
    )
      issues.add(labels[key])
    if (negative.test(before) || tail.test(after) || (/^(?:已经|我)?有了?/.test(after) && key === 'monitor'))
      value = false
    if (key === 'monitor') {
      if (
        /(?:已|已经|自己|手上|家里|我|本来)?有(?:了|一个|台|一台)?(?:\d+寸)?(?:[24]k)?$|自带$|复用$|保留$/.test(
          before
        )
      )
        value = false
      if (/(?:还)?没有(?:买)?(?:[24]k)?$/.test(before) && !/^(?:的)?(?:需求|需要|要求|预算|偏好)/.test(after))
        value = true
    }
    if (previous !== null && /^(?:和|与|及|、|以及|或)$/.test(before)) value = previous
    if (flags[key] != null && flags[key] !== value) issues.add(labels[key])
    flags[key] = value
    previous = value
    return '，'
  })
  return { flags, rest, issues: [...issues] }
}

// Unknown appearance preferences and unparsed clauses are retained for review,
// outside the solver options so they cannot contaminate saved configurations.
export function unhandled(text) {
  const unmatched = new Set()
  const raw = findMoney(text).text
  for (let clause of raw.split(/[,;。!?\n、]+/)) {
    clause = clause.trim()
    if (!clause) continue
    const aesthetic = clause.match(
      /(?:不要|没有|不需要|想要|要|带)?(?:a?rgb(?:灯效|灯光|灯带)?|灯效|灯光|无光(?!追)|无灯|光污染|好看(?:一点)?|颜值|漂亮|配色|外观|粉色|蓝色|紫色|红色|木纹|侧透|背插|小机箱|小体积|便携|水晶|酷炫|好看点|信仰灯|海盗船灯条|itx|颜控|炫酷)/gi
    )
    if (aesthetic) {
      for (const part of aesthetic) unmatched.add(part.replace(/a?rgb/i, (m) => m.toUpperCase()))
      continue
    }
    // Only remove vocabulary interpreted by the parser, keeping unfamiliar text visible.
    for (const [, rx] of jobs) clause = clause.replace(new RegExp(rx.source, 'gi'), ' ')
    const rest = clause
      .replace(
        /(?:预算|限价|总价|费用|花费|控制在|最多花|不超过|不高于|准备花|计划花|大概|大约|希望|左右|上下|以内|人民币|元|块钱?|上限|只有|为|总共|约|[¥￥]|\s)+/g,
        ' '
      )
      .replace(
        /(?:电脑|台式机|主机|装机|配置|帮我|整机|推荐|一台|一套|组装|游戏|玩|办公|学习|上网课?|文档|表格|网课|打字|追剧|看剧|家用|给爸妈|爸妈|父母|家里|写论文|毕业论文|论文|写报告|word|excel|ppt|短视频|剪片子|做视频|创作|设计|视频制作|ps|模型|ai|偶尔|兼顾|其次|有时|顺便|次要|平时|用来|主要|日常)/gi,
        ' '
      )
      .replace(
        /(?:[24]k|1080p?|1440p?|2160p?|分辨率|(?:16|24|32|48|64|8)\s*gb?|内存|显存|[1248]\s*tb?|机械盘?|仓库盘|固态|硬盘|ssd|hdd|ddr\s*[45]|ram|(?:60|75|100|120|144|165|180|200|240|360)\s*hz|(?:240|360)\s*水冷|水冷|风冷|\d{2,3}\s*(?:帧|fps))/g,
        ' '
      )
      .replace(
        /(?:光线追踪|光追|wi[\s-]?fi|无线(?:网络|网卡)?|蓝牙|显示器|屏幕|独立显卡|独显|核显|白色|纯白|全白|黑色|海景房?|静音|安静|低功耗|低噪音|省钱|性价比|性能优先|升级空间|cuda|内置|自带|支持|公版|fe|显卡|处理器|主板|cpu|gpu|锐龙|amd|intel|英特尔|英伟达|nvidia|[an]卡|am5|(?:rtx|gtx|rx|[ir][3579]-?)\s*\d{4,5}(?:[kfxt]|ti|super)*|(?:[3459]0\d0)(?:\s*(?:ti|xt|super))?)/g,
        ' '
      )
      .replace(
        /(?:不考虑|不打算|没必要|可有可无|无所谓|不喜欢|已有|已经|需求|要求|需要|不必|不想|无需|无须|开启|另外|以及|仅仅|[但打我想要用有没不无开带装买含配就和的了是能在玩与或也只还再选都加含个台请做多于点上下好])/g,
        ''
      )
      .replace(/[\s+:/-]/g, '')
    if (rest) unmatched.add(rest)
  }
  return [...unmatched]
}

export function intent(text) {
  const flags = {}
  // Strip only the negated phrase, retaining other preferences within the same clause.
  const ownedScreen = text.match(
    /(?:我|已|自己|手上|家里)?有(?:了|一个|台|一台)?\s*(?:\d+寸\s*)?([24])k\s*(?:显示器|屏幕)/
  )
  if (ownedScreen) flags.res = ownedScreen[1] === '2' ? 1 : 2
  const options = readOptions(
    text.replace(/(不要|不需要|无需|不考虑|不想要?|不用)\s*显卡(?!\s*(?:用|为|是|要|型号))/g, '$1独显')
  )
  Object.assign(flags, options.flags)
  if (options.issues.length)
    flags.unsupported = '请明确' + options.issues.join('、') + '是否需要，避免双重否定或相反条件。'
  const normalized = options.rest
    .replace(/显卡\s*(?:要|用|选|指定|偏好|想要|选择)\s*(amd|nvidia|英伟达)/g, (_, b) =>
      b === 'amd' ? 'a卡' : 'n卡'
    )
    .replace(/(?:amd|英伟达|nvidia)\s*(?:的)?显卡/g, (m) => (m.startsWith('amd') ? 'a卡' : 'n卡'))
    .replace(
      /显卡\s*(不考虑|不想买|不要|排除|不买)\s*(amd|nvidia|英伟达)/g,
      (_, verb, b) => verb + (b === 'amd' ? 'a卡' : 'n卡')
    )
  const without = normalized.replace(
    /(?:没有|不需要|不考虑|不想要?|不打算|不喜欢|不用|不要|不带|不含|不要用|不买|不配|不|拒绝|无须|无需|排除|别|去掉|已有|自带|有了)\s*(?:再|另外|买|开|玩|打|带|装|用|选|含|加|配|任何|玩儿|需要|考虑|购买|待机|支持|一台|的|包含|内置|独立的|2k|4k|再买|\s){0,6}(白色|纯白|全白|黑色|海景房?|光追|wi-?fi|无线|蓝牙|显示器|屏幕|独显|独立显卡|amd|intel|锐龙|英特尔|游戏|剪辑|办公|静音|低功耗|水冷|风冷|cuda|n\s*卡|a\s*卡|笔记本|游戏本|轻薄本)/gi,
    (whole, word) => {
      const key = word.toLowerCase().replace(/\s/g, '')
      if (key === '风冷' || key === '水冷') flags.cooler = key === '水冷' ? 'air' : 'liquid'
      if (key === '游戏') flags.use = 1
      if (/白|黑/.test(key)) {
        flags.white = key.includes('黑')
        flags.black = !flags.white
      }
      if (key.includes('海景')) flags.glass = false
      if (key === '光追') flags.rt = false
      if (/wi-?fi|无线|蓝牙/.test(key)) flags.wifi = false
      if (/显示器|屏幕/.test(key)) flags.monitor = false
      if (/独显|独立显卡/.test(key) && !/已有|自带|有了/.test(whole)) flags.integrated = true
      if (/amd|intel|锐龙|英特尔/.test(key)) {
        flags.ban = /amd|锐龙/.test(key) ? 'AMD' : 'Intel'
        flags.platform = ''
      }
      if (key === 'cuda') flags.cuda = false
      if (key === 'a卡' || key === 'n卡') flags.gpuBrand = key === 'a卡' ? 'RTX' : 'RX'
      return ' '
    }
  )
  const [primary, ...rest] = without.split(/偶尔|兼顾|其次|有时|顺便|次要/)
  function detect(t) {
    const job = jobs.find(([, rx]) => rx.test(t))?.[0]
    if (job) return { use: profiles[job].use, workload: job }
    const use = [
      /游戏|fps/,
      /办公|学习|上网课|上网|文档|表格|网课|打字|追剧/,
      /创作|设计|ps\b|视频制作/,
      /\bai\b|模型|cuda/,
    ].findIndex((r) => r.test(t))
    return use === -1 ? {} : { use, workload: '' }
  }
  const main = detect(primary),
    other = detect(rest.join(' '))
  if (main.use == null && flags.use != null && other.use == null) {
    flags.workload = ''
    flags.secondary = -1
  }
  if (main.use !== undefined)
    flags.secondary = other.use !== undefined && other.use !== main.use ? other.use : -1
  return { text: without, flags: { ...flags, ...(main.use === undefined ? other : main) } }
}
export function describeNeeds(x) {
  return [
    x.budget != null ? '预算 ¥' + x.budget.toLocaleString('zh-CN') : '',
    profiles[x.workload]?.label || ['游戏娱乐', '学习办公', '剪辑创作', '本地 AI'][x.use],
    x.secondary >= 0 ? '兼顾' + ['游戏', '办公', '创作', '本地 AI'][x.secondary] : '',
    ['1080p', '2K', '4K'][x.res],
    x.monitor == null ? '' : x.monitor ? '含显示器' : '不含显示器',
    x.ram ? x.ram + ' GB 内存' : '',
    x.ssd ? (x.ssd >= 1000 ? x.ssd / 1000 + ' TB 固态' : x.ssd + ' GB 固态') : '',
    x.hdd ? x.hdd / 1000 + ' TB 机械盘' : '',
    x.monitorHz ? '显示器 ≥ ' + x.monitorHz + ' Hz' : '',
    x.cooler === 'liquid' ? '水冷' : x.cooler === 'air' ? '风冷' : x.cooler ? x.cooler + ' mm 水冷' : '',
    x.ddr ? 'DDR' + x.ddr : '',
    x.platform,
    x.ban ? '避开 ' + x.ban : '',
    x.modelCPU,
    x.modelGPU || x.gpuBrand,
    x.gpuMemory ? x.gpuMemory + ' GB 显卡版本' : '',
    x.vram ? x.vram + ' GB 显存起' : '',
    x.fps ? '综合参考 ≥ ' + x.fps + ' FPS' : '',
    x.integrated ? '只用核显' : '',
    x.cuda ? '需要 CUDA' : '',
    x.proGPU ? '含裸包专业卡' : '',
    x.white ? '白色机箱' : x.black ? '深色机箱' : '',
    x.glass ? '海景房' : x.glass === false ? '不要求海景房' : '',
    x.quiet ? '安静优先' : '',
    x.wifi == null ? '' : x.wifi ? '内置无线' : '不要求无线',
    x.rt == null ? '' : x.rt ? '开启光追' : '不要求光追',
    x.style == null ? '' : ['均衡', '省预算', '优先性能', '看重扩展'][x.style],
  ].filter(Boolean)
}
