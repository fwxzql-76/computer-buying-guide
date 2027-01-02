<script setup>
import { MAX_BUDGET } from './budget.js';
import { sumYuan, validUnit } from './input.js';
import { computed, ref } from 'vue';
import { s, o, desk, go, note, amount, remember, own, locks, manual } from './state';
import { money } from './engine';
const items = [
  ['键盘', '雷柏 V500PRO-87 2024', '1996/1995337/param.shtml'],
  ['键盘', '雷柏 V500PRO 快银轴 2024', '1981/1980541/article.shtml'],
  ['键盘', '罗技 K845', '1300/1299956/price.shtml'],
  ['鼠标', '罗技 M650-M', '1970/1969107/price.shtml'],
  ['鼠标', '罗技 G502 HERO', '1231/1230541/param.shtml'],
  ['耳机', '罗技 G435 Lightspeed', 'microphone/index1388115.shtml'],
  ['耳机', 'HyperX 飓风 3', '1638/1637375/param.shtml'],
  ['音箱', '漫步者 R101V', 'speaker/index151736.shtml'],
  ['无线网卡', 'TP-LINK TL-WN725N 免驱', 'wireless_nic/index1397409.shtml'],
  ['无线网卡', 'TP-LINK TL-WDN6200 免驱', 'wireless_nic/index1313811.shtml'],
  ['机箱风扇', '利民 TL-C12C 黑色正叶 × 1', 'cooling_product/thermalright/p45744/pic.html'],
  ['机箱风扇', '利民 TL-C12C 黑色正叶 × 2', 'cooling_product/thermalright/p45744/pic.html'],
  ['机箱风扇', '利民 TL-C12C 黑色正叶 × 4', 'cooling_product/thermalright/p45744/pic.html'],
];
const cats = [...new Set(items.map((x) => x[0]))];
desk.extra ??= { total: o.budget, cart: {}, tax: 0 };
const basket = desk.extra;
const pending = computed(() => Object.values(basket.cart).filter((x) => !validUnit(x.price) || !x.confirmed));
const sum = computed(() =>
  sumYuan(
    Object.values(basket.cart)
      .filter((x) => validUnit(x.price) && x.confirmed)
      .map((x) => x.price)
  )
);
const validBudget = computed(
  () => validUnit(basket.total) && +basket.total <= MAX_BUDGET && validUnit(basket.tax, true)
);
const left = computed(() =>
  Math.floor(
    (Math.round(+basket.total * 100) - Math.round(sum.value * 100) - Math.round(+basket.tax * 100)) / 100
  )
);
function selectItem(c, name) {
  basket.cart[c] = { name, price: '', confirmed: false };
}
function allot() {
  if (pending.value.length) return note('请为每个选件填写查到的金额，或移除暂时不买的选件。');
  if (!validBudget.value || left.value < 500 || left.value > MAX_BUDGET)
    return note('请调整整套预算或预留费用');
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
      <button class="outline push" @click="go('build')">返回工作台</button>
    </div>
    <div class="simgrid alignStart">
      <div class="surface">
        <h2>给主机留多少钱？</h2>
        <div class="options">
          <label
            >整套预算（元）<input v-model.number="basket.total" type="number" min="500" :max="MAX_BUDGET"
          /></label>
          <label
            >装机、运费及其他（元）<input
              v-model.number="basket.tax"
              type="number"
              min="0"
              @change="basket.tax = Math.max(0, basket.tax)"
          /></label>
          <label v-for="(x, k) in basket.cart"
            ><span
              >{{ k }} · {{ x.name }}
              <small v-if="!x.confirmed && x.price">旧记录，请核实后重新填写</small></span
            >
            <input
              type="number"
              min="0.01"
              step="0.01"
              placeholder="查到的到手价"
              :aria-label="k + '到手价'"
              v-model.number="x.price"
              @input="x.confirmed = true" />
            <button @click="delete basket.cart[k]" :title="'移除' + k">
              <X /></button
          ></label>
        </div>
        <div class="costbar">
          <small>选件已确认 {{ money(sum) }}</small
          ><strong>{{
            pending.length ? pending.length + ' 件待询价' : validBudget ? money(left) : '请检查金额'
          }}</strong>
        </div>
        <label><input type="checkbox" v-model="o.monitor" />剩余预算内还要包含显示器</label>
        <button class="primary full gapTop" @click="allot">用剩余预算配电脑 <ArrowRight /></button>
        <p class="guide">
          外设单独记账，不进入主机渠道走势图。确认过的预留金额按分扣除，剩余预算向下取整到元。
        </p>
        <small>型号链接来自中关村在线，仅供查找。请以同一版本和数量的含税到手价为准。</small>
      </div>
      <div class="surface">
        <h2>挑选配套件</h2>
        <p class="fine">点型号查看资料，点「预留」后填写你查到的总价。每类最多选一件。</p>
        <div v-for="c in cats" class="model">
          <b>{{ c }}</b>
          <div class="rankrow row" v-for="[k, n, url] in items.filter((x) => x[0] === c)">
            <a :href="'https://detail.zol.com.cn/' + url" target="_blank" rel="noreferrer" class="grow"
              >{{ n }} <ArrowUpRight /></a
            ><span class="fine">自填</span
            ><button class="soft" :disabled="basket.cart[c]?.name === n" @click="selectItem(c, n)">
              {{ basket.cart[c]?.name === n ? '已选' : '预留' }}
            </button>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>
