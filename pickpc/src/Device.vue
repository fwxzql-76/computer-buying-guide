<script setup>
import { readTextFile } from './input.js';
import { ref, computed } from 'vue';
import { data, s, picks, pairs, parts, desk, api, go, download, note, decode } from './state';
import { names } from './engine';
import { possibleMatches, importReport, sampleReport, comparison } from './device.js';
const props = defineProps({ embedded: Boolean });
const emit = defineEmits(['selected']);
const report = ref(null),
  pending = ref(false),
  text = ref(''),
  error = ref(''),
  upload = ref(),
  chosen = ref({}),
  current = ref(''),
  mode = ref('read');
const types = { ...names, disk: '硬盘' };
const focus = computed(() => desk.builds.find((b) => b.id === current.value));
const expected = computed(() => (focus.value ? decode(focus.value.ids) : parts.value));
const rows = computed(
  () =>
    report.value?.items.map((item) => ({
      ...item,
      candidates: possibleMatches(item, [...picks.value, ...pairs.value]),
    })) || []
);
const capacity = computed(() =>
  rows.value.filter((x) => x.cat === 'ram').reduce((v, x) => v + (x.capacity || 0), 0)
);
const detected = computed(() => new Set(rows.value.map((x) => x.cat)).size);
function show(value) {
  report.value = value;
  chosen.value = {};
  text.value = '';
  error.value = '';
}
async function scan() {
  if (pending.value) return;
  pending.value = true;
  error.value = '';
  try {
    show(await api('device', { consent: true }));
  } catch (e) {
    error.value = e.message;
  } finally {
    pending.value = false;
  }
}
async function loadFile(e) {
  const f = e.target.files?.[0];
  if (!f || pending.value) return;
  error.value = '';
  pending.value = true;
  try {
    if (f.size > 9000000) throw Error('截图限 9 MB。');
    if (f.type.startsWith('image/')) {
      if (!data.value.ocr) throw Error('此环境不支持本机识图，请使用已脱敏的文字。');
      text.value = (await api('ocr', f)).text;
    } else {
      if (f.size > 180000) throw Error('仅支持 180 KB 内的硬件文本。');
      text.value = await readTextFile(f);
    }
    parse();
  } catch (e) {
    error.value = e.message;
  } finally {
    pending.value = false;
    e.target.value = '';
  }
}
function parse() {
  try {
    show(importReport(text.value));
  } catch (e) {
    error.value = e.message;
  }
}
function demo() {
  show({ ...importReport(sampleReport), source: '演示样机' });
}
function erase() {
  report.value = null;
  text.value = '';
  error.value = '';
  chosen.value = {};
  current.value = '';
  mode.value = 'read';
}
function exportInfo() {
  const lines = rows.value.map((x) => types[x.cat] + '  ' + x.name + '  ' + x.spec);
  download([report.value.source, ...lines].join('\n'), '硬件概览.txt');
}
function transfer() {
  const ids = {};
  for (const id of Object.values(chosen.value)) {
    const row = [...picks.value, ...pairs.value].find((x) => x.id === id);
    if (!row) continue;
    if (ids[row.cat]) return note('每类只能选一个型号。多条内存请按总容量选择对应套装。');
    ids[row.cat] = id;
  }
  if (!Object.keys(ids).length) return note('请先核对并选择你实际拥有的型号。');
  if (props.embedded) {
    emit('selected', ids);
    return;
  }
  s.detectedIds = ids;
  go('upgrade');
}
const manual = [
  ['电源', '额定功率与线材接头'],
  ['机箱', '显卡限长、散热器限高与冷排位'],
  ['散热', '具体扣具、塔高与风扇数量'],
];
</script>
<template>
  <div class="machine" :class="{ max: !embedded, page: !embedded }">
    <div v-if="!embedded" class="deviceHeading">
      <h1>我的电脑</h1>
      <button class="outline" @click="go('upgrade')"><Wrench />旧机升级</button>
    </div>
    <p v-if="!report" class="fine deviceNotice">
      自动读取仅限 Windows 本机完整版，须先确认。其他设备可导入图吧报告或手动选配，结果请逐项核对。
    </p>
    <div v-if="!report" class="probe">
      <div class="probeText">
        <div class="pills row" v-if="data.device">
          <button
            :class="{ active: mode === 'read' }"
            :disabled="pending"
            @click="
              mode = 'read';
              error = '';
            "
          >
            检测本机
          </button>
          <button
            :class="{ active: mode === 'import' }"
            :disabled="pending"
            @click="
              mode = 'import';
              error = '';
            "
          >
            导入图吧报告
          </button>
        </div>
        <template v-if="mode === 'read' && data.device">
          <h2>这台电脑里，装了什么？</h2>
          <p>
            确认后，通过 Windows
            读取处理器、显卡及专用显存、主板、内存、硬盘和显示规格。只读一次，无需安装驱动。
          </p>
          <p class="fine">
            不取用户名、序列号或网卡地址。检测结果仅在当前页面展示，离开即清除。不会发送到云端或模型。
          </p>
          <button class="primary" :disabled="pending" @click="scan">
            <ScanLine />{{ pending ? '正在读取本机配置…' : '同意并检测本机' }}
          </button>
        </template>
        <template v-else>
          <h2>从硬件概览开始</h2>
          <p v-if="!data.device">
            当前环境无法直接读取你的电脑。{{
              data.ocr ? '可导入裁剪后的截图、TXT 或粘贴概览文字。' : '请粘贴概览文字或导入 TXT。'
            }}
          </p>
          <p class="fine">
            可用<a href="https://www.tbtool.cn/" target="_blank" rel="noreferrer"
              >图吧工具箱 <ArrowUpRight /></a
            >核对。导入前请裁掉个人信息，只保留硬件名称与型号。{{
              data.ocr ? '截图由当前服务识别，不会提交到第三方。' : '当前服务未安装识图模块。'
            }}
          </p>
          <textarea
            aria-label="硬件报告文本"
            v-model="text"
            :disabled="pending"
            rows="5"
            maxlength="60000"
            placeholder="处理器 Intel Core i5-12400F&#10;显卡 NVIDIA GeForce RTX 3050&#10;主板 华硕 PRIME H610M-K D4"
          ></textarea>
          <input
            hidden
            type="file"
            :accept="data.ocr ? '.png,.jpg,.jpeg,.webp,.txt' : '.txt'"
            ref="upload"
            @change="loadFile"
          />
          <div class="row">
            <button @click="parse" :disabled="pending" class="primary">解析报告</button>
            <button class="outline" @click="upload.click()" :disabled="pending">
              <Upload />{{ pending ? '读取中…' : data.ocr ? '截图或 TXT' : '选择 TXT' }}
            </button>
          </div>
        </template>
        <p class="warning" v-if="error" role="alert">{{ error }}</p>
        <button class="text try" :disabled="pending" @click="demo">先看一台演示样机 <ChevronRight /></button>
      </div>
      <div class="probeImage" :class="{ scanning: pending }" aria-hidden="true">
        <img loading="lazy" src="/studio-768.webp" alt="" /><span>外观示意</span>
      </div>
    </div>
    <template v-else>
      <div class="deviceSummary">
        <div>
          <b>{{ report.source }}</b>　{{ report.system }} <span v-if="report.portable"> · 疑似便携设备</span>
          <h2>
            {{ detected }} 类硬件 <span v-if="capacity"> · {{ capacity }} GB 内存</span>
          </h2>
        </div>
        <div class="row">
          <button class="outline" @click="exportInfo"><Download />保存概览</button
          ><button class="text" @click="erase">清除结果</button>
        </div>
      </div>
      <div class="deviceLayout">
        <section class="surface detected">
          <div class="row">
            <h2>硬件明细</h2>
            <label class="push"
              >对照<select v-model="current">
                <option value="">当前清单</option>
                <option v-for="b in desk.builds" :value="b.id">{{ b.title }}</option>
              </select></label
            >
          </div>
          <p class="fine gapTop">
            候选仅用于人工核对。显卡需确认板卡版本，内存还要核实品牌、代际与条数。显示规格以系统当前输出为准。
          </p>
          <div class="deviceLine" v-for="(v, i) in rows" :key="i">
            <Part :kind="v.cat === 'disk' ? 'hdd' : v.cat" />
            <div>
              <small>{{ types[v.cat] }}</small>
              <h3>{{ v.name }}</h3>
              <p class="fine">{{ v.spec }}</p>
              <p class="fine" v-if="v.cat !== 'disk'">
                {{ comparison(v, expected[v.cat])
                }}<span v-if="expected[v.cat]"> · 清单为 {{ expected[v.cat].title }}</span>
              </p>
              <label v-if="v.candidates.length && !report.portable"
                >确认型号
                <select
                  :aria-label="'确认' + types[v.cat] + (i + 1)"
                  :value="chosen[i] || ''"
                  @change="chosen[i] = $event.target.value"
                >
                  <option value="">暂不带入</option>
                  <option v-for="m in v.candidates" :value="m.id">{{ m.title }}</option>
                </select>
              </label>
            </div>
          </div>
        </section>
        <aside class="surface">
          <h2>动手之前</h2>
          <div class="warning" v-if="report.portable">
            这可能是笔记本或一体设备。请先核对官方维护手册中的内存、硬盘扩展和保修条件，不能套用台式机换件规则。
          </div>
          <template v-else>
            <p class="fine gapTop">
              只带入你确认的型号，原始报告不会写入清单。多条内存请核对总容量和套装，未识别的部件可在下一步补选。
            </p>
            <button
              class="primary full gapTop"
              :disabled="!Object.values(chosen).some(Boolean)"
              @click="transfer"
            >
              用已确认的配件试算升级
            </button>
          </template>
          <div class="rule"></div>
          <h3>还需手动核对</h3>
          <div v-for="[t, v] in manual" class="gapTop">
            <b>{{ t }}</b>
            <p class="fine">{{ v }}</p>
          </div>
          <div class="rule"></div>
          <p class="fine">
            数据来源为{{ report.source }}。{{
              report.source === 'Windows CIM'
                ? '部分驱动可能缺报或重复列出显示设备。'
                : '请与实际设备逐项核对。'
            }}
            Windows 本机检测的专用显存来自
            DXGI。核显共享内存单独处理，无法可靠匹配时留空。导入报告只使用报告本身的内容。
          </p>
        </aside>
      </div>
    </template>
  </div>
