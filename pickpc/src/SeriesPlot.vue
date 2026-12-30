<script setup>
import { computed, ref } from 'vue';
import { names, money } from './engine';
import { lineCode } from '../../frontend/src/chartMath.ts';
const p = defineProps({ sample: Object });
const active = ref(0);
const rows = computed(() =>
  p.sample.maps.map((m, k) => {
    const kind = p.sample.rows[k].cat,
      values = p.sample.days.map((d) => m.get(d));
    return { kind, values, dash: lineCode(kind), pct: values.map((v) => 100 * (v / values[0] - 1)) };
  })
);
const range = computed(() => Math.max(1, ...rows.value.flatMap((r) => r.pct.map(Math.abs))));
const day = computed(() => Math.min(active.value, p.sample.days.length - 1));
const x = (i) =>
  10 +
  (660 * (Date.parse(p.sample.days[i]) - Date.parse(p.sample.days[0]))) /
    (Date.parse(p.sample.days.at(-1)) - Date.parse(p.sample.days[0]));
const y = (n) => 142 - (n * 111) / range.value;
const sorted = computed(() => [...rows.value].sort((a, b) => b.pct.at(-1) - a.pct.at(-1)));
function hover(e) {
  const rect = e.currentTarget.getBoundingClientRect(),
    v = (940 * (e.clientX - rect.x)) / rect.width;
  active.value = p.sample.days.reduce((k, d, j) => (Math.abs(x(j) - v) < Math.abs(x(k) - v) ? j : k), 0);
}
</script>
<template>
  <details class="seriesPlot">
    <summary>哪件涨跌最多？查看各件相对首个共同日的变化</summary>
    <p>{{ sample.days[0] }} 为 0%，仅画共同报价日，缺日以断点区分。拖动查看单日金额。</p>
    <svg
      viewBox="0 0 940 302"
      role="img"
      aria-label="各配件相对首日变化折线图"
      @pointermove="hover"
      @pointerdown="hover"
    >
      <path d="M10 142 H670" stroke="var(--line-strong)" stroke-dasharray="4 5" />
      <line :x1="x(day)" :x2="x(day)" y1="4" y2="287" stroke="var(--mute)" />
      <g v-for="(r, k) in sorted" :key="r.kind" :style="{ color: 'var(--chart-' + r.kind + ',var(--ink))' }">
        <path
          :d="
            r.pct
              .map(
                (v, i) =>
                  (i && Date.parse(sample.days[i]) - Date.parse(sample.days[i - 1]) <= 86400000 ? 'L' : 'M') +
                  x(i) +
                  ' ' +
                  y(v)
              )
              .join(' ')
          "
          fill="none"
          stroke="currentColor"
          :stroke-dasharray="r.dash"
          stroke-width="2"
        />
        <circle :cx="x(day)" :cy="y(r.pct[day])" r="5" fill="currentColor" />
        <path :d="'M670 ' + y(r.pct.at(-1)) + 'L730 ' + (19 + k * 29)" stroke="currentColor" fill="none" />
        <text x="740" :y="25 + k * 29" fill="currentColor">
          {{ names[r.kind] }} {{ r.pct.at(-1).toFixed(1) }}%
        </text>
      </g></svg
    ><input
      type="range"
      aria-label="选择各件对比日期"
      min="0"
      :max="sample.days.length - 1"
      v-model.number="active"
    />
    <b>{{ sample.days[day] }}</b>
    <div class="row">
      <span v-for="r in rows">{{ names[r.kind] }} {{ money(r.values[day] / 100) }}</span>
    </div>
  </details>
</template>
