<script setup>
import { computed, ref } from 'vue';
import { byId, catalog, desk, today, go, s } from './state';
import { money, names } from './engine';
import { latestOffers, offerState, eligible } from './offers';
import StoreBook from './StoreBook.vue';

const search = ref(''),
  mode = ref('全部');
const all = computed(() =>
  Object.entries(desk.stores)
    .flatMap(([id, rows]) => {
      const item = byId.value[id];
      return latestOffers(rows).map((row) => ({
        item,
        id,
        row,
        ok:
          !!item &&
          eligible(row, today.value) &&
          row.stock === '有货' &&
          !!row.shop &&
          !!row.region &&
          !!row.until &&
          row.pack !== '未说明',
      }));
    })
    .sort((a, b) => String(b.row.at).localeCompare(String(a.row.at)))
);
const shown = computed(() =>
  all.value.filter(({ item, id, row, ok }) => {
    if ((mode.value === '条件齐全' && !ok) || (mode.value === '待复核' && ok)) return false;
    return [item?.name, id, row.shop, row.channel, row.region]
      .join(' ')
      .toLowerCase()
      .includes(search.value.trim().toLowerCase());
  })
);
const count = computed(() => new Set(all.value.filter((v) => v.ok).map((v) => v.id)).size);
function select(item) {
  s.radarId = item.id;
  s.sandbox = false;
  go('radar');
}
</script>
<template>
  <section class="sheet retailBook">
    <h2>我的到手价</h2>
    <p>
      只汇总你导入或记录的门店报价。不同地区、包装和优惠条件分开看。已有
      {{ count }} 款有店名、地区、明确包装、库存和有效期的全新报价。
    </p>
    <StoreBook pilot expandable />
    <div class="row">
      <input class="grow" aria-label="查找本机报价" v-model="search" placeholder="按型号、店铺或地区查找" />
      <select aria-label="门店资料完整度" v-model="mode">
        <option>全部</option>
        <option>条件齐全</option>
        <option>待复核</option>
      </select>
    </div>
    <p class="guide" v-if="!all.length">
      尚无门店报价。去行情雷达记录一件，或下载上面的询价表。这里不会用渠道价补空。
    </p>
    <p v-else-if="!shown.length">当前筛选没有匹配记录。</p>
    <article v-for="{ row, item, id, ok } in shown" :key="row.key">
      <div class="row">
        <b>{{ item?.name || id }}</b
        ><strong class="push">{{ money(row.price) }}</strong>
      </div>
      <p>
        {{ row.date }}　{{ row.channel }} · {{ row.shop || '店名待补' }} · {{ row.region || '地区待补' }} ·
        {{ row.condition }} · {{ row.pack }} · {{ row.stock }}
      </p>
      <small
        >{{ money(row.base) }} − 优惠 {{ money(row.discount) }} ＋ 运费 {{ money(row.shipping) }} ＋ 税费
        {{ money(row.tax) }}　{{ row.conditionText || '优惠条件未注明' }}　{{
          row.warranty || '保修待核'
        }}</small
      >
      <div class="row">
        <b>{{
          !item
            ? '本批已移出'
            : ok
              ? '有效至 ' + row.until
              : offerState(row, today) === '可试算'
                ? '条件待核对'
                : offerState(row, today)
        }}</b>
        <a v-if="row.link && /^https:\/\//i.test(row.link)" rel="noreferrer" target="_blank" :href="row.link"
          >商品原页 ↗</a
        >
        <button class="text push" v-if="item" @click="select(item)">查看或补记 {{ names[item.cat] }}</button>
      </div>
    </article>
    <button
      class="outline"
      @click="
        go('radar');
        s.sandbox = false;
      "
    >
      去记录一件
    </button>
  </section>
</template>
<style scoped>
.retailBook p {
  color: var(--mute);
  font-size: 14px;
  margin: 9px 0;
}
.retailBook article {
  padding: 16px 0;
  border-bottom: 1px solid var(--line);
  overflow-wrap: anywhere;
}
.retailBook article strong {
  color: var(--accent);
  font-size: 19px;
}
.retailBook small {
  display: block;
  margin: 10px 0;
  line-height: 1.7;
}
.retailBook input {
  min-width: 0;
  width: 150px;
}
.retailBook > button {
  margin-top: 20px;
}
</style>
