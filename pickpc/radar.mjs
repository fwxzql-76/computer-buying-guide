// Generate the independent fixture once per build. All pricing logic stays in the team's Node module.
import { openMarket } from '../backend/src/market.mjs'
export function createDemoSnapshot(date) {
  const store = openMarket(':memory:', () => new Date(date + 'T04:00:00Z'))
  try {
    const { asOf, products } = store.refresh()
    return { asOf, demo: true, details: products.map((p) => store.detail(p.id)) }
  } finally {
    store.close()
  }
}
