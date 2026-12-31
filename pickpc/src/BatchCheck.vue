<script setup>
import { computed, onBeforeUnmount, onMounted, onActivated, onDeactivated, ref } from 'vue';
import { api, data, s } from './state';
import { names, money } from './engine';
const emit = defineEmits(['finished', 'filter']);
const results = ref({}),
  busy = ref(false),
  message = ref(''),
  platform = ref('all'),
  limit = ref(8);
const labels = { jd: '京东', tb: '淘宝 / 天猫', pdd: '拼多多', supplier: '金英科技', east: '东际 PC' };
const report = computed(() => results.value.report);
const rows = computed(() =>
  Object.entries(results.value.offers || {}).flatMap(([key, prices]) =>
    key.startsWith(s.cat + '-')
      ? prices
          .filter((v) => platform.value === 'all' || v.provider === platform.value)
          .map((v) => ({ ...v, key }))
      : []
  )
);
let stop = false,
  timer;
async function request(action = 'status') {
  if (busy.value || stop) return;
  busy.value = true;
  message.value = '';
  clearTimeout(timer);
  try {
    const result = await api('batch-prices', { action });
    if (stop) return;
    if (result.report && result.report.catalog !== data.value.updated) {
      results.value = {};
      message.value = '渠道批次已切换，请刷新后再核对。';
      return;
    }
    results.value = result;
    if (result.report) emit('finished', result.report);
  } catch (e) {
    message.value = e.message || '核价服务暂不可用，请重试。';
  } finally {
    busy.value = false;
    if (!stop && results.value.running) timer = setTimeout(() => request(), 2200);
  }
}
function save() {
  const url = URL.createObjectURL(
    new Blob([JSON.stringify({ report: report.value, offers: results.value.offers }, null, 2)], {
      type: 'application/json',
    })
  );
  const link = document.createElement('a');
  link.href = url;
  link.download = '装机雷达-批量核价-' + report.value.finished.slice(0, 10) + '.json';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
onMounted(() => request());
onActivated(() => {
  if (stop) {
    stop = false;
    request();
  }
});
onDeactivated(() => {
  stop = true;
  clearTimeout(timer);
});
onBeforeUnmount(() => {
  stop = true;
  clearTimeout(timer);
});
</script>
<template>
  <section class="scan" aria-label="批量复查">
    <div class="row">
      <button class="soft" :disabled="busy" @click="request(results.running ? 'stop' : 'start')">
        <RefreshCw :class="{ spin: results.running }" />{{ results.running ? '停止核价' : '全库批量核价' }}
      </button>
      <small role="status" v-if="results.running"
        >{{ names[results.cat] || '准备中' }} · 已完成 {{ results.done }} / 10 类 · 已读
        {{ results.pages }} 页 · {{ results.count }} 款有商家或供货标价</small
      >
      <small v-else-if="report"
        >{{ report.finished.slice(5, 16).replace('T', ' ') }} 复核 ·
        {{ Object.keys(report.merchantModels).length }} 款有商家或供货标价</small
      >
      <small v-else>联网核对十类配件，通常需要几分钟。保留清单原价。</small>
      <button v-if="report" class="text push" @click="emit('filter')">筛出有价型号</button>
    </div>
    <p v-if="message || results.message" class="fine">{{ message || results.message }}</p>
    <template v-if="report">
      <div class="row platforms">
        <button
          v-for="(m, k) in report.platforms"
          :key="k"
          :aria-pressed="platform === k"
          class="text"
          @click="
            platform = platform === k ? 'all' : k;
            limit = 8;
          "
        >
          {{ labels[k] }} {{ m.matched }} 款
        </button>
        <button class="text push" @click="save">导出核价记录</button>
      </div>
      <p class="fine">
        三平台合计 {{ report.platformUnion }} 款，已去重。总数另含装机商和供货价。共读
        {{ report.pages }} 页，含 {{ report.cached }} 页缓存，{{ report.failed }}
        页未连通。零匹配只表示本轮没有通过核验的报价。
      </p>
      <p v-if="platform !== 'all'" class="fine" role="status">
        {{ labels[platform] }} · 本轮读取 {{ report.platforms[platform].cards }} 条商品卡（含重复）<template
          v-if="report.platforms[platform].missingShop"
          >，{{ report.platforms[platform].missingShop }} 条缺少店名</template
        >。仅收录商品身份与规格核实的记录。{{
          platform === 'pdd' ? '拼多多来自 RM 公开样本，未绑定到具体型号的商品不计入。' : ''
        }}
      </p>
      <details>
        <summary>
          {{ names[s.cat] }} · {{ labels[platform] || '全部来源' }} · {{ rows.length }} 条报价
        </summary>
        <p class="fine">
          商品卡和店铺展示价不含个人优惠。点标题看原页，RM 比价页可能含推广链接。导出记录保留采集时间。
        </p>
        <a
          class="offer"
          v-for="(v, i) in rows.slice(0, limit)"
          :key="i"
          :href="v.url"
          target="_blank"
          rel="noreferrer"
        >
          <span
            ><small
              >{{ labels[v.provider] }} {{ v.shop || '' }} ·
              {{ v.observed ? '来源 ' + v.observed : '读取 ' + v.read.slice(5, 16).replace('T', ' ') }}</small
            >{{ v.title }}</span
          >
          <b>{{ money(v.price) }} ↗</b>
        </a>
        <button v-if="rows.length > limit" class="text" @click="limit += 16">查看更多</button>
      </details>
    </template>
  </section>
</template>
<style scoped>
.scan {
  margin: 12px 0 16px;
  border-block: 1px solid var(--line);
  padding: 12px 0;
  line-height: 1.6;
}
.scan small {
  color: var(--mute);
  font-size: var(--t-sm);
}
.platforms {
  margin: 8px 0 2px;
}
.scan [aria-pressed='true'] {
  text-decoration: underline;
  text-underline-offset: 5px;
}
.scan summary {
  cursor: pointer;
  font-size: var(--t-sm);
  font-weight: 600;
}
.scan .offer {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: center;
  gap: 16px;
  padding: 10px 0;
  border-top: 1px solid var(--line);
  font-size: var(--t-sm);
  overflow-wrap: anywhere;
}
.offer small {
  display: block;
}
.offer b {
  color: var(--accent);
}
.scan p {
  margin: 6px 0;
}
</style>
