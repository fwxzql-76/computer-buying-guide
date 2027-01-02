<script setup>
import { ask } from './confirmation';
import { onUnmounted } from 'vue';
onUnmounted(() => {
  s.sandbox = false;
});
import LivePrice from './LivePrice.vue';
import { feed, refresh, sync, busy } from './priceSync.js';
const recorder = ref(null),
  mobilePick = ref(false);
function fillQuote(row) {
  recorder.value?.fillLive(row);
}
import StoreBook from './StoreBook.vue';
import Offers from './Offers.vue';
import { ref, computed, watch, onMounted, shallowRef } from 'vue';
import {
  s,
  o,
  desk,
  api,
  go,
  parts,
  byId,
  history,
  catalog,
  picks,
  see,
  own,
  locks,
  manual,
  favorite,
  note,
  saveLocalPrice,
  amount,
  fillHistory,
  remember,
  setIds,
  data,
} from './state';
import {
  names,
  scenes,
  money,
  clean,
  round,
  frontier,
  choose,
  initial,
  trend,
  forecast as evaluateForecast,
} from './engine';
import { recommend } from '../../backend/src/build.mjs';
import { catalog as radarCatalog } from '../../backend/src/catalog.mjs';
import RadarChart from './RadarChart.vue';
const budget = ref(+o.budget),
  usage = ref(o.use);
const days = ref(30),
  used = ref(false),
  tip = ref(''),
  selected = ref('rtx-5070'),
  forecast = ref(false);
const source = ref(''),
  raw = shallowRef(null),
  error = ref(''),
  scope = ref('清单'),
  query = ref('');
