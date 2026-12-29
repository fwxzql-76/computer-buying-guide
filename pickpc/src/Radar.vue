<script setup>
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
  brand = ref('京东'),
  value = ref(''),
  condition = ref('全新'),
  query = ref('');
const current = computed(() => Object.values(parts.value));
const active = computed(
  () =>
    byId.value[s.radarId] ||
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
const brief = computed(() =>
  Object.entries(history)
    .flatMap(([id, arr]) => {
      const x = byId.value[id];
      if (!x || !x.channel || arr.length < 2 || arr.at(-1)[0] !== data.value.date) return [];
      const before = arr.at(-2)[1],
        change = x.channel - before;
      return change ? [{ x, change, pct: round((100 * change) / before), prev: arr.at(-2)[0] }] : [];
    })
    .sort((a, b) => Math.abs(b.pct) - Math.abs(a.pct))
    .slice(0, 5)
);
const personal = computed(() => desk.stores?.[active.value.id] || []);
const floor = computed(() =>
  Math.min(...personal.value.filter((q) => q.condition === '全新').map((q) => q.price))
);
function addPrice() {
  if (!(+value.value > 0 && +value.value < 1000000)) return note('请填写有效的实际到手价');
  const row = {
    channel: brand.value,
    price: Math.round(+value.value * 100) / 100,
    date: new Date().toLocaleDateString('zh-CN'),
    condition: condition.value,
  };
  desk.stores ??= {};
  desk.stores[active.value.id] = [
    row,
    ...personal.value.filter((t) => !(t.channel === row.channel && t.condition === row.condition)),
  ];
  value.value = '';
  note('报价只记在本机，尚未应用到清单');
}
function usePrice(row) {
  if (row.condition !== '全新') return;
  const x = active.value;
  const decision = confirm(
    '将 ' + x.title + ' 的个人报价设为 ' + money(row.price) + '，并把此型号放入当前清单？不会修改渠道历史。'
  );
  if (!decision) return;
  const old = setIds(parts.value);
  remember();
  saveLocalPrice(x.id, row.price);
  manual.value = { ...old, [x.cat]: x.id };
  if (locks.value[x.cat] !== x.id) {
    delete locks.value[x.cat];
    delete own.value[x.cat];
  }
  s.edit = true;
  s.quoted = 0;
  go('build');
}
function inspect(x) {
  s.radarId = x.id;
  value.value = '';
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
  const a = Object.values(history).filter((x) => x.length > 1);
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
function useTargets(loose = false) {
  const setting = loose ? alternative.value?.constraints : bridge.value?.targets;
  if (!setting || !(loose ? alternative.value?.row : bridge.value?.row)) return;
  if (!confirm('用实际报价重新计算工作台？保持已锁定的部件，其余筛选条件会被替换。')) return;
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
        <h1>行情雷达</h1>
        <p>看历史，记下自己找到的到手价，再决定要不要换件。</p>
      </div>
      <button class="outline push" @click="go('market')">全部渠道报价 <ArrowRight /></button>
    </div>
    <div class="row pills tabs">
      <button :class="{ active: !s.sandbox }" @click="s.sandbox = false">我的清单与实价</button>
      <button :class="{ active: s.sandbox }" @click="s.sandbox = true">多平台与二手模拟</button>
      <button class="text push" @click="go('build')">回到装机工作台 <ArrowRight /></button>
    </div>
    <div class="warning" v-if="s.sandbox">
      模拟环境 · 装机雷达样例库。四个平台的价格、成色、规格、快讯和预测均为模拟。不会写入真实报价。
    </div>
    <div class="disclaimer" v-else>
      电脑报价网 · {{ data.date }} 渠道参考价，未税、非最终售价。零售价格由你单独记录。
    </div>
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
            <button v-else class="text" @click="see(active)">详情与到价提醒</button>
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
          <div class="blank" v-else>可用记录不足两条。</div>
          <p v-if="!s.sandbox" class="fine">
            {{ series.length }} 个实际报价日 · 按实际日期间隔显示，只能选中有记录的日期。<button
              class="text"
              @click="fillHistory(active.id)"
              :disabled="s.seriesBusy"
            >
              联网补取
            </button>
          </p>
          <p v-else class="fine">
            {{ raw.asOf }} · {{ source || '全新最低' }} 模拟价
            {{ forecast ? ' · 虚线用近 14 天的斜率外推，未经回测。' : '' }}
          </p>
          <template v-if="!s.sandbox">
            <details class="priceEvidence">
              <summary>
                <span>{{ stats?.advice || '需补充记录' }}</span
                ><small>{{ test?.ok ? '查看 7 天参考区间' : '不满足预测条件' }}</small>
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
                全部历史中，{{ coverage.seen }} 款有至少两个报价日，{{ coverage.fits }} 款可回测，{{
                  coverage.qualified
                }}
                款通过区间展示条件。
              </p>
            </details>
            <div class="rule"></div>
            <h3>我找到的到手价</h3>
            <p class="fine gapTop">
              按平台与成色留存最新一条。仅全新报价可以由你确认后用于装机；二手单独比较。
            </p>
            <form @submit.prevent="addPrice" class="row gapTop">
              <select v-model="brand" aria-label="报价平台">
                <option v-for="b in ['京东', '淘宝', '拼多多', '闲鱼', '线下']">{{ b }}</option>
              </select>
              <select v-model="condition" aria-label="成色">
                <option>全新</option>
                <option>二手</option>
              </select>
              <input
                class="grow"
                type="number"
                min=".01"
                max="999999"
                step=".01"
                placeholder="含运费的价格"
                required
                v-model.number="value"
              /><button class="primary">记一笔</button>
            </form>
            <div class="row rankrow" v-for="(r, i) in personal">
              <b>{{ r.channel }} · {{ r.condition }}</b
              ><small>{{ r.date }}</small
              ><strong>{{ money(r.price) }}</strong>
              <small v-if="floor === r.price && r.condition === '全新'">全新最低</small
              ><small v-if="r.condition === '二手' && isFinite(floor)"
                >比全新最低{{ r.price <= floor ? '少' : '多' }} {{ money(Math.abs(floor - r.price)) }}</small
              >
              <button v-if="r.condition === '全新'" class="text push" @click="usePrice(r)">按此价装机</button
              ><button aria-label="删除价格记录" @click="desk.stores[active.id].splice(i, 1)">
                <Trash2 />
              </button>
            </div>
            <p class="fine gapTop" v-if="active.custom">
              当前个人试算价 {{ money(active.price) }}。删除记录不会改动清单，<button
                class="text"
                @click="saveLocalPrice(active.id, '')"
              >
                恢复渠道价
              </button>
            </p>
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
        <section class="surface" v-if="!s.sandbox">
          <div class="row">
            <h3>追踪配件</h3>
            <small class="push">清单 {{ money(amount) }}</small>
          </div>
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
          <input v-model="query" class="full gapTop" placeholder="按型号筛选" aria-label="筛选雷达" />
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
          <div class="rule" />
          <h3>报价异动</h3>
          <small>对比各自最近两次有记录的报价</small>
          <button v-for="r in brief" class="raditem" @click="inspect(r.x)">
            <span
              >{{ r.x.title }}<small>较 {{ r.prev }}</small></span
            ><b :class="r.pct > 0 ? 'rise' : 'fall'">{{ r.pct > 0 ? '+' : '' }}{{ r.pct }}%</b>
          </button>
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
  font-size: 14px;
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
  border-radius: 7px;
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
.priceEvidence {
  padding: 13px 15px;
  background: var(--tint);
  border-radius: 10px;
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
