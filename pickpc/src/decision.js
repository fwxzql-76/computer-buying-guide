import { benefit, money, round, names } from './engine.js'

export const profileLabels = ['显卡综合参考 FPS', '办公参考分', 'CPU 多线程参考点', '显存 GB']
export function metric(parts, o) {
  const b = benefit(parts, o)
  return [b.fps, b.score, b.multi, parts.gpu?.vram][o.use] || 0
}
// Fractions are relative to the available gain, not percentages of real performance.
export function landmarks(list, limit) {
  const viable = list.filter((x) => x.cost <= limit)
  if (!viable.length) return []
  const first = viable[0],
    last = viable.at(-1)
  const near = (fraction) => viable.find((x) => x.u >= first.u + (last.u - first.u) * fraction - 1e-8)
  const points = [
    ['最低可行', first, 0],
    ['性价比参考', near(0.8), 80],
    ['收益趋缓参考', near(0.95), 95],
  ]
  return points
    .filter(([, x], i) => !i || x.cost !== points[i - 1][1].cost)
    .map(([label, x, percent]) => ({ label, cost: x.cost, u: round(x.u), percent }))
}

export function opportunity(list, current, candidate, limit, o) {
  if (!candidate) return null
  const threshold = Math.max(metric(current, o), metric(candidate.parts, o))
  if (!threshold) return null
  const option = list.find((x) => x.cost <= limit && metric(x.parts, o) > threshold)
  return option
    ? {
        ...option,
        metric: metric(option.parts, o),
        gain: round((metric(option.parts, o) / metric(current, o) - 1) * 100),
      }
    : null
}

export function verdict(current, candidate, delta, o) {
  if (!candidate) return ''
  const changed = Object.keys({ ...current, ...candidate }).filter((k) => current[k]?.id !== candidate[k]?.id)
  if (!changed.length) return '可以保留原方案'
  const main = metric(current, o),
    target = metric(candidate, o)
  const why = changed.map((k) => names[k]).join('、')
  if (!main || !target) return '缺少可比测试，先看换了哪些部件'
  if (delta > 0 && main === target)
    return [
      '只看显卡表现，可以省下 ' + money(delta),
      '办公参考分持平，不必为分数加钱',
      '处理器参考持平，优先看内存和存储',
      '显存容量相同，先核对软件支持',
    ][o.use]
  if (delta < 0 && target >= main) return '主指标不降，少花 ' + money(-delta)
  if (delta > 0 && target < main) return '加价后主指标下降，先保留原方案'
  if (delta <= 0 && target < main)
    return '省下 ' + money(-delta) + '，主指标降低 ' + round((1 - target / main) * 100) + '%'
  return '主要变化在' + why
}
export function explainTrade(current, after, o) {
  const a = current.cpu,
    b = after.cpu,
    r = after.ram,
    d = after.ssd,
    g = after.gpu
  const facts = []
  if (a?.id !== b?.id && a && b)
    facts.push('处理器从 ' + a.code + ' 换成 ' + b.code + (b.multi > a.multi ? '，多线程参考更高' : ''))
  if (current.gpu && g && current.gpu.id !== g.id)
    facts.push('显卡从 ' + current.gpu.code + ' 换成 ' + g.code)
  if (r?.capacity !== current.ram?.capacity) facts.push('内存变为 ' + r.capacity + ' GB')
  if (d?.gb !== current.ssd?.gb) facts.push('固态变为 ' + d.gb + ' GB')
  if (o.use === 0 && current.gpu?.id === g?.id && g)
    facts.push(
      o.workload === 'esports' ? '显卡没换，竞技低帧还需要对应游戏实测' : '显卡没换，不能据此推断游戏帧率上升'
    )
  if (o.use === 3 && current.gpu?.chip !== g?.chip) facts.push('显存和驱动生态都会影响实际可用模型')
  return facts.length ? facts.join('。') + '。' : ''
}
