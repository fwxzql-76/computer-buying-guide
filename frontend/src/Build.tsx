import { useState, type FormEvent } from 'react'
import { Bot, Check, CircleCheck, ClipboardCopy, Download, Film, Gamepad2, Laptop, Sparkles, Zap } from 'lucide-react'
import { generate, categories, imagePath, money, productName, type Build, type Product, type Requirements } from './api'
import { Store } from './Common'

const usages = [
  ['gaming', '游戏娱乐', Gamepad2], ['office', '办公学习', Laptop],
  ['creation', '视频创作', Film], ['ai', '本地 AI', Bot]
] as const

function Result({ plan, products, choose, date }: { plan: Build; products: Product[]; choose: (p: Product) => void; date: string }) {
  const items = plan.items.map(line => ({ ...line, product: products.find(p => p.id === line.id)! }))
  const [copied, setCopied] = useState(false)
  const [failed, setFailed] = useState(false)
  const content = ['装机雷达 · ' + date + ' 模拟配置单', plan.summary,
    ...items.map(({ product: p, channel, price }) => [categories[p.category], productName(p), channel === '闲鱼' ? '闲鱼二手' : channel, money(price)].join('  ')),
    '合计 ' + money(plan.total) + '，预计功耗 ' + plan.watts + 'W', ...plan.checks, ...plan.warnings].join('\n')
  async function copy() {
    try {
      await navigator.clipboard.writeText(content)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch { setFailed(true) }
  }
  return <>
    <div className="result-title">
      <div className="row between">
        <h2>推荐配置单</h2>
        <div className="row actions">
          <button className="row link" onClick={copy}>{copied ? <Check size={16}/> : <ClipboardCopy size={16}/>}{copied ? '已复制' : '复制'}</button>
          <a className="row link" download={'装机雷达-' + date + '.txt'} href={'data:text/plain;charset=utf-8,' + encodeURIComponent(content)}><Download size={16}/>下载</a>
        </div>
      </div>
      {failed && <small>无法访问剪贴板，请使用下载保存。</small>}
      <div className="row"><strong className="build-total">{money(plan.total)}</strong><span className="row watts"><Zap size={15}/>预估 {plan.watts} W</span></div>
      <p>{plan.summary}</p>
    </div>
    {items.map(({product: p, channel, price, reason}) => <button key={p.id} className="build-item row" onClick={() => choose(p)}>
      <span className="part-type">{categories[p.category]}</span>
      <img src={imagePath(p.category)} alt=""/>
      <span className="part-text">{productName(p)}<small>{reason}</small></span>
      <Store name={channel}/><b>{money(price)}</b>
    </button>)}
    <div className="notes">
      <h3>基础兼容性检查</h3>
      {plan.checks.map(c => <p key={c}><CircleCheck size={15}/>{c}</p>)}
      {plan.warnings.map(w => <small key={w}>{w}</small>)}
    </div>
  </>
}

export function Builder({ products, choose, date }: { products: Product[]; choose: (p: Product) => void; date: string }) {
  const [budget, setBudget] = useState('6000')
  const [usage, setUsage] = useState<Requirements['usage']>('gaming')
  const [notes, setNotes] = useState('')
  const [allowUsed, setUsed] = useState(false)
  const [plan, setPlan] = useState<Build>()
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  function clear() {
    setPlan(undefined)
    setError('')
  }
  async function submit(e: FormEvent) {
    e.preventDefault()
    clear()
    setLoading(true)
    try {
      setPlan(await generate({ budget: Number(budget), usage, notes, allowUsed }))
      if (window.innerWidth < 860) requestAnimationFrame(() =>
        document.getElementById('output')?.scrollIntoView({block: 'start', behavior: 'smooth'}))
    } catch (e) { setError((e as Error).message) }
    finally { setLoading(false) }
  }
  return <div className="builder-layout">
    <form className="panel builder" onSubmit={submit}>
      <fieldset disabled={loading}>
        <label htmlFor="budget">主机预算 <small>不含显示器与外设</small></label>
        <div className="budget row">¥<input required id="budget" type="number" min={1000} max={50000} step={1} value={budget}
          onChange={e => { setBudget(e.target.value); clear() }}/></div>
        <div className="presets row">{[4000, 6000, 8000, 12000].map(n => <button key={n} type="button" className={Number(budget) === n ? 'active' : ''}
          onClick={() => { setBudget(String(n)); clear() }}>{money(n)}</button>)}</div>
        <h3>主要用途</h3>
        <div className="usages">{usages.map(([id, label, Icon]) => <button type="button" key={id} aria-pressed={usage === id} className={'row ' + (usage === id ? 'active' : '')}
          onClick={() => { setUsage(id); clear() }}><Icon size={19}/>{label}</button>)}</div>
        <label htmlFor="notes">补充需求 <small>选填，按关键词匹配</small></label>
        <textarea id="notes" maxLength={300} placeholder="例如 AMD 处理器、32GB 内存、2TB 硬盘、静音" value={notes}
          onChange={e => { setNotes(e.target.value); clear() }}/>
        <label className="used row"><input type="checkbox" checked={allowUsed} onChange={e => { setUsed(e.target.checked); clear() }}/>接受二手显卡或处理器</label>
        {error && <div role="alert" className="form-error">{error}</div>}
        <button type="submit" className="primary row"><Sparkles size={18}/>{loading ? '正在匹配…' : '生成配置单'}</button>
      </fieldset>
    </form>
    <section id="output" className="panel result" aria-live="polite">
      {plan ? <Result plan={plan} products={products} choose={choose} date={date}/> :
        <div className="empty">
          <img src={imagePath('hero')} alt="" />
          <h2>{error ? '请调整装机需求' : '看看你的预算能配什么'}</h2>
          <p>{error || '根据预算和用途，匹配处理器、显卡等配件，并检查基础兼容性。'}</p>
          <small>规则推荐 · 模拟价格 · 仅供演示</small>
        </div>}
    </section>
  </div>
}
