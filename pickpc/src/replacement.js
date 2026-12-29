import { cost, conflicts, rates, resolutions } from './engine.js'

// One replacement, all other parts held fixed. Only grade things the catalog can actually compare.
export function metric(k, o) {
  if (k === 'cpu')
    return o.use === 2 || o.use === 3 || o.workload === 'code'
      ? ['多线程参考分', (x) => x.multi]
      : ['游戏参考分', (x) => x.game]
  if (k === 'gpu')
    return o.use === 3
      ? ['显存 GB', (x) => x.vram]
      : [resolutions[o.res] + (o.rt ? ' 光追' : ' 光栅') + ' 参考 FPS', (x) => rates(x, o)]
  return (
    {
      ram: ['容量 GB', (x) => x.capacity],
      ssd: ['容量 GB', (x) => x.gb],
      hdd: ['容量 GB', (x) => x.gb],
      psu: ['额定功率 W', (x) => x.power],
      monitor: ['刷新率 Hz', (x) => x.hz],
      mb: ['M.2 插槽数', (x) => x.m2],
      cooler: ['散热分档', (x) => x.cooling],
    }[k] || ['无可比指标', () => undefined]
  )
}
export function fitsRequest(x, o) {
  if (!x.verified || x.auto === false || x.used || x.price <= 0 || x.brand === o.ban) return false
  switch (x.cat) {
    case 'cpu':
      return !o.integrated || x.igpu
    case 'mb':
      return !o.minM2 || x.m2 >= o.minM2
    case 'hdd':
      return !o.hdd || x.gb >= o.hdd
    case 'cooler':
      return (
        !o.cooler ||
        (o.cooler === 'air' ? !x.radiator : o.cooler === 'liquid' ? !!x.radiator : x.radiator === +o.cooler)
      )
    case 'monitor':
      return x.res === o.res && (!o.monitorHz || x.hz >= o.monitorHz)
    case 'gpu':
      return !x.workstation || (o.use === 3 && o.proGPU)
    default:
      return true
  }
}
export function alternatives({ items, parts, own = {}, locks = {}, prefs, plan }) {
  const k = plan.category,
    had = parts[k],
    upgrade = plan.direction === 'upgrade'
  if (!had?.verified || locks[k] || own[k]) return []
  const [label, score] = metric(k, prefs)
  const before = score(had)
  const same =
    k === 'gpu' &&
    (plan.sameCore ||
      (plan.direction === 'same' &&
        !plan.changes?.gpuBrand &&
        !plan.changes?.modelGPU &&
        !plan.changes?.vram))
  const cheaper = plan.cheaper || plan.direction === 'cheaper'
  return items
    .flatMap((x) => {
      if (
        x.cat !== k ||
        x.id === had.id ||
        !fitsRequest(x, prefs) ||
        (same && (x.chip !== had.chip || x.vram !== had.vram))
      )
        return []
      if (cheaper && !(x.price < had.price)) return []
      const after = score(x)
      if (plan.near && (!before || !after || after < before * 0.9)) return []
      if (upgrade && (!before || !after || after <= before)) return []
      if (
        upgrade &&
        ((k === 'mb' && x.boardClass < had.boardClass) ||
          (k === 'gpu' && x.vram < had.vram) ||
          (k === 'monitor' && x.res < had.res))
      )
        return []
      const candidate = { ...parts, [k]: x }
      const check = conflicts(candidate, prefs)
      if (check.errors.length || check.missing.length) return []
      const total = cost(candidate, own)
      return [{ item: x, total, over: Math.max(0, total - prefs.budget), before, after, label }]
    })
    .sort(
      (a, b) =>
        a.over - b.over ||
        (upgrade ? b.after - a.after : 0) ||
        a.total - b.total ||
        a.item.id.localeCompare(b.item.id)
    )
}
