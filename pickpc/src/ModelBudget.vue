<script setup>
import { ref, computed } from 'vue';
import { o, picks, parts, remember, note, setAuto } from './state';
import { estimateWeights } from './modelBudget.js';
const params = ref(14),
  bits = ref(4),
  reserved = ref(4);
const result = computed(() => estimateWeights(params.value, bits.value, reserved.value, picks.value));
function apply() {
  const estimate = result.value;
  if (!estimate?.tier) return;
  if (estimate.tier > 16 && !o.proGPU) {
    note('该容量需专业卡。请核对裸包条件后，勾选「也考虑专业卡」再应用。');
    return;
  }
  remember();
  o.vram = estimate.tier;
  setAuto();
  note('显存下限改为 ' + o.vram + ' GB，其他条件保持不变');
}
</script>
<template>
  <details class="memoryTool">
    <summary>模型要留多少显存？</summary>
    <label>参数量（十亿）<input type="number" min=".1" max="1000" step=".1" v-model.number="params" /></label>
    <label
      >权重位宽<select v-model="bits">
        <option v-for="n in [4, 8, 16, 32]" :value="n">{{ n }} bit</option>
      </select></label
    >
    <label>额外预留 GB<input type="number" min="0" max="128" step=".5" v-model.number="reserved" /></label>
    <div class="memEstimate" v-if="result">
      <p>
        仅权重约 {{ Number(result.weights.toFixed(2)) }} GB，连同预留约 <b>{{ result.minimum }} GB</b>。
      </p>
      <div class="bar" v-if="parts.gpu?.vram">
        <i
          :style="{
            width: Math.min(100, (result.minimum * 100) / parts.gpu.vram) + '%',
            background: result.minimum > parts.gpu.vram ? 'var(--warn)' : 'var(--accent)',
          }"
        />
      </div>
      <p class="fine" v-if="parts.gpu?.vram">
        当前显存 {{ parts.gpu.vram }} GB，{{
          result.minimum > parts.gpu.vram ? '低于本次估算' : '达到估算容量'
        }}
      </p>
      <p v-if="!result.tier">现有单卡档位不足，试试小模型或降低权重位宽。</p>
      <button v-else class="soft full gapTop" @click="apply">设为 {{ result.tier }} GB 显存起</button>
    </div>
    <p v-else role="alert">请填写有效参数量和额外预留。</p>
    <p class="fine">
      参数量乘位宽再除以
      8。用于单卡推理的粗估，预留量由你设定。实际还看上下文长度、缓存、量化格式和驱动，不代表保证跑得动。
    </p>
  </details>
</template>
<style scoped>
.memoryTool {
  margin-top: 10px;
  background: var(--bg);
  border-radius: var(--r-md);
  padding: 12px;
}
.memoryTool label {
  display: flex;
  justify-content: space-between;
  gap: 6px;
  margin-top: 10px;
}
.memoryTool label input,
.memoryTool label select {
  width: 90px;
  padding: 6px 7px;
}
.memoryTool p {
  margin-top: 8px;
}
.memEstimate {
  padding: 5px 0 10px;
  border-bottom: 1px solid var(--line);
}
</style>
