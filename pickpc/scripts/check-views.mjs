import { parse, compileScript } from 'vue/compiler-sfc'
import { readFileSync, readdirSync } from 'node:fs'
import { parse as parseJs } from 'acorn'
import { analyze } from 'eslint-scope'
import globals from 'globals'
import assert from 'node:assert/strict'

// A missing binding in setup or an event handler can survive bundling without a syntax error.
const allowed = new Set([...Object.keys(globals.browser), ...Object.keys(globals.es2025)])
function undefinedNames(code) {
  const ast = parseJs(code, { ecmaVersion: 'latest', sourceType: 'module', ranges: true, locations: true })
  const scope = analyze(ast, { ecmaVersion: 2025, sourceType: 'module', impliedStrict: true })
  return [...new Set(scope.globalScope.through.map((r) => r.identifier.name).filter((n) => !allowed.has(n)))]
}
assert.deepEqual(undefinedNames('const f = () => setIds({}); f();'), ['setIds'])
assert.deepEqual(undefinedNames('const ok=([x])=>x; window.console.log(ok([1]))'), [])

const dir = new URL('../src/', import.meta.url)
const files = readdirSync(dir).filter((name) => name.endsWith('.vue') || name.endsWith('.js'))
let trouble = 0
for (const name of files) {
  let content = readFileSync(new URL(name, dir), 'utf8')
  if (name.endsWith('.vue')) {
    const { descriptor, errors } = parse(content, { filename: name })
    if (errors.length) throw errors[0]
    content = compileScript(descriptor, { id: 'radar', inlineTemplate: true }).content
    const unbound = [...new Set(Array.from(content.matchAll(/\b_ctx\.([a-zA-Z_][\w]*)/g), (m) => m[1]))]
    if (unbound.length) {
      console.error(name, '模板未绑定', unbound)
      trouble++
    }
  }
  const missing = undefinedNames(content)
  if (missing.length) {
    console.error(name, '脚本未声明', missing)
    trouble++
  }
}
console.log(
  files.filter((k) => k.endsWith('.vue')).length,
  '个 Vue 页面及组件；共检查',
  files.length,
  '个源文件，未绑定或未声明',
  trouble
)
process.exitCode = trouble ? 1 : 0
