<script setup>
import { computed, ref, onUnmounted, watch } from 'vue';
import { api, s, go, data } from './state';
import { quoteRows, providers } from './priceSources';
import { names, money } from './engine';
import { feed, clockLabel } from './priceSync';
const p = defineProps({ lines: Array });
const rows = ref([]),
  running = ref(false),
  count = ref(0);
const online = computed(() => !feed.value.offline && !data.value?.liveDisabled);
const targets = computed(() => p.lines.filter((r) => !r.held && !r.x?.specOnly));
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
const verified = computed(() => rows.value.filter((x) => x.channel?.price).length);
const merchant = computed(
  () =>
    rows.value.filter((x) => x.list?.some((v) => ['jd', 'east', 'supplier', 'store'].includes(v.sourceKey)))
      .length
);
const covered = computed(() => rows.value.filter((x) => x.list?.some((v) => !v.family)).length);
async function check() {
  if (running.value || !online.value) return;
  const n = ++version;
  const fresh = rows.value.length > 0;
  running.value = true;
  count.value = 0;
  rows.value = targets.value.map((r) => ({ item: r.x, id: r.id, pending: true }));
  let next = 0;
  async function worker() {
    while (n === version && next < rows.value.length) {
      const row = rows.value[next++];
      try {
        const d = await api('live-prices', {
          id: row.id,
          cat: row.item.cat,
          source: 'compare',
          refresh: fresh,
        });
        if (n !== version) return;
        if (d.id !== row.id) throw new Error('型号已切换');
        row.error = Object.keys(providers).some((k) => d[k]?.error || d[k]?.partial);
        row.aged = Object.keys(providers)
          .filter((k) => d[k]?.stale && !d[k]?.error)
          .map((k) => providers[k]);
        row.channel = d.channel?.checkedAt && !d.channel.stale && !d.channel.error ? d.channel : null;
        row.list = quoteRows(d, row.id)
          .filter((x) => !x.stale && x.price)
          .filter((x, i, a) => a.findIndex((z) => z.provider === x.provider) === i);
      } catch {
        if (n === version) row.error = true;
      }
      if (n !== version) return;
      row.pending = false;
      count.value++;
    }
  }
  await Promise.all([worker(), worker()]);
  if (n !== version) return;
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
          ? '已查 ' +
            count +
            ' / ' +
            rows.length +
            ' 件 · 渠道核实 ' +
            verified +
            ' 件 · 外部候选 ' +
            covered +
            ' 件'
          : '逐件复核渠道和外部标价，不改动清单'
      }}</small>
    </div>
    <template v-if="rows.length">
      <p v-if="!running" class="fine">
        外部同型号候选中，{{ merchant }} 件有零售或供货标价，{{ covered - merchant }}
        件仅有媒体或促销参考。系列价不计入。
      </p>
      <p class="fine">每个来源列一条单价，点品类看全部报价，点金额回原页。</p>
      <div v-for="row in rows" :key="row.id" class="onlineLine">
        <button class="text" @click="inspect(row.item)">{{ names[row.item.cat] }}<ChevronRight /></button>
        <div>
          <a
            v-if="row.channel?.price"
            class="baseQuote"
            :href="row.channel.link"
            :title="row.channel.title"
            target="_blank"
            rel="noreferrer"
          >
            电脑报价网 {{ money(row.channel.price) }} ↗
            <small
              >未税 · {{ row.channel.updated }} 更新 · {{ clockLabel(row.channel.checkedAt) }} 核对</small
            ></a
          >
          <small v-else-if="!row.pending">{{ row.channel?.stock || '未核实渠道价' }}</small>
          <a
            v-for="quote in row.list"
            :key="quote.link + (quote.seller || '')"
            target="_blank"
            rel="noreferrer"
            :href="quote.sourceKey === 'east' ? quote.source : quote.link"
            :title="quote.title"
          >
            {{ quote.provider }} {{ quote.pack || '' }} {{ money(quote.price)
            }}{{ quote.lot > 1 ? '（起订 ' + quote.lot + ' 件）' : '' }} {{ quote.stock || '' }} ↗
            <small
              >{{ quote.updated ? quote.updated + ' 更新 · ' : '' }}{{ clockLabel(quote.observed) }} 读取
              {{ quote.note }}</small
            >
          </a>
          <small v-if="row.pending">{{ running ? '正在核对' : '已停止' }}</small>
          <small v-else-if="!row.list?.length">{{
            row.error ? '部分来源未连通，暂无外部候选' : '暂无同型号外部报价'
          }}</small>
          <small v-else-if="row.error">部分来源未能核实</small>
        </div>
      </div>
      <p class="fine" v-if="rows.some((r) => r.aged?.length)">
        已排除超时缓存和更新超过 72 小时的供货记录，可点品类回看。
      </p>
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
  grid-template-columns: 86px minmax(0, 1fr);
  align-items: baseline;
  padding: 9px 0;
  border-top: 1px solid var(--line);
}
.onlineLine button {
  justify-content: start;
}
.onlineLine a {
  display: flex;
  flex-wrap: wrap;
  gap: 0 8px;
  align-items: baseline;
  padding: 3px 0;
  color: var(--accent);
  font-weight: 600;
}
.onlineLine a.baseQuote {
  color: inherit;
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
  .onlineLine a {
    display: block;
    line-height: 1.5;
    padding: 4px 0;
  }
  .onlineLine small {
    display: block;
  }
}
</style>
