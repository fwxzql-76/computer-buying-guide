<script setup>
import { ref, computed, watch, onBeforeUnmount } from 'vue';
import { priceScale } from '../../frontend/src/chartMath.ts';
import { money, round } from './engine';
const p = defineProps({
  points: Array,
  markers: Array,
  selected: [Number, String],
  other: Array,
  mini: Boolean,
  curve: Boolean,
  unit: { default: '元' },
});
const emit = defineEmits(['select']);
const canvas = ref(null),
  label = ref(null),
  w = ref(680),
  h = ref(238),
  labelWidth = ref(140);
const small = computed(() => w.value < 420);
const n = (x) => (typeof x === 'number' ? x : Date.parse(x));
const all = computed(() => [...(p.points || []), ...(p.other || [])]);
const axis = computed(() => priceScale(all.value.length ? all.value.map((point) => point[1]) : [0]));
const low = computed(() => axis.value.bottom),
  high = computed(() => low.value + axis.value.step * 4);
const start = computed(() => Math.min(...all.value.map((x) => n(x[0])))),
  end = computed(() => Math.max(...all.value.map((x) => n(x[0]))));
// Measure the actual rendered plot. A fixed SVG width squeezes both digits and data points on phones.
const z = computed(() =>
  p.mini ? 0 : Math.min(77, Math.max(42, String(Math.round(high.value)).length * 7.5 + 19))
);
const t = computed(() => (p.mini ? 5 : 16)),
  b = computed(() => (p.mini ? h.value - 5 : h.value - 35));
let observer;
if (!p.mini) {
  watch(
    [canvas, label],
    ([svg, text]) => {
      observer?.disconnect();
      if (!svg || !text) return;
      function measure() {
        if (svg.clientWidth > 0) w.value = Math.max(152, svg.clientWidth);
        if (svg.clientHeight > 0) h.value = Math.max(115, svg.clientHeight);
        labelWidth.value = text.offsetWidth || 140;
      }
      observer = new ResizeObserver(measure);
      observer.observe(svg);
      observer.observe(text);
      measure();
    },
    { flush: 'post' }
  );
  onBeforeUnmount(() => observer?.disconnect());
}
const tickY = (i) => t.value + ((b.value - t.value) * i) / 4;
function pos(row) {
  return [
    z.value + ((n(row[0]) - start.value) / (end.value - start.value || 1)) * (w.value - z.value - 12),
    b.value - ((row[1] - low.value) / (high.value - low.value)) * (b.value - t.value),
  ];
}
const xLabels = computed(() => {
  const a = p.points;
  if (!a?.length) return [];
  const startX = pos(a[0])[0],
    endX = pos(a.at(-1))[0];
  const center = (startX + endX) / 2;
  const middle = a.reduce(
    (best, v, i) => (Math.abs(pos(v)[0] - center) < Math.abs(pos(a[best])[0] - center) ? i : best),
    0
  );
  const spacing = p.curve ? 90 : 60;
  const midX = pos(a[middle])[0];
  const canLabel = midX >= startX + spacing && midX <= endX - spacing;
  return [...new Set([0, ...(canLabel ? [middle] : []), a.length - 1])];
});
const disconnected = (before, after) =>
  !p.curve && !p.mini && typeof before[0] === 'string' && n(after[0]) - n(before[0]) > 86400000;
