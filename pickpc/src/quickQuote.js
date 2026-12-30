import { safeUrl } from './offers.js'
export function parseListing(raw) {
  const text = raw.normalize('NFKC').slice(0, 6000)
  const link = text.match(/https:\/\/[^\s，。<>【】]+/i)?.[0]
  let channel = '',
    url = ''
  if (link) {
    const u = new URL(safeUrl(link))
    const host = u.hostname.toLowerCase()
    for (const [domain, name] of [
      ['jd.com', '京东'],
      ['taobao.com', '淘宝'],
      ['tmall.com', '天猫'],
      ['pinduoduo.com', '拼多多'],
      ['yangkeduo.com', '拼多多'],
    ]) {
      if (host === domain || host.endsWith('.' + domain)) channel = name
    }
    if (!channel) throw Error('暂不支持这个链接。请复制不带个人信息的报价文字。')
    const params = new URLSearchParams()
    for (const k of ['id', 'skuId', 'goods_id'])
      if (/^\d{1,22}$/.test(u.searchParams.get(k))) params.set(k, u.searchParams.get(k))
    u.search = params.toString()
    u.hash = ''
    url = u.href
  }
  const clean = text.replace(/https?:\/\/\S+/g, ' ')
  if (!channel) channel = clean.match(/京东|淘宝|天猫|拼多多|线下|闲鱼/)?.[0] || '其他'
  const values = [
    ...clean
      .replace(/(?<=\d),(?=\d{3}\b)/g, '')
      .matchAll(
        /(到手价?|券后价?|实付|标价|售价|现价|价格|[¥￥])\s*[:：]?\s*[¥￥]?\s*(\d{1,6}(?:\.\d{1,2})?)(?![.\d])/g
      ),
  ]
  const final = values.filter((m) => /到手|券后|实付/.test(m[1]))
  const amounts = [...new Set((final.length ? final : values).map((m) => +m[2]).filter((v) => v > 0))]
  const model = clean
    .match(/(?:RTX|RX|GTX|i[3579]-|R[3579]\s+)\s*\d{4,5}(?:\s*(?:Ti|Super|XT|GRE|KF|K|F|X3D))?/i)?.[0]
    .trim()
  return {
    channel,
    link: url,
    price: amounts.length === 1 ? amounts[0] : null,
    ambiguous: amounts.length > 1,
    final: !!final.length,
    model,
  }
}
