<script setup>
import { money, rawURL } from './engine.js';
import { byId, data, see } from './state.js';
import { computed } from 'vue';
import { validReference } from './evidence.js';
const props = defineProps({ row: { type: Object, required: true }, compact: Boolean });
const product = computed(() =>
  props.row.id && validReference(props.row, byId.value[props.row.id]) ? byId.value[props.row.id] : null
);
</script>
<template>
  <article class="quotePair" :class="{ compact }">
    <div class="detail">
      <strong>{{ row.name }}</strong>
      <span v-if="row.pack" class="pack">{{ row.pack }}</span>
      <p v-if="row.kind === 'review'">未标报价日期，不使用该页金额。</p>
      <p v-else>
        {{ row.updated }} ·
        {{
          row.kind === 'example'
            ? '同品类其他型号'
            : row.kind === 'package'
              ? '同处理器，核对包装'
              : '同型号，核对版本'
        }}<template v-if="row.lot > 1"> · 至少 {{ row.lot }} 件起</template>
        <template v-if="row.stock">
          · {{ row.stock === '订货' ? '需订货' : '来源标注' + row.stock }}</template
        >
      </p>
      <small v-if="!compact && row.checkedAt && row.price"
        >复核 {{ row.checkedAt.slice(5, 16).replace('T', ' ') }} · 仅供货标价</small
      >
    </div>
    <div class="primaryQuote" v-if="!compact">
      <small>{{ row.id ? '电脑报价网' : '主库无同款对照' }}</small>
      <a v-if="product" target="_blank" rel="noreferrer" :href="rawURL(product)"
        >{{ product.channel ? money(product.channel) : product.ask || '询价' }}<ArrowUpRight
      /></a>
      <span v-else>—</span>
      <small v-if="product">{{ data.date }} · 未税</small>
    </div>
    <div class="other">
      <small>{{ row.kind === 'review' ? '中关村在线' : '金英科技' }}</small>
      <a :href="row.detail || row.url" target="_blank" rel="noreferrer"
        >{{ row.price ? money(row.price) : '待核实' }} <ArrowUpRight
      /></a>
      <small v-if="row.price">{{ row.taxed ? '含税 ' + money(row.taxed) : '税费待核' }} </small>
    </div>
    <div class="open" v-if="!compact">
      <button v-if="product" @click="see(product)" class="text" :aria-label="'查型号 ' + product.name">
        查型号 <ChevronRight />
      </button>
      <a v-else target="_blank" rel="noreferrer" class="text" :href="row.url">原表 <ArrowUpRight /></a>
    </div>
  </article>
</template>
<style scoped>
.quotePair {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(132px, 0.45fr) minmax(100px, 0.32fr) auto;
  align-items: center;
  gap: 18px;
  padding: 17px 0;
  border-top: 1px solid var(--line);
  overflow-wrap: anywhere;
}
.quotePair .detail {
  min-width: 0;
}
.quotePair span.pack {
  font-size: var(--t-sm);
  display: inline-block;
  background: var(--tint);
  color: var(--accent);
  border-radius: var(--r-xs);
  padding: 1px 6px;
  margin-left: 7px;
  white-space: nowrap;
}
.quotePair .primaryQuote,
.quotePair .other {
  display: grid;
  gap: 2px;
  justify-items: start;
}
.quotePair a:not(.text) {
  color: var(--accent);
  font-weight: 700;
  display: inline-flex;
  align-items: center;
  gap: 3px;
  font-size: var(--t-md);
}
.quotePair a:hover {
  text-decoration: underline;
  text-underline-offset: 3px;
}
.quotePair svg {
  width: 15px;
  height: 15px;
}
.quotePair p,
.quotePair small {
  font-size: var(--t-sm);
  line-height: 1.5;
  color: var(--mute);
  margin: 3px 0 0;
}
.quotePair.compact {
  grid-template-columns: minmax(0, 1fr) auto;
  padding: 11px 0;
  font-size: var(--t-base);
  gap: 12px;
}
.quotePair.compact .other {
  justify-items: end;
}
.quotePair.compact .other small {
  margin: 0;
}
@media (max-width: 740px) {
  .quotePair:not(.compact) {
    grid-template-columns: 1fr 1fr auto;
    gap: 8px;
  }
  .quotePair:not(.compact) .detail {
    grid-column: 1/-1;
  }
  .quotePair small,
  .quotePair p {
    font-size: var(--t-sm);
  }
  .quotePair .open .text {
    font-size: var(--t-sm);
  }
}
@media (max-width: 440px) {
  .quotePair:not(.compact) {
    grid-template-columns: minmax(106px, 1fr) minmax(76px, 1fr);
    position: relative;
    gap: 10px;
  }
  .quotePair .open {
    grid-column: 1/-1;
  }
  .quotePair .open .text {
    min-height: 32px;
    padding: 0;
  }
}
</style>
