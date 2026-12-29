import { useId, useState } from 'react'
import { money, shortDate, type Point } from './api'

import {pathThrough,pricePlot} from './chartMath'

export function Sparkline({ history, change }: { history: Point[]; change: number }) {
  const values = history.slice(-14).map(d => d.price)
  const min = Math.min(...values)
  const range = Math.max(...values) - min || 1
  const line = pathThrough(values.map((n, i) => [i * 7, 24 - (n - min) * 20 / range]))
  return <svg className={'spark ' + (change > 0 ? 'up' : 'down')} viewBox="0 0 91 28" aria-label="近 14 天趋势">
    <path d={line} stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" fill="none" />
  </svg>
}

export function Chart({ history, forecast }: {history: Point[]; forecast: Point[]}) {
  const [hovered, setHovered] = useState<number | null>(null)
  const fillId = useId()
  if(!history.length)return <p>暂无记录</p>
  const { all,today,bottom,step,points,line,observed,gapLine,endX,endY,labels,nearest } = pricePlot(history,forecast)
  const cursor = Math.min(hovered ?? today, all.length - 1)
  const [x, y] = points[cursor]
  return <div className="chart">
    <div className="plot" role="slider" tabIndex={0} aria-label="逐日价格，左右方向键查看"
      aria-valuemin={1} aria-valuemax={all.length} aria-valuenow={cursor + 1}
      aria-valuetext={all[cursor].date + ' ' + money(all[cursor].price)}
      onPointerMove={e => {
        const bounds = e.currentTarget.getBoundingClientRect()
        const offset = (e.clientX - bounds.left) / bounds.width
        setHovered(nearest(offset))
      }}
      onPointerLeave={() => setHovered(null)}
      onBlur={() => setHovered(null)}
      onKeyDown={e => {
        if (e.key === 'Escape') setHovered(null)
        if(e.key==='Home'||e.key==='End'){ e.preventDefault();setHovered(e.key==='Home'?0:all.length-1) }
        if (e.key === 'ArrowLeft' || e.key === 'ArrowRight'||e.key==='ArrowUp'||e.key==='ArrowDown') {
          e.preventDefault()
          setHovered(Math.min(all.length - 1, Math.max(0, cursor + (e.key === 'ArrowRight' || e.key==='ArrowUp' ? 1 : -1))))
        }
      }}>
      {[4,3,2,1,0].map(i => <div key={i} className="gridline" style={{top: (4 - i) * 25 + '%'}}><span>{(bottom + i * step).toLocaleString('zh-CN')}</span></div>)}
      <svg viewBox="0 0 1000 200" preserveAspectRatio="none" aria-hidden="true">
        <defs>
          <linearGradient id={fillId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--blue)" stopOpacity=".23" />
            <stop offset="100%" stopColor="var(--blue)" stopOpacity=".012" />
          </linearGradient>
        </defs>
        <path d={line + ' L ' + endX + ' 200 L 0 200 Z'} fill={'url(#' + fillId + ')'} />
        {gapLine && <path d={gapLine} stroke="var(--blue)" strokeDasharray="3 5" strokeWidth="1.6" fill="none" vectorEffect="non-scaling-stroke" />}
        <path d={observed} vectorEffect="non-scaling-stroke" stroke="var(--blue)" strokeWidth="2.8" fill="none" />
        {forecast.length > 0 && <>
          <path d={'M' + endX + ' ' + endY + ' V200'} stroke="#a79bff" strokeDasharray="4 4" vectorEffect="non-scaling-stroke" />
          <path d={pathThrough(points.slice(today))} vectorEffect="non-scaling-stroke" stroke="#8d54eb" strokeDasharray="5 5" strokeWidth="2.8" fill="none" />
        </>}
      </svg>
      {hovered !== null && <div className="cursor" style={{left: x / 10 + '%'}}>
        <div className="tooltip" style={{top: y > 95 ? '4%' : '58%', right: x > 690 ? 10 : 'auto'}}>
          {shortDate(all[cursor].date)} {cursor > today ? '预测' : ''} <b>{money(all[cursor].price)}</b>
        </div>
      </div>}
      <span className="price-point" style={{left: x / 10 + '%', top: y / 2 + '%', background: cursor > today ? '#8d54eb' : undefined}}/>
      {labels.map((i, n) => <span key={i} className="date-label" style={{left: points[i][0] / 10 + '%', transform: n === 0 ? 'none' : n === labels.length-1 ? 'translateX(-100%)' : undefined}}>{shortDate(all[i].date)}</span>)}
    </div>
  </div>
}
