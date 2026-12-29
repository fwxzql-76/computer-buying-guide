import { useState } from 'react'
import { ArrowRight, ChevronRight, Radio, Sparkles } from 'lucide-react'
import { details, imagePath, type Product, type Report, shortDate, categories } from './api'
import { Dialog } from './Common'

type Entry = Report & { tag: string; product: Product; tone: string }
function headlines(products: Product[]): Entry[] {
  const ranked = [...products].sort((a, b) => a.change7d - b.change7d)
  const low = ranked[0], high = ranked.at(-1)!
  const recent = products.filter(p => p.price === Math.min(...p.history.slice(-30).map(d => d.price)))
  const main = products[0]
  const date = main.history.at(-1)!.date
  const entries = [
    {date, tag: '降价', product: low, tone: 'mint', title: low.name + ' 一周降幅达 ' + Math.abs(low.change7d) + '%',
      summary: '在当前样例库中，这款' + categories[low.category] + '的全新低价较七天前降幅最大，下降了 ' + (low.history.at(-8)!.price - low.price) + ' 元。'},
    {date, tag: '涨价', product: high, tone: 'red', title: high.name + ' 周涨幅 ' + high.change7d + '%',
      summary: '当前全新低价较七天前上涨了 ' + (high.price - high.history.at(-8)!.price) + ' 元，在本期样例库内涨幅最大。'},
    {date, tag: '行情', product: recent[0] ?? main, tone: 'blue', title: recent.length + ' 款硬件达到近 30 天低价',
      summary: recent.length ? '包括 ' + recent.slice(0, 4).map(p => p.name).join('、') + '。仅统计全新渠道，含持平。' : '没有硬件达到近 30 天低价。'}
  ]
  return entries
}

export function Sidebar({ products, choose }: { products: Product[]; choose: (p: Product) => void }) {
  const [feed, setFeed] = useState<Entry[]>([])
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const top = headlines(products)
  async function more() {
    setError('')
    setLoading(true)
    const p = products[0]
    try {
      const data = await details(p.id)
      setFeed([...top, ...data.events.map(e => ({...e, tag: '动态', tone: 'purple', product: p}))])
    } catch (e) { setError((e as Error).message) }
    finally { setLoading(false) }
  }
  return <aside>
    <div className="banner">
      <div className="mesh"/>
      <img src={imagePath('hero')} alt="白色游戏主机示意图" />
      <div className="copy">
        <h2>智能装机助手</h2>
        <p>按预算和用途，生成专属配置单</p>
        <a className="primary row" href="#build"><Sparkles size={17} />开始装机<ArrowRight size={16}/></a>
      </div>
    </div>
    <section className="panel news">
      <div className="row between">
        <h2 className="row"><Radio size={20}/>行情快讯</h2>
        <button className="row more" onClick={more} disabled={loading}>查看全部<ChevronRight size={15}/></button>
      </div>
      {top.map(n => <button key={n.tag} className="headline row" onClick={() => setFeed([n])}>
        <span className={'tag ' + n.tone}>{n.tag}</span><span>{n.title}</span>
      </button>)}
      {error && <span className="error">{error}</span>}
    </section>
    {feed.length > 0 && <Dialog title="行情快讯 · 演示数据" close={() => setFeed([])}>
      {feed.map(n => <article key={n.title} className="report">
        <h3><span className={'tag ' + n.tone}>{n.tag}</span>{n.title}</h3>
        <p>{n.summary}</p>
        <div className="row between"><small>{shortDate(n.date)} · 模拟资讯</small>
          <button className="link" onClick={() => { setFeed([]); choose(n.product) }}>查看 {n.product.name} ↗</button></div>
      </article>)}
    </Dialog>}
  </aside>
}
