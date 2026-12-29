<script setup>
import { percent } from './input.js';
import { computed, ref } from 'vue';
import {
  s,
  o,
  byId,
  parts,
  picks,
  pairs,
  desk,
  go,
  note,
  own,
  locks,
  manual,
  remember,
  report,
} from './state';
import { cost, benefit, money, frontier, choose, scenes, conflicts, names, round } from './engine';
import { setIds } from './state';
const fromDevice = !!s.detectedIds;
const old = ref(s.detectedIds || setIds(parts.value)),
  cash = ref(2000),
  keeping = ref([]);
s.detectedIds = null;
const oldParts = computed(() =>
  Object.fromEntries(
    Object.entries(old.value)
      .filter(([k, id]) => byId.value[id])
      .map(([k, id]) => [k, byId.value[id]])
  )
);
const plans = [
  ['只换显卡', ['gpu']],
  ['处理器与散热', ['cpu', 'cooler']],
  ['显卡与电源', ['gpu', 'psu']],
  ['升级平台', ['cpu', 'cooler', 'ram', 'mb']],
  ['保留机箱与硬盘', ['cpu', 'cooler', 'ram', 'mb', 'psu', 'gpu']],
  ['自由升级', Object.keys(names)],
];
function apply(plan) {
  remember();
  manual.value = setIds(plan.row.parts);
  own.value = plan.keep;
  locks.value = { ...plan.keep };
  Object.assign(o, options.value);
  o.budget = cash.value;
  s.edit = true;
  s.quoted = 0;
  o.monitor = !!manual.value.monitor;
  go('build');
}
const options = computed(() => ({
  ...o,
  monitor: !!old.value.monitor,
  monitorHz: 0,
  minM2: 0,
  cooler: '',
  hdd: 0,
  white: false,
  black: false,
  glass: false,
  wifi: false,
  modelGPU: '',
  gpuMemory: 0,
  ddr: 0,
  integrated: false,
  modelCPU: '',
  platform: '',
  gpuBrand: '',
  prefer: '',
  ban: '',
  ram: 16,
  ssd: 500,
  vram: 0,
  fps: 0,
  style: 2,
}));
const oldScore = computed(() => benefit(oldParts.value, options.value));
const existing = computed(() => conflicts(oldParts.value, options.value));
const all = computed(() =>
  plans.map(([name, replace]) => {
    const keep = Object.fromEntries(
      Object.entries(old.value).filter(([k, id]) => id && (!replace.includes(k) || keeping.value.includes(k)))
    );
    const candidate = frontier(Object.values(byId.value), options.value, keep, keep, old.value);
    return { name, keep, candidate };
  })
);
const choices = computed(() =>
  all.value.map((plan) => {
    const row = choose(plan.candidate, cash.value, 2);
    const diff = row ? round(benefit(row.parts, options.value).score - oldScore.value.score) : null;
    const keep = { ...plan.keep };
    for (const [k, v] of Object.entries(row?.parts || {})) if (v.id === old.value[k]) keep[k] = v.id;
    const changes = Object.entries(row?.parts || {}).filter(([k, v]) => !keep[k]);
    return {
      ...plan,
      keep,
      row,
      diff,
      changes,
      repeat: Object.keys(keep).length > Object.keys(plan.keep).length,
    };
  })
);
function sample() {
  const rules = {
    cpu: 'i5-12400F',
    gpu: 'RTX 3050 6GB',
    mb: 'H610M-K D4',
    ram: '16G(8G*2)',
    ssd: 'NV3 1T NVME',
    case: 'A21白色',
    psu: '华夏650HC',
    cooler: 'TL-AX 120 R SE（单塔四热管 无光 双平台',
  };
  old.value = Object.fromEntries(
    Object.entries(rules).map(([k, n]) => [
      k,
      picks.value.find((x) => x.cat === k && (x.code === n || x.name.includes(n)))?.id || '',
    ])
  );
  keeping.value = [];
  cash.value = 3500;
}
</script>
<template>
  <div class="page max">
    <div class="row pagehead">
      <div>
        <h1>旧机怎么升级？</h1>
        <p>把还能用的配件留下，只为真正替换的部件付钱。</p>
      </div>
      <button class="soft push" @click="go('device')"><Monitor />检测这台电脑</button>
      <button class="outline" @click="sample">试一台旧主机</button
      ><button class="soft" @click="go('check')">用截图录入</button>
    </div>
    <div class="simgrid alignStart">
      <div class="surface">
        <h2>手里的电脑</h2>
        <p class="fine gapTop">
          {{
            fromDevice ? '已带入确认的硬件，请补齐其余型号。' : '默认读入工作台清单。'
          }}勾选只保留不更换的部件。
        </p>
        <div class="row rankrow" v-for="k in Object.keys(names).filter((k) => k !== 'hdd' || old.hdd)">
          <label style="min-width: 84px"
            ><input type="checkbox" v-model="keeping" :value="k" :disabled="!old[k]" />{{ names[k] }}</label
          ><select class="grow" v-model="old[k]" :aria-label="'已有' + names[k]">
            <option value="">暂无</option>
            <option v-for="x in [...picks, ...pairs].filter((x) => x.cat === k)" :value="x.id">
              {{ x.title }}
            </option>
          </select>
        </div>
        <div class="warning" v-if="existing.errors.length">
          {{ existing.errors.map((x) => x.s).join(' ') }}
        </div>
      </div>
      <div class="surface">
        <div class="row">
          <h2>新增预算</h2>
          <label class="push"
            >¥
            <input
              type="number"
              v-model.number="cash"
              min="0"
              max="100000"
              @change="cash = Math.max(0, Math.min(100000, +cash))"
          /></label>
        </div>
        <input
          type="range"
          aria-label="调整升级预算"
          min="0"
          max="18000"
          step="100"
          :style="{ '--fill': percent(cash, 0, 18000) }"
          v-model.number="cash"
          class="gapTop"
        />
        <div class="row pills gapTop">
          <button v-for="(m, i) in scenes" @click="o.use = i" :class="{ active: o.use === i }">
            {{ m }}
          </button>
        </div>
        <div v-for="v in choices" class="model">
          <div class="row">
            <b>{{ v.name }}</b><b class="push">{{
              v.row
                ? money(v.row.cost)
                : v.candidate.list.length
                  ? '最低 ' + money(v.candidate.list[0].cost)
                  : '约束冲突'
            }}</b>
          </div>
          <template v-if="v.row"
            ><p>{{ v.changes.map(([k, x]) => x.title).join('、') || '全部保留' }}</p>
            <p class="fine" v-if="v.repeat">已自动复用同型号的旧件，本次不重复计费。</p>
            <div class="row">
              <span class="positive">{{
                existing.missing.length || existing.errors.length
                  ? '旧机未完整确认'
                  : '用途分变化 ' + (v.diff > 0 ? '+' : '') + v.diff
              }}</span><button class="text push" @click="apply(v)">带到工作台 <ArrowRight /></button></div
          ></template>
          <p class="fine" v-else>{{ v.candidate.list.length ? '超出新增预算。' : v.candidate.reason }}</p>
        </div>
        <p class="fine">
          未计二手残值与服务费。暂以已建规则的硬件为限。方案按用途重算，不沿用工作台的品牌筛选。用途分是内部相对量，不能当作性能提升百分比。
        </p>
      </div>
    </div>
  </div>
</template>
