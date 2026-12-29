<script setup>
import { watch, computed, onMounted, defineAsyncComponent } from 'vue';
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
const nav = [
  ['home', '首页'],
  ['auto', '智能装机'],
  ['build', '自由装机'],
  ['parts', '硬件库'],
  ['radar', '行情雷达'],
  ['check', '配置体检'],
  ['sim', '决策模拟'],
];
const active = computed(() =>
  ['rank', 'brands', 'lab', 'extra'].includes(s.page) ? 'parts' : s.page === 'market' ? 'radar' : s.page
);
const panelPages = {
  device: defineAsyncComponent(() => import('./Device.vue')),
  radar: defineAsyncComponent(() => import('./Radar.vue')),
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
    document.body.style.overflow = s.panel ? 'hidden' : '';
  }
);
onMounted(() => {
  boot();
  window.addEventListener('keydown', (e) => {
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
      <button class="logo" @click="go('home')" aria-label="机选首页">
        <img src="/icon.svg" alt="" /><b>装机雷达</b><strong>× 机选</strong>
      </button>
      <nav :class="{ expanded: s.open }">
        <a
          v-for="[id, title] in nav"
          :href="'#' + id"
          :class="{ on: active === id }"
          @click.prevent="go(id)"
          >{{ title }}</a><a class="smallNav" @click="go('learn')">选购指南</a>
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
        ><button @click="desk.dark = !desk.dark" aria-label="切换明暗模式">
          <Sun v-if="desk.dark" /><Moon v-else /></button
        ><button @click="go('saved')" class="savedbtn" title="我的清单" aria-label="我的清单">
          <Bookmark /><span>我的清单</span><em v-if="desk.builds.length">{{ desk.builds.length }}</em></button
        ><button aria-label="设置和数据" title="设置和数据" @click="go('setup')"><Settings /></button
        ><button class="smallNav" aria-label="菜单" @click="s.open = !s.open"><Menu /></button>
      </div>
    </div>
  </header>
  <main v-if="data"><component :is="panelPages[s.page]" :key="s.page" /></main>
  <div v-else class="max page">
    <h2>{{ s.error || '正在打开本机硬件库…' }}</h2>
    <button v-if="!s.error.includes('停止')" class="primary" @click="boot">重新连接</button>
  </div>
  <footer class="max" v-if="data">
    <div>
      <b>装机雷达 × 机选</b>　<a href="https://diannaobaojia.com/llms.txt" rel="noreferrer" target="_blank"
        >电脑报价网 <ArrowUpRight /></a
      >　{{ data.date }} 渠道参考价 · 未税 · 非最终售价
      <p>效果图为品类示意。请在下单前确认零售到手价、库存和完整型号。</p>
    </div>
    <div class="row">
      <button @click="go('device')">我的电脑</button><button @click="go('upgrade')">旧机升级</button
      ><button @click="go('lab')">游戏实测</button><button @click="s.panel = 'source'">数据说明</button
      ><button @click="go('learn')">选购指南</button><button @click="go('setup')">数据管理</button>
    </div>
  </footer>
  <button v-if="data" @click="s.panel = 'assistant'" class="helper" aria-label="机选助手">
    <MessageCircle /><span>问机选</span>
  </button>
  <div v-if="s.compare.length && ['parts', 'rank', 'market', 'brands'].includes(s.page)" class="floatcompare">
    <button @click="s.panel = 'compare'"><Scale />对比 {{ s.compare.length }} / 4</button
    ><button aria-label="清空对比" @click="s.compare = []"><X /></button>
  </div>
  <Drawers v-if="data && s.panel" />
  <div role="status" class="toast" v-if="s.tip">{{ s.tip }}</div>
  <p role="alert" v-if="status.startsWith('未保存')" class="statusbad">{{ status }}</p>
</template>
