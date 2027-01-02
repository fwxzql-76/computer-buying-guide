<script setup>
import Flagship from './Flagship.vue';
import { chooseNotebook } from './state';
import { portableRequest } from './bookFilters';

import { MAX_BUDGET } from './budget.js';
import BudgetSlider from './BudgetSlider.vue';
import { defineAsyncComponent, nextTick } from 'vue';
import MarketBrief from './MarketBrief.vue';
import Money from './Money.vue';
import { percent } from './input.js';
import GuideMode from './GuideMode.vue';
import NeedsPreview from './NeedsPreview.vue';
import { computed, ref, watch } from 'vue';
import {
  s,
  o,
  budgetFloor,
  desk,
  data,
  go,
  start,
  selectUse,
  openBudget,
  blank,
  history,
  byId,
  catalog,
  daily,
  see,
  locks,
  reset,
  result,
  front,
  note,
} from './state';
import { money, scenes, parseWish, trend, choose, round, names } from './engine';
const RigPreview = defineAsyncComponent(() => import('./Rig.vue'));
const live = ref(false);

function noWebGL() {
  live.value = false;
  note('当前环境无法显示 3D，已恢复主机示意图。');
}
async function openModel() {
  s.mobileTarget = 'preview';
  await start();
  if (s.page !== 'build') s.mobileTarget = '';
}
function generate() {
  if (
    s.q.trim() ||
    !document.startViewTransition ||
    desk.reduced ||
    matchMedia('(prefers-reduced-motion: reduce)').matches
  ) {
    start();
    return;
  }
  const transition = document.startViewTransition(async () => {
    start();
    await nextTick();
  });
  transition.ready.catch(() => {});
}
function begin() {
  s.guide = true;
  document.querySelector('.intro .wish input')?.focus();
}
const modes = ['Gamepad2', 'BriefcaseBusiness', 'Clapperboard', 'Cpu'];
const preview = computed(() => result.value?.parts);
const changed = computed(() =>
  daily.value
    .filter((x) => x.verified && !x.workstation && history[x.id]?.length > 3)
    .sort(
      (a, b) =>
        Number(a.dated.interval > 14) - Number(b.dated.interval > 14) ||
        Math.abs(b.dated.delta) - Math.abs(a.dated.delta)
    )
);
function marketTitle(x) {
  if (x.cat === 'gpu') return x.chip;
  if (x.cat === 'ram') {
    const speed = x.name.match(/DDR[45]\s*\d{4}/i)?.[0] || (x.ddr ? 'DDR' + x.ddr : '');
    const size = x.name.match(/\d+\s*G(?:B)?/i)?.[0] || (x.capacity ? x.capacity + 'G' : '');
    const series = x.short
      .split(/\d+\s*G|DDR/i)[0]
      .replace(x.brand, '')
      .replace(/无灯|有灯|台式/g, '')
      .trim();
    return [x.brand, series, size, speed].filter(Boolean).join(' ');
  }
  if (x.cat === 'ssd') return x.title.replace(/\s*(PCI[Ee]|NVMe|读速|写速).*$/i, '');
  return x.title;
}
const watchlist = computed(() =>
  ['cpu', 'ssd', 'ram', 'gpu']
    .map(
      (k) =>
        changed.value.find((x) => x.cat === k) ||
        catalog.value.find(
          (x) =>
            x.cat === k &&
            x.verified &&
            !x.used &&
            !x.workstation &&
            !x.bulk &&
            x.channel > 0 &&
            !x.custom &&
            !x.priceHold &&
            !x.jump &&
            x.dated &&
            history[x.id]?.length > 2
        )
    )
    .filter(Boolean)
);
const tools = [
  { icon: 'ScanLine', page: 'check', title: '帮我看报价单', desc: '上传截图，查型号与溢价' },
  { icon: 'Monitor', page: 'upgrade', title: '升级旧电脑', desc: '检测配置，少换配件' },
  { icon: 'Activity', page: 'radar', title: '查单件价格', desc: '部分型号可查商家标价' },
  { icon: 'Scale', page: 'sim', title: '加预算值吗？', desc: '比较差价和换件收益' },
];
const tooltip = ref(0);
watch(
  () => [o.use, o.budget, o.monitor],
  () => {
    tooltip.value = 0;
  }
);
const hotspots = [
  ['gpu', 46, 60],
  ['cpu', 41, 34],
  ['ram', 52, 35],
];
</script>
<template>
  <div :class="['home', 'v' + s.variant]">
    <div class="hero">
      <div class="max wrap">
        <div class="photo wood">
          <img
            class="casepic"
            src="/studio.webp"
            srcset="/studio-768.webp 768w, /studio.webp 1536w"
            sizes="(max-width:760px) 100vw, 54vw"
            width="1536"
            height="1024"
            fetchpriority="high"
            alt="暖银色木饰主机外观示意"
            v-show="!live || !preview"
          />
          <RigPreview
            v-if="live && preview"
            compact
            :pc="preview"
            @fallback="noWebGL"
            @pick="(k) => preview[k] && see(preview[k])"
          />

          <template v-if="preview && !live"
            ><button
              v-for="([k, x, y], i) in hotspots"
              :key="k"
              :style="{ left: x + '%', top: y + '%' }"
              class="pin"
              v-show="preview[k]"
              :aria-label="names[k]"
              @click="tooltip === i + 1 ? see(preview[k]) : (tooltip = i + 1)"
              @focus="tooltip = i + 1"
              @pointerleave="tooltip = 0"
              @mouseenter="tooltip = i + 1"
            >
              <i />
              <span v-if="tooltip === i + 1 && preview[k]"
                >{{ preview[k].code || preview[k].short }} · {{ money(preview[k].price) }} <ArrowUpRight
              /></span></button
          ></template>
          <div class="photoMode" v-if="preview">
            <button class="switchPreview" :aria-pressed="live" @click="live = !live">
              <Box />{{ live ? '返回示意图' : '试转主机' }}
            </button>
          </div>
          <div class="estimate">
            <div class="estimateInfo" v-if="result">
              <span class="estimateBasis">{{
                Object.values(preview).some((p) => p?.custom) ? '试算含个人价' : '未税渠道试算'
              }}</span>
              <strong><Money :value="result.cost" /></strong>
              <small
                >{{ preview.cpu.code }} · {{ preview.gpu?.code || '核显'
                }}<span class="estimateRam"> · {{ preview.ram.capacity }}&nbsp;GB</span
                ><span v-if="result.storageUpgrade"> · {{ preview.ssd.gb / 1000 }} TB</span></small
              >
            </div>
            <div v-else class="estimateInfo">
              <strong>{{
                o.modelGPU === 'RTX 5090' && !front.list.length ? '先核实显卡报价' : '预算内暂无组合'
              }}</strong><small>{{
                front.list.length ? '至少需要 ' + money(front.list[0].cost) : '请核对指定型号或调整条件'
              }}</small>
            </div>
            <button @click="openModel"><Box />查看 3D 装机</button>
          </div>
        </div>
        <div class="intro">
          <div class="deviceSwitch">
            <strong>台式机组装</strong
            ><button class="text" @click="chooseNotebook(s.q)">笔记本选购 <ArrowRight /></button>
          </div>
          <h1>这笔预算，<br />能配怎样的电脑？</h1>
          <p>按用途和预算挑配件，自动核对兼容性。</p>
          <div class="goals">
            <button
              v-for="(m, i) in scenes"
              :aria-pressed="o.use === i"
              :class="{ active: o.use === i }"
              @click="
                selectUse(i);
                if (i === 1) o.res = 0;
                else if (o.res === 0) o.res = 1;
              "
            >
              <component :is="modes[i]" />{{ m }}
            </button>
          </div>
          <div v-if="o.use === 1" class="officeChoices">
            <button
              v-for="[k, t] of [
                ['', '综合办公'],
                ['daily', '文档网课'],
                ['code', '编程多开'],
              ]"
              :aria-pressed="o.workload === k"
              @click="o.workload = k"
            >
              {{ t }}
            </button>
            <button @click="chooseNotebook('办公本')">找办公本</button>
          </div>
          <div class="budget">
            <b>{{ budgetFloor ? '整机预算' : '新增预算' }}</b>
            <div>
              <span>¥</span
              ><input
                :aria-label="budgetFloor ? '整机预算' : '新增预算'"
                type="number"
                :min="budgetFloor"
                :max="MAX_BUDGET"
                step="0.01"
                v-model.number="o.budget"
                @input="s.explicitBudget = true"
              />
            </div>
            <label><input type="checkbox" v-model="o.monitor" />含显示器</label>
          </div>
          <BudgetSlider
            v-model="o.budget"
            label="调整预算"
            :min="budgetFloor"
            @update:model-value="s.explicitBudget = true"
          />
          <form class="wish" @submit.prevent="generate">
            <input
              v-model="s.q"
              placeholder="比如 2K 游戏、32 GB 内存"
              aria-label="补充需求"
              maxlength="200"
            /><button class="primary">
              {{ portableRequest(s.q) ? '选笔记本' : '生成配置' }}<ArrowRight />
            </button>
          </form>
          <NeedsPreview />
          <Flagship
            v-if="!portableRequest(s.q) && !s.q.trim() && (o.budget >= 25000 || o.modelGPU === 'RTX 5090')"
            entry
          />

          <div
            v-if="Object.keys(locks).length || o.modelGPU || o.modelCPU || o.vram || o.fps || o.integrated"
            class="row fine"
          >
            <span>沿用工作台的指定型号或限制</span><button class="text" @click="reset">清除并重配</button>
          </div>
          <div class="links">
            <button @click="go('auto')"><SlidersHorizontal />详细需求</button>
            <button @click="blank"><Plus />从空清单开始</button>
            <GuideMode class="push" />
          </div>
          <div class="firstSteps" v-if="!desk.expert && !desk.builds.length && !s.guide">
            <button class="text" @click="begin">第一次装机？跟着做三步 <ArrowRight /></button
            ><small>看配置、核价格、保存清单</small>
          </div>
          <button v-if="desk.builds.length" class="continueLine text" @click="go('saved')">
            <Bookmark />继续上次的清单 · {{ desk.builds[0].title }}
          </button>
        </div>
      </div>
    </div>
    <div class="max body">
      <MarketBrief />
      <div class="taskRail">
        <button
          v-for="t in tools"
          :key="t.page"
          @click="
            s.sandbox = false;
            t.page === 'sim' ? openBudget() : go(t.page);
          "
        >
          <component :is="t.icon" />
          <span
            ><b>{{ t.title }}</b
            ><small>{{ t.desc }}</small></span
          >
          <ChevronRight />
        </button>
      </div>
      <div class="lineTitle">
        <h2>硬件行情速览</h2>
        <button class="text priceEntrance" @click="go('prices')"><FileSearch />核对报价</button>
        <span class="fine">{{ data.date }} · 各型号与上次有价日相比 · 渠道未税参考</span>
      </div>
      <div class="watchstrip">
        <button
          class="watch"
          v-for="x in watchlist"
          :title="x.name"
          @click="
            s.sandbox = false;
            s.radarId = x.id;
            go('radar');
          "
        >
          <div class="row">
            <Part :kind="x.cat" />
            <div>
              <small
                >{{ names[x.cat]
                }}{{ x.cat === 'gpu' ? ' · ' + x.brand + ' ' + (x.vram || '') + 'G' : '' }}</small
              ><b>{{ marketTitle(x) }}</b>
            </div>
          </div>
          <div class="row watchprice">
            <strong>{{ money(x.channel) }}</strong><span
              :class="x.dated.delta > 0 ? 'rise' : x.dated.delta < 0 ? 'fall' : ''"
              >{{
                x.dated.delta === 0
                  ? '持平'
                  : (x.dated.delta > 0 ? '↑ ' : '↓ ') + money(Math.abs(x.dated.delta))
              }}</span
            ><Chart :points="history[x.id]" mini />
          </div>
          <small class="dateLine"
            >较 {{ x.dated.day }} · {{ money(x.dated.price) }} · 隔 {{ x.dated.interval }} 天</small
          >
        </button>
      </div>
    </div>
  </div>
</template>
