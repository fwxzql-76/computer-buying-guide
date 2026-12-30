<script setup>
import { ref, onMounted, onBeforeUnmount, watch } from 'vue';
import { desk } from './state';
const el = ref(null);
const media = matchMedia('(prefers-reduced-motion: reduce)');
let frame,
  observer,
  resize,
  shown = false,
  target = [-1, -1];
function pointer(e) {
  const b = el.value.getBoundingClientRect();
  target = [e.clientX - b.left, e.clientY - b.top];
}
function exit() {
  target = [-1, -1];
}
function run() {
  cancelAnimationFrame(frame);
  const canvas = el.value;
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  if (!shown || document.hidden || desk.reduced || media.matches) {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    return;
  }
  const w = canvas.clientWidth,
    h = canvas.clientHeight;
  if (!w || !h) return;
  const density = w < 600 ? 32 : 85;
  const ratio = Math.min(devicePixelRatio, 1.5);
  canvas.width = w * ratio;
  canvas.height = h * ratio;
  ctx.scale(ratio, ratio);
  const points = Array.from({ length: density }, (_, i) => {
    const a = i * 2.39996,
      d = 0.34 + ((i * 73) % 90) / 390;
    return [w * (0.52 + Math.cos(a) * d), h * (0.48 + Math.sin(a) * d * 1.05), i % 9 === 0 ? 2 : 1];
  });
  const began = performance.now();
  let prev = 0;
  function render(t) {
    if (!shown || document.hidden) return;
    frame = requestAnimationFrame(render);
    if (t - prev < (w < 600 ? 48 : 32)) return;
    prev = t;
    const intro = Math.max(0, 1 - (t - began) / 1250) ** 3;
    ctx.clearRect(0, 0, w, h);
    const light = desk.dark ? '#91f5e0' : '#fffdf4';
    for (const [i, [x, y, r]] of points.entries()) {
      const distance = target[0] < 0 ? 500 : Math.hypot(x - target[0], y - target[1]);
      const power = Math.max(0, 1 - distance / 126);
      const px = x + Math.cos(t / 4800 + i) * 6 + (w / 2 - x) * intro * 0.4 + (target[0] - x) * power * 0.26;
      const py = y + Math.sin(t / 3700 + i) * 9 + (h / 2 - y) * intro * 0.4 + (target[1] - y) * power * 0.26;
      ctx.fillStyle = i % 6 === 0 ? '#ffc381' : light;
      ctx.globalAlpha = Math.min(1, 0.46 + 0.34 * Math.sin(i + t / 1300) + power * 0.36);
      ctx.beginPath();
      ctx.arc(px, py, r + power, 0, Math.PI * 2);
      ctx.fill();
      if (power > 0.45) {
        ctx.globalAlpha = 0.23;
        ctx.strokeStyle = light;
        ctx.lineWidth = 0.75;
        ctx.beginPath();
        ctx.moveTo(px, py);
        ctx.lineTo(...target);
        ctx.stroke();
      }
    }
  }
  frame = requestAnimationFrame(render);
}
onMounted(() => {
  const box = el.value.parentElement;
  box.addEventListener('pointermove', pointer, { passive: true });
  box.addEventListener('pointerleave', exit);
  observer = new IntersectionObserver(([entry]) => {
    shown = entry.isIntersecting;
    run();
  });
  observer.observe(box);
  resize = new ResizeObserver(run);
  resize.observe(box);
  document.addEventListener('visibilitychange', run);
  media.addEventListener('change', run);
});
watch(() => desk.reduced, run);
onBeforeUnmount(() => {
  shown = false;
  cancelAnimationFrame(frame);
  observer?.disconnect();
  resize?.disconnect();
  document.removeEventListener('visibilitychange', run);
  media.removeEventListener('change', run);
  el.value.parentElement.removeEventListener('pointermove', pointer);
  el.value.parentElement.removeEventListener('pointerleave', exit);
});
</script>
<template><canvas class="starfield" ref="el" aria-hidden="true" /></template>
