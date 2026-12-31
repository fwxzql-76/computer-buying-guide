<script setup>
import { computed } from 'vue';
import { groupFor, parentPage } from './navigation.js';
import { s, go } from './state';
const group = computed(() => groupFor(s.page));
function jump(key) {
  if (key === 'radar') s.sandbox = false;
  if (key === 'sim') s.simTab = '预算变化';
  if (key === 'parts') s.search = '';
  go(key);
}
</script>
<template>
  <div class="subRail" v-if="group">
    <div class="max">
      <div class="crumbs" role="navigation" aria-label="当前位置">
        <a href="#home" @click.prevent="go('home')">首页</a>
        <ChevronRight aria-hidden="true" /><span>{{ group.label }}</span>
        <template v-if="group.label === '个人'"
          ><ChevronRight aria-hidden="true" /><strong aria-current="page">{{
            group.links[s.page]
          }}</strong></template
        >
        <span class="pathEnd" v-else> / {{ group.links[parentPage(s.page)] }}</span>
      </div>
      <div
        v-if="group.label !== '个人'"
        class="subTabs"
        role="navigation"
        :aria-label="group.label + '分组导航'"
      >
        <a
          v-for="(name, key) in group.links"
          :key="key"
          :aria-current="key === parentPage(s.page) ? 'page' : undefined"
          :href="'#' + key"
          @click.prevent="jump(key)"
          >{{ name }}</a
        >
      </div>
    </div>
  </div>
</template>
