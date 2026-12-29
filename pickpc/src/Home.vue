<script setup>
import NeedsPreview from './NeedsPreview.vue';
import { computed, ref, watch } from 'vue';
import {
  s,
  o,
  desk,
  data,
  go,
  start,
  selectUse,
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
    .filter((x) => x.verified && history[x.id]?.length > 3)
    .sort((a, b) => Math.abs(b.prev - b.price) - Math.abs(a.prev - a.price))
);
const watchlist = computed(() =>
  ['cpu', 'ssd', 'ram', 'gpu']
    .map(
      (k) =>
        changed.value.find((x) => x.cat === k) ||
        catalog.value.find((x) => x.cat === k && x.verified && history[x.id]?.length > 2)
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
const layouts = ['wood', 'grey', 'midnight'];
const paint = ref(0),
  tooltip = ref(0);
const shifting = ref(false);
let stop;
watch(
  () => [o.use, o.budget, o.monitor],
  () => {
    shifting.value = true;
    tooltip.value = 0;
    clearTimeout(stop);
    stop = setTimeout(() => (shifting.value = false), 3150);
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
        <div class="photo" :class="layouts[paint]">
          <img class="casepic" src="/studio.png" alt="暖银色木饰主机外观示意" />
          <template v-if="preview"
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
          <div v-if="shifting" class="livecap">
            <template v-if="result"
              ><span>{{ preview.cpu.code }}　/　{{ preview.gpu?.code || '使用核显' }}</span
              ><b>{{ money(result.cost) }}</b
              ><small>未税渠道试算，个人报价优先</small></template
            ><template v-else>当前条件没有可行组合</template>
          </div>
          <div class="caption">
            <span>主机外观示意</span><button @click="go('build')"><Box />查看 3D 装机</button>
          </div>
        </div>
        <div class="intro">
          <h1>这笔预算，<br />能配怎样的电脑？</h1>
          <p>选用途，定预算，看看每一笔钱花在哪里。</p>
          <div class="goals">
            <button
              v-for="(m, i) in scenes"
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
            <b>整机预算</b>
            <div>
              <span>¥</span
              ><input
                aria-label="整机预算"
                type="number"
                min="500"
                max="100000"
                step="100"
                v-model.number="o.budget"
                @input="s.explicitBudget = true"
              />
            </div>
            <label><input type="checkbox" v-model="o.monitor" />含显示器</label>
          </div>
          <input
            type="range"
            min="2000"
            max="25000"
            step="100"
            :value="o.budget"
            aria-label="调整预算"
            @input="
              o.budget = +$event.target.value;
              s.explicitBudget = true;
            "
            :style="{ '--fill': Math.min(100, Math.max(0, (o.budget - 2000) / 230)) + '%' }"
          />
          <div class="scale"><span>¥2,000</span><span>¥25,000</span></div>
          <form class="wish" @submit.prevent="start">
            <input
              v-model="s.q"
              placeholder="补充需求，例如白色海景房、32GB 内存…"
              aria-label="补充需求"
              maxlength="200"
            /><button class="primary">生成配置<ArrowRight /></button>
          </form>
          <NeedsPreview />
          <div class="links">
            <button @click="go('auto')"><SlidersHorizontal />详细需求</button
            ><button @click="go('check')"><ScanLine />帮我看报价单</button
            ><button @click="go('device')"><Monitor />我的电脑</button>
            <button @click="go('upgrade')"><Wrench />升级旧电脑</button>
          </div>
        </div>
      </div>
    </div>
    <div class="max body">
      <div class="shortcuts">
        <button @click="go('lab')"><Gamepad2 />游戏实测 <ChevronRight /></button
        ><button @click="go('rank')"><ChartNoAxesColumn />性能天梯 <ChevronRight /></button
        ><button @click="go('brands')"><Layers />品牌研究室 <ChevronRight /></button
        ><button @click="go('extra')"><Wallet />留出外设预算 <ChevronRight /></button>
      </div>
      <div class="lineTitle">
        <h2>硬件行情速览</h2>
        <span class="fine">{{ data.date }} · 较上次报价 · 渠道参考未税，非最终售价</span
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
              <small>{{ names[x.cat] }}</small><b>{{ x.cat === 'gpu' ? x.chip : x.title }}</b>
            </div>
          </div>
          <div class="row watchprice">
            <strong>{{ money(x.price) }}</strong><span :class="x.price > x.prev ? 'rise' : 'fall'">{{
              x.price === x.prev ? '持平' : (x.price > x.prev ? '↑' : '↓') + ' ¥' + Math.abs(x.price - x.prev)
            }}</span
            ><Chart :points="history[x.id]" mini />
          </div>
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
        <button @click="go('sim')">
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
