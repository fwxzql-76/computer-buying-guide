<script setup>
import { computed, ref } from 'vue';
import { money, names } from './engine.js';
import { validUnit } from './input.js';
import { calculationText } from './reconcile.js';
import { byId, download } from './state.js';
const props = defineProps({
  lines: Array,
  fees: Array,
  summary: Object,
  total: [String, Number],
  duplicate: Boolean,
  demo: Boolean,
  canTransfer: Boolean,
});
const emit = defineEmits(['price', 'editFee', 'addFee', 'transfer']);
const initialOpen = props.fees.length > 0 || props.lines.some((x) => x.amount !== '' || x.issue);
const open = ref(initialOpen);
const delta = computed(() => props.summary.delta);
function exportResult() {
  download(
    (props.demo ? '演示清单，仅供功能练习。\r\n' : '') +
      calculationText(
        props.lines,
        props.fees,
        props.total,
        byId.value,
        props.summary.complete && !props.summary.unresolved && !props.duplicate && !props.summary.delta
      ),
    '商家分项核对.txt'
  );
}
function gap(l) {
  const refPrice = byId.value[l.id]?.channel;
  if (!refPrice || !validUnit(l.amount)) return '';
  const diff = Math.round((+l.amount - refPrice) * 100) / 100;
  return !diff ? '与渠道同价' : (diff > 0 ? '比渠道高 ' : '比渠道低 ') + money(Math.abs(diff));
}
</script>
<template>
  <details class="invoiceCheck" :open="open" @toggle="open = $event.target.open">
    <summary>
      <span>分项金额核对</span>
      <small>{{ summary.rows }} / {{ lines.length }} 行有价</small>
    </summary>
    <div :class="['billMath', { alert: summary.invalid || delta }]" role="status">
      <template v-if="summary.invalid"
        ><b>请检查金额</b>
        <p>单价需为正数，费用可为零。金额最多两位小数，优惠不能抵掉整单。</p></template
      >
      <template v-else>
        <small
          >{{ money(summary.items) }} 配件 ＋ {{ money(summary.added) }} 费用 −
          {{ money(summary.savings) }} 优惠</small
        >
        <div class="mathTotal">
          <b>{{ summary.complete ? '按分项合计' : '已填写小计' }}</b><strong>{{ money(summary.sum) }}</strong>
        </div>
        <p v-if="!summary.complete">还缺 {{ summary.missing }} 项金额。补齐后再与商家总价核对。</p>
        <p v-else-if="delta == null">请填写商家总价，再核对差额。</p>
        <b v-else-if="delta !== 0"
          >商家总价比明细{{ delta > 0 ? '高 ' : '低 ' }}{{ money(Math.abs(delta)) }}，请核对漏项或优惠。</b
        >
        <b v-else>分项合计与商家总价一致。</b>
      </template>
    </div>
    <p class="introText">只采用有币种、金额标签或明确金额列的数字。每行填该项合计，多条内存按整行算。</p>
    <div class="invoiceLine" v-for="(line, index) in lines" :key="index">
      <div>
        <small>{{ index + 1 }} · {{ line.id ? names[byId[line.id]?.cat] : '型号待确认' }}</small>
        <b>{{ line.raw || line.t }}</b>
        <small v-if="line.issue && line.amount === ''" class="warn">{{ line.issue }}</small>
        <small v-else-if="line.id && gap(line)"
          >渠道 {{ money(byId[line.id].channel) }} · {{ gap(line) }}</small
        >
      </div>
      <label>
        <input
          inputmode="decimal"
          maxlength="10"
          :aria-label="'第' + (index + 1) + '行金额'"
          :aria-invalid="line.amount !== '' && !validUnit(line.amount)"
          :value="line.amount"
          @input="emit('price', index, $event.target.value.trim())"
          placeholder="待填写"
        />元
      </label>
    </div>
    <div class="invoiceLine" v-for="(f, i) in fees" :key="'fee-' + i">
      <div>
        <b>{{ f.discount ? '减' : '加' }} · {{ f.label }}</b>
        <small v-if="f.raw">{{ f.raw }}</small>
        <small v-if="f.review && f.amount === ''" class="warn">按实际可用金额填写，不计请填 0。</small>
      </div>
      <label
        ><input
          inputmode="decimal"
          maxlength="10"
          :aria-label="f.label + '金额'"
          :aria-invalid="f.amount !== '' && !validUnit(f.amount, true)"
          :value="f.amount"
          @input="emit('editFee', i, $event.target.value.trim())"
          placeholder="待核对"
        />元</label
      >
    </div>
    <div class="row additions">
      <button class="text" @click="emit('addFee', false)" :disabled="fees.length > 15">＋ 附加费用</button>
      <button class="text" @click="emit('addFee', true)" :disabled="fees.length > 15">＋ 已确认优惠</button>
    </div>
    <p v-if="duplicate || summary.unresolved" class="warn">仍有型号待核对。这里只验算输入的数字。</p>
    <p>分项与商家总价的差额用于查漏。另列的渠道价未税，不能据此计算商家的利润。</p>
    <div class="row">
      <button class="text" @click="exportResult"><Download />下载核对明细</button>
      <button v-if="canTransfer" class="soft" @click="emit('transfer')">带到多店比价 <ArrowRight /></button>
    </div>
  </details>
