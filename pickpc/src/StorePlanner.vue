<script setup>
import { ask } from './confirmation';
import { computed, ref, watch } from 'vue';
import { s, desk, today, parts, own, note, download, see, report, o } from './state.js';
import { money, names, cats } from './engine.js';
import { validUnit } from './input.js';
import { optimizeOrders, orderText, storeRows, sameTerms } from './split.js';
import StoreBook from './StoreBook.vue';
const items = computed(() =>
  cats.flatMap((k) => (parts.value[k] && own.value[k] !== parts.value[k].id ? [parts.value[k]] : []))
);
const records = computed(() => storeRows(items.value, desk.stores, today.value));
const summary = ref(null);
const source = ref(records.value.length ? 'saved' : 'input');
const fromSaved = computed(() => source.value === 'saved');
const drafts = ref(
  ['店铺 A', '店铺 B', '店铺 C'].map((label, i) => ({ key: 'quick-' + i, label, prices: {} }))
);
if (s.orderSeed) {
  source.value = 'input';
  drafts.value[0] = { key: 'import', label: '已核报价', prices: { ...s.orderSeed } };
  s.orderSeed = null;
}
const count = ref(2),
  limit = ref(2),
  extra = ref(0),
  together = ref(false),
  confirmed = ref(false);
const region = ref(''),
  choices = ref({});
