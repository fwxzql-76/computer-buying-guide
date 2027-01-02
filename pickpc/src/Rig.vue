<script setup>
import { computed, ref, onMounted, onBeforeUnmount, watch } from 'vue';
import * as T from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { desk, appearance, queue, flush } from './state';
import { toRefs } from 'vue';
import { names } from './engine';
const p = defineProps({ pc: Object, trial: Boolean, compact: Boolean, focusKey: String }),
  emit = defineEmits(['pick', 'fallback']);
const { airflow, spread, glass, tint, color } = toRefs(appearance);
function persistLook() {
  queue();
  flush();
}
const gaps = computed(() =>
  [
    ['显卡', p.pc.case?.limit, p.pc.gpu?.length, 'gpu'],
    ['风冷', p.pc.case?.height, p.pc.cooler?.height, 'cooler'],
  ]
    .filter(([, limit, actual]) => limit && actual)
    .map(([label, limit, actual, id]) => ({
      label,
      limit,
      actual,
      id,
      delta: Math.round((limit - actual) * 10) / 10,
    }))
);
const boardClash = computed(() => p.pc.mb?.size === 'ATX' && p.pc.case?.size === 'MATX');
const radClash = computed(
  () => p.pc.cooler?.radiator && p.pc.case && !p.pc.case.top?.includes(p.pc.cooler.radiator)
);
const root = ref();
let renderer,
  camera,
  scene,
  control,
  group,
  raf,
  resize,
  dirty = 1,
  rotors = [],
  objects = [],
  dist = 0,
  last = 0,
  active = true,
  startPos;
const motion = matchMedia('(prefers-reduced-motion:reduce)');
const stationary = () => desk.reduced || motion.matches;
let sluggish = 0,
  previousFrame = 0,
  economy = false;
function reduced() {
  return Math.min(devicePixelRatio, economy ? 1 : 1.5);
}
function switchMotion() {
  if (!active) return;
  if (stationary()) {
    for (const { dots } of signals) {
      group.remove(dots);
      release(dots);
    }
    signals = [];
  }
  for (const v of wind) v.dot.visible = !stationary() && !economy;
  dirty = 2;
}
function trackFrame(t) {
  const gap = t - previousFrame;
  previousFrame = t;
  if (economy || stationary()) return;
  sluggish = gap > (coarse.matches ? 45 : 25) && gap < 1000 ? sluggish + 1 : 0;
  if (sluggish >= 30) {
    economy = true;
    renderer.setPixelRatio(reduced());
    switchMotion();
  }
}
const rotate = ref(false);
let lamps = [],
  wind = [],
  signals = [],
  inView = true,
  visibleObserver,
  ambient;
const coarse = matchMedia('(pointer: coarse), (max-width: 880px)');
function gestures() {
  if (!control) return;
  const locked = coarse.matches && !rotate.value;
  control.enabled = !locked;
  renderer.domElement.style.touchAction = locked ? 'pan-y' : 'none';
  if (locked) startPos = null;
}
function lightScene() {
  if (!ambient) return;
  const night = desk.dark;
  ambient.color.setHex(night ? 0xcde6ff : 0xfffaff);
  ambient.groundColor.setHex(night ? 0x304665 : 0x987d66);
  ambient.intensity = night ? 1.13 : 1.68;
  lamps.forEach((light, i) => {
    light.color.setHex(night ? [0xd6edff, 0x78e4dc, 0xffbb8e][i] : 0xfff8ee);
    light.intensity = (night ? [1.82, 2.75, 0.96] : [2.15, 2.45, 0.73])[i];
  });
  dirty = 2;
}
function fallback(e) {
  e?.preventDefault?.();
  if (!active) return;
  active = false;
  cancelAnimationFrame(raf);
  emit('fallback');
}
function pulse(name) {
  if (stationary() || economy || !group || p.compact) return;
  const component = objects.find((v) => v.name === name);
  if (!component) return;
  group.updateMatrixWorld(true);
  const bounds = new T.Box3().setFromObject(component);
  if (bounds.isEmpty()) return;
  const center = group.worldToLocal(bounds.getCenter(new T.Vector3()));
  const coords = [];
  for (let i = 0; i < 52; i++) {
    const angle = i * 2.4;
    coords.push(Math.cos(angle) * 0.74, Math.sin(angle) * 0.52, Math.cos(i * 1.3) * 0.46);
  }
  const geom = new T.BufferGeometry();
  geom.setAttribute('position', new T.Float32BufferAttribute(coords, 3));
  const dots = new T.Points(
    geom,
    new T.PointsMaterial({
      size: 3,
      sizeAttenuation: false,
      depthTest: false,
      transparent: true,
      color: desk.dark ? 0x9effed : 0x147555,
    })
  );
  dots.position.copy(center);
  dots.renderOrder = 10;
  group.add(dots);
  signals.push({ dots, start: performance.now() });
}
function moveDots(t) {
  for (const v of wind) {
    v.dot.position.copy(v.origin).addScaledVector(v.direction, ((t / 1450 + v.offset) % 1) * 1.08);
  }
  signals = signals.filter(({ dots, start }) => {
    const progress = Math.min(1, Math.max(0, (t - start) / 430));
    dots.scale.setScalar(0.3 + progress * 1.35);
    dots.material.opacity = 1 - progress;
    dirty = 2;
    if (progress < 1) return true;
    group.remove(dots);
    release(dots);
    return false;
  });
}

