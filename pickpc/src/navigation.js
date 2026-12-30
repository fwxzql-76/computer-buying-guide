export const sections = [
  {
    label: '装机',
    links: {
      build: '装机工作台',
      auto: '按需求选',
      check: '配置体检',
      upgrade: '旧机升级',
      device: '我的电脑',
    },
  },
  {
    label: '行情',
    links: {
      radar: '行情雷达',
      parts: '硬件库',
      prices: '逐件核价',
      market: '价格行情',
      rank: '性能天梯',
      brands: '品牌研究室',
      coverage: '数据覆盖',
    },
  },
  {
    label: '决策',
    links: { sim: '决策模拟', stress: '预算压力', lab: '游戏实测', extra: '外设预算', learn: '选购指南' },
  },
  { label: '个人', links: { saved: '我的清单', setup: '设置和数据' } },
]
export const groupFor = (key) => sections.find((x) => Object.hasOwn(x.links, key))
export const keys = sections.flatMap((x) => Object.keys(x.links))
export function direction(prev, next) {
  if (prev === 'home') return 'push'
  if (next === 'home') return 'pop'
  return keys.indexOf(next) > keys.indexOf(prev) ? 'forward' : 'back'
}
