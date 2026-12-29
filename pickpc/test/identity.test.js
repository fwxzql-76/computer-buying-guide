import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  inventory,
  names,
  memoryPairs,
  frontier,
  initial,
  suggest,
  parseWish,
  conflicts,
} from '../src/engine.js'
import { stripCategory } from '../src/identity.js'
const read = (k) => JSON.parse(readFileSync('data/' + k + '.json', 'utf8'))
const catalog = inventory({ ...read('quotes'), rules: read('rules') })
const list = [...catalog, ...memoryPairs(catalog)]
const ready = list.filter((x) => x.verified)
function automatic(line) {
  const [a, b] = suggest(line, list)
  return a?.exact && (!b?.exact || a.score > b.score) ? a.r : null
}
test('全量目录与双条方案的完整名称回查，绝不自动绑定另一个报价编号', () => {
  const counts = { matched: 0, manual: 0 }
  for (const item of list) {
    const line = names[item.cat] + ' ' + item.name
    const hit = automatic(line)
    if (hit) {
      assert.equal(hit.id, item.id, line)
      counts.matched++
    } else {
      assert.ok(
        suggest(line, list).some((c) => c.r.id === item.id),
        line
      )
      counts.manual++
    }
  }
  assert.ok(counts.matched / list.length > 0.97)
  for (const item of ready) assert.equal(automatic(item.name)?.id, item.id, item.name)
})
test('主动抛出近似的处理器与显卡后缀时不套用相邻型号', () => {
  for (const t of [
    'i5-12400T',
    'i5 14600KS',
    'CPU i5-13400U',
    'R7 9800X3D2',
    'CPU AMD Ryzen 5 5600XT',
    'i7-14600KF',
    'i5-12400F 或 i5-13400F',
    '显卡 华硕 DUAL RTX 5060 8G A PLUS',
  ])
    assert.equal(automatic(t), null, t)
  assert.equal(automatic('Intel Core i5-12400F')?.code, 'i5-12400F')
  assert.equal(automatic('微星 PRO B760M-A II DDR4')?.cat, 'mb')
  assert.equal(automatic('机箱 趣造3')?.cat, 'case')
  assert.equal(stripCategory('CPU 散热器 E5CPU 专业款').cat, 'cooler')
  assert.equal(stripCategory('内存 1Rx4 DDR5').cat, 'ram')
})
test('编号和名称矛盾时保留候选，但必须手核；完整渠道链接才可直取', () => {
  const x = automatic('处理器 i5-12400F'),
    y = automatic('i5-13400F')
  assert.equal(automatic('处理器 ' + x.name + ' #' + x.id)?.id, x.id)
  assert.equal(automatic('处理器 ' + x.name + ' #' + y.id), null)
  assert.ok(suggest('处理器 ' + x.name + ' #' + y.id, list)[0].conflict)
  assert.equal(automatic('https://diannaobaojia.com/p/' + x.id + '.html')?.id, x.id)
  assert.equal(automatic('https://example.org/diannaobaojia.com/p/' + x.id + '.html'), null)
  assert.equal(automatic('显卡 https://diannaobaojia.com/p/' + x.id + '.html'), null)
})
test('自然语言指定型号保留 i5 / i7 系列、完整后缀和显卡厂商', () => {
  for (const t of ['i5-14600KS', 'i7-14600KF', 'i5-12400T', 'R5 5600XT', 'RTX 9070', 'RTX 5070 Ti SUPER']) {
    const o = parseWish('预算 25000 ' + t)
    if (!o.unsupported) assert.equal(frontier(ready, { ...initial, ...o }).list.length, 0, t)
  }
  const match = parseWish('预算 25000 i5-14600KF + RTX 5060 Ti 16G 2K 游戏')
  assert.equal(match.modelCPU, 'i5-14600KF')
  assert.equal(match.modelGPU, 'RTX 5060 Ti')
  assert.equal(match.gpuMemory, 16)
  assert.equal(match.res, 1)
  const res = frontier(ready, { ...initial, ...match })
  assert.ok(res.list.length)
  assert.ok(
    res.list.every(
      (x) =>
        x.parts.cpu.code === 'i5-14600KF' && x.parts.gpu.chip === 'RTX 5060 Ti' && x.parts.gpu.vram === 16
    )
  )
  assert.equal(parseWish('想用9060XT').modelCPU, undefined)
  assert.equal(parseWish('RTX 5060 2K 游戏').res, 1)
  assert.equal(parseWish('预算一万 RTX 5070 144Hz').modelGPU, 'RTX 5070')
  assert.equal(parseWish('i5 12400F 和 2K 显示器').modelCPU, 'i5-12400F')
  const old = conflicts(res.list[0].parts, { ...initial, modelCPU: '14600KF' })
  assert.ok(!old.errors.some((e) => e.s.includes('指定的处理器')))
})