let focusMark, flight;
function emphasize(name, move = false) {
  if (!group || !camera || !control) return;
  const part = objects.find((x) => x.name === name);
  if (focusMark) {
    group.remove(focusMark);
    release(focusMark);
    focusMark = null;
    dirty = 2;
  }
  if (!part) return;
  group.updateMatrixWorld(true);
  const bounds = new T.Box3().setFromObject(part);
  if (bounds.isEmpty()) return;
  const target = bounds.getCenter(new T.Vector3());
  const size = bounds.getSize(new T.Vector3()).divideScalar(group.scale.x).addScalar(0.08);
  const shape = new T.BoxGeometry(size.x, size.y, size.z);
  focusMark = new T.LineSegments(
    new T.EdgesGeometry(shape),
    new T.LineBasicMaterial({ color: desk.dark ? 0x66dfff : 0x1559e2, transparent: true, depthTest: false })
  );
  shape.dispose();
  focusMark.position.copy(group.worldToLocal(target.clone()));
  focusMark.renderOrder = 10;
  group.add(focusMark);
  dirty = 2;
  if (move) {
    const delta = target.multiplyScalar(0.65).sub(control.target);
    flight = {
      at: performance.now(),
      start: control.target.clone(),
      camera: camera.position.clone(),
      zoom: camera.zoom,
      delta,
    };
  }
}
watch(
  () => p.focusKey,
  (k) => emphasize(k)
);
function build() {
  focusMark = null;
  flight = null;
  wind = [];
  signals = [];
  if (!scene) return;
  if (group) {
    release(group);
    scene.remove(group);
  }
  group = new T.Group();
  scene.add(group);
  rotors = [];
  objects = [];
  const cfg = p.pc,
    black = color.value === 'auto' ? cfg.case && !cfg.case.white : color.value === 'dark';
  const metal = black ? 0x333a3b : 0xe6e5df,
    bright = black ? 0x525959 : 0xfffdfa,
    edge = 0x202629,
    core = 0x454b4c,
    led = tint.value,
    copper = 0xb29070;
  const D = (cfg.case?.limit || 360) / 100 + 0.74,
    H = cfg.case?.size === 'ATX' ? 4.74 : 4.22,
    W = 2.12;
  const materials = new Map();
  function material(c) {
    if (c?.isMaterial) return c;
    if (!materials.has(c))
      materials.set(
        c,
        new T.MeshStandardMaterial({
          color: c,
          roughness: 0.36,
          metalness: 0.35,
          ...(c === led ? { emissive: c, emissiveIntensity: 0.35 } : {}),
        })
      );
    return materials.get(c);
  }
  const geometry = new Map();
  function shape(parent, x, y, z, g, c, turn) {
    const ob = new T.Mesh(g, material(c));
    ob.position.set(x, y, z);
    if (turn) ob.rotation.set(...turn);
    parent.add(ob);
    return ob;
  }
  function box(a, x, y, z, w, h, d, c, r = 0) {
    const key = [w, h, d, r].join('/');
    if (!geometry.has(key))
      geometry.set(key, r ? new RoundedBoxGeometry(w, h, d, 2, r) : new T.BoxGeometry(w, h, d));
    return shape(a, x, y, z, geometry.get(key), c);
  }
  function circle(a, x, y, z, r, len, c) {
    return shape(a, x, y, z, new T.CylinderGeometry(r, r, len, 40), c, [Math.PI / 2, 0, 0]);
  }
  function ring(a, x, y, z, r, t, c) {
    return shape(a, x, y, z, new T.TorusGeometry(r, t, 8, 48), c);
  }
  function wire(a, points, r, c) {
    return shape(
      a,
      0,
      0,
      0,
      new T.TubeGeometry(new T.CatmullRomCurve3(points.map((v) => new T.Vector3(...v))), 28, r, 8, false),
      c
    );
  }
  function repeated(a, n, w, h, d, c, fn) {
    const ob = new T.InstancedMesh(new T.BoxGeometry(w, h, d), material(c), n);
    for (let i = 0; i < n; i++) ob.setMatrixAt(i, new T.Matrix4().makeTranslation(...fn(i)));
    a.add(ob);
  }
  function fan(a, x, y, z, r, dir = [0, 0, 0]) {
    const mount = new T.Group();
    mount.position.set(x, y, z);
    mount.rotation.set(...dir);
    a.add(mount);
    circle(mount, 0, 0, 0, r, 0.12, edge);
    ring(mount, 0, 0, 0.08, r * 0.94, 0.05, metal);
    ring(mount, 0, 0, 0.11, r * 0.865, 0.025, led);
    const spin = new T.Group();
    mount.add(spin);
    rotors.push(spin);
    const blade = new T.Shape();
    blade.moveTo(0.18 * r, 0);
    blade.bezierCurveTo(0.46 * r, -0.01 * r, 0.54 * r, -0.29 * r, 0.75 * r, -0.19 * r);
    blade.quadraticCurveTo(0.86 * r, -0.15 * r, 0.78 * r, 0.056 * r);
    blade.quadraticCurveTo(0.59 * r, 0.15 * r, 0.18 * r, 0.08 * r);
    blade.closePath();
    const geo = new T.ExtrudeGeometry(blade, { depth: 0.027, bevelEnabled: false, curveSegments: 6 });
    for (let i = 0; i < 9; i++)
      shape(spin, 0, 0, 0.067, geo, black ? 0x838985 : 0xdcded7).rotation.z = (i * 2 * Math.PI) / 9;
    circle(mount, 0, 0, 0.1, r * 0.29, 0.12, metal);
    circle(mount, 0, 0, 0.17, r * 0.21, 0.02, bright);
  }
  function assembly(k, offset) {
    const a = new T.Group();
    a.name = k;
    a.userData.move = offset;
    objects.push(a);
    group.add(a);
    return a;
  }
  const tower = assembly('case', [0, 0, 0]),
    bk = -0.92;
  if (cfg.case) {
    box(tower, 0, -H / 2, 0, D, 0.12, W, metal, 0.038);
    box(tower, 0, H / 2, 0, D, 0.12, W, metal, 0.038);
    box(tower, 0, 0, -1, D, H, 0.1, metal);
    box(tower, -D / 2 + 0.045, 0, 0, 0.09, H, W, metal);
    box(tower, D / 2 - 0.08, 0, 0, 0.16, H, W - 0.07, edge, 0.05);
    box(tower, 0, -H / 2 + 0.51, 0, D - 0.18, 0.97, W - 0.18, metal, 0.04);
    for (let i = 0; i < 2; i++)
      fan(tower, -D / 2 + 1.025 + i * 1.32, -H / 2 + 1.08, 0.12, 0.585, [-Math.PI / 2, 0, 0]);
    repeated(tower, 242, 0.024, 0.024, 0.02, edge, (i) => [
      0.07 + (i % 22) * 0.064,
      -H / 2 + 0.29 + Math.floor(i / 22) * 0.05,
      0.98,
    ]);
    box(tower, D / 2 - 0.54, -H / 2 + 0.43, 1, 0.37, 0.064, 0.04, led, 0.02);
    repeated(tower, 52, 0.023, 0.29, 0.02, core, (i) => [-D / 2 + 0.18 + 0.041 * i, -H / 2 + 0.6, 0.973]);
    for (const x of [-D / 2 + 0.24, D / 2 - 0.24])
      for (const z of [-0.79, 0.79]) {
        box(tower, x, -H / 2 - 0.13, z, 0.31, 0.2, 0.34, edge, 0.05);
        box(tower, x, -H / 2 - 0.082, z, 0.32, 0.1, 0.35, metal, 0.02);
      }
    if (!cfg.cooler?.radiator)
      for (let i = 0; i < 2; i++)
        fan(tower, -D / 2 + 0.9 + i * 1.23, H / 2 - 0.17, 0, 0.6, [Math.PI / 2, 0, 0]);
    fan(tower, -D / 2 + 0.19, H / 2 - 0.83, 0, 0.58, [0, Math.PI / 2, 0]);
    repeated(tower, 32, 0.028, 0.012, 1.62, core, (i) => [-D / 2 + 0.37 + i * 0.088, H / 2 + 0.063, 0]);
    const glassMat = new T.MeshPhysicalMaterial({
      color: 0x90afb4,
      transparent: true,
      opacity: 0.15,
      roughness: 0.1,
      metalness: 0.1,
      depthWrite: false,
    });
    if (cfg.case.style === 'glass') {
      tower.children[4].visible = false;
      box(tower, D / 2, 0, 0, 0.025, H, W, glassMat);
      for (let j = 0; j < 2; j++) fan(tower, D / 2 - 0.77, 0.08 + 1.25 * j, -0.77, 0.59);
    } else {
      for (let j = 0; j < 19; j++)
        box(
          tower,
          D / 2 + 0.03,
          0,
          -0.965 + j * 0.107,
          0.095,
          H - 0.04,
          0.065,
          cfg.case.style === 'wood' ? (j % 2 ? 0xbb8657 : 0xc39767) : metal,
          0.015
        );
    }
    box(tower, D / 2 + 0.09, H / 2 - 0.35, 0.69, 0.08, 0.16, 0.12, 0xd36c36, 0.025);
    box(tower, D / 2 - 0.18, 0, 1, 0.18, H, 0.085, metal, 0.02);
    if (glass.value) box(tower, 0, 0, 1.07, D, H, 0.015, glassMat);
  }
  const mx = -D / 2 + 0.18,
    my = H / 2 - 0.39;
  if (cfg.mb) {
    let a = assembly('mb', [-0.3, 0.35, -1.55]),
      h = cfg.mb.size === 'ATX' ? 3.05 : 2.44;
    box(a, mx + 1.22, my - h / 2, bk, 2.44, h, 0.09, 0x232d2e);
    repeated(a, 38, 1.57, 0.007, 0.02, 0x958771, (i) => [mx + 1.31, my - 0.21 - i * 0.054, -0.862]);
    for (let i = 0; i < 13; i++) {
      box(a, mx + 0.58 + i * 0.115, my - 0.18, -0.8, 0.087, 0.115, 0.1, core);
      circle(a, mx + 0.58 + i * 0.115, my - 0.3, -0.79, 0.036, 0.115, 0xaaaea4);
    }
    for (let i = 0; i < (cfg.mb.dimm || 4); i++)
      box(a, mx + 1.74 + 0.121 * i, my - 0.915, -0.79, 0.083, 1.32, 0.112, edge);
    box(a, mx + 0.24, my - 0.74, -0.78, 0.45, 1.24, 0.35, metal, 0.035);
    box(a, mx + 1.05, my - 0.095, -0.78, 1.16, 0.19, 0.27, metal, 0.025);
    repeated(a, 9, 0.3, 0.016, 0.02, core, (i) => [mx + 0.24, my - 0.36 - i * 0.046, -0.591]);
    for (let i = 0; i < 2; i++) box(a, mx + 1, my - 1.62 - i * 0.45, -0.8, 1.63, 0.093, 0.106, bright);
    box(a, mx + 2.068, my - 1.94, -0.78, 0.52, 0.42, 0.22, metal, 0.023);
    for (let i = 0; i < 4; i++)
      for (let j = 0; j < 3; j++)
        circle(a, mx + 0.15 + i * 0.085, my - 1.98 - j * 0.1, -0.78, 0.035, 0.18, 0x9a9c99);
  }
  const cx = mx + 1.06,
    cy = my - 0.845;
  if (cfg.cpu) {
    let a = assembly('cpu', [0, 1, 0.8]);
    box(a, cx, cy, -0.74, 0.66, 0.65, 0.13, 0x24534a, 0.012);
    box(a, cx, cy, -0.62, 0.52, 0.53, 0.16, 0xb5b8b7, 0.018);
  }
  if (cfg.cooler?.radiator) {
    const a = assembly('cooler', [-1.3, 1.2, 1.4]),
      count = cfg.cooler.radiator / 120;
    const compatible = cfg.case?.top?.includes(cfg.cooler.radiator);
    const cap = compatible ? metal : 0xc55233;
    circle(a, cx, cy, -0.475, 0.445, 0.35, core);
    circle(a, cx, cy, -0.255, 0.396, 0.11, cap);
    ring(a, cx, cy, -0.19, 0.357, 0.028, led);
    circle(a, cx, cy, -0.18, 0.13, 0.04, edge);
    const end = Math.min(D / 2 - 0.33, count * 0.6 + 0.12);
    box(a, end - count * 0.6, H / 2 - 0.18, 0, count * 1.2 + 0.1, 0.22, 1.23, cap, 0.03);
    for (let i = 0; i < count; i++) fan(a, end - 0.6 - i * 1.2, H / 2 - 0.36, 0, 0.55, [Math.PI / 2, 0, 0]);
    for (const j of [-1, 1]) {
      wire(
        a,
        [
          [cx + 0.31, cy + j * 0.1, -0.35],
          [cx + 0.59, cy - 0.13 + j * 0.09, 0.08],
          [end - 0.15, cy - 0.23 + j * 0.08, 0.46],
          [end + 0.09, cy + 0.25 + j * 0.065, 0.21],
          [end - 0.05, H / 2 - 0.2, 0.07 + j * 0.11],
        ],
        0.058,
        black ? edge : bright
      );
    }
  } else if (cfg.cooler) {
    let a = assembly('cooler', [-1.52, 0.88, 1.6]),
      d = cfg.cooler.height / 100 || 1.45;
    box(a, cx, cy, -0.56 + d / 2, 1.08, 1.09, d - 0.12, core, 0.05);
    repeated(a, 32, 1.12, 1.12, 0.018, metal, (i) => [cx, cy, -0.48 + (i * (d - 0.17)) / 32]);
    fan(a, cx, cy, -0.55 + d, 0.58);
    for (let i of [-1, 1])
      for (let j of [-1, 1]) circle(a, cx + 0.518 * i, cy + 0.518 * j, -0.535 + d, 0.026, 0.12, copper);
  }
  if (cfg.ram) {
    let a = assembly('ram', [1.27, 0.76, 0.41]);
    const slot = (i) => (cfg.mb?.dimm === 2 ? 1.861 - i * 0.121 : 2.095 - i * 0.23);
    for (let i = 0; i < (cfg.ram.kit || cfg.ram.quantity === 2 ? 2 : 1); i++) {
      box(a, mx + slot(i), my - 0.915, -0.56, 0.12, 1.32, 0.5, black ? core : bright, 0.028);
      box(a, mx + slot(i), my - 0.915, -0.294, 0.078, 1.24, 0.032, led, 0.014);
    }
  }
  if (cfg.ssd) {
    let a = assembly('ssd', [1.5, -0.18, 1.84]);
    box(a, cx, cy - 0.62, -0.645, 1.06, 0.236, 0.066, edge);
    for (let i = 0; i < 4; i++) box(a, cx - 0.37 + 0.236 * i, cy - 0.62, -0.596, 0.19, 0.16, 0.045, core);
  }
  if (cfg.gpu) {
    let a = assembly('gpu', [-0.72, -0.4, 2.12]),
      l = (cfg.gpu.length || 252) / 100,
      y = my - 1.91,
      x = mx + l / 2 - 0.1;
    box(a, x, y, 0, l, 0.47, 1.38, edge, 0.07);
    box(a, x, y + 0.241, 0, l - 0.05, 0.07, 1.36, black ? core : metal, 0.025);
    box(a, x, y - 0.24, 0, l - 0.025, 0.06, 1.36, metal, 0.02);
    repeated(a, 58, 0.017, 0.275, 0.025, 0x909794, (i) => [
      x - l / 2 + 0.11 + (i * (l - 0.2)) / 58,
      y,
      0.695,
    ]);
    for (const j of [-1, 1]) box(a, x + j * (l / 2 - 0.43), y, 0.72, 0.69, 0.35, 0.081, metal, 0.025);
    box(a, x, y, 0.73, l * 0.3, 0.048, 0.01, led);
    for (let i = 0; i < (l > 2.8 ? 3 : 2); i++)
      fan(a, x - l / 2 + 0.53 + (i * (l - 1.06)) / (l > 2.8 ? 2 : 1), y - 0.31, 0, 0.415, [
        Math.PI / 2,
        0,
        0,
      ]);
    if (cfg.gpu.pins !== '无需外接')
      for (let i = 0; i < 7; i++) {
        const xx = x + l * 0.12 + i * 0.036;
        wire(
          a,
          [
            [xx, y + 0.2, 0.43],
            [xx, y + 0.3, 0.62],
            [xx, y + 0.18, 0.86],
            [xx + 0.14, y - 0.36, 0.87],
            [xx + 0.12, y - 0.64, 0.05],
          ],
          0.016,
          bright
        );
      }
  }
  if (cfg.psu) {
    let a = assembly('psu', [0.3, -1.4, 0.54]);
    box(a, mx + 0.76, -H / 2 + 0.51, 0.25, 1.56, 0.81, 1.49, core, 0.032);
    box(a, mx + 0.74, -H / 2 + 0.53, 1, 1.35, 0.61, 0.025, edge);
    repeated(a, 14, 0.048, 0.42, 0.008, 0x363e3f, (i) => [mx + 0.19 + i * 0.08, -H / 2 + 0.52, 1.018]);
  }
  if (cfg.hdd) {
    let a = assembly('hdd', [1, -1, 0.72]);
    box(a, D / 2 - 0.83, -H / 2 + 0.55, 0.36, 1.27, 0.32, 1.31, core, 0.045);
  }
  if (cfg.case && !p.compact) {
    const shell = new T.BoxGeometry(D, H, W);
    const lines = new T.LineSegments(
      new T.EdgesGeometry(shell),
      new T.LineBasicMaterial({ color: 0x477ec4, transparent: true, opacity: 0.76, depthTest: false })
    );
    lines.renderOrder = 5;
    tower.add(lines);
    shell.dispose();
    if (cfg.gpu && cfg.case.limit && cfg.gpu.length) {
      const width = cfg.case.limit / 100;
      const bar = new T.MeshBasicMaterial({
        color: cfg.case.limit < cfg.gpu.length ? 0xe95119 : 0x2367de,
        depthTest: false,
        transparent: true,
      });
      const start = mx - 0.1;
      box(tower, start + width / 2, my - 2.36, 1.12, width, 0.014, 0.01, bar).renderOrder = 6;
      for (let x = 0; x <= width; x += 0.5)
        box(tower, start + x, my - 2.36, 1.12, 0.013, x % 1 === 0 ? 0.12 : 0.065, 0.01, bar).renderOrder = 6;
      box(tower, start + width, my - 2.36, 1.12, 0.016, 0.14, 0.01, bar).renderOrder = 6;
    }
  }
  if (cfg.monitor) {
    const a = assembly('monitor', [0.3, 0.3, -1]);
    box(a, 1, 1, -1.6, 5.2, 3, 0.15, edge, 0.05);
    box(a, 1, 1, -1.51, 5, 2.8, 0.04, 0x8fa9a6);
    box(a, 1, -1, -1.65, 0.24, 1.5, 0.17, core);
    box(a, 1, -1.77, -1.65, 1.85, 0.1, 1.2, metal, 0.05);
    for (const child of a.children) child.position.x += 1.35;
  }
  const marker = new T.MeshBasicMaterial({
    color: 0xdd4d22,
    transparent: true,
    opacity: 0.72,
    depthTest: false,
    depthWrite: false,
  });
  function highlight(name, x, y, z, w, h, d) {
    const target = objects.find((v) => v.name === name);
    if (!target) return;
    box(target, x, y, z, w, h, d, marker).renderOrder = 7;
  }
  for (const gap of gaps.value.filter((g) => g.delta < 0)) {
    const d = Math.max(0.05, -gap.delta / 100);
    if (gap.id === 'gpu') highlight('gpu', mx - 0.1 + gap.limit / 100 + d / 2, my - 1.91, 0, d, 0.59, 1.51);
    else highlight('cooler', cx, cy, -0.55 + gap.limit / 100 + d / 2, 1.14, 1.14, d);
  }
  if (boardClash.value) highlight('mb', mx + 1.22, my - 2.74, bk, 2.44, 0.61, 0.1);
  if (radClash.value) highlight('cooler', 0, H / 2 - 0.24, 0, cfg.cooler.radiator / 100, 0.18, 1.2);
  if (airflow.value && cfg.case) {
    function arrow(x, y, z, dir, color) {
      const arrow = new T.ArrowHelper(new T.Vector3(...dir), new T.Vector3(x, y, z), 0.8, color, 0.12, 0.08);
      arrow.children.forEach((c) => {
        c.material.depthTest = false;
        c.material.transparent = true;
        c.renderOrder = 8;
      });
      tower.add(arrow);
      if (!stationary() && !economy) {
        const material = new T.MeshBasicMaterial({ color, transparent: true, depthTest: false });
        const geometry = new T.SphereGeometry(0.035, 6, 5);
        for (let i = 0; i < 5; i++) {
          const dot = new T.Mesh(geometry, material);
          dot.renderOrder = 9;
          tower.add(dot);
          wind.push({ dot, origin: new T.Vector3(x, y, z), direction: new T.Vector3(...dir), offset: i / 5 });
        }
      }
    }
    for (const x of [-0.73, 0.73]) {
      arrow(x, H / 2 - 0.47, 0.6, [0, 1, 0], 0xe2773b);
      if (cfg.case.style === 'glass') arrow(x, -H / 2 + 0.55, 1, [0, 1, 0], 0x22ae98);
      else arrow(D / 2 + 0.25, x + 0.36, 0.8, [-1, 0, 0], 0x22ae98);
    }
    arrow(-D / 2 + 0.4, H / 2 - 0.84, 0.4, [-1, 0, 0], 0xe2773b);
  }
  dirty = 2;
}
function release(obj) {
  obj.traverse((x) => {
    x.geometry?.dispose();
    x.material?.dispose();
    if (x.isInstancedMesh) x.dispose();
  });
}
function home() {
  flight = null;
  emphasize(null);
  camera.position.set(5.4, 2.85, 9.8);
  control.target.set(0, 0, 0);
  camera.zoom = 1;
  camera.updateProjectionMatrix();
  control.update();
  dirty = 2;
}
function applySize() {
  if (!root.value) return;
  const { clientWidth: w, clientHeight: h } = root.value;
  if (w < 1 || h < 1) return;
  renderer.setSize(w, h, false);
  const z = Math.max(3.18, (3.23 * h) / w);
  camera.top = z;
  camera.bottom = -z;
  camera.left = (-z * w) / h;
  camera.right = (z * w) / h;
  camera.updateProjectionMatrix();
  dirty = 2;
}
function pick(e) {
  if (!startPos || Math.abs(e.clientX - startPos.x) + Math.abs(e.clientY - startPos.y) > 6) return;
  const rect = renderer.domElement.getBoundingClientRect(),
    ray = new T.Raycaster();
  ray.setFromCamera(
    new T.Vector2((2 * (e.clientX - rect.x)) / rect.width - 1, 1 - (2 * (e.clientY - rect.y)) / rect.height),
    camera
  );
  let hits = ray.intersectObjects(objects, true);
  let v = hits.find((r) => !r.object.material?.transparent)?.object;
  if (!v) return;
  while (v.parent && v.parent !== group) v = v.parent;
  if (v.name && names[v.name]) {
    emphasize(v.name, true);
    emit('pick', v.name);
  }
}
function draw(t) {
  if (!active || !inView || document.hidden) return;
  raf = requestAnimationFrame(draw);
  trackFrame(t);
  if (t - last < (coarse.matches ? 31 : 15)) return;
  const delta = Math.min(0.06, (t - last) / 1000);
  last = t;
  const change = Number(spread.value) - dist;
  if (Math.abs(change) > 0.001) {
    dist += stationary() ? change : change * 0.17;
    dirty = 1;
  }
  if (!stationary()) {
    if (!economy) moveDots(t);
    for (const x of rotors) x.rotation.z += delta * 1.25;
    dirty = 1;
  }
  for (const x of objects) x.position.set(...x.userData.move.map((n) => n * dist));
  const scale = (1 - 0.31 * dist) * (p.pc.monitor ? 0.83 : 1);
  group.scale.setScalar(scale);
  if (flight) {
    const f = flight,
      q = stationary() ? 1 : 1 - (1 - Math.min(1, Math.max(0, t - f.at) / 260)) ** 3;
    control.target.copy(f.start).addScaledVector(f.delta, q);
    camera.position.copy(f.camera).addScaledVector(f.delta, q);
    camera.zoom = f.zoom + (1.28 - f.zoom) * q;
    camera.updateProjectionMatrix();
    dirty = 2;
    if (q === 1) flight = null;
  }
  control.update();
  if (dirty > 0) {
    try {
      if (renderer.getContext().isContextLost()) return fallback();
      renderer.render(scene, camera);
    } catch {
      fallback();
    }
    dirty--;
  }
}
function resume() {
  cancelAnimationFrame(raf);
  previousFrame = sluggish = 0;
  if (active && inView && !document.hidden) raf = requestAnimationFrame(draw);
}
onMounted(() => {
  try {
    scene = new T.Scene();
    camera = new T.OrthographicCamera(-4, 4, 4, -4, 0.1, 50);
    renderer = new T.WebGLRenderer({ alpha: true, antialias: true, powerPreference: 'low-power' });
    if (!renderer.getContext() || renderer.getContext().isContextLost()) return fallback();
    renderer.domElement.addEventListener('webglcontextlost', fallback);
    renderer.toneMapping = T.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.1;
    renderer.setPixelRatio(reduced());
    motion.addEventListener('change', switchMotion);
    root.value.appendChild(renderer.domElement);
    renderer.domElement.addEventListener('pointerdown', (e) => {
      startPos = { x: e.clientX, y: e.clientY };
    });
    renderer.domElement.addEventListener('pointerup', pick);
    control = new OrbitControls(camera, renderer.domElement);
    gestures();
    coarse.addEventListener('change', gestures);
    control.minZoom = 0.6;
    control.maxZoom = 2.4;
    control.enableDamping = true;
    control.enablePan = true;
    control.addEventListener('change', () => (dirty = 1));
    home();
    ambient = new T.HemisphereLight();
    scene.add(ambient);
    for (const [x, y, z, power] of [
      [3, 5, 4, 2.15],
      [-4, 3, -4, 2.45],
      [-3, 1, 2, 0.73],
    ]) {
      const light = new T.DirectionalLight(0xfff8ee, power);
      light.position.set(x, y, z);
      lamps.push(light);
      scene.add(light);
    }
    lightScene();
    resize = new ResizeObserver(applySize);
    resize.observe(root.value);
    applySize();
    build();
    visibleObserver = new IntersectionObserver(([entry]) => {
      inView = entry.isIntersecting;
      resume();
    });
    visibleObserver.observe(root.value);
    document.addEventListener('visibilitychange', resume);
    resume();
  } catch (e) {
    fallback();
  }
});
watch(rotate, gestures);
watch(() => desk.dark, lightScene);
watch(
  () => [p.pc, glass.value, tint.value, color.value, airflow.value, desk.reduced],
  ([pc], [last]) => {
    if (!active) return;
    build();
    if (last !== pc) for (const k of Object.keys(pc)) if (pc[k]?.id !== last?.[k]?.id) pulse(k);
  }
);
onBeforeUnmount(() => {
  active = false;
  cancelAnimationFrame(raf);
  resize?.disconnect();
  visibleObserver?.disconnect();
  motion.removeEventListener('change', switchMotion);
  coarse.removeEventListener('change', gestures);
  document.removeEventListener('visibilitychange', resume);
  renderer?.domElement?.removeEventListener('webglcontextlost', fallback);
  control?.dispose();
  if (group) release(group);
  renderer?.dispose();
  renderer?.forceContextLoss();
});
</script>
<template>
  <div class="rig" ref="root" :class="{ compact }">
    <button class="gestureToggle" :aria-pressed="rotate" @click="rotate = !rotate">
      {{ rotate ? '结束旋转' : '开启旋转' }}
    </button>
    <div v-if="!pc.case" class="rigEmpty">
      {{ Object.keys(pc).length ? '尚未装入机箱' : '从右侧选择第一个配件' }}
    </div>
    <div class="fitLegend" v-if="pc.case && !compact">
      <button
        v-for="row in gaps"
        :class="{ collision: row.delta < 0 }"
        @click="emit('pick', row.id)"
        :title="row.actual + ' / ' + row.limit + ' mm'"
      >
        {{ row.label }} {{ row.delta < 0 ? '超出' : '余' }} {{ Math.abs(row.delta) }} mm
      </button>
      <button v-if="boardClash" class="collision" @click="emit('pick', 'mb')">主板过大</button>
      <button v-if="pc.cooler?.radiator" :class="{ collision: radClash }" @click="emit('pick', 'cooler')">
        {{ pc.cooler.radiator }} mm 冷排 · {{ radClash ? '排位待核' : '可顶置' }}
      </button>
    </div>
    <div v-if="!compact" class="rigLabel">
      {{
        airflow
          ? '建议风道 · 绿色进风，橙色排风'
          : coarse.matches && !rotate
            ? '参数化示意 · 上下滑动页面'
            : '结构示意 · 拖动旋转，点击聚焦'
      }}
    </div>
  </div>
  <template v-if="!compact"
    ><div class="row rigCtl">
      <button @click="spread = !spread" :class="spread ? 'soft' : 'outline'">
        <Layers />{{ spread ? '重新组装' : '拆解主机' }}</button
      ><button @click="glass = !glass" class="outline">{{ glass ? '打开侧面' : '合上侧板' }}</button
      ><button class="outline" v-if="pc.case" @click="airflow = !airflow" :aria-pressed="airflow">
        {{ airflow ? '收起风道' : '建议风道' }}</button
      ><button @click="home" class="text">恢复视角</button>
    </div>
    <div class="row rigCtl">
      <label
        >饰面
        <select v-model="color" aria-label="机箱饰面" @change="persistLook">
          <option value="auto">跟随机箱</option>
          <option value="dark">石墨</option>
          <option value="light">珍珠白</option>
        </select></label
      ><label>灯光 <input type="color" aria-label="机箱灯光" v-model="tint" @change="persistLook" /></label>
    </div>
    <p class="fine" v-if="airflow">
      {{ pc.case?.style === 'glass' ? '底部或侧面进风' : '前部进风' }}，顶部和后部排风。{{
        pc.case?.fans
          ? '该版本预装 ' + pc.case.fans + ' 把风扇，请按实际布局调整。'
          : '需确认风扇数量和安装位置。'
      }}风道为建议，未做温度仿真。
    </p>
    <p class="fine" v-else>
      {{
        trial ? '试装时点配件可查看详情。' : '点击部件可换件。'
      }}饰面与灯光仅改变预览，随方案保存。实际颜色请在需求中选择。
    </p></template
  >
</template>
<style scoped>
.fitLegend {
  position: absolute;
  z-index: 1;
  left: 12px;
  top: 12px;
  right: 12px;
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  pointer-events: none;
}
.fitLegend button {
  pointer-events: auto;
  border-radius: var(--r-sm);
  padding: 6px 10px;
  min-height: 34px;
  background: var(--paper);
  color: var(--accent);
  font-weight: 600;
  font-size: var(--t-sm);
  border: 1px solid var(--line);
}
.fitLegend .collision {
  background: var(--collision);
  color: white;
  border-color: var(--collision);
}
.rigCtl button[aria-pressed='true'] {
  background: var(--tint);
  border-color: var(--accent);
}
</style>
