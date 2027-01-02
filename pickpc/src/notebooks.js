import { findMoney } from './needs.js'
import { MAX_BUDGET } from './budget.js'

// A quoted complete machine belongs to one SKU. Never splice together prices of different variants.
const lenovo = 'https://shop.lenovo.com.cn/page/'
const apple = 'https://www.apple.com.cn/newsroom/2026/03/'
const market = {
  len: [lenovo + 'newarrival/xpzx.html', '联想商城', '商城标价'],
  offer: [lenovo + 'newarrival/xpzx.html', '联想商城', '活动展示价'],
  past: [lenovo + 'f/fkxqs.html', '联想商城', '历史活动价'],
  edu: [lenovo + 'xs/jyth.html', '联想商城', '教育活动价，须核资格'],
  dell: ['https://www.dell.com/zh-cn/shop/laptops/scr/laptop', '戴尔中国', '商城标价'],
  xps: [
    'https://www.dell.com/zh-cn/shop/laptop-computers/scr/laptop/everyday/appref=dell-product-line',
    '戴尔中国',
    '商城标价',
  ],
  air: [apple + 'apple-introduces-the-new-macbook-air-with-m5/', 'Apple 中国', '2026 年 3 月首发起价'],
  mac: [
    apple + 'apple-introduces-macbook-pro-with-all-new-m5-pro-and-m5-max/',
    'Apple 中国',
    '2026 年 3 月首发起价',
  ],
  neo: [apple + 'say-hello-to-macbook-neo/', 'Apple 中国', '2026 年 3 月首发起价'],
}
const dellWeights = {
  x13: [1, 'xps13dx13260'],
  x14: [1.36, 'xps14da14260'],
}
const rows = [
  ['xiaoxin16', '小新 16 卷云灰', 'i5-12450H', 16, 512, 16, '集显', 3799, 'past'],
  ['neo', 'MacBook Neo', 'A18 Pro', 8, 256, 13, 'Apple 集成', 4599, 'neo', 1.23, 126322],
  ['xiaoxin14', '小新 14 元气版', '锐龙 5 216', 16, 512, 14, '集显', 5799, 'len'],
  [
    'e14-23',
    'ThinkPad E14 2023 · 0LCD',
    'i5-13500H',
    32,
    1024,
    14,
    '锐炬 Xe',
    5799,
    'past',
    null,
    null,
    '2.2K IPS',
  ],
  [
    'ds14270',
    'Dell 14S · ds14270_so_14',
    '酷睿 5 320',
    8,
    512,
    14,
    'Intel UMA',
    6728.37,
    'xps',
    null,
    null,
    '1920×1200',
  ],
  ['y7', '拯救者 Y7000 钛晶灰', 'i7-13650HX', 24, 512, 15.6, 'RTX 4060 8GB', 7499, 'past'],
  [
    'tb14',
    'ThinkBook 14+ 2026 · 08CD',
    'Ultra X7 358H',
    32,
    1024,
    14.5,
    'Arc B390',
    8299,
    'len',
    null,
    null,
    '3K IPS 120Hz',
  ],
  ['air13', 'MacBook Air 13', 'M5', 16, 512, 13.6, 'Apple 集成', 8499, 'air', 1.23, 126320, '2560×1664'],
  [
    'tb16',
    'ThinkBook 16 2026 · 4UCD',
    'Ultra 5 336H',
    32,
    1024,
    16,
    'Intel 集显',
    9099,
    'offer',
    null,
    null,
    '2.5K IPS 120Hz',
  ],
  [
    'e14',
    'ThinkPad E14 2026 · 3KCD',
    'Ultra 5 336H',
    32,
    1024,
    14,
    '集显',
    9499,
    'offer',
    null,
    null,
    '2.8K 120Hz',
  ],
  [
    'x13',
    'XPS 13 · dx13260_reg_03',
    '酷睿 5 320',
    8,
    512,
    13.4,
    'Intel UMA',
    9653.03,
    'dell',
    null,
    null,
    '触控 2560×1600',
  ],
  ['air15', 'MacBook Air 15', 'M5', 16, 512, 15.3, 'Apple 集成', 9999, 'air', 1.51, 126321, '2880×1864'],
  [
    't14',
    'ThinkPad T14p 2026 · 00CD',
    'Ultra 5 338H',
    32,
    1024,
    14.5,
    '集显',
    10999,
    'offer',
    null,
    null,
    '3K 120Hz',
  ],
  ['y7p', '拯救者 Y7000P 2026 碳晶黑', 'Ultra 7 251HX', 16, 1024, 16, 'RTX 5060 8GB', 13499, 'offer'],
  [
    'pa14',
    'Dell Pro 14 Premium · pa14260_reg_01',
    'Ultra 5 335',
    16,
    512,
    14,
    '待核',
    16361.27,
    'dell',
    null,
    null,
    '1920×1200',
  ],
  [
    'x1old',
    'ThinkPad X1 Carbon 2023 · 03CD',
    'i7-1360P',
    32,
    2048,
    14,
    '锐炬 Xe',
    16999,
    'past',
    null,
    null,
    '2.8K OLED 60Hz',
  ],
  [
    'pro14',
    'MacBook Pro 14',
    'M5 Pro',
    24,
    1024,
    14.2,
    'Apple 集成',
    17999,
    'mac',
    1.6,
    126318,
    'Liquid 视网膜 XDR',
  ],
  [
    'max16p',
    'Dell Pro Max 16 Plus · mb16250_reg_01',
    'Ultra 5 245HX',
    16,
    512,
    16,
    'Intel 集显',
    19184.01,
    'dell',
    null,
    null,
    '1920×1200',
  ],
  [
    'x1',
    'ThinkPad X1 Carbon Aura · FIFA 限量版',
    'Ultra 7 356H',
    32,
    1024,
    14,
    '集显',
    19999,
    'offer',
    null,
    null,
    '2.8K OLED 120Hz',
  ],
  [
    'tp14u9',
    'ThinkPad T14p 2026 · 01CD',
    'Ultra X9 388H',
    32,
    1024,
    14.5,
    '集显',
    17999,
    'edu',
    null,
    null,
    '3K 120Hz',
  ],
  [
    'tp14u7',
    'ThinkPad T14p 2026 · 00CD 独显',
    'Ultra 7 356H',
    32,
    1024,
    14.5,
    'RTX 5060',
    22999,
    'edu',
    null,
    null,
    '3K 120Hz',
  ],
  ['y9', '拯救者 Y9000P 2026 冰魄白定制版', 'Ultra 9 290HX Plus', 32, 2048, 16, 'RTX 5060 8GB', 20998, 'edu'],
  [
    'pro16',
    'MacBook Pro 16',
    'M5 Pro',
    24,
    1024,
    16.2,
    'Apple 集成',
    21999,
    'mac',
    2.14,
    126319,
    'Liquid 视网膜 XDR',
  ],
  [
    'x14',
    'XPS 14 · da14260_reg_01',
    'Ultra 7 355',
    16,
    512,
    14,
    'Intel UMA',
    24540.78,
    'xps',
    null,
    null,
    '1920×1200',
  ],
  [
    'max14',
    'MacBook Pro 14',
    'M5 Max',
    36,
    2048,
    14.2,
    'Apple 集成',
    29999,
    'mac',
    1.62,
    126318,
    'Liquid 视网膜 XDR',
  ],
  [
    'max16',
    'MacBook Pro 16',
    'M5 Max',
    36,
    2048,
    16.2,
    'Apple 集成',
    31999,
    'mac',
    2.15,
    126319,
    'Liquid 视网膜 XDR',
  ],
  [
    'aw18',
    'Alienware 18 Area-51 · aa18250_reg_01',
    'Ultra 7 270HX Plus',
    32,
    1024,
    18,
    'RTX 5060',
    38488.93,
    'dell',
    null,
    null,
    '2560×1600',
  ],
  [
    'y9max',
    '拯救者 Y9000P 至尊版 FIFA 限量版',
    'Ultra 9 290HX Plus',
    64,
    2048,
    16,
    'RTX 5090 24GB',
    49999,
    'edu',
  ],
]
export const notebooks = rows.map(([id, name, cpu, ram, disk, size, gpu, price, key, kg, spec, display]) => {
  const [url, source, basis] = market[key]
  const light = dellWeights[id]
  if (light) kg = light[0]
  return {
    id,
    name,
    cpu,
    ram,
    disk,
    size,
    gpu,
    price,
    key,
    kg,
    display,
    url,
    source,
    basis,
    os: source.startsWith('Apple') ? 'macOS' : 'Windows',
    weightFrom: !!light,
    specs: light
      ? 'https://www.dell.com/zh-cn/shop/dell-laptops/spd/' + light[1]
      : spec
        ? 'https://support.apple.com/zh-cn/' + spec
        : null,
  }
})
export const jobs = ['办公多开', '差旅学习', '游戏娱乐', '剪辑创作', '本地 AI']
export const notebookDefaults = {
  budget: 8000,
  job: 0,
  os: '',
  ram: 0,
  size: '',
  disk: 0,
  weight: 0,
  gpu: '',
  search: '',
  sort: 'fit',
  allowPast: false,
  allowEdu: false,
}
export const portableRequest = (q) =>
  /(笔记本|办公本|商务本|游戏本|轻薄本|全能本|macbook|手提电脑|移动工作站)/i.test(q) &&
  !/(?:不要|不考虑|不买|不用|不是)\s*(?:笔记本|办公本|商务本|游戏本|轻薄本)/.test(q)
