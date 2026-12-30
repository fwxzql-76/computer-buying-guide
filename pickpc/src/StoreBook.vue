<script setup>
import { readTextFile } from './input.js';
import { computed, ref, watch } from 'vue';
import { parts, own, catalog, today, desk, download, note, queue, flush, status, s, go } from './state';
import { names, money } from './engine';
import { parseSeller, sellerTemplate, storeBaskets, offerState } from './offers.js';
const props = defineProps({ expandable: Boolean, pilot: Boolean });
const file = ref(),
  rows = ref([]),
  error = ref(''),
  saving = ref(false);
const pool = computed(() =>
  catalog.value.filter(
    (x) =>
      x.verified &&
      x.auto !== false &&
      !x.used &&
      !x.bulk &&
      !x.jump &&
      !x.priceHold &&
      !x.workstation &&
      x.channel > 0
  )
);
const active = computed(() =>
  props.pilot
    ? ['cpu', 'gpu', 'mb', 'ram', 'ssd', 'psu', 'case', 'cooler', 'monitor', 'hdd'].flatMap((k, i) =>
        pool.value.filter((x) => x.cat === k).slice(0, i < 4 ? 3 : 2)
      )
    : Object.values(parts.value).filter((x) => own.value[x.cat] !== x.id)
);
const shops = computed(() => storeBaskets(active.value, desk.stores, today.value));
const complete = computed(() => shops.value.filter((x) => x.complete));
watch(
  () => active.value.map((x) => x.id).join(','),
  () => {
    rows.value = [];
    error.value = '';
  }
);
async function read(e) {
  const f = e.target.files[0];
  rows.value = [];
  error.value = '';
  if (!f) return;
  try {
    if (f.size > 400000) throw Error('请使用 400 KB 内的 CSV 文件。');
    rows.value = parseSeller(
      await readTextFile(f),
      props.pilot ? pool.value : active.value,
      new Date(),
      props.pilot
    );
  } catch (e) {
    error.value = e.message;
  } finally {
    e.target.value = '';
  }
}
async function add() {
  if (!rows.value.length || saving.value) return;
  const staged = {};
  for (const { item, row } of rows.value) {
    if (!(props.pilot ? pool.value : active.value).some((p) => p.id === item.id && p.name === item.name))
      return note('当前清单已经变化，请重新导入。');
    staged[item.id] ??= [...(desk.stores[item.id] || [])];
    if (staged[item.id].length >= 500) return note('同一商品最多 500 笔，请先导出旧记录。');
    staged[item.id].unshift({ ...row, key: crypto.randomUUID() });
  }
  if (
    new TextEncoder().encode(JSON.stringify({ ...desk, stores: { ...desk.stores, ...staged } })).length >
    2450000
  )
    return note('本机记录过多，请先备份再清理。');
  Object.assign(desk.stores, staged);
  saving.value = true;
  queue();
  await flush();
  saving.value = false;
  rows.value = [];
  if (!status.value.startsWith('未保存')) note('已存到本机，未自动采用新价格。');
}
</script>
<template>
  <details class="storeBook" :open="expandable">
    <summary>
      <span v-if="pilot">批量核价 · {{ active.length }} 款常用配件</span
      ><template v-else
        >整单门店比价 <small>{{ complete.length }} 家报全 · {{ active.length }} 件待购</small></template
      >
    </summary>
    <p v-if="pilot" class="fine">
      每行一款，只填询到的商品。请明确地区、包装、保修、库存、优惠、运费和税费，免费填
      0。请填商品链接或凭据编号，不要填私人联系方式。保存时记录本机时间。
    </p>
    <p v-else class="fine">
      按平台、门店与地区分别合计。只计最近标为「有货」的有效全新报价，包装冲突先留空。缺项不补渠道价。
    </p>
    <div v-if="active.length" class="row">
      <button
        class="outline"
        @click="
          download(
            sellerTemplate(active, pilot),
            pilot ? '常用配件门店核价.csv' : '当前清单门店询价.csv',
            'text/csv'
          )
        "
      >
        {{ pilot ? '下载核价模板' : '下载整单模板' }}
      </button>
      <button class="soft" @click="file.click()">{{ pilot ? '导入核价表' : '导入门店报价' }}</button>
      <input ref="file" aria-label="选择门店 CSV" type="file" hidden accept=".csv,.tsv" @change="read" />
    </div>
    <p v-else class="fine">当前没有需要购买的配件。</p>
    <p class="fine">
      填店名和整行标价，可复制行添加其他门店。运费按行分摊，优惠只填确认可用的金额。留空标价会跳过，日期用
      YYYY-MM-DD。
    </p>
    <p v-if="error" role="alert" class="warning">{{ error }}</p>
    <div class="guide" v-if="rows.length">
      <b>{{ rows.length }} 项待核对</b>
      <div class="quoteList">
        <p v-for="{ item, row } in rows">
          {{ row.shop }} · {{ names[item.cat] }} · {{ money(row.price) }} · {{ row.stock }} ·
          {{ offerState(row, today) }}
        </p>
      </div>
      <button class="primary" @click="add" :disabled="saving">确认记录报价</button>
      <button class="text" @click="rows = []" :disabled="saving">放弃</button>
    </div>
    <template v-if="!pilot"
      ><div class="storeDetails" v-for="shop in shops">
        <b>{{ shop.label }}</b>
        <p>
          {{ shop.complete ? '全新合计' : '已报小计' }} <strong>{{ money(shop.subtotal) }}</strong>
        </p>
        <small v-if="!shop.complete">还需确认 {{ shop.missing.map((x) => names[x.cat]).join('、') }}</small>
        <details v-if="shop.included.length">
          <summary>核对 {{ shop.included.length }} 件明细</summary>
          <p class="fine" v-for="x in shop.included">
            {{ x.title }} · {{ money(shop.offers.get(x.id).price) }} · {{ shop.offers.get(x.id).pack }} ·
            {{ shop.offers.get(x.id).warranty || '保修待核' }}
          </p>
        </details>
      </div>
      <button
        class="text"
        v-if="!expandable"
        @click="
          s.priceTab = 2;
          go('prices');
        "
      >
        <Scale />分店买会更省吗？ <ArrowRight />
      </button>
      <p class="fine" v-if="shops.length">
        金额按当前待购件统计，不包含未列的装机服务。过期、无货、缺件或未确认库存时只显示小计。
      </p>
    </template>
  </details>
</template>
<style scoped>
.storeBook {
  background: var(--bg);
  border-radius: var(--r-md);
  padding: 14px 16px;
  margin: 14px 0;
  overflow-wrap: anywhere;
}
.storeBook summary {
  font-weight: 600;
  font-size: var(--t-base);
  color: var(--accent);
}
.storeBook summary small {
  font-weight: 400;
  display: inline-block;
  margin-left: 6px;
}
.storeBook p {
  margin: 9px 0;
}
.storeBook .row {
  gap: 6px;
  margin: 10px 0;
}
.storeBook button {
  font-size: var(--t-sm);
  padding: 9px 10px;
  min-height: 40px;
}
.storeDetails {
  border-top: 1px solid var(--line);
  padding: 14px 0;
}
.storeDetails strong {
  font-size: var(--t-lg);
  color: var(--accent);
}
.quoteList {
  overflow: auto;
  max-height: 200px;
}
</style>
