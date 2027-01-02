<script setup>
import { MAX_BUDGET, BUDGET_LABEL } from './budget.js';
import BudgetSlider from './BudgetSlider.vue';
import { defineAsyncComponent } from 'vue';
const Device = defineAsyncComponent(() => import('./Device.vue'));
const detecting = ref(false);
function useDetected(ids) {
  old.value = { ...ids };
  keeping.value = [];
  entry.value = '已确认的设备';
  detecting.value = false;
}
import { computed, ref, watch, nextTick } from 'vue';
import {
  s,
  o,
  byId,
  parts,
  picks,
  pairs,
  go,
  note,
  own,
  locks,
  manual,
  remember,
  setIds,
  see,
  data,
} from './state';
import { names, cats, money, scenes, resolutions } from './engine';
import { profileLabels } from './decision.js';
import { percent } from './input.js';
import { upgradeSpace, upgradeOptions, changeLabel } from './upgrade.js';
import { useNarrow } from './screen.js';
const narrow = useNarrow();
const entry = ref(s.detectedIds ? '已确认的设备' : '工作台清单');
const outcome = ref();
const old = ref({ ...(s.detectedIds || setIds(parts.value)) }),
  cash = ref(2000),
  keeping = ref([]),
  use = ref(o.use),
  resolution = ref(o.res),
  picked = ref('');
