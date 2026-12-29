import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { planQuestion, evaluate, clarification } from '../src/agent.js'
import { inventory, initial, frontier, choose, cost } from '../src/engine.js'
const get = (k) => JSON.parse(readFileSync('data/' + k + '.json', 'utf8'))
const items = inventory({ ...get('quotes'), rules: get('rules') }).filter((x) => x.verified)
const parts = choose(frontier(items, initial), 8000).parts
const ctx = { items, parts, history: get('history'), own: {}, locks: {}, o: initial }
test('dialogue keeps prior conditions and asks for missing monitor and resolution', () => {
  let q = '帮我配 7000 元的游戏电脑'
  assert.match(clarification(planQuestion(q), { q }).text, /分辨率/)
  q += '，2K 游戏'
  assert.match(clarification(planQuestion(q), { q }).text, /显示器/)
  q += '，已有显示器'
  const plan = planQuestion(q)
  assert.equal(clarification(plan, { q }), null)
  const result = evaluate(plan, ctx)
  assert.equal(result.changes.monitor, false)
  assert.equal(result.changes.budget, 7000)
  assert.equal(result.steps.length, 2)
})
test('comparison uses the actual delta instead of the base price and requires no model', () => {
  const plan = planQuestion('预算 9000 元 2K 玩黑神话，仅主机，再加 2000 值吗？')
  assert.equal(plan.delta, 2000)
  assert.ok(plan.recognized)
  const result = evaluate(plan, ctx)
  assert.match(result.text, /11,000/)
  assert.equal(planQuestion('省下一千').delta, -1000)
})
test('tool execution leaves the desk unchanged and respects locks', () => {
  const before = JSON.stringify(parts)
  const plan = planQuestion('显卡换成 N 卡 16G，看看价格走势')
  const result = evaluate(plan, ctx)
  assert.equal(result.steps.length, 2)
  assert.deepEqual(result.steps[0].ids.at(-1), result.steps[1].ids[0])
  assert.equal(JSON.stringify(parts), before)
  assert.equal(evaluate(plan, { ...ctx, locks: { gpu: parts.gpu.id } }).replaceId, null)
})
test('untrusted model fields do not become charges, product ids or writes', () => {
  const plan = planQuestion('能扛住满载吗？', {
    tools: ['price_override', 'check_conflicts', 'clear_desk'],
    constraints: { budget: 10000, price: 0, ram: 64 },
    delta: 3000,
    category: 'account',
  })
  assert.deepEqual(plan.calls, ['check_conflicts'])
  assert.equal(plan.delta, 0)
  assert.equal(plan.changes.budget, undefined)
  assert.equal(plan.changes.ram, undefined)
  assert.equal(plan.changes.price, undefined)
  assert.equal(plan.category, 'gpu')
  assert.ok(cost(parts) > 0)
})
