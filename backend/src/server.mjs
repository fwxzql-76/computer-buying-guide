import { createServer } from 'node:http'
import { fileURLToPath } from 'node:url'
import { InputError, recommend } from './build.mjs'
import { openMarket } from './market.mjs'

async function readInput(req) {
  if (req.headers['content-type']?.split(';')[0].trim().toLowerCase() !== 'application/json') {
    throw new InputError('请使用 application/json。', 415)
  }
  const maxBytes = 8192
  let size = 0
  const chunks = []
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    size += chunk.length
    if (size > maxBytes) {
      req.resume()
      throw new InputError('请求内容过长。', 413)
    }
    chunks.push(chunk)
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString())
  } catch {
    throw new InputError('JSON 格式错误。')
  }
}

export function createApi(market, origin = '') {
  return createServer(async (req, res) => {
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    if (origin && req.headers.origin === origin) {
      res.setHeader('Access-Control-Allow-Origin', origin)
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type')
      res.setHeader('Vary', 'Origin')
    }
    if (req.method === 'OPTIONS') {
      res.writeHead(204).end()
      return
    }
    const send = (body, status = 200) => {
      res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' })
      res.end(JSON.stringify(body))
    }
    try {
      const path = req.url.split('?')[0]
      if (req.method === 'GET') {
        if (path === '/api/health') return send({ status: 'ok', demo: true, asOf: market.refresh().asOf })
        if (path === '/api/market') return send(market.refresh())
        const match = path.match(/^\/api\/products\/([a-z0-9-]+)$/)
        if (match) {
          const detail = market.detail(match[1])
          if (detail) return send(detail)
          throw new InputError('找不到该硬件。', 404)
        }
      }
      if (req.method === 'POST' && path === '/api/build') {
        const input = await readInput(req)
        return send(recommend(input, market.refresh().products))
      }
      throw new InputError('接口不存在。', 404)
    } catch (error) {
      if (error instanceof InputError) return send({ error: error.message }, error.status)
      console.error(error)
      return send({ error: '服务暂不可用，请稍后重试。' }, 500)
    }
  })
}

if (import.meta.main) {
  const dbPath = process.env.DB_PATH || fileURLToPath(new URL('../data/demo.sqlite', import.meta.url))
  const port = Number(process.env.PORT || 8787)
  const host = process.env.HOST || '127.0.0.1'
  const market = openMarket(dbPath)
  market.refresh()
  const timer = setInterval(() => {
    try {
      market.refresh()
    } catch (error) {
      console.error('Sample refresh failed', error)
    }
  }, 60 * 60 * 1000)
  timer.unref()
  const api = createApi(market, process.env.CORS_ORIGIN)
  api.listen(port, host, () => console.log(`Demo API listening on http://${host}:${port}`))
  function stop() {
    clearInterval(timer)
    api.close(() => market.close())
  }
  process.once('SIGINT', stop)
  process.once('SIGTERM', stop)
}