function path(rows, continuous = false) {
  return rows
    .map((row, i) => (!i || (!continuous && disconnected(rows[i - 1], row)) ? 'M' : 'L') + pos(row).join(','))
    .join(' ');
}
function gaps(rows) {
  return rows
    .map((row, i) =>
      i && disconnected(rows[i - 1], row) ? 'M' + pos(rows[i - 1]).join(',') + 'L' + pos(row).join(',') : ''
    )
    .join(' ');
}
const hover = ref(-1);
const mark = computed(
  () => p.points?.[hover.value] || p.points?.find((x) => x[0] === p.selected) || p.points?.at(-1)
);
const tipX = computed(() => {
  if (!mark.value) return 0;
  const half = Math.min(w.value / 2, labelWidth.value / 2);
  return Math.min(w.value - half, Math.max(half, pos(mark.value)[0]));
});
watch(
  () => p.selected,
  () => (hover.value = -1)
);
function onKey(e) {
  const current = p.points.indexOf(mark.value);
  const keys = {
    Home: 0,
    End: p.points.length - 1,
    ArrowLeft: current - 1,
    ArrowRight: current + 1,
    ArrowDown: current - 1,
    ArrowUp: current + 1,
  };
  if (Object.hasOwn(keys, e.key)) {
    e.preventDefault();
    hover.value = Math.max(0, Math.min(p.points.length - 1, keys[e.key]));
  } else if (e.key === 'Enter' || e.key === ' ') {
    e.preventDefault();
    emit('select', mark.value);
  } else if (e.key === 'Escape') hover.value = -1;
}
function track(e) {
  if (p.mini) return;
  const r = e.currentTarget.getBoundingClientRect();
  const at = ((e.clientX - r.left) / r.width) * w.value;
  let best = Infinity,
    index = 0;
  p.points.forEach((v, i) => {
    const d = Math.abs(pos(v)[0] - at);
    if (d < best) {
      best = d;
      index = i;
    }
  });
  hover.value = index;
}
</script>
<template>
  <div
    v-if="points?.length >= 2"
    :class="['graph', { mini, smallPlot: small }]"
    :tabindex="mini ? undefined : 0"
    :role="mini ? undefined : 'slider'"
    :aria-hidden="mini || undefined"
    :aria-label="
      mini ? undefined : curve ? '预算收益曲线，按方向键浏览，回车选定' : '历史报价曲线，按方向键浏览'
    "
    :aria-valuemin="mini ? undefined : 1"
    :aria-valuenow="mini ? undefined : points.indexOf(mark) + 1"
    :aria-valuemax="mini ? undefined : points.length"
    :aria-valuetext="mini ? undefined : mark[0] + ' ' + mark[1] + unit"
    @keydown="onKey"
    @blur="hover = -1"
    @pointermove="track"
    @pointerdown="track"
    @pointerleave="
      (e) => {
        if (e.pointerType === 'mouse') hover = -1;
      }
    "
    @click="
      track($event);
      emit('select', mark);
    "
  >
    <svg ref="canvas" aria-hidden="true" :viewBox="'0 0 ' + w + ' ' + h" preserveAspectRatio="none">
      <g v-if="!mini">
        <circle
          v-if="!curve && points.length"
          class="signalRing"
          :cx="pos(points.at(-1))[0]"
          :cy="pos(points.at(-1))[1]"
          r="7"
          fill="none"
          stroke="currentColor"
          aria-hidden="true"
        />
        <g v-for="i in [0, 1, 2, 3, 4]" :key="i">
          <path
            :d="'M' + z + ' ' + tickY(i) + 'H' + (w - 12)"
            stroke="currentColor"
            opacity=".13"
            stroke-dasharray="4 4"
          />
          <text x="0" :y="tickY(i) + 4.5">{{ round(high - (i * (high - low)) / 4) }}</text>
        </g>
        <text
          v-for="i in xLabels"
          :key="i"
          :x="pos(points[i])[0]"
          :text-anchor="i === 0 ? 'start' : i === points.length - 1 ? 'end' : 'middle'"
          :y="h - 6"
        >
          {{ typeof points[i][0] === 'string' ? points[i][0].slice(5) : money(points[i][0]) }}
        </text>
      </g>
      <path
        :d="
          path(points, true) +
          ' L ' +
          pos(points.at(-1))[0] +
          ' ' +
          b +
          ' L ' +
          pos(points[0])[0] +
          ' ' +
          b +
          ' Z'
        "
        fill="currentColor"
        opacity=".08"
      />
      <path
        :d="path(points)"
        fill="none"
        stroke="currentColor"
        stroke-linejoin="round"
        :stroke-width="mini ? 2 : 2.5"
        vector-effect="non-scaling-stroke"
      />
      <path
        v-if="other?.length"
        :d="path(other)"
        fill="none"
        stroke="var(--warn)"
        stroke-width="2.5"
        vector-effect="non-scaling-stroke"
      />
      <g v-if="!mini">
        <circle
          v-if="!curve && points.length"
          class="signalRing"
          :cx="pos(points.at(-1))[0]"
          :cy="pos(points.at(-1))[1]"
          r="7"
          fill="none"
          stroke="currentColor"
          aria-hidden="true"
        />
        <path :d="gaps(points)" stroke="currentColor" stroke-width="1.5" stroke-dasharray="3 5" fill="none" />
        <path
          v-if="other?.length"
          :d="gaps(other)"
          stroke="var(--warn)"
          stroke-width="1.5"
          stroke-dasharray="3 5"
          fill="none"
        />
        <circle
          v-for="a in points"
          :cx="pos(a)[0]"
          :cy="pos(a)[1]"
          :r="points.length > 65 ? 1 : 2.5"
          fill="currentColor"
        />
        <circle
          v-for="(m, i) in markers"
          :key="m.cost"
          :cx="pos([m.cost, m.u])[0]"
          :cy="pos([m.cost, m.u])[1]"
          r="6.5"
          stroke="var(--paper)"
          stroke-width="2"
          :fill="['var(--mute)', 'var(--signal)', 'var(--warn)'][i]"
        />
        <line
          :x1="pos(mark)[0]"
          :x2="pos(mark)[0]"
          :y1="t"
          :y2="b"
          stroke="currentColor"
          stroke-dasharray="3 3"
        />
        <circle
          :cx="pos(mark)[0]"
          :cy="pos(mark)[1]"
          r="5"
          fill="currentColor"
          stroke="var(--paper)"
          stroke-width="2"
        />
      </g>
    </svg>
    <div v-if="!mini" class="graphlabel" ref="label" :style="{ left: tipX + 'px' }">
      {{ curve ? money(mark[0]) : mark[0] }}　{{ unit === '元' ? money(mark[1]) : mark[1] + unit
      }}<template v-if="other?.some((t) => t[0] === mark[0])">
        / {{ money(other.find((t) => t[0] === mark[0])[1]) }}</template
      >
    </div>
  </div>
  <div v-else class="emptyLine">{{ points?.length === 1 ? '仅一个报价日' : '暂无连续记录' }}</div>
</template>
<style scoped>
.graph:not(.mini) {
  touch-action: pan-y;
  padding-top: 38px;
}
.graph .graphlabel {
  top: 0;
  width: max-content;
  max-width: 100%;
  pointer-events: none;
}
.graph.smallPlot text {
  font-size: var(--t-sm);
  fill: var(--ink);
}
.graph.smallPlot .graphlabel {
  font-size: var(--t-sm);
  white-space: normal;
  line-height: 1.4;
}
@media (max-width: 420px) {
  .graph:not(.mini) {
    padding-top: 32px;
  }
}
</style>
