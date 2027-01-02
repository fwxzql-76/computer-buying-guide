<script setup>
import { computed, ref } from 'vue';
import { MAX_BUDGET, rangeFor } from './budget';
import { percent } from './input.js';
import { money } from './engine';
const props = defineProps({ min: { type: Number, default: 0 }, label: String });
const budget = defineModel();
const span = ref(25000);
const end = computed(() => Math.max(span.value, rangeFor(+budget.value)));
function adjust(event) {
  const n = Number(event.target.value);
  span.value = end.value;
  budget.value = Math.min(MAX_BUDGET, Math.max(props.min, Math.round(n / 100) * 100));
  event.target.value = String(budget.value);
}
function nudge(v) {
  budget.value = Math.min(
    MAX_BUDGET,
    Math.max(props.min, Math.round((Number(budget.value) + v) * 100) / 100)
  );
}
</script>
<template>
  <input
    type="range"
    :aria-label="label"
    :aria-valuetext="money(budget)"
    :min="min"
    :max="end"
    step="0.01"
    :value="budget"
    @input="adjust"
    @keydown.right.prevent="nudge(100)"
    @keydown.up.prevent="nudge(100)"
    @keydown.left.prevent="nudge(-100)"
    @keydown.down.prevent="nudge(-100)"
    :style="{ '--fill': percent(budget, min, end) }"
  />
  <div class="budgetRange">
    <span>{{ money(min) }}</span>
    <button type="button" @click="span = end === MAX_BUDGET ? 25000 : MAX_BUDGET" :disabled="budget > 100000">
      {{ end === MAX_BUDGET ? '常用范围' : '扩至 50 万' }}
    </button>
    <span>{{ money(end) }}</span>
  </div>
</template>
<style scoped>
.budgetRange {
  display: flex;
  align-items: center;
  justify-content: space-between;
  color: var(--ink-2);
  font-size: var(--t-sm);
  gap: 6px;
}
.budgetRange button {
  color: var(--signal);
  padding: 3px 8px;
  font-size: inherit;
  line-height: 1.4;
  background: transparent;
  border: 0;
}
.budgetRange button:disabled {
  visibility: hidden;
}
</style>
