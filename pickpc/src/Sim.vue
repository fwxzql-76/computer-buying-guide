<script setup>
import { ref, computed, watch } from 'vue';
import {
  o,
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
const tabs = ['预算变化', '历史回放', '持有成本', '现在买还是等'];
const exact = ref(false);
const changed = computed(() =>
  choose(front.value, Math.max(0, +o.budget + (+s.sim || 0)), exact.value ? 2 : o.style)
);
const point = computed(() => front.value.list.map((x) => [x.cost, round(x.u)]));
const current = computed(() => benefit(parts.value, o)),
  after = computed(() => benefit(changed.value?.parts || {}, o));
const profile = computed(() =>
  o.use === 0 ? '显卡基准 FPS' : o.use === 3 ? '显存 GB' : o.use === 2 ? 'CPU 多线程参考点' : '用途参考分'
);
const val = (x, b) => [b.fps, b.score, b.multi, x.gpu?.vram][o.use];
const oldScore = computed(() => val(parts.value, current.value)),
  newScore = computed(() => val(changed.value?.parts || {}, after.value));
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
  o.budget = +o.budget + +s.sim;
  s.quoted = 0;
  go('build');
}
const next = computed(() =>
  front.value.list.find((x) => x.cost > o.budget && val(x.parts, benefit(x.parts, o)) > oldScore.value)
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
    <div class="row pagehead">
      <div>
        <h1>决策模拟</h1>
        <p>以当前清单为起点，试算后再决定要不要换。</p>
      </div>
      <button class="outline push" @click="go('build')">回工作台 <ArrowRight /></button>
    </div>
    <div class="row pills tabs">
      <button v-for="t in tabs" :class="{ active: s.simTab === t }" @click="s.simTab = t">{{ t }}</button>
    </div>
    <div class="disclaimer">
      {{ data.date }} · 渠道参考价 / 未税 / 非最终售价，已有件不计入采购成本。{{
        Object.keys(desk.custom).length ? '你的个人报价仅用于当前方案计算，历史仍按渠道价。' : ''
      }}
    </div>
    <div class="blank surface" v-if="!parts.cpu || report.missing.length || report.errors.length">
      <h3>请先配出一套可比较的主机</h3>
      <p>缺少已核验的规格、预算不足或清单有冲突时，无法可靠模拟。</p>
      <button class="primary" @click="go('build')">检查清单</button>
    </div>
    <template v-else-if="s.simTab === '预算变化'">
      <div class="simgrid">
        <div class="surface">
          <div class="fine">{{ scenes[o.use] }} · 当前预算 {{ money(o.budget) }}</div>
          <h2 class="spaced">
            {{ s.sim >= 0 ? '多花' : '少花' }} {{ money(Math.abs(s.sim)) }}，有什么变化？
          </h2>
          <div class="row pills gapTop">
            <button
              v-for="v in [-2000, -1000, 500, 1000, 2000]"
              :class="{ active: s.sim === v }"
              @click="s.sim = v"
            >
              {{ v > 0 ? '+' : '' }}{{ v }}
            </button>
          </div>
          <input
            aria-label="预算增量"
            type="range"
            :min="Math.max(-6000, 500 - o.budget)"
            max="8000"
            step="100"
            v-model.number="s.sim"
            :style="{
              '--fill':
                ((s.sim - Math.max(-6000, 500 - o.budget)) / (8000 - Math.max(-6000, 500 - o.budget))) * 100 +
                '%',
            }"
          />
          <label
            >自定义差额<input
              type="number"
              v-model.number="s.sim"
              min="-90000"
              max="90000"
              @change="s.sim = Math.min(100000 - o.budget, Math.max(500 - o.budget, +s.sim))"
            />
            元</label
          >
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
                <small>新预算 {{ money(+o.budget + +s.sim) }}</small>
                <h2 class="positive">{{ money(changed.cost) }}</h2>
                <p>{{ newScore || '—' }} {{ profile }}</p>
              </div>
            </div>
            <div class="guide">
              {{
                !changedKeys.length
                  ? '同样的选择已满足本档目标，暂时可以把钱省下。'
                  : '实际' + (delta >= 0 ? '多花 ' : '节省 ') + money(Math.abs(delta)) + '。'
              }}
              <span v-if="increase != null"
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
              ><span v-else>缺少可同比的基准，暂不评估增幅。</span>
              <p v-if="increase === 0 && delta > 0">
                如果只为提高这项指标，不建议追加这笔钱。查看下方差价，确认其他变化是否重要。
              </p>
            </div>
            <button class="primary" @click="apply" :disabled="!changedKeys.length">
              采用新清单 <ArrowRight />
            </button>
          </template>
          <div v-else class="warning">没有符合目标预算的组合，试试放宽要求或增加预算。</div>
        </div>
        <div class="surface">
          <h3>预算与综合收益</h3>
          <p class="fine">保留同价更优、同分更便宜的组合。点击曲线，查看该预算下的建议。</p>
          <Chart
            :points="point"
            curve
            unit=" 分"
            @select="
              (e) => {
                exact = true;
                s.sim = e[0] - o.budget;
              }
            "
          />
          <div class="rule"></div>
          <button
            v-if="next"
            class="text"
            @click="
              exact = true;
              s.sim = next.cost - o.budget;
            "
          >
            试试下一处{{ profile }}提升 · {{ money(next.cost) }} <ArrowRight />
          </button>
          <p class="fine">
            曲线纵轴为当前偏好下的内部效用分，仅用于本次比较。{{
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
          <small class="push">只记各件均有渠道报价的日期</small>
        </div>
        <template v-if="timeline.length > 1"
          ><Chart :points="timeline" @select="(v) => (idx = timeline.indexOf(v))" />
          <div class="row">
            <label
              >回到<select v-model="idx">
                <option v-for="([date], i) in timeline" :value="i">{{ date }}</option>
              </select></label
            ><b v-if="histdate">{{ histdate[0] }} 合计 {{ money(histdate[1]) }}</b
            ><span v-if="histdate"
              >至 {{ timeline.at(-1)[0] }} {{ timeline.at(-1)[1] >= histdate[1] ? '上涨' : '下降' }}
              {{ money(Math.abs(timeline.at(-1)[1] - histdate[1])) }}</span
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
