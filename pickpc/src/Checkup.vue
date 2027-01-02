<script setup>
import { MAX_BUDGET, BUDGET_LABEL } from './budget.js';
import { ask } from './confirmation';
import InvoiceCheck from './InvoiceCheck.vue';
import { fromColumns, fromDelimited, reconcile } from './reconcile.js';
import { readTextFile, validUnit, sumYuan } from './input.js';
import { inquiry, parseQuote } from './quotes.js';
import { computed, ref } from 'vue';
import {
  data,
  download,
  s,
  desk,
  byId,
  report,
  manual,
  parts,
  amount,
  locks,
  own,
  api,
  o,
  go,
  remember,
  note,
  pick,
  see,
  importBuild,
  performance,
  result,
} from './state';
import { names, initial, assess, suggest, money, scenes, clean, frontier, choose } from './engine';
const windowPrint = () => window.print();
const summary = ref();
function jumpToResult() {
  summary.value?.scrollIntoView({ block: 'start' });
}

const draft = ref(''),
  lines = ref([]),
  askPrice = ref(s.quoted || ''),
  busy = ref(false),
  infile = ref(),
  touched = ref(false),
  fees = ref([]),
  demo = ref(false),
  parsedRun = ref(0);
const bill = computed(() => reconcile(lines.value, fees.value, askPrice.value));
const transferReady = computed(
  () =>
    !demo.value &&
    bill.value.complete &&
    !bill.value.unresolved &&
    !bill.value.delta &&
    !fees.value.length &&
    !duplicate.value &&
    !problem.value &&
    score.value.complete &&
    !score.value.errors.length
);
function updateLine(index, value) {
  lines.value[index].amount = value;
  inquiryText.value = '';
}
function updateFee(index, value) {
  fees.value[index].amount = value;
  inquiryText.value = '';
}
function addFee(discount) {
  const label = discount ? '确认优惠' : '其他费用';
  fees.value.push({ label, discount, raw: '', review: true, amount: '' });
  inquiryText.value = '';
}
async function transfer() {
  if (!transferReady.value) return;
  if (
    !(await ask(
      '将报价带到多店比价',
      '带入明细',
      '将已核对的型号设为工作台清单，把分项金额带到多店比价的第一列。现有个人报价和门店记录不会改变。继续吗？'
    ))
  )
    return;
  s.orderSeed = Object.fromEntries(lines.value.map((x) => [x.id, String(x.amount)]));
  s.priceTab = 2;
  apply(false, 'prices');
}

const candidate = computed(() =>
  Object.fromEntries(lines.value.filter((z) => z.id).map((z) => [byId.value[z.id].cat, byId.value[z.id]]))
);
const duplicate = computed(
  () => lines.value.filter((z) => z.id).length !== Object.keys(candidate.value).length
);
const problem = ref(''),
  inquiryText = ref(''),
  edited = ref(false);
