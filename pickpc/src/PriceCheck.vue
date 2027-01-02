<script setup>
import OnlineBill from './OnlineBill.vue';
import PriceTrail from './PriceTrail.vue';
import { computed, ref, watch, onUnmounted } from 'vue';
import {
  data,
  desk,
  s,
  parts,
  own,
  byId,
  history,
  today,
  report,
  go,
  see,
  download,
  note,
  o,
  catalog,
} from './state.js';
import { names, money, cats, clean, baselineReview } from './engine.js';
import { asOf, priceLedger, quoteRequest, ledgerText } from './evidence.js';
import { busy, sync, refresh, feed } from './priceSync.js';
import second from '../data/crosscheck.json';
import ReferenceQuote from './ReferenceQuote.vue';
const summary = ref(null);
import RetailBook from './RetailBook.vue';
import StorePlanner from './StorePlanner.vue';

const tab = ref(s.priceTab || 0);
const toolsOpen = ref(desk.expert || [1, 3].includes(tab.value));
const plannerOpened = ref(tab.value === 2);
watch(tab, (v) => {
  if (v === 2) plannerOpened.value = true;
});
s.priceTab = 0;
const ledger = computed(() => priceLedger(parts.value, own.value, history, second.rows, desk));
const archived = computed(
  () => ledger.value.purchases.filter((row) => data.value.merchantAudit?.models?.[row.id]).length
);
const checks = computed(() => data.value.audit);
const movement = computed(() => baselineReview(catalog.value));
const priced = computed(() => Object.values(checks.value.categories).reduce((n, c) => n + c.priced, 0));
const events = computed(() => {
  const date = today.value;
  return date && asOf(data.value.date);
});
const left = computed(() => Math.round((o.budget - ledger.value.subtotal) * 100) / 100);
const partial = computed(() => ledger.value.missing.length > 0 || !report.value.complete);
const selected = ref(''),
  category = ref(s.priceCat || ''),
  query = ref(''),
  pageSize = ref(10);