export function readNotebook(q, budget = 8000) {
  const m = findMoney(q.replace(/(?:rtx\s*)?5090(?!\s*元)/gi, '显卡'))
  if (/(?:\d{3,6}|[一二两三四五六七八九][千万])\s*(到|至|[-~])\s*\d{3,6}/.test(q))
    return { error: '请只填写笔记本预算上限。' }
  if (m.conflict != null || (m.budget != null && (!(m.budget > 0) || m.budget > MAX_BUDGET)))
    return { error: '请只写一个预算上限，范围为 1 至 500,000 元。' }
  const f = { ...notebookDefaults, budget: m.budget ?? (budget > 0 && budget <= MAX_BUDGET ? budget : 8000) }
  f.job = /本地\s*ai|训练|大模型|cuda/i.test(q)
    ? 4
    : /游戏|电竞/.test(q)
      ? 2
      : /视频|渲染|剪辑|设计/.test(q)
        ? 3
        : /轻薄|出差|便携|上课|学习|差旅/.test(q)
          ? 1
          : 0
  if (/macbook|macos|苹果/i.test(q)) f.os = 'macOS'
  if (/windows|win11|微软/i.test(q)) f.os = 'Windows'
  if (/不要独显|核显|不需要独显/.test(q)) {
    f.gpu = 'integrated'
    if (!/游戏|电竞|本地\s*ai/i.test(q)) f.job = 0
  } else if (/5090/.test(q)) f.gpu = '5090'
  else if (/独显|cuda|rtx/i.test(q)) f.gpu = 'rtx'
  const mem = q.match(/(?<![0-9])(8|16|24|32|36|64)\s*gb?(?!\s*显存)/i)
  if (mem) f.ram = +mem[1]
  const drive = q.match(/(?<![0-9])([12])\s*tb?/i)
  if (drive) f.disk = +drive[1] * 1024
  if (/(?:1[.]3|1[.]6|1[.]8|2[.]2)\s*(?:kg|公斤|千克)/i.test(q))
    f.weight = +q.match(/(1[.]3|1[.]6|1[.]8|2[.]2)\s*(?:kg|公斤|千克)/i)[1]
  if (/小屏|1[34](?:\.\d)?\s*(?:英)?寸/.test(q)) f.size = 'small'
  if (/大屏|1[568](?:\.\d)?\s*(?:英)?寸/.test(q)) f.size = 'large'
  return f
}
export function rankNotebooks(f, manual = {}) {
  const rows = notebooks
    .filter(
      (x) =>
        (!(f.job === 2 || f.job === 4) ||
          x.gpu.startsWith('RTX') ||
          (f.job === 4 && x.os === 'macOS' && x.ram >= 24)) &&
        (!f.os || f.os === x.os) &&
        x.ram >= f.ram &&
        x.disk >= f.disk &&
        (!f.size || x.size < 15 === (f.size === 'small')) &&
        (!f.weight || (x.kg && x.kg <= f.weight)) &&
        (!f.gpu ||
          (f.gpu === 'integrated'
            ? x.gpu !== '待核' && !x.gpu.startsWith('RTX')
            : x.gpu.includes(f.gpu === '5090' ? '5090' : 'RTX'))) &&
        (f.allowPast || x.key !== 'past' || manual[x.id]) &&
        (f.allowEdu || x.key !== 'edu' || manual[x.id]) &&
        f.search
          .trim()
          .toLowerCase()
          .split(/\s+/)
          .every((t) => [x.name, x.cpu, x.gpu, x.display, x.source].join(' ').toLowerCase().includes(t))
    )
    .map((x) => {
      const price = manual[x.id] || x.price
      const compact = x.size < 15,
        dedicated = x.gpu.startsWith('RTX'),
        pro = x.cpu.startsWith('M5 ')
      const memory = Math.min(1, x.ram / 32),
        storage = Math.min(1, x.disk / 1024)
      const mobile = x.kg ? Math.min(1, 1.3 / x.kg) : compact ? 0.72 : 0.36
      const pixels = /OLED|XDR|3K|2.8K/.test(x.display || '') ? 1 : x.display ? 0.62 : 0.35
      const graphics = x.gpu.includes('5090') ? 1 : dedicated ? 0.75 : pro ? 0.68 : 0
      const fit = [
        memory * 38 + storage * 18 + pixels * 20 + mobile * 16 + (dedicated ? 0 : 8),
        memory * 18 + storage * 12 + mobile * 45 + pixels * 15 + (compact ? 10 : 0),
        (dedicated ? 45 : 0) + graphics * 25 + memory * 14 + storage * 10 + (x.size >= 15 ? 6 : 0),
        graphics * 34 + memory * 28 + pixels * 18 + storage * 12 + (x.size >= 15 ? 8 : 0),
        (dedicated ? 42 : 0) + graphics * 24 + Math.min(1, x.ram / 64) * 24 + storage * 10,
      ][f.job]
      return {
        ...x,
        paid: price,
        personal: !!manual[x.id],
        fit: Math.round(fit),
        score: fit + (price <= f.budget ? Math.min(1, price / f.budget) * 12 : 0),
      }
    })
  const ok = rows
    .filter((x) => x.paid <= f.budget)
    .sort((a, b) =>
      f.sort === 'price'
        ? a.paid - b.paid
        : f.sort === 'near'
          ? b.paid - a.paid
          : b.score - a.score || a.paid - b.paid
    )
  return { ok, above: rows.filter((x) => x.paid > f.budget).sort((a, b) => a.paid - b.paid)[0] }
}
