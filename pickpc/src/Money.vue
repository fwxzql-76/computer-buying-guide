<script setup>
import { ref, watch, onUnmounted } from 'vue';
import { money } from './engine';
const props = defineProps({ value: { type: Number, required: true } });
const shown = ref(props.value),
  delta = ref(0);
let frame, timer;
function clear() {
  cancelAnimationFrame(frame);
  clearTimeout(timer);
}
watch(
  () => props.value,
  (v, old) => {
    clear();
    delta.value = Math.round((v - old) * 100) / 100;
    const from = shown.value;
    if (
      !Number.isFinite(from + v) ||
      document.documentElement.classList.contains('still') ||
      matchMedia('(prefers-reduced-motion: reduce)').matches
    )
      shown.value = v;
    else {
      const start = performance.now();
      const tick = (t) => {
        const p = Math.min(1, Math.max(0, (t - start) / 260));
        shown.value = p === 1 ? v : Math.round(v + (from - v) * (1 - p) ** 3);
        if (p < 1) frame = requestAnimationFrame(tick);
      };
      frame = requestAnimationFrame(tick);
    }
    timer = setTimeout(() => (delta.value = 0), 1000);
  }
);
onUnmounted(clear);
</script>
<template>
  <span
    class="moneyValue"
    :class="{ rise: delta > 0, fall: delta < 0 }"
    :aria-label="money(value)"
    :data-difference="delta ? (delta > 0 ? '+' : '−') + money(Math.abs(delta)) : null"
    >{{ money(shown) }}</span
  >
</template>
