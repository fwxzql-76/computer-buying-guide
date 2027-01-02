<script setup>
import ConfirmAction from './ConfirmAction.vue';
import { pending } from './confirmation';
import SubNav from './SubNav.vue';
import { sections, groupFor } from './navigation';
import { revertAction } from './state';
import { feed, pulse, monitorFeed, clockLabel, refresh, busy, sync } from './priceSync';
import GuideMode from './GuideMode.vue';
import { watch, computed, onMounted, defineAsyncComponent, h } from 'vue';
import { s, desk, boot, go, data, byId, blank, compareAdd, note, see, parts, status } from './state';
import Extra from './Extra.vue';
import Upgrade from './Upgrade.vue';
import Lab from './Lab.vue';
import Home from './Home.vue';
import Build from './Build.vue';
import Catalog from './Catalog.vue';
import Sim from './Sim.vue';
import Checkup from './Checkup.vue';
import Drawers from './Drawers.vue';
import Saved from './Saved.vue';
import Learn from './Learn.vue';
const nav = sections.slice(0, 3).map((g) => [Object.keys(g.links)[0], g.label]);
function openSection(id) {
  if (id === 'radar') s.sandbox = false;
  if (id === 'sim') s.simTab = '预算变化';
  go(id);
}
const tasks = {
  home: '输入预算和用途',
  auto: '按需求推荐整套主机',
  build: '自己换件，检查尺寸与兼容',
  check: '检查商家报价和漏项',
  parts: '查型号、参数和品牌',
  radar: '比较渠道价和个人到手价',
  sim: '看看加钱或等待是否值得',
};
const active = computed(() => Object.keys(groupFor(s.page)?.links || {})[0]);
const step = computed(() => (s.page === 'home' ? 0 : s.page === 'prices' ? 2 : 1));
function finishGuide() {
  s.guide = false;
  go('build');
  if (s.page === 'build' && !s.panel) s.panel = 'save';
}
// The catalog uses different initial controls per legacy view. Other routes
// reuse the component instance whenever they share an implementation.
const viewKey = computed(() => (['parts', 'market', 'brands', 'rank'].includes(s.page) ? s.page : undefined));
const asyncPage = (loader) =>
  defineAsyncComponent({
    loader,
    delay: 120,
    errorComponent: {
      render: () =>
        h('section', { class: 'max page', role: 'alert' }, [
          h('h2', '页面暂时无法打开'),
          h('p', '网站可能已更新。请先确认当前清单已保存，再刷新页面。'),
          h('button', { class: 'primary', onClick: () => location.reload() }, '刷新当前页面'),
        ]),
    },
    onError(_err, retry, fail, attempts) {
      if (attempts <= 2) retry();
      else fail();
    },
  });
