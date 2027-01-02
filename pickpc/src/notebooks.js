import market from '../data/notebook-market.json' with { type: 'json' }
import { archive } from './bookArchive.js'
export { jobs, notebookDefaults, portableRequest, readNotebook } from './bookFilters.js'

const aliases = {
  联想: 'lenovo',
  苹果: 'apple',
  华为: 'huawei',
  戴尔: 'dell',
  外星人: 'alienware',
  宏碁: 'acer 宏基',
  微星: 'msi',
  荣耀: 'honor',
  华硕: 'asus',
  惠普: 'hp',
  微软: 'microsoft',
  小米: 'xiaomi',
  Redmi: '红米',
  神舟: 'hasee',
  机械革命: 'mechrevo',
  ROG: '玩家国度',
  七彩虹: 'colorful',
  雷神: 'thunderobot',
}
const compact = (s) => s.normalize('NFKC').toLowerCase().replace(/[\s-]/g, '')
export const notebooks = market.models.map((x) => {
  const code = x.zol || x.sku
  const base = 'https://detail.zol.com.cn/' + (Math.floor(Number(code) / 1000) + 1) + '/' + code + '/'
  const url =
    x.url ||
    (x.provider === 'apple'
      ? 'https://www.apple.com.cn/shop/buy-mac/' + x.slug
      : x.provider === 'dell'
        ? 'https://www.dell.com/zh-cn/shop/laptop-computers/spd/' + x.slug + '/' + x.sku
        : base + 'price.shtml')
  const specs = x.zol || x.provider === 'zol' ? base + 'param.shtml' : url
  const index = compact(
    [
      x.brand,
      aliases[x.brand],
      x.brand === 'Redmi' ? '小米' : '',
      x.title,
      x.cpu,
      x.gpu,
      x.display,
      x.os,
      x.sku,
      x.name,
      x.zol,
      ...Object.keys(x.variants || {}),
    ].join('|')
  )
  return { ...x, url, specs, index }
})
export const brands = [...new Set(notebooks.map((x) => x.brand))].sort((a, b) => a.localeCompare(b, 'zh-CN'))
const byId = new Map(notebooks.map((x) => [x.id, x]))
// Previous bookmarks remain readable. Their launch and campaign prices never enter ranking.
for (const old of archive)
  if (!byId.has(old.id)) byId.set(old.id, { ...old, price: null, title: old.name, legacy: true })
export const findBook = (id) => byId.get(id)
export const sourceType = { dealer: 'ZOL 经销商', direct: '官方直营', platform: 'ZOL 平台商品卡' }
export function quoteBook(x, manual = {}, live = {}, options = {}) {
  const update = live[x.id]
  const failed = !!update?.failed
  const quote = update && (!failed || update.rejected) ? update : x.snapshot
  const age = (options.now ?? Date.now()) - Date.parse(quote?.checked)
  const recent = !!update && !failed && age >= 0 && age < 900000
  // A search for a particular SKU must not pick a cheaper finish with another code.
  const requested = Object.keys(x.variants || {}).find((code) => options.words?.includes(compact(code)))
  const offers = (quote?.offers || []).filter((v) => !requested || v.variant === requested)
  const conditional = (quote?.conditional || []).filter((v) => !requested || v.variant === requested)
  const selected = offers.find(
    (v) => v.kind === 'direct' || v.kind === 'dealer' || (v.kind === 'platform' && options.platform)
  )
  const personal = Number.isFinite(manual[x.id]) && manual[x.id] > 0
  const paid = personal ? manual[x.id] : (selected?.price ?? null)
  const fresh = !!selected && recent
  const basis = personal
    ? '我的报价'
    : selected
      ? (fresh ? '刚核价' : failed ? '核价失败 · 存档' : '存档报价') + ' · ' + sourceType[selected.kind]
      : x.legacy
        ? '旧版收藏'
        : offers.length
          ? '仅有平台商品卡'
          : conditional.length
            ? '仅限时或优惠参考'
            : quote?.held
              ? '价格异常待核'
              : failed
                ? '核价失败'
                : '待核价'
  return {
    ...x,
    sku: requested || selected?.variant || x.sku,
    paid,
    personal,
    basis,
    offers,
    fresh,
    failed,
    selected,
    conditional,
    checked: quote?.checked,
    held: quote?.held,
    source: selected?.shop || x.brand,
  }
}

