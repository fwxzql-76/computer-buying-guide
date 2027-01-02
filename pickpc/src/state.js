import { MAX_BUDGET, BUDGET_LABEL } from './budget.js'
import { notebookDefaults, portableRequest, readNotebook } from './bookFilters'
import { referenceCard, FE_ID, FE } from './flagship'
import { appearanceOf } from './appearance.js'
import { ask } from './confirmation'
import { unhandled } from './needs'
import { makeCard } from './shareCard.js'
import { validUnit } from './input.js'
import { effectivePrices, localDate } from './offers.js'
import { sheet } from './excel'
import { reactive, ref, shallowRef, computed, watch, toRaw, markRaw } from 'vue'
import {
  initial,
  inventory,
  memoryPairs,
  historyFor,
  sourceId,
  cats,
  frontier,
  choose,
  conflicts,
  benefit,
  assess,
  cost,
  parseWish,
  scenes,
  clean,
  money,
  names,
  rawURL,
} from './engine'
const access = document.querySelector('meta[name=desk]').content
export async function api(name, payload) {
  const file = payload instanceof Blob
  const res = await fetch('/api/' + name, {
    method: payload ? 'POST' : 'GET',
    headers: { 'X-Desk': access, ...(file ? {} : { 'Content-Type': 'application/json' }) },
    keepalive: name === 'save' && JSON.stringify(payload).length < 15000,
    body: payload ? (file ? payload : JSON.stringify(payload)) : undefined,
  })
  const data = await res.json()
  if (!res.ok || data.error) throw Error(data.error || '请求失败')
  return data
}
export const data = shallowRef(null),
  observed = reactive({}),
  history = new Proxy(observed, {
    get(target, key, receiver) {
      return typeof key === 'string' && key.endsWith('-x2')
        ? historyFor(key, target)
        : Reflect.get(target, key, receiver)
    },
  }),
  desk = reactive({
    books: { filters: { ...notebookDefaults }, favorites: [], compared: [], prices: {} },
    builds: [],
    favorites: [],
    alerts: {},
    custom: {},
    stores: {},
    offerKeys: {},
    dark: false,
    reduced: false,
    last: null,
  })
export const s = reactive({
  page: 'home',
  navDir: 'push',
  previewIds: null,
  detectedIds: null,
  mobileTarget: '',
  guide: false,
  labBus: '',
  radarId: '',
  sandbox: false,
  panel: '',
  open: false,
  spin: false,
  info: '',
  error: '',
  q: '',
  lastRequest: '',
  explicitBudget: false,
  selected: '',
  cat: 'gpu',
  search: '',
  tip: '',
  pick: false,
  prev: '',
  marketTab: '硬件库',
  style: '',
  filter: '',
  edit: false,
  sim: 2000,
  focus: '',
  variant: new URLSearchParams(location.search).get('design') || 'a',
  compare: [],
  chat: [],
  quoted: 0,
  chartDays: 90,
  saveMsg: '',
  undo: [],
  redo: [],
  configName: '',
  seriesBusy: false,
  customText: '',
  showAI: false,
  aiMode: 'rule',
  overrides: {},
  simTab: '预算变化',
  reserveCash: 0,
  initialSearch: '',
  archiveSelected: [],
  priceTab: 0,
  orderSeed: null,
  priceCat: '',
})
export const appearance = reactive(appearanceOf())
export const o = reactive({ ...initial }),
  manual = ref({}),
  locks = ref({}),
  own = ref({})
