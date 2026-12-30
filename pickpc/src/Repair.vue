<script setup>
import { computed, ref, watch } from 'vue';
import {
  s,
  o,
  parts,
  locks,
  own,
  report,
  pairs,
  picks,
  manual,
  remember,
  setIds,
  see,
  note,
  amount,
} from './state';
import { names, money } from './engine';
import { repairPlans } from './repair.js';
import { metric } from './replacement.js';
const emit = defineEmits(['close', 'preview']);
const props = defineProps({ preview: Boolean });
const protect = ref('');
const selected = ref(0);
const extras = computed(() =>
  Object.entries(parts.value).filter(([k, x]) => !locks.value[k] && !own.value[k] && x.verified && x.price)
);
const proposal = computed(() => {
  const hold = { ...locks.value };
  if (protect.value && parts.value[protect.value]) hold[protect.value] = parts.value[protect.value].id;
  return repairPlans({
    parts: parts.value,
    items: [...picks.value, ...pairs.value],
    prefs: o,
    own: own.value,
    locks: hold,
  });
});
const option = computed(() => proposal.value.options[selected.value] || proposal.value.options[0]);
const changed = computed(
  () =>
    option.value?.changed.map((k) => {
      const a = parts.value[k],
        b = option.value.parts[k],
        [label, score] = metric(k, o);
      const fn = (x) => x && score(x);
      return {
        k,
        a,
        b,
        metric: fn(a) && fn(b) && fn(a) !== fn(b) ? label + ' ' + fn(a) + ' → ' + fn(b) : '',
        diff: Math.round(((b?.price || 0) - (a?.price || 0)) * 100) / 100,
      };
    }) || []
);
watch(option, () => {
  if (props.preview) emit('preview', null);
});
function apply() {
  const v = option.value;
  if (!v || v.over) return;
  remember();
  manual.value = setIds(v.parts);
  s.edit = true;
  s.quoted = 0;
  emit('close');
  note('已应用，保留了 ' + v.kept + ' 件原配件。可以撤销。');
}
const buttonName = (x) =>
  !x.removed
    ? '补齐空位'
    : '换' +
      x.changed
        .filter((k) => parts.value[k])
        .map((k) => names[k])
        .join('和');
</script>
<template>
  <div class="repair">
    <div class="row">
      <h3>{{ report.errors.length ? '尽量少换件' : '保留原件，补齐清单' }}</h3>
      <button class="text push" @click="emit('close')">收起 <X /></button>
    </div>
    <label v-if="extras.length && (report.errors.length || amount > o.budget)"
      >想留下哪件？
      <select aria-label="额外保留的配件" v-model="protect" @change="selected = 0">
        <option value="">保留已锁定和已有的配件</option>
        <option v-for="[k, x] in extras" :value="k">{{ names[k] }} · {{ x.title }}</option>
      </select>
    </label>
    <p v-if="proposal.reason" role="status">{{ proposal.reason }}</p>
    <template v-if="option">
      <div class="selectors" v-if="proposal.options.length > 1">
        <button v-for="(x, i) in proposal.options" :aria-pressed="x === option" @click="selected = i">
          {{ buttonName(x) }}
        </button>
      </div>
      <div class="sum">
        <span>保留 {{ option.kept }} 件 · {{ buttonName(option) }}</span
        ><b>{{ money(option.cost) }}</b>
      </div>
      <div v-for="r in changed" :key="r.k" class="change">
        <Part :kind="r.k" />
        <div>
          <small>{{ names[r.k] }} · {{ r.a ? r.a.title : '待补充' }} </small>
          <button v-if="r.b" class="target" @click="see(r.b)">{{ r.b.title }} <ChevronRight /></button>
          <b v-else>使用核显</b>
          <small v-if="r.metric">{{ r.metric }}</small>
        </div>
        <b v-if="!r.a || r.a.price"
          >{{ r.diff > 0 ? '+' : r.diff < 0 ? '−' : '' }}{{ money(Math.abs(r.diff)) }}</b
        >
      </div>
      <div class="row action">
        <button
          v-if="s.page === 'build'"
          class="outline tryRepair"
          :aria-pressed="preview"
          @click="emit('preview', preview ? null : option.parts)"
        >
          <Box />{{ preview ? '看原方案' : '试装预览' }}
        </button>
        <span v-if="option.over" class="negative">超出预算 {{ money(option.over) }}，仅比较</span>
        <template v-else>
          <span v-if="report.missing.length">预算余量 {{ money(o.budget - option.cost) }}</span>
          <span v-else-if="option.delta"
            >{{ option.delta > 0 ? '多花' : '省下' }} {{ money(Math.abs(option.delta)) }}</span
          >
          <span v-else>总价不变</span>
          <button class="primary push" @click="apply">采用此方案 <ArrowRight /></button>
        </template>
      </div>
      <small>先试少换件，再比较用途和总价。自动选配对供电线材与散热有额外预留。点击采用后可撤销。</small>
    </template>
  </div>
