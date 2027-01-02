import { MAX_BUDGET } from './budget.js'
import { notebookDefaults } from './bookFilters.js'
import { archive } from './bookArchive.js'
import bookIds from '../data/notebook-ids.json' with { type: 'json' }
import { appearanceOf } from './appearance.js'
import { cats, initial } from './engine.js'
import { validUnit } from './input.js'
import { safeUrl } from './offers.js'
const record = (x) => x && typeof x === 'object' && !Array.isArray(x)
const check = (x, name) => {
  if (!x) throw Error('备份中有无效的' + name + '，本机数据未修改。')
}
const sku = (id) =>
  typeof id === 'string' && /^(?:cpu|gpu|ram|ssd|hdd|psu|mb|case|monitor|cooler)-[a-z0-9]+(?:-x2)?$/.test(id)
const amount = (n) => Number.isFinite(n) && n >= 0 && n <= 10000000 && /^\d+(?:\.\d{1,2})?$/.test(String(n))
function specs(v) {
  check(record(v), '需求')
  const clean = { ...initial }
  for (const [field, defaultValue] of Object.entries(initial)) {
    if (v[field] == null) continue
    check(typeof v[field] === typeof defaultValue, field)
    if (typeof defaultValue === 'number')
      check(
        Number.isFinite(v[field]) && v[field] >= -1 && v[field] <= (field === 'budget' ? MAX_BUDGET : 100000),
        field
      )
    clean[field] = v[field]
  }
  check(
    [0, 1, 2, 3].includes(clean.use) &&
      [0, 1, 2].includes(clean.res) &&
      [0, 1, 2, 3].includes(clean.style) &&
      [-1, 0, 1, 2, 3].includes(clean.secondary),
    '场景'
  )
  return clean
}
function parts(map) {
  check(
    record(map) &&
      Object.entries(map).every(([cat, id]) => cats.includes(cat) && sku(id) && id.startsWith(cat + '-')),
    '配件编号'
  )
  return { ...map }
}
function snapshot(s) {
  check(record(s), '清单')
  return {
    pref: specs(s.pref),
    appearance: appearanceOf(s.appearance),
    manual: parts(s.manual || {}),
    locks: parts(s.locks || {}),
    own: parts(s.own || {}),
    edit: !!s.edit,
    quoted: amount(s.quoted) ? s.quoted : 0,
  }
}
export function readBackup(text) {
  if (new TextEncoder().encode(text).length > 3_500_000) throw Error('备份文件过大，请使用数据库备份。')
  const doc = JSON.parse(text, (k, v) => {
    check(!['__proto__', 'constructor', 'prototype'].includes(k), '字段')
    return v
  })
  const raw = doc?.format === 'radar-backup-v1' ? doc.desk : doc
  check(
    record(raw) &&
      Array.isArray(raw.builds) &&
      Array.isArray(raw.favorites) &&
      record(raw.alerts) &&
      record(raw.custom),
    '备份格式'
  )
  const desk = {
    builds: [],
    favorites: [],
    stores: {},
    custom: {},
    offerKeys: {},
    alerts: {},
    receipts: {},
    dark: !!raw.dark,
    expert: !!raw.expert,
    reduced: !!raw.reduced,
  }
  for (const b of raw.builds) {
    check(
      typeof b?.id === 'string' &&
        typeof b.title === 'string' &&
        typeof b.date === 'string' &&
        amount(b.cost) &&
        record(b.prices),
      '版本记录'
    )
    check(
      Object.entries(b.prices).every(
        ([cat, value]) => cats.includes(cat) && Number.isFinite(value) && validUnit(value, true)
      ),
      '版本价格'
    )
    desk.builds.push({
      ...snapshot(b),
      ids: parts(b.ids),
      id: b.id,
      title: b.title,
      date: b.date,
      cost: b.cost,
      prices: { ...b.prices },
    })
  }
  check(raw.favorites.every(sku), '收藏')
  desk.favorites = [...raw.favorites]
  for (const key of ['alerts', 'custom']) {
    for (const [id, v] of Object.entries(raw[key])) {
      check(sku(id) && Number.isFinite(v) && validUnit(v), '价格')
      desk[key][id] = v
    }
  }
  for (const [id, rows] of Object.entries(raw.stores || {})) {
    check(sku(id) && Array.isArray(rows) && rows.length <= 500, '报价记录')
    for (const r of rows) {
      check(
        record(r) &&
          Number.isFinite(r.price) &&
          validUnit(r.price) &&
          typeof r.channel === 'string' &&
          ['全新', '二手'].includes(r.condition),
        '报价行'
      )
      if (r.link) r.link = safeUrl(String(r.link))
    }
    desk.stores[id] = rows
  }
  for (const [id, key] of Object.entries(raw.offerKeys || {})) {
    check(
      sku(id) &&
        typeof key === 'string' &&
        desk.stores[id]?.some((x) => x.key === key && x.price === desk.custom[id]),
      '已采用的报价'
    )
    desk.offerKeys[id] = key
  }
  for (const [key, flags] of Object.entries(raw.receipts || {})) {
    check(Array.isArray(flags) && flags.every((s) => /^\d+-\d+$/.test(s)), '验机清单')
    desk.receipts[key] = flags
  }
  if (raw.last) desk.last = snapshot(raw.last)
  if (raw.extra) {
    check(
      amount(raw.extra.total) &&
        amount(raw.extra.tax) &&
        record(raw.extra.cart) &&
        Object.values(raw.extra.cart).every(
          (x) =>
            (x?.price === '' || (Number.isFinite(x?.price) && validUnit(x.price, true))) &&
            typeof x.name === 'string'
        ),
      '外设预算'
    )
    desk.extra = raw.extra
  }
  const ids = new Set([...bookIds, ...archive.map((x) => x.id)])
  const b = raw.books
  const filters = { ...notebookDefaults }
  if (record(b?.filters))
    for (const [k, v] of Object.entries(filters)) {
      const val = b.filters[k]
      if (typeof v === typeof val && (typeof v !== 'string' || val.length <= 100)) filters[k] = val
    }
  if (!(filters.budget >= 1 && filters.budget <= MAX_BUDGET)) filters.budget = 8000
  if (![0, 1, 2, 3, 4].includes(filters.job)) filters.job = 0
  const safeIds = (rows) => (Array.isArray(rows) ? [...new Set(rows.filter((id) => ids.has(id)))] : [])
  desk.books = {
    filters,
    visited: !!b?.visited,
    favorites: safeIds(b?.favorites),
    compared: safeIds(b?.compared).slice(0, 3),
    prices: Object.fromEntries(
      Object.entries(b?.prices || {}).filter(
        ([id, v]) => ids.has(id) && typeof v === 'number' && validUnit(v)
      )
    ),
  }
  return desk
}
