import { MAX_BUDGET, BUDGET_LABEL } from './budget.js'
// Model output is a proposed route only. All facts come from the local snapshot.
import {
  parseWish,
  frontier,
  choose,
  conflicts,
  psNeed,
  cost,
  names,
  scenes,
  trend,
  forecast,
  money,
} from './engine.js'
import { alternatives } from './replacement.js'
import { describeNeeds, budgetChanges, profiles } from './needs.js'
import { verdict, explainTrade, opportunity } from './decision.js'

export const tools = {
  solve_build: '按条件选配',
  compare_budget: '比较预算',
  check_conflicts: '核对兼容与供电',
  query_price_trend: '查报价历史',
  find_alternatives: '查可换型号',
}
const categories = [
  ['cpu', /处理器|cpu|锐龙|i[3579]-/i],
  ['gpu', /显卡|显存|rtx|radeon|[na]\s*卡/i],
  ['psu', /电源|功耗|供电/],
  ['ram', /内存|ddr/i],
  ['mb', /主板/],
  ['ssd', /固态|ssd/i],
  ['hdd', /机械盘|机械硬盘/],
  ['case', /机箱/],
  ['cooler', /散热|冷排/],
  ['monitor', /屏幕|显示器/],
]
export function planQuestion(q, answer = null) {
  const changes = parseWish(q)
  if (changes.unsupported) return { problem: changes.unsupported }
  const amounts = budgetChanges(q)
  if (amounts.length > 1) return { problem: '发现多个预算变化额，请一次只说一个，比如「再添两千」。' }
  const delta = amounts[0] || 0
  const build =
    /想买|想要|装一|选一|配一|帮我配|预算|组一|搭配一|组装|改成|改为|按.*配/.test(q) || changes.budget != null
  const better = /更好|更强|升级(?!旧(?:电脑|机)|空间)|高一档|性能(?:更)?高|更快|更大|强一点|提一档/.test(q)
  const less = /便宜|省钱|平替|降级|降一档|便宜点|低一档|省点钱/.test(q)
  const direction = better ? 'upgrade' : less ? 'cheaper' : 'same'
  const replace =
    /换|平替|替代|同核心/.test(q) || better || /降级|降一档/.test(q) || (less && /找|推荐|选一/.test(q))
  const price = /价格|贵|低点|低价|便宜|走势|行情|跌|涨价|值不值得等|买入|现在买/.test(q)
  const fit =
    /体检|电源|供电|功耗|兼容|带得动|能装上|搭不搭配|装得下|能装下|冲突|插槽|有问题|够用吗|核对/.test(q)
  const calls = []
  const explicit = categories.find(([, pattern]) => pattern.test(q))?.[0]
  const category = explicit || (Object.hasOwn(names, answer?.category) ? answer.category : 'gpu')
  if (replace && /显卡|[na]\s*卡|rtx/i.test(q) && changes.vram == null) {
    const amount = q.match(/(?:[na]\s*卡|显卡)\s*(8|12|16|24|32)\s*g/i)
    if (amount) changes.vram = +amount[1]
  }
  if (
    (build && changes.budget != null) ||
    (!replace && /想买|想要|改成|改为|帮我配|装一|选一|搭配一|组装/.test(q) && Object.keys(changes).length)
  )
    calls.push('solve_build')
  if (replace && (!delta || explicit)) calls.push('find_alternatives')
  if (delta) calls.push('compare_budget')
  if (price) calls.push('query_price_trend')
  if (fit) calls.push('check_conflicts')
  if (!calls.length && /给我配|想装|帮我配|组装|配一台/.test(q)) calls.push('solve_build')
  if (calls.includes('solve_build') && calls.length === 1) calls.push('check_conflicts')
  const recognized = calls.length > 0
  if (answer) {
    for (const name of answer.tools || [])
      if (Object.hasOwn(tools, name) && !calls.includes(name)) calls.push(name)
    // Keep program-recognized numeric constraints. No amount or SKU may come from a model guess.
    for (const [key, re] of Object.entries({
      wifi: /无线|wifi|蓝牙/i,
      monitor: /屏幕|显示器|仅主机|只要主机/,
      quiet: /噪|静音|安静/,
      white: /白色|全白|纯白/,
      rt: /光追/,
      cuda: /cuda/i,
    })) {
      if (changes[key] == null && re.test(q) && typeof answer.constraints?.[key] === 'boolean')
        changes[key] = answer.constraints[key]
    }
  }
  return {
    calls: calls.slice(0, 3),
    category,
    changes,
    delta,
    recognized,
    build,
    direction,
    cheaper: less,
    near: /平替/.test(q),
    sameCore: /同核心|同芯片/.test(q),
  }
}

