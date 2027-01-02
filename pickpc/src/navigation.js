// Hash aliases keep shared links working without duplicating destinations in the toolbar.
export const sections = [
  {
    label: '装机',
    links: { build: '装机工作台', check: '配置体检', upgrade: '旧机升级', notebooks: '笔记本' },
  },
  { label: '查价', links: { radar: '实时查价', prices: '整单核价', parts: '硬件库' } },
  { label: '决策', links: { sim: '预算模拟', lab: '游戏实测', learn: '选购指南' } },
  { label: '个人', links: { saved: '我的清单', setup: '设置和数据' } },
]
const aliases = {
  auto: 'build',
  device: 'upgrade',
  market: 'parts',
  rank: 'parts',
  brands: 'parts',
  coverage: 'prices',
  stress: 'sim',
  extra: 'sim',
}
export const parentPage = (key) => aliases[key] || key
export const groupFor = (key) => sections.find((g) => Object.hasOwn(g.links, parentPage(key)))
export const keys = sections.flatMap((x) => Object.keys(x.links)).concat(Object.keys(aliases))
export function direction(prev, next) {
  if (prev === 'home') return 'push'
  if (next === 'home') return 'pop'
  return keys.indexOf(next) > keys.indexOf(prev) ? 'forward' : 'back'
}
