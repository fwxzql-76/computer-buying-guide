<script setup>
import { desk } from './state';
</script>
<template>
  <div class="readerMode" role="group" aria-label="信息详细程度">
    <button :aria-pressed="!desk.expert" @click="desk.expert = false">新手</button>
    <button :aria-pressed="!!desk.expert" @click="desk.expert = true">专业</button>
  </div>
</template>
<style scoped>
.readerMode {
  display: inline-flex;
  align-items: center;
  padding: 3px;
  border-radius: var(--r-md);
  background: var(--bg);
  border: 1px solid var(--line);
  gap: 2px;
}
.readerMode button {
  font-size: var(--t-sm);
  padding: 6px 12px;
  border-radius: var(--r-sm);
  color: var(--mute);
  min-height: 32px;
  font-weight: 550;
  white-space: nowrap;
}
.readerMode button[aria-pressed='true'] {
  background: var(--paper);
  color: var(--accent);
  box-shadow: 0 1px 4px var(--shade);
}
@media (max-width: 720px) {
  .readerMode button {
    min-height: 38px;
    min-width: 48px;
    padding: 5px 8px;
  }
}
</style>
