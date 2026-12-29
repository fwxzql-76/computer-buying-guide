<script setup>
import { ref, computed } from 'vue';
import games from './games.json';
import { picks, see, go, data } from './state';
import { money, round } from './engine';
const game = ref(1),
  bus = ref('4'),
  target = ref(60);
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
const improvement = computed(() => result.value[1].low - result.value[0].low);
const pass = computed(() =>
  games.filter((row) => row[bus.value + 'x8'][1] < target.value && row[bus.value + 'x16'][1] >= target.value)
);
</script>
<template>
  <div class="max page">
    <div class="pagehead row">
      <div>
        <h1>显存翻倍，游戏会更顺吗？</h1>
        <p>RTX 5060 Ti 的 8 GB 与 16 GB 版本 · 2560 × 1440 实测对照</p>
      </div>
      <button class="outline push" @click="go('rank')">查看综合天梯 <ArrowRight /></button>
    </div>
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
          当前 {{ games.length }} 款游戏中，换 16 GB 后从未达到变为达到这条低帧线的有 {{ pass.length }} 款。{{
            pass.map((x) => x.name).join('、')
          }}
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
              <i :style="{ width: v / 1.2 + '%', background: r.mem === 8 ? '#b38762' : '#47836c' }" />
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
    <div class="disclaimer">
      价格来自电脑报价网
      {{ data.date }}，为各容量下已建规则型号的未税渠道参考，非最终售价。与评测使用的实物版本可能不同。
    </div>
  </div>
</template>
