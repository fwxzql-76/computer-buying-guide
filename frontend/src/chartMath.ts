import type { Point } from './api'

type XY = [number, number]

// Symmetric horizontal tangents at turning points prevent artificial extrema.
export function pathThrough(points: XY[]) {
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

export function priceScale(prices: number[]) {
  if(!prices.length || prices.some(v=>!Number.isFinite(v)||v<0))throw Error('需要有效数值才能绘图')
  const min = Math.min(...prices), max = Math.max(...prices)
  const step = Math.max(1, (max - min) / 4)
  const base = 10 ** Math.floor(Math.log10(step))
  const size = [1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10, 12, 15, 20].map(n => Math.ceil(n * base))
  for (const s of size) {
    const bottom = Math.max(0, Math.floor((min - step / 10) / s) * s)
    if (bottom + s * 4 >= max + step / 10) return { bottom, step: s }
  }
  return { bottom: Math.max(0, min - step), step: step * 2 }
}


// Keep time proportional. Pointer and key navigation always select real observations.
export function pricePlot(history:Point[], forecast:Point[] = []) {
  if(!history.length)throw Error('请至少提供一个报价日')
  const all=history.concat(forecast)
  const today=history.length-1
  const dates=all.map(r=>Date.parse(r.date))
  const span=dates.at(-1)!-dates[0]
  if(dates.some((d,i)=>!Number.isFinite(d)||(i>0&&dates[i-1]>=d)))throw Error('报价日期需要严格递增')
  const {bottom,step}=priceScale(all.map(v=>v.price))
  const points:XY[]=all.map(({price},i)=>[(dates[i]-dates[0])/(span||1)*1000,200-(price-bottom)/(step*4)*200])
  const line=pathThrough(points.slice(0,today+1))
  const [endX,endY]=points[today]
  // Draw missing calendar spans as dashed chords, never as additional observations.
  const runs:string[]=[], skipped:string[]=[]
  let first=0
  for(let i=1;i<=today;i++){
    if(dates[i]-dates[i-1]<=86400000)continue
    runs.push(pathThrough(points.slice(first,i)))
    skipped.push('M'+points[i-1].join(',')+'L'+points[i].join(','))
    first=i
  }
  runs.push(pathThrough(points.slice(first,today+1)))
  function nearest(fraction:number){
    const x=Math.max(0,Math.min(fraction,1))*1000
    let low=0,high=points.length-1
    while(low<high){
      const mid=(low+high)>>>1
      if(points[mid][0]<x)low=mid+1
      else high=mid
    }
    return low>0&&x-points[low-1][0]<points[low][0]-x?low-1:low
  }
  const labels=[0]
  for(let i=1;i<=5;i++){
    const id=nearest(i/6)
    if(points[id][0]-points[labels.at(-1)!][0]>=120 && points[id][0]<=875)labels.push(id)
  }
  if(points.length>1)labels.push(points.length-1)
  return {all,today,bottom,step,points,line,observed:runs.join(' '),gapLine:skipped.join(' '),endX,endY,labels,nearest}
}

/** Dash coding for the same-day component chart. Hue is supplied by the active theme. */
export function lineCode(kind: string) {
  const dash: Record<string, string> = { cpu: '', gpu: '12 3', mb: '6 3', ram: '2 3', ssd: '9 3 2 3', psu: '2 5', cooler: '5 2 1 2', case: '10 5', monitor: '4 4', hdd: '8 2 2 4' }
  return dash[kind] ?? ''
}
