// Run in a clean checkout without installing frontend dependencies.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
const root = fileURLToPath(new URL('../pickpc/src/', import.meta.url))
const tokens=fs.readFileSync(path.join(root,'tokens.css'),'utf8')
const count=prefix=>new Set([...tokens.matchAll(new RegExp('--'+prefix+'-([a-z0-9]+)\\s*:', 'g'))].map(x=>x[1])).size
if(count('t')!==8||count('r')!==5)throw Error('请检查八级字阶与五级圆角')
for(const name of fs.readdirSync(root,{recursive:true})){
 if(!/\.(vue|css)$/.test(name)||name==='tokens.css')continue
 const raw=fs.readFileSync(path.join(root,name),'utf8')
 const css=name.endsWith('.vue')?[...raw.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map(m=>m[1]).join('\n'):raw
 const match=css.replace(/\/\*[\s\S]*?\*\//g,'').match(/#[0-9a-f]{3,8}\b|(?:font-size|border-radius)\s*:[^;}]*?\d(?:px|rem|em|%)|hue-rotate\(/i)
 if(match)throw Error(name+' 请改用主题变量：'+match[0])
}
console.log('Theme check passed: 8 type sizes, 5 radii')
