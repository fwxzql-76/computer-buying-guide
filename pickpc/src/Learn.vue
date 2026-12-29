<script setup>
import { ref, computed } from 'vue';
import { go, s, desk, parts, amount, report, download } from './state';
import { names, money } from './engine';
const view = ref('七个常见问题');
const current = ref(0),
  choice = ref(-1);
const quiz = [
  [
    '商家写着“显卡 5060 Ti”，哪项最值得先追问？',
    ['散热器的灯光', '8 GB 还是 16 GB，以及具体型号', '只看品牌排名'],
    1,
    '不同显存和板卡版本的价格、长度及部分游戏低帧表现可能不同。可以点游戏实测查看差别。',
    'lab',
  ],
  [
    '已有一块兼容的固态硬盘，怎么从采购额中扣除？',
    ['删掉整个存储项', '把价格填为零', '选择对应型号并标为已有'],
    2,
    '保留配件信息才能继续核对清单，也能准确计算新增采购额。',
    'build',
  ],
  [
    '显卡长 338 mm，机箱限长 315 mm。怎么判断？',
    ['超出 23 mm，需要更换显卡或机箱', '只要电源够就可以', '先付款再说'],
    0,
    '长度已经超出标称上限，前置风扇和冷排还可能占用更多空间。',
    'build',
  ],
  [
    '未税渠道合计比商家报价少 400 元，能认定商家多赚了 400 元吗？',
    ['可以', '还需要核对税费、物流、装机和售后', '再减去二手差价'],
    1,
    '比较相同型号、新旧、包装和服务条件，才能判断差价来自哪里。',
    'check',
  ],
];
const checklist = [
  [
    '下单前',
    [
      '确认每项完整型号、后缀、成色和包装',
      '书面确认税费、优惠、运费、装机费和到手总价',
      '核实主板 BIOS、内存支持、机箱净距与电源线材',
      '确认退换条件、发票和个人送保或店保',
    ],
  ],
  [
    '到货后',
    [
      '检查外箱、封签和附件并留存凭据',
      '对照订单检查实物标签，在厂商页面自行查保修',
      '在「我的电脑」核对 CPU、显卡、内存容量和存储型号',
      '确认显示器接线、分辨率和刷新率符合预期',
    ],
  ],
  [
    '开始使用后',
    [
      '从厂商正规渠道核对驱动，确认设备正常识别',
      '用常用软件和游戏做日常使用验证，记录异常',
      '保存订单、发票、保修凭据，留意约定的退换期限',
    ],
  ],
];
const listKey = computed(
  () =>
    Object.values(parts.value)
      .map((x) => x.id)
      .sort()
      .join(',') || 'blank'
);
const done = computed(() => desk.receipts?.[listKey.value] || []);
const total = checklist.reduce((n, [, a]) => n + a.length, 0);
function toggle(k) {
  const next = new Set(done.value);
  if (next.has(k)) next.delete(k);
  else next.add(k);
  desk.receipts ??= {};
  desk.receipts[listKey.value] = [...next];
}
function exportGuide() {
  const text = [
    '装机雷达 · 采购与验机核对表',
    '采购参考合计 ' + money(amount.value) + '，渠道价未税，非最终售价。',
    ...Object.entries(parts.value).map(([k, x]) => names[k] + '　' + x.name),
    '',
    ...report.value.errors.map((e) => '冲突　' + e.s),
    ...report.value.warnings,
    ...checklist.flatMap(([title, items], i) => [
      '',
      title,
      ...items.map((line, j) => (done.value.includes(i + '-' + j) ? '[x] ' : '[ ] ') + line),
    ]),
  ].join('\n');
  download(text, '装机雷达验机核对表.txt');
}
const cards = [
  [
    '第一次装机，先想哪三件事？',
    '先写最常用的两款软件或游戏，再确认屏幕分辨率和整机总预算。已有显示器就看背面型号，确认接口和刷新率。主机以外还可能需要系统、键鼠、网络、运费与装机费。',
    'auto',
    '填写需求',
  ],
  [
    '显卡越贵越好吗？',
    '同一 GPU 核心有不同散热、尺寸、频率和保修版本。先比较同画质测试，再看卡长和接口，别把灯效当性能。1080p 高帧与 4K 高画质对处理器和显卡的需求并不一样。',
    'rank',
    '查看天梯',
  ],
  [
    '多花钱买主板能提高帧率吗？',
    '主板决定支持的处理器、内存、扩展、供电和接口。供电与散热足够时，更昂贵的主板未必让游戏跑得更快。优先确认 BIOS、硬盘扩展、无线网络、前置 USB 和机箱尺寸。',
    'parts',
    '查主板',
  ],
  [
    '16 GB 还是 32 GB？',
    '先观察目前多任务使用时的内存峰值。轻量办公可从 16 GB 出发。游戏多开、复杂剪辑或虚拟机建议先评估 32 GB，超过这一范围就检查大容量套装及主板支持清单。DDR4 与 DDR5 不能互插。',
    'parts',
    '查内存',
  ],
  [
    '电源和散热怎么留余量？',
    '额定功率、接头数量、独立线材、瞬时负载与机箱散热都要核对。装机雷达使用 CPU 功耗预留加显卡参考功耗和其他配件预留，再乘余量系数，取不低于显卡选配下限的值。实际以产品手册为准。',
    'build',
    '检查当前清单',
  ],
  [
    '游戏、剪辑和 AI 配置有什么区别？',
    '游戏看目标分辨率和帧率，剪辑先确认编码格式、GPU 加速与素材盘容量。AI 本地推理还要看显存、量化、上下文长度和软件后端，某些工作流需要 CUDA。不能单靠一个综合分判断。',
    'sim',
    '比较预算',
  ],
  [
    '怎么确认商家的售后承诺？',
    '要求给出完整型号、是否全新、盒装或工包、发票税费、序列号、保修起算日期、个人送保还是店保。把口头承诺写在订单里，按同条件比较，别把未税渠道价当成零售底价。',
    'check',
    '检查报价单',
  ],
];
</script>
<template>
  <div class="max page">
    <div class="pagehead">
      <h1>装机与验机</h1>
      <p>从实际使用出发，把钱花到有感知的地方。</p>
    </div>
    <div class="pills row tabs">
      <button
        v-for="name in ['七个常见问题', '选购小测', '验机核对表']"
        :class="{ active: view === name }"
        @click="view = name"
      >
        {{ name }}
      </button>
    </div>
    <div v-if="view === '验机核对表'">
      <section class="surface">
        <div class="row">
          <h2>当前清单 · 已核对 {{ done.length }} / {{ total }}</h2>
          <button class="soft push" @click="go('device')">看我的电脑</button>
          <button class="outline" @click="exportGuide">下载核对表</button>
        </div>
        <div class="bar gapTop"><i :style="{ width: (done.length / total) * 100 + '%' }" /></div>
        <p v-if="report.errors.length" class="warning">{{ report.errors.map((e) => e.s).join(' ') }}</p>
        <p class="fine gapTop">每套配件组合单独保存进度。打勾表示你已核对，不代表软件自动验收合格。</p>
      </section>
      <div class="receive gapTop">
        <section class="surface" v-for="([title, items], i) in checklist">
          <h3>{{ title }}</h3>
          <label v-for="(name, j) in items"
            ><input type="checkbox" :checked="done.includes(i + '-' + j)" @change="toggle(i + '-' + j)" />{{
              name
            }}</label
          >
        </section>
      </div>
    </div>
    <div v-else-if="view === '选购小测'" class="surface quiz">
      <p class="fine">{{ current + 1 }} / {{ quiz.length }}</p>
      <h2>{{ quiz[current][0] }}</h2>
      <button
        v-for="(title, i) in quiz[current][1]"
        class="outline full gapTop"
        @click="choice = i"
        :class="{
          positive: i === choice && i === quiz[current][2],
          negative: i === choice && i !== quiz[current][2],
        }"
      >
        {{ title }}
      </button>
      <p class="guide" v-if="choice >= 0" aria-live="polite">
        {{ choice === quiz[current][2] ? '答对了。' : '再想一想。' }}{{ quiz[current][3] }}
      </p>
      <div class="row gapTop">
        <button class="text" @click="go(quiz[current][4])">到工作台试一试</button>
        <button
          :disabled="choice !== quiz[current][2]"
          class="primary push"
          @click="
            current = (current + 1) % quiz.length;
            choice = -1;
          "
        >
          {{ current === quiz.length - 1 ? '重新开始' : '下一题' }}
        </button>
      </div>
    </div>
    <div class="grid2" v-else>
      <section v-for="([t, v, k, a], i) in cards" class="surface">
        <h3>{{ t }}</h3>
        <p class="gapTop">{{ v }}</p>
        <button
          class="text gapTop"
          @click="
            s.cat = i === 2 ? 'mb' : i === 3 ? 'ram' : 'gpu';
            s.search = '';
            go(k);
          "
        >
          {{ a }}<ArrowRight />
        </button>
      </section>
    </div>
  </div>
</template>
<style scoped>
.receive {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 16px;
}
.receive label {
  display: flex;
  padding: 16px 0;
  line-height: 1.8;
  cursor: pointer;
  border-bottom: 1px solid var(--line);
}
.receive input {
  flex: none;
}
.receive label:has(:checked) {
  color: var(--accent);
  font-weight: 550;
}
.quiz {
  max-width: 730px;
  margin: 28px auto;
}
.quiz .outline {
  text-align: left;
  padding: 13px 18px;
  justify-content: flex-start;
  white-space: normal;
}
@media (max-width: 850px) {
  .receive {
    grid-template-columns: 1fr;
  }
}
</style>
