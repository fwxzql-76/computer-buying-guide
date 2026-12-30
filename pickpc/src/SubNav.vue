<script setup>
import { computed, watch, nextTick } from 'vue';
import { groupFor } from './navigation.js';
import { s, go } from './state';
const group = computed(() => groupFor(s.page));
watch(
  () => s.page,
  async () => {
    await nextTick();
    const current = document.querySelector('.subRail [aria-current]');
    if (current)
      current.parentElement.scrollLeft =
        current.offsetLeft - current.parentElement.clientWidth / 2 + current.clientWidth / 2;
  },
  { immediate: true }
);
</script>
<template>
  <div class="subRail" v-if="group">
    <div class="max">
      <a href="#home" @click.prevent="go('home')">首页</a><ChevronRight /><b>{{ group.label }}</b>
      <div role="navigation" aria-label="分组导航">
        <a
          v-for="(name, key) in group.links"
          :key="key"
          :aria-current="
            key === (s.page === 'sim' && s.simTab === '预算压力测试' ? 'stress' : s.page) ? 'page' : undefined
          "
          :href="'#' + key"
          @click.prevent="go(key)"
          >{{ name }}</a
        >
      </div>
    </div>
  </div>
</template>