const initiallyOpen = !!s.detectedIds || !narrow.value;
s.detectedIds = null;
const items = computed(() => [...picks.value, ...pairs.value]);
const originals = computed(() =>
  Object.fromEntries(
    Object.entries(old.value)
      .filter(([k, id]) => id && byId.value[id]?.cat === k)
      .map(([k, id]) => [k, byId.value[id]])
  )
);
const space = computed(() =>
  upgradeSpace(items.value, originals.value, keeping.value, {
    use: use.value,
    res: resolution.value,
    cuda: o.cuda,
    proGPU: o.proGPU,
  })
);
const report = computed(() => upgradeOptions(space.value, cash.value));
const plan = computed(
  () =>
    report.value.choices.find((x) => x.id === picked.value) ||
    report.value.rows?.find((x) => x.best?.id === picked.value)?.best ||
    report.value.choices[0]
);
const compare = computed(
  () => space.value.complete && space.value.beforeMetric > 0 && plan.value?.metric > 0
);
const count = computed(() => Object.keys(originals.value).length);
const sampleId = {
  cpu: 'cpu-b5ec219953',
  gpu: 'gpu-5242cedfb7',
  mb: 'mb-815ac99da5',
  ram: 'ram-bcebc51866',
  case: 'case-df135752fa',
  psu: 'psu-e6c252ed29',
  cooler: 'cooler-7519f3e34a',
};
function sample() {
  detecting.value = false;
  const ssd = items.value.find((x) => x.cat === 'ssd' && x.name.includes('NV3 1T NVME'));
  const ids = { ...sampleId, ssd: ssd?.id };
  if (Object.values(ids).some((id) => !byId.value[id]?.verified))
    return note('这批报价不含完整的升级样机。请手动选件。');
  entry.value = '演示旧机';
  old.value = ids;
  keeping.value = [];
  cash.value = 3500;
  use.value = 0;
  resolution.value = 1;
}
function apply() {
  const v = plan.value;
  if (!v || v.total > cash.value) return;
  remember();
  manual.value = setIds(v.pc);
  own.value = { ...v.keep };
  locks.value = { ...v.keep };
  Object.assign(o, space.value.options, { budget: +cash.value });
  s.edit = true;
  s.quoted = 0;
  s.q = '';
  s.explicitBudget = false;
  go('build');
  note('已保留 ' + v.kept + ' 件原配件，仅计新增费用。可以撤销。');
}
function restore() {
  entry.value = '工作台清单';
  old.value = setIds(parts.value);
  keeping.value = [];
}
watch(
  () => [cash.value, space.value],
  () => (picked.value = '')
);
const pickable = computed(() => cats.filter((k) => k !== 'hdd' || k in old.value));
const priceLabel = computed(() => (space.value.complete ? '新增采购额' : '补齐采购额'));
const summary = computed(() => {
  const v = plan.value;
  if (!v) return '';
  if (!space.value.complete) return '还要补齐或调整 ' + v.changes.length + ' 件';
  if (v.changes.length === 1) return '只换' + names[v.changes[0]];
  return '换 ' + v.changes.length + ' 件，保留 ' + v.kept + ' 件';
});
function chooseRoute(r) {
  if (!r) return;
  picked.value = r.id;
}
function showRoute(r) {
  chooseRoute(r);
  nextTick(() => outcome.value?.scrollIntoView({ block: 'center' }));
}
const active = computed(() => plan.value || null);
const fpsAlt = computed(
  () =>
    report.value.choices.find((v) => v.id !== active.value?.id && v.metric > space.value.beforeMetric) || null
);
</script>
<template>
  <div class="page max upgrade">
    <div class="row pagehead">
      <div>
        <h1>旧机怎么升级？</h1>
        <p>选好已有配件，看看新预算花在哪一件最合适。</p>
      </div>
      <div class="row push jump">
        <button class="outline" :aria-expanded="detecting" @click="detecting = !detecting">
          <Monitor />{{ detecting ? '返回升级方案' : '检测这台电脑' }}
        </button>
        <button class="outline" @click="go('check')">用截图录入</button>
        <button class="soft" @click="sample"><RotateCcw />试一台旧主机</button>
      </div>
    </div>
    <Device v-if="detecting" embedded @selected="useDetected" />
    <div v-else class="upgradeGrid">
      <details class="surface oldBox" :open="initiallyOpen">
        <summary>
          <b>手里的电脑</b><small>{{ entry }} · {{ count }} 件</small><ChevronDown />
        </summary>
        <p>勾选必须留下的配件。没勾选的也会尽量复用。</p>
        <div class="rankrow oldRow" v-for="k in pickable" :key="k">
          <label
            ><input
              type="checkbox"
              v-model="keeping"
              :value="k"
              :disabled="!old[k]"
              :aria-label="'保留' + names[k]"
            />{{ names[k] }}</label
          >
          <select
            :value="old[k] || ''"
            :aria-label="'已有' + names[k]"
            @change="
              old[k] = $event.target.value;
              entry = '手动确认';
              if (!old[k]) keeping = keeping.filter((i) => i !== k);
            "
          >
            <option value="">未选择</option>
            <option v-for="x in items.filter((x) => x.cat === k)" :key="x.id" :value="x.id">
              {{ x.title }}
            </option>
          </select>
        </div>
        <div class="row baseActions">
          <button class="text" v-if="!('hdd' in old)" @click="old.hdd = ''">＋ 机械硬盘</button>
          <button class="text push" @click="restore">重读工作台清单</button>
        </div>
      </details>
      <div class="upgradeColumn">
        <section class="surface controlBox">
          <div class="row">
            <h2>新增预算</h2>
            <div class="cash push">
              <span>¥</span
              ><input
                aria-label="新增预算金额"
                type="number"
                v-model.number="cash"
                min="0"
                :max="MAX_BUDGET"
                step="0.01"
              />
            </div>
          </div>
          <BudgetSlider v-model="cash" label="调整升级预算" />
          <div class="row pills prefRow">
            <button
              v-for="(m, i) in scenes"
              @click="use = i"
              :aria-pressed="use === i"
              :class="{ active: use === i }"
            >
              {{ m }}
            </button>
            <select
              v-if="use === 0 && !old.monitor"
              class="push"
              v-model="resolution"
              aria-label="升级目标分辨率"
            >
              <option v-for="(r, i) in resolutions" :value="i">{{ r }}</option>
            </select>
          </div>
          <p class="fine">
            {{ data.date }} 渠道参考价 · 未税 · 非最终售价，已采用的个人价优先。暂不扣除转卖收入。
          </p>
        </section>
        <p v-if="report.invalid" class="warning">请填写 0 至 {{ BUDGET_LABEL }} 元，最多两位小数。</p>
        <template v-else>
          <div v-if="!space.complete" class="partialAdvice">
            <b>这台电脑还没有核对完整</b>
            <p v-if="space.missing.length">
              未选 {{ space.missing.join('、') }}。暂按补齐这些配件计算，不估算性能提升。
            </p>
            <p v-for="e in space.errors">{{ e.s }}</p>
            <p v-if="!space.errors.length && !space.missing.length">有型号缺少规格，请先人工确认。</p>
          </div>
          <div class="surface offerBox" ref="outcome" v-if="active">
            <div class="choiceTabs row" v-if="report.choices.length > 1">
              <button
                v-for="v in report.choices"
                :key="v.id"
                :aria-pressed="v.id === active.id"
                @click="chooseRoute(v)"
              >
                <b>{{ v.title }}</b><span>{{ money(v.total) }}</span>
              </button>
            </div>
            <div class="routeHead">
              <div>
                <small>{{ space.complete ? '升级选择' : '待补清单' }} · 沿用 {{ active.kept }} 件</small>
                <h2>{{ summary }}</h2>
              </div>
              <div>
                <small>{{ priceLabel }}</small><strong>{{ money(active.total) }}</strong>
              </div>
            </div>
            <div v-if="compare" class="metricLine">
              <b>{{ use === 0 ? resolutions[space.options.res] + ' ' : '' }}{{ profileLabels[use] }}</b>
              <span
                >{{ space.beforeMetric }} <ArrowRight /> <b>{{ active.metric }}</b></span
              >
            </div>
            <div v-for="k in active.changes" class="replaceRow" :key="k">
              <Part :kind="k" />
              <div>
                <small>{{ names[k] }} · {{ originals[k]?.title || '还未选择' }}</small>
                <button class="gotoPart" @click="see(active.pc[k])">
                  {{ active.pc[k].title }} <ChevronRight />
                </button>
              </div>
              <b>{{ money(active.pc[k].price) }}</b>
            </div>
            <p v-if="old.gpu && active.pc.gpu?.vram < originals.gpu?.vram" class="warnLine">
              显存从 {{ originals.gpu.vram }} GB 降到
              {{ active.pc.gpu.vram }} GB。高画质纹理或本地模型可能更受限制。
            </p>
            <div v-if="use === 0 && compare && active.metric <= space.beforeMetric" class="warnLine">
              <b>提示：当前方案未更换显卡，{{ resolutions[space.options.res] }} 游戏帧率参考值无提升。</b>
              若核心诉求是提高游戏帧率，建议先对比含显卡升级的路线。
              <button v-if="fpsAlt" class="text" @click="chooseRoute(fpsAlt)">
                切换至「{{ fpsAlt.title }}」({{ fpsAlt.metric }} FPS) <ArrowRight />
              </button>
            </div>
            <p v-else-if="space.complete && !compare">旧件缺少同口径测试，无法量化主指标提升。</p>
            <p v-else-if="use === 0 && compare">显卡数据来自同画质的综合测试，不代表实际整机帧率。</p>
            <div class="row accept">
              <span>预算余 {{ money(cash - active.total) }}</span
              ><button class="primary push" @click="apply">带到工作台 <ArrowRight /></button>
            </div>
          </div>
          <div v-else class="surface unchanged">
            <h2>{{ space.complete ? '可以先留着现有配置' : '还不能按这个预算补齐' }}</h2>
            <p>
              {{
                space.complete
                  ? '当前候选里没有同时满足预算和保留要求、又有明确收益的升级。'
                  : '请先把确认过的配件选上，或检查预算和保留条件。'
              }}
            </p>
            <button v-if="report.next" class="primary" @click="cash = report.next.total">
              试算 {{ money(report.next.total) }} 的可行方案
            </button>
          </div>
          <details class="surface paths">
            <summary>查看 {{ report.rows.length }} 种换件范围的结果 <ChevronDown /></summary>
            <p>同一份清单在上方只显示一次。保留原内存和硬盘容量下限，同款已有件不重复计价。</p>
            <div v-for="r in report.rows" :key="r.route" class="model">
              <button v-if="r.best" class="text routePick" @click="showRoute(r.best)">
                {{ r.route }}<ChevronRight />
              </button>
              <b v-else>{{ r.route }}</b>
              <span>{{
                r.best ? changeLabel(r.best) : r.min ? '超出预算' : r.blocked ? '条件不符' : '不必更换'
              }}</span>
              <strong>{{ r.best ? money(r.best.total) : r.min ? '最低 ' + money(r.min.total) : '—' }}</strong>
            </div>
          </details>
        </template>
      </div>
    </div>
  </div>