const panelPages = {
  notebooks: asyncPage(() => import('./Notebooks.vue')),
  coverage: asyncPage(() => import('./Coverage.vue')),
  prices: asyncPage(() => import('./PriceCheck.vue')),
  device: asyncPage(() => import('./Device.vue')),
  radar: asyncPage(() => import('./Radar.vue')),
  extra: Extra,
  upgrade: Upgrade,
  lab: Lab,
  home: Home,
  build: Build,
  auto: Build,
  parts: Catalog,
  market: Catalog,
  rank: Catalog,
  brands: Catalog,
  check: Checkup,
  sim: Sim,
  saved: Saved,
  setup: Saved,
  learn: Learn,
};
watch(
  () => [desk.dark, desk.reduced, s.panel],
  () => {
    document.documentElement.classList.toggle('dark', desk.dark);
    document.documentElement.classList.toggle('still', desk.reduced);
    document.body.style.overflow =
      s.panel && !['assistant', 'pick', 'search'].includes(s.panel) ? 'hidden' : '';
  }
);
watch(
  () => s.panel,
  () => {
    s.previewIds = null;
  },
  { flush: 'sync' }
);
watch(
  () => [data.value?.updated, parts.value],
  () => {
    s.previewIds = null;
  },
  { flush: 'sync' }
);
onMounted(() => {
  boot().then(monitorFeed);
  window.addEventListener('keydown', (e) => {
    if (pending.value) return;
    if (
      !s.panel &&
      !e.isComposing &&
      !/input|textarea|select/i.test(e.target.tagName) &&
      (e.key === '/' || ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k'))
    ) {
      e.preventDefault();
      s.search = '';
      s.panel = 'search';
    }
    if (e.key === 'Escape') {
      if (s.panel === 'detail' && s.prev === 'pick') s.panel = 'pick';
      else s.panel = '';
      s.open = false;
    }
  });
});
</script>
<template>
  <header>
    <div class="max top">
      <button class="logo" @click="go('home')" aria-label="装机雷达首页">
        <img src="/icon.svg" alt="" width="37" height="37" /><b>装机雷达</b>
      </button>
      <nav id="siteNav" :class="{ expanded: s.open }" aria-label="主导航">
        <a
          v-for="[id, title] in nav"
          :href="'#' + id"
          :title="tasks[id]"
          :aria-current="active === id ? 'page' : undefined"
          :class="{ on: active === id }"
          @click.prevent="openSection(id)"
          >{{ title }}</a
        >
        <GuideMode v-if="s.open" class="smallNav navMode" />
      </nav>
      <div class="tools">
        <button
          aria-label="搜索配件"
          title="搜索配件"
          @click="
            s.search = '';
            s.panel = 'search';
          "
        >
          <Search /></button
        ><span
          v-if="data"
          class="feedBeacon"
          role="status"
          :class="pulse[1] === '超过两天' ? 'stale' : pulse[0]"
          :title="'基准报价日期 ' + data.date + ' · 最近核对 ' + clockLabel(feed.checkedAt)"
          :aria-label="(pulse[1] === '超过两天' ? '基准快照 ' + data.date : pulse[1]) + '，报价同步状态'"
          ><i class="feedDot" />{{
            pulse[1] === '超过两天' ? '快照 · ' + data.date.slice(5) : pulse[1]
          }}</span
        >
        <button @click="desk.dark = !desk.dark" aria-label="切换明暗模式">
          <Sun v-if="desk.dark" /><Moon v-else /></button
        ><button @click="go('saved')" class="savedbtn" title="我的清单" aria-label="我的清单">
          <Bookmark /><span>我的清单</span><em v-if="desk.builds.length">{{ desk.builds.length }}</em></button
        ><button
          class="helper"
          v-if="data"
          @click="s.panel = 'assistant'"
          aria-label="装机顾问"
          title="装机顾问"
        >
          <MessageCircle /><span>装机顾问</span></button
        ><button aria-label="设置和数据" title="设置和数据" @click="go('setup')"><Settings /></button
        ><button
          class="smallNav"
          aria-label="菜单"
          aria-controls="siteNav"
          :aria-expanded="s.open"
          @click="s.open = !s.open"
        >
          <Menu />
        </button>
      </div>
    </div>
    <SubNav v-if="data && s.page !== 'home'" />
  </header>
  <main
    v-if="data"
    :class="[
      {
        expert: desk.expert,
        novice: !desk.expert,
        'has-compare': s.compare.length && ['parts', 'rank', 'market', 'brands'].includes(s.page),
      },
      'page-' + s.page,
    ]"
  >
    <div
      v-if="feed.state === 'error' && !['home', 'setup', 'radar', 'prices'].includes(s.page)"
      class="max briefError"
      role="status"
    >
      {{ sync }} 当前使用 {{ data.date }} 批次。<button
        class="text"
        @click="refresh"
        :disabled="busy || feed.offline"
      >
        重试
      </button>
    </div>
    <div class="max tourSteps" v-if="s.guide && ['home', 'build', 'auto', 'prices'].includes(s.page)">
      <ol aria-label="装机引导进度">
        <li
          v-for="(title, i) of ['填需求', '看清单', '核价格']"
          :aria-current="step === i ? 'step' : undefined"
          :class="{ done: step > i }"
        >
          <b>{{ step > i ? '✓' : i + 1 }}</b>{{ title }}
        </li>
      </ol>
      <strong v-if="step === 0">1 / 3　选用途和预算，点「生成配置」</strong>
      <template v-else-if="step === 2"
        ><strong>3 / 3　展开配件核实原价与日期</strong
        ><button class="text" @click="finishGuide">完成并保存配置</button></template
      >
      <template v-else
        ><strong>2 / 3　看清单和机箱余量</strong
        ><button class="text" @click="go('prices')">下一步，核对每件价格</button></template
      >
      <button class="text push" @click="s.guide = false">结束引导</button>
    </div>
    <Transition :name="'nav-' + s.navDir" mode="out-in"
      ><KeepAlive :include="['Checkup', 'Learn', 'Catalog']" :max="6"
        ><component :is="panelPages[s.page]" :key="viewKey" /></KeepAlive
    ></Transition>
  </main>
  <div v-else class="max page">
    <div class="skeleton" v-if="!s.error" aria-hidden="true"></div>
    <h2>{{ s.error || '正在打开本机硬件库…' }}</h2>
    <button v-if="!s.error.includes('停止')" class="primary" @click="boot">重新连接</button>
  </div>
  <footer class="siteFooter" v-if="data">
    <div class="max footerInner">
      <div>
        <b>装机雷达</b>　<a href="https://diannaobaojia.com/" rel="noreferrer" target="_blank"
          >电脑报价网 <ArrowUpRight /></a
        >　{{ data.date }} 渠道参考价 · 未税 · 非最终售价
        <p>效果图仅作示意。下单前请确认完整型号、到手价和保修。仅供课程与个人评估。</p>
      </div>
      <button class="text" @click="s.panel = 'source'">数据与许可说明</button>
    </div>
  </footer>
  <div v-if="s.compare.length && ['parts', 'rank', 'market', 'brands'].includes(s.page)" class="floatcompare">
    <button @click="s.panel = 'compare'"><Scale />对比 {{ s.compare.length }} / 4</button
    ><button aria-label="清空对比" @click="s.compare = []"><X /></button>
  </div>
  <ConfirmAction v-if="pending" />
  <Drawers v-if="data && s.panel" />
  <div role="status" class="toast" v-if="s.tip">
    {{ s.tip }} <button class="toastUndo" v-if="revertAction" @click="revertAction()">撤销删除</button>
  </div>
  <p role="alert" v-if="status.startsWith('未保存')" class="statusbad">{{ status }}</p>
</template>
