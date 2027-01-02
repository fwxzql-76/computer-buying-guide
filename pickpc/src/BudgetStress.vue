<script setup>
import { ask } from './confirmation';
import SeriesPlot from './SeriesPlot.vue';
import { computed, ref, watch } from 'vue';
import {
  data,
  desk,
  parts,
  own,
  locks,
  history,
  picks,
  pairs,
  o,
  s,
  go,
  see,
  manualPick,
  front,
  remember,
  manual,
  setIds,
  note,
} from './state.js';
import { money, names } from './engine.js';
import { percent } from './input.js';
import { budgetHistory, oneSwap, alternativePlan, targetFor } from './stress.js';
import { metric } from './replacement.js';
import BudgetPlot from './BudgetPlot.vue';
const reserve = ref(+s.reserveCash >= 0 && +s.reserveCash < +o.budget ? s.reserveCash : 0),
  picked = ref('');

watch(reserve, (v) => {
  s.reserveCash = typeof v === 'number' && v >= 0 && v < o.budget ? v : 0;
});
const analysis = computed(() =>
  budgetHistory({
    parts: parts.value,
    own: own.value,
    history,
    asOf: data.value.date,
    budget: o.budget,
    reserve: reserve.value,
  })
);
import { sampleWindow, nearbyDays } from './stress.js';
const sample = computed(() => sampleWindow(analysis.value, history)),
  approx = ref(false);
