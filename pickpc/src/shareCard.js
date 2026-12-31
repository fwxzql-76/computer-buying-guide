import { money, scenes, resolutions } from './engine.js'

// Only public model names and the approved aggregate budget enter the picture.
export async function makeCard(pc, pref, owned, total, day, review) {
  const canvas = document.createElement('canvas')
  canvas.width = 1200
  canvas.height = 630
  const ctx = canvas.getContext('2d')
  if (!ctx) throw Error('canvas')
  const image = new Image()
  image.src = '/studio.webp'
  await image.decode()
  const bg = '#f6f5ef',
    ink = '#1d3029',
    green = '#195644',
    muted = '#50645b'
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, 1200, 630)
  const scale = Math.max(710 / image.width, 630 / image.height)
  ctx.drawImage(
    image,
    875 - (image.width * scale) / 2,
    315 - (image.height * scale) / 2,
    image.width * scale,
    image.height * scale
  )
  const mist = ctx.createLinearGradient(498, 0, 736, 0)
  mist.addColorStop(0, bg)
  mist.addColorStop(0.4, '#f6f5efed')
  mist.addColorStop(1, '#f6f5ef00')
  ctx.fillStyle = mist
  ctx.fillRect(0, 0, 737, 630)
  function text(str, x, y, size, color = ink, weight = 500, width = 550) {
    ctx.font = weight + ' ' + size + 'px "Microsoft YaHei UI","PingFang SC",sans-serif'
    let fit = String(str)
    while (fit.length && ctx.measureText(fit + '…').width > width) fit = fit.slice(0, -1)
    ctx.fillStyle = color
    ctx.fillText(fit === String(str) ? fit : fit + '…', x, y)
  }
  const used = Object.values(pc).filter((x) => owned[x.cat] === x.id).length
  const custom = Object.values(pc).some((x) => x.custom)
  const gpu = pc.gpu?.code || pc.gpu?.name || (pc.cpu?.igpu ? '处理器核显' : '未选显卡')
  const cpu = pc.cpu?.code || pc.cpu?.name || '未选处理器'
  const status = review.errors.length
    ? '有兼容冲突，待调整'
    : !review.complete
      ? '清单待补齐'
      : total > pref.budget
        ? '超出 ' + money(total - pref.budget)
        : '还剩 ' + money(pref.budget - total)
  text('装机雷达     /     ' + day, 55, 66, 22, green, 650)
  text(resolutions[pref.res] + '  ' + scenes[pref.use], 52, 161, 53, ink, 750)
  text(money(total), 48, 246, 70, green, 750)
  text(
    (used ? '新增采购' : '采购参考') + ' · 预算 ' + money(pref.budget) + ' · ' + status,
    56,
    294,
    22,
    review.errors.length || !review.complete || total > pref.budget ? '#a14619' : muted
  )
  const rows = [
    ['处理器', cpu],
    ['显卡', gpu],
    [
      '容量',
      (pc.ram?.capacity ? pc.ram.capacity + ' GB 内存' : '内存待核') +
        '   /   ' +
        (pc.ssd?.gb ? pc.ssd.gb + ' GB 固态' : '固态待核'),
    ],
  ]
  for (const [i, [key, value]] of rows.entries()) {
    const y = 374 + i * 62
    ctx.fillStyle = '#d6dfd7'
    ctx.fillRect(56, y - 40, 488, 1)
    text(key, 56, y, 20, muted)
    text(value, 165, y, 23, ink, 650, 390)
  }
  text(
    (used ? '沿用 ' + used + ' 件 · ' : '') + (custom ? '含个人价 · ' : '') + '未税渠道参考 · 非最终售价',
    56,
    581,
    19,
    muted
  )
  ctx.fillStyle = '#192f28df'
  ctx.beginPath()
  ctx.roundRect(1005, 549, 155, 47, 23)
  ctx.fill()
  text('主机外观示意', 1027, 579, 18, '#ffffff')
  return new Promise((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(Error('export'))), 'image/png')
  )
}
