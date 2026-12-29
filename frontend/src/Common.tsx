import { useEffect, useRef, type ReactNode } from 'react'
import { ArrowDownRight, ArrowUpRight, Star, X } from 'lucide-react'
import { type Channel } from './api'

export function Percent({ value }: {value: number}) {
  const Arrow = value < 0 ? ArrowDownRight : ArrowUpRight
  return <span className={'percent ' + (value === 0 ? '' : value < 0 ? 'down' : 'up')}>
    {value !== 0 && <Arrow size={16} strokeWidth={2.3}/>}{Math.abs(value).toFixed(1)}%
  </span>
}

export type Watch = { ids: string[]; toggle: (id: string) => void }

export function StarButton({ id, watch }: {id: string; watch: Watch}) {
  const starred = watch.ids.includes(id)
  const label = starred ? '取消关注' : '加入关注'
  return <button className={'star square ' + (starred ? 'active' : '')} aria-label={label} aria-pressed={starred}
    title={label} onClick={e => { e.stopPropagation(); watch.toggle(id) }}>
    <Star size={19} strokeWidth={1.8} fill={starred ? 'currentColor' : 'none'}/>
  </button>
}

export function Store({ name }: { name: Channel }) {
  return <span className="store"><i className={'store-' + name}>{name === '京东' ? 'JD' : name[0]}</i>{name}{name === '闲鱼' ? '二手' : ''}</span>
}

export function Dialog({ children, title, close }: { children: ReactNode; title: string; close: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const el = ref.current!
    el.showModal()
    el.querySelector('input')?.focus()
    return () => el.close()
  }, [])
  return <dialog ref={ref} aria-label={title} onCancel={close} onClick={e => {if (e.target === e.currentTarget) close()}}>
    <div className="dialog-content">
      <div className="row between"><h2>{title}</h2><button className="square" aria-label="关闭" onClick={close}><X size={20}/></button></div>
      {children}
    </div>
  </dialog>
}
