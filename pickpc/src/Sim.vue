<script setup>
import { MAX_BUDGET } from './budget.js';
import BudgetStress from './BudgetStress.vue';
import { percent } from './input.js';
import { ref, computed, watch } from 'vue';
import {
  o,
  budgetFloor,
  s,
  data,
  parts,
  amount,
  front,
  picks,
  history,
  own,
  locks,
  byId,
  manual,
  remember,
  see,
  go,
  setIds,
  note,
  report,
  desk,
  solve,
} from './state';
import {
  money,
  names,
  choose,
  round,
  benefit,
  cost,
  draw,
  scenes,
  resolutions,
  unionHistory,
  trend,
  frontier,
  rawURL,
} from './engine';
import { profileLabels, metric, landmarks, verdict, opportunity, explainTrade } from './decision.js';
const tabs = ['预算变化', '预算压力测试', '历史回放'];
const advanced = ['持有成本', '现在买还是等'];
const detailsOpen = ref(desk.expert || advanced.includes(s.simTab));
import { gameUpgrade } from './selection.js';
function selectTab(t) {
  if (t === '预算压力测试') go('stress');
  else if (s.stressLink) go('sim');
  s.simTab = t;
}
const exact = ref(false),
  balanced = ref(false);
const gaming = computed(() => gameUpgrade(front.value.list, parts.value, cap.value, o));
watch(
  () => [o.use, o.budget],
  () => {
    balanced.value = false;
    exact.value = false;
  }
);
s.sim = Math.min(MAX_BUDGET - o.budget, Math.max(budgetFloor.value - o.budget, +s.sim || 0));
const sliderMin = computed(() => Math.max(budgetFloor.value - o.budget, Math.min(+s.sim || 0, -6000)));
const sliderMax = computed(() => Math.min(MAX_BUDGET - o.budget, Math.max(+s.sim || 0, 8000)));
const changed = computed(
  () =>
    (!balanced.value && !exact.value && gaming.value) ||
    choose(front.value, cap.value, exact.value ? 2 : balanced.value ? 0 : o.style)
);
const point = computed(() => front.value.list.map((x) => [x.cost, round(x.u)]));
const profile = computed(() => profileLabels[o.use]);
const oldScore = computed(() => metric(parts.value, o));
const newScore = computed(() => metric(changed.value?.parts || {}, o));
const cap = computed(() =>
  Math.min(MAX_BUDGET, Math.max(budgetFloor.value, Math.round((+o.budget + (+s.sim || 0)) * 100) / 100))
);
const steps = computed(() => landmarks(front.value.list, Math.max(o.budget, cap.value)));
const better = computed(() => opportunity(front.value.list, parts.value, changed.value, cap.value, o));
function useStep(cost) {
  exact.value = true;
  s.sim = cost - o.budget;
}
const delta = computed(() => changed.value?.cost - amount.value);
const increase = computed(() =>
  oldScore.value && newScore.value ? round((newScore.value / oldScore.value - 1) * 100) : null
);
const changedKeys = computed(() =>
  [...new Set([...Object.keys(parts.value), ...Object.keys(changed.value?.parts || {})])].filter(
    (k) => parts.value[k]?.id !== changed.value?.parts[k]?.id
  )
);
const group = computed(() =>
  Object.entries(parts.value)
    .filter(([k, x]) => own.value[k] !== x.id)
    .map(([k, x]) => x.id)
);
const timeline = computed(() => unionHistory(group.value, history));
const idx = ref(0),
  histdate = computed(() => timeline.value[idx.value ?? 0]);