export function clarification(plan, current = {}) {
  if (!plan.calls?.includes('solve_build') || !plan.build || /^(?:改成|改为|帮我改)/.test(current.q || ''))
    return null
  const c = plan.changes
  // If the user already has an active build on the workbench and only adjusts budget/constraints,
  // inherit the existing use/resolution/monitor context instead of resetting to cold-start Q&A.
  if (
    current.hasBuild &&
    c.budget != null &&
    !/新配|重配一台|另配|帮我配一台/.test(current.q || '') &&
    /(?:降到|升到|调到|改到|改为|预算[：:\s]?\d|加到|减到|压到|提高到)/.test(current.q || '')
  )
    return null
  if (c.budget == null && !/当前预算/.test(current.q || ''))
    return {
      text: '总预算是多少？可以直接回复金额。',
      options: ['预算 5000 元', '预算 8000 元', '预算 12000 元', '按当前预算'],
    }
  if (c.use == null) return { text: '主要拿它做什么？', options: scenes }
  if (c.res == null && c.use === 0)
    return { text: '主要在哪种分辨率下玩游戏？', options: ['1080p 游戏', '2K 游戏', '4K 游戏'] }
  if (c.monitor == null) return { text: '这笔预算需要包含显示器吗？', options: ['已有显示器', '含显示器'] }
  return null
}
function brief(p) {
  return [
    p.cpu?.code,
    p.gpu?.code || (p.cpu?.igpu ? '核显' : null),
    p.ram?.capacity && p.ram.capacity + ' GB 内存',
  ]
    .filter(Boolean)
    .join(' / ')
}
export function evaluate(plan, ctx) {
  const { items, history, own, locks } = ctx
  const prefs = { ...ctx.o, ...plan.changes }
  const steps = [],
    lines = []
  const record = (tool, message, ids = []) =>
    steps.push({ tool, label: tools[tool], message, ids: ids.filter(Boolean) })
  let parts = ctx.parts,
    changes = null,
    replaceId = null,
    focusId = null,
    href = 'build',
    base = null
  const candidates = () => (base ??= frontier(items, prefs, locks, own))
  if (plan.problem) return { text: plan.problem, steps }
  if (!(prefs.budget >= 500 && prefs.budget <= MAX_BUDGET))
    return { text: '请填写 500 到 ' + BUDGET_LABEL + ' 元之间的预算。', steps }
  for (const tool of plan.calls) {
    if (tool === 'solve_build') {
      const f = candidates(),
        next = choose(f, prefs.budget, prefs.style)
      record(
        tool,
        '预算 ' + money(prefs.budget) + '，' + f.list.length + ' 个可选价位',
        next ? [next.parts.cpu.id, next.parts.gpu?.id] : []
      )
      if (!next) {
        lines.push(f.reason || '已知可行方案最低 ' + money(f.list[0]?.cost) + '，超过预算，未放宽条件。')
        return { text: lines.join('\n'), steps, url: 'auto' }
      }
      parts = next.parts
      if (Object.keys(plan.changes).length) changes = plan.changes
      lines.push('采购参考 ' + money(next.cost) + '，' + brief(parts) + '。')
      if (profiles[prefs.workload]) lines.push(profiles[prefs.workload].hint)
    }
    if (tool === 'check_conflicts') {
      const activePrefs = changes || replaceId ? prefs : ctx.o
      const check = conflicts(parts, activePrefs),
        n = psNeed(parts.cpu, parts.gpu)
      record(tool, check.errors.length + ' 项冲突，' + check.missing.length + ' 项待补', [
        parts.cpu?.id,
        parts.mb?.id,
        parts.psu?.id,
      ])
      if (
        parts.cpu?.verified &&
        (!parts.gpu || parts.gpu.verified) &&
        parts.psu?.verified &&
        !check.missing.includes('显卡')
      ) {
        lines.push(
          '电源 ' +
            parts.psu.power +
            ' W，按当前规则建议至少 ' +
            n +
            ' W。' +
            (parts.gpu?.pins ? '显卡接口 ' + parts.gpu.pins + '。' : '')
        )
      }
      if (check.errors.length) {
        lines.push(...check.errors.map((e) => e.s))
        href = 'check'
      } else if (check.missing.length) {
        lines.push('还缺 ' + check.missing.join('、') + '，暂不能下结论。')
        href = 'check'
      } else lines.push('已知规则未发现冲突。' + (check.warnings[0] || '仍需核对具体版本。'))
    }
    if (tool === 'compare_budget') {
      if (!plan.delta) {
        record(tool, '缺少预算变化额')
        lines.push('需要加减多少钱？例如“多花 2000”。')
        continue
      }
      const limit = +prefs.budget + plan.delta
      if (limit < 500 || limit > MAX_BUDGET) {
        record(tool, '超出预算范围')
        lines.push('调整后预算超出支持范围。')
        continue
      }
      const f = candidates(),
        next = choose(f, limit, prefs.style)
      record(tool, '调整后预算 ' + money(limit), next ? [next.parts.cpu.id, next.parts.gpu?.id] : [])
      if (!next) {
        lines.push('按现有要求无法在 ' + money(limit) + ' 内配齐。')
        continue
      }
      const diff = next.cost - cost(parts, own)
      const alt = opportunity(f.list, parts, next, limit, prefs)
      lines.push(
        '按 ' +
          money(limit) +
          ' 重算，合计 ' +
          money(next.cost) +
          '。' +
          verdict(parts, next.parts, diff, prefs) +
          '。' +
          explainTrade(parts, next.parts, prefs)
      )
      if (alt) lines.push('另有 ' + money(alt.cost) + ' 的方案，主指标比当前高 ' + alt.gain + '%。')
      href = 'sim'
    }
    if (tool === 'find_alternatives') {
      const k = plan.category,
        had = parts[k]
      if (!had || locks[k] || own[k]) {
        record(tool, '未替换')
        lines.push('请先选好或解锁' + names[k] + '，我会保留其他配件。')
        continue
      }
      const candidate = alternatives({ items, parts, own, locks, prefs, plan })[0]
      const other = candidate?.item
      record(
        tool,
        plan.direction === 'upgrade'
          ? '只比较兼容且主指标提高的型号'
          : plan.cheaper
            ? '只比较符合条件的低价型号'
            : '保留其他配件与已设置条件',
        [had.id, other?.id]
      )
      if (!other) {
        lines.push(
          plan.direction === 'upgrade'
            ? '当前没有能证明升级且满足条件的' +
                names[k] +
                '。可检查锁定的型号、散热和供电，或调整其他配件。原清单未变。'
            : '没有核对到合适的替换型号，未改清单。'
        )
        continue
      }
      const change = Math.round((other.price - had.price) * 100) / 100
      const { total, before, after, label } = candidate
      parts = { ...parts, [k]: other }
      lines.push(
        had.title +
          ' → ' +
          other.title +
          '，' +
          (change === 0 ? '同价' : (change > 0 ? '多花 ' : '节省 ') + money(Math.abs(change))) +
          '，整机 ' +
          money(total) +
          '。'
      )
      if (before && after) {
        lines.push(
          label +
            ' ' +
            before +
            ' → ' +
            after +
            '。' +
            (after < before ? '价格更低，但这项指标也会下降。' : '')
        )
        if (k === 'cpu' && (!other.benchCPU || !had.benchCPU))
          lines.push('含分档估计，差距较小时建议保留原件。')
        else if (plan.direction === 'upgrade' && (after - before) / before < 0.05)
          lines.push('参考差距不足 5%，仅为这一项提升换件意义不大。')
      }
      if (total > prefs.budget) {
        lines.push('超过预算 ' + money(total - prefs.budget) + '，仅供比较。')
      } else if (!changes) replaceId = other.id
      focusId = other.id
    }
    if (tool === 'query_price_trend') {
      const x = parts[plan.category]
      if (!x) {
        lines.push('当前清单没有' + names[plan.category] + '，请先选型号。')
        record(tool, '缺少型号')
        continue
      }
      if (x.jump || x.priceHold) {
        lines.push(x.title + ' 的渠道价格待复核，暂不提供购买建议或预测。请核对商家原价和包装。')
        record(tool, '价格待复核', [x.id])
        continue
      }
      const points = history[x.id] || [],
        stats = trend(points),
        check = forecast(points)
      record(tool, points.length + ' 个真实报价日', [x.id])
      lines.push(
        stats
          ? x.title +
              ' 最近渠道价 ' +
              money(stats.cur) +
              '，观察期最低 ' +
              money(stats.low) +
              '。' +
              stats.advice +
              '。' +
              (check?.ok ? '有回测依据，可在详情查看区间。' : '暂不预测涨跌。')
          : '暂无可靠的历史报价。'
      )
      focusId = x.id
      if (href !== 'sim') href = 'radar'
    }
  }
  return {
    text: lines.join('\n'),
    choices: describeNeeds(plan.changes),
    steps,
    changes,
    replaceId,
    focusId,
    url: href,
    change: plan.delta,
  }
}