// Reusing hardware changes the budget from a full build to the additional purchase.
export const budgetFloor = computed(() => (Object.keys(own.value).length ? 0 : 500))
export const today = ref(localDate())
export function refreshDate() {
  today.value = localDate()
}
window.addEventListener('focus', refreshDate)
window.addEventListener('pageshow', refreshDate)
document.addEventListener('visibilitychange', refreshDate)
document.addEventListener('pointerdown', refreshDate, true)
document.addEventListener('keydown', refreshDate, true)
export const currentPrices = computed(() => effectivePrices(desk, today.value))
export const catalog = computed(() => (data.value ? inventory(data.value, currentPrices.value) : []))
export const pairs = computed(() => memoryPairs(catalog.value, currentPrices.value))
export const flagship = computed(() => referenceCard(currentPrices.value[FE_ID]))
export const byId = computed(() =>
  Object.fromEntries([...catalog.value, ...pairs.value, flagship.value].map((v) => [v.id, v]))
)
export const picks = computed(() => [...catalog.value.filter((x) => x.verified), flagship.value])
export const detail = computed(() => byId.value[s.selected])
export const allBrands = computed(() => [...new Set(picks.value.map((x) => x.brand))].sort())
export const status = ref(''),
  rev = ref(0)
let timer,
  writing = null,
  queued = '',
  noticeTimer,
  loaded = false,
  lastData = ''
