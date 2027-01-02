<script setup>
import { ask } from './confirmation';
import { computed, ref, watch, onUnmounted, onMounted } from 'vue';
import { api, data } from './state.js';
import { money, sourceId, clean } from './engine.js';
import { feed, clockLabel, refresh, busy } from './priceSync.js';
const p = defineProps({ item: { type: Object, required: true } });
const emit = defineEmits(['fill']);
import { quoteRows, availableSources, providers } from './priceSources';
const state = ref({}),
  checking = ref({}),
  input = ref(''),
  search = ref(''),
  found = ref(null),
  failure = ref(''),
  resolving = ref(false);
const id = computed(() => sourceId(p.item.id));
const offline = computed(() => data.value?.liveDisabled || feed.value.offline || data.value?.sync?.offline);
const auto = ref(!!feed.value.auto);
const recordWarning = ref('');
const retail = computed(() => state.value.jd);
const shop = computed(() => state.value.supplier);
const channel = computed(() => state.value.channel);
const isBusy = computed(() => Object.values(checking.value).some(Boolean));
let request = 0,
  linkRequest = 0,
  timer,
  delay;
const matches = computed(() => quoteRows(state.value, id.value));
const same = computed(() =>
  matches.value.filter((v, i, all) => all.findIndex((x) => x.provider === v.provider) === i)
);
const others = computed(() => matches.value.filter((x) => !same.value.includes(x)));
const missed = computed(() =>
  Object.entries(providers)
    .filter(([key]) => state.value[key]?.error || state.value[key]?.stale || state.value[key]?.partial)
    .map(([, v]) => v)
);
const more = computed(() =>
  [
    ...(retail.value?.items || []).map((v) => ({ ...v, provider: '京东' })),
    ...(shop.value?.items || []).map((v) => ({ ...v, provider: '金英科技' })),
  ].filter((x) => x.candidate !== id.value && (!search.value || clean(x.title).includes(clean(search.value))))
);
const pageSize = ref(6);
watch(search, () => (pageSize.value = 6));
function stamp(t) {
  return t ? clockLabel(t) : '未取得';
}
function retry() {
  if (!auto.value || document.hidden || offline.value) return;
  load();
}
async function load(refresh = false) {
  if (offline.value || isBusy.value) return;
  clearTimeout(delay);
  const n = ++request;
  recordWarning.value = '';
  clearTimeout(timer);
  const cat = p.item.cat,
    key = id.value;
  const sources = availableSources(cat, key, data.value?.storeLinks);
  checking.value = Object.fromEntries(sources.map((k) => [k, true]));
  await Promise.all(
    sources.map(async (source) => {
      let deadline;
      try {
        const timeout = new Promise((_, reject) => {
          deadline = setTimeout(() => reject(new Error('timeout')), 6500);
        });
        const r = await Promise.race([
          api('live-prices', { id: key, cat, source, refresh: refresh === true }),
          timeout,
        ]);
        if (n !== request || r.id !== id.value) return;
        const entry = r[source];
        if (r.recordWarning) recordWarning.value = r.recordWarning;
        state.value[source] =
          entry?.error && state.value[source]?.checkedAt ? { ...state.value[source], stale: true } : entry;
      } catch {
        if (n === request)
          state.value[source] = { ...(state.value[source] || {}), error: '连接超时或未连通', stale: true };
      } finally {
        clearTimeout(deadline);
        if (n === request) checking.value[source] = false;
      }
    })
  );
  if (n === request && auto.value) timer = setTimeout(retry, 305000);
}
function start() {
  request++;
  linkRequest++;
  clearTimeout(delay);
  clearTimeout(timer);
  state.value = {};
  checking.value = {};
  search.value = '';
  found.value = null;
  input.value = '';
  failure.value = '';
  resolving.value = false;
  // Opening the price view requests one check. The interval switch only governs repeats.
  if (!offline.value) delay = setTimeout(load, 450);
}
async function readLink() {
  const n = ++linkRequest;
  failure.value = '';
  found.value = null;
  resolving.value = true;
  try {
    const r = await api('live-prices', { cat: p.item.cat, id: id.value, url: input.value.trim() });
    if (n === linkRequest) {
      if (r.error) failure.value = r.error;
      else found.value = r;
    }
  } catch (e) {
    if (n === linkRequest)
      failure.value = e.message?.match(/[\u4e00-\u9fff]/) ? e.message : '网络连接中断，请重试或粘贴标价。';
  } finally {
    if (n === linkRequest) resolving.value = false;
  }
}
async function use(r) {
  if (!r?.price || r.stale || p.item.quantity > 1) return;
  if (
    !(await ask(
      '填入京东标价',
      '填入草稿',
      '将这条京东标价填入 ' +
        p.item.title +
        ' 的报价草稿？请先核对具体版本、包装、数量与成色。\n\n' +
        r.title +
        '\n' +
        money(r.price) +
        '，不自动改变清单。'
    ))
  )
    return;
  emit('fill', { price: r.price, link: r.link, channel: '京东' });
}
function resetLink() {
  linkRequest++;
  found.value = null;
  failure.value = '';
  resolving.value = false;
}
watch(() => [p.item.id, offline.value], start, { immediate: true });
watch(auto, (v) => {
  if (v) retry();
  else clearTimeout(timer);
});
onMounted(() => document.addEventListener('visibilitychange', resume));
function resume() {
  if (
    !document.hidden &&
    auto.value &&
    !isBusy.value &&
    Date.now() - Date.parse(channel.value?.checkedAt || '1970-01-01') > 300000
  )
    retry();
}
onUnmounted(() => {
  request++;
  linkRequest++;
  clearTimeout(delay);
  clearTimeout(timer);
  document.removeEventListener('visibilitychange', resume);
});
</script>
<template>
  <section class="liveQuotes" aria-label="联网查价">
    <div class="row priceStatus">
      <b>公开报价</b
      ><small v-if="!offline" class="push"
        ><label><input type="checkbox" v-model="auto" />每 5 分钟复查</label></small
      >
      <button class="text" v-if="!offline" :disabled="isBusy" @click="load(true)">
        <RefreshCw :class="{ spin: isBusy }" />{{ isBusy ? '核价中' : '重新核价' }}
      </button>
    </div>
    <p v-if="offline" class="fine">离线模式，仅显示本机渠道记录。联网启动后可查商家标价和媒体参考价。</p>
    <template v-else>
      <p class="fine" v-if="recordWarning">{{ recordWarning }}</p>
      <div class="quoteRow baseLine">
        <div>
          <a v-if="channel?.link" target="_blank" rel="noreferrer" :href="channel.link"><b>电脑报价网 ↗</b></a
          ><b v-else>电脑报价网</b
          ><small>{{ channel?.updated?.slice(0, 16) || data.updated.slice(0, 16) }} · 未税渠道价</small>
        </div>
        <strong>{{
          channel?.updated
            ? channel.price
              ? money(channel.price)
              : channel.stock || '暂无报价'
            : item.channel
              ? money(item.quantity > 1 ? item.channel / item.quantity : item.channel)
              : '暂无报价'
        }}</strong>
        <small class="quoteStamp">{{
          checking.channel
            ? '正在查原条目'
            : channel?.error
              ? '未连通 · 保留记录'
              : channel?.stale
                ? '旧记录 · 请复核'
                : channel?.checkedAt
                  ? stamp(channel.checkedAt) + ' 核对'
                  : '本地快照'
        }}</small>
      </div>
      <button
        class="text"
        v-if="channel?.updated && channel.updated > data.updated"
        :disabled="busy"
        @click="refresh"
      >
        有更新，核对全库后重算
      </button>
      <article v-for="r in same" :key="r.provider + r.link" class="quoteRow">
        <div>
          <b>{{ r.provider }} · {{ r.retail ? '公开标价' : r.pack || '供货标价' }}</b>
          <a :title="r.title" :href="r.link" target="_blank" rel="noreferrer"
            >{{ r.title }} <ArrowUpRight
          /></a>
          <a v-if="r.source" class="origin" :href="r.source" target="_blank" rel="noreferrer"
            >标价出处 · {{ r.retail ? '查看公开商品卡' : '查看原始价目表' }} ↗</a
          >
          <small v-if="r.note">{{ r.note }}</small>
          <small v-if="r.updated"
            >{{ r.updated }} 更新 · {{ r.stock || '库存待核' }}
            {{ r.lot > 1 ? ' · 最少 ' + r.lot + ' 件' : '' }}
            {{ r.taxed ? ' · 含税 ' + money(r.taxed) : ' · 税费待核' }}</small
          >
        </div>
        <div class="priceCell">
          <strong>{{ r.price ? money(r.price) : '待询' }}</strong><small
            v-if="r.previousAt"
            :class="{ rise: r.price > r.previousPrice, fall: r.price < r.previousPrice }"
            :title="stamp(r.previousAt) + ' 读取 ' + money(r.previousPrice)"
            >{{
              r.price === r.previousPrice
                ? '与上次相同'
                : (r.price > r.previousPrice ? '比上次多 ' : '比上次少 ') +
                  money(Math.abs(r.price - r.previousPrice))
            }}</small
          >
        </div>
        <div class="quoteStamp">
          <small>{{ r.stale ? stamp(r.observed) + ' 旧记录' : stamp(r.observed) + ' 读取' }}</small>
          <button v-if="r.retail && !r.stale && item.quantity !== 2" class="text" @click="use(r)">
            填入报价
          </button>
        </div>
      </article>
      <details v-if="others.length" class="relatedPrices">
        <summary>还有 {{ others.length }} 条同来源报价</summary>
        <a
          v-for="r in others"
          class="relatedLink"
          :key="r.provider + r.title + r.link"
          target="_blank"
          :href="r.source || r.link"
          rel="noreferrer"
          ><span
            >{{ r.provider }} · {{ r.title }}
            <small
              >{{ r.collected || r.updated || stamp(r.observed) }} {{ r.stale ? '旧记录' : '' }}</small
            ></span
          ><b>{{ money(r.price) }} ↗</b></a
        >
      </details>
      <p class="fine" v-if="state.store?.checkedAt && !state.store?.items?.length && !isBusy">
        收录商品本次未通过核对，可能已换款、改名或下架。没有沿用上次价格。
      </p>
      <p v-if="item.quantity > 1" class="fine">这里按单条报价，清单中的两条合计另算。</p>
      <p v-if="!isBusy && !same.length" class="fine">
        当前没有能对应这个型号的外部报价。其他型号另列，不能代替本款。
      </p>
      <p v-if="matches.some((x) => x.seller)" class="fine">
        店名和展示价来自 RM 比价页，原站可能含推广链接。仅供核对，不自动加入预算。
      </p>
      <p class="fine" v-if="!isBusy" role="status">
        {{
          missed.length ? '本次未核实：' + missed.join('、') + '。' : ''
        }}按单件展示，读取时间含缓存。媒体参考价和活动标价请回原页核实。
      </p>
      <div class="checkUrl" v-if="!data.container">
        <input
          v-model="input"
          @input="resetLink"
          @keydown.enter.prevent="!resolving && input.trim() && readLink()"
          aria-label="京东商品链接"
          maxlength="1024"
          placeholder="粘贴京东商品链接，查页面标价"
        />
        <button class="outline" @click="readLink" :disabled="!input.trim() || resolving">
          {{ resolving ? '读取中' : '查链接' }}
        </button>
      </div>
      <p v-if="failure" role="status">{{ failure }}</p>
      <div class="linkResult" v-if="found">
        <a :href="found.url" target="_blank" rel="noreferrer">{{ found.product.title }} <ArrowUpRight /></a>
        <div v-if="found.product.offer" class="row">
          <strong>{{ money(found.product.offer.price) }}</strong><small
            >同链接公开标价 · {{ stamp(found.product.offer.checkedAt || found.checkedAt) }} 读取</small
          >
          <button
            class="text"
            v-if="!(item.quantity > 1) && same.some((x) => !x.stale && x.link === found.url)"
            @click="use(found.product.offer)"
          >
            填入报价
          </button>
        </div>
        <p v-else-if="found.stale">本次未能重新读取商品页，仅保留上次标题。请打开原页核对。</p>
        <p v-else>已读到商品标题，但该链接没有可确认的公开价。可到下方粘贴标价或上传截图。</p>
      </div>
      <details v-if="more.length || search" class="relatedPrices">
        <summary>浏览同类报价与来源 <small>不计入总价</small></summary>
        <div class="row">
          <input v-model.trim="search" placeholder="筛选本次读取的商品" aria-label="筛选公开报价" />
          <a v-if="retail?.product" target="_blank" rel="noreferrer" :href="retail.product.link"
            >京东采样页 ↗</a
          >
          <a v-if="shop?.items?.length" target="_blank" rel="noreferrer" :href="shop.items[0].source"
            >供货原表 ↗</a
          >
        </div>
        <p class="fine">
          京东 {{ stamp(retail?.checkedAt) }}，供货表
          {{ stamp(shop?.checkedAt) }} 读取。商品可能为其他规格、二手或套装。
        </p>
        <a
          class="relatedLink"
          v-for="r in more.slice(0, pageSize)"
          :key="r.link"
          :href="r.link"
          rel="noreferrer"
          target="_blank"
        >
          <span
            ><small
              >{{ r.provider }} {{ r.updated || '' }} {{ r.stock || '' }}
              {{ r.lot > 1 ? '起订 ' + r.lot + ' 件' : '' }}</small
            >{{ r.title }}</span
          >
          <b>{{ r.price ? money(r.price) : '询价' }} ↗</b></a
        ><button class="text" v-if="more.length > pageSize" @click="pageSize += 10">再看 10 条</button>
        <p v-if="!more.length">未匹配，请缩短型号再试。</p>
      </details>
    </template>
  </section>
