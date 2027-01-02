import { findMoney } from './needs.js'
import { MAX_BUDGET } from './budget.js'

export const jobs = ['办公多开', '差旅学习', '游戏娱乐', '剪辑创作', '本地 AI']
export const notebookDefaults = {
  budget: 8000,
  job: 0,
  os: '',
  ram: 0,
  size: '',
  disk: 0,
  weight: 0,
  gpu: '',
  search: '',
  sort: 'fit',
  brand: '',
  minPrice: 0,
  platform: false,
}
export const portableRequest = (q) =>
  /(笔记本|办公本|商务本|游戏本|轻薄本|全能本|macbook|手提电脑|移动工作站)/i.test(q) &&
  !/(?:不要|不考虑|不买|不用|不是)\s*(?:笔记本|办公本|商务本|游戏本|轻薄本)/.test(q)
export function readNotebook(q, budget = 8000) {
  const m = findMoney(q.replace(/rtx\s*[345]0[56789]0(?:\s*ti)?|(?<!\d)5090(?!\d|\s*元)/gi, '显卡'))
  if (/(?:\d{3,6}|[一二两三四五六七八九][千万])\s*(到|至|[-~])\s*\d{3,6}/.test(q))
    return { error: '请只填写笔记本预算上限。' }
  if (m.conflict != null || (m.budget != null && (!(m.budget > 0) || m.budget > MAX_BUDGET)))
    return { error: '请只写一个预算上限，范围为 1 至 500,000 元。' }
  const f = { ...notebookDefaults, budget: m.budget ?? (budget > 0 && budget <= MAX_BUDGET ? budget : 8000) }
  f.job = /本地\s*ai|训练|大模型|cuda/i.test(q)
    ? 4
    : /游戏|电竞/.test(q)
      ? 2
      : /视频|渲染|剪辑|设计/.test(q)
        ? 3
        : /轻薄|出差|便携|上课|学习|差旅/.test(q)
          ? 1
          : 0
  const brand = q.match(
    /ThinkPad|ThinkBook|Redmi|ROG|机械革命|七彩虹|外星人|联想|苹果|戴尔|惠普|小米|华为|华硕|荣耀|神舟|微星|宏碁|雷神|机械师/i
  )?.[0]
  if (brand)
    f.brand =
      ['ThinkPad', 'ThinkBook', 'Redmi', 'ROG'].find((b) => b.toLowerCase() === brand.toLowerCase()) || brand
  if (/macbook|macos|苹果/i.test(q)) f.os = 'macOS'
  if (/鸿蒙/.test(q)) f.os = '鸿蒙'
  if (/windows|win11|微软/i.test(q)) f.os = 'Windows'
  if (/不要独显|核显|不需要独显/.test(q)) {
    f.gpu = 'integrated'
    if (!/游戏|电竞|本地\s*ai/i.test(q)) f.job = 0
  } else if (/(?:rtx\s*50[56789]0|(?<!\d)5090(?!\d|\s*元))/i.test(q))
    f.gpu = q.match(/rtx\s*(50[56789]0)/i)?.[1] || '5090'
  else if (/独显|cuda|rtx/i.test(q)) f.gpu = 'rtx'
  const mem = q.match(/(?<![0-9])(8|16|24|32|36|64)\s*gb?(?!\s*显存)/i)
  if (mem) f.ram = +mem[1]
  const drive = q.match(/(?<![0-9])([12])\s*tb?/i)
  if (drive) f.disk = +drive[1] * 1024
  if (/(?:1[.]3|1[.]6|1[.]8|2[.]2)\s*(?:kg|公斤|千克)/i.test(q))
    f.weight = +q.match(/(1[.]3|1[.]6|1[.]8|2[.]2)\s*(?:kg|公斤|千克)/i)[1]
  else if (/轻薄|便携/.test(q) && !/游戏|大屏|1[568](?:\.\d)?\s*(?:英)?寸/.test(q)) f.weight = 1.6
  if (/小屏|1[34](?:\.\d)?\s*(?:英)?寸/.test(q)) f.size = 'small'
  if (/大屏|1[568](?:\.\d)?\s*(?:英)?寸/.test(q)) f.size = 'large'
  return f
}
