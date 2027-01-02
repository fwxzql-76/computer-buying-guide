<script setup>
import { appearance, feTrial } from './state';

import { FE_ID } from './flagship';
import Flagship from './Flagship.vue';
import { portableRequest } from './bookFilters';

import { MAX_BUDGET } from './budget.js';
import BudgetSlider from './BudgetSlider.vue';
import { onUnmounted } from 'vue';
import { decode } from './state';
import Money from './Money.vue';
import { percent } from './input.js';
import { useNarrow } from './screen.js';
import ModelBudget from './ModelBudget.vue';
import GuideMode from './GuideMode.vue';
import Repair from './Repair.vue';
import NeedsPreview from './NeedsPreview.vue';
import { profiles } from './needs.js';
import { defineAsyncComponent, ref, shallowRef, computed, watch, nextTick } from 'vue';
import {
  desk,
  o,
  budgetFloor,
  s,
  go,
  start,
  solve,
  unlockAll,
  selectUse,
  blank,
  setAuto,
  setIds,
  reset,
  lock,
  locks,
  own,
  manual,
  parts,
  amount,
  report,
  result,
  api,
  data,
  performance,
  front,
  see,
  byId,
  back,
  note,
  removePart,
  pick,
  exportParts,
  openBudget,
  remember,
  allBrands,
  status,
} from './state';
import {
  base,
  names,
  money,
  scenes,
  resolutions,
  benefit,
  initial,
  draw,
  psNeed,
  choose,
  shellUpgrade,
  round,
  unionHistory,
  cost,
} from './engine';
const narrow = useNarrow();
const mobileTab = ref(s.page === 'auto' ? 'needs' : 'list');
const explainer = {
  cpu: '影响计算和多任务',
  gpu: '影响画质和游戏流畅度',
  ram: '决定能同时打开多少程序',
  mb: '连接配件，决定能否升级',
  case: '容纳配件，影响散热',
  cooler: '给处理器降温',
  psu: '给整机供电',
  ssd: '系统和常用软件装在这里',
  hdd: '额外存放照片和素材',
  monitor: '显示画面',
};
function chooseTab(t) {
  if ((t === 'preview' && s.page === 'auto') || (t === 'needs' && s.page === 'build')) {
    s.mobileTarget = t;
    go(t === 'preview' ? 'build' : 'auto');
  } else {
    if (t !== 'preview') trial.value = null;
    mobileTab.value = t;
    window.scrollTo(0, 0);
  }
}
watch(
  () => s.page,
  (page) => {
    if (!['auto', 'build'].includes(page)) return;
    mobileTab.value = s.mobileTarget || (page === 'auto' ? 'needs' : 'list');
    s.mobileTarget = '';
  },
  { immediate: true }
);
const Rig = defineAsyncComponent(() => import('./Rig.vue'));
const list = computed(() => [
  ...base,
  ...(o.monitor || parts.value.monitor ? ['monitor'] : []),
  ...(parts.value.hdd ? ['hdd'] : []),
]);
const expanded = ref(false),
  failed3D = ref(false),
  mode = computed({
    get: () => (failed3D.value ? '平面' : appearance.mode),
    set: (value) => {
      failed3D.value = false;
      appearance.mode = value;
    },
  }),
  stats = ref(false);
const styles = ['均衡', '省预算', '优先性能', '看重扩展'];
const bad = (k) => report.value.errors.some((x) => x.keys.includes(k));
function modify() {
  if (s.edit) {
    s.edit = false;
    s.quoted = 0;
  }
}
function fast(i) {
  remember();
  o.style = i;
  modify();
}
function onUse(i) {
  selectUse(i);
  modify();
}
const repairVisible = ref(false);
const trial = shallowRef(null);
watch(
  () => s.page,
  () => {
    trial.value = null;
    budgetOpen.value = false;
  }
);
const fePreview = computed(() =>
  !s.edit && !result.value && o.modelGPU === 'RTX 5090' && !byId.value[FE_ID]?.price && !own.value.gpu
    ? feTrial.value
    : null
);
const viewParts = computed(
  () => trial.value || (s.previewIds ? decode(s.previewIds) : fePreview.value?.parts || parts.value)
);
const previewCost = computed(() => {
  const active = trial.value || (s.previewIds ? decode(s.previewIds) : null);
  if (!active || !active.cpu) return null;
  return cost(active, own.value);
});
const budgetSplit = computed(() => {
  const total = amount.value || 1;
  const p = parts.value;
  const gpu = p.gpu && own.value.gpu !== p.gpu.id ? p.gpu.price || 0 : 0;
  const cpu = p.cpu && own.value.cpu !== p.cpu.id ? p.cpu.price || 0 : 0;
  const other = Math.max(0, total - gpu - cpu);
  return {
    gpu: Math.round((gpu / total) * 100),
    cpu: Math.min(100 - Math.round((gpu / total) * 100), Math.round((cpu / total) * 100)),
    other: Math.max(0, 100 - Math.round((gpu / total) * 100) - Math.round((cpu / total) * 100)),
    gpuCost: gpu,
    cpuCost: cpu,
    otherCost: other,
  };
});
const shellOption = computed(() =>
  s.edit || !result.value ? null : shellUpgrade(front.value, result.value, +o.budget)
);
function upgradeShell() {
  const proposal = shellOption.value;
  if (!proposal) return;
  remember();
  Object.assign(locks.value, proposal.shellChanges);
  note(
    '已升级并锁定' +
      Object.keys(proposal.shellChanges)
        .map((k) => names[k])
        .join('和') +
      '，可撤销'
  );
}
const budgetOpen = ref(false),
  hovered = ref(''),
  recent = ref([]),
  savedNow = ref(false);
