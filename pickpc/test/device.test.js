import { test } from 'node:test'
import assert from 'node:assert/strict'
import { comparison, importReport, possibleMatches, sampleReport } from '../src/device.js'
test('report filters identifying lines and accepts common field names', () => {
  const r = importReport(
    sampleReport + '\nCPU 序列号 PRIVATE\n计算机名 PRIVATE\n用户名 PRIVATE\n硬盘 S/N PRIVATE'
  )
  assert.equal(r.items.length, 7)
  assert.ok(!JSON.stringify(r).includes('PRIVATE'))
  assert.throws(() => importReport('仅有订单号'))
  assert.equal(importReport('显卡：RTX 4060 Laptop GPU').portable, true)
})
test('candidate lookup distinguishes CPU suffix and GPU board revisions', () => {
  const g = { cat: 'gpu', name: 'Example RTX 5070 OC', verified: true, chip: 'RTX 5070' }
  const p = { cat: 'cpu', name: 'Example CPU', verified: true, code: 'i5-12400' }
  assert.deepEqual(possibleMatches({ cat: 'cpu', name: 'Intel i5-12400F' }, [p]), [])
  assert.deepEqual(possibleMatches({ cat: 'gpu', name: 'RTX 5070 Ti' }, [g]), [])
  assert.match(comparison({ cat: 'gpu', name: 'GeForce RTX 5070' }, g), /待核/)
})
test('dedicated memory rejects incorrect VRAM variant for an otherwise matching chip', () => {
  const gpu = { cat: 'gpu', name: 'Demo RTX 5060 Ti 8GB', chip: 'RTX 5060 Ti', vram: 8, verified: true }
  const device = { cat: 'gpu', name: 'NVIDIA GeForce RTX 5060 Ti', spec: '专用显存 16,384 MiB' }
  assert.deepEqual(possibleMatches(device, [gpu]), [])
  assert.equal(possibleMatches(device, [{ ...gpu, vram: 16 }]).length, 1)
  assert.match(comparison(device, gpu), /容量可能不同/)
})
test('导入常见 Intel 频率与 AMD 核心数，同时拒绝附带联系方式的行', () => {
  const report = importReport(
    '处理器 Intel(R) Core(TM) i5-12400F CPU @ 2.50GHz\n主板 华硕 PRIME H610M-K D4\n显卡 RTX 5070 test@example.org\nCPU i7-13400 序列号 PRIVATE'
  )
  assert.equal(report.items.length, 2)
  assert.doesNotMatch(JSON.stringify(report), /PRIVATE|example\.org/)
  for (const [name, expected] of [
    [report.items[0].name, 'i5-12400F'],
    ['AMD Ryzen 5 7500F 6-Core Processor', 'R5 7500F'],
    ['AMD Ryzen 7 9800X3D 8-Core Processor', 'R7 9800X3D'],
    ['Intel(R) Core(TM) Ultra 7 265K', 'Ultra 7 265K'],
  ]) {
    const models = [
      'i5-12400F',
      'i5-12400',
      'R5 7500F',
      'R5 7500',
      'R7 9800X',
      'R7 9800X3D',
      'Ultra 7 265K',
      'Ultra 7 265KF',
    ].map((code) => ({ name: code, cat: 'cpu', code, verified: true }))
    assert.deepEqual(
      possibleMatches({ name, cat: 'cpu' }, models).map((x) => x.code),
      [expected]
    )
  }
})
test('内存按明确的单条、双条、代际与容量筛选，不把笔记本条当桌面条', () => {
  const list = [
    { capacity: 16, ddr: 5 },
    { capacity: 16, ddr: 4 },
    { capacity: 32, ddr: 5, kit: true },
    { capacity: 32, ddr: 5 },
    { capacity: 64, ddr: 5, quantity: 2 },
  ].map((x, i) => ({ ...x, name: '候选' + i, cat: 'ram', verified: true }))
  for (const [name, i] of [
    ['DDR4 16 GB', 1],
    ['DDR5 2×16GB 6000MT/s', 2],
    ['DDR5 16GB*2', 2],
    ['DDR5 32G ×2', 4],
  ]) {
    const r = importReport('内存 ' + name).items[0]
    assert.deepEqual(possibleMatches(r, list), [list[i]], name)
  }
  for (const name of ['DDR5 SO-DIMM 16GB', 'LPDDR5 16GB', 'DDR5 RDIMM 16GB', 'DDR4 16GB ECC'])
    assert.deepEqual(possibleMatches(importReport('内存 ' + name).items[0], list), [])
})
test('同核心不同版本、移动显卡及不同厂商的主板不能互认', () => {
  const gpu = { name: '独显', chip: 'RX 9070', verified: true, cat: 'gpu' }
  assert.deepEqual(possibleMatches({ cat: 'gpu', name: 'AMD Radeon RX 9070 GRE' }, [gpu]), [])
  assert.deepEqual(
    possibleMatches({ cat: 'gpu', name: 'GeForce RTX 5060 Laptop GPU' }, [{ ...gpu, chip: 'RTX 5060' }]),
    []
  )
  const board = { cat: 'mb', name: '华硕 H610M-K D4', brand: '华硕', verified: true }
  assert.deepEqual(
    possibleMatches({ cat: 'mb', name: 'PRIME H610M-K D4', spec: 'Micro-Star International' }, [board]),
    []
  )
  assert.deepEqual(
    possibleMatches({ cat: 'mb', name: 'PRIME H610M-K D4', spec: 'ASUSTeK Computer Inc.' }, [board]),
    [board]
  )
})
