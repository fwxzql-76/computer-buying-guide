<script setup>
import { computed, ref, onBeforeUnmount } from 'vue';
import { seriesHealth } from './continuity';
import { data, catalog, history, s, go, parts, fillHistory } from './state';
import { names, cats, sourceId } from './engine';
import { mainstream } from './segments.js';
import brands from './vendors.json';
const search = ref(''),
  category = ref(''),
  gap = ref(false);
const stats = computed(() => {
  const index = new Map(brands.map((k) => [k, {}]));
  for (const x of catalog.value) {
    if (!x.brand || /未标品牌|二手|充新|冲新/.test(x.brand)) continue;
    if (!index.has(x.brand)) index.set(x.brand, {});
    const entry = index.get(x.brand);
    const v = (entry[x.cat] ??= { all: 0, listed: 0, main: 0, verified: 0 });
    v.all++;
    if (x.channel && !x.ask) v.listed++;
    if (mainstream(x)) v.main++;
    if (x.verified) v.verified++;
  }
  return [...index]
    .filter(([brand]) => brand && !/未标品牌|二手|充新|冲新/.test(brand))
    .map(([brand, rows]) => ({ brand, rows, count: Object.values(rows).reduce((t, v) => t + v.listed, 0) }))
    .sort((a, b) => b.count - a.count || a.brand.localeCompare(b.brand, 'zh'));
});
const visible = computed(() =>
  stats.value.filter(
    (r) =>
      (gap.value || search.value.trim() || Object.keys(r.rows).length > 0) &&
      r.brand.toLowerCase().includes(search.value.trim().toLowerCase()) &&
      (!gap.value || !(category.value ? r.rows[category.value]?.listed : r.count))
  )
);
const scope = ref('all');
const eligible = (x) => x.verified && x.auto !== false && !x.used && x.channel > 0 && !x.ask;
const candidates = computed(() => catalog.value.filter(eligible));
const derived = computed(() => candidates.value.filter((x) => x.derived));
const health = computed(() =>
  seriesHealth(
    data.value.history,
    data.value.date,
    (scope.value === 'all' ? catalog.value : Object.values(parts.value).filter(Boolean)).map((x) => x.id)
  )
);
const repairing = ref(false),
  progress = ref('');
let active = 0,
  alive = true;