let pulseTimer, saveTimer;
watch(
  () => desk.builds[0]?.id,
  (id) => {
    if (!id) return;
    savedNow.value = true;
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => (savedNow.value = false), 1800);
  }
);
watch(
  () => setIds(parts.value),
  (now, old) => {
    recent.value = list.value.filter((k) => now[k] !== old[k]);
    clearTimeout(pulseTimer);
    pulseTimer = setTimeout(() => (recent.value = []), 700);
  }
);
onUnmounted(() => {
  clearTimeout(pulseTimer);
  clearTimeout(saveTimer);
});
function invest(key, value) {
  const old = o[key];
  if (locks.value[key] || own.value[key]) return note('先解锁该配件再调整');
  o[key] = value;
  if (!result.value) {
    o[key] = old;
    return note('余款不足或与当前条件冲突，保留原清单');
  }
  const cost = result.value.cost;
  o[key] = old;
  remember();
  o[key] = value;
  note('已重新搭配，参考合计 ' + money(cost) + '，可撤销');
}
function showTrial(value) {
  trial.value = value;
  if (!value) return;
  mode.value = '3D';
  if (narrow.value) chooseTab('preview');
}
function previewPick(k) {
  if (fePreview.value) {
    if (fePreview.value.parts[k]) see(fePreview.value.parts[k]);
    return;
  }
  if (trial.value) {
    if (trial.value[k]) see(trial.value[k]);
    return;
  }
  hovered.value = k;
  document.querySelector('.billrow[data-kind="' + k + '"]')?.scrollIntoView({ block: 'nearest' });
  pick(k);
}
function finishTrial() {
  trial.value = null;
  if (narrow.value) {
    chooseTab('list');
    nextTick(() => document.querySelector('.repair')?.scrollIntoView({ block: 'center' }));
  }
}
watch(repairVisible, (visible) => {
  if (!visible) trial.value = null;
});

