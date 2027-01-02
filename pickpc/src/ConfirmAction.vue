<script setup>
import { onMounted, onBeforeUnmount, ref } from 'vue';
import { pending, settle } from './confirmation';
const box = ref();
function finish(ok) {
  box.value?.close();
  settle(ok);
}
function cancel() {
  finish(false);
}
onMounted(() => {
  box.value.showModal();
  window.addEventListener('hashchange', cancel);
});
onBeforeUnmount(() => {
  window.removeEventListener('hashchange', cancel);
  cancel();
});
</script>
<template>
  <dialog
    ref="box"
    class="actionPrompt"
    aria-labelledby="actionTitle"
    aria-describedby="actionReason"
    @cancel.prevent="cancel"
  >
    <h2 id="actionTitle">{{ pending.title }}</h2>
    <p id="actionReason">{{ pending.message }}</p>
    <ul v-if="pending.details.length" tabindex="0" aria-label="涉及的项目">
      <li v-for="(line, i) in pending.details" :key="i">{{ line }}</li>
    </ul>
    <div class="row">
      <button class="outline" autofocus @click="cancel">取消</button>
      <button v-if="pending.alternative" class="outline" @click="finish('reuse')">
        {{ pending.alternative }}
      </button>
      <button class="primary" :class="{ destructive: pending.danger }" @click="finish(true)">
        {{ pending.action }}
      </button>
    </div>
  </dialog>
</template>
<style scoped>
dialog.actionPrompt {
  position: fixed;
  inset: 0;
  margin: auto;
  box-sizing: border-box;
  max-height: 85dvh;
  width: min(440px, 92vw);
  height: fit-content;
  padding: 24px;
  border: 1px solid var(--line);
  border-radius: var(--r-lg);
  overflow: auto;
  color: var(--ink);
  background: var(--surface);
}
.actionPrompt::backdrop {
  background: var(--scrim);
}
.actionPrompt h2 {
  font-size: var(--t-lg);
  margin: 0;
}
.actionPrompt p,
.actionPrompt li {
  overflow-wrap: anywhere;
  color: var(--ink-2);
  line-height: 1.65;
  font-size: var(--t-base);
}
.actionPrompt p {
  margin: 12px 0 0;
  white-space: pre-line;
}
.actionPrompt ul {
  list-style: none;
  max-height: 30dvh;
  overflow: auto;
  padding: 0;
}
.actionPrompt li {
  padding-block: 8px;
  border-bottom: 1px solid var(--line);
}
.actionPrompt .row {
  justify-content: flex-end;
  flex-wrap: wrap;
  gap: 10px;
  margin-top: 22px;
}
.actionPrompt .destructive {
  background: var(--danger-soft);
  color: var(--danger);
}
</style>
