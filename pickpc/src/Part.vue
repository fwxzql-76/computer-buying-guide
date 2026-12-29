<script setup>
import { cats } from './engine';
defineProps({ kind: String });
</script>
<template>
  <svg v-if="kind === 'hdd'" class="part diskIcon" viewBox="0 0 64 64" aria-hidden="true">
    <rect x="9" y="3" width="46" height="58" rx="5" fill="#697473" />
    <circle cx="32" cy="26" r="18" fill="#c8cfce" />
    <circle cx="32" cy="26" r="5" fill="#536565" />
    <path d="M16 50L33 34L24 52Z" fill="#fae3bc" />
    <rect x="31" y="52" width="17" height="5" fill="#323431" /></svg
  ><span
    v-else
    aria-hidden="true"
    class="part"
    :class="kind"
    :style="{
      backgroundPosition:
        (cats.indexOf(kind) % 3) * 50 + '% ' + Math.floor(cats.indexOf(kind) / 3) * 50 + '%',
    }"
  ></span>
</template>
