<script setup>
import { computed, ref, watch } from 'vue';
import {
  o,
  s,
  own,
  locks,
  parts,
  remember,
  feTrial,
  byId,
  saveLocalPrice,
  go,
  note,
  front,
  amount,
} from './state';
import { FE_ID, FE, feSource } from './flagship';
import { money, gpuSource } from './engine';
import { validUnit } from './input';
import { ask } from './confirmation';
const props = defineProps({ entry: Boolean });
const active = computed(
  () => o.modelGPU === FE || locks.value.gpu === FE_ID || parts.value.gpu?.id === FE_ID
);
const open = ref(false);
const ready = computed(() => active.value && parts.value.gpu?.id === FE_ID && !props.entry);
const expanded = computed(() => open.value || (!props.entry && active.value && !ready.value));
const input = ref(byId.value[FE_ID]?.price || '');
const error = ref('');
const owned = computed(() => own.value.gpu === FE_ID);
watch(
  () => byId.value[FE_ID]?.price,
  (v) => {
    input.value = v || '';
  }
);
const baseBuild = feTrial;
const minRest = computed(() => baseBuild.value?.cost);
async function apply(held) {
  error.value = '';
  const price = +input.value;
  if (!held && !validUnit(input.value)) {
    error.value = '请填实际单卡报价，大于 0，最多两位小数。';
    return;
  }
  if (!validUnit(o.budget, true)) {
    error.value = '请先填写总预算。';
    return;
  }
  if (!Number.isFinite(minRest.value)) {
    error.value = '其余条件没有可用搭配，请检查机箱限长、供电或锁定项。';
    return;
  }
  if (
    ((locks.value.gpu && locks.value.gpu !== FE_ID) ||
      s.edit ||
      o.integrated ||
      o.gpuBrand === 'RX' ||
      (o.modelGPU && o.modelGPU !== FE)) &&
    !(await ask(
      '改为 RTX 5090 FE 试配',
      '重新搭配',
      '将替换当前显卡与相关限制，按预算重算其余未锁定配件。其他已锁定和已有件会保留。'
    ))
  )
    return;
  remember();
  if (!held) saveLocalPrice(FE_ID, price);
  if (held) {
    locks.value.gpu = FE_ID;
    own.value.gpu = FE_ID;
  } else {
    delete locks.value.gpu;
    delete own.value.gpu;
  }
  Object.assign(o, { modelGPU: FE, integrated: false, gpuMemory: 32, gpuBrand: 'RTX' });
  s.edit = false;
  s.quoted = 0;
  s.q = '';
  s.mobileTarget = 'list';
  open.value = false;
  go('build');
  if (!front.value.list.length) note(front.value.reason);
}
function clear() {
  remember();
  const keptOtherGpu = parts.value.gpu && parts.value.gpu.id !== FE_ID;
  if (locks.value.gpu === FE_ID) delete locks.value.gpu;
  if (owned.value) delete own.value.gpu;
  o.modelGPU = '';
  o.gpuMemory = 0;
  o.gpuBrand = '';
  if (!keptOtherGpu) s.edit = false;
  open.value = false;
}
</script>
<template>
  <section class="flagship">
    <div v-if="ready && !open" class="row">
      <b>RTX 5090 FE · {{ owned ? '已有' : money(parts.gpu.price) + ' 个人价' }}</b
      ><button class="text push" @click="open = true">调整显卡</button
      ><button class="text" @click="clear">解除指定</button>
    </div>
    <button v-else-if="!expanded" class="text" @click="open = true">
      {{ active ? '调整 RTX 5090 FE' : '选用 RTX 5090 FE' }}
    </button>
    <template v-else>
      <div class="row">
        <b>RTX 5090 FE · 32 GB</b
        ><button class="text push" @click="active && !ready ? clear() : (open = false)">
          {{ active && !ready ? '解除指定' : '收起' }}
        </button>
      </div>
      <p v-if="active && parts.gpu?.id === FE_ID && !entry">
        {{ owned ? '已有显卡，采购额不含显卡' : '显卡按个人价 ' + money(parts.gpu.price) + ' 试算' }} ·
        整机采购 {{ money(amount) }}
      </p>
      <p v-else>
        暂无可核实的人民币渠道价。{{
          minRest != null
            ? '其他配件最低 ' +
              money(minRest) +
              '，' +
              (o.budget >= minRest
                ? '显卡最多可用 ' + money(o.budget - minRest) + '。'
                : '还差 ' + money(minRest - o.budget) + '，尚未计入显卡。')
            : '请检查其他锁定条件。'
        }}
      </p>
      <details v-if="baseBuild && (!active || !parts.gpu)">
        <summary>查看最低预算的搭配明细</summary>
        <div class="feLine" v-for="x in Object.values(baseBuild.parts)" :key="x.id">
          <span>{{ x.code || x.title }}</span><b>{{
            x.specOnly ? '待核价' : own[x.cat] === x.id ? '已有' : money(x.price)
          }}</b>
        </div>
        <p>仅供估算能留给显卡的最高金额。填入实价后会重新分配预算。</p>
      </details>
      <div class="feEntry">
        <input
          type="number"
          v-model="input"
          min="0.01"
          step="0.01"
          placeholder="单卡到手价（元）"
          aria-label="5090 单卡到手价"
          @keyup.enter="apply(false)"
        /><button class="soft" @click="apply(false)">按此价试配</button
        ><button class="outline" @click="apply(true)">已有这张卡</button>
      </div>
      <p class="warning" role="alert" v-if="error">{{ error }}</p>
      <details>
        <summary>核对公版尺寸、供电和价格</summary>
        <p>
          仅适用于桌面公版，长 304 mm，显卡功耗 575 W。建议电源至少 1000 W，按整机负载上调。核实原生 600 W
          PCIe 5 供电线或四根 8-pin 接转接器，并留足走线空间。其他版本请逐款核实。
        </p>
        <a :href="feSource" target="_blank" rel="noreferrer">官方规格</a>　<a
          :href="gpuSource"
          target="_blank"
          rel="noreferrer"
          >实测帧率</a
        >　<a href="https://item.jd.com/product/KrRTI1MOFZQt-tIitTKQOQ.html" target="_blank" rel="noreferrer"
          >商品页核价</a
        >
      </details>
    </template>
  </section>
</template>
<style scoped>
.feLine {
  display: flex;
  justify-content: space-between;
  gap: 10px;
  padding: 5px 0;
  border-bottom: 1px solid var(--line);
}
.feLine b {
  white-space: nowrap;
  font-size: var(--t-sm);
}

.flagship {
  min-width: 0;
  line-height: 1.55;
  color: var(--ink-2);
  font-size: var(--t-sm);
}
.flagship:has(.feEntry) {
  margin: 10px 0;
  padding: 12px;
  background: var(--surface-2);
  border-radius: var(--r-md);
  border: 1px solid var(--line);
}
.flagship b {
  color: var(--ink);
  font-size: var(--t-base);
}
.flagship button,
.flagship input {
  font-size: var(--t-sm);
  min-height: 34px;
  min-width: 0;
}
.flagship p {
  margin: 6px 0;
}
.flagship summary,
.flagship a {
  color: var(--signal);
  cursor: pointer;
}
.feEntry {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
  margin: 8px 0;
}
.feEntry input {
  flex: 1 1 125px;
  width: 130px;
}
.feEntry button {
  padding-inline: 9px;
}
</style>
