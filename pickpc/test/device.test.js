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
