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
  <div class="subRail" v-if="group && group.label !== '个人'">
    <div class="max">
      <div role="navigation" :aria-label="group.label + '分组导航'">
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
