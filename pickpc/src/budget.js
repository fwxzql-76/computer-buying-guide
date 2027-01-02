// Keep solver, restore, quote and shopping limits aligned. Prices remain in yuan.
export const MAX_BUDGET = 500000
export const BUDGET_LABEL = MAX_BUDGET.toLocaleString('zh-CN')
export const rangeFor = (value) =>
  [10000, 25000, 50000, 100000, MAX_BUDGET].find((n) => value <= n) ?? MAX_BUDGET
