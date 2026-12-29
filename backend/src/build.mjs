import { catalog } from './catalog.mjs'

export class InputError extends Error {
  constructor(message, status = 400) {
    super(message)
    this.status = status
  }
}

const profiles = {
  gaming: { label: '游戏', cpu: 0.29, gpu: 0.57, ram: 0.08, ssd: 0.06, ramTarget: 32, tbTarget: 2 },
  office: { label: '办公', cpu: 0.55, gpu: 0, ram: 0.25, ssd: 0.20, ramTarget: 16, tbTarget: 1 },
  creation: { label: '创作', cpu: 0.36, gpu: 0.25, ram: 0.24, ssd: 0.15, ramTarget: 64, tbTarget: 4 },
  ai: { label: '本地 AI', cpu: 0.15, gpu: 0.6, ram: 0.18, ssd: 0.07, ramTarget: 64, tbTarget: 2 },
}

function preferences(input) {
  if (!input || Array.isArray(input) || typeof input !== 'object') throw new InputError('请提交 JSON 对象。')
  const { budget, usage, allowUsed, notes = '' } = input
  if (!Number.isInteger(budget) || budget < 1000 || budget > 50000) throw new InputError('预算须为 1000 至 50000 元的整数。')
  if (typeof usage !== 'string' || !Object.hasOwn(profiles, usage)) throw new InputError('请选择游戏、办公、创作或 AI 用途。')
  if (typeof allowUsed !== 'boolean') throw new InputError('请选择是否接受二手。')
  if (typeof notes !== 'string' || [...notes].length > 300) throw new InputError('需求备注须在 300 字以内。')

  const text = notes.normalize('NFKC').toLowerCase().replace(/\s/g, '')
  const requireNew = /全新|拒绝二手|不要二手|不接受二手/.test(text)
  const other = text.replace(/拒绝二手|不要二手|不接受二手/g, '')
  if (/不要|拒绝|排除|不想要|不需要|避免|不接受|不考虑|不选/.test(other)) {
    throw new InputError('目前只支持正向关键词，请直接填写想要的型号品牌或容量，例如「AMD 处理器、核显、32G 内存」。', 422)
  }
  const cpuText = text.replace(/amd显卡/g, '')
  const amd = /amd|锐龙/.test(cpuText)
  const intel = /intel|英特尔|酷睿/.test(cpuText)
  const nvidia = /nvidia|英伟达|n卡|geforce|rtx/.test(text)
  const radeon = /amd显卡|a卡|radeon/.test(text)
  const integrated = /核显|集显/.test(text)
  const discrete = /独显|独立显卡/.test(text) || nvidia || radeon
  if ((amd && intel) || (nvidia && radeon) || (integrated && discrete)) {
    throw new InputError('备注中的处理器或显卡偏好有冲突，请各保留一种。', 422)
  }
  if (usage === 'ai' && (integrated || radeon)) {
    throw new InputError('当前本地 AI 模板仅收录 12GB 以上（含）的 NVIDIA 独显，请调整备注或用途。', 422)
  }
  let minRam = 0
  let minTb = 0
  const capacities = text.matchAll(/(\d+(?:\.\d+)?)([gt])b?(?!i)(显存|硬盘|固态|ssd)?/g)
  for (const [, quantity, unit, suffix] of capacities) {
    if (suffix === '显存') continue
    if (unit === 't') minTb = Math.max(minTb, Number(quantity))
    else if (suffix) minTb = Math.max(minTb, Number(quantity) / 1000)
    else minRam = Math.max(minRam, Number(quantity))
  }
  return {
    budget, usage, allowUsed: allowUsed && !requireNew, notes: text,
    cpuBrand: amd ? 'AMD' : intel ? 'Intel' : null,
    gpuBrand: nvidia || usage === 'ai' ? 'NVIDIA' : radeon ? 'AMD' : null,
    integrated: integrated || (usage === 'office' && !discrete),
    quiet: /静音|低噪/.test(text), minRam, minTb,
  }
}

function available(products, prefs) {
  const byId = new Map(products.map(product => [product.id, product]))
  const parts = {}
  for (const part of catalog) {
    const canUseSecondHand = prefs.allowUsed && ['cpu', 'gpu'].includes(part.category)
    const offers = byId.get(part.id)?.offers.filter(o => o.condition === 'new' || canUseSecondHand)
    if (!offers?.length) continue
    const offer = offers.sort((a, b) => a.price - b.price)[0]
    parts[part.category] ??= []
    parts[part.category].push({ ...part, ...offer })
  }
  for (const list of Object.values(parts)) list.sort((a, b) => a.price - b.price)
  return parts
}

function scoreBuild({ cpu, gpu, ram, ssd }, usage) {
  const profile = profiles[usage]
  const cpuScore = usage === 'office' ? Math.min(55, cpu.score) : cpu.score
  const gpuScore = usage === 'ai' ? gpu.score * 0.5 + gpu.vram * 3 : (gpu?.score ?? 0)
  return cpuScore * profile.cpu + gpuScore * profile.gpu
    + Math.min(1, ram.capacity / profile.ramTarget) * 100 * profile.ram
    + Math.sqrt(Math.min(1, ssd.tb / profile.tbTarget)) * 100 * profile.ssd
}

