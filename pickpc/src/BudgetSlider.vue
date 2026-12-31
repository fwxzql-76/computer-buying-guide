<script setup>
import { percent } from './input.js';
import { money } from './engine';
const props = defineProps({ min: { type: Number, default: 0 }, label: String });
const budget = defineModel();
function adjust(event) {
  const n = Number(event.target.value);
  budget.value = Math.min(100000, Math.max(props.min, Math.round(n / 100) * 100));
  event.target.value = String(budget.value);
}
function nudge(v) {
  budget.value = Math.min(100000, Math.max(props.min, Math.round((Number(budget.value) + v) * 100) / 100));
}
</script>
<template>
  <input
    type="range"
    :aria-label="label"
    :aria-valuetext="money(budget)"
    :min="min"
    max="100000"
    step="0.01"
    :value="budget"
    @input="adjust"
    @keydown.right.prevent="nudge(100)"
    @keydown.up.prevent="nudge(100)"
    @keydown.left.prevent="nudge(-100)"
    @keydown.down.prevent="nudge(-100)"
    :style="{ '--fill': percent(budget, min, 100000) }"
  />
</template>