const invalidPrice = computed(
  () => askPrice.value !== '' && (!validUnit(askPrice.value) || +askPrice.value > MAX_BUDGET)
);
const alternative = computed(() => ({
  ...initial,
  use: o.use,
  workload: o.workload,
  secondary: o.secondary,
  res: o.res,
  monitor: touched.value ? !!candidate.value.monitor : o.monitor,
  budget: +askPrice.value || o.budget,
  cuda: o.cuda,
}));
const next = computed(() =>
  invalidPrice.value
    ? null
    : choose(frontier(byIdList.value, alternative.value), alternative.value.budget, alternative.value.style)
);
function openAlternative() {
  if (!next.value) return;
  remember();
  Object.assign(o, alternative.value);
  own.value = {};
  locks.value = {};
  s.quoted = 0;
  s.edit = false;
  s.q = '';
  s.explicitBudget = false;
  go('build');
}
function clearParsed() {
  fees.value = [];
  parsedRun.value++;
  demo.value = false;
  askPrice.value = '';
  problem.value = '';
  edited.value = false;
  lines.value = [];
  touched.value = true;
  inquiryText.value = '';
}
function makeInquiry() {
  const requested = touched.value
    ? lines.value.map((line) => byId.value[line.id]?.name || line.t + '（型号待核对）')
    : Object.values(view.value).map((x) => x.name);
  inquiryText.value = inquiry(requested, [
    ...score.value.errors.map((e) => e.s),
    ...missing.value,
    ...score.value.warnings,
    ...(bill.value.delta
      ? ['请核对分项和总价相差的 ' + money(Math.abs(bill.value.delta)) + '，说明是否含额外服务或优惠。']
      : []),
  ]);
}
async function copyInquiry() {
  try {
    await navigator.clipboard.writeText(inquiryText.value);
    note('已复制，发送前请核对询价单');
  } catch {
    note('可直接选中文字复制，或下载询价单。');
  }
}
const byIdList = computed(() => Object.values(byId.value).filter((x) => x.verified));
const view = computed(() => (touched.value ? candidate.value : parts.value));
const score = computed(() =>
  assess(
    view.value,
    touched.value
      ? {
          ...alternative.value,
          white: false,
          black: false,
          glass: false,
          wifi: false,
          modelGPU: '',
          gpuMemory: 0,
          ddr: 0,
          integrated: false,
          modelCPU: '',
          platform: '',
          gpuBrand: '',
          monitor: !!candidate.value.monitor,
          ram: 16,
          ssd: 0,
          vram: 0,
          fps: 0,
        }
      : o,
    invalidPrice.value ? 0 : +askPrice.value,
    touched.value ? {} : own.value,
    touched.value ? next.value : result.value,
    touched.value
  )
);
const unresolved = computed(() => touched.value && lines.value.some((line) => !line.id));
const incomplete = computed(() => unresolved.value || !score.value.complete);
const grade = computed(() => {
  if (touched.value && !Object.keys(view.value).length) return ['待识别', '请先确认完整型号'];
  if (duplicate.value) return ['待核对', '同类重复，先选定一件'];
  if (score.value.errors.length) return ['需调整', '发现冲突'];
  if (incomplete.value) return [unresolved.value ? '待确认' : '待补全', '暂不可评分'];
  if (touched.value && (bill.value.delta || bill.value.invalid || problem.value || invalidPrice.value))
    return ['待核价', '请核对金额与分项'];
  return [score.value.score, '/ 100 参考分'];
});
function parse() {
  let parsed;
  const manualPrice = edited.value ? askPrice.value : '';
  clearParsed();
  try {
    const text = draft.value;
    const normalized = text.includes('\t') ? fromDelimited(text) : null;
    parsed = parseQuote(normalized || text);
    demo.value = /^(?:演示报价|示例报价)/.test(text.trim());
    fees.value = parsed.fees;
  } catch (e) {
    problem.value = e.message;
    return;
  }
  askPrice.value = parsed.total || manualPrice;
  problem.value = parsed.problem;
  const inventory = Object.values(byId.value);
  lines.value = parsed.items.map((t, i) => {
    const options = suggest(t.slice(0, 240), inventory);
    const best = options[0],
      exact = best?.exact && (!options[1]?.exact || options[1].score < best.score);
    return { t, ...parsed.amounts[i], options, id: exact ? best.r.id : '', matched: exact, search: '' };
  });
  touched.value = true;
}
function searchAgain(line) {
  line.options = suggest(line.search, Object.values(byId.value));
  if (!line.options.length && line.search.trim())
    line.options = Object.values(byId.value)
      .filter((v) => v.key.includes(clean(line.search)))
      .slice(0, 10)
      .map((r) => ({ r }));
  line.id = '';
  line.matched = false;
  inquiryText.value = '';
}
function sample() {
  const test = [
    'cpu-e80278f716',
    ...[
      'B650M-K',
      '5060-8G-A',
      'DDR5 32G(16G*2) 6000 C28 套装 白',
      '金士顿NV3 1T NVME',
      '钢影 GT 650 额定650W盒',
      'TL-AX 120 R SE（单塔四热管 无光 双平台',
      'A21白色',
    ].map((n) => byIdList.value.find((x) => x.name.includes(n))?.id),
  ];
  const chosen = test.map((id) => byId.value[id]);
  if (chosen.some((x) => !x?.channel)) return note('当前批次的示例件已缺货，请导入新的清单。');
  draft.value = [
    '演示报价 · ' + data.value.date + ' 未税渠道参考，仅供练习',
    ...chosen.map((x) => x.name + ' 行金额 ' + x.channel + ' 元'),
    '商家总价 ' + sumYuan(chosen.map((x) => x.channel)) + ' 元',
  ].join('\n');
  parse();
}
function apply(upgrade = false, destination = 'build') {
  if (invalidPrice.value) return note('请先核对商家总价。');
  if (!Object.keys(candidate.value).length || duplicate.value) return note('请先确认型号，每类保留一个。');
  remember();
  manual.value = Object.fromEntries(Object.entries(candidate.value).map(([k, x]) => [k, x.id]));
  s.edit = true;
  s.quoted =
    demo.value || bill.value.delta || bill.value.invalid || problem.value || bill.value.unresolved
      ? 0
      : +askPrice.value || 0;
  Object.assign(o, {
    ...alternative.value,
    monitor: !!candidate.value.monitor,
    modelGPU: '',
    gpuMemory: 0,
    ddr: 0,
    integrated: false,
    modelCPU: '',
    platform: '',
    gpuBrand: '',
    wifi: false,
    glass: false,
    black: false,
    white: false,
    vram: 0,
    fps: 0,
    ram: 16,
    ssd: 500,
  });
  locks.value = upgrade ? { ...manual.value } : {};
  own.value = upgrade ? { ...manual.value } : {};
  if (upgrade) s.quoted = 0;
  go(destination);
}
async function file(f) {
  if (!f || busy.value) return;
  clearParsed();
  draft.value = '';
  busy.value = true;
  try {
    if (f.size > 9000000) throw Error('限 9 MB 以内');
    if (f.name.endsWith('.json')) return importBuild(JSON.parse(await f.text()));
    if (f.type.startsWith('image/')) {
      if (!data.value.ocr) throw Error('当前环境未安装识图依赖，请用文字或表格。');
      draft.value = (await api('ocr', f)).text;
    } else if (/\.xlsx$/i.test(f.name)) {
      const result = await api('xlsx', f);
      draft.value = fromColumns(result.table) || result.text;
    } else if (/\.(?:csv|tsv)$/i.test(f.name)) {
      const text = await readTextFile(f);
      draft.value = fromDelimited(text) || text;
    } else draft.value = await readTextFile(f);
    if (draft.value.includes('商品编号')) {
      const ids = draft.value
        .split(/\n/)
        .map((r) => r.match(/\b(?:cpu|gpu|ram|ssd|mb|case|psu|cooler|monitor|hdd)-[a-z0-9]+(?:-x2)?\b/)?.[0])
        .filter((k) => byId.value[k]);
      if (ids.length) draft.value = ids.map((k) => byId.value[k].name).join('\n');
    }
    parse();
  } catch (e) {
    note(e.message || '无法识别，请使用清晰图片或纯文本。');
  } finally {
    busy.value = false;
    if (infile.value) infile.value.value = '';
  }
}
const diff = computed(() => +askPrice.value - score.value.amount);
const missing = computed(() =>
  score.value.missing.map(
    (k) =>
      ({
        电源: '请补充准确型号、额定瓦数、供电线数量。',
        内存: '请确认桌面内存代际、单条容量和总条数。',
        显卡: '请提供品牌、完整后缀、显存和质保信息。',
        主板: '请注明 D4 / D5 版本、板型和 BIOS。',
        固态硬盘: '请补充完整系列、容量及接口。',
      })[k] || '请补全' + k + '的具体型号并核实规格。'
  )
);
</script>
<template>
  <div class="max page">
    <div class="pagehead row">
      <div>
        <h1>配置体检</h1>
        <p>看懂一份报价单，找出没写清的型号和容易花冤枉钱的地方。</p>
      </div>
      <button @click="sample" class="soft push"><ClipboardList />试一份完整报价</button>
    </div>
    <div class="grid2 alignStart checkGrid">
      <div class="surface">
        <div class="row">
          <h2>商家给了什么配置？</h2>
          <button
            class="text push"
            @click="
              draft =
                '演示报价 · 型号不全的虚构样例\nCPU i5-12400F\n显卡 RTX 5060\n主板 华硕 B550M-K\n电源 750W\n内存 32GB\n总价 7999';
              parse();
            "
          >
            试试模糊报价
          </button>
        </div>
        <div
          class="drop"
          :class="{ scanning: busy }"
          :aria-busy="busy"
          @dragover.prevent
          @drop.prevent="file($event.dataTransfer.files[0])"
          @paste="
            (e) => {
              if (e.clipboardData.files[0]) file(e.clipboardData.files[0]);
            }
          "
        >
          <textarea
            rows="7"
            placeholder="每行一件，例如&#10;处理器 i5-12400F&#10;主板 华硕 B760M-K D4&#10;显卡 RTX 5060 8G&#10;也可粘贴截图"
            v-model="draft"
            maxlength="5500"
            @input="clearParsed"
            :disabled="busy"
            aria-label="商家配置"
          ></textarea>
          <input
            ref="infile"
            hidden
            type="file"
            :accept="(data.ocr ? '.png,.jpg,.jpeg,.webp,' : '') + '.txt,.csv,.tsv,.xlsx,.json'"
            @change="file($event.target.files[0])"
          />
          <div class="row">
            <button class="outline" :disabled="busy" @click="infile.click()">
              <Upload />{{ busy ? '本机识别中…' : '上传截图或表格' }}</button
            ><button @click="parse" class="primary push" :disabled="busy"><ScanLine />识别型号</button>
          </div>
        </div>
        <p class="fine">
          支持电脑报价网单品链接。{{
            data.ocr ? '截图仅在当前服务识别。' : '未安装识图依赖，可直接粘贴文字。'
          }}也可导入 TXT、CSV、TSV、XLSX 首张表或本站 JSON。分项可写「单价 599 元」或用型号和金额两列。
        </p>
        <div class="row spaced">
          <label
            >商家总价<input
              type="number"
              v-model.number="askPrice"
              min="0"
              placeholder="选填，元"
              aria-label="商家总价"
              :disabled="busy"
              @input="
                edited = true;
                problem = '';
                inquiryText = '';
              "
              :aria-invalid="invalidPrice"
              :max="MAX_BUDGET"
              step="0.01" /></label
          ><select v-model="o.use" aria-label="用途">
            <option v-for="(t, i) in scenes" :value="i">{{ t }}</option>
          </select>
        </div>
        <p v-if="problem || invalidPrice" class="warning" role="alert">
          {{ invalidPrice ? '请填写大于 0 且不超过 ' + BUDGET_LABEL + ' 元的总价，或留空。' : problem }}
        </p>
        <p class="fine gapTop" v-else-if="touched && lines.length">
          {{ lines.filter((l) => l.id).length }} / {{ lines.length }} 行已确认 · 请核对识别的总价与型号
        </p>
        <div v-if="touched">
          <button v-if="lines.length" class="toSummary soft full" @click="jumpToResult">
            查看体检与金额核对 <ChevronDown />
          </button>
          <div class="model priceModel" v-for="(l, i) in lines">
            <div class="matchRow">
              <small>{{ i + 1 }}　{{ l.raw || l.t }}</small>
              <span :class="{ hold: !l.id }">{{ !l.id ? '待确认' : l.matched ? '已匹配' : '已手选' }}</span>
            </div>
            <select
              style="width: 100%; margin-top: 7px"
              v-model="l.id"
              @change="
                l.matched = false;
                inquiryText = '';
              "
              :aria-label="'核对第' + (i + 1) + '行'"
            >
              <option value="">未确认 · 请选型号或忽略</option>
              <option v-for="t in l.options" :value="t.r.id">
                {{ t.r.name }}　{{
                  t.r.price ? money(t.r.price) + (t.r.custom ? ' 个人价' : '') : t.r.ask || '待询'
                }}
              </option>
            </select>
            <div class="row" v-if="!l.id">
              <input
                v-model="l.search"
                class="grow"
                @keyup.enter="searchAgain(l)"
                placeholder="重新输入型号查找"
              /><button class="text" @click="searchAgain(l)">再查</button>
            </div>
            <span class="fine" v-if="!l.id">{{
              l.options[0]?.conflict
                ? '商品编号与型号未能相互印证，请检查原图并手选。'
                : l.options.length
                  ? '描述存在歧义，请手动选择'
                  : '未找到明确型号，试试补充品牌与系列'
            }}</span>
          </div>
          <div class="warning" v-if="duplicate">
            同一类配件选了多行，请只保留一项，内存请使用实际总容量的套装。
          </div>
          <div class="row gapTop">
            <button class="primary" :disabled="duplicate || !Object.keys(candidate).length" @click="apply()">
              带到工作台修正</button
            ><button class="outline" @click="apply(true)">作为已有配件</button>
          </div>
        </div>
        <div v-else>
          <div class="rule"></div>
          <h3>正在检查工作台清单</h3>
          <button v-for="x in parts" class="rankrow row full" @click="see(x)">
            <small>{{ names[x.cat] }}</small><span class="grow left">{{ x.title }}</span
            ><b>{{ own[x.cat] ? '已有' : money(x.price) }}</b>
          </button>
        </div>
      </div>
      <div class="surface" ref="summary">
        <div class="guide sampleFlag" v-if="demo">演示清单 · 仅供练习。示例金额不代表商家成交价。</div>
        <small>用途 · {{ scenes[o.use] }}</small>
        <div class="grade" aria-live="polite">
          <strong>{{ grade[0] }}</strong><span>{{ grade[1] }}</span>
        </div>
        <p v-if="incomplete && score.missing.length" class="fine">
          待补全或复核：{{ score.missing.join('、') }}。确认型号后再判断供电、显示输出与尺寸。
        </p>
        <div class="warning" v-if="score.errors.length || duplicate">
          <b>先处理以下问题</b>
          <p v-for="x in score.errors">{{ x.s }}</p>
          <p v-if="duplicate">同类配件重复，暂按最后一项显示。</p>
        </div>
        <div class="guide" v-if="touched && lines.some((l) => !l.id)">
          还有 {{ lines.filter((l) => !l.id).length }} 行未确认，未计入总价。请排除重复或无关信息后再作判断。
        </div>
        <div class="costbar">
          <div>
            <small>已识别采购小计</small><strong>{{ money(score.amount) }}</strong>
          </div>
          <b v-if="askPrice > 0 && !invalidPrice && score.complete && !duplicate && !lines.some((z) => !z.id)"
            >{{ diff === 0 ? '与参考价相差' : diff > 0 ? '比参考价高' : '比参考价低' }}
            {{ money(Math.abs(diff)) }}</b
          >
        </div>
        <p class="fine">
          {{ data.date }}
          电脑报价网未税渠道参考，非最终售价。个人价优先。请另外确认发票、装机、运费和售后，差额不等于利润。
        </p>
        <InvoiceCheck
          v-if="touched && lines.length"
          :key="parsedRun"
          :lines="lines"
          :fees="fees"
          :total="askPrice"
          :summary="bill"
          :duplicate="duplicate"
          :demo="demo"
          :can-transfer="transferReady"
          @price="updateLine"
          @edit-fee="updateFee"
          @add-fee="addFee"
          @transfer="transfer"
        />
        <div class="rule" />
        <template v-if="!incomplete && !duplicate && grade[0] !== '待核价'"
          ><h3>评分明细</h3>
          <div class="breakdown" v-for="v in score.rows">
            <div class="row">
              <b>{{ v.label }}</b><span class="push">{{ v.value ?? '待核' }} / {{ v.max }}</span>
            </div>
            <div class="bar"><i :style="{ width: ((v.value || 0) * 100) / v.max + '%' }" /></div>
            <small>{{ v.why }}</small>
          </div>
          <div class="rule"></div>
        </template>
        <h3>向商家确认</h3>
        <p v-for="q in [...missing, ...score.warnings]" class="fine gapTop">· {{ q }}</p>
        <div v-if="next && askPrice > 0" class="guide">
          相同用途、以报价为预算，备选方案 {{ money(next.cost) }} · {{ next.parts.cpu.code }} /
          {{ next.parts.gpu?.code || '核显' }}。不同配置请比较后再决定。
          <button class="text" @click="openAlternative">查看备选 <ArrowRight /></button>
        </div>
        <button v-if="lines.length || Object.keys(view).length" class="soft full gapTop" @click="makeInquiry">
          <ClipboardList />生成商家询价单
        </button>
        <div v-if="inquiryText" class="gapTop">
          <textarea
            rows="9"
            style="width: 100%"
            aria-label="发送前核对询价单"
            v-model="inquiryText"
          ></textarea>
          <div class="row">
            <button @click="copyInquiry" class="outline"><Copy />复制文字</button
            ><button class="text push" @click="download(inquiryText, '装机雷达询价单.txt')">
              下载询价单
            </button>
          </div>
        </div>
        <button class="outline full gapTop" @click="windowPrint">打印 / 存为 PDF</button>
      </div>
    </div>
  </div>
</template>
<style scoped>
.checkGrid .surface {
  min-width: 0;
}
.checkGrid .toSummary {
  display: none;
}
.checkGrid .priceModel {
  padding: 14px 0;
}
.matchRow {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 9px;
}
.matchRow small {
  line-height: 1.55;
  overflow-wrap: anywhere;
}
.matchRow span {
  padding: 3px 8px;
  font-size: var(--t-sm);
  color: var(--accent);
  background: var(--tint);
  font-weight: 600;
  border-radius: var(--r-sm);
  flex: none;
}
.matchRow span.hold {
  color: var(--warn);
  background: var(--sand);
}
.checkGrid .sampleFlag {
  margin: 0 0 17px;
  font-size: var(--t-base);
}
.checkGrid .priceModel select {
  max-width: 100%;
  text-overflow: ellipsis;
}
@media (max-width: 880px) {
  .checkGrid .toSummary {
    display: flex;
    min-height: 43px;
    margin: 8px 0;
  }
}
</style>
