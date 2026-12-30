<script setup>
import { computed, ref, watch } from 'vue';
import { data, catalog, byId, see, download } from './state.js';
import { money, names, rawURL } from './engine.js';
import { publicReport } from './publicReport.js';
import { batchRows, movers } from './market.js';
const props = defineProps({ category: String });
const emit = defineEmits(['clear']);
const report = computed(() => data.value.audit.movement);
const all = computed(() => batchRows(data.value));
const choices = [
  ['popular', '主流'],
  ['down', '降价'],
  ['up', '上涨'],
  ['review', '待核'],
  ['added', '新增'],
  ['removed', '移出'],
];
const choice = ref('popular');
const limit = ref(6);
const mainstream = computed(() => new Set(movers(catalog.value, report.value.previous).map((x) => x.id)));
const filtered = computed(() =>
  all.value
    .filter((r) => {
      if (props.category && r.cat !== props.category) return false;
      if (choice.value === 'popular') return mainstream.value.has(r.id);
      if (choice.value === 'review') return byId.value[r.id]?.jump || byId.value[r.id]?.priceHold;
      return r.state === choice.value;
    })
    .sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta) || a.id.localeCompare(b.id))
);
watch(
  () => props.category,
  (cat) => {
    if (!cat) return;
    const first = choices.find(([key]) =>
      all.value.some(
        (r) => r.cat === cat && (key === 'popular' ? mainstream.value.has(r.id) : r.state === key)
      )
    );
    choice.value = first?.[0] || 'popular';
  }
);
watch([choice, () => props.category], () => (limit.value = 6));
function exportChanges() {
  const m = report.value;
  download(
    JSON.stringify(
      {
        provider: '电脑报价网 · 未税渠道价',
        previous: m.previous,
        batch: data.value.updated,
        checked: data.value.audit.checkedAt,
        totals: m.total,
        byCategory: m.categories,
        rows: all.value
          .filter((r) => r.state !== 'flat')
          .map((r) => ({ ...r, url: r.state === 'removed' ? null : rawURL(r) })),
      },
      null,
      2
    ),
    '渠道变动-' + data.value.date + '.json',
    'application/json'
  );
}
</script>
<template>
  <div class="tape">
    <div class="row">
      <h3>配件变动</h3>
      <button class="text" v-if="category" @click="emit('clear')">{{ names[category] }} ×</button>
      <button
        class="text push"
        @click="download(publicReport(data), '渠道简报-' + data.date + '.html', 'text/html')"
      >
        保存离线简报
      </button>
      <button class="text" @click="exportChanges"><Download />导出批次差异</button>
    </div>
    <div class="tapeTabs" aria-label="变动筛选">
      <button
        v-for="[code, title] in choices"
        :key="code"
        :aria-pressed="choice === code"
        @click="choice = code"
      >
        {{ title }}
      </button>
    </div>
    <p v-if="choice === 'popular'">本批变价的可自动选配新品，按价差排序。已过滤个人报价。</p>
    <p v-else-if="choice === 'review'">波动达到 30% 或来源有争议，暂停自动选配。点击查看依据。</p>
    <p v-else-if="choice === 'removed'">仅列上批编号。可能改名或移出目录，不代表实际停产。</p>
    <p v-else>本批 {{ filtered.length }} 项 · 仅列公开渠道价，按价差排序。</p>
    <p v-if="!filtered.length" class="guide">此范围没有符合条件的记录。可切换筛选或清除品类。</p>
    <div v-for="r in filtered.slice(0, limit)" :key="r.id" class="tapeLine">
      <span v-if="r.state === 'removed'">{{ names[r.cat] }} · {{ r.id }}</span>
      <button v-else class="briefItem" :title="r.name" @click="see(byId[r.id])">
        <span
          ><small>{{ names[r.cat] }}</small
          >{{ r.name }}</span
        >
        <strong
          ><small v-if="r.previous">{{ money(r.previous) }}</small
          >{{ r.price ? money(r.price) : '待询' }}</strong
        >
        <b v-if="r.delta" :class="r.delta > 0 ? 'rise' : 'fall'"
          >{{ r.delta > 0 ? '+' : '' }}{{ money(r.delta)
          }}<small>{{ ((r.delta * 100) / r.previous).toFixed(1) }}%</small></b
        >
        <b v-else>{{ r.state === 'added' ? '新编号' : '待核对' }}</b>
      </button>
    </div>
    <button v-if="limit < filtered.length" class="text full" @click="limit += 10">
      再看 {{ Math.min(10, filtered.length - limit) }} 项
    </button>
  </div>
</template>
