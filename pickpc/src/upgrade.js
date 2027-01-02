import { MAX_BUDGET } from './budget.js'
import { initial, cats, frontier, benefit, conflicts, cost, round, names } from './engine.js'
import { metric } from './decision.js'
import { validUnit } from './input.js'
export const paths = [
  ['只换显卡', ['gpu']],
  ['处理器和散热', ['cpu', 'cooler']],
  ['显卡和电源', ['gpu', 'psu']],
  ['处理器、主板和内存', ['cpu', 'cooler', 'ram', 'mb']],
  ['保留机箱和硬盘', ['cpu', 'cooler', 'ram', 'mb', 'psu', 'gpu']],
  ['不限换件范围', cats],
]
export function upgradeSpace(items, existing, pinned, { use, res, cuda, proGPU }) {
  const options = {
    ...initial,
    use,
    res: existing.monitor?.res ?? res,
    cuda,
    proGPU,
    monitor: !!existing.monitor,
    hdd: existing.hdd?.gb || 0,
    ram: Math.max(16, existing.ram?.capacity || 0),
    ssd: Math.max(500, existing.ssd?.gb || 0),
    style: 2,
  }
  const old = Object.fromEntries(
    Object.entries(existing)
      .filter(([, x]) => x)
      .map(([k, x]) => [k, x.id])
  )
  const required = Object.keys(old)
  const issues = conflicts(existing, options)
  const complete =
    !issues.missing.length && !issues.errors.length && Object.values(existing).every((x) => x.verified)
  const beforeScore = complete ? benefit(existing, options).score : null
  const beforeMetric = complete ? metric(existing, options) : null
  const routes = complete
    ? paths
    : [
        ['补齐缺件，保留已选', []],
        ['补齐并允许调整', cats],
      ]
  const explored = new Map(),
    candidates = new Map()
  const details = []
  for (const [route, replace] of routes) {
    const hold = Object.fromEntries(
      required.filter((k) => pinned.includes(k) || !replace.includes(k)).map((k) => [k, old[k]])
    )
    const key = JSON.stringify(hold)
    let frontierResult = explored.get(key)
    if (!frontierResult) {
      frontierResult = frontier(items, options, hold, hold, old)
      explored.set(key, frontierResult)
    }
    const seen = []
    for (const plan of frontierResult.list) {
      const pc = plan.parts
      if (Object.entries(hold).some(([k, id]) => pc[k]?.id !== id)) continue
      // A plan must account for every selected accessory. Don't silently drop a disk or screen.
      if (required.some((k) => !pc[k])) continue
      const signature = cats.map((k) => pc[k]?.id || '').join('/')
      let candidate = candidates.get(signature)
      if (!candidate) {
        const keep = Object.fromEntries(required.filter((k) => pc[k]?.id === old[k]).map((k) => [k, old[k]]))
        const total = cost(pc, keep)
        const changes = cats.filter((k) => pc[k] && !keep[k])
        const score = benefit(pc, options).score
        if (total !== plan.cost || conflicts(pc, options).errors.length) continue
        if (complete && changes.length && (score <= beforeScore || metric(pc, options) < beforeMetric))
          continue
        candidate = {
          id: signature,
          keep,
          total,
          pc,
          score,
          metric: metric(pc, options),
          changes,
          kept: Object.keys(keep).length,
          gain: complete ? round(score - beforeScore) : null,
          routes: [],
        }
        candidates.set(signature, candidate)
      }
      candidate.routes.push(route)
      seen.push(candidate)
    }
    const improvements = seen.filter((x) => x.changes.length)
    details.push({
      name: route,
      choices: improvements,
      reason: frontierResult.reason,
      canKeep: seen.some((x) => !x.changes.length),
    })
  }
  const byScore = (a, b) =>
    b.score - a.score || a.total - b.total || b.kept - a.kept || a.id.localeCompare(b.id)
  const pool = [...candidates.values()].filter((x) => x.changes.length).sort(byScore)
  const missed = issues.missing
  return {
    options,
    complete,
    missing: missed,
    errors: issues.errors,
    old,
    details,
    beforeMetric,
    beforeScore,
    pool,
  }
}
export function upgradeOptions(space, budget) {
  if (!validUnit(budget, true) || +budget > MAX_BUDGET) return { invalid: true, choices: [] }
  const available = space.pool.filter((x) => x.total <= +budget)
  const best = available[0]
  const zero = space.details.some((x) => x.canKeep)
  const keepFirst = [...available].sort(
    (a, b) => b.kept - a.kept || b.score - a.score || a.total - b.total
  )[0]
  // Three distinct outcomes: retain parts, spend less, or maximize utility.
  const saving = best
    ? [...available]
        .filter((x) => x.score >= best.score - 3)
        .sort((a, b) => a.total - b.total || b.score - a.score)[0]
    : null
  const main = space.complete
    ? [...available]
        .filter((x) => x.metric > space.beforeMetric)
        .sort((a, b) => b.metric - a.metric || b.score - a.score || a.total - b.total)[0]
    : null
  const minimal = [...available].sort((a, b) => a.total - b.total || b.kept - a.kept || b.score - a.score)[0]
  const seen = new Set(),
    choices = []
  const lanes = space.complete
    ? [
        [['帧率优先', '办公优先', '多线程优先', '显存优先'][space.options.use], main],
        ['综合方案', best],
        ['少换件', keepFirst],
        ['少花钱', saving],
      ]
    : [
        ['优先保留', keepFirst],
        ['最低补齐', minimal],
        ['综合方案', best],
      ]
  for (const [title, plan] of lanes) {
    if (plan && !seen.has(plan.id)) {
      choices.push({ ...plan, title })
      seen.add(plan.id)
    }
  }
  const next = space.pool
    .filter((x) => x.total > +budget && x.total <= MAX_BUDGET && (!best || x.score > best.score + 0.5))
    .sort((a, b) => a.total - b.total || b.score - a.score)[0]
  const rows = space.details.map((r) => {
    const found = r.choices
      .filter((x) => x.total <= +budget)
      .sort((a, b) => b.score - a.score || a.total - b.total)[0]
    const min = [...r.choices].sort((a, b) => a.total - b.total)[0]
    return { route: r.name, best: found, min, blocked: r.reason }
  })
  return { choices, rows, next, zero }
}
export function changeLabel(v) {
  return v.changes.length <= 3 ? v.changes.map((k) => names[k]).join('、') : v.changes.length + ' 件配件'
}
