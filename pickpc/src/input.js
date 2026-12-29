// TXT / CSV exported by Chinese hardware tools and Windows Excel may use legacy code pages.
export async function readTextFile(file) {
  const bytes = new Uint8Array(await file.arrayBuffer())
  const encoding =
    bytes[0] === 0xff && bytes[1] === 0xfe
      ? 'utf-16le'
      : bytes[0] === 0xfe && bytes[1] === 0xff
        ? 'utf-16be'
        : 'utf-8'
  const decode = (mode) => new TextDecoder(mode, { fatal: true }).decode(bytes)
  try {
    let text
    try {
      text = decode(encoding)
    } catch (e) {
      if (encoding !== 'utf-8') throw e
      text = decode('gb18030')
    }
    if (text.includes('\0')) throw Error()
    return text.replace(/^\uFEFF/, '')
  } catch {
    throw Error('无法读取文件，请另存为 UTF-8 或 GB18030 文本。')
  }
}

// A single item's price is strictly between 0 and 1,000,000. Totals have a separate upper bound.
export function validUnit(n, zero = false) {
  return (
    (typeof n === 'string' || typeof n === 'number') &&
    /^(?:0|[1-9]\d{0,5})(?:\.\d{1,2})?$/.test(String(n)) &&
    (zero || +n > 0)
  )
}
export function sumYuan(values) {
  return values.reduce((sum, v) => sum + Math.round(v * 100), 0) / 100
}
export function percent(value, min, max) {
  return (max > min ? Math.min(100, Math.max(0, (100 * (value - min)) / (max - min))) : 0) + '%'
}