</template>
<style scoped>
.repair {
  padding: 17px 18px;
  border-radius: var(--r-md);
  border: 1px solid color-mix(in srgb, var(--accent) 27%, var(--line));
  margin: 14px 0;
  background: color-mix(in srgb, var(--tint) 50%, var(--paper));
}
.repair h3 {
  font-size: var(--t-md);
}
.repair label {
  margin: 10px 0;
  font-size: var(--t-sm);
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  align-items: center;
  gap: 10px;
  color: var(--mute);
}
.repair select {
  min-width: 0;
  width: 100%;
  color: var(--ink);
  text-overflow: ellipsis;
}
.repair p {
  font-size: var(--t-base);
  color: var(--warn);
}
.selectors {
  display: flex;
  flex-wrap: wrap;
  gap: 7px;
  margin: 12px 0;
}
.selectors button {
  border-radius: var(--r-sm);
  border: 1px solid var(--line);
  background: var(--paper);
  padding: 8px 13px;
  font-size: var(--t-base);
}
.selectors button[aria-pressed='true'] {
  border-color: var(--accent);
  font-weight: 650;
  color: var(--accent);
  background: var(--tint);
}
.sum,
.action {
  font-size: var(--t-base);
  display: flex;
  justify-content: space-between;
  align-items: center;
  color: var(--accent);
  gap: 12px;
  margin: 15px 0 10px;
  overflow-wrap: anywhere;
  flex-wrap: wrap;
}
.sum b {
  font-size: var(--t-lg);
  line-height: 1;
}
.change {
  display: grid;
  grid-template-columns: 37px minmax(0, 1fr) auto;
  gap: 11px;
  padding: 12px 0;
  border-block: 1px solid var(--line);
  align-items: center;
}
.change + .change {
  border-top: 0;
}
.change .target {
  font-size: var(--t-base);
  text-align: left;
  font-weight: 650;
  color: var(--ink);
  overflow-wrap: anywhere;
}
.change .target:hover {
  color: var(--accent);
  text-decoration: underline;
}
.change svg {
  width: 14px;
  vertical-align: middle;
}
.change :deep(.part) {
  width: 37px;
  height: 37px;
}
.change b {
  font-size: var(--t-base);
}
.change small {
  display: block;
  font-size: var(--t-sm);
  overflow-wrap: anywhere;
}
.repair .action .primary {
  min-height: 42px;
  padding: 9px 16px;
}
@media (max-width: 520px) {
  .repair {
    padding: 12px;
  }
  .repair label {
    grid-template-columns: minmax(0, 1fr);
    gap: 4px;
  }
  .change {
    grid-template-columns: minmax(0, 1fr) auto;
    gap: 8px;
  }
  .change :deep(.part) {
    display: none;
  }
  .repair .action .primary {
    padding-inline: 11px;
  }
}
.repair .tryRepair {
  min-height: 42px;
  padding: 8px 12px;
  background: var(--paper);
}
.repair .tryRepair[aria-pressed='true'] {
  color: var(--accent);
  border-color: var(--accent);
}
@media (max-width: 520px) {
  .repair .action {
    gap: 8px;
  }
  .repair .action > span {
    order: -1;
    flex-basis: 100%;
  }
  .repair .tryRepair {
    padding: 8px 10px;
  }
}
</style>
