<script setup>
import { ArrowUpRight } from 'lucide-vue-next';
import { money } from './engine';
import { sourceType } from './notebooks';
defineProps({ x: { type: Object, required: true }, enabled: Boolean, busy: Boolean });
const emit = defineEmits(['check']);
const stamp = (s) => (s ? s.slice(0, 10) + ' ' + s.slice(11, 16) : '—');
</script>
<template>
  <div class="row links">
    <button class="text" v-if="enabled && x.provider" :disabled="busy" @click="emit('check', x.id)">
      {{ busy ? '核价中…' : '查现价' }}
    </button>
    <a :href="x.url" target="_blank" rel="noreferrer"
      >{{ x.provider && x.provider !== 'zol' ? '官网商品' : '报价原页' }} <ArrowUpRight
    /></a>
    <a v-if="x.specs && x.specs !== x.url" :href="x.specs" target="_blank" rel="noreferrer">规格</a>
  </div>
  <details class="offerList">
    <summary>配置编号 {{ x.sku || x.id }} · {{ x.offers.length }} 条报价</summary>
    <p>{{ x.title }} · {{ stamp(x.checked) }}</p>
    <p v-if="x.variants">
      同配置不同配色只计一次，按下方货号和规格在商城选择。若默认选项不同，请切换后复核。
    </p>
    <p v-for="item in x.conditional" :key="item.variant">
      限时或优惠参考 {{ money(item.price) }} · {{ item.shop }} {{ item.variant }}，不计入推荐。{{
        item.label
      }}
    </p>
    <p v-if="x.failed">来源或配置未能核实，请打开原页检查。存档不代表现价。</p>
    <p v-if="x.held">{{ x.held }} 条价格偏差过大，已暂缓采用。</p>
    <div v-for="item in x.offers" :key="item.variant || item.link" class="quoteLine">
      <a :href="item.link" target="_blank" rel="noreferrer">{{ item.shop }} <ArrowUpRight /></a>　{{
        money(item.price)
      }}
      · {{ sourceType[item.kind] }}
      <p v-if="item.variant">{{ item.variant }} · {{ item.label }}</p>
      <small v-if="item.updated">列表更新 {{ stamp(item.updated) }}</small
      ><small v-if="item.kind === 'platform'">　需在京东核对版本和到手价</small>
    </div>
    <p v-if="!x.offers.length && !x.conditional.length">暂未取得可信的同配置报价。</p>
  </details>
</template>
<style scoped>
.quoteLine {
  border-top: 1px solid var(--line);
  padding: 7px 0;
}
.quoteLine p {
  overflow-wrap: anywhere;
}

.links {
  flex-wrap: wrap;
  gap: 14px;
  margin-block: 5px;
}
.offerList,
.links {
  font-size: var(--t-sm);
  overflow-wrap: anywhere;
}
.offerList summary {
  cursor: pointer;
  color: var(--signal);
}
.offerList div,
.offerList p {
  margin-top: 6px;
  line-height: 1.6;
}
.offerList p {
  color: var(--ink-2);
}
</style>
