// Run the team's actual market module, with its own SQLite file, never the real-price DB.
import { openMarket } from '../backend/src/market.mjs'
const store = openMarket(process.argv[2] || ':memory:')
try {
  const { asOf, products } = store.refresh()
  process.stdout.write(JSON.stringify({ asOf, demo: true, details: products.map((p) => store.detail(p.id)) }))
} finally {
  store.close()
}