// The demo treats all listed coolers as having mounting kits for all three
// platforms and all listed boards as supporting the M.2 drives in the catalog.
function* candidates(parts, prefs) {
  const gpus = prefs.integrated ? [null] : parts.gpu.filter(gpu =>
    (!prefs.gpuBrand || gpu.brand === prefs.gpuBrand) && (prefs.usage !== 'ai' || gpu.vram >= 12))
  for (const cpu of parts.cpu) {
    if (prefs.cpuBrand && cpu.brand !== prefs.cpuBrand) continue
    if (prefs.integrated && !cpu.integrated) continue
    for (const gpu of gpus) {
      // Avoid pairing a high-tier gaming GPU with the weakest processors.
      if (prefs.usage === 'gaming' && gpu && cpu.score < 0.65 * gpu.score) continue
      const watts = cpu.power + (gpu?.power ?? 0) + 75
      const needed = Math.max(Math.ceil(watts * 1.25), gpu?.minPsu ?? 0)
      const psu = parts.psu.find(p => p.watts >= needed)
      const cooler = parts.cooler.find(p => p.capacity >= cpu.power * (prefs.quiet ? 1.5 : 1))
      if (!psu || !cooler) continue
      for (const board of parts.board) {
        if (board.socket !== cpu.socket) continue
        const chassis = parts.case.find(p => p.sizes.includes(board.size)
          && p.gpuLimit >= (gpu?.length ?? 0) && p.coolerLimit >= cooler.height)
        if (!chassis) continue
        for (const ram of parts.ram) {
          if (ram.memory !== board.memory || ram.capacity < prefs.minRam) continue
          for (const ssd of parts.ssd) {
            if (ssd.tb < prefs.minTb) continue
            const build = { cpu, gpu, board, ram, ssd, psu, chassis, cooler }
            const total = Object.values(build).reduce((n, p) => n + (p?.price ?? 0), 0)
            yield { build, total, watts, needed, score: scoreBuild(build, prefs.usage) }
          }
        }
      }
    }
  }
}

function describe({ build, total, watts, needed }, prefs) {
  const { cpu, gpu, board, ram, ssd, psu, cooler } = build
  const reasons = {
    cpu: `${cpu.socket} 平台，${gpu ? '搭配独立显卡' : '内置核显，省下独显预算'}`,
    gpu: `${gpu?.vram}GB 显存，${prefs.usage === 'ai' ? '优先保障本地推理所需显存' : '承担图形与并行计算任务'}`,
    board: `${board.size} 主板，匹配 ${cpu.socket} 与 ${ram.memory}`,
    ram: `${ram.capacity}GB ${ram.memory} 双通道套装`,
    ssd: `${ssd.tb < 1 ? '500GB' : ssd.tb + 'TB'} 固态硬盘，存放系统、应用和文件`,
    psu: `额定 ${psu.watts}W，满足估算下限 ${needed}W`,
    case: `适配 ${board.size} 主板，预留安装空间`,
    cooler: prefs.quiet ? '按静音偏好预留至少 50% 散热余量' : `散热预算覆盖 CPU 估算的 ${cpu.power}W`,
  }
  const items = Object.values(build).filter(Boolean).map(({ id, price, channel, category }) =>
    ({ id, price, channel, reason: reasons[category] }))
  const warnings = ['模拟价格和参数，仅含主机。购买前请复核具体型号、BIOS、供电接口、尺寸和保修。']
  if (items.some(item => item.channel === '闲鱼')) warnings.push('含二手配件，请核验凭证、成色、保修并验机。')
  if (prefs.notes) warnings.push('备注仅按品牌、容量、全新、核显或独显、静音等关键词处理，其他要求需自行核对。')
  if (!gpu && prefs.usage !== 'office') warnings.push('已按备注使用核显，可能无法满足高负载图形任务。')
  if (gpu && prefs.usage === 'ai') warnings.push('模型参数量、量化方式和上下文长度都会影响显存占用，请按实际模型核对。')
  return {
    demo: true, total, watts, items, warnings,
    summary: `${profiles[prefs.usage].label}主机 · ${cpu.name} + ${gpu?.name ?? '集成显卡'}，预算剩余 ${prefs.budget - total} 元。`,
    checks: [
      `处理器与主板均为 ${cpu.socket}`,
      `主板支持 ${ram.memory} 内存`,
      `机箱可安装 ${board.size} 主板、${cooler.height}mm 散热器${gpu ? '和 ' + gpu.length + 'mm 显卡' : ''}`,
      `估算功耗 ${watts}W，电源额定 ${psu.watts}W`,
    ],
  }
}

export function recommend(input, products) {
  const prefs = preferences(input)
  const parts = available(products, prefs)
  let best
  let min = Infinity
  for (const option of candidates(parts, prefs)) {
    min = Math.min(min, option.total)
    if (option.total > prefs.budget) continue
    if (!best || option.score > best.score || (option.score === best.score && option.total < best.total)) best = option
  }
  if (!best) {
    throw new InputError(Number.isFinite(min)
      ? `当前要求下最低需要 ${min} 元，请增加预算或放宽要求。`
      : '样例库中暂无符合这些偏好的组合，请放宽品牌或容量要求。', 422)
  }
  return describe(best, prefs)
}