</template>
<style scoped>
.invoiceCheck {
  border: 1px solid var(--line);
  border-radius: var(--r-md);
  padding: 14px 18px;
  margin: 18px 0;
  background: var(--bg);
}
.invoiceCheck summary {
  font-size: var(--t-base);
  color: var(--ink);
  cursor: pointer;
  font-weight: 650;
  min-height: 30px;
  line-height: 30px;
}
.invoiceCheck summary small {
  margin-left: 12px;
  font-weight: 400;
}
.invoiceCheck p,
.invoiceCheck small {
  font-size: var(--t-sm);
  line-height: 1.65;
  color: var(--mute);
  margin: 5px 0;
}
.invoiceCheck .introText {
  margin: 9px 0 13px;
}
.invoiceLine {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 113px;
  gap: 12px;
  align-items: center;
  border-top: 1px solid var(--line);
  padding: 10px 0;
}
.invoiceLine b,
.invoiceLine small {
  display: block;
  margin: 0;
  overflow-wrap: anywhere;
}
.invoiceLine b {
  font-size: var(--t-base);
}
.invoiceLine label {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 14px;
  gap: 7px;
  align-items: center;
  font-size: var(--t-sm);
}
.invoiceLine input {
  padding: 8px;
  min-height: 42px;
  width: 100%;
  min-width: 0;
  text-align: right;
  font-size: var(--t-base);
}
.invoiceLine input[aria-invalid='true'] {
  border-color: var(--warn);
  background: var(--sand);
}
.billMath {
  margin: 9px 0;
  padding: 14px;
  background: var(--tint);
  color: var(--accent);
  border-radius: var(--r-md);
  font-size: var(--t-base);
}
.billMath.alert {
  background: var(--sand);
  color: var(--warn);
}
.mathTotal {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin: 4px 0;
  flex-wrap: wrap;
}
.mathTotal strong {
  font-size: var(--t-lg);
  letter-spacing: -0.035em;
  line-height: 1.2;
}
.billMath small,
.billMath p {
  color: inherit;
}
.invoiceCheck .warn {
  color: var(--warn);
}
.additions {
  border-top: 1px solid var(--line);
  padding-top: 4px;
}
.invoiceCheck button {
  min-height: 40px;
}
@media (max-width: 520px) {
  .invoiceCheck {
    padding: 12px;
  }
  .invoiceCheck summary {
    font-size: var(--t-base);
  }
  .invoiceLine {
    grid-template-columns: minmax(0, 1fr) 96px;
    gap: 6px;
  }
  .invoiceLine input {
    font-size: var(--t-base);
    padding: 6px;
  }
  .invoiceCheck summary small,
  .invoiceCheck p,
  .invoiceLine small {
    font-size: var(--t-sm);
  }
  .invoiceLine b {
    font-size: var(--t-sm);
  }
  .invoiceCheck .row {
    gap: 9px;
  }
  .invoiceCheck button {
    font-size: var(--t-sm);
  }
}
</style>
