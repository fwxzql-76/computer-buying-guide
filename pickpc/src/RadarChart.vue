<script setup>
import { computed, ref, useId } from 'vue';
import { pricePlot, pathThrough } from '../../frontend/src/chartMath.ts';
import { money } from './engine';
const props = defineProps({ series: Array, future: Array });
const hover = ref(null);
const fill = 'fill-' + useId();
const m = computed(() =>
  pricePlot(
    props.series.map(([date, price]) => ({ date, price })),
    props.future || []
  )
);
const cursor = computed(() => Math.max(0, Math.min(m.value.points.length - 1, hover.value ?? m.value.today)));
const active = computed(() => m.value.all[cursor.value]);
const point = computed(() => m.value.points[cursor.value]);
function pointer(e) {
  const r = e.currentTarget.getBoundingClientRect();
  hover.value = m.value.nearest((e.clientX - r.left) / r.width);
}
function key(e) {
  const target = {
    ArrowDown: cursor.value - 1,
    ArrowUp: cursor.value + 1,
    ArrowLeft: cursor.value - 1,
    ArrowRight: cursor.value + 1,
    Home: 0,
    End: m.value.points.length - 1,
  };
  if (e.key === 'Escape') hover.value = null;
  else if (Object.hasOwn(target, e.key)) {
    e.preventDefault();
    hover.value = Math.min(m.value.points.length - 1, Math.max(0, target[e.key]));
  }
}
</script>
<template>
  <div class="radarGraph">
    <div
      class="plot"
      role="slider"
      tabindex="0"
      aria-label="逐个查看价格，左右方向键切换"
      :aria-valuemin="1"
      :aria-valuemax="m.all.length"
      :aria-valuenow="cursor + 1"
      :aria-valuetext="active.date + ' ' + money(active.price) + (cursor > m.today ? ' 模拟外推' : '')"
      @pointermove="pointer"
      @pointerdown="pointer"
      @pointerleave="
        (e) => {
          if (e.pointerType === 'mouse') hover = null;
        }
      "
      @blur="hover = null"
      @keydown="key"
    >
      <div class="gridline" v-for="i in [0, 1, 2, 3, 4]" :style="{ top: i * 25 + '%' }">
        <span>{{ (m.bottom + (4 - i) * m.step).toLocaleString('zh-CN') }}</span>
      </div>
      <svg viewBox="0 0 1000 200" preserveAspectRatio="none" aria-hidden="true">
        <defs>
          <linearGradient :id="fill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="var(--accent)" stop-opacity=".21" />
            <stop offset="100%" stop-color="var(--accent)" stop-opacity=".015" />
          </linearGradient>
        </defs>
        <path :d="m.line + ' L ' + m.endX + ' 200 L0 200 Z'" :fill="'url(#' + fill + ')'" />
        <path
          v-if="m.gapLine"
          :d="m.gapLine"
          stroke="var(--accent)"
          stroke-dasharray="3 5"
          stroke-width="1.7"
          fill="none"
          vector-effect="non-scaling-stroke"
        />
        <path
          :d="m.observed"
          fill="none"
          stroke="var(--accent)"
          stroke-width="2.5"
          vector-effect="non-scaling-stroke"
        />
        <path
          v-if="future.length"
          :d="pathThrough(m.points.slice(m.today))"
          fill="none"
          stroke="var(--warn)"
          stroke-width="2.5"
          stroke-dasharray="5 5"
          vector-effect="non-scaling-stroke"
        />
      </svg>
      <div v-if="hover != null" class="hGuide" :style="{ top: point[1] / 2 + '%' }" />
      <div v-if="hover != null" class="cursor" :style="{ left: point[0] / 10 + '%' }">
        <div
          class="tooltip"
          :style="{ top: point[1] > 95 ? '5%' : '61%', right: point[0] > 510 ? '8px' : 'auto' }"
        >
          {{ active.date.slice(5) }} {{ cursor > m.today ? '模拟' : '' }} <b>{{ money(active.price) }}</b>
        </div>
      </div>
      <div
        class="price-point"
        :style="{
          left: point[0] / 10 + '%',
          top: point[1] / 2 + '%',
          background: cursor > m.today ? 'var(--warn)' : 'var(--accent)',
        }"
      ></div>
      <span
        class="date-label"
        v-for="i in m.labels"
        :style="{
          left: m.points[i][0] / 10 + '%',
          transform: i === 0 ? 'none' : i === m.all.length - 1 ? 'translateX(-100%)' : '',
        }"
        >{{ m.all[i].date.slice(5).replace('-', '/') }}</span
      >
    </div>
  </div>
</template>
<style>
.radarGraph {
  --blue: var(--accent);
  padding: 22px 12px 38px 66px;
}
.radarGraph .plot {
  position: relative;
  height: 214px;
  cursor: crosshair;
  touch-action: pan-y;
  color: var(--mute);
  font: var(--t-sm) Arial;
}
.radarGraph .plot > * {
  pointer-events: none;
  position: absolute;
}
.radarGraph .plot svg {
  inset: 0;
  height: 100%;
  width: 100%;
  overflow: visible;
}
.radarGraph .gridline {
  width: 100%;
  border-top: 1px dashed var(--line);
}
.radarGraph .gridline span {
  position: absolute;
  right: calc(100% + 12px);
  transform: translateY(-50%);
}
.radarGraph .price-point {
  width: 11px;
  height: 11px;
  border-radius: var(--r-full);
  background: var(--blue);
  border: 2px solid white;
  box-shadow: 0 0 0 4px var(--shade);
  transform: translate(-50%, -50%);
}
.radarGraph .date-label {
  transform: translateX(-50%);
  top: calc(100% + 14px);
}
.radarGraph .cursor {
  inset-block: 0;
  z-index: 1;
  border-left: 1px dashed var(--accent);
}
.radarGraph .tooltip {
  position: absolute;
  margin-left: 10px;
  border-radius: var(--r-sm);
  white-space: nowrap;
  background: var(--ink);
  color: var(--paper);
  padding: 8px 12px;
  font-size: var(--t-sm);
}
@media (max-width: 650px) {
  .radarGraph {
    padding-left: 46px;
  }
  .radarGraph .plot {
    height: 160px;
  }
  .radarGraph .date-label:nth-of-type(even):not(:last-child) {
    display: none;
  }
}
</style>
