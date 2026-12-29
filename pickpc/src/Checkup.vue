<script setup>
import { computed, ref } from 'vue';
import {
  data,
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
import { names, cats, assess, cost, suggest, money, scenes, clean, frontier, choose } from './engine';
const windowPrint = () => window.print();
const draft = ref(''),
  lines = ref([]),
  askPrice = ref(s.quoted || ''),
  busy = ref(false),
  infile = ref(),
  touched = ref(false);
const candidate = computed(() =>
  Object.fromEntries(lines.value.filter((z) => z.id).map((z) => [byId.value[z.id].cat, byId.value[z.id]]))
);
const duplicate = computed(
  () => lines.value.filter((z) => z.id).length !== Object.keys(candidate.value).length
);
const next = computed(() => choose(frontier(byIdList.value, o), +askPrice.value || o.budget, o.style));
const byIdList = computed(() => Object.values(byId.value).filter((x) => x.verified));
const view = computed(() => (touched.value ? candidate.value : parts.value));
const score = computed(() =>
  assess(
    view.value,
    touched.value
      ? {
          ...o,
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
    +askPrice.value,
    touched.value ? {} : own.value,
    touched.value ? next.value : result.value
  )
);
function parse() {
  const rows = draft.value
    .trim()
    .replace(
      /[,，、|]\s*(?=(?:CPU|GPU|显卡|处理器|内存|主板|固态|电源|硬盘|机箱|显示器|SSD|散热|总价|合计|报价|商家总价)\s*[:：\s])/gi,
      '\n'
    )
    .split(/\r?\n|[；;]+/)
    .filter((t) => t.trim());
  if (!rows.length) return note('先粘贴文字或上传图片。');
  if (rows.length > 50) return note('一次最多核对 50 行。');
  let last = rows.find((t) => /合计|总价|报价|总计/.test(t));
  if (last) {
    let m = last.replaceAll(',', '').match(/\d{3,6}/);
    if (m) askPrice.value = +m[0];
  }
  lines.value = rows
    .filter((t) => !/^(?:商家)?(合计|总价|报价|总计)/.test(t.trim()))
    .map((t) => {
      const options = suggest(t.slice(0, 160), Object.values(byId.value));
      const best = options[0],
        exact = best?.exact && (!options[1]?.exact || options[1].score < best.score);
      return { t, options, id: exact ? best.r.id : '', matched: exact, search: '' };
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
  draft.value = test.map((id) => byId.value[id]?.name || '待核对').join('\n') + '\n商家总价 9999 元';
  parse();
}
function apply(upgrade = false) {
  if (!Object.keys(candidate.value).length || duplicate.value) return note('请先确认型号，每类保留一个。');
  remember();
  manual.value = Object.fromEntries(Object.entries(candidate.value).map(([k, x]) => [k, x.id]));
  s.edit = true;
  s.quoted = +askPrice.value || 0;
  Object.assign(o, {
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
  go('build');
}
async function file(f) {
  if (!f) return;
  busy.value = true;
  try {
    if (f.size > 9000000) throw Error('限 9 MB 以内');
    if (f.name.endsWith('.json')) return importBuild(JSON.parse(await f.text()));
    if (f.type.startsWith('image/')) draft.value = (await api('ocr', f)).text;
    else if (/\.xlsx$/i.test(f.name)) draft.value = (await api('xlsx', f)).text;
    else if (/\.csv$/i.test(f.name)) {
      const rows = (await f.text()).split(/\r?\n/).filter(Boolean);
      if (rows[0].includes('商品编号')) {
        draft.value = rows
          .map((r) => r.match(/(?:cpu|gpu|ram|ssd|mb|case|psu|cooler|monitor|hdd)-[a-z0-9]+/)?.[0])
          .filter((k) => byId.value[k])
          .map((k) => byId.value[k].name)
          .join('\n');
      } else draft.value = rows.join('\n');
    } else draft.value = await f.text();
    if (draft.value.includes('商品编号')) {
      const ids = draft.value
        .split(/\n/)
        .map((r) => r.match(/\b(?:cpu|gpu|ram|ssd|mb|case|psu|cooler|monitor|hdd)-[a-z0-9]+\b/)?.[0])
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
    <div class="grid2 alignStart">
      <div class="surface">
        <div class="row">
          <h2>商家给了什么配置？</h2>
          <button
            class="text push"
            @click="
              draft = 'CPU i5-12400F\n显卡 RTX 5060\n主板 华硕 B550M-K\n电源 750W\n内存 32GB\n总价 7999';
              parse();
            "
          >
            试试模糊报价
          </button>
        </div>
        <div
          class="drop"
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
            @input="
              lines = [];
              touched = true;
            "
            aria-label="商家配置"
          ></textarea>
          <input
            ref="infile"
            hidden
            type="file"
            accept=".png,.jpg,.jpeg,.webp,.txt,.csv,.xlsx,.json"
            @change="file($event.target.files[0])"
          />
          <div class="row">
            <button class="outline" :disabled="busy" @click="infile.click()">
              <Upload />{{ busy ? '本机识别中…' : '上传截图或表格' }}</button
            ><button @click="parse" class="primary push" :disabled="busy"><ScanLine />识别型号</button>
          </div>
        </div>
        <p class="fine">
          支持电脑报价网单品链接。图片仅在本机 OCR。也可导入 TXT、CSV、XLSX 首张表或本站
          JSON。请逐行确认识别结果。
        </p>
        <div class="row spaced">
          <label
            >商家总价<input
              type="number"
              v-model.number="askPrice"
              min="0"
              placeholder="选填，元"
              aria-label="商家总价" /></label
          ><select v-model="o.use" aria-label="用途">
            <option v-for="(t, i) in scenes" :value="i">{{ t }}</option>
          </select>
        </div>
        <div v-if="touched">
          <div class="model" v-for="(l, i) in lines">
            <small>{{ i + 1 }}　{{ l.t }}</small>
            <select
              style="width: 100%; margin-top: 7px"
              v-model="l.id"
              :aria-label="'核对第' + (i + 1) + '行'"
            >
              <option value="">未确认 · 请选型号或忽略</option>
              <option v-for="t in l.options" :value="t.r.id">{{ t.r.name }}　{{ money(t.r.price) }}</option>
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
              l.options.length ? '描述存在歧义，请手动选择' : '未找到明确型号，试试补充品牌与系列'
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
      <div class="surface">
        <small>用途 · {{ scenes[o.use] }}</small>
        <div class="grade">
          <strong>{{
            touched && !Object.keys(view).length ? '待识别' : duplicate ? '待核对' : score.score
          }}</strong><span v-if="!touched || Object.keys(view).length">{{
            score.errors.length
              ? '发现冲突'
              : score.missing.length
                ? '分 · 信息不足，仅供预判'
                : '/ 100 参考分'
          }}</span>
        </div>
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
          <b v-if="askPrice > 0 && score.complete && !duplicate && !lines.some((z) => !z.id)"
            >{{ diff > 0 ? '高出' : '低于' }} {{ money(Math.abs(diff)) }}</b
          >
        </div>
        <p class="fine">
          {{ data.date }}
          电脑报价网未税渠道参考，非最终售价。个人价优先。请另外确认发票、装机、运费和售后，差额不等于利润。
        </p>
        <div class="rule" />
        <h3>评分明细</h3>
        <div class="breakdown" v-for="v in score.rows">
          <div class="row">
            <b>{{ v.label }}</b><span class="push">{{ v.value ?? '待核' }} / {{ v.max }}</span>
          </div>
          <div class="bar"><i :style="{ width: ((v.value || 0) * 100) / v.max + '%' }" /></div>
          <small>{{ v.why }}</small>
        </div>
        <div class="rule"></div>
        <h3>向商家确认</h3>
        <p v-for="q in [...missing, ...score.warnings]" class="fine gapTop">· {{ q }}</p>
        <div v-if="next && askPrice > 0" class="guide">
          相同用途、以报价为预算，备选方案 {{ money(next.cost) }} · {{ next.parts.cpu.code }} /
          {{ next.parts.gpu?.code || '核显' }}。不同配置请比较后再决定。
          <button
            class="text"
            @click="
              remember();
              o.budget = +askPrice;
              own = {};
              locks = {};
              solve();
            "
          >
            查看备选 <ArrowRight />
          </button>
        </div>
        <button class="outline full gapTop" @click="windowPrint">打印 / 存为 PDF</button>
      </div>
    </div>
  </div>
</template>
