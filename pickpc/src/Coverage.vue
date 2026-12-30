<script setup>
import { computed, ref } from 'vue';
import { data, catalog, history, s, go } from './state';
import { names, cats } from './engine';
import { mainstream } from './segments.js';
import brands from './vendors.json';
const search = ref(''),
  category = ref(''),
  gap = ref(false);
const stats = computed(() => {
  const index = new Map(brands.map((k) => [k, {}]));
  for (const x of catalog.value) {
    if (x.brand === '未标品牌') continue;
    if (!index.has(x.brand)) index.set(x.brand, {});
    const entry = index.get(x.brand);
    const v = (entry[x.cat] ??= { all: 0, listed: 0, main: 0, verified: 0 });
    v.all++;
    if (x.channel && !x.ask) v.listed++;
    if (mainstream(x)) v.main++;
    if (x.verified) v.verified++;
  }
  return [...index]
    .map(([brand, rows]) => ({ brand, rows, count: Object.values(rows).reduce((t, v) => t + v.listed, 0) }))
    .sort((a, b) => b.count - a.count || a.brand.localeCompare(b.brand, 'zh'));
});
const visible = computed(() =>
  stats.value.filter(
    (r) =>
      r.brand.toLowerCase().includes(search.value.trim().toLowerCase()) &&
      (!gap.value || !(category.value ? r.rows[category.value]?.listed : r.count))
  )
);
const days = computed(() => catalog.value.filter((x) => history[x.id]?.length >= 14).length);
const streak = computed(
  () =>
    catalog.value.filter((x) => {
      const pts = history[x.id]?.slice(-14);
      return (
        pts?.length === 14 &&
        pts.every(([d], i) => Date.parse(d) === Date.parse(data.value.date) - (13 - i) * 86400000)
      );
    }).length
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
      {{
        catalog.filter((x) => x.verified && x.auto !== false && !x.used && x.channel && !x.ask).length
      }}
      款可参与自动筛选。
    </p>
    <div class="surface gapTop">
      <h2>有 14 天记录，不一定连续</h2>
      <p>
        累计至少 14 个报价日的有 {{ days }} 款，连续至本批 14 天都有报价的有 {{ streak }} 款。只计算真实记录。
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