export const revertAction = shallowRef(null)
export function note(t, action = null) {
  revertAction.value = action
  s.tip = t
  clearTimeout(noticeTimer)
  noticeTimer = setTimeout(
    () => {
      s.tip = ''
      revertAction.value = null
    },
    action ? 5000 : 4100
  )
}
export async function boot() {
  try {
    const d = await api('data')
    rev.value = d.rev
    data.value = markRaw(d)
    replaceObservations(d)
    Object.assign(desk, d.desk)
    if (desk.last) restore(desk.last)
    desk.extra ??= { total: o.budget, cart: {}, tax: 0 }
    lastData = JSON.stringify({ ...desk, last: snap() })
    s.error = ''
    loaded = true
    route()
  } catch (err) {
    s.error = '无法载入本机资料，请保留启动窗口后重新打开。' + err.message
  }
}
export function snap() {
  return JSON.parse(
    JSON.stringify({
      pref: o,
      appearance: appearanceOf(appearance),
      manual: manual.value,
      locks: locks.value,
      own: own.value,
      edit: s.edit,
      quoted: s.quoted,
    })
  )
}
export function restore(b) {
  s.lastRequest = ''
  Object.assign(o, initial, b.pref)
  Object.assign(appearance, appearanceOf(b.appearance))
  manual.value = { ...b.manual }
  locks.value = { ...b.locks }
  own.value = { ...b.own }
  s.edit = !!b.edit
  s.quoted = b.quoted || 0
}
export function remember() {
  s.undo.push(snap())
  if (s.undo.length > 35) s.undo.shift()
  s.redo = []
}
export function back(reverse = false) {
  const from = reverse ? s.redo : s.undo,
    to = reverse ? s.undo : s.redo
  if (!from.length) return
  to.push(snap())
  restore(from.pop())
  note(reverse ? '已重做' : '已撤销上次调整')
}
export function queue() {
  if (!loaded) return
  const body = JSON.stringify({ ...desk, last: snap() })
  if (body === lastData) return
  lastData = queued = body
  status.value = '正在保存'
  clearTimeout(timer)
  timer = setTimeout(flush, 150)
}
export async function flush() {
  clearTimeout(timer)
  if (writing) return writing
  writing = (async () => {
    while (queued) {
      const raw = queued
      queued = ''
      try {
        const saved = await api('save', { desk: JSON.parse(raw), rev: rev.value })
        rev.value = saved.rev
        status.value = '已保存到本机'
      } catch (e) {
        note(e.message)
        status.value = '未保存 · ' + e.message
        lastData = ''
        // A stale revision requires a new read. Do not retry over another tab.
        queued = ''
        break
      }
    }
  })()
  try {
    await writing
  } finally {
    writing = null
  }
}
export async function replaceDesk(next) {
  queue()
  await flush()
  if (status.value.startsWith('未保存')) throw Error('当前修改尚未保存。请先导出备份并刷新。')
  const saved = await api('save', { desk: next, rev: rev.value })
  rev.value = saved.rev
  loaded = false
  // Reload only after the whole replacement has committed to SQLite.
  location.reload()
}
watch(() => [desk, o, appearance, manual.value, locks.value, own.value, s.edit, s.quoted], queue, {
  deep: true,
})
document.addEventListener('visibilitychange', () => {
  if (document.hidden) flush()
})
window.addEventListener('beforeunload', (e) => {
  if (writing || queued || status.value.startsWith('未保存')) {
    flush()
    e.preventDefault()
    e.returnValue = true
  }
})
import { keys, direction } from './navigation.js'
const offsets = new Map()
const pages = keys
if ('scrollRestoration' in window.history) window.history.scrollRestoration = 'manual'
function route(restorePosition = false) {
  const hash = location.hash.slice(1)
  const next = hash === 'stress' ? 'sim' : pages.includes(hash) ? hash : 'home'
  s.stressLink = hash === 'stress'
  if (s.stressLink) s.simTab = '预算压力测试'
  if (hash === 'sim' && s.page === 'sim' && s.simTab === '预算压力测试' && restorePosition)
    s.simTab = '预算变化'
  if (next !== s.page) {
    offsets.set(s.page, window.scrollY)
    s.navDir = direction(s.page, next)
    s.page = next
  }
  s.panel = ''
  s.previewIds = null
  s.open = false
  s.showAI = false
  const top = restorePosition ? offsets.get(next) || 0 : 0
  window.scrollTo(0, 0)
  if (top)
    requestAnimationFrame(() => {
      if (s.page === next) window.scrollTo(0, top)
    })
}
window.addEventListener('hashchange', () => {
  const hash = location.hash.slice(1)
  if (hash !== s.page && !(hash === 'stress' && s.page === 'sim' && s.simTab === '预算压力测试')) route(true)
  else if (hash === 'sim' && s.stressLink) {
    s.simTab = '预算变化'
    s.stressLink = false
  }
})
export function openBudget(change = 2000) {
  s.simTab = '预算变化'
  s.sim = Math.min(MAX_BUDGET - o.budget, Math.max(budgetFloor.value - o.budget, change))
  go('sim')
}
export function go(page) {
  if (page === 'sim' && s.stressLink) s.simTab = '预算变化'
  if (location.hash === '#' + page) route()
  else {
    location.hash = page
    route()
  }
}
export const front = computed(() => {
  let prefs = Object.fromEntries(
    Object.keys(o)
      .filter((k) => k !== 'budget')
      .map((k) => [k, o[k]])
  )
  return frontier(
    (prefs.use !== 0 && prefs.workload !== 'daily') || prefs.ram > 32 || locks.value.ram?.endsWith('-x2')
      ? [...picks.value, ...pairs.value]
      : picks.value,
    prefs,
    locks.value,
    own.value
  )
})
// A size-only preview never enters the bill, export or price history.
export const feTrial = computed(() => {
  const prefs = Object.fromEntries(
    Object.keys(o)
      .filter((k) => k !== 'budget')
      .map((k) => [k, o[k]])
  )
  return frontier(
    picks.value,
    { ...prefs, integrated: false, gpuMemory: 32, modelGPU: FE, gpuBrand: 'RTX' },
    { ...locks.value, gpu: FE_ID },
    { ...own.value, gpu: FE_ID }
  ).list[0]
})
export const result = computed(() => choose(front.value, +o.budget, o.style))
export const parts = computed(() => (s.edit ? decode(manual.value) : result.value?.parts || {}))
export const amount = computed(() => cost(parts.value, own.value))
export const report = computed(() => assess(parts.value, o, +s.quoted, own.value, result.value))
export const performance = computed(() => benefit(parts.value, o))
export const setIds = (x) =>
  Object.fromEntries(
    Object.entries(x)
      .filter(([k, r]) => r)
      .map(([k, r]) => [k, r.id])
  )
export const decode = (x) =>
  Object.fromEntries(
    Object.entries(x)
      .filter(([k, id]) => byId.value[id]?.cat === k)
      .map(([k, id]) => [k, byId.value[id]])
  )