const estimated = computed(() =>
  approx.value && sample.value ? nearbyDays(analysis.value, sample.value.dates) : []
);
const pool = computed(() => [...picks.value, ...pairs.value]);
const swap = computed(() => {
  const a = analysis.value;
  if (!a.enough || !a.over || a.hasPersonal) return null;
  const ctx = {
    parts: parts.value,
    own: own.value,
    locks: locks.value,
    prefs: o,
    history,
    items: pool.value,
  };
  const single = oneSwap(a, ctx);
  if (single && !single.over) return single;
  const other = alternativePlan(a, { ...ctx, frontier: front.value });
  if (other && (!single || other.over < single.over)) return other;
  return single;
});
const tracked = computed(() => {
  const rows = analysis.value.rows || [];
  return rows.find((x) => x.id === picked.value) || [...rows].sort((a, b) => b.channel - a.channel)[0];
});
const target = computed(() => targetFor(analysis.value, tracked.value?.id));
const stamp = computed(() => tracked.value && desk.alerts[tracked.value.id]);
const margin = computed(() => Math.floor(+o.budget - analysis.value.peak?.total));
const relative = computed(() => Math.max(1, ...(analysis.value.changes || []).map((r) => Math.abs(r.delta))));
const changes = computed(() => {
  const m = swap.value;
  if (!m) return [];
  return (m.changed || [m.from.cat]).map((k) => {
    const was = parts.value[k],
      now = m.pc?.[k] || m.to;
    const [label, rate] = metric(k, o);
    return { k, was, now, detail: rate(was) && rate(now) ? label + ' ' + rate(was) + ' → ' + rate(now) : '' };
  });
});
async function track() {
  if (!target.value?.possible || !tracked.value) return;
  const n = target.value.safe;
  if (
    stamp.value &&
    stamp.value !== n &&
    !(await ask(
      '修改整机提醒',
      '更新提醒',
      '已有目标 ' + money(stamp.value) + '。确认改为 ' + money(n) + ' 吗？'
    ))
  )
    return;
  desk.alerts[tracked.value.id] = n;
  note('已保存本机到价提醒。同步报价后在「我的清单」查看。');
}
function apply() {
  const v = swap.value;
  if (!v) return;
  if (v.pc) {
    remember();
    manual.value = setIds(v.pc);
    s.edit = true;
    s.quoted = 0;
  } else manualPick(v.to);
  go('build');
  note('已切换到备选清单，预算未改。可点击「撤销」恢复。');
}
watch(
  () => o.budget,
  () => (reserve.value = 0)
);
</script>
<template>
  <div class="pressure">
    <section class="allowance">
      <div>
        <h2>装机、运费要留多少钱？</h2>
        <p>从总预算中预留这笔钱，看看剩下的够不够买配件。</p>
      </div>
      <div class="presets">
        <button
          v-for="n in [0, 200, 500, 1000].filter((n) => n < o.budget)"
          @click="reserve = n"
          :aria-pressed="reserve === n"
          :class="{ chosen: reserve === n }"
        >
          {{ n ? '留 ' + n + ' 元' : '不预留' }}
        </button>
      </div>
      <label class="extraMoney"
        >自定义<input
          aria-label="预留费用"
          type="number"
          inputmode="decimal"
          step="0.01"
          min="0"
          :max="o.budget - 0.01"
          v-model.number="reserve"
        />元</label
      >
    </section>
    <section class="surface coverageNote" v-if="sample">
      <div class="row">
        <b>同日报价 {{ analysis.days.length }} / {{ sample.span }} 天</b>
        <progress :max="sample.span" :value="analysis.days.length" aria-label="共同报价日覆盖"></progress>
        <span>占全库有记录日期的 {{ sample.percent }}%</span>
      </div>
      <div class="row">
        记录最少
        <button
          v-for="l in sample.limits.filter((x) => x.count === sample.limits[0].count)"
          @click="see(l.item)"
          class="text"
        >
          {{ names[l.item.cat] }} · {{ l.item.short }}（{{ l.count }} 天）
        </button>
      </div>
      <SeriesPlot v-if="analysis.enough" :sample="analysis" /><label
        ><input type="checkbox" v-model="approx" /> 另看前后 3 天的估算</label
      >
      <template v-if="approx">
        <p>
          另有
          {{ estimated.length }}
          天可估算。同距离优先用较早报价，可能引用之后的记录。以下金额不参与上限、超支统计或换件建议。
        </p>
        <details v-if="estimated.length">
          <summary>逐日估算与替代来源</summary>
          <p v-for="x in estimated">
            {{ x.date }} 估算 {{ money(x.total) }} ·
            {{
              x.entries
                .filter((v) => v.offset)
                .map((v) => names[v.item.cat] + ' 取 ' + v.date + ' ' + money(v.fen / 100))
                .join('，')
            }}
          </p>
        </details></template
      >
    </section>
    <section v-if="analysis.problem" class="surface">
      <h2>{{ analysis.problem }}</h2>
      <div class="row" v-if="analysis.absent">
        <button class="text" v-for="item in analysis.absent" @click="see(item)">
          {{ item.title }} <ChevronRight />
        </button>
      </div>
      <button class="soft gapTop" @click="go('prices')">先核对报价</button>
    </section>
    <section v-else-if="!analysis.enough" class="surface">
      <h2>只有 {{ analysis.samples.length }} 个共同报价日</h2>
      <p>至少需要 7 天才显示压力测试。可补取缺少记录的型号，或换一套清单。缺价的日期不会用其他日期代替。</p>
      <button class="text" v-for="x in analysis.thin" @click="see(x)">{{ x.title }} <ArrowRight /></button>
      <button class="soft" @click="go('prices')">核对来源</button>
    </section>
    <template v-else>
      <div class="mainReport">
        <section class="stressSheet">
          <div class="storyHead">
            <div>
              <div class="subhead">
                {{ analysis.samples.length }} 个共同报价日 · {{ analysis.rows.length }} 件待买
              </div>
              <h2 v-if="analysis.over">
                有 <em>{{ analysis.over }}</em> 天超出预算，最多差 <em>{{ money(-analysis.peak.margin) }}</em>
              </h2>
              <h2 v-else-if="analysis.peak.margin > 0">
                最贵的一天，也能剩下 <span>{{ money(analysis.peak.margin) }}</span>
              </h2>
              <h2 v-else>最贵的一天，刚好用完预算</h2>
            </div>
            <button class="text" @click="s.simTab = '历史回放'">查逐日明细 <ChevronRight /></button>
          </div>
          <BudgetPlot :test="analysis" />
          <p class="sampleInfo">
            最近 90 天里，仅比较每件都有渠道报价的日期。断档用点线连接。样本中的超支次数不能预测将来。
          </p>
          <p v-if="analysis.hasPersonal" class="noteBox">
            你采用了个人价。这里只比较渠道价，暂停换件与到价建议，个人价仍保留在工作台。
          </p>
        </section>
        <aside class="sumNote">
          <div class="budgetFigures">
            <p>配件可用预算</p>
            <strong>{{ money(analysis.limit) }}</strong>
            <p>{{ money(o.budget) }} 总额 − {{ money(+reserve) }} 预留</p>
          </div>
          <dl>
            <div>
              <dt>当前参考</dt>
              <dd>{{ money(analysis.current.total) }}</dd>
            </div>
            <div>
              <dt>
                历史高点 <small>{{ analysis.peak.day.slice(5) }}</small>
              </dt>
              <dd>{{ money(analysis.peak.total) }}</dd>
            </div>
            <div>
              <dt>
                历史低点 <small>{{ analysis.low.day.slice(5) }}</small>
              </dt>
              <dd>{{ money(analysis.low.total) }}</dd>
            </div>
          </dl>
          <p v-if="margin >= 0">
            按这段记录，最多可留 <b>{{ money(margin) }}</b> 给配件以外的费用，按整元计。
          </p>
          <p v-else>按这段记录，即使取消预留，最高仍会超出 {{ money(analysis.peak.total - o.budget) }}。</p>
          <button class="soft full" v-if="margin >= 0 && margin !== reserve" @click="reserve = margin">
            试试预留 {{ money(margin) }}
          </button>
          <button class="soft full" v-else @click="go('prices')">逐件核价 <ArrowRight /></button>
        </aside>
      </div>
      <section v-if="swap" class="stressSheet option">
        <div class="storyHead">
          <div>
            <div class="subhead">备选方案 · 仍比较同样的 {{ analysis.samples.length }} 天</div>
            <h2>换 {{ changes.length }} 件，超支从 {{ analysis.over }} 天降到 {{ swap.over }} 天</h2>
          </div>
          <button class="primary" @click="apply">采用这份备选 <ArrowRight /></button>
        </div>
        <p>
          当前少花 <b>{{ money(swap.delta) }}</b>，最高合计变为
          <b>{{ money(swap.peak.total) }}</b>。综合效用{{
            swap.scoreDelta === 0
              ? '基本不变'
              : swap.scoreDelta > 0
                ? '提高 ' + swap.scoreDelta + '%'
                : '下降 ' + Math.abs(swap.scoreDelta) + '%'
          }}，仅用于方案比较。
        </p>
        <div v-for="r in changes" class="swapRow" :key="r.k">
          <strong>{{ names[r.k] }}</strong><button @click="see(r.was)">{{ r.was.title }}</button>
          <ArrowRight /><button @click="see(r.now)">{{ r.now.title }}</button><small>{{ r.detail }}</small>
        </div>
        <small
          >{{
            swap.pc
              ? '从当前条件下的备选清单中筛选，保留至少九成综合效用。各项容量与性能可能改变，请逐件确认。'
              : '只换一件，保留至少 97% 的综合效用。处理器单项分档最多可下降 15%，请结合实际用途权衡。'
          }}
          点击采用之前，清单保持不变。</small
        >
      </section>
      <p class="noteBox" v-else-if="analysis.over && !analysis.hasPersonal">
        保留锁定项和用途要求后，未找到在相同日期内能减少超支、当前预算也够用的备选。可以少留一笔费用，或给单件设目标价。
      </p>
      <div class="moreGrid">
        <section class="stressSheet">
          <h3>哪件推高了总价？</h3>
          <p>{{ analysis.peak.day }} 的高点与 {{ analysis.asOf }} 相比</p>
          <div class="drivers" v-if="relative > 1 || analysis.changes.some((x) => x.delta)">
            <button
              v-for="r in analysis.changes.filter((x) => x.delta)"
              :key="r.item.id"
              @click="see(r.item)"
            >
              <span>{{ names[r.item.cat] }}</span>
              <i
                ><b
                  :style="{ width: percent(Math.abs(r.delta), 0, relative) }"
                  :class="{ lower: r.delta < 0 }"
                ></b
              ></i>
              <strong>{{ r.delta > 0 ? '+' : '−' }}{{ money(Math.abs(r.delta)) }}</strong
              ><ChevronRight />
            </button>
          </div>
          <p v-else>当前就是高点之一，逐项比较没有差额。</p>
          <button class="text" @click="go('prices')">查看全部来源 <ArrowRight /></button>
        </section>
        <section v-if="target" class="stressSheet">
          <h3>不换件，等到什么价？</h3>
          <label
            >想跟踪的配件
            <select :value="tracked.id" @change="picked = $event.target.value" aria-label="想跟踪的配件">
              <option v-for="x in analysis.rows" :key="x.id" :value="x.id">
                {{ names[x.cat] }} · {{ x.title }}
              </option>
            </select>
          </label>
          <template v-if="target.possible">
            <p>
              其余配件同日合计最高 {{ money(target.others) }}（{{ target.day }}）。要覆盖这段记录，{{
                names[tracked.cat]
              }}最多花 <b>{{ money(target.safe) }}</b>。{{ tracked.quantity ? '金额按两条合计。' : '' }}
            </p>
            <div class="watchAction">
              <span>{{
                target.needed > 0 ? '比当前还要低 ' + money(target.needed) : '当前渠道价已达到目标'
              }}</span>
              <button v-if="stamp === target.safe" class="soft" @click="go('saved')">
                已设提醒 <ChevronRight />
              </button>
              <button v-else-if="target.needed > 0" class="outline" @click="track">设到价提醒</button>
              <button v-else class="text" @click="see(tracked)">查看单价 <ChevronRight /></button>
            </div>
            <small>目标价由预算倒推。每次手动同步后，在「我的清单」查看是否达到。</small>
          </template>
          <p v-else>其他配件的历史合计已经达到可用预算，只等这一件降价不够。请减少预留或调整其他配件。</p>
        </section>
      </div>
    </template>
  </div>