const batchIds = computed(() => [
  ...new Set(
    Object.values(parts.value)
      .filter((x) => x && !x.ask && !x.priceHold)
      .map((x) => sourceId(x.id))
  ),
]);
function stop() {
  active++;
  progress.value = '已停止后续核对，已取得的记录保留。';
  repairing.value = false;
}
onBeforeUnmount(() => {
  alive = false;
  active++;
});
async function repair() {
  if (repairing.value || s.seriesBusy || data.value.sync?.offline) return;
  const request = ++active,
    keys = batchIds.value,
    day = data.value.updated;
  repairing.value = true;
  let added = 0,
    failed = 0;
  for (const [i, k] of keys.entries()) {
    if (!alive || request !== active) return;
    if (day !== data.value.updated) {
      stop();
      return;
    }
    progress.value = '核对 ' + (i + 1) + ' / ' + keys.length + ' 件，已补 ' + added + ' 条';
    const before = history[k]?.length || 0;
    const ok = await fillHistory(k, true);
    if (!alive || request !== active) return;
    if (ok) added += Math.max(0, (history[k]?.length || 0) - before);
    else failed++;
    if (i < keys.length - 1) await new Promise((resolve) => setTimeout(resolve, 2300));
  }
  if (alive && request === active) {
    repairing.value = false;
    progress.value =
      '核对 ' +
      keys.length +
      ' 件，新增 ' +
      added +
      ' 条可核实的历史记录。' +
      (failed ? '有 ' + failed + ' 件未能核对。' : '') +
      '来源缺报的日期继续留空。';
  }
}
const missing = computed(() =>
  health.value.counts
    .filter((v) => !v.count)
    .map((v) => v.date.slice(5))
    .join('、')
);
function open(brand, k) {
  s.cat = k;
  s.search = brand;
  go('parts');
}
</script>
<template>
  <section class="max page">
    <h1>数据覆盖</h1>
    <p>
      {{ data.date }} 的未税渠道目录 · {{ catalog.length }} 款中
      {{ catalog.filter((x) => x.channel && !x.ask).length }} 款有价，{{
        catalog.filter((x) => x.verified).length
      }}
      款有规格规则，其中
      {{ catalog.filter((x) => x.verified && x.auto !== false && !x.used && x.channel && !x.ask).length }}
      款可参与自动筛选。
    </p>
    <div class="surface gapTop">
      <div class="row">
        <h2>近 14 天的报价记录</h2>
        <div class="row push">
          <button class="text" :aria-pressed="scope === 'all'" @click="scope = 'all'">全库</button>
          <button class="text" :aria-pressed="scope === 'build'" @click="scope = 'build'">当前清单</button>
        </div>
      </div>
      <p v-if="scope === 'all'">
        截至 {{ data.date }}，{{ health.accumulated }} 款累计至少有 14 天记录，最长连续到本批
        {{ health.longest }} 天。
      </p>
      <p v-else>
        当前 {{ health.total }} 件配件有 {{ health.common }} 个共同报价日。格子内为当天有记录的配件数。
      </p>
      <ol class="dailyGrid" aria-label="每日有价型号数">
        <li v-for="d in health.counts" :key="d.date" :class="{ absent: !d.count }" :title="d.date">
          <small>{{ d.date.slice(5).replace('-', '/') }}</small><b>{{ d.count || '缺报' }}</b>
        </li>
      </ol>
      <div class="row dailyStats">
        <span v-for="v in health.thresholds" :key="v.days"
          >连续 {{ v.days }} 天 <b>{{ v.models }} 款</b></span
        >
      </div>
      <p v-if="missing" class="fine">未取得报价的日期为 {{ missing }}。只记真实报价，缺报会中断连续计数。</p>
      <div v-if="scope === 'build'" class="row">
        <button
          class="outline"
          v-if="!repairing"
          :disabled="s.seriesBusy || !batchIds.length || data.sync?.offline"
          @click="repair"
        >
          补查当前清单
        </button>
        <button class="outline" v-else @click="stop">停止补查</button>
        <small role="status">{{
          progress ||
          (data.sync?.offline
            ? '离线模式只看存档。'
            : '仅查询在售型号的渠道历史，不发送个人报价。同批已查过的型号复用结果。')
        }}</small>
      </div>
      <p class="fine">
        自动候选 {{ candidates.length }} 款，其中 {{ derived.length }} 款来自规格复核。<button
          class="text"
          @click="go('setup')"
        >
          查看自动核价设置
        </button>
      </p>
      <p>目录中的价格不含税。京东、淘宝与拼多多的实时成交价未接入，个人录价也不计入此表。</p>
    </div>
    <div class="surface gapTop">
      <div class="row">
        <h2>厂商与品类</h2>
        <input aria-label="按厂商查询" v-model="search" placeholder="搜索厂商" /><select
          aria-label="查看覆盖品类"
          v-model="category"
        >
          <option value="">全部品类</option>
          <option v-for="c in cats" :value="c">{{ names[c] }}</option>
        </select>
        <label><input type="checkbox" v-model="gap" />只看缺报价</label>
      </div>
      <p>
        {{ visible.length }} 家 · 数字依次为本批有价数与目录数，横线表示渠道未收录。点数字查看型号。部分 AG
        系列显示器按型号推定 AOC，不代表厂商确认。
      </p>
      <p>厂商按目录原名归类，未标品牌与无法核对的记录不进入矩阵。自动筛选还要通过当前用户的硬件约束。</p>
      <div class="coverageGrid" tabindex="0" role="region" aria-label="厂商覆盖表">
        <table>
          <thead>
            <tr>
              <th>厂商</th>
              <th v-for="k in category ? [category] : cats">{{ names[k] }}</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="r in visible" :key="r.brand">
              <th>{{ r.brand }}</th>
              <td v-for="k in category ? [category] : cats">
                <button
                  v-if="r.rows[k]"
                  class="text"
                  @click="open(r.brand, k)"
                  :title="'主流样本 ' + r.rows[k].main + '，已建规则 ' + r.rows[k].verified"
                >
                  {{ r.rows[k].listed }} / {{ r.rows[k].all }}</button
                ><span v-else>—</span>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <p v-if="!visible.length">没有匹配厂商。可以清除搜索或关闭缺价筛选。</p>
    </div>
  </section>
</template>
<style scoped>
.dailyGrid {
  display: grid;
  grid-template-columns: repeat(14, minmax(0, 1fr));
  gap: 5px;
  padding: 0;
  margin: 16px 0;
  list-style: none;
}
.dailyGrid li {
  display: grid;
  padding: 10px 0;
  gap: 4px;
  text-align: center;
  border-radius: var(--r-sm);
  color: var(--ink);
  background: var(--surface-2);
  border: 1px solid var(--line);
}
.dailyGrid li.absent {
  border-style: dashed;
  color: var(--warn);
  background: var(--sand);
}
.dailyGrid small {
  font-size: var(--t-sm);
  color: inherit;
}
.dailyGrid b {
  font-size: var(--t-base);
}
.dailyStats {
  gap: 22px;
  font-size: var(--t-base);
}
.dailyStats b {
  color: var(--signal);
  margin-left: 4px;
}
button[aria-pressed='true'] {
  border-bottom: 2px solid var(--signal);
  font-weight: 700;
}
@media (max-width: 1050px) {
  .dailyGrid {
    grid-template-columns: repeat(7, minmax(0, 1fr));
  }
}
@media (max-width: 500px) {
  .dailyGrid {
    gap: 2px;
  }
  .dailyGrid b,
  .dailyGrid small {
    font-size: var(--t-xs);
  }
  .dailyStats {
    gap: 8px;
    justify-content: space-between;
  }
  .dailyStats span {
    display: grid;
    font-size: var(--t-sm);
  }
}
</style>
