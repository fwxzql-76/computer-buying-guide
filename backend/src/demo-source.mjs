// Quotes are reproducible for a given SKU, day and database seed date.
// Never mix this fixture with a production price source.
export const channels = ['京东', '淘宝', '拼多多', '闲鱼']

function seedOf(id) {
  let n = 0
  for (const letter of id) n = (31 * n + letter.charCodeAt(0)) >>> 0
  return n
}

const launchMonth = [
  4689, 4729, 4709, 4619, 4659, 4589, 4529, 4569, 4629, 4609,
  4569, 4499, 4519, 4489, 4419, 4389, 4449, 4469, 4409, 4439,
  4499, 4459, 4409, 4369, 4319, 4289, 4339, 4319, 4249, 4199,
]

function samplePrice(part, day, seed) {
  if (part.id === 'rtx-5070' && day >= -29 && day <= 0) return launchMonth[day + 29]
  const phase = (seed % 971) / 100
  const wave = 0.033 * Math.sin(day / 8 + phase) + 0.024 * Math.cos(day / 3 + phase * 2)
    + 0.009 * Math.sin(day * 1.8 + phase * 3)
  const offset = part.id === 'rtx-5070' && day < -29 ? 0.105 : 0
  return Math.round(part.base * (1 + wave + offset))
}

export function sampleQuotes(part, day) {
  const seed = seedOf(part.id)
  const price = samplePrice(part, day, seed)
  const gaps = [0.037, 0.017, 0].map((value, i) =>
    value + 0.022 * Math.sin(day / (2 + i) + seed + i * 2))
  const minGap = Math.min(...gaps)
  const used = -0.22 + 0.045 * Math.sin(day / 5 + seed)
  return channels.map((channel, index) => {
    const difference = channel === '闲鱼' ? used : gaps[index] - minGap
    return { channel, price: Math.round(price * (1 + difference)) }
  })
}
