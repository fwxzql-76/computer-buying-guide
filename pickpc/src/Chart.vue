<script setup>
import { ref, computed } from 'vue';
import { money, round } from './engine';
const p = defineProps({
  points: Array,
  markers: Array,
  selected: Number,
  other: Array,
  mini: Boolean,
  curve: Boolean,
  unit: { default: '元' },
});
const emit = defineEmits(['select']);
const w = 680,
  h = 238,
  z = computed(() => (p.mini ? 0 : 53)),
  t = computed(() => (p.mini ? 5 : 20)),
  b = computed(() => (p.mini ? 233 : 201));
const n = (x) => (typeof x === 'number' ? x : Date.parse(x));
const all = computed(() => [...p.points, ...(p.other || [])]),
  min = computed(() => Math.min(...all.value.map((x) => x[1]))),
  max = computed(() => Math.max(...all.value.map((x) => x[1]))),
  gap = computed(() => Math.max(1, (max.value - min.value) * 0.15, max.value * 0.003)),
  low = computed(() => min.value - gap.value),
  high = computed(() => max.value + gap.value);
const start = computed(() => Math.min(...all.value.map((x) => n(x[0])))),
  end = computed(() => Math.max(...all.value.map((x) => n(x[0]))));
function pos(row) {
  return [
    z.value + ((n(row[0]) - start.value) / (end.value - start.value || 1)) * (w - z.value - 16),
    b.value - ((row[1] - low.value) / (high.value - low.value)) * (b.value - t.value),
  ];
}
const xLabels = computed(() => {
  const a = p.points;
  if (!a?.length) return [];
  const middle = a.reduce(
    (best, v, i) => (Math.abs(pos(v)[0] - 352) < Math.abs(pos(a[best])[0] - 352) ? i : best),
    0
  );
  return [...new Set([0, ...(Math.abs(pos(a[middle])[0] - 352) < 134 ? [middle] : []), a.length - 1])];
});
function path(rows) {
  return rows.map((v, i) => (i ? 'L' : 'M') + pos(v).join(',')).join(' ');
}
const hover = ref(-1);
const mark = computed(
  () => p.points[hover.value] || p.points.find((x) => x[0] === p.selected) || p.points.at(-1)
);
function onKey(e) {
  const current = p.points.indexOf(mark.value);
  const keys = { Home: 0, End: p.points.length - 1, ArrowLeft: current - 1, ArrowRight: current + 1 };
  if (Object.hasOwn(keys, e.key)) {
    e.preventDefault();
    hover.value = Math.max(0, Math.min(p.points.length - 1, keys[e.key]));
  } else if (e.key === 'Enter' || e.key === ' ') {
    e.preventDefault();
    emit('select', mark.value);
  } else if (e.key === 'Escape') hover.value = -1;
}
function track(e) {
  const r = e.currentTarget.getBoundingClientRect(),
    at = ((e.clientX - r.left) / r.width) * w;
  let best = 1e9;
  p.points.forEach((v, i) => {
    let d = Math.abs(pos(v)[0] - at);
    if (d < best) {
      best = d;
      hover.value = i;
    }
  });
}
</script>
<template>
  <div
    v-if="points?.length >= 2"
    :class="['graph', { mini }]"
    :tabindex="mini ? undefined : 0"
    :role="mini ? undefined : 'slider'"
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
    @pointerleave="hover = -1"
    @click="
      track($event);
      emit('select', mark);
    "
  >
    <svg :viewBox="'0 0 ' + w + ' ' + h" preserveAspectRatio="none">
      <g v-if="!mini">
        <g v-for="i in [0, 1, 2, 3]" :key="i">
          <path
            :d="'M53 ' + (20 + i * 60) + 'H664'"
            stroke="currentColor"
            opacity=".13"
            stroke-dasharray="4 4"
          />
          <text x="0" :y="25 + i * 60">{{ round(high - (i * (high - low)) / 3) }}</text>
        </g>
        <text
          v-for="i in xLabels"
          :key="i"
          :x="pos(points[i])[0]"
          :text-anchor="i === 0 ? 'start' : i === points.length - 1 ? 'end' : 'middle'"
          y="231"
        >
          {{ typeof points[i][0] === 'string' ? points[i][0].slice(5) : money(points[i][0]) }}
        </text>
      </g>
      <path
        :d="
          path(points) + ' L ' + pos(points.at(-1))[0] + ' ' + b + ' L ' + pos(points[0])[0] + ' ' + b + ' Z'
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
        stroke="#d38a57"
        fill="none"
        stroke-width="2.5"
        vector-effect="non-scaling-stroke"
      />
      <g v-if="!mini">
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
          :fill="['#78948a', '#237a59', '#c56b39'][i]"
        />
        <line
          :x1="pos(mark)[0]"
          :x2="pos(mark)[0]"
          y1="15"
          y2="201"
          stroke="currentColor"
          stroke-dasharray="3 3"
        />
        <circle
          :cx="pos(mark)[0]"
          :cy="pos(mark)[1]"
          r="5"
          fill="currentColor"
          stroke="white"
          stroke-width="2"
        />
      </g>
    </svg>
    <div
      v-if="!mini"
      class="graphlabel"
      :style="{ left: Math.max(19, Math.min(79, (pos(mark)[0] / w) * 100)) + '%' }"
    >
      {{ curve ? money(mark[0]) : mark[0] }}　{{ unit === '元' ? money(mark[1]) : mark[1] + unit
      }}<template v-if="other?.some((t) => t[0] === mark[0])">
        / {{ money(other.find((t) => t[0] === mark[0])[1]) }}</template
      >
    </div>
  </div>
  <div v-else class="emptyLine">{{ points?.length === 1 ? '仅一个报价日' : '暂无连续记录' }}</div>
</template>
