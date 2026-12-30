<script setup>
import { computed, ref, watch } from 'vue';
import { money } from './engine.js';
const prop = defineProps({ test: { type: Object, required: true } });
const focus = ref(-1);
const rows = computed(() => prop.test.samples);
const pos = computed(() => (rows.value[focus.value] ? focus.value : rows.value.indexOf(prop.test.peak)));
const selected = computed(() => rows.value[pos.value]);
watch(
  () => [prop.test.limit, prop.test.asOf, rows.value.length],
  () => (focus.value = -1)
);
function x(day) {
  const start = Date.parse(rows.value[0].day);
  const range = Date.parse(rows.value.at(-1).day) - start;
  return range ? (100 * (Date.parse(day) - start)) / range : 50;
}
const frame = computed(() => {
  // Faraway budgets are described in text instead of compressing all of the price variation.
  const { peak, low, limit } = prop.test;
  const pad = Math.max(25, peak.total * 0.01, peak.total - low.total);
  const visible = limit > low.total - pad * 0.8 && limit < peak.total + pad * 0.8;
  const high = Math.max(peak.total, visible ? limit : 0);
  const bottom = Math.min(low.total, visible ? limit : Infinity);
  const span = Math.max(high - bottom, pad * 0.35);
  const step = Math.max(1, Math.pow(10, Math.floor(Math.log10(span))) / 2);
  const max = Math.ceil((high + 0.16 * span) / step) * step;
  const min = Math.max(0, Math.floor((bottom - 0.16 * span) / step) * step);
  return { min, max, visible };
});
const y = (v) => (100 * (frame.value.max - v)) / (frame.value.max - frame.value.min);
const coords = computed(() => rows.value.map((r) => ({ x: x(r.day), y: y(r.total), r })));
const ticks = computed(() => [frame.value.max, (frame.value.max + frame.value.min) / 2, frame.value.min]);
const marker = computed(() => coords.value[pos.value]);
const dates = computed(() => {
  const middle = coords.value.reduce((a, b) => (Math.abs(b.x - 50) < Math.abs(a.x - 50) ? b : a));
  return [coords.value[0], ...(middle.x > 28 && middle.x < 72 ? [middle] : []), coords.value.at(-1)];
});
function point(e) {
  const b = e.currentTarget.getBoundingClientRect();
  const value = (100 * (e.clientX - b.left)) / b.width;
  const points = coords.value;
  focus.value = points.reduce(
    (a, p, i) => (Math.abs(p.x - value) < Math.abs(points[a].x - value) ? i : a),
    0
  );
}
function key(e) {
  const target = {
    ArrowRight: pos.value + 1,
    ArrowUp: pos.value + 1,
    ArrowDown: pos.value - 1,
    ArrowLeft: pos.value - 1,
    Home: 0,
    End: rows.value.length - 1,
    Escape: -1,
  };
  if (!Object.hasOwn(target, e.key)) return;
  e.preventDefault();
  focus.value = e.key === 'Escape' ? -1 : Math.min(rows.value.length - 1, Math.max(0, target[e.key]));
}
</script>
<template>
  <div class="stressPlot">
    <div class="readout">
      <span>{{ selected.day }}<small v-if="selected.day === test.peak.day">高点</small></span>
      <b>{{ money(selected.total) }}</b>
      <span :class="{ over: selected.margin < 0 }"
        >{{ selected.margin < 0 ? '超出 ' : '余下 ' }}{{ money(Math.abs(selected.margin)) }}</span
      >
    </div>
    <div
      class="axis"
      tabindex="0"
      role="slider"
      aria-label="共同报价日，按左右方向键浏览"
      :aria-valuemin="1"
      :aria-valuemax="rows.length"
      :aria-valuenow="pos + 1"
      :aria-valuetext="selected.day + '，合计 ' + money(selected.total)"
      @pointermove="point"
      @pointerdown="point"
      @keydown="key"
      @dblclick="focus = -1"
    >
      <div v-for="v in ticks" class="tick" :style="{ top: y(v) + '%' }">
        <span>{{ money(v) }}</span>
      </div>
      <div v-if="frame.visible" class="limit" :style="{ top: y(test.limit) + '%' }"></div>
      <svg class="plotCanvas" viewBox="0 0 1000 240" preserveAspectRatio="none" aria-hidden="true">
        <template v-for="({ x: a, y: b, r }, i) in coords" :key="r.day">
          <line
            :x1="a * 10"
            :x2="a * 10"
            :y1="b * 2.4"
            :y2="240"
            class="stem"
            :class="{ beyond: r.margin < 0 }"
          />
          <line
            v-if="i > 0"
            :x1="coords[i - 1].x * 10"
            :y1="coords[i - 1].y * 2.4"
            :x2="a * 10"
            :y2="b * 2.4"
            class="trace"
            :class="{
              gap: Date.parse(r.day) - Date.parse(rows[i - 1].day) > 86400000,
              beyond: r.margin < 0 && rows[i - 1].margin < 0,
            }"
          />
        </template>
      </svg>
      <i class="pinLine" :style="{ left: marker.x + '%' }"></i>
      <i
        v-for="(p, i) in coords"
        class="point"
        :key="p.r.day"
        :class="{ marked: pos === i, broken: p.r.margin < 0 }"
        :style="{ left: p.x + '%', top: p.y + '%' }"
      ></i>
      <span class="dates" v-for="dot in dates" :style="{ left: dot.x + '%' }">{{
        dot.r.day.slice(5).replace('-', '/')
      }}</span>
    </div>
    <div class="legend">
      <span><i />配件合计</span><span v-if="test.over"><i class="orange" />超出预算</span>
      <span v-if="frame.visible"><i class="dash" />可用 {{ money(test.limit) }}</span>
      <span v-else
        >可用 {{ money(test.limit) }}，{{ test.limit > test.peak.total ? '高于' : '低于' }}图示区间</span
      >
    </div>
  </div>