const regions = computed(() => [...new Set(records.value.map(({ offer }) => offer.region))]);
watch(
  regions,
  (r) => {
    if (!r.includes(region.value)) region.value = r[0] || '';
  },
  { immediate: true }
);
const terms = computed(() => sameTerms(items.value, records.value, region.value, choices.value));
const vendors = computed(() => (fromSaved.value ? terms.value.vendors : drafts.value.slice(0, count.value)));
const ambiguous = computed(() => fromSaved.value && terms.value.collisions.some((x) => !x.ready));
const available = computed(
  () => items.value.filter((x) => vendors.value.some((v) => validUnit(v.prices[x.id]))).length
);
const ordering = computed(() => {
  if (ambiguous.value) return { problem: '有多个包装版本，请先选择要比的包装。' };
  return optimizeOrders(items.value, vendors.value, {
    limit: confirmed.value ? limit.value : 1,
    fee: confirmed.value ? extra.value : 0,
    together: confirmed.value && together.value,
  });
});
const winner = computed(() => ordering.value.winner);
const hasBoard = computed(
  () => items.value.some((x) => x.cat === 'cpu') && items.value.some((x) => x.cat === 'mb')
);
const selectedByItem = computed(() =>
  Object.fromEntries(
    (winner.value?.orders || []).flatMap((g) => g.lines.map(({ item }) => [item.id, g.index]))
  )
);
const regionName = computed(() => (fromSaved.value ? region.value || '未标地区' : '手工试算'));
const reportName = computed(() => (fromSaved.value ? '已记录的门店报价' : '临时填写的到手价'));
watch(
  [
    source,
    region,
    () => items.value.map((x) => x.id).join(','),
    () => JSON.stringify(choices.value),
    () => JSON.stringify(records.value),
    () => JSON.stringify(drafts.value),
    count,
  ],
  () => (confirmed.value = false)
);
watch(region, () => (choices.value = {}));
async function clearDrafts() {
  if (!drafts.value.some((x) => Object.values(x.prices).some(Boolean))) return;
  if (
    !(await ask(
      '清空试填价格',
      '清空试填',
      '清空本次试填的价格？已保存的门店报价不会改变，试填内容无法恢复。',
      true
    ))
  )
    return;
  for (const v of drafts.value) v.prices = {};
}
function flag(value) {
  return value !== undefined && value !== '' && !validUnit(value);
}
function exportOrder() {
  if (!winner.value) return;
  const text = orderText(ordering.value, {
    date: today.value,
    label: reportName.value,
    region: fromSaved.value ? regionName.value : '',
    fee: confirmed.value ? extra.value : 0,
    together: confirmed.value && together.value && hasBoard.value,
  });
  download(text, '分店采购草稿-' + today.value + '.txt');
  note('已下载到本机，包含手填店名和价格。');
}
function pasteColumn(e, v, index) {
  const text = e.clipboardData?.getData('text/plain');
  if (!text || !/\r|\n|\t/.test(text)) return;
  e.preventDefault();
  const values = text
    .replace(/\r/g, '')
    .replace(/\n$/, '')
    .split('\n')
    .map((x) => x.trim().replace(/^[¥￥]\s*/, ''));
  if (values.length > items.value.length - index || values.some((x) => x !== '' && !validUnit(x)))
    return note('请从表格复制单列金额，每行一个。仅接受两位以内小数。');
  values.forEach((x, i) => (v.prices[items.value[i + index].id] = x));
  note('已填入 ' + values.length + ' 行，请核对型号与顺序。');
}
</script>
<template>
  <div class="orderDesk">
    <section class="pane">
      <div class="shopHeading">
        <div>
          <h2>分开买，能省多少？</h2>
          <p>同一份清单，对比一家买齐和分店采购。</p>
        </div>
        <div class="modes">
          <button :aria-pressed="!fromSaved" @click="source = 'input'">手工试算</button>
          <button :aria-pressed="fromSaved" @click="source = 'saved'">已存报价</button>
        </div>
      </div>
      <p class="caution" v-if="report.errors.length || !report.complete">
        清单还有冲突或待核项。以下只比较已列的待购件，不代表可以直接装机。
      </p>
      <template v-if="!fromSaved">
        <div class="manualHeader">
          <p>填同一版本的全新现货到手价。可从表格复制一列金额，缺价留空。离开报价核对页后清除。</p>
          <button class="text" @click="count = count === 2 ? 3 : 2">
            {{ count === 2 ? '+ 第三家' : '收起第三家' }}
          </button>
        </div>
        <div class="orderTable" :class="{ three: count === 3 }">
          <div class="orderRow orderHead">
            <span>待购配件</span>
            <label v-for="(v, i) in vendors" :key="v.key"
              ><input
                v-model.trim="v.label"
                maxlength="36"
                :aria-label="'店铺 ' + (i + 1) + ' 名称'"
                placeholder="填店名"
            /></label>
          </div>
          <div class="orderRow" v-for="(item, j) in items" :key="item.id">
            <button class="orderPart" :title="item.name" @click="see(item)">
              <small>{{ names[item.cat] }}</small><b>{{ item.title }}</b
              ><small v-if="item.quantity === 2">请填两条合计</small>
            </button>
            <label v-for="(v, i) in vendors" :key="v.key" :class="{ chosen: selectedByItem[item.id] === i }">
              <input
                inputmode="decimal"
                :value="v.prices[item.id] || ''"
                @input="v.prices[item.id] = $event.target.value.trim()"
                @paste="pasteColumn($event, v, j)"
                :aria-invalid="flag(v.prices[item.id])"
                :aria-label="'第' + (i + 1) + '家' + names[item.cat] + '到手价'"
                placeholder="—"
                maxlength="12"
              />
              <Check v-if="selectedByItem[item.id] === i" />
            </label>
          </div>
        </div>
        <button class="jumpOrder" @click="summary?.scrollIntoView({ block: 'start' })">
          {{ winner ? '合计 ' + money(winner.total) : '已报 ' + available + ' / ' + items.length + ' 件' }} ·
          查看采购小计 <ChevronDown />
        </button>
        <div class="manualFoot">
          <small>仅试算，不写入行情和个人报价。</small
          ><button class="text" @click="clearDrafts">清空试填</button>
        </div>
      </template>
      <template v-else>
        <StoreBook expandable />
        <div class="filtersRegion" v-if="records.length">
          <label
            >购买地区<select aria-label="购买地区" v-model="region">
              <option v-for="k in regions" :value="k">{{ k || '未标地区' }}</option>
            </select></label
          >
          <label v-for="{ item, packs } in terms.collisions"
            >{{ names[item.cat] }}包装<select
              v-model="choices[item.id]"
              :aria-label="names[item.cat] + '包装筛选'"
            >
              <option :value="undefined">请选择</option>
              <option v-for="k in packs">{{ k }}</option>
            </select></label
          >
        </div>
        <p>
          仅比较同一地区、商家名称明确的全新在售报价。排除已过期和库存待确认记录。无有效期的标价，请先向门店复核。
        </p>
        <p class="caution" v-if="!records.length">
          本机还没有符合条件的门店记录。可导入整单模板，或切换到手工试算。
        </p>
      </template>
    </section>
    <aside class="pane orderResult" ref="summary">
      <div class="row">
        <h3>采购小计</h3>
        <small class="push">已报 {{ available }} / {{ items.length }} 件</small>
      </div>
      <label class="splitConfirm"
        ><input type="checkbox" v-model="confirmed" /> 可分开购买，运费和优惠已按单件核实</label
      >
      <div class="splitControls" v-if="confirmed">
        <label
          >最多买几家<select v-model.number="limit" aria-label="最多买几家">
            <option v-for="v in [1, 2, 3]" :value="v">{{ v }} 家</option>
          </select></label
        >
        <label
          >每多一家另计（元）<input
            type="number"
            min="0"
            max="999999.99"
            step="0.01"
            aria-label="每多一家额外开销"
            v-model.number="extra"
        /></label>
        <label v-if="hasBoard" class="sameBoard"
          ><input type="checkbox" v-model="together" />处理器和主板在同一家买</label
        >
      </div>
      <p v-else>先比较单店总价，确认独买条件后再计算拆单。</p>
      <div v-if="!winner" role="status" class="orderPending">
        <strong>{{ ordering.problem }}</strong>
        <p v-if="ordering.missing">{{ ordering.missing.map((x) => names[x.cat]).join('、') }}</p>
        <p>不会把渠道价、历史低点或缺货价补进来。</p>
      </div>
      <template v-else>
        <div class="winner" aria-live="polite">
          <small>{{ winner.count === 1 ? '一家买齐' : winner.count + ' 家分开买' }} · {{ regionName }}</small>
          <strong>{{ money(winner.total) }}</strong>
          <div v-if="ordering.gain > 0">比一家买齐省 {{ money(ordering.gain) }}</div>
          <div v-else-if="!ordering.single">没有一家报齐，无法比较单店差额</div>
          <div v-else-if="confirmed && limit > 1">在当前条件下，一家买齐更合算</div>
          <div v-else>按已有完整单店报价比较</div>
          <p>货款 {{ money(winner.price) }} ＋ 额外开销 {{ money(winner.fee) }}</p>
          <p>
            {{ winner.total > o.budget ? '超出总预算 ' : '距总预算还剩 '
            }}{{ money(Math.abs(o.budget - winner.total)) }}
          </p>
        </div>
        <div class="orderLevels" v-if="ordering.levels.length > 1">
          <div v-for="v in ordering.levels" :class="{ winning: v.count === winner.count }">
            <span>{{ v.count }} 家采购</span><b>{{ money(v.total) }}</b>
          </div>
          <small v-if="ordering.breakEven"
            >多去一家花费不超过 {{ money(ordering.breakEven) }}，拆单才更便宜。</small
          >
        </div>
        <div class="orderLines" v-for="order in winner.orders">
          <div>
            <b>{{ order.label }}</b><span>{{ money(order.total) }}</span>
          </div>
          <p>{{ order.lines.map((x) => names[x.item.cat]).join('、') }}</p>
          <details v-if="fromSaved">
            <summary>核对包装、单价和有效期</summary>
            <p v-for="r in order.lines" class="quoteLine">
              <b>{{ names[r.item.cat] }} {{ money(r.price) }}</b> · {{ r.offer?.pack || '包装待核' }} ·
              {{ r.offer?.date }} 记{{ r.offer?.until ? '，有效至 ' + r.offer.until : '，未标有效期' }}。
            </p>
          </details>
        </div>
        <button class="primary full" @click="exportOrder"><Download />下载采购草稿</button>
        <small>只按你提供的报价比较。未考虑未确认的券和返利，下载不会更改工作台。</small>
      </template>
    </aside>
  </div>
