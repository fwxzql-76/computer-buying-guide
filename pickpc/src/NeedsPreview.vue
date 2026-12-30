<script setup>
import { computed } from 'vue';
import { s, o, go } from './state';
import { parseWish, money } from './engine';
import { describeNeeds, findMoney } from './needs.js';
const removeBudget = (t) => findMoney(t).withBudget(o.budget);
const read = computed(() => parseWish(s.q));
const labels = computed(() => describeNeeds(read.value));
</script>
<template>
  <div v-if="s.q.trim()" aria-live="polite" class="needPreview">
    <template v-if="read.unsupported"
      >{{ read.unsupported }}
      <button v-if="read.unsupported.includes('已有配件')" type="button" class="text" @click="go('upgrade')">
        去确认已有配件</button
      ><button type="button" class="text" v-if="read.unsupported.includes('二手')" @click="go('radar')">
        去行情雷达
      </button></template
    >
    <template v-else>
      <span v-if="labels.length">{{ labels.join(' · ') }}</span><span v-else
        >暂未识别到明确条件，请选择详细需求。</span
      >
      <div class="budgetChoice" v-if="s.explicitBudget && read.budget != null && read.budget !== o.budget">
        文字与表单预算不同，请选一个。
        <button type="button" class="soft" @click="o.budget = read.budget">
          采用 {{ money(read.budget) }}
        </button>
        <button type="button" class="outline" @click="s.q = removeBudget(s.q)">
          保留 {{ money(o.budget) }}
        </button>
      </div>
    </template>
  </div>
</template>
<style scoped>
.needPreview {
  font-size: var(--t-base);
  color: var(--accent);
  margin: 10px 0 0;
  line-height: 1.7;
  text-wrap: pretty;
}
.budgetChoice {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  margin-top: 6px;
  color: var(--ink);
}
.budgetChoice button {
  min-height: 38px;
  font-size: var(--t-sm);
}
</style>