const past = computed(() => {
  if (!histdate.value) return null;
  const then = picks.value.map((x) => ({
    ...x,
    price: history[x.id]?.find((v) => v[0] === histdate.value[0])?.[1] || 0,
  }));
  return choose(frontier(then, o, locks.value, own.value), o.budget, o.style);
});
const comp = computed(() =>
  changedKeys.value.map((k) => ({
    k,
    from: parts.value[k],
    to: changed.value.parts[k],
    diff: cost({ [k]: changed.value.parts[k] }, own.value) - cost({ [k]: parts.value[k] }, own.value),
  }))
);
function apply() {
  if (!changed.value) return;
  remember();
  manual.value = setIds(changed.value.parts);
  s.edit = true;
  o.budget = cap.value;
  s.quoted = 0;
  go('build');
}
const next = computed(() =>
  front.value.list.find((x) => x.cost > o.budget && metric(x.parts, o) > oldScore.value)
);
const res = ref({
  hours: 4,
  tariff: 0.6,
  years: 3,
  resale: 25,
  fix: 0,
  upgrade: 0,
  load: 45,
  months: 2,
  value: 100,
  move: 10,
});
function totals(pc) {
  let p = res.value;
  const consumption = ((draw(pc.cpu, pc.gpu) * p.load) / 100 / 1000) * p.hours * 365 * p.years;
  const price = cost(pc, own.value);
  return {
    electric: Math.round(consumption * p.tariff),
    power: Math.round(consumption),
    resale: Math.round((price * p.resale) / 100),
    total: Math.round(price * (1 - p.resale / 100) + consumption * p.tariff + +p.fix + +p.upgrade),
  };
}
const tcoFields = {
  hours: ['每天使用小时', 0, 24],
  tariff: ['电价（元 / 度）', 0, 10],
  years: ['使用年数', 1, 12],
  resale: ['预计残值率 %', 0, 100],
  load: ['平均负载占规划功耗 %', 1, 100],
  fix: ['总维修费', 0, 50000],
  upgrade: ['未来升级费', 0, 50000],
};
const waitFields = {
  months: ['准备等几个月', 1, 24],
  value: ['每月使用价值（元）', 0, 9999],
  move: ['假设价格波动 %', 1, 80],
};
</script>
<template>
  <div class="max page">
    <div class="row pagehead simulationHeading">
      <div>
        <h1>决策模拟</h1>
        <p>以当前清单为起点，试算后再决定要不要换。</p>
      </div>
      <button class="text push" @click="go('extra')">预留外设费用</button
      ><button class="outline" @click="go('build')">回工作台 <ArrowRight /></button>
    </div>
    <div class="row pills tabs simSections">
      <button
        v-for="t in tabs"
        :aria-pressed="s.simTab === t"
        :class="{ active: s.simTab === t }"
        @click="selectTab(t)"
      >
        {{ t }}
      </button>
      <button :aria-expanded="detailsOpen" aria-controls="simMore" @click="detailsOpen = !detailsOpen">
        更多分析 {{ detailsOpen ? '−' : '+' }}
      </button>
    </div>
    <div v-show="detailsOpen" class="row optionalAnalysis" id="simMore">
      <button class="text" v-for="t in advanced" :aria-pressed="s.simTab === t" @click="selectTab(t)">
        {{ t }}
      </button>
      <small>估算长期用电、转售价与等待降价的成本</small>
    </div>
    <div class="disclaimer simTerms">
      {{ data.date }} · 渠道参考价 / 未税 / 非最终售价，已有件不计入采购成本。{{
        Object.keys(desk.custom).length ? '你的个人报价仅用于当前方案计算，历史仍按渠道价。' : ''
      }}
    </div>
    <div class="blank surface" v-if="!parts.cpu || report.missing.length || report.errors.length">
      <h3>请先配出一套可比较的主机</h3>
      <p>缺少已核验的规格、预算不足或清单有冲突时，无法可靠模拟。</p>
      <button class="primary" @click="go('build')">检查清单</button>
    </div>
    <BudgetStress v-else-if="s.simTab === '预算压力测试'" />
    <template v-else-if="s.simTab === '预算变化'">
      <div class="simgrid">
        <div class="surface">
          <div class="fine">{{ scenes[o.use] }} · 当前预算 {{ money(o.budget) }}</div>
          <h2 class="spaced">
            {{
              s.sim === 0
                ? '先选一个差额，再看配置变化'
                : (s.sim > 0 ? '多花 ' : '少花 ') + money(Math.abs(s.sim)) + '，有什么变化？'
            }}
          </h2>
          <div class="row pills gapTop">
            <button
              v-for="v in [-2000, -1000, 500, 1000, 2000]"
              :disabled="+o.budget + v < budgetFloor || +o.budget + v > MAX_BUDGET"
              :class="{ active: s.sim === v }"
              @click="s.sim = v"
            >
              {{ v > 0 ? '+' : '' }}{{ v }}
            </button>
          </div>
          <input
            aria-label="预算增量"
            type="range"
            :min="sliderMin"
            :max="sliderMax"
            step="0.01"
            v-model.number="s.sim"
            :style="{
              '--fill': percent(s.sim, sliderMin, sliderMax),
            }"
          />
          <label
            >自定义差额<input
              type="number"
              v-model.number="s.sim"
              :min="budgetFloor - o.budget"
              step="0.01"
              :max="MAX_BUDGET - o.budget"
              @change="s.sim = Math.round((cap - o.budget) * 100) / 100"
            />
            元</label
          >
          <div v-if="gaming" class="row pills gapTop" aria-label="预算比较方式">
            <button
              :aria-pressed="!exact && !balanced"
              :class="{ active: !exact && !balanced }"
              @click="
                exact = false;
                balanced = false;
              "
            >
              游戏帧率优先
            </button>
            <button
              :aria-pressed="!exact && balanced"
              :class="{ active: !exact && balanced }"
              @click="
                exact = false;
                balanced = true;
              "
            >
              均衡对比
            </button>
          </div>
          <p v-if="gaming && !exact && !balanced" class="fine">
            比较预算曲线上的可行组合，先看显卡参考帧率，同帧率取低价。整机效果还受处理器和画质影响。
          </p>
          <label class="gapTop" style="display: flex"
            ><input type="checkbox" v-model="exact" />用足性能预算，查看曲线上的最高分方案</label
          ><template v-if="changed">
            <div class="two gapTop">
              <div>
                <small>当前清单</small>
                <h2>{{ money(amount) }}</h2>
                <p>{{ oldScore || '—' }} {{ profile }}</p>
              </div>
              <div>
                <small>新预算 {{ money(cap) }}</small>
                <h2 class="positive">{{ money(changed.cost) }}</h2>
                <p>{{ newScore || '—' }} {{ profile }}</p>
              </div>
            </div>
            <div class="guide" aria-live="polite">
              <h3>{{ verdict(parts, changed.parts, delta, o) }}</h3>
              <p v-if="changedKeys.length">{{ explainTrade(parts, changed.parts, o) }}</p>
              {{
                !changedKeys.length
                  ? '同样的选择已满足本档目标，暂时可以把钱省下。'
                  : '实际' + (delta >= 0 ? '多花 ' : '节省 ') + money(Math.abs(delta)) + '。'
              }}
              <span v-if="increase != null && increase !== 0"
                >{{ profile }}
                {{
                  increase > 0
                    ? '提升 ' + increase + '%'
                    : increase < 0
                      ? '减少 ' + Math.abs(increase) + '%'
                      : '保持相同'
                }}。{{
                  increase > 0 && delta > 0 ? '每多 1% 约花 ' + money(round(delta / increase)) + '。' : ''
                }}</span
              ><span v-else-if="increase == null">缺少可同比的基准，暂不评估增幅。</span>
            </div>
            <button class="betterOption" v-if="better" @click="useStep(better.cost)">
              <span
                ><b>预算内还有 {{ money(better.cost) }} 的选择</b
                ><small
                  >{{ o.use === 0 ? better.parts.gpu?.code : better.parts.cpu.code }} · {{ profile }}
                  {{ better.metric }}，比当前高 {{ better.gain }}%</small
                ></span
              >
              <span>切换对比 <ArrowRight /></span>
            </button>
            <button class="primary" @click="apply" :disabled="!changedKeys.length">
              采用新清单 <ArrowRight />
            </button>
          </template>
          <div v-else class="warning">没有符合目标预算的组合，试试放宽要求或增加预算。</div>
        </div>
        <div class="surface">
          <h3>预算与综合收益</h3>
          <p class="fine">点击曲线或下方金额，查看该档位的最高分可行方案。</p>
          <Chart
            :points="point"
            :markers="steps"
            :selected="changed?.cost"
            curve
            unit=" 分"
            @select="
              (e) => {
                exact = true;
                s.sim = e[0] - o.budget;
              }
            "
          />
          <div class="decisionSteps">
            <button
              v-for="(m, i) in steps"
              :class="{ active: m.cost === changed?.cost }"
              @click="useStep(m.cost)"
            >
              <small><i :class="'dot' + i"></i>{{ m.label }}</small
              ><strong>{{ money(m.cost) }}</strong>
            </button>
          </div>
          <details class="fine gapTop">
            <summary>这些金额怎么选出来的？</summary>
            从最低可行价到两份预算中较高的
            {{ money(Math.max(o.budget, cap)) }}，按本次内部效用分的增量，分别取首次获得 80% 与 95%
            增量的组合。重合时只保留一项。百分比用于选取参考点，不代表实际性能或最优购买价。
          </details>
          <div class="rule"></div>
          <button
            v-if="next && !better"
            class="text"
            @click="
              exact = true;
              s.sim = next.cost - o.budget;
            "
          >
            试试下一处{{ profile }}提升 · {{ money(next.cost) }} <ArrowRight />
          </button>
          <p class="fine">
            曲线纵轴是按你的用途给性能、容量等打的综合分，只适合比较这次备选。越平缓，每多花一元带来的提升越小。{{
              o.use === 0
                ? resolutions[o.res] + ' 显卡综合基准不等于整机实际帧率。'
                : o.use === 2
                  ? '处理器参考点包含分档估计，不是应用实测。'
                  : ''
            }}
          </p>
        </div>
      </div>
      <div class="surface gapTop" v-if="changed && comp.length">
        <h3>差价花在哪里</h3>
        <div v-for="x in comp" class="diffrow">
          <b>{{ names[x.k] }}</b><button @click="see(x.from)">{{ x.from?.title || '未选' }}</button
          ><ArrowRight /><button @click="see(x.to)">
            {{ x.to?.title || '未选' }}</button
          ><strong :class="x.diff > 0 ? 'rise' : 'fall'"
            >{{ x.diff > 0 ? '+' : '' }}{{ money(x.diff) }}</strong
          >
        </div>
      </div>
    </template>
    <template v-else-if="s.simTab === '历史回放'"
      ><div class="surface">
        <div class="row">
          <h2>同一台主机，当时要花多少钱？</h2>
          <p class="fine">共同报价日指所有待购件在同一天都有价格。缺一件就不计整机合计。</p>
          <small class="push">只记各件均有渠道报价的日期，虚线跨过缺价日</small>
        </div>
        <template v-if="timeline.length > 1"
          ><Chart :points="timeline" :selected="histdate?.[0]" @select="(v) => (idx = timeline.indexOf(v))" />
          <div class="row">
            <label
              >回到<select v-model="idx">
                <option v-for="([date], i) in timeline" :value="i">{{ date }}</option>
              </select></label
            ><b v-if="histdate">{{ histdate[0] }} 合计 {{ money(histdate[1]) }}</b
            ><span v-if="histdate"
              >至 {{ timeline.at(-1)[0] }}
              {{
                timeline.at(-1)[1] === histdate[1]
                  ? '持平'
                  : timeline.at(-1)[1] > histdate[1]
                    ? '上涨'
                    : '下降'
              }}
              <template v-if="timeline.at(-1)[1] !== histdate[1]">{{
                money(Math.abs(timeline.at(-1)[1] - histdate[1]))
              }}</template></span
            >
          </div>
          <div class="rule"></div>
          <div v-if="histdate" class="grid2">
            <div>
              <h3>变化来自哪里</h3>
              <div v-for="id in group" class="rankrow row">
                <span>{{ names[byId[id].cat] }}</span><span>{{
                  money(history[id].find((t) => t[0] === histdate[0])[1])
                }}</span
                ><ArrowRight /><b>{{ money(history[id].find((t) => t[0] === timeline.at(-1)[0])[1]) }}</b>
              </div>
            </div>
            <div>
              <h3>同预算在当日重选</h3>
              <p class="fine">仅使用当日有记录、且当前已录入规则的型号。无库存证明。</p>
              <template v-if="past"
                ><h2 class="gapTop">{{ money(past.cost) }}</h2>
                <div v-for="x in past.parts" class="rankrow">
                  {{ x.title }}　{{ own[x.cat] ? '已有' : money(x.price) }}
                </div></template
              >
              <p v-else>记录不足或没有符合约束的组合。</p>
            </div>
          </div></template
        >
        <p v-else class="guide">可用的共同报价日不足两个，请在配件详情补取记录，或切换其他清单。</p>
      </div></template
    >
    <template v-else>
      <div class="grid2">
        <div class="surface">
          <h2>{{ s.simTab }}</h2>
          <div class="options">
            <label v-for="([text, min, max], k) in s.simTab === '持有成本' ? tcoFields : waitFields"
              >{{ text
              }}<input
                type="number"
                :min="min"
                :max="max"
                step="any"
                v-model.number="res[k]"
                @change="res[k] = Math.max(min, Math.min(max, +res[k]))"
            /></label>
          </div>
          <div class="guide">
            这里的使用时间、未来成本和价格变化都是你设置的假设。功耗按规划值乘负载系数估算，未包含屏幕与外设。残值只按新购价计算。
          </div>
        </div>
        <div class="surface" v-if="s.simTab === '持有成本'">
          <div v-for="(pc, i) in [parts, changed?.parts].filter(Boolean)" class="total">
            <small>{{ i === 0 ? '当前清单' : '新预算方案' }} · {{ res.years }} 年净投入</small>
            <h1>{{ money(totals(pc).total) }}</h1>
            <p>
              用电约 {{ totals(pc).power }} 度，电费 {{ money(totals(pc).electric) }}，期末残值
              {{ money(totals(pc).resale) }}。
            </p>
            <strong>平均每天 {{ money(round(totals(pc).total / (res.years * 365))) }}</strong>
            <div class="rule" />
          </div>
        </div>
        <div class="surface" v-else>
          <h2>等待的盈亏平衡点</h2>
          <p class="fine gapTop" v-if="amount > 0">
            需要至少降低 {{ round((100 * res.months * res.value) / amount) }}%。{{
              timeline.length >= 2
                ? '当前清单在 ' +
                  timeline.length +
                  ' 个共同报价日的未税渠道低点为 ' +
                  money(trend(timeline).low) +
                  '。'
                : '整机历史不足，可先试算等待的代价。'
            }}
          </p>
          <p class="guide">
            若晚 {{ res.months }} 个月购买，至少要降
            {{ money(res.months * res.value) }} 才能抵消失去的使用价值。
          </p>
          <div v-for="i in [-1, 0, 1]" class="rankrow">
            <b>{{ i < 0 ? '降价 ' + res.move + '%' : i > 0 ? '涨价 ' + res.move + '%' : '价格不变' }}</b>
            <p>
              采购约 {{ money(round(amount * (1 + (i * res.move) / 100))) }} · 等待净收益
              {{ money(round((-amount * i * res.move) / 100 - res.months * res.value)) }}
            </p>
          </div>
          <button @click="go('market')" class="text">查真实历史走势 <ArrowRight /></button>
        </div>
      </div>
    </template>
  </div>
