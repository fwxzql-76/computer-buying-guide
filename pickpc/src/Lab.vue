<script setup>
import { ref, computed } from 'vue';
import games from './games.json';
import { picks, see, go, data, s, parts, o, locks, own, remember, manualPick } from './state';
import { money, round, rates, conflicts, cost, resolutions, gpuSource } from './engine';
const game = ref(1),
  bus = ref(s.labBus || String(parts.value.mb?.pcie || 4)),
  target = ref(60);
s.labBus = '';
const mode = ref('显存实测');
const level = ref(o.res);
const useRay = ref(o.rt);
const cards = computed(() => picks.value.filter((p) => p.cat === 'gpu' && p.price > 0));
const first = ref(parts.value.gpu?.id || cards.value[0]?.id);
const second = ref(
  cards.value
    .filter((x) => x.id !== first.value && x.fps?.length)
    .sort(
      (a, b) =>
        Math.abs(a.price - (parts.value.gpu?.price || 0)) - Math.abs(b.price - (parts.value.gpu?.price || 0))
    )[0]?.id
);
const rows = computed(() =>
  [first.value, second.value].map((id) => {
    const card = cards.value.find((x) => x.id === id);
    if (!card) return null;
    const opts = { ...o, res: level.value, rt: useRay.value };
    const pc = { ...parts.value, gpu: card };
    const check = conflicts(pc, opts);
    const fps = rates(card, opts);
    return { card, check, fps, total: cost(pc, own.value) };
  })
);
const diff = computed(() =>
  rows.value[1]?.fps && rows.value[0]?.fps ? round(100 * (rows.value[1].fps / rows.value[0].fps - 1)) : null
);
const tab = computed(() => games[game.value]);
const result = computed(() =>
  [8, 16].map((mem) => {
    const [avg, low] = tab.value[bus.value + 'x' + mem];
    const part = picks.value
      .filter((x) => x.chip === 'RTX 5060 Ti' && x.vram === mem && x.channel > 0)
      .sort((a, b) => a.channel - b.channel)[0];
    return { mem, avg, low, part };
  })
);
const maxBar = computed(() => Math.max(100, ...result.value.map((r) => Math.max(r.avg, r.low))));
const improvement = computed(() => result.value[1].low - result.value[0].low);
const pass = computed(() =>
  games.filter((row) => row[bus.value + 'x8'][1] < target.value && row[bus.value + 'x16'][1] >= target.value)
);
</script>
<template>
  <div class="max page">
    <div class="pagehead row">
      <div>
        <h1>{{ mode === '显存实测' ? '显存翻倍，游戏会更顺吗？' : '换一张显卡，值不值得？' }}</h1>
        <p>
          {{
            mode === '显存实测'
              ? 'RTX 5060 Ti 的 8 GB 与 16 GB 版本 · 2560 × 1440 实测对照'
              : '两款具体显卡放进同一份清单，按相同画质对照。'
          }}
        </p>
      </div>
      <button class="outline push" @click="go('rank')">查看综合天梯 <ArrowRight /></button>
    </div>
    <div class="row pills tabs">
      <button
        v-for="name in ['显存实测', '两卡对照']"
        @click="mode = name"
        :class="{ active: mode === name }"
      >
        {{ name }}
      </button>
    </div>
    <template v-if="mode === '显存实测'">
      <p class="fine" v-if="parts.mb?.pcie">
        当前主板标称 PCIe {{ parts.mb.pcie }}.0，实际速率还取决于 CPU、显卡和槽位。
      </p>
      <div class="simgrid">
        <div class="surface">
          <h3>换个游戏试试</h3>
          <div class="pills row gamePicker gapTop">
            <button v-for="(g, i) in games" :class="{ active: game === i }" @click="game = i">
              {{ g.name }}
            </button>
          </div>
          <div class="rule" />
          <div class="row pills">
            <b>总线</b
            ><button v-for="i in ['4', '5']" :class="{ active: bus === i }" @click="bus = i">
              PCIe {{ i }}.0
            </button>
          </div>
          <label class="gapTop"
            >想让低帧达到 <b>{{ target }} FPS</b></label
          ><input type="range" min="20" max="85" v-model.number="target" aria-label="低帧目标" />
          <p class="guide">
            当前 {{ games.length }} 款游戏中，换 16 GB 后从未达到变为达到这条低帧线的有
            {{ pass.length }} 款。{{ pass.map((x) => x.name).join('、') }}
          </p>
        </div>
        <div class="surface">
          <h2>{{ tab.name }}</h2>
          <p class="gapTop">{{ tab.setting }}</p>
          <div v-for="r in result" class="model">
            <div class="row">
              <h3>{{ r.mem }} GB</h3>
              <button class="text push" v-if="r.part" @click="see(r.part)">
                {{ r.part.brand }} 渠道样本 {{ money(r.part.channel) }} <ArrowUpRight />
              </button>
            </div>
            <div
              class="breakdown"
              v-for="[t, v] in [
                ['平均帧率', r.avg],
                ['1% 低帧', r.low],
              ]"
            >
              <div class="row">
                {{ t }} <b class="push">{{ v }} FPS</b>
              </div>
              <div class="bar">
                <i
                  :style="{
                    width: Math.min(100, (v / maxBar) * 100) + '%',
                    background: r.mem === 8 ? 'var(--bar-gpu)' : 'var(--down)',
                  }"
                />
              </div>
            </div>
          </div>
          <div class="guide">
            16 GB 版的 1% 低帧{{ improvement >= 0 ? '多' : '少' }} {{ Math.abs(round(improvement)) }} FPS。{{
              Math.abs(improvement) < 2
                ? '这个场景差距很小，单凭这项结果很难说明值得升级。'
                : '低帧有助于理解不流畅的瞬间，还需结合画质和购买成本。'
            }}<template v-if="result.every((x) => x.part)"
              >同系列两份报价相差 {{ money(result[1].part.channel - result[0].part.channel) }}。</template
            >
          </div>
          <p class="fine">
            ComputerBase · 2025-05-02 · GeForce 575.94。选取同一测试中的部分游戏，DLSS
            有多种模式，非统一原生测试。来源未在此表逐项标注帧生成，不与本站综合榜混算。结果不代表你所配整机或当前补丁表现。
          </p>
          <div class="row gapTop">
            <a
              class="text"
              href="https://www.computerbase.de/artikel/grafikkarten/nvidia-geforce-rtx-5060-ti-8-gb-test.92401/seite-3"
              target="_blank"
              rel="noreferrer"
              >实测原表 <ArrowUpRight /></a
            ><a
              class="text"
              href="https://www.computerbase.de/artikel/grafikkarten/nvidia-geforce-rtx-5060-ti-8-gb-test.92401"
              target="_blank"
              rel="noreferrer"
              >测试条件 <ArrowUpRight
            /></a>
          </div>
        </div>
      </div>
    </template>
    <div v-else class="surface">
      <div class="row pills">
        <button v-for="(t, i) in resolutions" @click="level = i" :class="{ active: level === i }">
          {{ t }}
        </button>
        <label><input type="checkbox" v-model="useRay" />光线追踪</label>
      </div>
      <div class="grid2 gapTop">
        <label class="column"
          >显卡 A<select v-model="first">
            <option v-for="g in cards" :value="g.id">{{ g.title }}</option>
          </select></label
        >
        <label class="column"
          >显卡 B<select v-model="second">
            <option v-for="g in cards" :value="g.id">{{ g.title }}</option>
          </select></label
        >
      </div>
      <div class="grid2 gapTop">
        <div v-for="(v, i) in rows" :key="i" class="slotCompare">
          <template v-if="v">
            <button class="product" @click="see(v.card)"><Part kind="gpu" />{{ v.card.title }}</button>
            <h2>
              {{ money(v.card.price) }} <small>{{ v.card.custom ? '个人价' : '未税渠道价' }}</small>
            </h2>
            <p>{{ v.card.vram }} GB 显存 · {{ v.card.length }} mm · {{ v.card.pins }}</p>
            <p class="gapTop">{{ v.fps ? v.fps + ' FPS 综合参考' : '此分辨率与模式没有可比数据' }}</p>
            <div class="bar" v-if="v.fps">
              <i :style="{ width: (100 * v.fps) / Math.max(...rows.map((q) => q?.fps || 0), 1) + '%' }" />
            </div>
            <div
              class="guide"
              v-if="
                !v.check.errors.length &&
                !v.check.missing.length &&
                Object.values({ ...parts, gpu: v.card }).every((x) => x.verified && x.price)
              "
            >
              整机采购参考 {{ money(v.total) }} ·
              {{ v.total > o.budget ? '超出预算 ' + money(v.total - o.budget) : '预算内' }}
              <p class="fine">{{ v.check.warnings.find((w) => w.includes('线材')) }}</p>
              <button
                v-if="!locks.gpu && v.total <= o.budget && parts.gpu?.id !== v.card.id"
                class="text gapTop"
                @click="
                  manualPick(v.card);
                  go('build');
                "
              >
                采用这张卡 <ArrowRight />
              </button>
              <p v-if="locks.gpu">显卡已锁定，请先在工作台解锁。</p>
            </div>
            <p v-else class="warning">
              {{ v.check.errors.map((e) => e.s).join(' ') || '清单不完整或规格未核，暂不计算整机。' }}
            </p>
          </template>
        </div>
      </div>
      <p class="gapTop" v-if="rows.every(Boolean)">
        B 比 A {{ rows[1].card.price >= rows[0].card.price ? '多花' : '省下' }}
        {{ money(Math.abs(rows[1].card.price - rows[0].card.price)) }}。{{
          diff == null
            ? '测试口径无法对齐，不计算增幅。'
            : diff === 0
              ? '两者的对应综合参考一致，请比较尺寸和售后。'
              : '综合参考帧率' + (diff > 0 ? '提高' : '降低') + Math.abs(diff) + '%。'
        }}
      </p>
      <p class="fine gapTop">
        <a :href="gpuSource" rel="noreferrer" target="_blank">Tom's Hardware 同套件 <ArrowUpRight /></a> ·
        按显卡核心与容量对应，不代表任一具体游戏或整机实测。切换测试分辨率不会改动清单的屏幕，采用显卡后请核对工作台条件。
      </p>
    </div>
    <div class="disclaimer">
      价格来自电脑报价网
      {{ data.date }}，为各容量下已建规则型号的未税渠道参考，非最终售价。与评测使用的实物版本可能不同。
    </div>
  </div>
</template>
