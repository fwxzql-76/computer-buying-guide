<script setup>
import { computed, ref } from 'vue';
import { s, o, desk, go, note, amount, remember, own, locks, manual } from './state';
import { money } from './engine';
const items = [
  ['键盘', '雷柏 V500PRO-87 2024', 99, '1996/1995337/param.shtml'],
  ['键盘', '雷柏 V500PRO 快银轴 2024', 169, '1981/1980541/article.shtml'],
  ['键盘', '罗技 K845', 298, '1300/1299956/price.shtml'],
  ['鼠标', '罗技 M650-M', 269, '1970/1969107/price.shtml'],
  ['鼠标', '罗技 G502 HERO', 359, '1231/1230541/param.shtml'],
  ['耳机', '罗技 G435 Lightspeed', 515, 'microphone/index1388115.shtml'],
  ['耳机', 'HyperX 飓风 3', 699, '1638/1637375/param.shtml'],
  ['音箱', '漫步者 R101V', 149, 'speaker/index151736.shtml'],
  ['无线网卡', 'TP-LINK TL-WN725N 免驱', 51, 'wireless_nic/index1397409.shtml'],
  ['无线网卡', 'TP-LINK TL-WDN6200 免驱', 199, 'wireless_nic/index1313811.shtml'],
  ['机箱风扇', '利民 TL-C12C 黑色正叶 × 1', 17, 'cooling_product/thermalright/p45744/pic.html'],
  ['机箱风扇', '利民 TL-C12C 黑色正叶 × 2', 35, 'cooling_product/thermalright/p45744/pic.html'],
  ['机箱风扇', '利民 TL-C12C 黑色正叶 × 4', 71, 'cooling_product/thermalright/p45744/pic.html'],
];
const cats = [...new Set(items.map((x) => x[0]))];
desk.extra ??= { total: o.budget, cart: {}, tax: 0 };
const basket = desk.extra;
const sum = computed(() => Object.values(basket.cart).reduce((s, x) => s + (+x.price || 0), 0));
const left = computed(() => Math.floor(+basket.total - sum.value - (+basket.tax || 0)));
function allot() {
  if (left.value < 500 || left.value > 100000) return note('请调整整套预算或预留费用');
  remember();
  s.edit = false;
  s.quoted = 0;
  o.budget = left.value;
  go('auto');
}
</script>
<template>
  <div class="page max">
    <div class="pagehead row">
      <div>
        <h1>整套预算</h1>
        <p>先给键鼠、音频和额外花费留位置，再用剩下的钱配主机。</p>
      </div>
      <button class="outline push" @click="go('parts')">返回硬件库</button>
    </div>
    <div class="simgrid alignStart">
      <div class="surface">
        <h2>给主机留多少钱？</h2>
        <div class="options">
          <label
            >整套预算（元）<input v-model.number="basket.total" type="number" min="500" max="100000"
          /></label>
          <label
            >装机、运费及其他（元）<input
              v-model.number="basket.tax"
              type="number"
              min="0"
              @change="basket.tax = Math.max(0, basket.tax)"
          /></label>
          <label v-for="(x, k) in basket.cart"
            ><span>{{ k }} · {{ x.name }}</span
            ><input
              type="number"
              min="0"
              v-model.number="x.price"
              @change="x.price = Math.max(0, +x.price)" /><button @click="delete basket.cart[k]" title="移除">
              <X /></button
          ></label>
        </div>
        <div class="costbar">
          <small>选件预留 {{ money(sum) }}</small
          ><strong>{{ money(left) }}</strong>
        </div>
        <label><input type="checkbox" v-model="o.monitor" />剩余预算内还要包含显示器</label>
        <button class="primary full gapTop" @click="allot">用剩余预算配电脑 <ArrowRight /></button>
        <p class="guide">
          外设独立记账，切换后仍可回来看。预留价可直接改成你查到的到手价，外设不会合入主机渠道走势图。
        </p>
        <small
          >样本来源为中关村在线产品摘要，2026-12-29 查阅。仅供预留，原价可能早于查阅日期。风扇按 2026-12-20
          报价。无库存或保修保证。</small
        >
      </div>
      <div class="surface">
        <h2>挑选配套件</h2>
        <p class="fine">每类任选一项，也可直接填写其他费用。</p>
        <div v-for="c in cats" class="model">
          <b>{{ c }}</b>
          <div class="rankrow row" v-for="[k, n, p, url] in items.filter((x) => x[0] === c)">
            <a :href="'https://detail.zol.com.cn/' + url" target="_blank" rel="noreferrer" class="grow"
              >{{ n }} <ArrowUpRight /></a
            ><span>{{ money(p) }}</span
            ><button
              class="soft"
              :disabled="basket.cart[c]?.name === n"
              @click="basket.cart[c] = { name: n, price: p }"
            >
              {{ basket.cart[c]?.name === n ? '已选' : '预留' }}
            </button>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>
