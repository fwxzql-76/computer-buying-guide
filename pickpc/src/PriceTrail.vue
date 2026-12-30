<script setup>
import { computed } from 'vue';
import { history, data } from './state.js';
const p = defineProps({ item: Object });
const path = computed(() => {
  const series = history[p.item.id] || [],
    day = 86400000,
    end = Date.parse(data.value.date);
  const rows = series.filter(([d]) => end - Date.parse(d) < day * 30 && Date.parse(d) <= end);
  const prices = rows.map((x) => x[1]),
    min = Math.min(...prices),
    max = Math.max(...prices);
  const points = rows.map(([d, v]) => [
    2 + 88 * (1 - (end - Date.parse(d)) / (29 * day)),
    max === min ? 12 : 21 - (18 * (v - min)) / (max - min),
  ]);
  const changes = p.item.dated;
  return {
    points,
    count: series.length,
    last: series.at(-1)?.[0],
    pct: changes ? (100 * changes.delta) / changes.price : null,
  };
});
</script>
<template>
  <span class="trail" :title="'近30日实际观测点，缺日不连线。涨跌对比前一有价日。'">
    <svg v-if="path.points.length" viewBox="0 0 94 24" aria-hidden="true">
      <template v-for="([x, y], j) in path.points">
        <line
          v-if="j && x - path.points[j - 1][0] < 3.1"
          :x1="path.points[j - 1][0]"
          :y1="path.points[j - 1][1]"
          :x2="x"
          :y2="y"
          stroke="currentColor"
          stroke-width="1.6"
        />
        <circle :cx="x" :cy="y" r="1.5" fill="currentColor" stroke="none" />
      </template>
    </svg>
    <b :class="{ rise: path.pct > 0, fall: path.pct < 0 }">{{
      path.pct == null ? '无可比价' : (path.pct > 0 ? '+' : '') + path.pct.toFixed(1) + '%'
    }}</b>
    <small>{{ path.last?.slice(5) || '暂无' }} · 共 {{ path.count }} 天</small></span
  >
</template>
