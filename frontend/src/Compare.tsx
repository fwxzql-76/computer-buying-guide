import { useState } from 'react'
import { ArrowDown, ArrowUp, ArrowUpDown, ChevronLeft, ChevronRight, Star } from 'lucide-react'
import { categories, channels, money, productName, imagePath, type Product, type Channel } from './api'
import { Percent, StarButton, Store, type Watch } from './Common'
import { Sparkline } from './Chart'

type Sort = 'price' | 'change7d' | Channel
const pageSize = 8
function amount(p: Product, key: Sort) {
  if (key === 'price' || key === 'change7d') return p[key]
  return p.offers.find(o => o.channel === key)?.price ?? Infinity
}

export function Compare({ products, watch, choose, saved = false }: {
  products: Product[]; watch: Watch; choose: (product: Product) => void; saved?: boolean
}) {
  const [category, setCategory] = useState('')
  const [sort, setSort] = useState<Sort>()
  const [asc, setAsc] = useState(true)
  const [page, setPage] = useState(0)
  const filtered = products.filter(p => !category || p.category === category)
  if (sort) filtered.sort((a, b) => (amount(a, sort) - amount(b, sort)) * (asc ? 1 : -1))
  const pages = Math.ceil(filtered.length / pageSize)
  const current = Math.max(0, Math.min(page, pages - 1))
  const header = (key: Sort) => {
    const Icon = key === sort ? asc ? ArrowUp : ArrowDown : ArrowUpDown
    const label = key === 'price' ? '全新最低' : key === 'change7d' ? '7天涨跌' : <Store name={key}/>
    return <th key={key} className={'col-' + key} aria-sort={sort !== key ? 'none' : asc ? 'ascending' : 'descending'}>
      <button className={'row sort ' + (sort === key ? 'active' : '')} onClick={() => {
        setPage(0)
        setAsc(key === sort ? !asc : true)
        setSort(key === sort && !asc ? undefined : key)
      }}>{label}<Icon size={13}/></button>
    </th>
  }
  if (saved && !products.length) return <div className="panel empty"><Star size={38}/><h2>还没有关注的硬件</h2><p>在行情看板点击星标，就能在这里跟踪价格。</p><a className="primary" href="#market">浏览行情</a></div>
  return <section className="panel compare" aria-label="硬件比价">
    <div className="table-title row">
      <h2>{saved ? '关注列表' : '硬件比价'}</h2>
      <div className="filters row">
        {Object.entries({'': '全部', ...categories}).map(([id, label]) => <button key={id} className={category === id ? 'active' : ''}
          onClick={() => { setPage(0); setCategory(id) }}>{label}</button>)}
      </div>
    </div>
    {filtered.length ? <>
      <div className="table-scroll">
        <table>
          <thead><tr><th>硬件型号</th>{header('price')}{channels.map(header)}{header('change7d')}<th>近14天走势</th><th>关注</th></tr></thead>
          <tbody>{filtered.slice(current * pageSize, (current + 1) * pageSize).map(p => <tr key={p.id} onClick={() => choose(p)}>
            <td><button className="table-name row">
              <img src={imagePath(p.category)} alt="" />
              <span>{productName(p)}<small>{p.spec}</small></span></button></td>
            <td className="min-price">{money(p.price)}</td>
            {channels.map(c => <td key={c} className={'col-' + c}>{Number.isFinite(amount(p,c)) ? money(amount(p,c)) : '—'}</td>)}
            <td><Percent value={p.change7d}/></td>
            <td><Sparkline history={p.history} change={p.change7d}/></td>
            <td><StarButton id={p.id} watch={watch}/></td>
          </tr>)}</tbody>
        </table>
      </div>
      <div className="table-bottom row between"><span>共 {filtered.length} 款硬件</span>
        {pages > 1 && <div className="row paging">
          <button className="square" disabled={current === 0} aria-label="上一页" onClick={() => setPage(current - 1)}><ChevronLeft size={16}/></button>
          {Array.from({length: pages}, (_, i) => <button className={'square ' + (current === i ? 'active' : '')} key={i} onClick={() => setPage(i)}>{i + 1}</button>)}
          <button className="square" disabled={current === pages - 1} aria-label="下一页" onClick={() => setPage(current + 1)}><ChevronRight size={16}/></button>
        </div>}
      </div>
    </> : <div className="empty">这个分类还没有关注的硬件。</div>}
  </section>
}