</template>
<style scoped>
.optionalAnalysis {
  gap: 12px;
  flex-wrap: wrap;
  margin-block: 10px;
}
.optionalAnalysis button[aria-pressed='true'] {
  text-decoration: underline;
  text-underline-offset: 4px;
  font-weight: 700;
}
.optionalAnalysis button {
  min-height: 36px;
}
.optionalAnalysis small {
  color: var(--ink-2);
}
.decisionSteps {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  grid-auto-rows: 1fr;
  border-block: 1px solid var(--line);
  padding: 9px 0;
}
.decisionSteps button {
  display: flex;
  flex-direction: column;
  align-items: start;
  gap: 3px;
  padding: 9px;
  border-radius: var(--r-sm);
  text-align: left;
}
.decisionSteps small {
  font-size: var(--t-sm);
}
.decisionSteps strong {
  font-size: var(--t-lg);
  font-weight: 620;
  letter-spacing: -0.025em;
}
.decisionSteps i {
  width: 8px;
  height: 8px;
  display: inline-block;
  border-radius: var(--r-full);
  margin-right: 6px;
  background: var(--line);
}
.decisionSteps i.dot1 {
  background: var(--down);
}
.decisionSteps i.dot2 {
  background: var(--warn);
}
.decisionSteps button:hover,
.decisionSteps button.active {
  background: var(--tint);
}
.betterOption {
  display: flex;
  text-align: left;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  border-left: 3px solid var(--warn);
  margin: 12px 0 18px;
  padding: 12px 16px;
  color: var(--warn);
  background: var(--sand);
  width: 100%;
  border-radius: 0 var(--r-md) var(--r-md) 0;
}
.betterOption small {
  display: block;
  color: var(--ink);
  margin-top: 5px;
}
@media (max-width: 560px) {
  .decisionSteps button {
    padding: 6px 3px;
  }
  .decisionSteps small {
    font-size: var(--t-sm);
  }
  .decisionSteps strong {
    font-size: var(--t-base);
  }
  .decisionSteps i {
    margin-right: 3px;
    width: 6px;
    height: 6px;
  }
}
@media (max-width: 600px) {
  .simulationHeading {
    position: relative;
    margin-bottom: 15px;
    min-height: 38px;
  }
  .simulationHeading p {
    display: none;
  }
  .simulationHeading button {
    position: absolute;
    right: 0;
    top: 0;
    padding: 7px 11px;
    min-height: 37px;
    font-size: var(--t-sm);
  }
  .simSections {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 5px;
  }
  .simSections button {
    min-height: 38px;
    font-size: var(--t-sm);
    padding: 6px 2px;
  }
  .simTerms {
    font-size: var(--t-sm);
    line-height: 1.65;
    margin-block: 11px;
  }
}
</style>
