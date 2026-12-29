import { useId, useState } from 'react'
import { money, shortDate, type Point } from './api'

type XY = [number, number]

// Symmetric horizontal tangents at turning points prevent artificial extrema.
function pathThrough(points: XY[]) {
  const slopes = points.map(([x, y], i) => {
    const [a, b] = points[i - 1] ?? [x, y]
    const [c, d] = points[i + 1] ?? [x, y]
    if ((y - b) * (d - y) <= 0) return 0
    return Math.sign(d - b) * Math.min(Math.abs((d - b) / (c - a)), 2 * Math.abs((y - b) / (x - a)), 2 * Math.abs((d - y) / (c - x)))
  })
  return points.map(([x, y], i) => {
    if (i === 0) return 'M' + x + ',' + y
    const [lastX, lastY] = points[i - 1]
    const h = (x - lastX) / 3
    return 'C' + [lastX + h, lastY + slopes[i - 1] * h, x - h, y - slopes[i] * h, x, y].join(' ')
  }).join(' ')
}

export function Sparkline({ history, change }: { history: Point[]; change: number }) {
  const values = history.slice(-14).map(d => d.price)
  const min = Math.min(...values)
  const range = Math.max(...values) - min || 1
  const line = pathThrough(values.map((n, i) => [i * 7, 24 - (n - min) * 20 / range]))
  return <svg className={'spark ' + (change > 0 ? 'up' : 'down')} viewBox="0 0 91 28" aria-label="近 14 天趋势">
    <path d={line} stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" fill="none" />
  </svg>
}

function scale(prices: number[]) {
  const min = Math.min(...prices), max = Math.max(...prices)
  const step = Math.max(1, (max - min) / 4)
  const base = 10 ** Math.floor(Math.log10(step))
  const size = [1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10, 12, 15, 20].map(n => Math.ceil(n * base))
  for (const s of size) {
    const bottom = Math.floor((min - step / 10) / s) * s
    if (bottom + s * 4 >= max + step / 10) return { bottom, step: s }
  }
  return { bottom: min - step, step: step * 2 }
}

export function Chart({ history, forecast }: {history: Point[]; forecast: Point[]}) {
  const [hovered, setHovered] = useState<number | null>(null)
  const fillId = useId()
  const all = history.concat(forecast)
  const today = history.length - 1
  const { bottom, step } = scale(all.map(v => v.price))
  const points: XY[] = all.map(({ price }, i) => [i / (all.length - 1) * 1000, 200 - (price - bottom) / (step * 4) * 200])
  const line = pathThrough(points.slice(0, today + 1))
  const [endX, endY] = points[today]
  const cursor = Math.min(hovered ?? today, all.length - 1)
  const [x, y] = points[cursor]
  const labels = Array.from({length: 7}, (_, i) => Math.round((all.length - 1) * i / 6))
  return <div className="chart">
    <div className="plot" role="slider" tabIndex={0} aria-label="逐日价格，左右方向键查看"
      aria-valuemin={1} aria-valuemax={all.length} aria-valuenow={cursor + 1}
      aria-valuetext={all[cursor].date + ' ' + money(all[cursor].price)}
      onPointerMove={e => {
        const bounds = e.currentTarget.getBoundingClientRect()
        const offset = (e.clientX - bounds.left) / bounds.width
        setHovered(Math.round(Math.max(0, Math.min(offset, 1)) * (all.length - 1)))
      }}
      onPointerLeave={() => setHovered(null)}
      onBlur={() => setHovered(null)}
      onKeyDown={e => {
        if (e.key === 'Escape') setHovered(null)
        if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
          e.preventDefault()
          setHovered(Math.min(all.length - 1, Math.max(0, cursor + (e.key === 'ArrowRight' ? 1 : -1))))
        }
      }}>
      {[4,3,2,1,0].map(i => <div key={i} className="gridline" style={{top: (4 - i) * 25 + '%'}}><span>{(bottom + i * step).toLocaleString('zh-CN')}</span></div>)}
      <svg viewBox="0 0 1000 200" preserveAspectRatio="none" aria-hidden="true">
        <defs>
          <linearGradient id={fillId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#5068ff" stopOpacity=".23" />
            <stop offset="100%" stopColor="#536dff" stopOpacity=".012" />
          </linearGradient>
        </defs>
        <path d={line + ' L ' + endX + ' 200 L 0 200 Z'} fill={'url(#' + fillId + ')'} />
        <path d={line} vectorEffect="non-scaling-stroke" stroke="var(--blue)" strokeWidth="2.8" fill="none" />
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
      {labels.map((i, n) => <span key={i} className="date-label" style={{left: points[i][0] / 10 + '%', transform: n === 0 ? 'none' : n === 6 ? 'translateX(-100%)' : undefined}}>{shortDate(all[i].date)}</span>)}
    </div>
  </div>
}
