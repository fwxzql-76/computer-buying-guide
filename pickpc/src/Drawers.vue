<script setup>
import { flagship } from './state';

import { ask as confirmAction } from './confirmation';
import { priceContext } from './market.js';
import { referenceRows } from './evidence.js';
import ReferenceQuote from './ReferenceQuote.vue';
import crosscheck from '../data/crosscheck.json';
import { validUnit } from './input.js';
import { planQuestion, clarification, evaluate } from './agent.js';
import { support } from './support.js';
import { describeNeeds } from './needs.js';
import { computed, ref, watch, onMounted, nextTick, markRaw } from 'vue';
import {
  desk,
  s,
  data,
  api,
  parts,
  manual,
  amount,
  o,
  byId,
  allBrands,
  picks,
  pairs,
  history,
  fillHistory,
  detail as x,
  manualPick,
  see,
  favorite,
  compareAdd,
  saveBuild,
  note,
  go,
  exportParts,
  catalog,
  saveLocalPrice,
  report,
  own,
  start,
  remember,
  setAuto,
  setIds,
  locks,
  performance,
} from './state';
import {
  names,
  cats,
  money,
  matchQuery,
  clean,
  rawURL,
  round,
  trend,
  forecast,
  resolutions,
  conflicts,
  psNeed,
  gpuSource,
  cpuSource,
  scenes,
  parseWish,
  cost,
  benefit,
  frontier,
  choose,
} from './engine';
const context = computed(() =>
  x.value?.jump ? priceContext(x.value, catalog.value, x.value.dated?.day) : null
);
const titles = {
  save: '保存配置方案',
  export: '导出清单',
  pick: '更换配件',
  search: '搜索硬件',
  detail: '配件详情',
  compare: '并排对比',
  source: '报价与选配依据',
  assistant: '装机顾问',
};
const editing = ref(''),
  target = ref(''),
  localOnly = ref(true),
  compatibleOnly = ref(true),
  showNum = ref(35),
  secondary = ref(''),
  query = ref(''),
  busy = ref(false),
  panel = ref(),
  field = ref(),
  top = ref(),
  chatbox = ref(),
  err = ref('');
const close = () => {
  if (s.panel === 'detail' && s.prev === 'pick') s.panel = 'pick';
  else s.panel = '';
  s.prev = '';
};
const compared = computed(() => s.compare.map((id) => byId.value[id]).filter(Boolean));
const candidates = computed(() =>
  (s.panel === 'pick' && s.cat === 'ram'
    ? [...catalog.value, ...pairs.value]
    : [...catalog.value, flagship.value]
  )
    .filter(
      (v) =>
        s.panel === 'search' ||
        (v.cat === s.cat &&
          (v.price || v.specOnly) &&
          (!localOnly.value || v.verified) &&
          (!compatibleOnly.value || !parts.value.cpu || !conflictText(v)) &&
          (!s.filter || v.brand === s.filter))
    )
    .filter((v) => matchQuery(v, s.search))
    .sort((a, b) => +b.verified - +a.verified || +!a.price - +!b.price || a.price - b.price)
);
const filters = computed(() => [
  ...new Set(
    catalog.value
      .filter(
        (v) =>
          v.cat === s.cat &&
          v.brand &&
          !/未标品牌|二手|充新|冲新/.test(v.brand) &&
          !(s.cat === 'ram' && /^(Intel|AMD)$/i.test(v.brand))
      )
      .map((v) => v.brand)
  ),
]);
const conflictText = (v) =>
  conflicts({ ...parts.value, [v.cat]: v }, o)
    .errors.filter((r) => r.keys.includes(v.cat))
    .map((t) => t.s)
    .join(' ');
const previous = (v) => cost({ ...parts.value, [v.cat]: v }, own.value) - amount.value;
const limited = (k) =>
  (history[k] || []).filter((v) => Date.parse(data.value.date) - Date.parse(v[0]) < s.chartDays * 86400000);
