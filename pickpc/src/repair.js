import { assess, benefit, cats, choose, cost, frontier, names } from './engine.js'

// Search release sets in order of how many already-selected parts must be replaced.
// An unchanged, complete conflicting pair cannot become compatible by switching unrelated items.
function* groups(input, n, start = 0, prev = []) {
  if (n === 0) {
    yield prev
    return
  }
  for (let i = start; i <= input.length - n; i++) yield* groups(input, n - 1, i + 1, [...prev, input[i]])
}

export function repairPlans({ parts, prefs, items, own = {}, locks = {} }) {
  const before = assess(parts, prefs, 0, own)
  if (before.complete && !before.errors.length && before.amount <= prefs.budget)
    return { options: [], reason: '清单已齐，未发现需要修复的硬件冲突。' }
  const fixed = { ...locks, ...own }
  const populated = cats.filter((k) => parts[k])
  const editable = populated.filter((k) => !fixed[k])
  const unknown = populated.filter((k) => !parts[k].verified || (!parts[k].price && own[k] !== parts[k].id))
  const blocked = unknown.filter((k) => fixed[k])
  const forced = before.errors.filter((e) => e.keys.every((k) => fixed[k] && parts[k]))
  if (blocked.length || forced.length) {
    const keys = [...new Set([...blocked, ...forced.flatMap((x) => x.keys)])]
    return {
      options: [],
      blocked: keys,
      reason: '请先核对或解锁' + keys.map((k) => names[k]).join('、') + '。已有件与锁定项不会被自动移除。',
    }
  }
  // A missing slot may itself solve a requirement (for example, a CPU with no integrated graphics).
  const clauses = before.errors.filter((e) => e.keys.every((k) => parts[k])).map((e) => e.keys)
  const required = {
    ...prefs,
    monitor: !!(prefs.monitor || parts.monitor),
    hdd: prefs.hdd || (parts.hdd ? 1 : 0),
  }
  const oldBenefit = benefit(parts, prefs)
  const original = cost(parts, own)
  const tried = new Set()
  let checked = 0,
    closest = null
  const rank = (a, b) => a.removed - b.removed || a.loss - b.loss || a.cost - b.cost
  for (let n = 0; n <= Math.min(3, editable.length); n++) {
    const valid = []
    for (const release of groups(editable, n)) {
      if (
        unknown.some((k) => !release.includes(k)) ||
        clauses.some((group) => !group.some((k) => release.includes(k)))
      )
        continue
      const hold = Object.fromEntries(
        populated.filter((k) => !release.includes(k)).map((k) => [k, parts[k].id])
      )
      const keep = { ...hold, ...fixed }
      const pool = frontier(items, required, keep, own)
      checked++
      // Get one representative per set, favor the user's chosen budget strategy.
      const row = choose(pool, prefs.budget, prefs.style) || pool.list[0]
      if (!row) continue
      const after = row.parts
      if (Object.entries(keep).some(([k, id]) => id && after[k]?.id !== id)) continue
      if (populated.some((k) => !after[k] && !(k === 'gpu' && prefs.integrated))) continue
      const report = assess(after, required, 0, own)
      if (!report.complete || report.errors.length) continue
      const changed = cats.filter((k) => after[k]?.id !== parts[k]?.id)
      const key = cats.map((k) => after[k]?.id || '').join('|')
      if (!changed.length || tried.has(key)) continue
      tried.add(key)
      const removed = changed.filter((k) => !!parts[k]).length
      const choice = {
        parts: after,
        changed,
        removed,
        kept: populated.length - removed,
        cost: report.amount,
        delta: (Math.round(report.amount * 100) - Math.round(original * 100)) / 100,
        loss: Math.max(0, oldBenefit.score - report.b.score),
        before: oldBenefit,
        after: report.b,
        over: Math.max(0, Math.round((report.amount - prefs.budget) * 100) / 100),
      }
      if (choice.over) {
        if (
          !closest ||
          choice.over < closest.over ||
          (choice.over === closest.over && rank(choice, closest) < 0)
        )
          closest = choice
      } else valid.push(choice)
    }
    if (valid.length) return { options: valid.sort(rank).slice(0, 3), checked }
  }
  return {
    options: closest ? [closest] : [],
    checked,
    reason: closest
      ? '保留原预算时暂时无解，以下只供比较。'
      : '尝试最多替换三件后，仍未找到合适的组合。请检查预算、指定型号和锁定条件。',
  }
}
