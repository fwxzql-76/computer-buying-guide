import { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { CircleHelp, Search, Star, ChartSpline, Sparkles, Clock3, Info } from 'lucide-react'
import { categories, imagePath, money, productName, market, type Product, type Market } from './api'
import { Dialog, Percent } from './Common'
import { Compare } from './Compare'
import { Trend } from './Trend'
import { Sidebar } from './News'
import { Builder } from './Build'
import './style.css'
import './dashboard.css'
import './builder.css'
import './responsive.css'

const nav = [['market', '行情看板', ChartSpline], ['build', '智能装机', Sparkles], ['watch', '我的关注', Star]] as const
type Page = typeof nav[number][0]
const getPage = (): Page => nav.find(([id]) => '#' + id === location.hash)?.[0] ?? 'market'
const titles = { market: '硬件行情', watch: '我的关注', build: '智能装机' }
const watchKey = 'pc-radar.watch.v1'
function getIds() {
  try {
    const ids = JSON.parse(localStorage.getItem(watchKey) || '[]')
    if (Array.isArray(ids)) return ids.filter(id => typeof id === 'string') as string[]
  } catch { /* In-memory fallback for restricted browsing modes. */ }
  return []
}

function SearchPanel({ products, choose }: { products: Product[]; choose: (p: Product) => void }) {
  const [input, setInput] = useState('')
  const normalize = (v: string) => v.toLowerCase().replace(/[\s-]/g, '')
  const results = products.filter(p => normalize([productName(p), p.spec, p.category, categories[p.category]].join(' ')).includes(normalize(input)))
  return <>
    <div className="search-box row"><Search size={18}/>
      <input autoFocus value={input} onChange={e => setInput(e.target.value)} placeholder="搜索型号、品牌或品类"
        onKeyDown={e => { if (e.key === 'Enter' && !e.nativeEvent.isComposing && results[0]) choose(results[0]) }}/>
    </div>
    <div className="search-results">
      {results.length ? results.map(p => <button key={p.id} className="row" onClick={() => choose(p)}>
        <img src={imagePath(p.category)} alt="" />
        <span>{productName(p)}<small>{categories[p.category]} · {p.spec}</small></span>
        <b>{money(p.price)}</b><Percent value={p.change7d}/>
      </button>) : <p>没有匹配的硬件，换个型号或品牌试试。</p>}
    </div>
  </>
}

function App() {
  const [page, setPage] = useState(getPage)
  const [data, setData] = useState<Market>()
  const [error, setError] = useState('')
  const [selected, setSelected] = useState('')
  const [modal, setModal] = useState<'help' | 'search'>()
  const [ids, setIds] = useState(getIds)
  const [sessionOnly, setSessionOnly] = useState(false)
  const [hashId, setHashId] = useState(location.hash.split('/')[1])
  function load() {
    setError('')
    market().then(setData).catch(err => setError(err.message))
  }
  useEffect(() => {
    load()
    function route() {
      setPage(getPage())
      setHashId(location.hash.split('/')[1])
      setModal(undefined)
      scrollTo(0, 0)
    }
    function focusSearch(e: KeyboardEvent) {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return
      if (e.key === '/' || ((e.metaKey || e.ctrlKey) && e.key === 'k')) {
        e.preventDefault()
        setModal('search')
      }
    }
    function onStorage() { setIds(getIds()) }
    window.addEventListener('keydown', focusSearch)
    window.addEventListener('hashchange', route)
    window.addEventListener('storage', onStorage)
    return () => {
      window.removeEventListener('keydown', focusSearch)
      window.removeEventListener('hashchange', route)
      window.removeEventListener('storage', onStorage)
    }
  }, [])
  useEffect(() => { document.title = titles[page] + ' · 装机雷达' }, [page])
  const products = data?.products ?? []
  const product = products.find(p => p.id === (hashId || selected)) ?? products[0]
  function choose(p: Product) {
    setModal(undefined)
    setSelected(p.id)
    location.hash = 'market/' + p.id
    scrollTo(0, 0)
  }
  const watch = {
    ids, toggle(id: string) {
      const next = ids.includes(id) ? ids.filter(s => s !== id) : [...ids, id]
      setIds(next)
      try { localStorage.setItem(watchKey, JSON.stringify(next)) }
      catch { setSessionOnly(true) }
    }
  }
  const close = () => setModal(undefined)
  return <>
    <header>
      <div className="wrap row">
        <a href="#market" className="brand row"><img src="/logo.svg" alt=""/>装机雷达</a>
        <nav className="row">{nav.map(([id, label, Icon]) => <a className={'row ' + (page === id ? 'active' : '')}
          href={'#' + id} key={id} aria-current={page === id ? 'page' : undefined}><Icon size={18}/>{label}</a>)}</nav>
        <div className="utilities row">
          <button aria-label="搜索硬件" className="search-btn row" onClick={() => setModal('search')}><Search size={17}/><span>搜索硬件型号或品牌</span><kbd>/</kbd></button>
          <button className="square help" title="数据说明" aria-label="数据说明" onClick={() => setModal('help')}><CircleHelp size={21}/></button>
        </div>
      </div>
    </header>
    <main className="wrap">
      <div className="heading row">
        <h1>{titles[page]}</h1>
        <button className="demo row" onClick={() => setModal('help')}>{page === 'build' ? '规则推荐 · ' : ''}演示数据<Info size={13}/></button>
        {data && <div className="updated row"><Clock3 size={15}/>{page === 'watch' ? sessionOnly ? '关注仅本次访问有效' : '关注保存在本机' : '数据日期 ' + data.asOf}</div>}
      </div>
      {error ? <div className="empty panel"><p>{error}</p><button className="primary" onClick={load}>重新加载</button></div> :
        data && product ? <>
          {page === 'market' && <>
            <div className="dashboard">
              <Trend key={product.id} product={product} watch={watch} onChoose={() => setModal('search')}/>
              <Sidebar products={products} choose={choose}/>
            </div>
            <Compare products={products} watch={watch} choose={choose}/>
          </>}
          {page === 'watch' && <Compare saved products={products.filter(p => ids.includes(p.id))} watch={watch} choose={choose}/>}
          <div hidden={page !== 'build'}><Builder products={products} choose={choose} date={data.asOf}/></div>
        </> : <div className="empty panel">正在读取行情…</div>}
    </main>
    <footer>装机雷达 · 价格与资讯为模拟数据，图片为品类示意，仅供演示。</footer>
    {modal === 'search' && <Dialog title="选择硬件" close={close}><SearchPanel products={products} choose={choose}/></Dialog>}
    {modal === 'help' && <Dialog title="数据说明" close={close}>
      <article className="report">
        <h3>这是一份演示行情</h3>
        <p>覆盖 {products.length} 款硬件。报价、参数与资讯均为模拟，按北京时间每日生成。图片仅示意硬件品类，不对应具体型号。</p>
        <h3>如何比较价格</h3>
        <p>全新最低价取京东、淘宝、拼多多当日模拟报价的最低值，闲鱼仅展示二手挂牌价。7 天涨跌以 7 天前的价格为基准，绿色表示下降，红色表示上涨。</p>
        <h3>7 天预测与装机建议</h3>
        <p>预测以今日全新最低价为起点，沿过去 14 天的线性趋势外推，单日变化限制在今日价格的 0.8% 以内。模拟资讯未参与计算。装机助手仅按样例规则匹配，不调用大模型。</p>
        <p>关注列表只存在此浏览器。请勿根据演示结果直接下单。</p>
      </article>
    </Dialog>}
  </>
}

createRoot(document.getElementById('root')!).render(<App/>)