s.priceCat = '';
const related = computed(() => new Set(ledger.value.purchases.map((r) => r.id)));
const matched = computed(() =>
  second.rows
    .filter(
      (r) =>
        (!category.value || r.cat === category.value) &&
        (!query.value ||
          clean(r.name + ' ' + (r.sourceName || '') + ' ' + (r.pack || '')).includes(clean(query.value)))
    )
    .sort((a, b) => Number(related.value.has(b.id)) - Number(related.value.has(a.id)))
);
watch([category, query], () => (pageSize.value = 10));
function browse(cat) {
  s.cat = cat;
  s.search = '';
  s.filter = '';
  go('parts');
}
const copied = ref(false);
let copyTimer;
onUnmounted(() => clearTimeout(copyTimer));
async function copyList() {
  const txt = quoteRequest(ledger.value);
  try {
    await navigator.clipboard.writeText(txt);
    copied.value = true;
    clearTimeout(copyTimer);
    copyTimer = setTimeout(() => (copied.value = false), 1800);
    note('已复制待买型号与询价要求，未包含预算和个人信息。');
  } catch {
    download(txt, '发给商家的询价单.txt');
    note('已导出询价单，可打开后复制。');
  }
}
function downloadSource() {
  const d = data.value;
  const raw = {
    provider: 'https://diannaobaojia.com/llms.txt',
    updated: d.updated,
    notes: '未税渠道参考价，非最终售价。历史为本机已保存的渠道观测。',
    audit: d.audit,
    items: d.items,
    history: d.history,
    reference: second,
    datedComparisons: movement.value,
  };
  download(JSON.stringify(raw, null, 2), '装机雷达-公开报价-' + d.date + '.json', 'application/json');
}
const depth = computed(() => {
  const regular = catalog.value.filter((x) => x.verified && x.auto !== false && !x.used && x.channel > 0);
  return { all: regular.length, deep: regular.filter((x) => data.value.history[x.id]?.length >= 14).length };
});
const archiveCount = computed(() =>
  Object.fromEntries(
    cats.map((c) => [
      c,
      catalog.value.filter((x) => x.cat === c && (data.value.history[x.id]?.length || 0) > 1).length,
    ])
  )
);
</script>
<template>
  <div class="max page priceDesk">
    <div class="row pagehead">
      <div>
        <h1>整单核价</h1>
        <p>
          核对整套清单。<span v-if="data.merchantAudit?.models"
            >{{ data.merchantAudit.at?.slice(0, 10) }} 归档中，{{ ledger.purchases.length }} 件待购配件有
            {{ archived }} 件留有商家或供货记录。</span
          >
        </p>
      </div>
      <button
        v-if="!s.guide && ledger.lines.length"
        class="primary push saveQuote"
        @click="
          go('build');
          if (s.page === 'build') s.panel = 'save';
        "
      >
        核对后保存配置
      </button>
      <button
        class="outline backBench"
        :class="{ push: s.guide || !ledger.lines.length }"
        @click="go('build')"
      >
        回工作台 <ArrowRight />
      </button>
    </div>
    <div class="tabs pills row">
      <button
        v-for="[i, title] of [
          [0, '逐件核价'],
          [2, '多店比价'],
          [4, '我的到手价'],
        ]"
        :key="i"
        :class="{ active: tab === i }"
        :aria-pressed="tab === i"
        @click="tab = i"
      >
        {{ title }}
      </button>
      <button
        class="morePricing"
        :aria-expanded="toolsOpen"
        aria-controls="extraPricing"
        @click="toolsOpen = !toolsOpen"
      >
        更多工具 {{ toolsOpen ? '−' : '+' }}
      </button>
    </div>
    <div class="row priceRoute" id="extraPricing" v-show="toolsOpen">
      <button class="text" :aria-pressed="tab === 1" @click="tab = 1">第二份报价</button>
      <button class="text" :aria-pressed="tab === 3" @click="tab = 3">来源与覆盖</button>
      <button
        class="text"
        @click="
          s.sandbox = false;
          go('radar');
        "
      >
        单件查价
      </button>
      <button class="text" @click="go('check')">检查商家报价单</button>
    </div>
    <p v-if="!toolsOpen && [1, 3].includes(tab)" class="fine">
      {{ tab === 1 ? '正在查看第二份报价' : '正在查看来源与覆盖' }}
    </p>
    <div class="dateline" v-if="tab !== 2 && tab !== 4">
      <div>
        <span class="signal"></span>电脑报价网 · {{ data.updated.slice(0, 16) }} 更新
        <span class="since">{{ events }}</span> <small>未税渠道参考价，非最终售价</small>
      </div>
      <button class="text" @click="refresh" :disabled="busy || feed.offline">
        <RefreshCw :class="{ spin: busy }" />{{ busy ? '同步中' : '同步报价' }}
      </button>
    </div>
    <div v-else class="dateline personalOnly">
      <div>
        <span class="signal"></span>门店到手价 · 仅用你录入的金额 <small>不自动引用渠道价或历史低点</small>
      </div>
    </div>
    <p class="guide" v-if="tab !== 2 && tab !== 4 && (checks.warning || sync)" role="status">
      {{ checks.warning || sync }}
    </p>
    <button v-if="tab === 0" class="receiptCompact" @click="summary?.scrollIntoView({ block: 'center' })">
      <span
        >{{ partial ? '已知小计' : '采购参考合计' }}　<strong>{{ money(ledger.subtotal) }}</strong></span
      ><span>查看明细 <ChevronDown /></span>
    </button>
    <div v-if="tab === 0" class="priceGrid">
      <section class="sheet">
        <div class="sheetHead">
          <h2>当前配置核价清单</h2>
          <button
            class="text"
            @click="download(ledgerText(ledger, data, partial), '装机雷达-核价单-' + data.date + '.txt')"
            :disabled="!ledger.lines.length"
          >
            <Download />导出核价单
          </button>
        </div>
        <OnlineBill :lines="ledger.lines" />
        <div class="moneyLine head" aria-hidden="true">
          <span>品类与型号 · 默认渠道未税</span><span>近 30 日 / 最近涨跌</span><span>计入金额</span><i />
        </div>
        <div class="entry" v-for="r in ledger.lines" :key="r.x.id">
          <button
            class="moneyLine"
            :aria-expanded="selected === r.x.id"
            @click="selected = selected === r.x.id ? '' : r.x.id"
          >
            <span class="partName"
              ><Part :kind="r.x.cat" /><span
                ><small>{{ names[r.x.cat] }}</small
                ><b>{{ r.x.title }}</b
                ><small
                  v-if="r.warning || r.selected == null || r.personal || r.held || r.x.used || r.x.bulk"
                  class="flag"
                  >{{ r.label }} {{ r.warning ? '· 请核实' : '' }}</small
                ></span
              ></span
            >
            <span class="basis"><PriceTrail :item="r.x" /></span>
            <strong>{{ r.selected == null ? '待询' : r.held ? '—' : money(r.selected) }}</strong><ChevronDown
              class="down"
            />
          </button>
          <div v-if="selected === r.x.id" class="lineMore">
            <div class="row">
              <a :href="r.link" rel="noreferrer" target="_blank" class="text">查看渠道原页 <ArrowUpRight /></a
              ><span>{{ r.id }}</span
              ><button
                class="text"
                @click="
                  s.radarId = r.x.id;
                  s.sandbox = false;
                  go('radar');
                "
              >
                查这件的实时价 <ArrowRight />
              </button>
              <button class="text push" @click="see(r.x)">详情与个人报价 <ChevronRight /></button>
            </div>
            <p>
              {{ r.x.sourceName || r.x.name }} ·
              {{
                r.raw === null
                  ? r.x.ask || '暂无价格'
                  : r.qty > 1
                    ? money(r.raw / r.qty) + ' × ' + r.qty + ' 条 = ' + money(r.raw)
                    : money(r.raw)
              }}{{ r.points ? ' · ' + r.points + ' 个报价日' : '' }}
            </p>
            <p v-if="r.warning" class="flag">{{ r.warning }}</p>
            <p v-if="r.held">这件已由你标记为已有，不会重复计费。</p>
            <p v-else-if="r.store">
              采用 {{ r.store.date }} 在 {{ r.store.channel }} 记录的报价{{
                r.store.until ? '，有效期至 ' + r.store.until : ''
              }}。店铺信息只在本机保存。
            </p>
            <p v-else-if="r.personal">本机手填价格优先。原有渠道走势不会被改写。</p>
            <p v-if="r.refs.length" class="refHint">
              其他来源单列，价格不计入合计。不同包装、税费和起订量请分开核对。
            </p>
            <ReferenceQuote v-for="row in r.refs" :key="row.name + row.pack" :row="row" compact />
            <p v-if="!r.refs.length" class="refHint">归档中暂无其他同款，可点“查这件的实时价”再核对。</p>
          </div>
        </div>
        <div class="blank" v-if="!ledger.lines.length">
          还没有配件。<button class="text" @click="go('auto')">先生成一份配置 <ArrowRight /></button>
        </div>
      </section>
      <aside class="invoice" ref="summary">
        <div class="sumHead">
          <span>{{ partial ? '已知金额小计' : '采购参考合计' }}</span><small
            >{{ ledger.purchases.length }} 件待买</small
          >
        </div>
        <div class="ledgerTotal">{{ money(ledger.subtotal) }}</div>
        <div class="meter" aria-hidden="true">
          <i :style="{ width: Math.min(100, (ledger.subtotal / Math.max(1, o.budget)) * 100) + '%' }"></i>
        </div>
        <div class="sumHead budgetLine">
          <span>预算 {{ money(o.budget) }}</span
          ><span v-if="!partial">{{ left < 0 ? '已超出' : '余下' }} {{ money(Math.abs(left)) }}</span
          ><span v-else>还未配齐</span>
        </div>
        <ul>
          <li>
            按渠道参考价<span>{{ ledger.channel.length }} 件</span>
          </li>
          <li>
            已用个人报价<span>{{ ledger.manual.length }} 件</span>
          </li>
          <li>
            已有，不计费<span>{{ ledger.lines.length - ledger.purchases.length }} 件</span>
          </li>
        </ul>
        <p class="flag" v-if="ledger.warning.length">
          优先复核 {{ ledger.warning.map((r) => names[r.x.cat]).join('、') }} 的成色、版本或标价。
        </p>
        <p v-if="ledger.diff != null && ledger.manual.length">
          与全部按渠道报价相比，当前合计{{
            ledger.diff ? ' ' + (ledger.diff > 0 ? '高 ' : '低 ') + money(Math.abs(ledger.diff)) : '不变'
          }}。
        </p>
        <button
          class="compareLink tryStress"
          v-if="!partial && !report.errors.length"
          @click="
            s.simTab = '预算压力测试';
            s.reserveCash = 200;
            go('sim');
          "
        >
          <Activity /><span>留出 200 元，还够买吗？</span><ChevronRight />
        </button>
        <button class="compareLink" @click="tab = 1">
          <Scale /><span>{{
            ledger.coverage ? '有 ' + ledger.coverage + ' 件可看第二份报价' : '浏览其他商家的标价'
          }}</span
          ><ChevronRight />
        </button>
        <small>报价日期、包装或起订量可能不同。请向商家确认含税到手价。</small>
        <button class="primary full" :disabled="!ledger.purchases.length" @click="copyList">
          <Copy />{{ copied ? '已复制 ' + ledger.purchases.length + ' 件型号' : '复制询价单' }}
        </button>
        <p class="centered">只复制待买型号和询价要求，保留你的预算隐私。</p>
      </aside>
    </div>
    <section class="sheet otherQuotes" v-else-if="tab === 1">
      <div class="sheetHead">
        <div>
          <h2>供货商归档报价</h2>
          <p>同一型号优先。散片和原盒分开看，批量起订价不作单件零售价。</p>
        </div>
        <div class="priceFilters">
          <select aria-label="第二份报价品类" v-model="category">
            <option value="">全部品类</option>
            <option v-for="k in cats" :value="k">{{ names[k] }}</option>
          </select>
          <input
            v-model.trim="query"
            type="search"
            placeholder="输入型号或包装"
            aria-label="查找第二份报价"
            maxlength="80"
          />
        </div>
      </div>
      <div class="citation">
        金英科技 · 归档样本 · {{ second.rows.filter((x) => x.price).length }} 条有日期的标价。{{
          category === 'hdd' ? '机械盘只保留核对链接。' : '未绑定的型号仅供浏览。'
        }}
        不计入清单和走势。
      </div>
      <ReferenceQuote v-for="r in matched.slice(0, pageSize)" :key="r.name + r.pack" :row="r" />
      <div v-if="!matched.length" class="blank">
        未收录该款的第二份报价。<button
          class="text"
          @click="
            query = '';
            category = '';
          "
        >
          清除筛选
        </button>
      </div>
      <button class="soft full" v-else-if="matched.length > pageSize" @click="pageSize += 15">
        显示更多 · 还有 {{ matched.length - pageSize }} 条
      </button>
    </section>
    <RetailBook v-if="tab === 4" />
    <StorePlanner v-if="plannerOpened" v-show="tab === 2" />
    <section v-if="tab === 3" class="sheet sources">
      <div class="sheetHead">
        <div>
          <h2>{{ data.items.length.toLocaleString() }} 个条目，{{ priced.toLocaleString() }} 个有价</h2>
          <p>其余 {{ data.items.length - priced }} 条需询价或缺货，均不按零元计算。点击品类查原始记录。</p>
        </div>
        <button class="outline" @click="downloadSource"><Download />导出公开数据</button>
      </div>
      <button class="text" @click="go('coverage')">查看厂商与品类覆盖 <ChevronRight /></button>
      <div class="healthPanel">
        <div>
          <strong>{{ depth.deep }} / {{ depth.all }}</strong
          ><span>自动候选有至少 14 个实际报价日</span>
        </div>
        <div v-if="checks.archive">
          <strong>{{ checks.archive.points.toLocaleString() }}</strong><span>随包历史观测点</span>
        </div>
        <div v-if="checks.spotCheck">
          <strong>{{ checks.spotCheck.count }} 款</strong><span>本批目录与同源详情抽查</span>
        </div>
      </div>
      <details class="compareAudit" v-if="movement.compared">
        <summary>
          涨跌按哪一天算？<span
            >{{ movement.compared }} 款可核对 · {{ movement.different }} 款参照价不同</span
          >
        </summary>
        <p>
          以最近两个有日期的报价为准。原页另给了一个没有明确日期的“上一报价”，{{ movement.direction }}
          款会因此改变涨、跌或持平的判断。只有单日记录时不推断涨跌。
        </p>
        <div v-if="movement.rows.length" class="auditChanges">
          <div class="auditProduct header">
            <span>型号</span><span>原页上一报价</span><span>最近有价日</span><span>本次渠道价</span>
          </div>
          <button v-for="row in movement.rows" class="auditProduct" :key="row.id" @click="see(byId[row.id])">
            <span>{{ row.name }} <ChevronRight /></span>
            <span>{{ money(row.field) }}</span>
            <span
              >{{ money(row.observed) }}<small>{{ row.previousDay }}</small></span
            >
            <strong
              >{{ money(row.channel)
              }}<small :class="{ rise: row.delta > 0, fall: row.delta < 0 }"
                >{{ row.delta > 0 ? '+' : '' }}{{ row.delta === 0 ? '持平' : row.delta + ' 元' }}</small
              ></strong
            >
          </button>
        </div>
      </details>
      <div class="sourceLine head">
        <span>品类</span><span>已报价 / 总数</span><span>待询或缺货</span><span>多日记录</span>
      </div>
      <button class="sourceLine" v-for="(r, k) in checks.categories" @click="browse(k)">
        <span>{{ names[k] }} <ChevronRight /></span
        ><span
          >{{ r.priced }} / {{ r.total }} <i><b :style="{ width: (100 * r.priced) / r.total + '%' }" /></i
        ></span>
        <span>{{ r.unavailable }}</span><span>{{ archiveCount[k] }} 款</span>
      </button>
      <div class="auditNote">
        <p v-if="checks.spotCheck">
          <b>本批抽查 {{ checks.spotCheck.count }} 款</b> ·
          {{ checks.spotCheck.overlap }} 个重叠日期价格一致。抽查对照同源详情，不能证明实际成交。
        </p>
        <p v-if="checks.checkedAt">
          目录核对于
          {{
            checks.checkedAt.replace('T', ' ').slice(0, 19)
          }}（北京时间）。检查分类条数、编号、日期、金额与价格区间。仅说明与本批来源一致。
        </p>
        <p v-else>当前为本机缓存，未找到对应的核对时间，请先同步报价。</p>
        <p v-if="checks.archive">
          随程序附带的存档覆盖 {{ checks.archive.products }} 款、{{
            checks.archive.points.toLocaleString()
          }}
          个价格点。历史按有报价的日期展示，未给缺失日期填价。<span v-if="checks.origins?.carried"
            >已有 {{ checks.origins.carried }} 款延续历史，其余来自核对过的完整目录。</span
          ><span v-if="checks.origins?.item"
            >其中 {{ checks.origins.item }} 款单独查询，{{
              checks.origins['same-day-item-cache']
            }}
            款复用同日缓存。</span
          >
        </p>
        <p>
          导出仅含公开报价、来源和校验摘要。个人清单、设备信息与零售记录不会写入。<a
            href="https://diannaobaojia.com/llms.txt"
            rel="noreferrer"
            target="_blank"
            class="text"
            >查看原始字段说明 <ArrowUpRight
          /></a>
        </p>
      </div>
    </section>
  </div>
