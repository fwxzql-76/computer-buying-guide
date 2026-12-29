// Demo catalog only. Scores, power allowances, dimensions and channel prices
// are synthetic inputs to the planner, not manufacturer specifications.
function part(id, category, brand, name, spec, base, attributes) {
  return { id, category, brand, name, spec, base, ...attributes }
}

function gpu(id, brand, name, spec, base, score, vram, power, length, minPsu) {
  return part(id, 'gpu', brand, name, spec, base, { score, vram, power, length, minPsu })
}
function cpu(id, brand, name, spec, base, score, socket, power, integrated = false) {
  return part(id, 'cpu', brand, name, spec, base, { score, socket, power, integrated })
}
function ram(id, brand, name, spec, base, memory, capacity) {
  return part(id, 'ram', brand, name, spec, base, { memory, capacity })
}

export const catalog = [
  gpu('rtx-5070', 'NVIDIA', 'GeForce RTX 5070 12GB', '12GB GDDR7 · 192-bit', 4199, 82, 12, 260, 320, 650),
  cpu('r7-9800x3d', 'AMD', 'Ryzen 7 9800X3D', '8 核 16 线程 · AM5', 3099, 96, 'AM5', 165, true),
  part('990-pro', 'ssd', '三星', '990 PRO 2TB', 'M.2 NVMe · PCIe 4.0', 1099, { tb: 2 }),
  gpu('rx-9070-xt', 'AMD', 'Radeon RX 9070 XT 16GB', '16GB GDDR6 · 256-bit', 4499, 91, 16, 320, 340, 800),
  ram('fury-32', '金士顿', 'FURY Beast 32GB', 'DDR5 6000 · 16GB × 2', 799, 'DDR5', 32),
  cpu('i5-14600kf', 'Intel', 'Core i5-14600KF', '14 核 20 线程 · LGA1700', 1349, 81, 'LGA1700', 185),
  part('b650m', 'board', '微星', 'B650M MORTAR WIFI', 'AM5 · DDR5 · M-ATX', 949,
    { socket: 'AM5', memory: 'DDR5', size: 'M-ATX' }),
  gpu('rtx-5060', 'NVIDIA', 'GeForce RTX 5060 8GB', '8GB GDDR7 · 128-bit', 2199, 61, 8, 160, 260, 550),
  gpu('rtx-5070-ti', 'NVIDIA', 'GeForce RTX 5070 Ti 16GB', '16GB GDDR7 · 256-bit', 6199, 94, 16, 310, 340, 750),
  gpu('rtx-5080', 'NVIDIA', 'GeForce RTX 5080 16GB', '16GB GDDR7 · 256-bit', 8399, 105, 16, 370, 360, 850),
  gpu('rx-7600', 'AMD', 'Radeon RX 7600 8GB', '8GB GDDR6 · 128-bit', 1549, 48, 8, 175, 250, 550),
  gpu('rtx-3060', 'NVIDIA', 'GeForce RTX 3060 12GB', '12GB GDDR6 · 192-bit', 1699, 43, 12, 180, 260, 550),
  cpu('r5-5600g', 'AMD', 'Ryzen 5 5600G', '6 核 12 线程 · AM4', 639, 48, 'AM4', 90, true),
  cpu('r5-7500f', 'AMD', 'Ryzen 5 7500F', '6 核 12 线程 · AM5', 849, 69, 'AM5', 90),
  cpu('r7-9700x', 'AMD', 'Ryzen 7 9700X', '8 核 16 线程 · AM5', 1889, 89, 'AM5', 100, true),
  cpu('i5-12400', 'Intel', 'Core i5-12400', '6 核 12 线程 · LGA1700', 779, 55, 'LGA1700', 120, true),
  cpu('i7-14700k', 'Intel', 'Core i7-14700K', '20 核 28 线程 · LGA1700', 2439, 98, 'LGA1700', 255, true),
  part('b550m', 'board', '华硕', 'PRIME B550M-A', 'AM4 · DDR4 · M-ATX', 459,
    { socket: 'AM4', memory: 'DDR4', size: 'M-ATX' }),
  part('b760m', 'board', '微星', 'B760M MORTAR WIFI II', 'LGA1700 · DDR5 · M-ATX', 889,
    { socket: 'LGA1700', memory: 'DDR5', size: 'M-ATX' }),
  part('b760-d4', 'board', '华硕', 'TUF GAMING B760-PLUS WIFI D4', 'LGA1700 · DDR4 · ATX', 849,
    { socket: 'LGA1700', memory: 'DDR4', size: 'ATX' }),
  ram('vengeance-16', '美商海盗船', 'Vengeance LPX 16GB', 'DDR4 3200 · 8GB × 2', 259, 'DDR4', 16),
  ram('vengeance-32', '美商海盗船', 'Vengeance LPX 32GB', 'DDR4 3200 · 16GB × 2', 459, 'DDR4', 32),
  ram('flame-16', '威刚', 'XPG LANCER 16GB', 'DDR5 5600 · 8GB × 2', 429, 'DDR5', 16),
  ram('trident-64', '芝奇', 'Trident Z5 64GB', 'DDR5 6000 · 32GB × 2', 1499, 'DDR5', 64),
  part('sn580', 'ssd', '西部数据', 'Blue SN580 1TB', 'M.2 NVMe · PCIe 4.0', 459, { tb: 1 }),
  part('nv3', 'ssd', '金士顿', 'NV3 500GB', 'M.2 NVMe · PCIe 4.0', 269, { tb: 0.5 }),
  part('sn850x', 'ssd', '西部数据', 'Black SN850X 4TB', 'M.2 NVMe · PCIe 4.0', 1999, { tb: 4 }),
  part('psu550', 'psu', '酷冷至尊', 'MWE 550 Bronze', '550W · 铜牌', 289, { watts: 550 }),
  part('psu650', 'psu', '振华', 'LEADEX III 650W', '650W · 金牌', 449, { watts: 650 }),
  part('psu750', 'psu', '微星', 'MAG A750GL', '750W · 金牌', 569, { watts: 750 }),
  part('psu850', 'psu', '海韵', 'FOCUS GX-850', '850W · 金牌', 819, { watts: 850 }),
  part('psu1000', 'psu', '海韵', 'FOCUS GX-1000', '1000W · 金牌', 1099, { watts: 1000 }),
  part('mesh-mini', 'case', '乔思伯', 'D31 MESH', 'M-ATX · 网孔面板', 249,
    { sizes: ['M-ATX'], gpuLimit: 300, coolerLimit: 160 }),
  part('mesh', 'case', '联力', 'LANCOOL 216', 'ATX · 网孔面板', 469,
    { sizes: ['M-ATX', 'ATX'], gpuLimit: 380, coolerLimit: 175 }),
  part('ak400', 'cooler', '九州风神', 'AK400', '单塔风冷 · 120mm', 119,
    { capacity: 135, height: 155 }),
  part('pa120', 'cooler', '利民', 'PA120 SE', '双塔风冷 · 120mm', 179,
    { capacity: 220, height: 155 }),
  part('nh-d15', 'cooler', '猫头鹰', 'NH-D15 G2', '双塔风冷 · 140mm', 1099,
    { capacity: 260, height: 168 }),
]