</template>
<style scoped>
.orderDesk {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(315px, 0.52fr);
  align-items: start;
  gap: 22px;
}
.pane {
  padding: 24px;
  background: var(--paper);
  border: 1px solid var(--line);
  border-radius: var(--r-lg);
  min-width: 0;
  overflow-wrap: anywhere;
}
.orderDesk p,
.orderDesk small {
  font-size: var(--t-sm);
  color: var(--mute);
  line-height: 1.7;
  margin: 3px 0;
}
.shopHeading,
.manualFoot,
.manualHeader,
.orderLevels > div,
.orderLines > div {
  display: flex;
  align-items: center;
  gap: 10px;
  justify-content: space-between;
  flex-wrap: wrap;
}
.shopHeading h2,
.orderResult h3 {
  margin: 0;
}
.orderResult h3 {
  font-size: var(--t-lg);
}
.modes {
  display: flex;
  padding: 4px;
  gap: 4px;
  background: var(--bg);
  border-radius: var(--r-md);
}
.modes button {
  font-size: var(--t-base);
  padding: 8px 13px;
  border-radius: var(--r-sm);
}
.modes button[aria-pressed='true'] {
  background: var(--tint);
  color: var(--accent);
  font-weight: 650;
}
.manualHeader {
  margin: 16px 0 8px;
  padding: 12px 16px;
  background: var(--bg);
  border-radius: var(--r-md);
}
.manualHeader p {
  flex: 1 1 200px;
}
.manualFoot {
  margin-top: 14px;
}
.orderDesk .caution {
  background: var(--sand);
  color: var(--warn);
  padding: 12px 14px;
  border-radius: var(--r-md);
  margin-top: 12px;
}
.orderTable {
  --n: 2;
}
.orderTable.three {
  --n: 3;
}
.orderRow {
  display: grid;
  grid-template-columns: minmax(0, 1fr) repeat(var(--n), minmax(100px, 18%));
  align-items: center;
  gap: 14px;
  min-height: 70px;
  border-bottom: 1px solid var(--line);
  padding: 10px 0;
}
.orderHead {
  font-size: var(--t-base);
  color: var(--mute);
  min-height: 52px;
}
.orderPart {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  font-size: var(--t-base);
  line-height: 1.45;
  text-align: left;
  overflow-wrap: anywhere;
}
.orderPart:hover b {
  color: var(--accent);
}
.orderPart small {
  margin: 0;
}
.orderRow label {
  display: block;
  position: relative;
  min-width: 0;
}
.orderRow input {
  width: 100%;
  min-width: 0;
  padding: 9px 12px;
  min-height: 43px;
  font-size: var(--t-base);
  font-weight: 550;
  text-align: right;
}
.orderRow label.chosen input {
  color: var(--accent);
  background: var(--tint);
  border-color: color-mix(in srgb, var(--accent) 60%, var(--tint));
  padding-left: 23px;
}
.chosen svg {
  position: absolute;
  top: calc(50% - 8px);
  left: 6px;
  width: 15px;
  height: 16px;
  color: var(--accent);
  pointer-events: none;
}
.orderRow input[aria-invalid='true'] {
  background: var(--sand);
  border-color: var(--warn);
}
.orderHead input {
  background: var(--bg);
  border: 1px solid transparent;
  text-align: center;
  font-size: var(--t-base);
}
.orderResult {
  position: sticky;
  top: 96px;
}
.splitConfirm,
.sameBoard {
  display: flex;
  gap: 10px;
  font-size: var(--t-base);
  align-items: flex-start;
  cursor: pointer;
}
.splitConfirm {
  margin: 14px 0 9px;
}
.splitConfirm input,
.sameBoard input {
  margin: 3px 0 0;
  flex: none;
}
.splitControls,
.filtersRegion {
  display: grid;
  grid-template-columns: 1fr 1.2fr;
  gap: 12px;
  margin: 15px 0;
}
.splitControls label,
.filtersRegion label {
  font-size: var(--t-sm);
  color: var(--mute);
  min-width: 0;
}
.splitControls select,
.splitControls input[type='number'],
.filtersRegion select {
  display: block;
  width: 100%;
  min-width: 0;
  margin-top: 6px;
  color: var(--ink);
}
.sameBoard {
  grid-column: 1/-1;
}
.orderPending,
.winner {
  margin-top: 18px;
  background: var(--bg);
  border-radius: var(--r-md);
  padding: 20px;
}
.orderPending strong {
  font-size: var(--t-base);
}
.orderPending p {
  margin-top: 8px;
}
.winner {
  background: var(--midnight);
  color: var(--white);
  margin-bottom: 12px;
}
.winner strong {
  font-size: var(--t-3xl);
  line-height: 1.2;
  letter-spacing: -0.03em;
  display: block;
  margin: 5px 0;
  font-weight: 720;
}
.winner p,
.winner small {
  color: var(--blue-ice);
  line-height: 1.55;
}
.winner div {
  font-weight: 600;
  margin: 7px 0;
}
.orderLevels {
  padding: 4px 0 15px;
}
.orderLevels > div {
  font-size: var(--t-base);
  padding: 5px 0;
}
.orderLevels .winning {
  font-weight: 650;
  color: var(--accent);
}
.orderLines {
  border-top: 1px solid var(--line);
  padding: 11px 0;
  font-size: var(--t-base);
}
.orderLines span {
  font-weight: 650;
  color: var(--accent);
}
.orderResult .primary {
  margin-block: 12px;
}
@media (max-width: 1040px) {
  .orderDesk {
    grid-template-columns: minmax(0, 1fr) 324px;
    gap: 14px;
  }
  .pane {
    padding: 18px;
  }
  .orderRow {
    grid-template-columns: minmax(0, 1fr) repeat(var(--n), minmax(85px, 21%));
    gap: 9px;
  }
  .orderRow input {
    padding-inline: 7px;
  }
  .orderTable.three .chosen svg {
    display: none;
  }
  .orderTable.three label.chosen input {
    padding-left: 6px;
  }
}
@media (max-width: 850px) {
  .orderDesk {
    grid-template-columns: minmax(0, 1fr);
  }
  .orderResult {
    position: static;
  }
}
@media (max-width: 540px) {
  .pane {
    padding: 15px;
  }
  .manualHeader {
    padding: 10px;
    gap: 4px;
  }
  .orderTable .orderRow {
    grid-template-columns: repeat(var(--n), minmax(0, 1fr));
    gap: 8px;
    min-height: 0;
    padding: 10px 0;
  }
  .orderHead span {
    display: none;
  }
  .orderPart {
    grid-column: 1/-1;
    display: block;
    font-size: var(--t-sm);
  }
  .orderPart small {
    font-size: var(--t-sm);
    margin-right: 7px;
  }
  .orderPart small:last-child {
    display: block;
  }
  .orderDesk h2 {
    font-size: var(--t-lg);
  }
  .orderDesk label input {
    font-size: var(--t-base);
  }
  .orderDesk .orderHead input {
    font-size: var(--t-sm);
  }
  .splitControls {
    gap: 11px;
  }
  .manualFoot small {
    font-size: var(--t-sm);
  }
  .orderDesk p {
    font-size: var(--t-sm);
  }
}
.orderResult .splitControls label:not(.sameBoard),
.filtersRegion label {
  display: block;
}
.orderResult .splitControls select,
.orderResult .splitControls input,
.filtersRegion select {
  font-size: var(--t-base);
}
.orderResult small {
  display: block;
}
.orderResult .primary + small {
  margin: 6px 0 0;
}
.orderLines summary {
  cursor: pointer;
  font-size: var(--t-sm);
  color: var(--accent);
}
.orderDesk .quoteLine b {
  color: var(--ink);
}
.jumpOrder {
  display: none;
}
@media (max-width: 850px) {
  .jumpOrder {
    display: flex;
    width: 100%;
    padding: 10px;
    gap: 8px;
    margin-top: 13px;
    border-radius: var(--r-md);
    justify-content: center;
    align-items: center;
    color: var(--accent);
    background: var(--tint);
  }
  .orderResult {
    scroll-margin-top: 90px;
  }
}
</style>
