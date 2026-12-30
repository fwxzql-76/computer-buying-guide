import { money, names, rawURL } from './engine.js'
import { batchRows } from './market.js'
function safe(s) {
  return String(s ?? '').replace(/[<>&"']/g, (c) => '&#' + c.charCodeAt(0) + ';')
}
// Script-free, offline. Only public prices and canonical product links leave the app.
export function publicReport(doc) {
  const batch = doc.audit.movement
  if (!batch || batch.date !== doc.date) throw Error('缺少可对照的完整批次')
  const labels = {
    up: '上涨',
    down: '下降',
    added: '新增编号',
    removed: '移出编号',
    unavailable: '缺少可比价',
    flat: '同价',
  }
  const rows = batchRows(doc)
  const num = (v) => (v == null ? '—' : money(v))
  const line = (r) => {
    const link =
      r.state === 'removed' || !/^[a-z]+-[a-z0-9]+$/.test(r.id)
        ? safe(r.name)
        : '<a rel="noreferrer" target="_blank" href="' + safe(rawURL(r)) + '">' + safe(r.name) + '</a>'
    return (
      '<tr><td>' +
      link +
      '</td><td>' +
      num(r.previous) +
      '</td><td>' +
      num(r.price) +
      '</td><td class="' +
      r.state +
      '">' +
      labels[r.state] +
      (r.delta ? ' ' + num(Math.abs(r.delta)) : '') +
      '</td></tr>'
    )
  }
  const blocks = Object.keys(names)
    .map((cat) => {
      const group = rows.filter((r) => r.cat === cat)
      const counts = batch.categories[cat]
      const changed = group
        .filter((r) => r.state !== 'flat')
        .sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta))
      return (
        '<details ' +
        (changed.length ? 'open' : '') +
        '><summary>' +
        names[cat] +
        '　↑ ' +
        safe(counts.up) +
        '　↓ ' +
        safe(counts.down) +
        '　同价 ' +
        safe(counts.flat) +
        '</summary><table><thead><tr><th>型号与来源</th><th>上批</th><th>本批</th><th>变化</th></tr></thead><tbody>' +
        changed.map(line).join('') +
        '</tbody></table><details><summary>同价记录 · ' +
        safe(counts.flat) +
        ' 款</summary><table><tbody>' +
        group
          .filter((r) => r.state === 'flat')
          .map(line)
          .join('') +
        '</tbody></table></details></details>'
      )
    })
    .join('')
  const t = batch.total
  return `<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'"><title>装机雷达 · ${safe(doc.date)} 渠道变动</title>
 <style>*{box-sizing:border-box}body{max-width:940px;margin:auto;padding:3vw;background:#f6f6f1;color:#193c32;font:16px/1.6 system-ui,'Microsoft YaHei',sans-serif;font-variant-numeric:tabular-nums}header{border-bottom:2px solid #165344;padding:16px 0}h1{font-size:clamp(23px,4vw,38px);margin:10px 0}small{color:#4d625a}a{color:#1b5d4c;text-underline-offset:4px}summary{cursor:pointer;font-weight:650;padding:14px 0}details{border-bottom:1px solid #d9dfdb}details details{border:0;font-size:14px}table{background:white;border-collapse:collapse;width:100%;table-layout:fixed}td,th{padding:9px;text-align:right;border-bottom:1px solid #dde4df;overflow-wrap:anywhere}td:first-child,th:first-child{width:44%;text-align:left}td:last-child,th:last-child{width:22%}.up{color:#a34626}.down{color:#126847}@media(max-width:580px){td,th{font-size:12px;padding:7px 3px}td:first-child,th:first-child{width:37%}td:last-child,th:last-child{width:23%}}</style>
 <header><b>装机雷达　/　${safe(doc.date)}</b><h1>电脑配件渠道变动</h1>
 <b class="up">上涨 ${safe(t.up)}</b>　<b class="down">下降 ${safe(t.down)}</b>　同价 ${safe(t.flat)}　新增 ${safe(t.added)}　移出 ${safe(t.removed)}　缺价 ${safe(t.unavailable)}
 <p>电脑报价网 · 未税渠道参考，不代表零售成交或现货。点击型号查看来源。新旧编号不合并，移出不代表停产。</p>
 <small>比较 ${safe(batch.previous)} 和 ${safe(doc.updated)}，核对于 ${safe(doc.audit.checkedAt)}。这是离线快照，打开文件不会自动更新。</small></header>${blocks}</html>`
}
