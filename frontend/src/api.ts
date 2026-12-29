export const categories = {
  gpu: '显卡', cpu: '处理器', board: '主板', ram: '内存',
  ssd: '固态硬盘', psu: '电源', case: '机箱', cooler: '散热器'
}
export type Category = keyof typeof categories
export const channels = ['京东', '淘宝', '拼多多', '闲鱼'] as const
export type Channel = typeof channels[number]
export type Point = { date: string; price: number }
export type Product = {
  id: string; name: string; brand: string; category: Category; spec: string
  price: number; change7d: number
  offers: { channel: Channel; price: number; condition: 'new' | 'used' }[]
  history: Point[]
}
export type Report = { date: string; title: string; summary: string }
export type Detail = {
  product: Product; channels: { channel: Channel; history: Point[] }[]
  forecast: Point[]; events: Report[]
}
export type Market = { asOf: string; demo: boolean; products: Product[] }
export type Requirements = {
  budget: number; usage: 'gaming' | 'office' | 'creation' | 'ai'; allowUsed: boolean; notes: string
}
export type Build = {
  total: number; watts: number; summary: string; checks: string[]; warnings: string[]
  items: { id: string; channel: Channel; price: number; reason: string }[]
}

export const money = (n: number) => '¥' + n.toLocaleString('zh-CN')
export const productName = (p: Product) => p.name.startsWith(p.brand) ? p.name : p.brand + ' ' + p.name
export const shortDate = (s: string) => s.slice(5).replace('-', '/')
export const imagePath = (category: Category | 'hero') => '/art/' + category + '.webp'

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response
  try { res = await fetch('/api' + path, init) }
  catch { throw new Error('服务暂时不可用，请检查网络后重试。') }
  const data = await res.json().catch(() => null)
  if (!res.ok || !data) throw new Error(data?.error || '暂时无法读取数据，请稍后重试。')
  return data as T
}
export const market = () => request<Market>('/market')
export const details = (id: string) => request<Detail>('/products/' + encodeURIComponent(id))
export const generate = (input: Requirements) => request<Build>('/build', {
  method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(input)
})