const external = computed(() => (x.value ? referenceRows(x.value, crosscheck.rows) : []));
const points = computed(() => (x.value ? limited(x.value.id) : []));
const prices = computed(() => trend(points.value));
const fc = computed(() => forecast(points.value));
const same = computed(() =>
  (s.panel === 'pick' && s.cat === 'ram' ? [...catalog.value, ...pairs.value] : catalog.value)
    .filter((v) => v.cat === x.value?.cat && v.id !== x.value?.id && history[v.id]?.length >= 2)
    .sort((a, b) => Math.abs(a.price - x.value.price) - Math.abs(b.price - x.value.price))
);
const spec = (v) => {
  const fields = {
    原始规格: v.spec,
    规则依据: v.evidence,
    性能依据: v.proxy ? '采用 ' + v.proxy + ' 同档规则，非该型号实测' : '',
    'M.2 插槽': v.m2 && v.m2 + ' 个',
    内存插槽: v.dimm && v.dimm + ' 个 · 至多 ' + v.maxRam + ' GB',
    'PCIe 参考': v.pcie && v.pcie + '.0（以实际平台为准）',
    刷新率: v.hz && v.hz + ' Hz',
    顶置冷排: v.top?.join(' / ') && v.top.join(' / ') + ' mm',
    水冷排: v.radiator && v.radiator + ' mm',
    预装风扇: v.fans && v.fans + ' 把 · 请核对版本',
    品牌: v.brand,
    显卡芯片: v.chip,
    平台插槽: v.socket,
    内存代际: v.ddr && 'DDR' + v.ddr,
    内存容量: v.capacity && v.capacity + ' GB',
    存储空间: v.gb && v.gb + ' GB',
    显存: v.vram && v.vram + ' GB',
    核显: v.igpu === undefined ? '' : v.igpu ? '有' : '无',
    无线: v.wifi === undefined ? '' : v.wifi ? '有' : '未标配',
    主板规格: v.size,
    显卡长度: v.length && v.length + ' mm',
    显卡限长: v.limit && v.limit + ' mm',
    供电口: v.pins,
    [v.cat === 'case' ? '散热器限高' : '散热器高度']: v.height && v.height + ' mm',
    散热器扣具: v.sockets?.join(' / '),
    标称内存净空: v.ramClearance && v.ramClearance + ' mm',
    电源限长: v.psuLimit && v.psuLimit + ' mm',
    功耗预留: v.watts && v.watts + ' W',
    '电源下限 / 额定': v.power && v.power + ' W',
    '测试均帧 · 2K': v.fps?.[1] && v.fps[1] + ' FPS',
    '测试均帧 · 4K': v.fps?.[2] && v.fps[2] + ' FPS',
    处理器游戏参考: v.game && v.game + (v.benchCPU ? '% · 测试' : ' · 分档'),
    多线程参考: v.multi && v.multi + (v.benchCPU ? '% · 测试' : ' · 分档'),
  };
  return Object.entries(fields).filter(([k, val]) => val);
};
function alertPrice() {
  if (target.value === '' || target.value === null) {
    delete desk.alerts[x.value.id];
    return note('已取消提醒');
  }
  if (!validUnit(target.value)) return note('请输入小于 100 万元的正数，最多两位小数');
  desk.alerts[x.value.id] = +target.value;
  note('目标已保存，下次同步后在我的清单查看');
}
async function loadPanel() {
  if (s.panel === 'detail' && x.value) {
    editing.value = desk.custom[x.value.id] || '';
    target.value = desk.alerts[x.value.id] || '';
    secondary.value = '';
  }
  if (s.panel === 'pick') compatibleOnly.value = !!parts.value.cpu;
  if (s.panel === 'pick' && s.cat === 'hdd') localOnly.value = false;
  showNum.value = 35;
  await nextTick();
  if (top.value) top.value.scrollTop = 0;
  field.value?.focus();
}
watch(() => [s.panel, s.selected], loadPanel);
const side = computed(() => ['assistant', 'pick', 'search'].includes(s.panel));
function syncPanel() {
  const el = panel.value;
  if (!el) return;
  if (el.open) el.close();
  if (side.value) el.show();
  else el.showModal();
}
watch(side, syncPanel, { flush: 'post' });

