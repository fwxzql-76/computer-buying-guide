// Separate reference hardware from the provider's catalog and price series.
export const FE_ID = 'gpu-5090fe32ab'
export const FE = 'RTX 5090'
export const feSource = 'https://www.nvidia.com/en-us/geforce/graphics-cards/50-series/rtx-5090/'
export function referenceCard(personal) {
  const title = 'NVIDIA GeForce RTX 5090 FE 32GB'
  return {
    id: FE_ID,
    cat: 'gpu',
    brand: 'NVIDIA',
    name: title,
    sourceName: title,
    title,
    short: 'RTX 5090 FE',
    chip: FE,
    code: 'RTX 5090 32GB',
    key: 'rtx5090fe32gb公版foundersedition',
    matchName: 'rtx5090fe32gb',
    specOnly: true,
    verified: true,
    auto: true,
    ref: feSource,
    spec: 'Founders Edition · 32 GB GDDR7 · 304 mm',
    vram: 32,
    length: 304,
    watts: 575,
    power: 1000,
    pins: '16-pin',
    fps: [203.8, 167.3, 110.8],
    rt: [125.7, 100.8, 64.1],
    custom: !!personal,
    price: personal || 0,
    channel: 0,
    ask: '待自行核价',
    dated: null,
  }
}
