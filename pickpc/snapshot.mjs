// Build documentation from the tracked snapshot, never from a user's database.
import { readFileSync, writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { inventory, names, cats, baselineReview } from './src/engine.js'

const path = (p) => new URL(p, import.meta.url)
const read = (p) => readFileSync(path(p), 'utf8').replaceAll('\r\n', '\n')
const json = (name) => JSON.parse(read('data/' + name + '.json'))
const quotes = json('quotes')
const rules = json('rules')
const history = json('history')
const products = inventory({ ...quotes, rules, history })
const review = baselineReview(products)

const ids = new Set(products.map((p) => p.id))
assert.equal(ids.size, products.length, 'Duplicate quote ID')
assert(
  products.every((p) => cats.includes(p.cat)),
  'Unknown product category'
)
assert(quotes.updated.startsWith(quotes.date), 'Inconsistent quote date')
for (const [id, series] of Object.entries(history)) {
  assert(ids.has(id), 'History without a current product: ' + id)
  for (const [i, [date, price]] of series.entries()) {
    assert(
      /^\d{4}-\d{2}-\d{2}$/.test(date) && date <= quotes.date && (!i || series[i - 1][0] < date),
      'Invalid history dates: ' + id
    )
    assert(Number.isFinite(price) && price > 0, 'Invalid history price: ' + id)
  }
}

// Apply the same initial filters as engine.js before personal overrides or locks.
function count(rows) {
  return [
    rows.length,
    rows.filter((x) => x.price > 0).length,
    rows.filter((x) => x.verified).length,
    rows.filter((x) => x.verified && x.auto !== false && !x.used && x.price > 0).length,
    rows.filter((x) => history[x.id]?.length >= 2).length,
    rows.reduce((n, x) => n + (history[x.id]?.length || 0), 0),
  ]
}

const total = count(products)
const [size, priced, verified, eligible, multiple, points] = total.map((n) => n.toLocaleString('en-US'))
const archived = Object.values(history).filter((seq) => seq.length).length
assert.equal(total[2], Object.keys(rules).length, 'Check source names in rules.json')
const summary = [
  '<!-- snapshot:start -->',
  '仓库快照更新于 **' +
    quotes.updated +
    '**，覆盖 **' +
    cats.length +
    ' 类、' +
    size +
    ' 条渠道记录**，其中 ' +
    priced +
    ' 条有价。' +
    verified +
    ' 款建立了额外规格规则，' +
    eligible +
    ' 款可参与自动筛选。历史存档共 ' +
    points +
    ' 个价格观测点。',
  '<!-- snapshot:end -->',
].join('\n')
const readme = read('../README.md')
const markers = /<!-- snapshot:start -->[\s\S]*?<!-- snapshot:end -->/
assert(markers.test(readme), 'Missing snapshot section in README.md')

const table = [
  '# 融合版报价快照',
  '',
  '渠道更新于 **' +
    quotes.updated +
    '**。来源为[电脑报价网结构化接口](https://diannaobaojia.com/llms.txt)。人民币未税渠道参考价，非最终售价。',
  '',
  '| 品类 | 条目 | 有价 | 已建规则 | 可参与自动筛选 | 至少两个观测日 | 存档价格点 |',
  '|---|---:|---:|---:|---:|---:|---:|',
  ...cats.map((k) => '| ' + names[k] + ' | ' + count(products.filter((x) => x.cat === k)).join(' | ') + ' |'),
  '| 合计 | ' + total.join(' | ') + ' |',
  '',
  '有价指价格为正且未标记询价。[选配规则](../pickpc/data/rules.json)需要商品编号和原名同时匹配。自动筛选还要排除仅支持手选、标注拆封、二手、工包、异常变价以及无价的型号，再按预算、用途、锁定和复用条件组合。',
  '',
  '[历史存档](../pickpc/data/history.json)覆盖 ' +
    archived +
    ' 款，其中 ' +
    multiple +
    ' 款至少有两个观测日。观测点只计入存档内的记录，不重复计算[当期报价](../pickpc/data/quotes.json)。',
  '',
  '有 ' +
    review.compared +
    ' 款能同时核对来源的上一报价字段和最近一次有日期的历史价，' +
    review.different +
    ' 款的两值不同，其中 ' +
    review.direction +
    ' 款会影响涨、跌或持平的判断。网站按两个实际报价日计算涨跌，不用无日期的上一报价补点。[查看差异明细](price-baselines.json)。',
  '',
  '可用 [离线核对脚本](../pickpc/scripts/verify_prices.py) 检查[分类与历史摘要](../pickpc/data/receipt.json)。[独立参考](../pickpc/data/crosscheck.json)按来源分栏。名称、包装、更新日、税费和起订量均需匹配，不能据此拼出全网最低价。',
  '',
  '本表不包含本机后续同步、个人报价、外设自填金额、独立参考样本或模拟行情。更新仓库数据后在根目录运行 `node pickpc/snapshot.mjs` 重建首页统计与本表。运行 `node pickpc/snapshot.mjs --check` 可离线检查两者是否与快照一致。',
  '',
].join('\n')

for (const [file, content] of [
  ['../README.md', readme.replace(markers, summary)],
  ['../docs/DATA.md', table],
  ['../docs/price-baselines.json', JSON.stringify({ updated: quotes.updated, ...review }, null, 2) + '\n'],
]) {
  if (process.argv.includes('--check')) {
    assert(read(file) === content, file + ' is stale. Run node pickpc/snapshot.mjs')
  } else {
    writeFileSync(path(file), content)
  }
}
console.log(quotes.updated, total)