</template>
<style scoped>
.liveQuotes .quoteRow a.origin {
  color: var(--signal);
}
.priceCell {
  text-align: right;
}
.liveQuotes {
  margin-top: 16px;
  border-top: 1px solid var(--line);
  padding-top: 12px;
}
.priceStatus {
  min-height: 36px;
}
.priceStatus label {
  display: inline-flex;
  gap: 6px;
  align-items: center;
}
.quoteRow {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto 120px;
  align-items: center;
  gap: 16px;
  padding: 15px 0;
  border-bottom: 1px solid var(--line);
}
.quoteRow strong,
.linkResult strong,
.relatedLink b {
  font-family: var(--font-num);
  font-size: var(--t-md);
  white-space: nowrap;
  letter-spacing: -0.03em;
}
.quoteRow small,
.quoteRow a,
.relatedLink small {
  display: block;
  font-size: var(--t-sm);
  color: var(--mute);
  overflow-wrap: anywhere;
}
.quoteRow a {
  overflow: hidden;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
}
.quoteStamp {
  text-align: right;
}
.quoteRow svg,
.linkResult svg {
  width: 14px;
  height: 14px;
  vertical-align: middle;
}
.liveQuotes .fine {
  margin-top: 10px;
}
.liveQuotes a:hover,
.relatedPrices a {
  color: var(--accent);
}
.checkUrl {
  display: flex;
  gap: 8px;
  margin: 14px 0;
}
.checkUrl input {
  flex: 1;
  min-width: 0;
}
.linkResult {
  padding: 14px;
  background: var(--surface-2);
  overflow-wrap: anywhere;
  border-radius: var(--r-sm);
}
.relatedPrices summary {
  cursor: pointer;
  font-weight: 600;
  padding: 4px 0 10px;
}
.relatedPrices summary small {
  font-weight: 400;
  margin-left: 6px;
}
.relatedLink {
  display: flex;
  align-items: center;
  gap: 16px;
  justify-content: space-between;
  padding: 10px 0;
  border-bottom: 1px solid var(--line);
  font-size: var(--t-sm);
  overflow-wrap: anywhere;
}
@media (max-width: 690px) {
  .quoteRow {
    grid-template-columns: minmax(0, 1fr) auto;
    gap: 6px 12px;
  }
  .quoteRow > div:first-child {
    grid-row: span 2;
  }
  .quoteRow > strong,
  .quoteStamp {
    grid-column: 2;
    text-align: right;
  }
  .quoteRow strong {
    align-self: end;
  }
  .quoteRow .quoteStamp small {
    font-size: var(--t-xs);
  }
  .priceStatus {
    gap: 8px;
    font-size: var(--t-sm);
  }
}
</style>