</template>
<style scoped>
.priceRoute {
  gap: 16px;
  margin-bottom: 12px;
  flex-wrap: wrap;
}
.priceRoute button {
  font-size: var(--t-sm);
  min-height: 32px;
}
.priceRoute button[aria-pressed='true'] {
  text-decoration: underline;
  text-underline-offset: 4px;
  font-weight: 700;
}
.priceDesk .tabs .morePricing {
  margin-left: auto;
}
@media (max-width: 700px) {
  .priceDesk .tabs .morePricing,
  .priceDesk .saveQuote {
    margin-left: 0;
  }
  .priceDesk .saveQuote {
    font-size: var(--t-sm);
    min-height: 38px;
    padding: 6px 12px;
  }
}

.priceDesk {
  max-width: 1170px;
}
.priceDesk p {
  color: var(--mute);
  margin: 4px 0;
  font-size: var(--t-base);
  line-height: 1.7;
}
.priceDesk .pagehead p {
  font-size: var(--t-base);
}
.dateline,
.sheetHead,
.sumHead {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  flex-wrap: wrap;
}
.dateline {
  margin: 13px 0 20px;
  color: var(--mute);
  font-size: var(--t-base);
}
.dateline > div {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.dateline .since {
  font-weight: 600;
  color: var(--accent);
}
.dateline small {
  border-left: 1px solid var(--line);
  margin-left: 4px;
  padding-left: 12px;
}
.signal {
  width: 7px;
  height: 7px;
  display: inline-block;
  background: var(--accent);
  border-radius: var(--r-full);
}
.priceGrid {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 333px;
  align-items: start;
  gap: 24px;
}
.sheet,
.invoice {
  min-width: 0;
  border: 1px solid var(--line);
  border-radius: var(--r-lg);
  background: var(--paper);
  padding: 22px 26px;
}
.sheetHead {
  margin-bottom: 14px;
}
.sheetHead h2 {
  margin: 0;
}
.invoice {
  position: sticky;
  top: 98px;
  overflow: hidden;
  background: linear-gradient(165deg, color-mix(in srgb, var(--tint) 80%, var(--paper)), var(--paper) 68%);
  border-color: color-mix(in srgb, var(--accent) 15%, var(--line));
  padding: 25px 24px 18px;
}
.invoice .sumHead {
  font-weight: 600;
}
.invoice .budgetLine {
  font-size: var(--t-base);
  font-weight: 500;
}
.ledgerTotal {
  font-size: var(--t-3xl);
  font-weight: 750;
  line-height: 1.32;
  letter-spacing: -0.045em;
  color: var(--accent);
  padding: 4px 0;
  overflow-wrap: anywhere;
}
.meter,
.sourceLine i {
  background: color-mix(in srgb, var(--accent) 14%, transparent);
  height: 5px;
  border-radius: var(--r-md);
  overflow: hidden;
}
.meter {
  margin: 11px 0 10px;
}
.meter i,
.sourceLine i b {
  display: block;
  height: 100%;
  border-radius: inherit;
  background: var(--accent);
}
.invoice ul {
  list-style: none;
  border-block: 1px dashed color-mix(in srgb, var(--mute) 42%, transparent);
  padding: 13px 0;
  margin: 19px 0 13px;
}
.invoice li {
  display: flex;
  justify-content: space-between;
  padding: 4px 0;
  color: var(--mute);
  font-size: var(--t-base);
}
.invoice li span {
  color: var(--ink);
  font-weight: 600;
}
.invoice .primary {
  margin: 18px 0 6px;
  min-height: 47px;
}
.invoice .centered {
  font-size: var(--t-sm);
  text-align: center;
}
.compareLink {
  font-weight: 650;
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  padding: 8px 0;
  margin-bottom: 3px;
  color: var(--accent);
  text-align: left;
}
.compareLink svg:last-child {
  margin-left: auto;
}
.moneyLine {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 155px 98px 16px;
  gap: 12px;
  width: 100%;
  align-items: center;
  text-align: left;
  min-height: 75px;
  padding: 12px 4px;
  border-radius: var(--r-sm);
}
.entry {
  border-top: 1px solid var(--line);
}
.moneyLine.head,
.sourceLine.head {
  min-height: unset;
  color: var(--mute);
  font-size: var(--t-sm);
  padding-block: 9px;
}
.moneyLine > strong,
.moneyLine.head span:nth-child(3) {
  text-align: right;
  overflow-wrap: anywhere;
}
.moneyLine .basis {
  font-size: var(--t-base);
  color: var(--mute);
}
.moneyLine .basis.local {
  color: var(--accent);
  font-weight: 650;
}
.moneyLine .basis.review,
.priceDesk .flag {
  color: var(--warn);
}
.moneyLine .partName {
  display: flex;
  gap: 14px;
  align-items: center;
  min-width: 0;
}
.partName b {
  display: block;
  line-height: 1.5;
  overflow-wrap: anywhere;
  font-size: var(--t-base);
}
.partName :deep(.part) {
  flex: 0 0 46px;
  width: 46px;
  height: 46px;
}
.down {
  transition: transform 0.2s;
  width: 16px;
  color: var(--mute);
}
.moneyLine[aria-expanded='true'] .down {
  transform: rotate(180deg);
}
button.moneyLine:hover,
button.sourceLine:hover {
  background: var(--bg);
}
.lineMore {
  margin: 0 0 16px;
  padding: 13px 17px;
  border: 1px solid var(--line);
  border-radius: var(--r-md);
  background: var(--bg);
  font-size: var(--t-base);
  overflow-wrap: anywhere;
}
.lineMore .row {
  gap: 8px;
}
.lineMore .row span {
  font-size: var(--t-sm);
  color: var(--mute);
  font-variant-numeric: tabular-nums;
}
.lineMore .refHint {
  font-size: var(--t-sm);
  margin: 12px 0 8px;
}
.priceFilters {
  display: flex;
  gap: 10px;
  flex-wrap: wrap;
}
.priceFilters input {
  width: 200px;
}
.priceFilters select {
  width: 132px;
}
.citation {
  font-size: var(--t-base);
  border-radius: var(--r-md);
  background: var(--tint);
  margin-bottom: 15px;
  padding: 12px 16px;
}
.sourceLine {
  display: grid;
  grid-template-columns: 1fr 1.45fr 1fr 1fr;
  align-items: center;
  padding: 12px 4px;
  border-top: 1px solid var(--line);
  width: 100%;
  text-align: left;
}
.sourceLine span:first-child {
  font-weight: 600;
  display: flex;
  align-items: center;
  gap: 7px;
}
.sourceLine span:last-child {
  text-align: right;
}
.sourceLine span:nth-child(3) {
  text-align: center;
}
.sourceLine svg {
  color: var(--mute);
  width: 15px;
}
.sourceLine i {
  display: inline-block;
  vertical-align: middle;
  width: 35%;
  margin-left: 14px;
}
.auditNote {
  margin-top: 10px;
  padding-top: 14px;
  border-top: 1px dashed var(--line);
}
.spin {
  animation: rotor 1.4s linear infinite;
}
@keyframes rotor {
  to {
    transform: rotate(360deg);
  }
}
@media (max-width: 1050px) {
  .priceGrid {
    grid-template-columns: minmax(0, 1fr) 280px;
    gap: 16px;
  }
  .moneyLine {
    grid-template-columns: minmax(0, 1fr) 84px 82px 15px;
    gap: 8px;
  }
  .sheet,
  .invoice {
    padding: 18px;
  }
}
@media (max-width: 850px) {
  .priceGrid {
    grid-template-columns: minmax(0, 1fr);
  }
  .invoice {
    position: static;
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 0 18px;
  }
  .invoice > * {
    grid-column: 1;
  }
  .invoice .compareLink,
  .invoice > small,
  .invoice > .primary,
  .invoice > .centered {
    grid-column: 2;
  }
  .invoice .compareLink {
    grid-row: 1;
  }
  .invoice > small {
    grid-row: 2/4;
  }
  .invoice > .primary {
    grid-row: 4;
  }
  .invoice > .centered {
    grid-row: 5;
  }
  .dateline {
    align-items: start;
  }
  .dateline > div {
    flex: 1;
  }
  .dateline small {
    border: 0;
    margin: 0;
    padding: 0;
  }
  .moneyLine {
    min-height: 65px;
  }
}
@media (max-width: 600px) {
  .priceDesk .pagehead p {
    font-size: var(--t-base);
  }
  .dateline,
  .priceDesk p,
  .citation {
    font-size: var(--t-sm);
  }
  .dateline {
    gap: 4px;
    margin-top: 10px;
  }
  .dateline > div {
    gap: 3px 6px;
  }
  .dateline .signal {
    display: none;
  }
  .dateline .since {
    font-size: var(--t-sm);
  }
  .dateline small {
    font-size: var(--t-sm);
  }
  .dateline button {
    min-height: 44px;
  }
  .invoice {
    display: block;
  }
  .sheet {
    padding: 15px;
    border-radius: var(--r-md);
  }
  .priceDesk .sheetHead {
    gap: 8px;
    margin-bottom: 10px;
  }
  .moneyLine.head {
    display: none;
  }
  .moneyLine {
    grid-template-columns: minmax(0, 1fr) auto 14px;
    grid-template-rows: auto auto;
    gap: 1px 6px;
    padding: 13px 0;
  }
  .moneyLine .partName {
    grid-row: 1/3;
    gap: 8px;
  }
  .moneyLine .partName :deep(.part) {
    width: 35px;
    flex-basis: 35px;
    height: 35px;
  }
  .moneyLine .partName b {
    font-size: var(--t-base);
  }
  .moneyLine .basis {
    grid-row: 2;
    grid-column: 2;
    text-align: right;
    font-size: var(--t-sm);
    align-self: start;
  }
  .moneyLine strong {
    grid-row: 1;
    grid-column: 2;
    align-self: end;
    font-size: var(--t-base);
  }
  .down {
    grid-column: 3;
    grid-row: 1/3;
  }
  .lineMore {
    padding: 12px;
  }
  .lineMore .push {
    margin-left: 0;
  }
  .priceFilters {
    display: grid;
    grid-template-columns: 110px minmax(0, 1fr);
    width: 100%;
    gap: 8px;
  }
  .priceFilters select,
  .priceFilters input {
    width: 100%;
    min-width: 0;
  }
  .sourceLine,
  .sourceLine.head {
    font-size: var(--t-sm);
    grid-template-columns: 1.05fr 1.14fr 1fr 0.85fr;
  }
  .sourceLine span:first-child {
    gap: 1px;
  }
  .sourceLine svg {
    width: 11px;
  }
  .sourceLine i {
    display: none;
  }
}
@media (max-width: 365px) {
  .moneyLine .partName :deep(.part),
  .sourceLine svg {
    display: none;
  }
  .sourceLine {
    padding-inline: 0;
  }
  .priceDesk .tabs {
    gap: 2px;
  }
  .priceDesk .tabs button {
    padding: 7px;
    font-size: var(--t-sm);
  }
}
.receiptCompact {
  display: none;
}
@media (max-width: 850px) {
  .receiptCompact {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 7px;
    padding: 11px 15px;
    border-radius: var(--r-md);
    background: var(--tint);
    color: var(--accent);
    width: 100%;
    font-size: var(--t-sm);
    margin: 0 0 13px;
    text-align: left;
  }
  .receiptCompact strong {
    font-size: var(--t-md);
    line-height: 1.3;
    overflow-wrap: anywhere;
  }
  .receiptCompact span:last-child {
    display: flex;
    align-items: center;
    white-space: nowrap;
  }
  .receiptCompact svg {
    width: 15px;
  }
}
@media (max-width: 600px) {
  .priceDesk .pagehead {
    position: relative;
    margin-bottom: 16px;
  }
  .priceDesk .pagehead h1 {
    padding-right: 116px;
  }
  .priceDesk .backBench {
    position: absolute;
    top: 0;
    right: 0;
    min-height: 37px;
    padding-inline: 12px;
    font-size: var(--t-sm);
  }
  .priceDesk .pagehead p {
    margin-top: 8px;
  }
  .priceDesk .priceFilters select {
    padding-inline: 8px;
    min-width: 105px;
  }
  .priceDesk .priceFilters input {
    font-size: var(--t-base);
    padding-inline: 9px;
  }
  .priceDesk .dateline {
    margin-bottom: 12px;
  }
  .priceDesk .priceFilters {
    margin-block: 6px;
  }
}
@media (max-width: 539px) {
  .priceDesk .tabs {
    display: flex;
    flex-wrap: nowrap;
    overflow-x: auto;
    scrollbar-width: none;
    gap: 8px;
    padding-bottom: 4px;
  }
  .priceDesk .tabs button {
    flex: none;
    white-space: nowrap;
    min-height: 38px;
    padding: 7px 14px;
  }
}
.compareAudit {
  background: var(--tint);
  padding: 12px 17px;
  border-radius: var(--r-md);
  margin: 10px 0 16px;
}
.compareAudit summary {
  font-size: var(--t-base);
  color: var(--accent);
  font-weight: 650;
  cursor: pointer;
  line-height: 1.8;
}
.compareAudit summary span {
  display: inline-block;
  margin-left: 12px;
  font-size: var(--t-sm);
  font-weight: 500;
}
.compareAudit p {
  color: var(--ink);
  font-size: var(--t-sm);
}
.auditChanges {
  background: var(--paper);
  border-radius: var(--r-sm);
  padding-inline: 14px;
  margin-top: 10px;
  max-height: 385px;
  overflow: auto;
  overscroll-behavior: contain;
}
.auditProduct {
  display: grid;
  width: 100%;
  gap: 10px;
  align-items: center;
  grid-template-columns: minmax(0, 1.8fr) repeat(3, 1fr);
  text-align: right;
  padding: 10px 1px;
  border-bottom: 1px solid var(--line);
  overflow-wrap: anywhere;
  font-size: var(--t-base);
}
.auditProduct span:first-child {
  text-align: left;
}
.auditProduct svg {
  width: 14px;
  color: var(--mute);
  vertical-align: middle;
}
.auditProduct.header {
  font-size: var(--t-sm);
  color: var(--mute);
  position: sticky;
  top: 0;
  background: var(--paper);
}
.auditProduct small {
  display: block;
  font-weight: 500;
}
button.auditProduct:hover {
  background: var(--bg);
}
@media (max-width: 600px) {
  .compareAudit {
    padding: 10px 9px;
  }
  .compareAudit summary span {
    margin-left: 0;
    display: block;
  }
  .auditChanges {
    padding-inline: 8px;
  }
  .auditProduct {
    grid-template-columns: repeat(3, minmax(0, 1fr));
    font-size: var(--t-sm);
    gap: 5px;
  }
  .auditProduct span:first-child {
    font-weight: 600;
    grid-column: 1/-1;
  }
  .auditProduct.header span:first-child {
    display: none;
  }
  .auditProduct.header,
  .auditProduct small {
    font-size: var(--t-xs);
  }
}
</style>