function dedicated(x) {
  return /^RTX [2345]0[56789]0/.test(x.gpu)
}
function integrated(x) {
  return /^(Intel (Iris|UHD|GMA|Graphics|Arc [1B])|集成|英特尔.*显卡|AMD Radeon (\d{3}M|80[56]0S|集显)|\d+核图形|高通Adreno|Qualcomm Adreno|Xe Graphics)/i.test(
    x.gpu
  )
}
function score(x, job) {
  const small = x.size < 15
  const memory = Math.min(1, x.ram / 32),
    storage = Math.min(1, x.disk / 1024)
  const mobile = x.kg ? Math.min(1, 1.3 / x.kg) : small ? 0.68 : 0.36
  const screen = /OLED|XDR|3K|2.8K|2[58]\d{2}×|3\d{3}×/.test(x.display) ? 1 : x.display ? 0.62 : 0.35
  const gpu = x.gpu.match(/^RTX ([2345])0([56789])0\s*(Ti)?/i)
  const graphics = gpu
    ? Math.min(1, 0.28 + (Number(gpu[1]) - 2) * 0.08 + (Number(gpu[2]) - 5) * 0.12 + (gpu[3] ? 0.05 : 0))
    : x.os === 'macOS' && /Pro|Max/.test(x.cpu)
      ? 0.68
      : 0
  const ramBonus = Math.min(1, x.ram / 64)
  const vram = x.gpu.match(/ (\d+)GB/)
  const accelerator = gpu ? (vram ? Math.min(1, Number(vram[1]) / 24) : 0.1) : Math.min(1, x.ram / 48)
  const fit = [
    memory * 25 + storage * 16 + screen * 18 + mobile * 10 + (dedicated(x) ? 0 : 6) + ramBonus * 25,
    memory * 18 + storage * 12 + mobile * 45 + screen * 15 + (small ? 10 : 0),
    graphics * 65 + memory * 15 + storage * 12 + (small ? 0 : 8),
    graphics * 34 + memory * 21 + ramBonus * 10 + screen * 17 + storage * 10 + (small ? 0 : 8),
    accelerator * 44 + graphics * 22 + ramBonus * 24 + storage * 10,
  ][job]
  return fit - (x.year ? Math.min(7, Math.max(0, 2026 - Number(x.year)) * 1.5) : 2)
}
export function rankNotebooks(f, manual = {}, live = {}, options = {}) {
  const words = f.search.trim().split(/\s+/).map(compact)
  const rows = notebooks
    .filter(
      (x) =>
        (!f.brand || f.brand === x.brand) &&
        (!(f.job === 2 || f.job === 4) || dedicated(x) || (f.job === 4 && x.os === 'macOS' && x.ram >= 24)) &&
        (!f.os || f.os === x.os) &&
        x.ram >= f.ram &&
        x.disk >= f.disk &&
        (!f.size || x.size < 15 === (f.size === 'small')) &&
        (!f.weight || (x.kg && x.kg <= f.weight)) &&
        (!f.gpu ||
          (f.gpu === 'integrated'
            ? integrated(x)
            : dedicated(x) && (f.gpu === 'rtx' || x.gpu.includes(f.gpu)))) &&
        words.every((w) => (/^(轻薄本?|便携)$/.test(w) ? x.kg > 0 && x.kg <= 1.6 : x.index.includes(w)))
    )
    .map((x) => ({ ...quoteBook(x, manual, live, { ...options, words }), score: score(x, f.job) }))
  const fit = (a, b) => b.score - a.score || a.paid - b.paid
  const priced = rows.filter((x) => x.paid !== null && x.paid >= (f.minPrice || 0))
  const matching = priced
    .filter((x) => x.paid <= f.budget)
    .sort((a, b) => (f.sort === 'price' ? a.paid - b.paid : f.sort === 'near' ? b.paid - a.paid : fit(a, b)))
  const ok = options.freshOnly ? matching.filter((x) => x.fresh && !x.personal) : matching
  const pending = rows
    .filter((x) => x.paid === null)
    .sort(
      (a, b) =>
        Number(!!b.offers.length) - Number(!!a.offers.length) || (a.rank ?? 99) - (b.rank ?? 99) || fit(a, b)
    )
  return {
    ok,
    matching,
    pending,
    above: priced
      .filter((x) => x.paid > f.budget && (!options.freshOnly || (x.fresh && !x.personal)))
      .sort((a, b) => a.paid - b.paid)[0],
  }
}