</template>
<style scoped>
.upgradeGrid {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1.26fr);
  align-items: start;
  gap: 24px;
}
.upgradeColumn {
  display: grid;
  gap: 16px;
  grid-template-columns: minmax(0, 1fr);
}
.upgrade .surface {
  padding: 24px;
  min-width: 0;
}
.upgrade p,
.upgrade small {
  font-size: var(--t-sm);
  color: var(--mute);
  margin: 5px 0 0;
  line-height: 1.65;
}
.upgrade .pagehead p {
  font-size: var(--t-base);
}
.upgrade summary {
  list-style: none;
  display: flex;
  align-items: center;
  gap: 12px;
  cursor: pointer;
}
.upgrade summary::-webkit-details-marker {
  display: none;
}
.upgrade summary svg {
  width: 18px;
  margin-left: auto;
  transform: rotate(-90deg);
}
.upgrade details[open] summary svg {
  transform: rotate(0);
}
.oldBox summary b {
  font-size: var(--t-lg);
  letter-spacing: -0.035em;
}
.oldBox summary small {
  margin-top: 0;
  padding: 3px 9px;
  border-radius: var(--r-sm);
  background: var(--tint);
  color: var(--accent);
}
.oldBox > p {
  margin-bottom: 10px;
}
.upgrade .oldRow {
  display: grid;
  grid-template-columns: 90px minmax(0, 1fr);
  gap: 12px;
  align-items: center;
  min-height: 60px;
  padding: 11px 0;
}
.oldRow label {
  display: flex;
  gap: 7px;
  align-items: center;
  font-size: var(--t-base);
  cursor: pointer;
}
.oldRow label:has(:checked) {
  color: var(--accent);
  font-weight: 600;
}
.oldRow select {
  font-size: var(--t-base);
  min-width: 0;
  width: 100%;
  text-overflow: ellipsis;
}
.baseActions {
  margin-top: 13px;
}
.cash {
  display: flex;
  align-items: center;
  font-size: var(--t-lg);
  color: var(--accent);
  font-weight: 700;
  gap: 6px;
}
.cash input {
  max-width: 140px;
  font-weight: 700;
  color: var(--accent);
  font-size: var(--t-lg);
  line-height: 1.25;
  padding: 6px 11px;
  text-align: right;
}
.controlBox input[type='range'] {
  margin: 12px 0;
}
.prefRow {
  gap: 6px;
}
.prefRow button,
.prefRow select {
  min-height: 39px;
  font-size: var(--t-base);
  padding: 6px 13px;
}
.upgrade .controlBox .fine {
  margin-top: 12px;
}
.partialAdvice {
  padding: 15px 18px;
  border-radius: var(--r-md);
  background: var(--sand);
  color: var(--warn);
  font-size: var(--t-base);
}
.partialAdvice p {
  color: inherit;
}
.choiceTabs {
  gap: 7px;
  margin-bottom: 20px;
}
.choiceTabs button {
  display: flex;
  gap: 6px;
  align-items: baseline;
  justify-content: space-between;
  flex: 1;
  border: 1px solid var(--line);
  background: var(--bg);
  font-size: var(--t-base);
  border-radius: var(--r-md);
  padding: 11px;
  flex-wrap: wrap;
  min-width: 112px;
}
.choiceTabs button span {
  font-size: var(--t-sm);
}
.choiceTabs [aria-pressed='true'] {
  background: var(--tint);
  color: var(--accent);
  border-color: var(--accent);
}
.routeHead,
.metricLine {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
}
.routeHead > div:last-child {
  text-align: right;
}
.routeHead small {
  display: block;
}
.routeHead h2 {
  font-size: var(--t-xl);
  letter-spacing: -0.036em;
  margin: 0;
}
.routeHead strong {
  display: block;
  color: var(--accent);
  font-size: var(--t-xl);
  letter-spacing: -0.04em;
  line-height: 1.35;
}
.metricLine {
  margin: 15px 0;
  background: var(--tint);
  padding: 13px 16px;
  border-radius: var(--r-md);
  color: var(--accent);
  font-size: var(--t-base);
}
.metricLine span {
  display: flex;
  align-items: center;
  gap: 11px;
  font-weight: 500;
  font-size: var(--t-md);
}
.metricLine b {
  font-weight: 650;
}
.metricLine svg {
  width: 18px;
}
.replaceRow {
  display: grid;
  grid-template-columns: 46px minmax(0, 1fr) auto;
  align-items: center;
  gap: 14px;
  border-top: 1px solid var(--line);
  padding: 12px 0;
  margin-top: 10px;
}
.replaceRow :deep(.part) {
  width: 46px;
  height: 46px;
}
.replaceRow small {
  display: block;
  font-size: var(--t-sm);
}
.replaceRow .gotoPart {
  font-weight: 650;
  text-align: left;
  overflow-wrap: anywhere;
}
.gotoPart:hover {
  color: var(--accent);
}
.gotoPart svg {
  width: 15px;
  vertical-align: middle;
}
.upgrade .warnLine {
  padding: 10px 13px;
  border-radius: var(--r-md);
  color: var(--warn);
  background: var(--sand);
}
.accept {
  border-top: 1px dashed var(--line);
  padding-top: 18px;
  margin-top: 15px;
  font-weight: 600;
  color: var(--accent);
}
.upgrade .paths {
  padding: 16px 24px;
}
.paths summary {
  font-weight: 600;
  font-size: var(--t-base);
}
.paths p {
  margin-block: 8px 12px;
}
.paths .model {
  display: grid;
  grid-template-columns: 1.25fr 1fr 0.78fr;
  align-items: center;
  font-size: var(--t-sm);
  gap: 8px;
  padding: 12px 0;
}
.paths .model span {
  color: var(--mute);
}
.paths .model strong {
  text-align: right;
}
.unchanged button {
  margin-top: 14px;
}
@media (max-width: 1120px) {
  .upgradeGrid {
    grid-template-columns: minmax(0, 0.92fr) minmax(0, 1.12fr);
    gap: 16px;
  }
  .upgrade .surface {
    padding: 18px;
  }
  .prefRow button {
    padding-inline: 9px;
  }
  .choiceTabs button {
    flex-direction: column;
    gap: 0;
    min-width: 90px;
  }
}
@media (max-width: 880px) {
  .upgradeGrid {
    grid-template-columns: minmax(0, 1fr);
  }
  .upgrade .jump {
    gap: 8px;
    margin-left: 0;
  }
  .upgrade .jump button {
    padding-inline: 11px;
    font-size: var(--t-sm);
    min-height: 41px;
  }
}
@media (max-width: 550px) {
  .upgrade .pagehead p {
    font-size: var(--t-base);
  }
  .upgrade .jump {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 5px;
    width: 100%;
  }
  .upgrade .jump button {
    padding: 6px 3px;
  }
  .upgrade .jump svg {
    display: none;
  }
  .upgrade .surface {
    padding: 15px;
  }
  .oldBox summary b {
    font-size: var(--t-md);
  }
  .upgrade summary {
    gap: 7px;
  }
  .upgrade .oldRow {
    gap: 6px;
    grid-template-columns: 80px minmax(0, 1fr);
    min-height: 56px;
    padding-block: 7px;
  }
  .oldRow label {
    font-size: var(--t-sm);
    gap: 4px;
  }
  .oldRow select {
    font-size: var(--t-sm);
  }
  .prefRow {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 5px;
  }
  .prefRow button {
    min-width: 0;
    padding-inline: 2px;
    font-size: var(--t-sm);
  }
  .prefRow select {
    grid-column: 1/-1;
    width: 100%;
    font-size: var(--t-sm);
  }
  .controlBox h2 {
    font-size: var(--t-md);
  }
  .cash input {
    max-width: 120px;
    font-size: var(--t-lg);
  }
  .choiceTabs {
    margin-bottom: 12px;
    gap: 5px;
  }
  .choiceTabs button {
    font-size: var(--t-sm);
    min-width: 78px;
    padding: 9px;
  }
  .routeHead h2,
  .routeHead strong {
    font-size: var(--t-lg);
  }
  .metricLine {
    padding: 10px;
    gap: 4px;
    flex-wrap: wrap;
    font-size: var(--t-sm);
  }
  .metricLine span {
    font-size: var(--t-base);
    gap: 5px;
  }
  .replaceRow {
    grid-template-columns: minmax(0, 1fr) auto;
    gap: 8px;
  }
  .replaceRow :deep(.part) {
    display: none;
  }
  .replaceRow .gotoPart {
    font-size: var(--t-base);
  }
  .accept button {
    font-size: var(--t-base);
    padding-inline: 10px;
  }
  .paths .model {
    grid-template-columns: minmax(0, 1fr) auto;
  }
  .paths .model strong {
    grid-column: 2;
    grid-row: 1/3;
  }
  .paths .model span {
    grid-column: 1;
  }
}
.paths .model button.routePick {
  padding: 0;
  min-height: 36px;
  justify-content: start;
  font-size: var(--t-sm);
  text-align: left;
  white-space: normal;
}
.routePick svg {
  width: 15px;
  flex-shrink: 0;
}
</style>
