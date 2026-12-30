<script setup>
import { defineAsyncComponent, nextTick } from 'vue';
import MarketBrief from './MarketBrief.vue';
import StarField from './StarField.vue';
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
  reset,
  result,
  front,
  note,
} from './state';
import { money, scenes, parseWish, trend, choose, round, names } from './engine';
const RigPreview = defineAsyncComponent(() => import('./Rig.vue'));
const live = ref(false);
const expanded = ref(false);
function noWebGL() {
  live.value = false;
  note('当前环境无法显示 3D，已恢复主机示意图。');
}
function openModel() {
  s.mobileTarget = 'preview';
  start();
  if (s.page !== 'build') s.mobileTarget = '';
}
function generate() {
  if (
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
const ideas = [
  ['游戏娱乐', 8000, '2K 游戏 · 优先显卡'],
  ['学习办公', 3500, '文档多开 · 核显省预算'],
  ['剪辑创作', 10000, '多核剪辑 · 大容量存储'],
  ['本地 AI', 13000, '模型推理 · 显存优先'],
];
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
function tryIt(i) {
  reset();
  o.use = i;
  o.budget = ideas[i][1];
  o.res = i === 1 ? 0 : 1;
  if (i === 3) o.vram = 16;
  start();
}
const tools = [
  { icon: 'ScanLine', page: 'check', title: '帮我看报价单', desc: '上传截图，查型号与溢价' },
  { icon: 'Monitor', page: 'device', title: '我的电脑', desc: '检测配置，试算旧机升级' },
  { icon: 'Activity', page: 'radar', title: '查价格走势', desc: '看历史，记录实际到手价' },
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
          <img class="casepic" src="/studio.png" alt="暖银色木饰主机外观示意" v-show="!live || !preview" />
          <RigPreview
            v-if="live && preview"
            compact
            :pc="preview"
            @fallback="noWebGL"
            @pick="(k) => preview[k] && see(preview[k])"
          />
          <StarField v-else />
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
              <strong :key="result.cost">{{ money(result.cost) }}</strong>
              <small
                >{{ preview.cpu.code }} · {{ preview.gpu?.code || '核显'
                }}<span class="estimateRam"> · {{ preview.ram.capacity }}&nbsp;GB</span></small
              >
            </div>
            <div v-else class="estimateInfo">
              <strong>预算内暂无组合</strong><small>试着放宽要求或调整预算</small>
            </div>
            <button @click="openModel"><Box />查看 3D 装机</button>
          </div>
        </div>
        <div class="intro">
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
          <div class="budget">
            <b>{{ budgetFloor ? '整机预算' : '新增预算' }}</b>
            <div>
              <span>¥</span
              ><input
                :aria-label="budgetFloor ? '整机预算' : '新增预算'"
                type="number"
                :min="budgetFloor"
                max="100000"
                step="0.01"
                v-model.number="o.budget"
                @input="s.explicitBudget = true"
              />
            </div>
            <label><input type="checkbox" v-model="o.monitor" />含显示器</label>
          </div>
          <input
            type="range"
            :min="budgetFloor ? 2000 : 0"
            max="25000"
            step="100"
            :value="o.budget"
            aria-label="调整预算"
            @input="
              o.budget = +$event.target.value;
              s.explicitBudget = true;
            "
            :style="{ '--fill': percent(o.budget, budgetFloor ? 2000 : 0, 25000) }"
          />
          <div class="scale">
            <span>{{ budgetFloor ? '¥2,000' : '¥0' }}</span><span>¥25,000</span>
          </div>
          <form class="wish" @submit.prevent="generate">
            <input
              v-model="s.q"
              placeholder="比如 2K 游戏、32 GB 内存"
              aria-label="补充需求"
              maxlength="200"
            /><button class="primary">生成配置<ArrowRight /></button>
          </form>
          <NeedsPreview />
          <div class="links">
            <button @click="go('auto')"><SlidersHorizontal />详细需求</button>
            <button @click="blank"><Plus />从空清单开始</button>
            <GuideMode class="push" />
          </div>
          <div class="firstSteps" v-if="!desk.expert && !desk.builds.length && !s.guide">
            <button class="text" @click="begin">第一次装机？跟着做三步 <ArrowRight /></button>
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
      <button class="expandTools" :aria-expanded="expanded" @click="expanded = !expanded">
        {{ expanded ? '收起更多工具' : '更多工具与选购指南' }} <ChevronDown />
      </button>
      <div class="shortcuts secondaryLinks" v-show="expanded">
        <button @click="go('lab')">游戏实测</button>
        <button @click="go('rank')">性能天梯</button>
        <button @click="go('brands')">品牌与售后</button>
        <button @click="go('extra')">留出外设预算</button>
        <button @click="go('upgrade')">升级旧电脑</button>
        <button @click="go('learn')">装机与验机</button>
      </div>
      <div class="lineTitle">
        <h2>硬件行情速览</h2>
        <button class="text priceEntrance" @click="go('prices')"><FileSearch />核对报价</button>
        <span class="fine">{{ data.date }} · 对比最近两个报价日 · 渠道参考未税，非最终售价</span
        ><button
          class="more"
          @click="
            s.sandbox = false;
            go('radar');
          "
        >
          查看行情雷达 <ArrowRight />
        </button>
      </div>
      <div class="watchstrip">
        <button class="watch" v-for="x in watchlist" @click="see(x)">
          <div class="row">
            <Part :kind="x.cat" />
            <div>
              <small
                >{{ names[x.cat]
                }}{{ x.cat === 'gpu' ? ' · ' + x.brand + ' ' + (x.vram || '') + 'G' : '' }}</small
              ><b>{{ x.cat === 'gpu' ? x.chip : x.title }}</b>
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
          <small class="dateLine">较 {{ x.dated.day }} · {{ money(x.dated.price) }}</small>
        </button>
      </div>
      <div class="lineTitle">
        <h2>按用途挑一台</h2>
        <span class="fine">选择起点，配件可以随时换</span>
      </div>
      <div class="ideas">
        <button v-for="([title, b, desc], i) in ideas" @click="tryIt(i)">
          <Part :kind="['gpu', 'cpu', 'ssd', 'mb'][i]" />
          <div>
            <small>{{ desc }}</small>
            <h3>{{ title }}</h3>
            <b>{{ money(b) }} 预算 <ChevronRight /></b>
          </div>
        </button>
      </div>
      <div class="lineTitle">
        <h2>装机之前，先弄懂这些</h2>
        <button class="more" @click="go('learn')">新手指南 <ArrowRight /></button>
      </div>
      <div class="features">
        <button @click="openBudget()">
          <Scale />
          <h3>再加 2,000 元，值不值？</h3>
          <p>对比两份配置，看看性能提升落在哪。</p></button
        ><button @click="go('brands')">
          <Layers />
          <h3>一线品牌，一定更值得买吗？</h3>
          <p>按品类看渠道覆盖与同芯片价差。</p></button
        ><button @click="go('lab')">
          <ChartNoAxesColumn />
          <h3>多 8 GB 显存，区别有多大？</h3>
          <p>按游戏和 PCIe 代际比较实测低帧。</p>
        </button>
      </div>
    </div>
  </div>
</template>
