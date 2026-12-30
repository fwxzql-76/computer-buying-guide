<script setup>
import { computed, ref, onUnmounted, watch } from 'vue';
import { api, s, go, data } from './state';
import { names, money } from './engine';
import { feed, clockLabel } from './priceSync';
const p = defineProps({ lines: Array });
const rows = ref([]),
  running = ref(false),
  count = ref(0);
const online = computed(() => !feed.value.offline && !data.value?.liveDisabled);
const targets = computed(() => p.lines.filter((r) => !r.held));
const signature = computed(() => JSON.stringify([data.value?.updated, targets.value.map((r) => r.id)]));
let version = 0;
function stop() {
  version++;
  running.value = false;
}
onUnmounted(stop);
watch(signature, () => {
  stop();
  rows.value = [];
  count.value = 0;
});
const covered = computed(() => rows.value.filter((x) => x.list?.length).length);
async function check() {
  if (running.value || !online.value) return;
  const n = ++version;
  const fresh = rows.value.length > 0;
  running.value = true;
  count.value = 0;
  rows.value = targets.value.map((r) => ({ item: r.x, id: r.id, pending: true }));
  for (const row of rows.value) {
    if (n !== version) return;
    try {
      const d = await api('live-prices', {
        id: row.id,
        cat: row.item.cat,
        source: 'compare',
        refresh: fresh,
      });
      if (n !== version) return;
      const list = [];
      for (const provider of ['jd', 'supplier']) {
        const group = d[provider];
        if (group.stale || group.error) {
          row.error = true;
          continue;
        }
        for (const item of group.items) {
          if (item.candidate === row.id && item.price)
            list.push({
              ...item,
              channel: provider === 'jd' ? '京东' : '金英',
              checked: clockLabel(group.checkedAt),
            });
        }
      }
      row.list = list;
    } catch {
      row.error = true;
    }
    if (n !== version) return;
    row.pending = false;
    count.value++;
  }
  running.value = false;
}
function inspect(item) {
  s.sandbox = false;
  s.radarId = item.id;
  go('radar');
}
</script>
<template>
  <div v-if="online && targets.length" class="onlineBill">
    <div class="row">
      <button class="soft" @click="running ? stop() : check()">
        <RefreshCw :class="{ spin: running }" />{{
          running ? '停止核对' : rows.length ? '重新查整单' : '联网查整单'
        }}
      </button>
      <small role="status">{{
        rows.length
          ? '已查 ' + count + ' / ' + rows.length + ' 件，找到 ' + covered + ' 件候选'
          : '对照京东与金英科技，保留当前清单价格'
      }}</small>
    </div>
    <template v-if="rows.length">
      <p class="fine">下列均为单件标价，需复核版本、库存及购买条件。不把不同来源的价格拼成整机总价。</p>
      <div v-for="row in rows" :key="row.id" class="onlineLine">
        <button class="text" @click="inspect(row.item)">{{ names[row.item.cat] }}<ChevronRight /></button>
        <div>
          <a
            v-for="quote in row.list"
            :key="quote.link"
            target="_blank"
            rel="noreferrer"
            :href="quote.link"
            :title="quote.title"
          >
            {{ quote.channel }} {{ quote.pack || '' }} {{ money(quote.price)
            }}{{ quote.lot > 1 ? '（起订 ' + quote.lot + ' 件）' : '' }} {{ quote.stock || '' }} ↗
            <small>{{ quote.updated ? quote.updated + ' 更新 · ' : '' }}{{ quote.checked }} 读取</small></a
          >
          <small v-if="row.pending">{{ running ? '等待核对' : '已停止' }}</small><small
            v-else-if="!row.list?.length"
            >{{ row.error ? '部分来源未连通，暂无候选' : '没有确认同型号的报价' }}</small
          >
          <small v-else-if="row.error">部分来源未连通</small>
        </div>
      </div>
    </template>
  </div>
</template>
<style scoped>
.onlineBill {
  margin: 12px 0;
  border-bottom: 1px solid var(--line);
  padding: 0 0 12px;
}
.onlineLine {
  display: grid;
  grid-template-columns: 108px 1fr;
  align-items: baseline;
  padding: 9px 0;
  border-top: 1px solid var(--line);
}
.onlineLine button {
  justify-content: start;
}
.onlineLine a {
  display: block;
  color: var(--accent);
  font-weight: 600;
}
.onlineLine small {
  font-weight: 400;
  color: var(--mute);
}
.onlineLine a:hover {
  text-decoration: underline;
}
.onlineBill p {
  margin: 10px 0;
}
@media (max-width: 550px) {
  .onlineLine {
    grid-template-columns: 84px 1fr;
  }
  .onlineLine small {
    display: block;
  }
}
</style>