</template>
<style scoped>
.readout,
.legend {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 12px 16px;
}
.readout {
  font-size: var(--t-base);
  background: var(--bg);
  border-radius: var(--r-md);
  min-height: 54px;
  padding: 9px 15px;
  color: var(--mute);
}
.readout b {
  font-size: var(--t-lg);
  color: var(--ink);
}
.readout small {
  font-size: var(--t-xs);
  padding: 3px 6px;
  margin-left: 8px;
  background: var(--paper);
  border-radius: var(--r-xs);
  color: var(--accent);
}
.readout span:last-child {
  margin-left: auto;
  color: var(--accent);
  font-weight: 650;
}
.readout span:last-child.over {
  color: var(--warn);
}
.axis {
  position: relative;
  margin: 33px 22px 44px 68px;
  height: clamp(166px, 14vw, 220px);
  cursor: crosshair;
  touch-action: pan-y;
}
.axis:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 7px;
}
.axis > * {
  pointer-events: none;
}
.tick,
.limit,
.pinLine,
.point,
.dates,
.tick span,
.plotCanvas {
  position: absolute;
}
.plotCanvas {
  inset: 0;
  width: 100%;
  height: 100%;
  overflow: visible;
}
.tick,
.limit {
  left: 0;
  right: 0;
  border-top: 1px solid var(--line);
}
.limit {
  color: var(--warn);
  border-top: 1.6px dashed currentColor;
  opacity: 0.85;
}
.tick span,
.dates {
  top: 100%;
  white-space: nowrap;
  font-size: var(--t-sm);
  color: var(--mute);
  transform: translate(-50%, 10px);
}
.tick span {
  right: calc(100% + 13px);
  top: 0;
  transform: translateY(-50%);
}
.plotCanvas line {
  stroke: var(--accent);
  stroke-width: 2.2;
  stroke-linecap: round;
  vector-effect: non-scaling-stroke;
}
.plotCanvas .stem {
  opacity: 0.115;
  stroke-width: 5;
}
.plotCanvas .gap {
  stroke-dasharray: 2 5;
  stroke-width: 1.5;
}
.plotCanvas .beyond {
  stroke: var(--warn);
}
.pinLine {
  top: 0;
  bottom: 0;
  border-left: 1px dotted var(--mute);
}
.point {
  background: var(--accent);
  box-shadow: 0 0 0 1px var(--paper);
  width: 6px;
  height: 6px;
  border-radius: var(--r-full);
  transform: translate(-50%, -50%);
}
.point.broken {
  background: var(--warn);
}
.point.marked {
  width: 12px;
  height: 12px;
  box-shadow:
    0 0 0 2px var(--paper),
    0 0 0 6px color-mix(in srgb, var(--accent) 17%, transparent);
  z-index: 2;
}
.point.marked.broken {
  box-shadow:
    0 0 0 2px var(--paper),
    0 0 0 6px color-mix(in srgb, var(--warn) 18%, transparent);
}
.legend {
  font-size: var(--t-sm);
  color: var(--mute);
  gap: 6px 16px;
}
.legend i {
  display: inline-block;
  background: var(--accent);
  width: 8px;
  height: 8px;
  border-radius: var(--r-full);
  margin-right: 6px;
  vertical-align: 1px;
}
.legend .orange {
  background: var(--warn);
}
.legend .dash {
  height: 0;
  background: transparent;
  width: 18px;
  border-radius: 0;
  border-top: 2px dashed var(--warn);
  vertical-align: 4px;
}
@media (max-width: 520px) {
  .readout {
    font-size: var(--t-sm);
    gap: 3px 8px;
    padding: 8px 10px;
    min-height: 48px;
  }
  .readout small {
    display: none;
  }
  .readout b {
    font-size: var(--t-base);
  }
  .readout span:last-child {
    font-size: var(--t-sm);
  }
  .axis {
    margin: 26px 16px 37px 56px;
  }
  .tick span,
  .dates,
  .legend {
    font-size: var(--t-xs);
  }
  .tick span {
    right: calc(100% + 8px);
  }
  .point:not(.marked) {
    width: 4px;
    height: 4px;
  }
  .plotCanvas .stem {
    stroke-width: 3;
  }
  .plotCanvas .trace {
    stroke-width: 1.6;
  }
}
</style>
