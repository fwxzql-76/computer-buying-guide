import { useEffect, useState } from 'react'
import { ChartNoAxesCombined, ChevronDown, Sparkles, TrendingDown, TrendingUp } from 'lucide-react'
import { details, channels, imagePath, money, productName, type Channel, type Detail, type Product } from './api'
import { StarButton, type Watch } from './Common'
import { Chart } from './Chart'

export function Trend({ product, watch, onChoose }: { product: Product; watch: Watch; onChoose: () => void }) {
  const [range, setRange] = useState(30)
  const [store, setStore] = useState<Channel | ''>('')
  const [predict, setPredict] = useState(false)
  const [detail, setDetail] = useState<Detail>()
  const [error, setError] = useState('')
  useEffect(() => {
    let ignore = false
    setDetail(undefined)
    setError('')
    details(product.id).then(d => { if (!ignore) setDetail(d) })
      .catch(err => { if (!ignore) setError(err.message) })
    return () => { ignore = true }
  }, [product])
  const full = detail?.channels.find(c => c.channel === store)?.history ?? product.history
  const history = full.slice(-range)
  const price = history.at(-1)!.price
  const change = (price / full.at(-8)!.price - 1) * 100
  const Arrow = change > 0 ? TrendingUp : TrendingDown
  const prices = history.map(p => p.price)
  return <section className="panel trend" aria-label="硬件价格走势">
    <div className="product-header row">
      <img className="focus-art" src={imagePath(product.category)} alt="" />
      <div className="product-intro">
        <button className="choose row" onClick={onChoose} title="切换硬件">
          <span>{productName(product)}</span><ChevronDown size={19}/>
        </button>
        <div className="price row">
          <strong>{money(price)}</strong>
          <span className={'delta row ' + (change <= 0 ? 'down' : 'up')}><Arrow size={17}/>{Math.abs(change).toFixed(1)}%</span>
          <span className="muted">近7天</span>
        </div>
      </div>
      <div className="extremes">
        <div>{range}天最低<b>{money(Math.min(...prices))}</b></div>
        <div>{range}天最高<b>{money(Math.max(...prices))}</b></div>
      </div>
      <StarButton id={product.id} watch={watch}/>
    </div>
    <div className="toolbar row between">
      <div className="row options">
        <label className="row source">
          <i/>{store ? store + (store === '闲鱼' ? '二手' : '') : '全新最低价'}<ChevronDown size={14}/>
          <select aria-label="选择价格渠道" value={store} disabled={!detail} onChange={e => {
            setStore(e.target.value as Channel | '')
            setPredict(false)
          }}>
            <option value="">全新最低价</option>
            {channels.map(c => <option key={c} value={c}>{c}{c === '闲鱼' && '二手'}</option>)}
          </select>
        </label>
        {store === '' && <button className={'predict row ' + (predict ? 'active' : '')}
          disabled={!detail} aria-pressed={predict} onClick={() => setPredict(!predict)}>
          <span className="switch"/><Sparkles size={14}/>7天预测
        </button>}
      </div>
      <div className="periods row">{[7, 30, 90].map(n =>
        <button className={range === n ? 'active' : ''} key={n} onClick={() => setRange(n)}>{n}天</button>)}</div>
    </div>
    <Chart key={store + range + String(predict) + product.id} history={history} forecast={predict && detail ? detail.forecast : []}/>
    {predict && detail && <div className="forecast-text"><ChartNoAxesCombined size={15}/>紫色虚线为模拟预测，按近 14 天趋势外推，7 天后约 {money(detail.forecast.at(-1)!.price)}。</div>}
    {error && <span className="error">{error}</span>}
  </section>
}