</template>
<style scoped>
.pressure {
  display: grid;
  gap: 18px;
  min-width: 0;
  grid-template-columns: minmax(0, 1fr);
}
.allowance,
.storyHead,
.watchAction {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  flex-wrap: wrap;
}
.allowance {
  padding: 2px 0 6px;
}
.allowance h2 {
  font-size: var(--t-lg);
  letter-spacing: -0.03em;
}
.pressure p {
  color: var(--mute);
  margin: 4px 0 0;
  font-size: var(--t-base);
  line-height: 1.72;
}
.presets {
  display: flex;
  gap: 5px;
  padding: 4px;
  border-radius: var(--r-md);
  background: var(--paper);
  border: 1px solid var(--line);
  margin-left: auto;
}
.presets button {
  padding: 8px 14px;
  font-size: var(--t-base);
  border-radius: var(--r-sm);
}
.presets button:hover {
  color: var(--accent);
  background: var(--tint);
}
.presets .chosen,
.presets .chosen:hover {
  background: var(--pill-active-bg);
  color: var(--pill-active-ink);
  font-weight: 650;
}
.extraMoney {
  display: flex;
  align-items: center;
  gap: 10px;
  font-size: var(--t-base);
  color: var(--mute);
}
.extraMoney input {
  width: 112px;
  color: var(--ink);
  font-weight: 650;
  min-height: 45px;
}
.mainReport,
.moreGrid {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(300px, 29%);
  gap: 20px;
  align-items: stretch;
}
.stressSheet,
.sumNote {
  padding: 24px 28px;
  min-width: 0;
  border: 1px solid var(--line);
  border-radius: var(--r-lg);
  background: var(--paper);
}
.storyHead {
  margin: 0 0 19px;
}
.storyHead h2 {
  font-size: var(--t-xl);
  letter-spacing: -0.035em;
  line-height: 1.4;
  margin: 3px 0 0;
}
.storyHead h2 em {
  font-style: normal;
  color: var(--warn);
}
.storyHead h2 span,
.option p b,
.moreGrid p b {
  color: var(--accent);
}
.subhead {
  font-size: var(--t-base);
  color: var(--mute);
}
.sumNote {
  background: linear-gradient(160deg, var(--midnight), var(--midnight) 72%, var(--midnight));
  border: 0;
  display: flex;
  flex-direction: column;
  color: var(--white);
  position: relative;
  isolation: isolate;
  overflow: hidden;
}
.sumNote::after {
  content: '';
  z-index: -1;
  position: absolute;
  inset: -76px -82px auto auto;
  width: 210px;
  height: 210px;
  border-radius: var(--r-full);
  background: repeating-radial-gradient(circle, transparent 0 10px, var(--highlight-wash) 11px 12px);
}
.sumNote p {
  color: var(--blue-ice);
}
.budgetFigures strong {
  font-size: var(--t-3xl);
  letter-spacing: -0.045em;
  display: block;
  margin: 4px 0;
  line-height: 1.15;
  overflow-wrap: anywhere;
}
.sumNote dl {
  margin: 18px 0 12px;
  padding: 14px 0;
  border-block: 1px solid var(--highlight-wash);
}
.sumNote dl div {
  display: flex;
  justify-content: space-between;
  gap: 6px;
  padding: 5px 0;
}
.sumNote dd {
  font-weight: 650;
  margin: 0;
}
.sumNote small {
  font-size: var(--t-sm);
  color: var(--blue-ice);
  margin-left: 3px;
}
.sumNote b {
  color: var(--white);
}
.sumNote > p {
  margin: 4px 0 20px;
}
.sumNote button {
  margin-top: auto;
  background: var(--silver);
  color: var(--midnight);
  min-height: 44px;
}
.sumNote button:hover {
  background: white;
}
.pressure .sampleInfo {
  font-size: var(--t-sm);
  margin-top: 10px;
}
.pressure .noteBox {
  font-size: var(--t-base);
  padding: 14px 18px;
  border-radius: var(--r-md);
  background: var(--sand);
  color: var(--warn);
}
.moreGrid {
  grid-template-columns: 1fr 1fr;
}
.moreGrid h3 {
  font-size: var(--t-lg);
  letter-spacing: -0.03em;
}
.moreGrid label {
  display: grid;
  gap: 7px;
  font-size: var(--t-base);
  margin: 10px 0;
}
.moreGrid select {
  width: 100%;
  min-width: 0;
  text-overflow: ellipsis;
}
.watchAction {
  margin: 14px 0;
  gap: 10px;
}
.watchAction span {
  font-weight: 650;
  font-size: var(--t-base);
}
.drivers {
  margin: 14px 0;
}
.drivers button {
  display: grid;
  grid-template-columns: 76px minmax(0, 1fr) 74px 16px;
  align-items: center;
  gap: 12px;
  font-size: var(--t-base);
  min-height: 40px;
  text-align: left;
  width: 100%;
}
.drivers button:hover {
  color: var(--accent);
}
.drivers strong {
  text-align: right;
  font-variant-numeric: tabular-nums;
}
.drivers i {
  height: 8px;
  background: var(--bg);
  border-radius: var(--r-md);
}
.drivers i b {
  display: block;
  height: 100%;
  border-radius: inherit;
  background: var(--warn);
}
.drivers i b.lower {
  background: var(--accent);
}
.drivers svg {
  color: var(--mute);
  width: 16px;
}
.option .storyHead {
  margin-bottom: 8px;
}
.option .swapRow {
  display: grid;
  grid-template-columns: 72px minmax(0, 1fr) 24px minmax(0, 1fr) minmax(160px, 0.8fr);
  gap: 16px;
  align-items: center;
  border-top: 1px solid var(--line);
  margin-top: 14px;
  padding: 14px 0;
}
.swapRow button {
  text-align: left;
  font-weight: 600;
  font-size: var(--t-base);
  overflow-wrap: anywhere;
}
.swapRow button:hover {
  text-decoration: underline;
  color: var(--accent);
}
.swapRow svg {
  color: var(--mute);
}
@media (max-width: 1100px) {
  .stressSheet,
  .sumNote {
    padding: 20px;
  }
  .allowance .presets {
    margin-left: 0;
  }
  .allowance > div:first-child {
    flex-basis: 100%;
  }
  .allowance {
    justify-content: flex-start;
  }
  .mainReport,
  .moreGrid {
    gap: 14px;
  }
}
@media (max-width: 860px) {
  .mainReport,
  .moreGrid {
    grid-template-columns: minmax(0, 1fr);
  }
  .sumNote {
    display: grid;
    grid-template-columns: 1fr 1fr;
    align-items: center;
    gap: 12px 24px;
  }
  .sumNote dl,
  .sumNote > p {
    margin: 0;
  }
  .option .swapRow {
    grid-template-columns: minmax(0, 1fr) 20px minmax(0, 1fr);
    gap: 6px 10px;
  }
  .swapRow strong,
  .swapRow small {
    grid-column: 1/-1;
  }
  .option .storyHead {
    gap: 10px;
  }
}
@media (max-width: 600px) {
  .pressure {
    gap: 14px;
  }
  .allowance {
    gap: 10px;
  }
  .presets {
    width: 100%;
    gap: 2px;
  }
  .presets button {
    flex-grow: 1;
    padding-inline: 4px;
    font-size: var(--t-sm);
  }
  .extraMoney input {
    width: 113px;
    min-height: 40px;
  }
  .stressSheet,
  .sumNote {
    padding: 16px;
    border-radius: var(--r-md);
  }
  .sumNote {
    display: flex;
    align-items: stretch;
    gap: 12px;
  }
  .storyHead {
    gap: 6px;
    margin-bottom: 10px;
  }
  .storyHead button {
    min-height: 38px;
  }
  .option .storyHead button {
    min-height: 44px;
  }
  .pressure .subhead,
  .pressure p,
  .pressure .sampleInfo {
    font-size: var(--t-sm);
  }
  .drivers button {
    grid-template-columns: 62px minmax(0, 1fr) 68px 14px;
    gap: 8px;
  }
  .extraMoney {
    width: 100%;
    justify-content: flex-end;
  }
  .budgetFigures strong {
    font-size: var(--t-xl);
  }
  .sumNote dl {
    padding-block: 9px;
  }
  .sumNote dl div {
    padding-block: 3px;
    font-size: var(--t-base);
  }
  .option {
    display: flex;
    flex-direction: column;
  }
  .option .storyHead {
    display: contents;
  }
  .option .storyHead .primary {
    order: 1;
    margin-top: 14px;
  }
}
@media (max-width: 600px) {
  .allowance {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: center;
  }
  .allowance > div:first-child {
    grid-column: 1;
    grid-row: 1;
  }
  .allowance h2 {
    font-size: var(--t-base);
    line-height: 1.45;
  }
  .allowance > div:first-child p {
    display: none;
  }
  .allowance .extraMoney {
    grid-row: 1;
    grid-column: 2;
    font-size: 0;
    gap: 2px;
  }
  .allowance .extraMoney input {
    font-size: var(--t-base);
    width: 96px;
  }
  .presets {
    grid-column: 1/-1;
  }
  .storyHead {
    position: relative;
    display: block;
  }
  .storyHead .subhead {
    margin-right: 82px;
  }
  .storyHead h2 {
    font-size: var(--t-lg);
    line-height: 1.5;
    margin-top: 7px;
  }
  .storyHead .text {
    position: absolute;
    top: -7px;
    right: 0;
    font-size: var(--t-sm);
  }
  .option .subhead {
    margin-right: 0;
  }
  .mainReport .storyHead .text svg {
    display: none;
  }
}
</style>