const previewAnswer = ref(null);
function propose(m) {
  if (m.stamp !== signature()) return note('清单或报价已变，请重新询问');
  if (!m.replaceId && !m.changes) return;
  let next;
  if (m.replaceId) {
    const r = byId.value[m.replaceId];
    if (!r) return;
    next = { ...parts.value, [r.cat]: r };
  } else {
    const prefs = { ...o, ...m.changes };
    next = choose(
      frontier(
        prefs.ram > 32 || locks.value.ram?.endsWith('-x2') ? [...picks.value, ...pairs.value] : picks.value,
        prefs,
        locks.value,
        own.value
      ),
      prefs.budget,
      prefs.style
    )?.parts;
  }
  if (!next) return note('当前条件没有可预览的组合');
  if (s.page !== 'build') {
    go('build');
    s.panel = 'assistant';
  }
  previewAnswer.value = m;
  s.previewIds = setIds(next);
}
function comparePreview() {
  return [...new Set([...Object.keys(parts.value), ...Object.keys(s.previewIds || {})])].filter(
    (k) => parts.value[k]?.id !== s.previewIds?.[k]
  );
}
onMounted(() => {
  syncPanel();
  loadPanel();
});
const quick = ['为什么这样配？', '多花 2000 元值吗？', '电源够用吗？', '显卡现在贵吗？', '帮我改成 32G 内存'];
const examples = [
  '帮我配一台 8000 元的游戏电脑',
  '预算 9000 元 2K 玩黑神话，仅主机，再加 2000 值吗？',
  '显卡换成 N 卡 16G，看看价格走势',
];
const pending = ref('');
function resetChat() {
  s.previewIds = null;
  pending.value = '';
  s.chat = [];
  query.value = '';
}
function signature() {
  return JSON.stringify([data.value.updated, o, setIds(parts.value), amount.value, locks.value, own.value]);
}
function unknownProduct(q) {
  const core = q.match(/(?:rtx|gtx|rx|i[3579]|r[3579])[\s-]*\d{4,5}(?:\s*ti|xt|x3d|kf|[xkf])?/gi) || [];
  return core.find((id) => !catalog.value.some((x) => x.key.includes(clean(id))));
}
function local(q) {
  const unknown = unknownProduct(q);
  if (unknown)
    return {
      text: '库中无法核实 ' + unknown + '，不提供这个型号的报价或性能。试着输入完整后缀再查。',
      url: 'parts',
      fixed: true,
    };
  const c = parts.value,
    g = c.gpu,
    a = c.cpu,
    t = trend(history[g?.id] || []);
  const value = parseWish(q);
  if (value.unsupported) return { text: value.unsupported, fixed: true };
  if (/换成|改成|帮我配|改为|重配|预算是/.test(q) && Object.keys(value).length)
    return {
      text: '可以按以下要求重新计算。锁定的配件将保留。' + describeNeeds(value).join('、'),
      changes: value,
    };
  if (!a) return { text: '先选一份配置，再具体分析。你可以说“帮我配 8000 元的游戏电脑”。', url: 'auto' };
  if (/加预算|多花|削减|降预算|降低预算|节省预算/.test(q))
    return { text: '你想调整多少元？比如「再添两千」或「少花 500 元」。', url: 'sim' };
  if (!a.verified || report.value.errors.length || report.value.missing.length)
    return {
      text:
        '先处理清单中的未核实项。' +
        report.value.errors.map((x) => x.s).join('') +
        ' ' +
        report.value.missing.join('、'),
      url: 'check',
      fixed: true,
    };
  if (/升级旧机|已有|旧电脑/.test(q))
    return {
      text: '在工作台把打算保留的部件标为已有。系统会锁定并扣除它的购置费。重新生成后，比较新旧平台的成本。',
      url: 'build',
    };
  if (/剪辑|剪视频|达芬奇|渲染|PR\b|premiere/i.test(q))
    return {
      text:
        '当前是 ' +
        a.code +
        '、' +
        (c.ram?.capacity || 0) +
        ' GB 内存、' +
        (g?.code || '核显') +
        '。' +
        (c.ram?.capacity < 32 ? '先评估 32 GB 内存，再考虑升级显卡。' : '内存达到 32 GB 建议起点。') +
        ' ' +
        (g?.vram ? '显存 ' + g.vram + ' GB。' : '复杂特效需评估独显。') +
        '请核对素材编码、软件的硬件加速支持与缓存盘空间。没有该软件实测，不能承诺导出速度。',
      url: 'auto',
    };
  if (/内存|多开|容量/.test(q))
    return {
      text:
        '选用 ' +
        c.ram?.capacity +
        ' GB DDR' +
        c.ram?.ddr +
        '。' +
        (c.ram?.kit ? '这款标注为套装。' : '请核实总条数和通道。') +
        '建议先看工作时内存占用峰值。DDR4 和 DDR5 不能混插。',
      url: 'build',
    };
  if (/游戏|帧率|跑分|电竞|黑神话|fps/i.test(q)) {
    return {
      text:
        g && performance.value.fps
          ? g.code +
            ' 在 ' +
            resolutions[o.res] +
            ' Ultra ' +
            (o.rt ? '光追' : '光栅') +
            '综合基准为 ' +
            performance.value.fps +
            ' FPS。数据取自 Tom’s Hardware 的同核心测试，不能换算成单个游戏的实测结果。'
          : '此配置缺少该画质的独显测试依据。',
      url: 'rank',
    };
  }
  if (/模型|本地AI|显存|cuda/i.test(q)) {
    return {
      text:
        (g?.vram ? '当前 ' + g.code + '，显存 ' + g.vram + ' GB。' : '缺少独显显存数据。') +
        '仅权重的理论占用约等于参数量乘量化位数再除以 8。还要给上下文与运行框架预留空间。' +
        (g?.chip?.startsWith('RX') ? '此卡不能直接使用 CUDA，先核对后端支持。' : ''),
      url: 'auto',
    };
  }
  if (/电源|供电|功耗/.test(q))
    return {
      text:
        '按当前处理器及显卡预留，建议至少 ' +
        psNeed(a, g) +
        ' W，已选 ' +
        (c.psu?.power ? c.psu.power + ' W' : '电源待确认') +
        '。' +
        (g?.pins ? '显卡供电要求为 ' + g.pins + '，还要核实线材。' : '') +
        report.value.errors.map((x) => x.s).join(''),
      url: 'build',
    };
  if (/贵|跌|价格|降价|买入/.test(q))
    return {
      text:
        g && t
          ? g.code +
            ' 在 ' +
            t.cur +
            ' 元附近，所存渠道记录中位数 ' +
            money(t.mid) +
            '，低点 ' +
            money(t.low) +
            '。' +
            t.advice +
            '。历史不能保证将来的价格。'
          : '没有可对照的显卡报价记录。',
      url: 'market',
    };
  if (/冲突|不兼容|体检|问题/.test(q))
    return {
      text:
        report.value.errors.map((e) => e.s).join('') ||
        '需要进一步核对的项目有 ' + [...report.value.missing, ...report.value.warnings].join('、'),
      url: 'check',
    };
  if (/为什么|解释(?:一下)?方案|方案优势|点评|推荐|用途/.test(q))
    return {
      text:
        '当前按' +
        scenes[o.use] +
        '比较。' +
        a.code +
        ' 搭配 ' +
        (g?.code || '核显') +
        '，内存 ' +
        (c.ram?.capacity || '待核') +
        ' GB。' +
        [
          '优先看同画质下的显卡基准，再权衡处理器和内存。',
          '日常工作优先保证内存与基础性能，核显可以减少采购成本。',
          '看重多线程吞吐和 GPU 加速，并核对编码支持。',
          '优先考虑显存容量，建议另查模型量化与 CUDA 要求。',
        ][o.use] +
        ' ' +
        (performance.value.fps ? '显卡综合参考 ' + performance.value.fps + ' FPS，非整机保证。' : ''),
      url: 'auto',
    };
  return { text: '规则模式无法核实这个问题。可查询硬件库，或在上方切换到本机模型。', url: 'parts' };
}
async function ask(v) {
  if (busy.value || !v?.trim()) return;
  const plain = v.trim();
  // If user pivots to a brand-new standalone question while a clarification is pending,
  // don't trap them in the old clarification loop.
  if (pending.value) {
    const solo = planQuestion(plain);
    const isShortFollowup =
      /^(?:[124]k|1080p?|含显示器|已有显示器|不要显示器|仅主机|按当前预算|预算\s*\d+|游戏娱乐|学习办公|剪辑创作|本地\s*ai)/i.test(
        plain
      ) || plain.length <= 8;
    const isStandaloneQuery =
      !isShortFollowup &&
      ((solo.calls.some((c) => c !== 'solve_build') && !solo.build) ||
        /功耗|电源|供电|兼容|体检|贵吗|涨价|跌|走势|为什么|怎么选|评价|够用吗/.test(plain));
    if (isStandaloneQuery) pending.value = '';
  }
  const q = (pending.value ? pending.value + '，' : '') + plain;
  if (q.length > 300) return note('这段需求超过 300 字，请点重新提问后简化。');
  const stamp = signature();
  const mode = s.aiMode;
  let plan = planQuestion(q),
    result = null,
    extra = null;
  const backup = local(q);
  let via = mode === 'demo' ? '离线演练 · 按当前数据实算' : '基于本地报价与规则实时核算';
  const needsModel =
    !plan.recognized &&
    !plan.problem &&
    !backup.fixed &&
    backup.url === 'parts' &&
    ['cloud', 'local'].includes(mode);
  if (
    needsModel &&
    mode === 'cloud' &&
    !(await confirmAction(
      '发送到云端顾问',
      '确认发送',
      '仅发送以下问题给 ' +
        data.value.ai.host +
        '，不附带配置与检测记录。可能产生费用。\n\n' +
        q +
        '\n\n确认本次请求？'
    ))
  )
    return;
  query.value = '';
  busy.value = true;
  s.chat.push({ me: true, text: plain });
  await scroll();
  try {
    if (needsModel) {
      try {
        const answer = await api('ask', { mode, question: q, consent: mode === 'cloud' });
        plan = planQuestion(q, answer);
        extra = answer;
        via =
          (mode === 'cloud' ? answer.model : '本机 Qwen3-4B') +
          ' · ' +
          (answer.cached ? '已用缓存' : answer.tokens + ' tokens') +
          ' · ' +
          (answer.estimated ? '预留 ' : '') +
          '¥' +
          (answer.cost || 0).toFixed(6);
      } catch (e) {
        via = e.message + ' · 已用离线规则';
      } finally {
        try {
          data.value = markRaw({ ...data.value, ai: (await api('data')).ai });
        } catch {}
      }
    }
    const follow = clarification(plan, { q, hasBuild: !!parts.value.cpu });
    if (follow) {
      pending.value = q;
      result = { ...follow, choices: describeNeeds(plan.changes), steps: [] };
    } else {
      pending.value = '';
      const noMatch = unknownProduct(q);
      if (plan.problem) result = { text: plan.problem, steps: [] };
      else if (noMatch || !plan.calls?.length) result = backup;
      else
        result = evaluate(plan, {
          items: [...picks.value, ...pairs.value],
          o,
          locks: locks.value,
          own: own.value,
          parts: parts.value,
          history,
        });
      if (!result.text) result = backup;
      // Avoid showing misleading "试装对比 / 确认修改" buttons when proposed changes keep exact same build
      if (result.changes && !result.replaceId) {
        const prefs = { ...o, ...result.changes };
        const simNext = choose(
          frontier(
            prefs.ram > 32 || locks.value.ram?.endsWith('-x2')
              ? [...picks.value, ...pairs.value]
              : picks.value,
            prefs,
            locks.value,
            own.value
          ),
          prefs.budget,
          prefs.style
        )?.parts;
        const changesPreferences = Object.entries(result.changes).some(([k, v]) => o[k] !== v);
        if (
          !s.edit &&
          !changesPreferences &&
          simNext &&
          JSON.stringify(setIds(simNext)) === JSON.stringify(setIds(parts.value))
        ) {
          result = { ...result, changes: null, text: result.text + '\n当前配置已满足该条件，无需更换配件。' };
        }
      }
    }
    s.chat.push({
      ...result,
      stamp,
      via,
      provider: extra?.tools ? extra.tools.join(' → ') : '',
      date: data.value.date,
    });
  } catch (e) {
    s.chat.push({ text: '暂时无法核对该问题。请从详细需求修改，原清单没有改变。', url: 'auto', via });
  } finally {
    busy.value = false;
    await scroll();
  }
}
function openResult(m) {
  s.sim = m.change || 2000;
  s.simTab = '预算变化';
  if (m.focusId) {
    s.radarId = m.focusId;
    s.sandbox = false;
  }
  go(m.url);
}
async function scroll() {
  await nextTick();
  if (top.value) top.value.scrollTop = top.value.scrollHeight;
}
function apply(m) {
  if (m.stamp !== signature()) return note('清单或价格已经变化，请按最新清单重新询问。');
  if (m.replaceId) {
    const entry = byId.value[m.replaceId];
    if (!entry) return note('此型号已不在当前快照。');
    manualPick(entry);
  } else {
    remember();
    Object.assign(o, m.changes);
    s.quoted = 0;
    s.q = '';
    setAuto();
  }
  if (m.change) {
    s.sim = m.change;
    s.simTab = '预算变化';
  }
  go(m.change ? 'sim' : 'build');
}
</script>
<template>
  <dialog
    ref="panel"
    @cancel.prevent="close"
    @click.self="close"
    :class="{ sidePanel: side, wide: ['compare', 'pick', 'detail', 'source'].includes(s.panel) }"
  >
    <div class="modalhead">
      <button v-if="s.prev === 'pick' && s.panel === 'detail'" @click="close"><ArrowLeft /></button>
      <h2>{{ titles[s.panel] }} {{ s.panel === 'pick' ? '· ' + names[s.cat] : '' }}</h2>
      <button class="push" @click="s.panel = ''" aria-label="关闭"><X /></button>
    </div>
    <div class="modalbody" ref="top" @click.stop>
      <template v-if="['pick', 'search'].includes(s.panel)">
        <div class="row">
          <div class="searchbox grow">
            <Search /><input
              v-model="s.search"
              ref="field"
              type="search"
              placeholder="搜索型号、品牌、规格"
            />
          </div>
          <template v-if="s.panel === 'pick'"
            ><select v-model="s.filter">
              <option value="">所有品牌</option>
              <option v-for="b in filters">{{ b }}</option></select
            ><label v-if="parts.cpu"><input type="checkbox" v-model="compatibleOnly" />仅看兼容</label
            ><label><input type="checkbox" v-model="localOnly" />仅有规则</label></template
          >
        </div>
        <div class="disclaimer">
          {{ candidates.length }} 条 · {{ data.date }} 渠道参考价，未税、非最终售价。个人价优先。
        </div>
        <div
          v-for="v in candidates.slice(0, showNum)"
          class="row rankrow"
          :class="{ selectedTrial: s.previewIds?.[v.cat] === v.id }"
        >
          <button class="product grow" @click="see(v)">
            <Part :kind="v.cat" />
            <div>
              {{ v.name }}
              <p class="fine">
                {{ v.spec }} {{ v.derived ? '· 渠道规格，需复核' : !v.verified ? '· 需手动核对' : '' }}
              </p>
              <p class="negative" v-if="s.panel === 'pick'">{{ conflictText(v) }}</p>
            </div>
          </button>
          <div class="tagprice">
            <b>{{ v.price ? money(v.price) : '询价' }}</b><small v-if="s.panel === 'pick'"
              >{{ previous(v) > 0 ? '+' : '' }}{{ money(previous(v)) }}</small
            >
          </div>
          <small
            v-if="
              s.panel === 'pick' &&
              (v.cat === 'case'
                ? v.limit && parts.gpu?.length
                : v.cat === 'gpu' && v.length && parts.case?.limit)
            "
            >卡长余量
            {{
              Math.round(
                ((v.cat === 'case' ? v.limit : parts.case?.limit) -
                  (v.cat === 'gpu' ? v.length : parts.gpu?.length)) *
                  10
              ) / 10
            }}
            mm</small
          >
          <button
            class="text"
            v-if="s.panel === 'pick' && s.page === 'build' && v.verified"
            @click="s.previewIds = { ...setIds(parts), [v.cat]: v.id }"
          >
            试装
          </button>
          <button class="soft" @click="s.panel === 'pick' && v.price ? manualPick(v) : see(v)">
            {{ v.specOnly && !v.price ? '填写报价' : s.panel === 'pick' ? '换成这款' : '查看' }}
          </button>
        </div>
        <button class="text full" v-if="showNum < candidates.length" @click="showNum += 50">显示更多</button>
        <p v-if="!candidates.length" class="guide">
          没有符合条件的商品。<button
            v-if="s.panel === 'pick' && compatibleOnly && parts.cpu"
            class="text"
            @click="compatibleOnly = false"
          >
            显示有冲突的商品</button
          >也可缩短关键词或调整品牌筛选。
        </p>
      </template>
      <template v-else-if="s.panel === 'detail' && x">
        <div class="product detailhead">
          <Part :kind="x.cat" />
          <div>
            <small>{{ names[x.cat] }} · {{ x.brand }} · 品类示意</small>
            <h2>{{ x.name }}</h2>
            <strong>{{ x.price ? money(x.price) : '无有效价格' }}</strong>
            <small
              >{{
                x.custom
                  ? '个人报价 · 原渠道 ' + (x.channel ? money(x.channel) : x.ask || '待询')
                  : x.ask || '未税渠道参考价，非最终售价'
              }}
              · {{ data.date }}</small
            >
          </div>
        </div>
        <p class="warning" v-if="x.used || x.bulk || x.jump">
          {{
            x.used
              ? '原文有拆封或二手提示，请先确认成色、来源和保修。'
              : x.bulk
                ? '工包与零售盒装的售后可能不同，请向商家核对。'
                : x.review === 'extreme'
                  ? '极端变价，涨幅至少 50% 或跌幅至少 40%。已隔离，请先核对型号和单价。'
                  : '大幅波动，变动达到 30%。已暂停自动选配，建议查看原页。'
          }}
        </p>
        <p class="guide" v-if="context">
          同一对报价日，另有 {{ context.count }} 款同类非工包且非二手型号可比，{{
            context.up
          }}
          款上涨，涨跌幅中位数 {{ context.median }}%。同类变化不能证明这条价格准确。
        </p>
        <div class="row">
          <button
            class="primary"
            :disabled="!x.price || parts[x.cat]?.id === x.id"
            @click="
              manualPick(x);
              go('build');
            "
          >
            {{ parts[x.cat]?.id === x.id ? '已在当前清单' : '加入工作台' }}</button><button
            class="outline"
            @click="favorite(x)"
          >
            <Heart />{{ desk.favorites.includes(x.id) ? '已收藏' : '收藏' }}</button
          ><button class="outline" @click="compareAdd(x)">
            <Scale />{{ s.compare.includes(x.id) ? '取消对比' : '加入对比' }}</button
          ><button
            class="text"
            v-if="s.compare.length > 1"
            @click="
              s.panel = 'compare';
              s.prev = '';
            "
          >
            看对比</button
          ><a :href="rawURL(x)" target="_blank" class="text push" rel="noreferrer"
            >{{ x.specOnly ? '厂商规格' : '原始渠道记录' }} <ArrowUpRight
          /></a>
        </div>
        <div class="rule"></div>
        <div class="row">
          <button
            class="text"
            @click="
              s.radarId = x.id;
              s.sandbox = false;
              go('radar');
            "
          >
            <Activity />查实时价
          </button>
          <h3>渠道价格走势</h3>
          <div class="pills row push">
            <button
              v-for="n in [7, 30, 90, 180, 365]"
              @click="s.chartDays = n"
              :class="{ active: s.chartDays === n }"
            >
              {{ n }}天
            </button>
          </div>
        </div>
        <div v-if="!x.priceHold && x.dated" class="basisNotice">
          <span>{{ x.dated.day }}　{{ money(x.dated.price) }}</span
          ><ArrowRight /><span>{{ data.date }}　{{ money(x.channel) }}</span>
          <b>{{
            !x.dated.delta ? '持平' : (x.dated.delta > 0 ? '涨 ' : '降 ') + money(Math.abs(x.dated.delta))
          }}</b>
          <small v-if="x.dated.mismatch"
            >原页“上一报价”为
            {{ money(x.prev) }}，与最近有日期的记录不同。此处按上方两天计算，未税、不含个人价。</small
          >
        </div>
        <p v-else-if="!x.priceHold && x.channel > 0" class="fine">
          当前没有两个可核对的报价日，暂不显示涨跌。
        </p>
        <p v-if="x.priceHold" class="warning" role="status">已暂停趋势分析。{{ x.priceHold }}</p>
        <Chart v-else :points="points" :other="secondary ? limited(secondary) : []" />
        <div class="row">
          <small
            >{{ points.length }} 日有记录{{
              points.length < 14 ? '，不足两周，谨慎判断走势' : ''
            }}。虚线跨过无报价日。未税渠道价，不含个人输入。</small
          ><button
            class="text push"
            @click="fillHistory(x.id)"
            :disabled="s.seriesBusy || !!x.priceHold || data.sync?.offline"
          >
            {{ s.seriesBusy ? '读取中…' : '联网补取记录' }}
          </button>
        </div>
        <select v-if="!x.priceHold && same.length" v-model="secondary" class="full gapTop">
          <option value="">叠加另一款的走势（橙线）</option>
          <option v-for="a in same" :value="a.id">{{ a.name }}</option>
        </select>
        <div class="guide" v-if="prices && !x.jump && points.length >= 2">
          <b>{{ prices.advice }}</b>　低点 {{ money(prices.low) }} · 中位 {{ money(prices.mid) }} · 高点
          {{ money(prices.high) }}。{{ prices.percentile }}% 的观测日低于最新记录。
          <p v-if="fc">
            7 天滚动回测 {{ fc.n }} 次（其中 {{ fc.near }} 次使用相邻一天的实际记录），最近 7 个自然日有
            {{ fc.observed }} 条报价。中位法平均绝对误差 {{ money(fc.mae) }}，按原价不变为
            {{ money(fc.base) }}。{{
              fc.ok
                ? '以过去误差九十分位作示意，七天后区间 ' +
                  money(Math.max(0, fc.point - fc.delta)) +
                  ' 至 ' +
                  money(fc.point + fc.delta) +
                  '，并非概率保证。'
                : '未通过误差和日期覆盖要求，暂不预测。'
            }}
          </p>
          <p v-else>可回测样本不足，暂不预测。可在决策模拟里试算等待成本。</p>
        </div>
        <details v-if="points.length">
          <summary>逐日明细</summary>
          <div class="obs">
            <div v-for="[day, price] in points">{{ day }}　{{ money(price) }}</div>
          </div>
        </details>
        <details class="externalQuote" v-if="external.length">
          <summary>{{ x.priceHold ? '需复核的来源' : '第二份报价' }} · {{ external.length }} 条</summary>
          <p class="fine">
            独立参考，不计入合计。需复核包装、税费和起订量。{{ x.quantity === 2 ? '以下是单条价格。' : '' }}
          </p>
          <ReferenceQuote v-for="row in external" :key="row.name + row.pack" :row="row" compact />
        </details>
        <button class="text" @click="go('prices')"><FileSearch />核对清单与报价来源 <ChevronRight /></button>
        <div class="rule" />
        <h3>型号和规格</h3>
        <div class="specgrid gapTop">
          <div v-for="[k, v] in spec(x)">
            <small>{{ k }}</small><b>{{ v }}</b>
          </div>
        </div>
        <p class="fine gapTop">
          {{
            x.verified
              ? '选配参数来自原始规格与型号映射。功耗、电源下限、处理器分档是选配策略值。'
              : '只有报价商给出的摘要，未纳入自动选件。'
          }}
          {{ x.note }} {{ x.ask }}
        </p>
        <div class="row gapTop">
          <a
            v-if="support[x.brand]"
            :href="support[x.brand].url"
            class="text"
            rel="noreferrer"
            target="_blank"
            >厂商保修说明 <ArrowUpRight
          /></a>
          <a v-if="x.ref" :href="x.ref" class="text" rel="noreferrer" target="_blank"
            >规格资料 <ArrowUpRight /></a
          ><a v-if="x.clearanceRef" :href="x.clearanceRef" class="text" rel="noreferrer" target="_blank"
            >内存净空资料 <ArrowUpRight /></a
          ><a
            v-if="x.fps?.length || x.benchCPU"
            :href="x.fps ? gpuSource : cpuSource"
            class="text"
            target="_blank"
            rel="noreferrer"
            >Tom’s Hardware 测试 <ArrowUpRight
          /></a>
        </div>
        <div class="rule" />
        <div class="two">
          <label class="column"
            >到价提醒（按渠道报价，仅站内）<input
              type="number"
              step="0.01"
              v-model.number="target"
              placeholder="清空即取消"
            /><button @click="alertPrice" class="soft">保存提醒</button></label
          ><label class="column"
            >当前个人报价<input
              type="number"
              step="0.01"
              v-model.number="editing"
              placeholder="清空恢复原价"
            /><button @click="saveLocalPrice(x.id, editing)" class="soft">用于试算</button></label
          >
        </div>
      </template>
      <template v-else-if="s.panel === 'save'"
        ><p>清单、已有配件、锁定项和各项价格会作为一份新记录保留。</p>
        <form @submit.prevent="saveBuild">
          <input
            class="full gapTop"
            ref="field"
            v-model="s.configName"
            maxlength="40"
            placeholder="给清单起个名字，例如 宿舍主机"
          /><button class="primary full gapTop">保存 {{ money(amount) }} 的方案</button>
        </form></template
      >
      <template v-else-if="s.panel === 'export'"
        ><p>
          配置卡包含预算与采购合计。分享 JSON 只含型号编号、用途、分辨率、预算和已有件标记。PDF
          会打开系统打印窗口。
        </p>
        <div class="two gapTop">
          <button
            class="outline"
            v-for="[k, n] in [
              ['card', '配置卡 PNG'],
              ['png', '长图 PNG'],
              ['json', '分享 JSON'],
              ['excel', 'Excel 表格'],
              ['csv', '表格 CSV'],
              ['pdf', '打印 / PDF'],
            ]"
            @click="
              s.panel = '';
              nextTick(() => exportParts(k));
            "
          >
            <Download />{{ n }}
          </button>
        </div></template
      >
      <template v-else-if="s.panel === 'compare'">
        <div class="overflow">
          <table>
            <thead>
              <tr>
                <th>比较项</th>
                <th v-for="v in compared">
                  <button @click="see(v)"><Part :kind="v.cat" />{{ v.name }}</button>
                </th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <th>参考金额</th>
                <td v-for="v in compared">
                  {{ v.price ? money(v.price) : '缺价' }} {{ v.custom ? '个人' : '' }}
                </td>
              </tr>
              <tr v-for="key in [...new Set(compared.flatMap((x) => spec(x).map((r) => r[0])))]">
                <th>{{ key }}</th>
                <td v-for="v in compared">{{ Object.fromEntries(spec(v))[key] || '—' }}</td>
              </tr>
              <tr>
                <th>操作</th>
                <td v-for="v in compared">
                  <button
                    class="text"
                    @click="
                      manualPick(v);
                      go('build');
                    "
                  >
                    选用
                  </button>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <p class="fine gapTop">
          {{ data.date }} · 未税渠道参考，非最终售价。测试参考为同一 GPU 核心的 Ultra 综合光栅成绩。
        </p>
      </template>
      <template v-else-if="s.panel === 'source'"
        ><h3>价格怎么来的？</h3>
        <p class="guide">
          {{ data.items.length }} 条渠道记录来自
          <a href="https://diannaobaojia.com/llms.txt" target="_blank" rel="noreferrer"
            >电脑报价网开放接口 ↗</a
          >。采样于
          {{ data.updated }}。未税、非零售，不代表库存或可成交。没有可核实到手价时，可以输入你手上的报价。
        </p>
        <button
          class="soft"
          @click="
            s.priceTab = 3;
            go('prices');
          "
        >
          核对十类报价和历史覆盖 <ArrowRight />
        </button>
        <h3>自动推荐怎么选？</h3>
        <p>
          有
          {{ picks.length }}
          个型号建立了额外选配规则。先筛接口、内存代际、主板尺寸、卡长、塔高和供电，再逐组剔除更贵但效用不增的方案。偏好会改变排序。均衡模式容许距最高效用
          1.5 分，节省模式 9 分，优先性能不留余量。结果只在当前候选和已知规则内成立。
        </p>
        <div class="rule" />
        <h3>评分与测试能说明什么？</h3>
        <p>
          显卡使用
          <a :href="gpuSource" target="_blank" rel="noreferrer">Tom’s Hardware GPU 综合测试 ↗</a
          >，按核心、显存、分辨率和渲染模式匹配。处理器天梯使用其
          <a :href="cpuSource" target="_blank" rel="noreferrer">CPU 测试 ↗</a
          >。其他型号的处理器点数是启发式分档。整机效用、体检分与 FPS 含义不同，前两者是选购辅助。
        </p>
        <p class="guide">
          没有覆盖每个 BIOS 版本、扣具、内存超频、扇叶净距、PCIe
          通道共享和配件售后。标记待核实的项目请在付款前向商家确认。三维预览和品类图片均为示意。
        </p>
        <button @click="go('setup')" class="text">数据更新与隐私 <ArrowRight /></button
      ></template>
      <template v-else-if="s.panel === 'assistant'">
        <div class="guide">
          <b>{{ scenes[o.use] }} · 预算 {{ money(o.budget) }}</b>
          <div>
            {{ parts.cpu?.code || '未选 CPU' }} / {{ parts.gpu?.code || '无独显' }} · {{ money(amount) }}
          </div>
          <p class="fine">
            当前使用本地规则引擎实时核算（离线可用，不消耗外部额度）。
            <button class="text" @click="go('setup')">模型设置</button>
          </p>
        </div>
        <details class="modelMeta">
          <summary>
            切换推理模式（当前：{{
              { rule: '本地规则', local: '本机模型', cloud: '云端模型', demo: '离线演练' }[s.aiMode] ||
              '本地规则'
            }}）
          </summary>
          <div class="row pills gapTop">
            <button
              v-for="[k, label] in [
                ['rule', '本地规则'],
                ['local', '本机模型'],
                ['cloud', '云端'],
                ['demo', '离线演练'],
              ]"
              :disabled="busy || (!['rule', 'demo'].includes(k) && !data.ai[k])"
              :class="{ active: s.aiMode === k }"
              @click="s.aiMode = k"
            >
              {{ label }}
            </button>
          </div>
          <p class="fine gapTop">
            {{ data.ai.local ? '本机模型已就绪。' : '未检测到本机模型。'
            }}{{ data.ai.cloud ? '云端模型已配置。' : '云端模型未配置。'
            }}<button class="text" @click="go('setup')">前往配置</button>
          </p>
        </details>
        <div class="row pills">
          <button v-for="q in s.aiMode === 'demo' ? examples : quick" :disabled="busy" @click="ask(q)">
            {{ q }}
          </button>
        </div>
        <p v-if="!s.chat.length" class="fine gapTop">
          可以一次问几个问题，例如“配 9000 元 2K 游戏主机，不要显示器，顺便对比多花 2000 元的变化”。
        </p>
        <button v-if="s.chat.length" class="text gapTop" :disabled="busy" @click="resetChat">重新提问</button>
        <div v-for="(m, i) in s.chat" :class="['bubble', { mine: m.me }]">
          <p>{{ m.text }}</p>
          <p class="fine" v-if="m.choices?.length">{{ m.choices.join(' · ') }}</p>
          <div class="row pills gapTop" v-if="m.options && i === s.chat.length - 1">
            <button v-for="v in m.options" :disabled="busy" @click="ask(v)">{{ v }}</button>
          </div>
          <details v-if="m.steps?.length" class="stepReadout">
            <summary>查看工具记录 · {{ m.steps.length }} 步</summary>
            <small>{{ m.date }} · 未税渠道价，已采用的个人价优先，非最终售价</small>
            <div class="agentStep" v-for="step in m.steps">
              <b>{{ step.label }}</b>
              <p>{{ step.message }}</p>
              <button v-for="id in step.ids" class="text" @click="see(byId[id])">
                {{ byId[id]?.title || id }} <ArrowUpRight />
              </button>
            </div>
          </details>
          <p class="fine" v-if="m.via">{{ m.via }}</p>
          <button v-if="m.changes || m.replaceId" class="text" :disabled="busy" @click="propose(m)">
            试装对比
          </button>
          <div v-if="s.previewIds && (m.changes || m.replaceId) && m === previewAnswer" class="guide">
            <b>仅预览，原清单未改</b>
            <p v-if="!comparePreview().length">当前型号已满足条件，配件不变。</p>
            <p v-for="k of comparePreview()">
              {{ names[k] }}　{{ parts[k]?.short || '未选' }} → {{ byId[s.previewIds[k]]?.short || '取消' }}
            </p>
            <button class="text" @click="s.previewIds = null">退出预览</button>
          </div>
          <button v-if="m.changes || m.replaceId" class="soft gapTop" :disabled="busy" @click="apply(m)">
            {{ m.replaceId ? '确认换件' : '确认修改并重新搭配' }}
          </button>
          <button class="text gapTop" v-if="m.url && !m.changes" @click="openResult(m)">
            去查看 <ArrowRight />
          </button>
        </div>
        <p class="fine" v-if="busy">正在核对当前清单…</p>
      </template>
    </div>
    <form class="send" v-if="s.panel === 'assistant'" @submit.prevent="ask(query)">
      <input
        ref="field"
        v-model="query"
        maxlength="300"
        aria-label="询问装机顾问"
        :placeholder="pending ? '继续补充条件…' : '想换件，还是省点钱？'"
      /><button class="primary" :disabled="busy || !query.trim()" aria-label="发送">
        <Send />
      </button>
    </form>
  </dialog>
</template>
<style scoped>
.stepReadout {
  font-size: var(--t-sm);
  border-block: 1px solid var(--line);
  padding: 10px 0;
  margin-top: 13px;
  white-space: normal;
}
.stepReadout summary {
  color: var(--accent);
}
.stepReadout small {
  display: block;
  margin-top: 8px;
  line-height: 1.75;
}
.agentStep {
  padding: 8px 0;
  border-bottom: 1px solid var(--line);
}
.agentStep:last-child {
  border: 0;
  padding-bottom: 0;
}
.agentStep button {
  display: flex;
  text-align: left;
  font-size: var(--t-sm);
  min-height: 32px;
}
</style>
