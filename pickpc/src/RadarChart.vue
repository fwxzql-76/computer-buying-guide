<script setup>
import { onMounted, onBeforeUnmount, watch, ref } from 'vue';
import { createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { Chart } from '../../frontend/src/Chart.tsx';
const props = defineProps({ series: Array, future: Array });
const mount = ref(null);
let chart;
function render() {
  if (!chart) return;
  const history = props.series.map(([date, price]) => ({ date, price }));
  chart.render(
    createElement(Chart, {
      key: history[0].date + history.length + (props.future?.length || 0),
      history,
      forecast: props.future || [],
    })
  );
}
onMounted(() => {
  chart = createRoot(mount.value);
  render();
});
watch(() => [props.series, props.future], render);
onBeforeUnmount(() => chart?.unmount());
</script>
<template><div class="radarGraph" ref="mount"></div></template>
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
  font: 12px Arial;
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
  border-radius: 50%;
  background: var(--blue);
  border: 2px solid white;
  box-shadow: 0 0 0 4px #40907827;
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
  border-radius: 7px;
  white-space: nowrap;
  background: var(--ink);
  color: var(--paper);
  padding: 8px 12px;
  font-size: 13px;
}
@media (max-width: 650px) {
  .radarGraph {
    padding-left: 46px;
  }
  .radarGraph .plot {
    height: 160px;
  }
  .radarGraph .date-label:nth-of-type(even) {
    display: none;
  }
}
</style>