const current = computed(() => Object.values(parts.value));
const active = computed(
  () =>
    byId.value[s.radarId] ||
    parts.value.cpu ||
    current.value.find((x) => new Set((history[x.id] || []).map((r) => r[1])).size > 1) ||
    parts.value.gpu ||
    parts.value.cpu ||
    picks.value[0]
);
const watchItems = computed(() => desk.favorites.map((k) => byId.value[k]).filter(Boolean));
const matches = computed(() => {
  let a = scope.value === '关注' ? watchItems.value : scope.value === '清单' ? current.value : catalog.value;
  return a.filter((x) => !query.value.trim() || x.key.includes(clean(query.value))).slice(0, 80);
});
import { mainstream } from './segments.js';
const allMovement = ref(false);
const brief = computed(() =>
  Object.entries(history)
    .flatMap(([id, arr]) => {
      const x = byId.value[id];
      if (
        !x ||
        !x.channel ||
        (!allMovement.value && !mainstream(x)) ||
        x.priceHold ||
        x.used ||
        x.bulk ||
        x.jump ||
        arr.length < 2 ||
        arr.at(-1)[0] !== data.value.date
      )
        return [];
      const before = x.dated?.price,
        change = x.dated?.delta;
      return change ? [{ x, change, pct: round((100 * change) / before), prev: x.dated.day }] : [];
    })
    .sort((a, b) => Math.abs(b.pct) - Math.abs(a.pct))
    .slice(0, 5)
);
function inspect(x) {
  mobilePick.value = false;
  s.radarId = x.id;
  source.value = '';
  forecast.value = false;
}
const samples = computed(() => raw.value?.details || []);
const item = computed(() => samples.value.find((z) => z.product.id === selected.value) || samples.value[0]);
async function loadDemo() {
  if (raw.value) return;
  error.value = '';
  try {
    raw.value = await api('radar');
  } catch (e) {
    error.value = e.message;
  }
}
const subject = computed(() => (s.sandbox ? item.value?.product : active.value));
const series = computed(() => {
  if (!s.sandbox)
    return (history[active.value.id] || []).filter(
      (x) => Date.parse(data.value.date) - Date.parse(x[0]) < days.value * 86400000
    );
  const sample = item.value;
  return (sample?.channels.find((c) => c.channel === source.value)?.history || sample?.product.history || [])
    .slice(-days.value)
    .map((r) => [r.date, r.price]);
});
const stats = computed(() => trend(series.value));
const test = computed(() => (s.sandbox ? null : evaluateForecast(series.value)));
const lastTrade = computed(() => series.value.at(-1)?.[0]);
const coverage = computed(() => {
  const a = Object.entries(history)
    .filter(([id, series]) => series.length > 1 && !byId.value[id]?.jump && !byId.value[id]?.priceHold)
    .map(([, series]) => series);
  const fits = a.map((x) => evaluateForecast(x)).filter(Boolean);
  return { seen: a.length, fits: fits.length, qualified: fits.filter((x) => x.ok).length };
});
const change = computed(() => {
  const row = series.value.at(-1);
  if (!row) return null;
  const then = series.value.find((t) => Date.parse(row[0]) - Date.parse(t[0]) === 604800000);
  return then ? round((row[1] / then[1] - 1) * 100) : null;
});
function quote(allowUsed) {
  if (!raw.value) return null;
  try {
    return recommend(
      {
        budget: Number(budget.value),
        usage: ['gaming', 'office', 'creation', 'ai'][usage.value],
        allowUsed,
        notes: tip.value,
      },
      samples.value.map((d) => d.product)
    );
  } catch (e) {
    return { error: e.message };
  }
}
const fresh = computed(() => quote(false));
const rebuilt = computed(() => (used.value ? quote(true) : fresh.value));
const chosen = computed(
  () =>
    rebuilt.value?.items?.map((row) => ({ ...row, part: radarCatalog.find((x) => x.id === row.id) })) || []
);
const bridge = computed(() => {
  if (!chosen.value.length) return null;
  const cpu = chosen.value.find((r) => r.part.category === 'cpu')?.part;
  const gpu = chosen.value.find((r) => r.part.category === 'gpu')?.part;
  const ram = chosen.value.find((r) => r.part.category === 'ram')?.part;
  const ssd = chosen.value.find((r) => r.part.category === 'ssd')?.part;
  const targets = {
    ...initial,
    budget: +budget.value,
    use: usage.value,
    res: o.res,
    integrated: !gpu,
    modelCPU: cpu?.id.split('-').at(-1).toUpperCase() || '',
    modelGPU: gpu?.name.replace(/^GeForce |^Radeon /, '').replace(/ \d+GB$/, '') || '',
    gpuMemory: gpu?.vram || 0,
    ram: ram?.capacity || 16,
    ssd: (ssd?.tb || 1) * 1000,
    quiet: /静音|低噪/.test(tip.value),
  };
  const all = frontier(picks.value, targets, locks.value, own.value);
  return { targets, row: choose(all, budget.value), min: all.list[0]?.cost, reason: all.reason };
});
const alternative = computed(() => {
  if (!bridge.value || bridge.value.row) return null;
  const constraints = {
    ...bridge.value.targets,
    modelCPU: '',
    modelGPU: '',
    gpuMemory: 0,
    ram: Math.min(32, bridge.value.targets.ram),
  };
  const all = frontier(picks.value, constraints, locks.value, own.value);
  return { constraints, row: choose(all, budget.value) };
});
async function useTargets(loose = false) {
  const setting = loose ? alternative.value?.constraints : bridge.value?.targets;
  if (!setting || !(loose ? alternative.value?.row : bridge.value?.row)) return;
  if (
    !(await ask(
      '用渠道报价重新选配',
      '重新选配',
      '用实际报价重新计算工作台？保持已锁定的部件，其余筛选条件会被替换。'
    ))
  )
    return;
  remember();
  Object.assign(o, setting);
  s.edit = false;
  s.quoted = 0;
  s.q = '';
  s.sandbox = false;
  go('build');
}
function selectDemo(id) {
  selected.value = id;
  source.value = '';
  forecast.value = false;
}
watch(
  () => s.sandbox,
  (v) => {
    source.value = '';
    forecast.value = false;
    if (v) loadDemo();
  }
);
onMounted(() => {
  if (s.sandbox) loadDemo();
  if (!current.value.some((x) => x.id === active.value.id)) scope.value = '全部';
});
</script>
<template>
  <div class="page max radar">
    <div class="row pagehead">
      <div>
        <h1>{{ s.sandbox ? '四平台模拟' : '实时查价' }}</h1>
        <p v-if="!s.sandbox">
          查一件配件的公开标价。{{
            data.liveDisabled || data.sync?.offline
              ? '离线时只看本机记录。'
              : '仅部分型号有外部报价，优惠和库存以店铺为准。'
          }}
        </p>
        <p v-if="!s.sandbox && data.merchantAudit?.models" class="fine">
          {{ data.merchantAudit.at?.slice(0, 10) }} 归档 · 商家或供货记录覆盖
          {{ Object.keys(data.merchantAudit.models).length }} / {{ data.items.length }} 款，非实时成交价。
        </p>
      </div>
      <button class="text push" v-if="!s.sandbox" @click="s.sandbox = true">多平台与二手模拟</button>
      <button class="outline push" v-else @click="s.sandbox = false">我的清单与渠道价</button>
    </div>
    <div class="warning" v-if="s.sandbox">模拟数据只用于演示，不能作为真实报价或写入清单。</div>
    <div v-if="error && s.sandbox" class="warning">{{ error }} <button @click="loadDemo">重试</button></div>
    <template v-else-if="subject">
      <div class="radGrid">
        <section class="surface">
          <div class="row" v-if="s.sandbox">
            <label class="grow"
              >模拟型号<select class="grow" :value="selected" @change="selectDemo($event.target.value)">
                <option v-for="r in samples" :value="r.product.id">
                  {{ r.product.brand }} {{ r.product.name }}
                </option>
              </select></label
            >
          </div>
          <div v-else class="row">
            <Part :kind="active.cat" />
            <div class="grow">
              <small>{{ names[active.cat] }} · {{ active.brand }}</small>
              <h3>{{ active.name }}</h3>
            </div>
            <button @click="favorite(active)" aria-label="关注所选商品">
              <Heart :fill="desk.favorites.includes(active.id) ? 'currentColor' : 'none'" />
            </button>
          </div>
          <p class="guide" v-if="!s.sandbox && active.specOnly">
            公版显卡仅按已填个人价或已有件计算，不提供渠道走势。<a
              :href="active.ref"
              target="_blank"
              rel="noreferrer"
              >查看官方规格</a
            >
          </p>
          <LivePrice
            v-if="!s.sandbox && !active.specOnly"
            :key="active.id"
            :item="active"
            @fill="fillQuote"
          />
          <div class="historyRail row" v-if="!s.sandbox">
            <h3>渠道走势</h3>
            <small>电脑报价网 · {{ data.date }} · 未税</small
            ><button class="text push" @click="refresh" :disabled="busy || feed.offline">
              {{ busy ? '更新中' : '同步全库' }}
            </button>
          </div>
          <p v-if="!s.sandbox && sync" class="fine" role="status">{{ sync }}</p>
          <div class="costbar">
            <div>
              <strong>{{ stats ? money(stats.cur) : '暂无报价' }}</strong><span
                v-if="change != null"
                :class="change > 0 ? 'rise' : 'fall'"
                >7 日 {{ change > 0 ? '+' : '' }}{{ change }}%</span
              >
            </div>
            <small v-if="stats">区间 {{ money(stats.low) }} – {{ money(stats.high) }}</small>
          </div>
          <div class="row pills">
            <template v-if="s.sandbox"
              ><select aria-label="查看模拟平台" v-model="source" @change="forecast = false">
                <option value="">全新最低</option>
                <option v-for="a in item.channels">{{ a.channel }}</option>
              </select>
              <label v-if="!source"><input type="checkbox" v-model="forecast" />7 天模拟外推</label></template
            >
            <button v-else class="text" @click="see(active)">详情与到价提醒</button
            ><small v-if="!s.sandbox" class="fine">提醒仅在站内显示</small>
            <div class="row pills push">
              <button v-for="d in [7, 30, 90]" :class="{ active: days === d }" @click="days = d">
                {{ d }}天
              </button>
            </div>
          </div>
          <RadarChart
            v-if="series.length >= 2"
            :key="[subject.id, days, source, forecast, s.sandbox].join('-')"
            :series="series"
            :future="s.sandbox && forecast && !source ? item.forecast : []"
          />
          <div class="blank" v-else-if="!s.sandbox && active.priceHold">
            已暂停趋势分析。{{ active.priceHold }}
          </div>
          <div class="blank" v-else>可用记录不足两条。</div>
          <p v-if="!s.sandbox" class="fine">
            {{ series.length }} 个实际报价日{{ series.length < 14 ? '，样本不足 14 日' : '' }} ·
            历史虚线跨过缺价日，只能选中有记录的日期。<button
              class="text"
              @click="fillHistory(active.id)"
              :disabled="s.seriesBusy || !!active.priceHold || data.sync?.offline"
            >
              联网补取
            </button>
          </p>
          <p v-else class="fine">
            {{ raw.asOf }} · {{ source || '全新最低' }} 模拟价
            {{ forecast ? ' · 虚线用近 14 天的斜率外推，未经回测。' : '' }}
          </p>
          <template v-if="!s.sandbox">
            <p v-if="active.jump" class="warning">
              该型号大幅变价，保留历史记录，暂停价格建议和预测。请先核对型号、库存和包装。
            </p>
            <details class="priceEvidence" v-else>
              <summary>
                <span>{{ stats?.advice || '需补充记录' }}</span><small>{{
                  test?.ok ? '查看 7 天参考区间' : '不满足预测条件'
                }}</small>
              </summary>
              <p class="fine" v-if="stats">
                截至 {{ lastTrade }}，区间中位价 {{ money(stats.mid) }}，{{ stats.percentile }}%
                的观测日价格更低。
              </p>
              <p v-if="test" class="fine">
                按过去 7 个自然日的观测中位数，回测 {{ test.n }} 次，其中
                {{ test.near }} 次用相邻一天。平均绝对误差 {{ money(test.mae) }}，原价不变的误差
                {{ money(test.base) }}。
              </p>
              <p v-if="test?.ok" class="fine">
                以最近观测为起点，7 天后的误差参考区间 {{ money(Math.max(0, test.point - test.delta)) }} –
                {{ money(test.point + test.delta) }}。区间取历史绝对误差九十分位，不能保证未来落在其中。
              </p>
              <p v-else class="fine">
                {{
                  test
                    ? '未通过误差或日期覆盖要求，暂不预测。'
                    : '当前周期回测样本不足。可切换 90 天或联网补取。'
                }}
              </p>
              <p class="fine">
                排除待核价后，{{ coverage.seen }} 款有至少两个报价日，{{ coverage.fits }} 款可回测，{{
                  coverage.qualified
                }}
                款通过区间展示条件。
              </p>
            </details>
            <div class="rule"></div>
            <Offers ref="recorder" :item="active" :key="active.id" />
          </template>
          <template v-else>
            <div class="rule" />
            <h3>平台横向比价 · 模拟</h3>
            <div class="offers">
              <button
                v-for="r in subject.offers"
                @click="
                  source = r.channel;
                  forecast = false;
                "
                :class="{ chosen: source === r.channel }"
              >
                <small>{{ r.channel }} · {{ r.condition === 'new' ? '全新' : '二手' }}</small
                ><b>{{ money(r.price) }}</b>
              </button>
            </div>
            <div class="model" v-for="r in item.events">
              <small>{{ r.date }} · 模拟事件</small>
              <h4>{{ r.title }}</h4>
              <p class="fine">{{ r.summary }}</p>
            </div>
          </template>
        </section>
        <section class="surface picker" v-if="!s.sandbox">
          <div class="row">
            <h3>选择配件</h3>
            <button class="mobilePick text" @click="mobilePick = !mobilePick" :aria-expanded="mobilePick">
              {{ mobilePick ? '收起选择' : '切换型号' }}<ChevronDown />
            </button>
            <small class="push">清单参考 {{ money(amount) }}</small>
          </div>
          <div :class="{ pickCollapsed: !mobilePick }">
            <StoreBook />
            <div class="row pills gapTop">
              <button
                :class="{ active: scope === v }"
                v-for="v in ['清单', '关注', '全部']"
                @click="
                  scope = v;
                  query = '';
                "
              >
                {{ v }}
              </button>
            </div>
            <input
              v-model="query"
              class="full gapTop"
              placeholder="输入型号查全库"
              aria-label="筛选雷达"
              @input="scope = '全部'"
            />
            <div class="radlist">
              <button
                v-for="a in matches"
                class="raditem"
                :class="{ chosen: a.id === active.id }"
                @click="inspect(a)"
              >
                <span>{{ a.title }}</span><b>{{ a.channel ? money(a.channel) : '询价' }}</b>
              </button>
              <p class="guide" v-if="!matches.length">没有匹配配件。可以切到全部，或在硬件库点心形图标。</p>
            </div>
            <details class="marketChanges">
              <summary>查看报价异动</summary>
              <div class="row">
                <h3>报价异动</h3>
                <button class="text push" @click="allMovement = !allMovement">
                  {{ allMovement ? '切换主流新品' : '含老平台' }}
                </button>
              </div>
              <small>{{ allMovement ? '含老平台' : '主流新品' }} · </small>
              <small>对比各自最近两次有记录的报价</small>
              <button v-for="r in brief" class="raditem" @click="inspect(r.x)">
                <span
                  >{{ r.x.title }}<small>较 {{ r.prev }}</small></span
                ><b :class="r.pct > 0 ? 'rise' : 'fall'">{{ r.pct > 0 ? '+' : '' }}{{ r.pct }}%</b>
              </button>
            </details>
          </div>
        </section>
        <section class="surface" v-else>
          <h3>全新还是混搭？</h3>
          <p class="fine">沿用进入时的预算和用途。仅模拟主机，确认前不会改动工作台。</p>
          <div class="options">
            <label>预算 ¥<input type="number" min="1000" max="50000" v-model.number="budget" /></label
            ><label
              >用途<select v-model="usage">
                <option v-for="(n, i) in scenes" :value="i">{{ n }}</option>
              </select></label
            >
          </div>
          <input maxlength="300" class="full" placeholder="如 AMD 处理器、32G 内存" v-model="tip" />
          <label class="gapTop"><input type="checkbox" v-model="used" />允许二手处理器和显卡</label>
          <div v-if="rebuilt.error" class="warning">{{ rebuilt.error }}</div>
          <template v-else>
            <div class="guide">
              <b>模拟合计 {{ money(rebuilt.total) }}</b> · {{ rebuilt.watts }} W
              <p v-if="used && !fresh.error">全新方案 {{ money(fresh.total) }}。两套可能选用不同型号。</p>
              <p v-if="used">请核对二手件凭证、成色与质保。</p>
            </div>
            <button v-for="r in chosen" class="raditem" @click="selectDemo(r.id)">
              <span
                >{{ r.part.name }}<small>{{ r.channel }} · {{ r.reason }}</small></span
              ><b>{{ money(r.price) }}</b>
            </button>
            <details>
              <summary>模拟兼容检查</summary>
              <p class="fine" v-for="msg in rebuilt.checks">{{ msg }}</p>
            </details>
            <div class="rule" />
            <h3>按真实报价重新选件</h3>
            <p class="fine gapTop">
              仅沿用 CPU
              型号、显卡核心和显存、内存与硬盘下限。保留工作台锁定项，其他偏好重置。模拟价格、平台和成色不会带入。
            </p>
            <div v-if="bridge?.row" class="guide">
              {{ data.date }} 渠道重算 {{ money(bridge.row.cost) }}，未税，个人价优先，非最终售价。
            </div>
            <div v-else class="warning">
              {{ bridge?.reason || '同等条件最低需 ' + money(bridge?.min) + '，当前预算不足。' }}
            </div>
            <button v-if="bridge?.row" class="primary full" @click="useTargets(false)">带入工作台核对</button>
            <template v-else-if="alternative?.row"
              ><p class="fine">
                同预算放宽 CPU、显卡与显存型号限制，内存下限最多 32GB。保留你的锁定项。按
                {{ data.date }} 渠道未税价与个人报价重配
              </p>
              <p class="gapTop">
                {{ alternative.row.parts.cpu.code }} / {{ alternative.row.parts.gpu?.code || '核显' }} ·
                {{ money(alternative.row.cost) }}
              </p>
              <button class="primary full gapTop" @click="useTargets(true)">
                用同预算替代方案
              </button></template
            >
          </template>
        </section>
      </div></template
    >
    <p v-else class="guide">正在读取装机雷达行情…</p>
  </div>