export function favorite(x) {
  let i = desk.favorites.indexOf(x.id)
  if (i < 0) desk.favorites.push(x.id)
  else desk.favorites.splice(i, 1)
  note(i < 0 ? '已收藏，可在「我的清单」查看' : '已取消收藏')
}
export function see(x) {
  if (!x) return
  s.prev = s.panel === 'pick' ? 'pick' : ''
  s.selected = x.id
  s.panel = 'detail'
  s.chartDays = 90
}
export function pick(k) {
  s.cat = k
  s.search = ''
  s.filter = ''
  s.panel = 'pick'
}
export function manualPick(x) {
  if (!x) return
  if (!x.price) return note('该商品暂无报价，先在详情中填写个人价格。')
  remember()
  const k = x.cat
  manual.value = { ...setIds(parts.value), [k]: x.id }
  s.edit = true
  if (locks.value[k] && locks.value[k] !== x.id) {
    delete locks.value[k]
    delete own.value[k]
  }
  if (k === 'gpu' && x.id !== FE_ID && o.modelGPU === FE) {
    o.modelGPU = ''
    o.gpuMemory = 0
    if (locks.value.gpu === FE_ID) delete locks.value.gpu
    if (own.value.gpu === FE_ID) delete own.value.gpu
  }
  if (k === 'monitor') {
    o.monitor = true
    if (x.verified) o.res = x.res
  }
  s.quoted = 0
  s.panel = ''
  note('已加入 ' + x.title)
}
export function lock(k, mine = false) {
  const x = parts.value[k]
  if (!x) return
  remember()
  if (mine) {
    // Reusing one component must not silently spend the saving on different parts.
    manual.value = setIds(parts.value)
    s.edit = true
    s.quoted = 0
    if (own.value[k]) delete own.value[k]
    else {
      own.value[k] = x.id
      locks.value[k] = x.id
      note(names[k] + (x.price ? '已沿用，少付 ' + money(x.price) : '已沿用'))
    }
  } else if (locks.value[k]) {
    delete locks.value[k]
    delete own.value[k]
  } else locks.value[k] = x.id
}
export function removePart(k) {
  remember()
  manual.value = setIds(parts.value)
  s.edit = true
  delete manual.value[k]
  delete locks.value[k]
  delete own.value[k]
  s.quoted = 0
  if (k === 'monitor') o.monitor = false
}
export function solve() {
  remember()
  s.edit = false
  s.quoted = 0
  go('build')
}
export function selectUse(i) {
  o.use = i
  o.workload = ''
  o.secondary = -1
  o.integrated = false
  if (i === 3 && o.gpuBrand === 'RX') o.cuda = false
}
export function unlockAll() {
  remember()
  locks.value = {}
  own.value = {}
}
export function chooseNotebook(text = '') {
  const options = readNotebook(text, +o.budget || 8000)
  if (options.error) return note(options.error)
  if (text.trim() || !desk.books.visited) Object.assign(desk.books.filters, options)
  desk.books.visited = true
  s.guide = false
  s.q = ''
  go('notebooks')
}
export async function start() {
  if (portableRequest(s.q)) return chooseNotebook(s.q)

  const change = s.q.trim() ? parseWish(s.q) : {}
  if (change.unsupported) return note(change.unsupported)
  if (s.explicitBudget && change.budget != null && change.budget !== o.budget)
    return note('请先确认采用哪一个预算。')
  if (s.q.trim() && !Object.keys(change).length)
    return note('没有识别出条件。请改写需求，或清空文字后使用表单。')
  const budget = change.budget ?? o.budget
  if (!validUnit(budget, true) || budget < budgetFloor.value || budget > MAX_BUDGET)
    return note('请设置 ' + budgetFloor.value + ' 到 ' + BUDGET_LABEL + ' 元之间的预算，最多两位小数')
  const text = s.q.trim()
  const hasResidue =
    s.page === 'home' &&
    (Object.keys(locks.value).length > 0 ||
      Object.keys(own.value).length > 0 ||
      (o.modelGPU && !change.modelGPU) ||
      (o.modelCPU && !change.modelCPU))
  let fresh = false
  if (hasResidue) {
    const decision = await ask(
      '如何处理上次的配件？',
      '全新装机',
      '全新装机会清除上次锁定、已有配件和指定型号。保留配件可继续使用原设置。取消可返回修改需求。',
      false,
      [],
      '保留配件继续'
    )
    if (!decision) return
    fresh = decision === true
    if (fresh && budget < 500) return note('全新装机预算至少 500 元，请调整预算或选择保留配件。')
  }
  const missed = unhandled(text)
  if (
    missed.length &&
    !(await ask(
      '有些要求尚未纳入选配',
      '忽略后继续',
      '只按已识别条件和表单设置生成（可用“白色 / 海景房 / 安静 / 32G 内存 / 2K 游戏”等关键词）。取消后可保留原文修改。',
      false,
      missed
    ))
  )
    return
  s.lastRequest = text
  remember()
  if (fresh) {
    locks.value = {}
    own.value = {}
    if (o.modelGPU === FE) o.gpuBrand = ''
    if (o.modelGPU) o.gpuMemory = 0
    o.modelGPU = ''
    o.modelCPU = ''
  }
  if (change.use != null) selectUse(change.use)
  if (change.modelGPU === FE) {
    o.gpuBrand = 'RTX'
    o.integrated = false
    change.gpuMemory = 32
  }
  Object.assign(o, change)
  s.q = ''
  s.explicitBudget = false
  s.edit = false
  s.quoted = 0
  go('build')
}
export function blank() {
  remember()
  manual.value = {}
  locks.value = {}
  own.value = {}
  s.edit = true
  s.quoted = 0
  go('build')
}
export function reset() {
  s.lastRequest = ''
  remember()
  Object.assign(appearance, appearanceOf())
  s.reserveCash = 0
  s.simTab = '预算变化'
  s.sim = 2000
  s.q = ''
  s.explicitBudget = false
  Object.assign(o, initial)
  locks.value = {}
  own.value = {}
  s.edit = false
  s.quoted = 0
  manual.value = {}
}
export function setAuto() {
  if (s.edit) {
    s.edit = false
    s.quoted = 0
  }
}
export function useBuild(x) {
  remember()
  restore({ ...x, manual: x.ids, edit: true })
  go('build')
}
export function saveBuild() {
  if (!Object.keys(parts.value).length) return note('请先选配件')
  const title = s.configName.trim() || scenes[o.use] + ' · ' + money(amount.value)
  const record = {
    ...snap(),
    ids: setIds(parts.value),
    id: crypto.randomUUID(),
    title,
    date: new Date().toLocaleString('zh-CN'),
    cost: amount.value,
    prices: Object.fromEntries(Object.entries(parts.value).map(([k, v]) => [k, v.price])),
  }
  desk.builds.unshift(record)
  s.panel = ''
  s.configName = ''
  note('已存为新版本，可到「我的清单」对照')
  queue()
  flush()
}
export function download(content, name, type = 'text/plain') {
  const a = document.createElement('a'),
    url = URL.createObjectURL(new Blob([content], { type }))
  a.href = url
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 3000)
}
export function share(items, pref, owned = {}, look = appearance) {
  const existing = Object.fromEntries(Object.entries(owned).filter(([k, v]) => items[k] === v))
  return {
    version: 1,
    items,
    budget: +pref.budget,
    use: pref.use,
    res: pref.res,
    owned: existing,
    ...(JSON.stringify(appearanceOf(look)) === JSON.stringify(appearanceOf())
      ? {}
      : { appearance: appearanceOf(look) }),
  }
}
export function exportParts(fmt) {
  if (fmt === 'card') {
    return makeCard(parts.value, { ...o }, { ...own.value }, amount.value, data.value.date, report.value)
      .then((card) => download(card, '装机雷达配置卡.png', 'image/png'))
      .catch(() => note('配置卡生成失败，可以改用长图或表格。'))
  }
  const c = parts.value,
    rows = Object.entries(c).map(([k, v]) => [
      names[k],
      v.name,
      v.id,
      v.custom ? '个人报价' : v.specOnly ? '公版规格，待核价' : '未税渠道参考',
      own.value[k] === v.id ? '已有' : v.price || '缺价',
      rawURL(v),
    ])
  if (fmt === 'json')
    return download(
      JSON.stringify(share(setIds(c), o, own.value), null, 2),
      '装机雷达配置.json',
      'application/json'
    )
  if (fmt === 'excel')
    return download(
      sheet(rows, amount.value, data.value.date),
      '装机雷达配置.xlsx',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    )
  if (fmt === 'csv')
    return download(
      '\uFEFF' +
        [
          ['品类', '型号', '商品编号', '口径', '金额', '来源'],
          ...rows,
          ['采购合计', amount.value],
          ['快照日期', data.value.date],
        ]
          .map((row) =>
            row
              .map(
                (t) =>
                  '"' +
                  String(t)
                    .replace(/^[=+\-@]/, "'$&")
                    .replaceAll('"', '""') +
                  '"'
              )
              .join(',')
          )
          .join('\r\n'),
      '装机雷达配置.csv',
      'text/csv'
    )
  if (fmt === 'pdf') {
    window.print()
    return
  }
  const canvas = document.createElement('canvas')
  canvas.width = 1080
  canvas.height = 470 + rows.length * 102
  const ctx = canvas.getContext('2d')
  ctx.fillStyle = '#f5f4f0'
  ctx.fillRect(0, 0, 1080, canvas.height)
  ctx.fillStyle = '#14171f'
  ctx.fillRect(0, 0, 1080, 290)
  ctx.fillStyle = '#c96a1b'
  ctx.fillRect(0, 290, 1080, 5)
  function write(t, x, y, fs, clr = '#14171f', max = 900) {
    ctx.fillStyle = clr
    ctx.font = '600 ' + fs + 'px "HarmonyOS Sans SC","PingFang SC","Microsoft YaHei",sans-serif'
    ctx.fillText(t, x, y, max)
  }
  write('装机雷达 · 配置单', 55, 80, 38, '#f8fafc')
  write(scenes[o.use] + '  /  ' + data.value.date, 55, 142, 24, '#cbd5e1')
  write('采购参考合计   ' + money(amount.value), 55, 232, 54, '#f5a623')
  rows.forEach(([k, n, id, t, p], i) => {
    let y = 370 + i * 102
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(45, y - 56, 990, 88)
    ctx.strokeStyle = '#e5e2db'
    ctx.lineWidth = 1
    ctx.strokeRect(45, y - 56, 990, 88)
    write(k, 72, y - 4, 22, '#64748b')
    write(n, 210, y - 8, 25, '#14171f', 620)
    ctx.font = '20px "JetBrains Mono",Consolas,monospace'
    ctx.fillStyle = '#64748b'
    ctx.fillText('ID ' + id, 210, y + 22)
    write(typeof p === 'number' ? money(p) : p, 862, y - 2, 27, '#2454c4', 155)
  })
  write(
    report.value.errors.length
      ? '有冲突，暂勿购买'
      : report.value.missing.length
        ? '信息待补全'
        : '核对 BIOS、供电接口及实际尺寸后购买',
    55,
    canvas.height - 90,
    23,
    '#14171f'
  )
  write(
    '电脑报价网 · 未税渠道参考，非最终售价。已有件不计，个人报价优先。',
    55,
    canvas.height - 42,
    21,
    '#64748b'
  )
  canvas.toBlob((b) => download(b, '装机雷达配置.png', 'image/png'))
}
export function replaceObservations(doc) {
  for (const key of Object.keys(observed)) if (!Object.hasOwn(doc.history, key)) delete observed[key]
  // Keep raw observations downloadable for auditing, not for trend advice on disputed SKUs.
  for (const [id, series] of Object.entries(doc.history))
    observed[id] = doc.rules[id]?.priceHold ? [] : series
}
export async function fillHistory(id, silent = false) {
  if (byId.value[id]?.specOnly) return note('公版仅有规格与个人价，没有渠道历史。')
  if (byId.value[id]?.priceHold) return note('本型号需要复核，暂停趋势分析。')
  if (s.seriesBusy) return
  s.seriesBusy = true
  try {
    const key = sourceId(id),
      batch = data.value.updated
    const r = await api('history', { id: key })
    if (data.value.updated !== batch) return false
    observed[key] = r.series
    data.value = markRaw({ ...data.value, history: { ...data.value.history, [key]: r.series } })
    if (!silent) note('已核对 ' + r.series.length + ' 个报价日')
    return true
  } catch (e) {
    if (!silent) note(e.message)
    return false
  } finally {
    s.seriesBusy = false
  }
}
export function gotoList(x) {
  s.cat = x.cat
  s.filter = ''
  s.search = x.chip || x.code || x.name
  go('parts')
}
export const daily = computed(() =>
  catalog.value.filter(
    (x) =>
      x.price > 0 &&
      !x.custom &&
      x.dated &&
      x.dated.delta !== 0 &&
      !x.used &&
      !x.bulk &&
      !x.priceHold &&
      !x.jump
  )
)
export function compareAdd(x) {
  if (s.compare.includes(x.id)) s.compare = s.compare.filter((t) => t !== x.id)
  else if (s.compare.length >= 4) note('最多同时比较四项')
  else {
    s.compare.push(x.id)
    note('已加入对比栏')
  }
}
export function saveLocalPrice(id, price, key = null) {
  if (price === '' || price === null) {
    delete desk.custom[id]
    delete desk.offerKeys[id]
    note('已恢复渠道参考价')
    return
  }
  if (!validUnit(price)) return note('单价需大于 0 且小于 100 万元，最多两位小数')
  if (key) desk.offerKeys[id] = key
  else delete desk.offerKeys[id]
  desk.custom[id] = Math.round(price * 100) / 100
  note('个人报价已应用，未改动历史记录')
}
export function importBuild(x) {
  if (
    !x ||
    x.version !== 1 ||
    !x.items ||
    !Object.keys(x.items).length ||
    Object.entries(x.items).some(
      ([k, id]) => !cats.includes(k) || typeof id !== 'string' || byId.value[id]?.cat !== k
    )
  )
    throw Error('需要装机雷达导出的有效 JSON 配置')
  const held = x.owned || {}
  if (
    typeof held !== 'object' ||
    Array.isArray(held) ||
    Object.entries(held).some(([k, v]) => !cats.includes(k) || !v || x.items[k] !== v)
  )
    throw Error('已有配件与型号不符，未改动清单。')
  if (x.items.gpu === FE_ID && !held.gpu && !byId.value[FE_ID]?.price)
    throw Error('分享文件不含私人价格。请先在装机工作台填写 RTX 5090 FE 个人报价，再导入。')
  const min = Object.keys(held).length ? 0 : 500
  if (
    x.budget !== undefined &&
    (!Number.isFinite(x.budget) || !validUnit(x.budget, true) || x.budget < min || x.budget > MAX_BUDGET)
  )
    throw Error('分享文件的预算无效，未改动清单。')
  blank()
  s.q = ''
  s.explicitBudget = false
  Object.assign(o, initial)
  if ([0, 1, 2].includes(x.res)) o.res = x.res
  locks.value = { ...held }
  own.value = { ...held }
  Object.assign(appearance, appearanceOf(x.appearance))
  s.lastRequest = ''
  manual.value = { ...x.items }
  o.monitor = !!x.items.monitor
  if (x.budget !== undefined) o.budget = x.budget
  if ([0, 1, 2, 3].includes(x.use)) o.use = x.use
}