</template>
<style scoped>
.deviceHeading {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: center;
  gap: 12px;
  margin-bottom: 16px;
}
.deviceHeading button {
  min-height: 44px;
  min-width: 112px;
  margin: 0;
  white-space: nowrap;
}
.deviceNotice {
  line-height: 1.7;
  margin: 0 0 18px;
}
@media (max-width: 600px) {
  .deviceHeading h1 {
    font-size: var(--t-xl);
  }
  .machine .probeText h2 {
    font-size: var(--t-xl);
    line-height: 1.36;
    margin: 18px 0 12px;
  }
}
@media (max-width: 340px) {
  .deviceHeading button {
    padding-inline: 8px;
    min-width: 100px;
  }
}
.probe,
.deviceLayout {
  display: grid;
  grid-template-columns: 1.1fr 1fr;
  overflow: hidden;
  background: var(--paper);
  border: 1px solid var(--line);
  border-radius: var(--r-lg);
}
.probeText {
  padding: clamp(24px, 4vw, 72px);
  align-self: center;
}
.probeText h2 {
  font-size: var(--t-3xl);
  letter-spacing: -0.035em;
  margin: 28px 0 14px;
}
.probeText p,
.probeText textarea {
  margin: 0 0 20px;
  line-height: 1.85;
}
.probeText a {
  color: var(--accent);
  text-decoration: underline;
  text-underline-offset: 4px;
}
.probeText .try {
  display: flex;
  margin-top: 20px;
}
.probeImage {
  position: relative;
  min-height: 420px;
  background: var(--hero-surface);
  overflow: hidden;
}
.probeImage img {
  position: absolute;
  width: 100%;
  height: 100%;
  object-fit: cover;
  object-position: 55% 50%;
}
.probeImage span {
  position: absolute;
  bottom: 12px;
  left: 20px;
  color: var(--white);
  padding: 4px 8px;
  background: var(--midnight);
  border-radius: var(--r-sm);
  font-size: var(--t-sm);
}
.scanning:after {
  content: '';
  position: absolute;
  left: 7%;
  width: 86%;
  height: 2px;
  top: 50%;
  background: var(--down);
  box-shadow: 0 0 28px 6px var(--shade-strong);
}
@media (prefers-reduced-motion: no-preference) {
  :global(html:not(.still)) .scanning:after {
    animation: scan 1.5s alternate infinite ease-in-out;
  }
}
@keyframes scan {
  from {
    top: 13%;
  }
  to {
    top: 86%;
  }
}
.deviceLayout {
  grid-template-columns: minmax(0, 1.9fr) minmax(250px, 1fr);
  gap: 22px;
  align-items: start;
  background: none;
  border: 0;
  border-radius: 0;
  overflow: visible;
}
.deviceLine {
  display: grid;
  grid-template-columns: 60px minmax(0, 1fr);
  gap: 16px;
  border-top: 1px solid var(--line);
  margin-top: 15px;
  padding-top: 16px;
  overflow-wrap: anywhere;
}
.deviceLine label {
  display: block;
  font-size: var(--t-sm);
  color: var(--mute);
  margin-top: 8px;
}
.detected select {
  max-width: min(100%, 360px);
  color: var(--ink);
  margin-left: 6px;
}
.deviceSummary {
  background: var(--tint);
  padding: 24px;
  border-radius: var(--r-md);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 18px;
  margin-bottom: 20px;
  color: var(--accent);
  flex-wrap: wrap;
}
.deviceSummary h2 {
  font-size: var(--t-xl);
  line-height: 1.5;
  margin-top: 6px;
}
.deviceLayout aside {
  position: sticky;
  top: 88px;
}
@media (max-width: 820px) {
  .probe,
  .deviceLayout {
    grid-template-columns: 100%;
  }
  .probeImage {
    min-height: 210px;
  }
  .probeImage img {
    object-fit: contain;
  }
  .deviceLine {
    grid-template-columns: 42px minmax(0, 1fr);
    gap: 9px;
  }
  .deviceLine .part {
    width: 40px;
  }
  .detected select {
    display: block;
    margin: 4px 0;
    max-width: 100%;
    width: 100%;
  }
  .detected .push {
    max-width: 100%;
    display: block;
  }
  .deviceLayout aside {
    position: static;
  }
}
</style>
