import { statSync, existsSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
// CMD reads the exit code. Rebuild when a colleague changes imported UI or algorithm code.
const output = 'dist/index.html'
const built = existsSync(output) ? statSync(output).mtimeMs : 0
const changes = (p) => {
  if (!existsSync(p)) return true
  const info = statSync(p)
  if (!info.isDirectory()) return info.mtimeMs > built
  return readdirSync(p)
    .filter((n) => !n.startsWith('.') && !/\.(tmp|swp|bak)$/i.test(n))
    .some((n) => changes(join(p, n)))
}
const shared = [
  '../frontend/src/chartMath.ts',
  'radar.mjs',
  'data/quotes.json',
  '../backend/src/market.mjs',
  '../backend/src/demo-source.mjs',
  '../frontend/src/api.ts',
  '../backend/src/build.mjs',
  '../backend/src/catalog.mjs',
]
if (!existsSync('node_modules/.package-lock.json') || changes('package-lock.json')) process.exitCode = 2
else if (
  !existsSync('dist/radar-demo.json') ||
  ['src', 'public', 'index.html', 'vite.config.js', 'package.json', ...shared].some(changes)
)
  process.exitCode = 1