function compensate() {
  repairVisible.value = !repairVisible.value;
}
watch(
  () => JSON.stringify([setIds(parts.value), o, locks.value, own.value, data.value.updated, amount.value]),
  () => {
    repairVisible.value = false;
  }
);
const saving = computed(() => choose(front.value, +o.budget, 1));
const fastest = computed(() => choose(front.value, +o.budget, 2));
function keepDrive() {
  const previous = result.value?.storageUpgrade?.before;
  if (!previous || s.edit || own.value.ssd || locks.value.ssd) return;
  remember();
  locks.value.ssd = previous.id;
  note('已锁定原固态硬盘，解锁后可继续自动扩容');
}
const compareGpu = computed(() => {
  const next = fastest.value?.parts.gpu,
    current = parts.value.gpu;
  if (o.use !== 0 || !next || !current || next.chip === current.chip) return '';
  const change = (field) => {
    const a = current[field]?.[o.res],
      b = next[field]?.[o.res];
    if (!(a > 0 && b > 0)) return '';
    return a + ' → ' + b;
  };
  const raster = change('fps'),
    ray = change('rt');
  return [raster && '普通 ' + raster, ray && '光追 ' + ray].filter(Boolean).join('，');
});
const gain = computed(() => {
  if (!fastest.value || !result.value) return '';
  const g = fastest.value.parts.gpu,
    current = performance.value,
    other = benefit(fastest.value.parts, o);
  if (!current.fps || !other.fps || o.use !== 0) return '';
  const delta = round(other.fps - current.fps);
  return delta > 0
    ? '再花 ' +
        money(fastest.value.cost - amount.value) +
        ' 可换到 ' +
        g.code +
        '，显卡综合基准多 ' +
        delta +
        ' FPS。'
    : '当前预算的最高效用方案没有更高的显卡基准。';
});
const budgetAdvice = computed(() => {
  if (o.workload === 'daily') return '轻办公优先控制成本。编程、多开虚拟机时可改为综合办公。';
  if (!front.value.list.length) return '';
  const next = front.value.list.find((x) => x.cost > +o.budget);
  if (next) return '下一档还需 ' + money(next.cost - o.budget) + '，可在预算模拟查看变化。';
  if (o.use === 1 && !parts.value.gpu)
    return '核显办公的处理器、内存与固态已到当前候选上限。可按需增加显示器、资料盘或兼顾图形工作。';
  return '已覆盖当前可自动搭配的最高性能组合。请核对锁定项、显存和容量需求，余款可保留。';
});
function officeProfile(profile) {
  remember();
  o.workload = profile;
  o.secondary = profile === 'daily' ? -1 : 2;
  s.edit = false;
}
const minimum = computed(() => front.value.list[0]?.cost);
const kitChoices = computed(() =>
  [
    ['更省预算', saving.value, 1],
    ['优先性能', fastest.value, 2],
  ]
    .filter(([, row]) => row && row.cost !== amount.value)
    .filter((el, i, a) => a.findIndex((v) => v[1].cost === el[1].cost) === i)
);
const needs = computed(() =>
  [
    o.monitor ? '含显示器' : '仅主机',
    profiles[o.workload]?.label,
    o.secondary >= 0 ? '兼顾' + scenes[o.secondary] : '',
    o.use === 3 && o.cuda ? 'CUDA' : '',
    o.use === 3 && o.proGPU ? '允许裸包专业卡' : '',
    o.ram + 'GB 内存起',
    o.ssd + 'GB 固态起',
    o.hdd ? o.hdd / 1000 + ' TB 机械盘' : '',
    o.monitor && o.monitorHz ? o.monitorHz + ' Hz 起' : '',
    o.minM2 ? o.minM2 + ' 个 M.2 起' : '',
    o.cooler === 'liquid' ? '水冷' : o.cooler === 'air' ? '风冷' : o.cooler ? o.cooler + ' mm 水冷' : '',
    o.wifi ? 'Wi-Fi' : '',
    o.white ? '白色机箱' : '',
    o.black ? '深色机箱' : '',
    o.glass ? '海景房' : '',
    o.quiet ? '低功耗' : '',
    o.platform,
    o.gpuBrand,
    o.modelCPU,
    o.modelGPU,
    o.gpuMemory ? o.gpuMemory + ' GB 显卡版' : '',
    o.ddr ? 'DDR' + o.ddr : '',
    o.vram ? o.vram + 'GB 显存起' : '',
    o.fps ? '综合 ≥ ' + o.fps + ' FPS' : '',
    o.rt ? '光追' : '',
    o.ban ? '排除 ' + o.ban : '',
    o.prefer ? '偏好 ' + o.prefer : '',
  ].filter(Boolean)
);
const gpuShare = computed(() => {
  if (!parts.value.gpu) return '使用核显，省去独立显卡';
  if (own.value.gpu) return '沿用原显卡，无需再买';
  if (!parts.value.gpu.price || !amount.value) return '显卡价格待核对';
  return '显卡占采购额 ' + Math.round((parts.value.gpu.price / amount.value) * 100) + '%';
});
const choices = computed(() => front.value.list.filter((x) => x.cost > +o.budget));
function why(k) {
  const p = parts.value,
    x = p[k];
  if (!x) return '';
  if (!x.verified) return x.spec || '规格待核实';
  return (
    {
      cpu: [x.socket, x.spec.split(' / ')[0], x.igpu ? '有核显' : '需独显'].join(' · '),
      mb: [x.socket, 'DDR' + x.ddr, x.size, x.wifi ? '含无线' : ''].filter(Boolean).join(' · '),
      ram:
        x.capacity +
        ' GB · DDR' +
        x.ddr +
        (x.quantity === 2 ? ' · 同款两条合价' : x.kit ? ' · 套装' : ' · 单条'),
      ssd: x.gb + ' GB · NVMe',
      psu: x.power + ' W · 建议至少 ' + psNeed(p.cpu, p.gpu) + ' W',
      case: '显卡限长 ' + x.limit + ' mm · 限高 ' + x.height + ' mm',
      cooler: x.radiator ? '水冷 · 顶置 ' + x.radiator + ' mm 冷排' : '风冷 · 高 ' + x.height + ' mm',
      hdd: x.gb / 1000 + ' TB · SATA 机械硬盘',
      gpu: x.code + ' · ' + x.length + ' mm',
      monitor: [resolutions[x.res], x.hz ? x.hz + ' Hz' : ''].filter(Boolean).join(' · '),
    }[k] || x.spec
  );
}
const reasons = computed(() => {
  const { cpu: a, gpu: g, ram: r, ssd: d } = parts.value;
  if (!a?.verified) return '可以从处理器或显卡开始，也可以把手里已有的配件标成「已有」，再自动补齐。';
  return [
    o.use === 1 && !g
      ? '用处理器核显承担日常显示，省下独显成本。'
      : g?.fps?.length
        ? '按 ' + resolutions[o.res] + ' ' + (o.rt ? '光追' : '光栅') + ' 测试套件对比显卡。'
        : '当前没有适用的显卡测试数据。',
    o.use === 3 && g?.vram
      ? '显存 ' + g.vram + ' GB，能否运行模型还取决于量化与上下文。'
      : o.use === 2
        ? '剪辑优先多线程能力和内存，也要核实软件的编码支持。'
        : '',
    o.quiet ? '按较低功耗与散热余量筛选，未实测噪音。' : '',
    o.white ? '白色要求作用于机箱，其余配件尽量匹配。' : '',
  ].join(' ');
});
</script>
<template>
  <div class="max page builder">
    <div class="row pagehead buildHead">
      <div>
        <div class="workTitle">
          <h1>{{ s.page === 'auto' ? '智能装机' : '装机工作台' }}</h1>
          <div v-if="!narrow" class="workMode" aria-label="工作台视图">
            <button :aria-pressed="s.page === 'auto'" @click="go('auto')">按需求选</button
            ><button :aria-pressed="s.page === 'build'" @click="go('build')">自由换件</button>
          </div>
        </div>
        <p>
          {{
            s.page === 'auto'
              ? '调整用途或预算，清单和总价会一起更新。'
              : '点型号看详情，锁定想保留的配件，再试着换一件。'
          }}
        </p>
      </div>
      <div class="row push buildMenu">
        <button class="outline" @click="go('prices')"><Activity />整单核价</button>
        <button v-if="!narrow" class="primary" @click="s.panel = 'save'" :disabled="!parts.cpu && !s.edit">
          <Bookmark />{{ savedNow ? '已保存' : '保存配置' }}
        </button>
        <details class="buildMore">
          <summary>更多 <ChevronDown /></summary>
          <div>
            <GuideMode />
            <button @click="blank">{{ narrow ? '新建清单' : '从空清单开始' }}</button>
            <button @click="go('extra')">预留外设费用</button>
          </div>
        </details>
      </div>
    </div>
    <div class="mobileTabs" v-if="narrow">
      <button
        v-for="[id, label] in [
          ['needs', '需求'],
          ['list', '配置清单'],
          ['preview', '3D 整机'],
        ]"
        :aria-pressed="mobileTab === id"
        @click="chooseTab(id)"
      >
        {{ label }}
      </button>
    </div>
    <div v-if="narrow && mobileTab !== 'list'" class="jumpList">
      <span
        >采购参考 <b>{{ parts.cpu ? money(amount) : '待选' }}</b></span
      >
      <button class="primary" @click="chooseTab('list')">查看配置清单</button>
    </div>
    <div class="work" :class="{ auto: s.page === 'auto' }">
      <section class="toolpanel" v-if="s.page === 'auto' && (!narrow || mobileTab === 'needs')">
        <label v-if="narrow" class="row"
          >{{ budgetFloor ? '整机预算' : '新增预算' }}（元）<input
            type="number"
            aria-label="输入预算上限"
            class="push"
            v-model.number="o.budget"
            step="0.01"
            :min="budgetFloor"
            :max="MAX_BUDGET"
            @input="s.explicitBudget = true"
            @change="
              o.budget = Math.max(budgetFloor, Math.min(MAX_BUDGET, Math.round(+o.budget * 100) / 100))
            "
        /></label>
        <div class="row">
          <h3>装机需求</h3>
          <button class="text push" @click="reset"><RotateCcw />重置</button>
        </div>
        <form @submit.prevent="start" class="needtext">
          <textarea
            rows="2"
            v-model="s.q"
            aria-label="用文字填写装机需求"
            placeholder="例如 8500 玩游戏，白色海景房，32G 内存"
            maxlength="200"
          ></textarea
          ><button class="soft full">
            {{ portableRequest(s.q) ? '按需求选笔记本' : '识别并生成' }} <ArrowRight />
          </button>
        </form>
        <NeedsPreview />
        <div class="eyeline">常用场景</div>
        <div class="two pills">
          <button v-for="(t, i) in scenes" :class="{ active: o.use === i }" @click="onUse(i)">{{ t }}</button>
        </div>
        <label class="column gapTop"
          >具体用途
          <select v-model="o.workload" @change="modify">
            <option value="">通用</option>
            <option
              v-for="[key, v] in Object.entries(profiles).filter(([, p]) => p.use === o.use)"
              :value="key"
            >
              {{ v.label }}
            </option>
          </select>
        </label>
        <label v-if="o.use === 3" class="gapTop"
          ><input type="checkbox" v-model="o.cuda" @change="modify" />需要 NVIDIA CUDA</label
        >
        <template v-if="o.use === 3">
          <label class="gapTop"
            ><input type="checkbox" v-model="o.proGPU" @change="modify" />也考虑专业卡（裸包）</label
          >
          <p class="fine" v-if="o.proGPU">以工作站版为参考，需单独确认成色、驱动、保修与转接线。</p>
          <ModelBudget />
        </template>
        <label class="column gapTop"
          >兼顾的用途<select v-model="o.secondary" @change="modify">
            <option :value="-1">只考虑主要用途</option>
            <option v-for="(v, i) in scenes" :value="i" :disabled="i === o.use">{{ v }}</option>
          </select></label
        >
        <div class="eyeline">显示分辨率</div>
        <div class="pills row">
          <button
            v-for="(r, i) in resolutions"
            :class="{ active: o.res === i }"
            @click="
              o.res = i;
              modify();
            "
          >
            {{ r }}
          </button>
        </div>
        <div v-if="o.modelCPU || o.modelGPU" class="lockline">
          <button
            v-if="o.modelCPU"
            @click="
              o.modelCPU = '';
              modify();
            "
          >
            {{ o.modelCPU }} <X /></button
          ><button
            v-if="o.modelGPU && o.modelGPU !== 'RTX 5090'"
            @click="
              o.modelGPU = '';
              o.gpuMemory = 0;
              modify();
            "
          >
            {{ o.modelGPU }} {{ o.gpuMemory ? o.gpuMemory + 'GB' : '' }} <X />
          </button>
        </div>
        <Flagship v-if="o.budget >= 20000 || o.vram > 16 || o.modelGPU === 'RTX 5090'" />
        <div class="eyeline">最低容量</div>
        <div class="two">
          <label class="column"
            >内存<select v-model="o.ram" @change="modify">
              <option v-for="n in [16, 24, 32, 48, 64]" :value="n">{{ n }} GB</option>
            </select></label
          ><label class="column"
            >固态<select v-model="o.ssd" @change="modify">
              <option v-for="n in [500, 1000, 2000, 4000]" :value="n">{{ n }} GB</option>
            </select></label
          >
        </div>
        <small v-if="[24, 48].includes(o.ram)" class="fine"
          >容量为下限。24 / 48 GB 新单条仅匹配已知单槽容量充足的 DDR5 主板，购买前请核对 BIOS。</small
        >
        <small v-if="o.ram === 64" class="fine">同型号 32 GB 内存按两条计价，需核对插槽与同批次。</small>
        <details class="gapTop" :open="!!(o.hdd || o.cooler || o.minM2 || o.monitor)">
          <summary>扩展存储、散热和屏幕</summary>
          <div class="options">
            <label
              >加机械盘<select v-model="o.hdd" @change="modify">
                <option :value="0">不加</option>
                <option v-for="n in [1, 2, 4, 8]" :value="n * 1000">{{ n }} TB 起</option>
              </select></label
            >
            <label
              >M.2 插槽<select v-model="o.minM2" @change="modify">
                <option :value="0">不限</option>
                <option :value="1">已核实 1 个起</option>
                <option :value="2">已核实 2 个起</option>
              </select></label
            >
            <label
              >散热方式<select v-model="o.cooler" @change="modify">
                <option value="">不限</option>
                <option value="air">风冷</option>
                <option value="liquid">顶置水冷</option>
                <option value="240">240 mm 水冷</option>
                <option value="360">360 mm 水冷</option>
              </select></label
            >
            <label v-if="o.monitor"
              >刷新率下限<select v-model="o.monitorHz" @change="modify">
                <option :value="0">不限</option>
                <option v-for="n in [60, 120, 144, 165, 180, 200, 240, 360]" :value="n">{{ n }} Hz</option>
              </select></label
            >
          </div>
        </details>
        <div class="rule"></div>
        <div class="checks">
          <label
            v-for="(t, k) in {
              monitor: '含显示器',
              white: '白色机箱',
              black: '深色机箱',
              glass: '海景房',
              wifi: 'Wi-Fi',
              quiet: '低功耗',
              rt: '看光追',
            }"
            ><input
              type="checkbox"
              v-model="o[k]"
              @change="
                if (k === 'white') o.black = false;
                if (k === 'black') o.white = false;
                modify();
              "
            />{{ t }}</label
          >
        </div>
        <div class="rule"></div>
        <details>
          <summary>品牌与性能条件</summary>
          <div class="options">
            <label>仅使用处理器核显<input type="checkbox" v-model="o.integrated" @change="modify" /></label
            ><label
              >内存代际<select v-model="o.ddr" @change="modify">
                <option :value="0">不限</option>
                <option :value="4">DDR4</option>
                <option :value="5">DDR5</option>
              </select></label
            >
            <label
              >处理器平台<select v-model="o.platform" @change="modify">
                <option value="">不限</option>
                <option v-for="x in ['Intel', 'AMD', 'AM4', 'AM5', 'LGA1700', 'LGA1851']">{{ x }}</option>
              </select></label
            >
            <label
              >显卡系列<select v-model="o.gpuBrand" @change="modify">
                <option value="">不限</option>
                <option>RTX</option>
                <option>RX</option>
              </select></label
            >
            <label
              >显存下限<select v-model="o.vram" @change="modify">
                <option v-for="n in [0, 8, 12, 16, 24, 32, 48]" :value="n" :disabled="n > 32 && o.use !== 3">
                  {{ n ? n + ' GB' : '不限' }}
                </option>
              </select></label
            >
            <label
              >综合 FPS 下限<input
                type="number"
                v-model.number="o.fps"
                min="0"
                max="500"
                @change="
                  o.fps = Math.max(0, o.fps);
                  modify();
                "
            /></label>
            <label v-for="(t, k) in { prefer: '优先品牌', ban: '排除品牌' }"
              >{{ t
              }}<select v-model="o[k]" @change="modify">
                <option value="">不限</option>
                <option v-for="brand in allBrands">{{ brand }}</option>
              </select></label
            ><small>已锁定配件优先于排除条件。帧率为显卡测试套件指标，非指定游戏承诺。</small>
          </div>
        </details>
      </section>
      <section class="preview" v-else-if="s.page === 'build' && (!narrow || mobileTab === 'preview')">
        <div class="row">
          <div class="pills row">
            <button v-for="v in ['3D', '平面']" @click="mode = v" :class="{ active: mode === v }">
              {{ v }}预览
            </button>
          </div>
          <button class="more" @click="go('auto')"><SlidersHorizontal />详细需求</button>
        </div>
        <div class="trialNote" v-if="fePreview">公版尺寸试装 · 显卡待核价，暂不计整机总价</div>
        <div class="trialNote" v-if="s.previewIds">
          <span
            >仅试装，尚未应用<template v-if="previewCost != null">
              · 试装总价 <b>{{ money(previewCost) }}</b>
              <em v-if="previewCost !== amount"
                >（{{ previewCost > amount ? '+' : '' }}{{ money(previewCost - amount) }}）</em
              ></template
            ></span
          ><button @click="s.previewIds = null">退出预览</button>
        </div>
        <div class="trialNote" v-if="trial" role="status">
          <span
            >试装预览 · 清单尚未修改<template v-if="previewCost != null">
              · 试装总价 <b>{{ money(previewCost) }}</b>
              <em v-if="previewCost !== amount"
                >（{{ previewCost > amount ? '+' : '' }}{{ money(previewCost - amount) }}）</em
              ></template
            ></span
          ><button class="text" @click="finishTrial">返回原方案 <RotateCcw /></button>
        </div>
        <Rig
          v-if="mode === '3D'"
          :trial="!!trial || !!s.previewIds || !!fePreview"
          :focus-key="hovered"
          :pc="viewParts"
          @pick="previewPick"
          @fallback="
            failed3D = true;
            note('3D 暂不可用，已切换为平面预览。');
          "
        />
        <div v-else class="flatRig">
          <button v-for="k in list" @click="previewPick(k)">
            <Part :kind="k" />{{ names[k] }}<small>{{ viewParts[k]?.short || '未安装' }}</small>
          </button>
        </div>
      </section>
      <section class="bill" v-show="!narrow || mobileTab === 'list'">
        <div class="row" v-show="!narrow || budgetOpen || (!s.edit && !result)">
          <h2>{{ s.edit ? '我的搭配' : '推荐清单' }}</h2>
          <div class="row push" v-if="!s.edit">
            <small v-if="desk.expert && front.combos">{{ front.list.length }} 个预算节点</small
            ><button class="text" @click="s.panel = 'source'"><Info />怎么算的</button>
          </div>
          <div v-else class="row push"><button class="text" @click="solve">按锁定项重新配</button></div>
        </div>
        <details v-if="s.lastRequest" class="priorWish">
          <summary>上次输入的需求</summary>
          <p>{{ s.lastRequest }}</p>
          <button
            class="text"
            @click="
              s.q = s.lastRequest;
              go('auto');
            "
          >
            重新编辑
          </button>
        </details>
        <div class="billBudget" v-show="!narrow || budgetOpen || (!s.edit && !result)">
          <div class="row">
            <label
              >{{ budgetFloor ? '预算' : '新增预算' }} ¥
              <input
                aria-label="调整预算金额"
                type="number"
                :min="budgetFloor"
                :max="MAX_BUDGET"
                step="0.01"
                v-model.number="o.budget"
                @input="s.explicitBudget = true"
                @change="
                  o.budget = Math.max(budgetFloor, Math.min(MAX_BUDGET, Math.round(+o.budget * 100) / 100))
                "
            /></label>
            <span class="push">{{ o.use === 1 ? '办公' : resolutions[o.res] + ' · ' + scenes[o.use] }}</span>
          </div>
          <BudgetSlider
            v-model="o.budget"
            label="预算"
            :min="budgetFloor"
            @update:model-value="s.explicitBudget = true"
          />
          <div class="row pills" v-if="!s.edit">
            <button v-for="(t, i) in styles" :class="{ active: o.style === i }" @click="fast(i)">
              {{ t }}
            </button>
          </div>
          <div class="row" v-else>
            <button
              v-if="Object.keys(own).length"
              class="soft"
              @click="
                remember();
                setAuto();
              "
            >
              按剩余预算重新搭配</button
            ><button v-else class="text" @click="solve">手选中 · 按新预算重配</button
            ><button
              class="text push"
              v-if="!report.errors.length && (report.missing.length || amount > o.budget)"
              @click="compensate"
            >
              {{ repairVisible ? '收起备选' : report.missing.length ? '保留可用件并补齐' : '少换件降预算' }}
            </button>
          </div>
        </div>
        <Flagship
          v-if="o.budget >= 25000 || o.vram > 16 || o.modelGPU === 'RTX 5090' || parts.gpu?.specOnly"
        />
        <div class="row billActions">
          <button @click="back()" :disabled="!s.undo.length" class="text"><RotateCcw />撤销</button
          ><button @click="back(true)" :disabled="!s.redo.length" class="text"><RotateCw />重做</button
          ><button v-if="Object.keys(locks).length" class="text push" @click="unlockAll">解除全部锁定</button
          ><small v-else class="push">{{ data.date }} · 渠道未税，非最终售价</small>
          <button @click="go('prices')" class="text priceEntrance"><FileSearch />逐件核价</button>
        </div>
        <div class="guide" v-if="!s.edit && profiles[o.workload]?.use === o.use">
          <b>{{ profiles[o.workload].label }}</b>　{{ profiles[o.workload].hint }}
        </div>
        <div v-if="!s.edit && (o.integrated || o.ddr)" class="lockline">
          <button v-if="o.integrated" @click="o.integrated = false">仅核显 <X /></button
          ><button v-if="o.ddr" @click="o.ddr = 0">DDR{{ o.ddr }} <X /></button>
        </div>
        <div v-if="!s.edit && (o.modelCPU || o.modelGPU)" class="lockline">
          <button v-if="o.modelCPU" @click="o.modelCPU = ''">{{ o.modelCPU }} <X /></button
          ><button
            v-if="o.modelGPU && o.modelGPU !== 'RTX 5090'"
            @click="
              o.modelGPU = '';
              o.gpuMemory = 0;
            "
          >
            {{ o.modelGPU }} {{ o.gpuMemory ? o.gpuMemory + 'GB' : '' }} <X />
          </button>
        </div>
        <div class="lockline" v-if="Object.keys(locks).length">
          <button
            v-for="(id, k) in locks"
            @click="
              remember();
              delete locks[k];
              delete own[k];
            "
          >
            {{ own[k] ? '已有' : '锁定' }} {{ names[k] }} <X />
          </button>
        </div>
        <template v-if="s.edit || result">
          <div class="costbar">
            <div>
              <span>{{ narrow ? '预算 ' + money(o.budget) : '采购参考合计' }}</span><strong
                ><Money :value="amount"
              /></strong>
            </div>
            <b :class="{ negative: amount > o.budget }"
              >{{ amount <= o.budget ? '剩余 ' : '超出 ' }}{{ money(Math.abs(o.budget - amount)) }}</b
            >
            <button v-if="narrow" class="text" :aria-expanded="budgetOpen" @click="budgetOpen = !budgetOpen">
              {{ budgetOpen ? '收起' : '调整预算与策略' }}<ChevronDown />
            </button>
          </div>
          <div
            v-if="!s.edit && result && (result.storageUpgrade || o.budget - amount > o.budget * 0.08)"
            class="surplus"
            v-show="!narrow || budgetOpen"
          >
            <strong v-if="result.storageUpgrade">固态从 2 TB 升至 {{ parts.ssd.gb / 1000 }} TB</strong>
            <b v-else>还可用 {{ money(o.budget - amount) }}</b>
            <p v-if="result.storageUpgrade">
              保留处理器和显卡，扩容多花 {{ money(result.storageUpgrade.extra) }}。
            </p>
            <p v-else>
              {{ budgetAdvice }}
            </p>
            <div v-if="o.style !== 2 && fastest?.cost > amount && compareGpu" class="gpuDelta">
              <b>{{ fastest.parts.gpu.code }} · 再花 {{ money(round(fastest.cost - amount)) }}</b>
              <p>
                显卡综合基准（FPS）<br />{{ compareGpu
                }}<template v-if="fastest.parts.ssd.gb < parts.ssd.gb"
                  >，固态降至 {{ fastest.parts.ssd.gb / 1000 }} TB</template
                >。
              </p>
            </div>
            <div class="row">
              <button v-if="o.style !== 2 && fastest?.cost > amount" @click="fast(2)">
                优先性能 · {{ money(fastest.cost) }} {{ compareGpu ? '' : fastest.parts.gpu?.code }}
              </button>
              <button v-if="result.storageUpgrade" @click="keepDrive">
                锁定 2 TB，省 {{ money(result.storageUpgrade.extra) }}
              </button>
              <button v-if="!o.monitor" @click="invest('monitor', true)">含显示器</button>
              <button v-if="parts.ssd?.gb < 4000" @click="invest('ssd', parts.ssd.gb < 2000 ? 2000 : 4000)">
                升至 {{ parts.ssd.gb < 2000 ? 2 : 4 }} TB
              </button>
              <button v-if="parts.ram?.capacity < 64 && !locks.ram" @click="invest('ram', 64)">
                多开升至 64 GB
              </button>
              <button v-if="!parts.hdd && o.budget - amount >= 2000" @click="invest('hdd', 8000)">
                加 8 TB 资料盘
              </button>
              <button v-if="o.use === 1 && o.workload === 'daily'" @click="o.workload = 'code'">
                改为编程多开
              </button>
              <button v-if="o.use === 1 && !parts.gpu && !o.integrated" @click="officeProfile('code')">
                兼顾图形创作
              </button>
              <button @click="go('extra')">预留外设费用</button>
            </div>
          </div>
          <div class="mixWrap" v-if="amount > 0 && parts.cpu">
            <div class="mixBar" aria-hidden="true">
              <i class="segGpu" v-if="budgetSplit.gpu > 0" :style="{ width: budgetSplit.gpu + '%' }" />
              <i class="segCpu" v-if="budgetSplit.cpu > 0" :style="{ width: budgetSplit.cpu + '%' }" />
              <i class="segOther" v-if="budgetSplit.other > 0" :style="{ width: budgetSplit.other + '%' }" />
            </div>
            <div class="mixLegend">
              <span v-if="budgetSplit.gpu > 0"><b class="dotGpu" />显卡 {{ budgetSplit.gpu }}%</span>
              <span v-if="budgetSplit.cpu > 0"><b class="dotCpu" />处理器 {{ budgetSplit.cpu }}%</span>
              <span v-if="budgetSplit.other > 0"
                ><b class="dotOther" />其余配件 {{ budgetSplit.other }}%</span
              >
              <button v-if="shellOption" class="text push" @click="upgradeShell">
                升级{{
                  Object.keys(shellOption.shellChanges)
                    .map((k) => names[k])
                    .join('和')
                }}
              </button>
            </div>
          </div>
          <div class="budgetMeter over" v-if="o.budget > 0 && amount > o.budget" aria-hidden="true">
            <i :style="{ width: '100%' }" />
          </div>
          <small v-if="Object.values(parts).some((x) => x.custom) || Object.keys(own).length"
            >个人输入报价优先，已有配件不计费。渠道参考价未税，非最终售价。</small
          >
          <div class="warning" v-if="parts.gpu?.workstation">
            这是专业工作站裸包卡的参考方案。请核实工作站版本、成色、保修、线材与所用推理框架。没有对应游戏测试数据。
          </div>
          <div v-if="report.errors.length" class="warning">
            <b v-if="trial">当前清单（尚未采用试装）</b>
            <div v-for="e in report.errors">{{ e.s }}</div>
            <button v-if="!repairVisible" class="text" @click="compensate">
              查看少换件方案 <ArrowRight />
            </button>
          </div>
          <div
            v-else-if="
              s.edit ||
              desk.expert ||
              own.gpu ||
              !parts.gpu ||
              report.missing.length ||
              parts.ram?.quantity === 2 ||
              o.use === 3
            "
            class="guide buildSummary"
            v-show="!narrow || budgetOpen || (!s.edit && !result)"
          >
            <template v-if="!desk.expert && parts.cpu && !report.missing.length">
              <b>{{ gpuShare }}</b>
              <span v-if="parts.gpu">　{{ parts.gpu.code }}</span>
              <p v-if="parts.ram?.quantity === 2">含两条同型号内存，请下单前核实套条和主板支持。</p>
              <p v-else-if="o.use === 3">显存和软件环境都要核对，尤其是 CUDA 支持。</p>
              <p v-else-if="parts.gpu && parts.gpu.length && parts.case?.limit">
                显卡装入后理论还剩
                {{ round(parts.case.limit - parts.gpu.length) }} mm，另需留出线材和风扇空间。
              </p>
            </template>
            <template v-else>{{ reasons }}</template>
          </div>
          <Repair
            v-if="repairVisible"
            :preview="!!trial"
            @preview="showTrial"
            @close="repairVisible = false"
          />
          <details v-if="!s.edit" class="explainPlan">
            <summary>
              为什么这样配？<small>{{
                kitChoices.length ? '还有 ' + kitChoices.length + ' 个取舍' : '查看依据'
              }}</small>
            </summary>
            <p>
              {{ needs.join(' · ') }}。已比较 {{ front.combos.toLocaleString() }} 个剪枝后的组合，最低可行成本
              {{ money(minimum) }}。
            </p>
            <p v-if="result?.storageUpgrade">
              游戏均衡档保留原有核心配件。可用预算足够、硬盘未锁定且翻倍扩容差价不超过原方案总价的 15%
              时，优先增加游戏安装空间。扩容不计入帧率。
            </p>
            <p v-if="parts.gpu">
              {{ gpuShare }}。{{ parts.gpu.length }} mm 卡长在 {{ parts.case.limit }} mm 的上限内，理论余量
              {{ round(parts.case.limit - parts.gpu.length) }} mm，前置冷排等可能占用空间。
            </p>
            <p>
              {{ parts.cpu.socket }} 和 DDR{{ parts.ram.ddr }} 匹配。电源按
              {{ psNeed(parts.cpu, parts.gpu) }} W 下限筛选。{{ gain }}
            </p>
            <button class="otherKit" v-for="[label, row, index] of kitChoices" @click="fast(index)">
              <div>
                <b>{{ label }} · {{ money(row.cost) }}</b
                ><small
                  >{{ row.parts.cpu.code }} / {{ row.parts.gpu?.code || '核显' }} /
                  {{ row.parts.ram.capacity }} GB 内存 / {{ row.parts.ssd.gb }} GB 固态</small
                >
              </div>
              <ChevronRight />
            </button>
          </details>
          <div
            v-for="k in list"
            class="billrow"
            :data-sku="parts[k]?.id"
            :data-kind="k"
            :class="{ bad: bad(k), changed: recent.includes(k), linked: hovered === k, owned: own[k] }"
            @mouseenter="hovered = k"
            @mouseleave="hovered = ''"
            @focusin="hovered = k"
            @focusout="hovered = ''"
          >
            <button @click="pick(k)" class="productThumb" :title="'替换' + names[k]">
              <Part :kind="k" />
            </button>
            <div class="desc">
              <small
                >{{ names[k]
                }}<span v-if="!desk.expert">
                  ·
                  {{
                    k === 'gpu' && o.use === 3
                      ? '影响模型显存和加速支持'
                      : k === 'gpu' && o.use === 2
                        ? '影响渲染和编解码'
                        : explainer[k]
                  }}</span
                ></small
              ><button :title="parts[k]?.title" @click="parts[k] ? see(parts[k]) : pick(k)">
                {{
                  parts[k]?.title || (k === 'gpu' && parts.cpu?.igpu ? '使用处理器核显' : '选择' + names[k])
                }}</button
              ><small
                v-if="
                  parts[k] &&
                  (desk.expert ||
                    !parts[k].verified ||
                    parts[k].quantity === 2 ||
                    ['ssd', 'hdd', 'monitor', 'cooler'].includes(k))
                "
                >{{ why(k) }}</small
              >
            </div>
            <div v-if="parts[k]" class="val">
              <b>{{ own[k] ? '已持有' : parts[k].price ? money(parts[k].price) : '缺价' }}</b><button
                @click="lock(k, true)"
                :class="{ positive: own[k] }"
              >
                {{ own[k] ? '恢复计价' : '标为已有' }}
              </button>
            </div>
            <div class="row ops">
              <button
                v-if="parts[k]"
                :title="locks[k] ? '解锁' : '保留这项'"
                :aria-label="'锁定' + names[k]"
                @click="lock(k)"
              >
                <Lock class="positive" v-if="locks[k]" /><Unlock v-else /></button
              ><button @click="pick(k)" class="text">换件</button
              ><button v-if="s.edit && parts[k]" title="移除" @click="removePart(k)"><X /></button>
            </div>
          </div>
          <div class="row billExtra">
            <button
              v-for="k in ['monitor', 'hdd'].filter((x) => !list.includes(x))"
              @click="pick(k)"
              class="text"
            >
              <Plus />{{ names[k] }}</button
            ><small class="push">{{ status }}</small>
          </div>
          <details
            :open="desk.expert || report.errors.length > 0 || report.missing.length > 0"
            class="rulebox"
          >
            <summary>
              装机前检查 ·
              {{
                report.errors.length ? '有冲突' : report.missing.length ? '信息待补全' : '已核规则未发现冲突'
              }}
            </summary>
            <p v-if="report.missing.length">待确认　{{ report.missing.join('、') }}</p>
            <p v-if="parts.cpu?.verified">
              功耗规划 {{ draw(parts.cpu, parts.gpu) }} W，建议电源 ≥
              {{ psNeed(parts.cpu, parts.gpu) }} W。按处理器预留、显卡公版功耗与 65 W 其他部件估算。
            </p>
            <p v-for="w in report.warnings">{{ w }}</p>
          </details>
          <div class="guide" v-if="parts.mb?.pcie">
            主板标称 PCIe {{ parts.mb.pcie }}.0。实际速率取决于处理器和显卡。<button
              class="text"
              @click="
                s.labBus = String(parts.mb.pcie);
                go('lab');
              "
            >
              看总线与显存实测
            </button>
          </div>
          <div v-if="performance.fps" class="guide">
            {{ parts.gpu.chip }} · {{ resolutions[o.res] }} Ultra {{ o.rt ? '光追' : '光栅' }}综合基准
            {{ performance.fps }} FPS，非本机实测。<button @click="go('rank')" class="text">看天梯</button>
          </div>
          <div class="billFoot">
            <button v-if="narrow" class="primary" @click="s.panel = 'save'">
              <Bookmark />{{ savedNow ? '已保存' : '保存配置' }}</button
            ><button class="outline" @click="openBudget()">模拟加预算</button
            ><button class="outline" @click="s.panel = 'export'"><Download />导出</button
            ><button class="text" @click="go('check')">体检 {{ report.score }}</button>
          </div>
        </template>
        <div class="blank" v-else>
          <h3>
            {{
              o.modelGPU === 'RTX 5090' && !byId[FE_ID]?.price && !own.gpu
                ? '请补充显卡报价或确认已有'
                : '当前条件下没有可行方案'
            }}
          </h3>
          <p>
            {{
              front.reason ||
              '最省的可行组合也需要 ' +
                money(front.list[0]?.cost) +
                '。可减少容量要求、移除独显需求或提高预算。'
            }}
          </p>
          <button v-if="front.list.length" class="primary" @click="o.budget = front.list[0].cost">
            改用最低可行预算 {{ money(front.list[0].cost) }}
          </button>
          <button
            v-if="
              o.use === 3 &&
              !o.proGPU &&
              (o.vram > 16 || o.modelGPU.includes('PRO') || o.modelGPU.includes('A5000'))
            "
            class="soft"
            @click="o.proGPU = true"
          >
            同意纳入工作站专业卡（裸包）
          </button>
          <button v-if="o.vram > 16 && !o.modelGPU" class="outline" @click="o.vram = 16">
            接受 16 GB 后重算
          </button>
          <button v-if="o.monitorHz" class="outline" @click="o.monitorHz = 0">取消刷新率下限</button>
          <button v-if="o.glass" class="outline" @click="o.glass = false">放宽海景房要求</button>
          <button class="outline" @click="reset">重置条件</button>
        </div>
      </section>
      <aside class="autoSide" v-if="s.page === 'auto' && (!narrow || mobileTab === 'list')">
        <button
          class="goRig"
          @click="
            s.mobileTarget = 'preview';
            go('build');
          "
        >
          <img loading="lazy" src="/studio-768.webp" alt="概念机箱示意" /><span><Box />去 3D 工作台</span>
        </button>
        <h3>钱花在哪里</h3>
        <div
          class="breakdown"
          v-for="[k, x] of Object.entries(parts).sort((a, b) => b[1].price - a[1].price)"
        >
          <div class="row">
            <span>{{ names[k] }}</span><b class="push">{{ own[k] ? '已有' : money(x.price) }}</b>
          </div>
          <div class="bar">
            <i :style="{ width: (own[k] ? 0 : (x.price / Math.max(1, amount)) * 100) + '%' }" />
          </div>
        </div>
        <div class="rule"></div>
        <h3>多花两千，值吗？</h3>
        <p class="fine" v-if="result && choose(front, +o.budget + 2000, o.style)">
          {{
            choose(front, +o.budget + 2000, o.style).cost === amount
              ? '这次加钱不会改变推荐方案。'
              : '比较当前清单与加预算后的可行方案，逐件查看差价。'
          }}
        </p>
        <button class="more" @click="openBudget()">试算一次 <ArrowRight /></button>
      </aside>
    </div>
  </div>
</template>

<style scoped>
.priorWish {
  font-size: var(--t-sm);
  color: var(--ink-2);
  overflow-wrap: anywhere;
  margin-block: 4px;
}
.priorWish summary {
  cursor: pointer;
  color: var(--signal);
}
</style>