</template>
<style>
.radGrid {
  display: grid;
  grid-template-columns: minmax(0, 1.65fr) minmax(350px, 1fr);
  gap: 21px;
  align-items: start;
}
.raditem {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 12px 7px;
  text-align: left;
  gap: 12px;
  border-bottom: 1px solid var(--line);
  width: 100%;
  font-size: var(--t-base);
}
.raditem span {
  overflow-wrap: anywhere;
}
.raditem small {
  display: block;
  margin-top: 4px;
}
.raditem b {
  white-space: nowrap;
}
.raditem.chosen,
.raditem:hover,
.radar .offers .chosen {
  background: var(--tint);
  color: var(--accent);
}
.radlist {
  max-height: 310px;
  overflow: auto;
  margin-top: 12px;
}
.radar .offers {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 8px;
  margin-top: 15px;
}
.radar .offers button {
  flex-direction: column;
  background: var(--bg);
  border-radius: var(--r-sm);
  padding: 10px 4px;
}
.radar form input {
  min-width: 110px;
}
@media (max-width: 965px) {
  .radGrid {
    grid-template-columns: minmax(0, 1fr);
  }
  .radar .offers {
    grid-template-columns: 1fr 1fr;
  }
  .radar .pagehead .push {
    margin: 0;
  }
}
</style>
<style scoped>
.mobilePick {
  display: none;
}
@media (max-width: 880px) {
  .radar .picker > .pickCollapsed {
    display: none;
  }
  .mobilePick {
    display: flex;
  }
  .radar .picker {
    padding: 12px;
  }
  .radar .picker h3 {
    display: none;
  }
  .radar .pagehead .push {
    margin-left: auto;
    font-size: var(--t-sm);
  }
}
.marketChanges {
  margin-top: 14px;
  padding-top: 10px;
  border-top: 1px solid var(--line);
}
.historyRail {
  border-top: 1px solid var(--line);
  padding-top: 16px;
  margin-top: 16px;
}
.radar .radGrid {
  grid-template-columns: minmax(0, 1.9fr) minmax(310px, 1fr);
}
@media (max-width: 880px) {
  .radar .radGrid {
    grid-template-columns: 1fr;
  }
  .radar .radGrid > .surface:nth-child(2):has(.radlist) {
    grid-row: 1;
  }
  .radar .radlist {
    max-height: 144px;
  }
  .radar .pagehead p {
    display: none;
  }
}

.priceEvidence {
  padding: 13px 15px;
  background: var(--tint);
  border-radius: var(--r-md);
  margin-top: 12px;
}
.priceEvidence summary {
  color: var(--accent);
  font-weight: 600;
}
.priceEvidence summary small {
  float: right;
  color: var(--accent);
  font-weight: 500;
}
.priceEvidence p {
  margin: 10px 0 0;
}
@media (max-width: 560px) {
  .priceEvidence summary small {
    float: none;
    display: block;
    margin: 5px 0 0 18px;
  }
}
</style>
