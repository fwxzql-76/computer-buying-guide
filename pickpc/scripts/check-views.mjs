import { parse, compileScript } from 'vue/compiler-sfc'
import {readFileSync,readdirSync} from 'node:fs'
// Unbound expressions in script-setup templates otherwise survive a production build.
const dir=new URL('../src/',import.meta.url)
const views=readdirSync(dir).filter(name=>name.endsWith('.vue'))
let trouble=0
for (const name of views){
 const {descriptor,errors}=parse(readFileSync(new URL(name,dir),'utf8'),{filename:name})
 if(errors.length)throw errors[0]
 const {content}=compileScript(descriptor,{id:'radar',inlineTemplate:true})
 const unbound=[...new Set(Array.from(content.matchAll(/\b_ctx\.([a-zA-Z_][\w]*)/g),m=>m[1]))]
 if(unbound.length){console.error(name,'模板未绑定',unbound);trouble++}
}
console.log(views.length,'个 Vue 页面及组件，未绑定模板',trouble)
process.exitCode=trouble?1:0
