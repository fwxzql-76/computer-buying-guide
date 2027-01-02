<script setup>
import NotebookOffers from './NotebookOffers.vue';
import { computed, ref, watch } from 'vue';
import { desk, go, note, download, queue, flush } from './state';
import { money } from './engine';
import { validUnit } from './input';
import { MAX_BUDGET } from './budget';
import { notebooks, jobs, rankNotebooks, notebookDefaults, findBook, quoteBook, brands } from './notebooks';
import { useNotebookPrices } from './useNotebookPrices';
import BudgetSlider from './BudgetSlider.vue';
import { Heart, Check, ArrowUpRight, SlidersHorizontal, Scale, RotateCcw, Download } from 'lucide-vue-next';
const store = desk.books,
  f = store.filters;
store.visited = true;

const filtersVisible = ref(
  !!(f.search || f.os || f.gpu || f.size || f.weight || f.ram || f.disk || f.platform || f.minPrice)
);
const showEmptyBrands = ref(false);
const visibleBrands = computed(() =>
  showEmptyBrands.value ? brands : brands.filter((b) => counts.value[b]?.[0] > 0 || f.brand === b)
);
const tab = ref('match'),
  freshOnly = ref(false),
  limit = ref(12);
const saved = computed(() => tab.value === 'saved');
const pending = computed(() => tab.value === 'pending');
const { live, now, enabled, progress, active, batch, stop, refresh } = useNotebookPrices(
  [f, tab],
  () => targets.value
);
const options = computed(() => ({ now: now.value, platform: f.platform, freshOnly: freshOnly.value }));
const counts = computed(() => {
  const stats = Object.fromEntries(brands.map((b) => [b, [0, 0]]));
  for (const x of notebooks) {
    stats[x.brand][1]++;
    const read = live.value[x.id];
    const entry = read && (!read.failed || read.rejected) ? read : x.snapshot;
    if (entry?.offers?.some((o) => o.kind === 'direct' || o.kind === 'dealer')) stats[x.brand][0]++;
  }
  return stats;
});
const officialIds = computed(() =>
  notebooks.filter((x) => x.brand === f.brand && x.provider !== 'zol').map((x) => x.id)
);
const freshMerchants = computed(
  () =>
    notebooks.filter((x) => {
      const q = live.value[x.id];
      if (!q || q.failed || !q.offers.some((v) => v.kind !== 'platform')) return false;
      const elapsed = now.value - Date.parse(q.checked);
      return elapsed >= 0 && elapsed < 900000;
    }).length
);
const merchantCount = computed(() => Object.values(counts.value).reduce((n, p) => n + p[0], 0));
const stamp = (s) => (s ? s.slice(0, 10) + ' ' + s.slice(11, 16) : '—');
const label = (x) => (x.paid ? money(x.paid) : '待核价');
const ranges = [
  [0, 4000],
  [4000, 6000],
  [6000, 8000],
  [8000, 12000],
  [12000, 20000],
  [20000, 50000],
];
function band(a, b) {
  f.minPrice = a;
  f.budget = b;
  tab.value = 'match';
}

const personalRows = computed(() => Object.keys(prices).map(findBook).filter(Boolean));
function undoPrice(x) {
  delete prices[x.id];
  queue();
  flush();
  note('已取消个人报价。');
}
function weight(x) {
  return x.kg ? x.kg + ' kg' + (x.weightFrom ? ' 起' : '') : '未核实';
}
function pickJob(i) {
  f.job = i;
  tab.value = 'match';
}
const nearby = computed(
  () =>
    first.value &&
    rows.value
      .filter(
        (x) =>
          x.paid < first.value.paid &&
          x.os === first.value.os &&
          x.ram >= first.value.ram &&
          x.disk >= first.value.disk &&
          (![2, 4].includes(f.job) || x.gpu === first.value.gpu)
      )
      .sort((a, b) => a.paid - b.paid)[0]
);
function comparePair() {
  if (!nearby.value) return;
  store.compared = [first.value.id, nearby.value.id];
  queue();
  flush();
}

const prices = store.prices;
const budgetOk = computed(() => validUnit(f.budget) && f.budget <= MAX_BUDGET);
const result = computed(() => rankNotebooks(f, prices, live.value, options.value));
const targets = computed(() => {
  const arr = saved.value || pending.value ? rows.value : budgetOk.value ? result.value.matching : [];
  const checks = arr.filter((x) => !x.personal && x.provider);
  if (!checks.length && !saved.value && !pending.value && budgetOk.value)
    checks.push(...[result.value.above, ...result.value.pending].filter(Boolean).slice(0, 4));
  return checks.slice(0, Math.min(24, limit.value + (tab.value === 'match' ? 1 : 0))).map((x) => x.id);
});
watch(
  [f, tab, freshOnly],
  () => {
    limit.value = 12;
    edit.value = '';
  },
  { deep: true }
);
const currentCount = computed(() => result.value.matching.filter((x) => x.fresh && !x.personal).length);

const rows = computed(() =>
  saved.value
    ? store.favorites.map(findBook).filter(Boolean).map(withPrice)
    : pending.value
      ? result.value.pending
      : budgetOk.value
        ? result.value.ok
        : []
);
const first = computed(() => rows.value[0]);
const listRows = computed(() =>
  !saved.value && !pending.value && first.value ? rows.value.slice(1) : rows.value
);
const bandLabel = (a, b) => {
  const fmt = (v) => (v >= 10000 ? v / 10000 + '万' : v / 1000 + '千');
  return a ? fmt(a) + '–' + fmt(b) : '4千内';
};
const closest = computed(() => rows.value.reduce((a, x) => (!a || x.paid > a.paid ? x : a), null));
const compare = computed(() => store.compared.map(findBook).filter(Boolean).map(withPrice));
const edit = ref(''),
  amount = ref(''),
  warning = ref('');
function withPrice(x) {
  return quoteBook(x, prices, live.value, options.value);
}
function toggle(list, x) {
  const i = list.indexOf(x.id);
  if (i >= 0) list.splice(i, 1);
  else if (list === store.compared && list.length >= 3) return note('最多同时比较 3 台，请先移除一台。');
  else list.push(x.id);
  queue();
  flush();
}
function startPrice(x) {
  stop();
  edit.value = x.id;
  amount.value = prices[x.id] || '';
  warning.value = '';
}
function savePrice(x) {
  if (amount.value === '') delete prices[x.id];
  else if (!validUnit(amount.value)) {
    warning.value = '请填写正数，最多两位小数，或留空取消个人价。';
    return;
  } else prices[x.id] = Number(amount.value);
  queue();
  flush();
  edit.value = '';
  if (!saved.value) {
    tab.value = 'match';
    freshOnly.value = false;
  }
  note('已按本机报价重新筛选。');
}
function clear() {
  freshOnly.value = false;
  Object.assign(f, notebookDefaults);
  tab.value = 'match';
  edit.value = '';
}
function explain(x) {
  const reason = [
    x.ram >= 32 ? '适合多开表格和应用' : x.ram >= 24 ? '适合多开文档和浏览器标签页' : '适合普通文档与网课',
    x.kg ? weight(x) + '，可按通勤负担取舍' : x.size < 15 ? '小屏机身，重量待核' : '大屏便于并排看文档',
    x.gpu + ' 笔记本显卡，购买前核对整机功耗限制',
    x.disk >= 1024 ? '至少 1 TB，便于暂存视频素材' : '建议为素材预留外置存储',
    x.os === 'macOS' ? '统一内存可供本地推理，不能运行 CUDA' : '适用于 CUDA 软件，请按模型核对实际显存',
  ];
  return reason[f.job];
}
function trade(x) {
  if (x.provider === 'ms' && x.name.includes('Surface Pro'))
    return '二合一机身，确认键盘是否另购及应用兼容性';
  if (/Snapdragon|骁龙/.test(x.cpu)) return 'Windows on Arm，先确认常用软件与外设驱动兼容性';
  if (x.ram < 16) return '内存不足 16 GB，多开需谨慎';
  if (x.os === '鸿蒙' || x.os === '其他/待核') return '先核对常用软件是否支持此系统';
  if (x.os === 'macOS') return '先确认专业软件支持 macOS';
  return x.gpu.startsWith('RTX') ? '关注满载噪音和适配器重量' : '大型游戏及 GPU 渲染需另核显卡';
}
const specs = [
  ['当前选价', label],
  ['配置编号', (x) => x.sku || '旧版'],
  ['对应商品', (x) => (x.personal ? '—' : x.selected?.label || x.title)],
  ['商家货号', (x) => (x.personal ? '—' : x.selected?.variant || '—')],
  ['商家 / 平台', (x) => (x.personal ? '个人填写' : x.selected?.shop || '—')],
  ['采集时间（北京）', (x) => (x.personal ? '—' : stamp(x.checked))],
  ['价格类型', (x) => (x.personal ? '本人填写' : x.basis)],
  ['系统', (x) => x.os],
  ['处理器', (x) => x.cpu],
  ['显卡', (x) => x.gpu],
  ['内存', (x) => x.ram + ' GB'],
  ['硬盘', (x) => disk(x)],
  ['屏幕', (x) => x.size + '″ ' + (x.display || '')],
  ['机身重量', weight],
  ['需留意', trade],
];
const disk = (x) => (x.disk >= 1024 ? x.disk / 1024 + ' TB' : x.disk + ' GB');
const extra = computed(() =>
  compare.value.length > 1 && compare.value.every((x) => x.paid)
    ? Math.max(...compare.value.map((x) => x.paid)) - Math.min(...compare.value.map((x) => x.paid))
    : 0
);
function exportList() {
  const arr = compare.value.length ? compare.value : rows.value;
  const lines = arr
    .map((x) =>
      [x.title, ...specs.map(([k, show]) => k + ' ' + show(x)), x.url, x.specs].filter(Boolean).join('\n')
    )
    .join('\n\n');
  download(
    '装机雷达 · 笔记本选购\n商家公示价不保证库存及成交条件。时间为北京时间，平台商品卡需另核。\n\n' + lines,
    '笔记本选购对照.txt'
  );
}
watch(
  () => f.budget,
  () => {
    if (f.minPrice && f.budget < f.minPrice) f.minPrice = 0;
  }
);
watch(
  () => f.job,
  () => {
    tab.value = 'match';
  }
);
</script>
<template>
  <div class="max page notebooks">
    <div class="row pagehead">
      <div>
        <h1>笔记本选购</h1>
        <p>
          {{ brands.length }} 个品牌与系列 · {{ notebooks.length }} 个配置 ·
          {{ merchantCount }} 个有商家报价记录（{{
            ((merchantCount * 100) / notebooks.length).toFixed(1)
          }}%）<span v-if="enabled"> · 近 15 分钟核实 {{ freshMerchants }} 个</span>
        </p>
      </div>
      <button class="outline push" @click="go('build')">返回台式机工作台</button>
    </div>
    <div class="notebookLayout">
      <aside class="surface bookFilter">
        <div class="row">
          <h2>选购条件</h2>
          <button class="text push" @click="clear"><RotateCcw />重置筛选</button>
        </div>
        <label class="bookMoney"
          >预算上限（元）<input
            type="number"
            min="1"
            :max="MAX_BUDGET"
            step="0.01"
            v-model.number="f.budget"
            aria-label="笔记本预算"
        /></label>
        <BudgetSlider v-model="f.budget" :min="1" label="调整笔记本预算" />
        <p class="warning" v-if="!budgetOk">请输入 1 至 500,000 元，最多两位小数。</p>
        <div class="bookBands">
          <button
            v-for="[a, b] in ranges"
            class="text"
            :aria-pressed="f.minPrice === a && f.budget === b"
            @click="band(a, b)"
          >
            {{ bandLabel(a, b) }}
          </button>
        </div>
        <button class="text lower" v-if="f.minPrice" @click="f.minPrice = 0">
          清除下限 {{ money(f.minPrice) }} ×
        </button>
        <label class="bookBrand">
          <span class="bookBrandHead"><span>品牌与系列</span><small>商家有价 / 全部</small></span>
          <select aria-label="笔记本品牌" v-model="f.brand">
            <option value="">全部有价品牌（{{ visibleBrands.length }}）</option>
            <option v-for="b in visibleBrands" :value="b">
              {{ b }}　{{ counts[b][0] }} / {{ counts[b][1] }}
            </option>
          </select>
        </label>
        <label class="bookCheck"
          ><input type="checkbox" v-model="showEmptyBrands" />显示暂无商家报价的品牌（含待核价）</label
        >
        <input
          type="search"
          v-model.trim="f.search"
          placeholder="搜索型号、处理器、商品编号"
          aria-label="搜索笔记本"
        />
        <div class="row pills bookJobs">
          <button
            v-for="(job, i) in jobs"
            :key="i"
            :aria-pressed="f.job === i"
            :class="{ active: f.job === i }"
            @click="pickJob(i)"
          >
            {{ job }}
          </button>
        </div>
        <button class="outline" @click="filtersVisible = !filtersVisible" :aria-expanded="filtersVisible">
          <SlidersHorizontal />{{ filtersVisible ? '收起高级筛选' : '系统、尺寸、重量与显卡筛选' }}
        </button>
        <div v-show="filtersVisible" class="bookMore">
          <div class="bookFields">
            <label
              >操作系统<select v-model="f.os">
                <option value="">不限系统</option>
                <option>Windows</option>
                <option>macOS</option>
                <option>鸿蒙</option>
                <option>其他/待核</option>
              </select></label
            >
            <label
              >屏幕尺寸<select v-model="f.size">
                <option value="">不限尺寸</option>
                <option value="small">小于 15 英寸</option>
                <option value="large">15 英寸起</option>
              </select></label
            >
            <label
              >内存下限<select v-model="f.ram">
                <option :value="0">不限内存</option>
                <option v-for="v in [16, 24, 32, 36, 64]" :value="v">{{ v }} GB</option>
              </select></label
            >
            <label
              >硬盘下限<select v-model="f.disk">
                <option :value="0">不限容量</option>
                <option :value="512">512 GB</option>
                <option :value="1024">1 TB</option>
                <option :value="2048">2 TB</option>
              </select></label
            >
            <label
              >显卡<select aria-label="笔记本显卡" v-model="f.gpu">
                <option value="">按用途选择</option>
                <option value="rtx">RTX 独显</option>
                <option v-for="c in [5050, 5060, 5070, 5080, 5090]" :value="String(c)">
                  RTX {{ c }} 系列
                </option>
                <option value="integrated">集成显卡</option>
              </select></label
            >
            <label
              >重量上限<select v-model="f.weight">
                <option :value="0">不限重量</option>
                <option v-for="v in [1.3, 1.6, 1.8, 2.2]" :value="v">{{ v }} kg</option>
              </select></label
            >
          </div>
          <p v-if="f.weight" class="fine">
            按厂商标注的机身重量或起始重量筛选。具体配置需复核，未核重量的机型已排除。
          </p>
          <label class="bookCheck"
            ><input type="checkbox" v-model="f.platform" />纳入已核型号的京东商品卡</label
          >
          <details v-if="personalRows.length">
            <summary>管理个人价（{{ personalRows.length }}）</summary>
            <div v-for="x in personalRows" class="bookRestore">
              {{ x.name }} · {{ money(prices[x.id]) }}
              <button class="text" @click="undoPrice(x)">取消个人价</button>
            </div>
          </details>
          <details>
            <summary>如何挑选和核价？</summary>
            <p>
              按用途比较内存、硬盘、屏幕、便携和图形能力。同分优先低价，想用足预算可选“最接近预算”。游戏限 RTX
              机型，本地 AI 还允许 24 GB 起的 Mac。具体软件、显存、功耗、接口与库存请逐项确认。
            </p>
            <p>
              重量缺失时按尺寸粗分便携性，不推算重量。默认使用品牌商城的同配置标价或中关村在线同配置商家列表中的最低合格报价。经销商按页面默认地区展示，库存、发货地、运费和税费请先问店。京东商品卡来自比价页，未直连京东，不能保证结算价。
            </p>
          </details>
        </div>
      </aside>
      <section class="bookResult">
        <div class="bookHead row">
          <button class="text" :aria-pressed="tab === 'match'" @click="tab = 'match'">
            符合条件 {{ budgetOk ? result.ok.length : 0 }}
          </button>
          <button class="text" :aria-pressed="pending" @click="tab = 'pending'">
            待核价 {{ result.pending.length }}
          </button>
          <button class="text" :aria-pressed="saved" @click="tab = 'saved'">
            <Heart />收藏 {{ store.favorites.length }}
          </button>
          <select v-if="tab === 'match'" v-model="f.sort" class="push" aria-label="笔记本排序">
            <option value="fit">用途优先</option>
            <option value="price">价格从低到高</option>
            <option value="near">最接近预算</option>
          </select>
          <button class="text" :disabled="!rows.length && !compare.length" @click="exportList">
            <Download />导出{{ compare.length ? '对比' : '清单' }}
          </button>
        </div>
        <div class="marketBar">
          <div class="row" v-if="enabled">
            <button
              class="outline"
              @click="batch ? stop() : refresh(targets)"
              :disabled="!batch && !targets.length"
            >
              {{ batch ? '停止核价' : '刷新报价' + (targets.length ? ' · ' + targets.length + ' 款' : '') }}
            </button>
            <button
              class="text"
              v-if="tab === 'match' && officialIds.length && !batch"
              @click="refresh(officialIds)"
            >
              核对库内{{ f.brand }}官网价 · {{ officialIds.length }}
            </button>
            <label class="bookCheck" v-if="tab === 'match'"
              ><input type="checkbox" v-model="freshOnly" />只看刚核价 {{ currentCount }}</label
            >
          </div>
          <p class="fine" v-if="enabled" role="status">
            {{ progress || '自动核对前 4 款，每次可刷新前 24 款。' }}　15 分钟内标记刚核价，1
            分钟内重复刷新复用缓存。
          </p>
          <p class="fine" v-else>当前环境已关闭联网核价。以下商家存档只反映采集时的标价。</p>
          <p class="fine" v-if="pending">
            以下配置无符合条件的价格，不按预算过滤。可打开原页询价或填入自己的报价。
          </p>
        </div>
        <div v-if="compare.length" class="surface bookComparison">
          <div class="row">
            <h3><Scale /> 对比 {{ compare.length }} / 3</h3>
            <strong v-if="compare.length > 1 && compare.every((x) => x.paid)"
              >最大差价 {{ money(extra) }}</strong
            ><small v-else>{{ compare.length > 1 ? '有待核价机型，暂不计算差价' : '再选一台查看差异' }}</small
            ><button class="text push" @click="store.compared = []">清空对比</button>
          </div>
          <div class="bookScroll" tabindex="0" role="region" aria-label="笔记本参数对比">
            <table>
              <thead>
                <tr>
                  <th>型号</th>
                  <th v-for="x in compare" :key="x.id">
                    {{ x.name }} <button class="text" @click="toggle(store.compared, x)">移除</button>
                  </th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="[k, show] in specs" :key="k">
                  <th>{{ k }}</th>
                  <td v-for="x in compare">{{ show(x) }}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
        <div v-if="saved && rows.length" class="fine">正在查看全部已收藏机型，含筛选范围之外的配置。</div>
        <div v-else-if="pending && rows.length" class="fine">按品牌与硬件条件列出，未计入推荐。</div>
        <div v-else-if="first" class="bookPick">
          <div>
            <small
              >{{ jobs[f.job] }}　/　{{
                f.sort === 'near' ? '预算最接近' : f.sort === 'price' ? '当前最低价' : '优先参考'
              }}</small
            >
            <h2>{{ first.name }}</h2>
            <p>{{ first.cpu }} · {{ first.ram }} GB · {{ disk(first) }} · {{ first.size }}″</p>
            <p>{{ explain(first) }}。{{ trade(first) }}。</p>
            <div class="bookPrice">
              {{ money(first.paid) }} <small>余 {{ money(f.budget - first.paid) }}</small>
            </div>
            <small>{{
              first.personal
                ? '本机个人报价'
                : first.basis + ' · ' + first.source + ' · ' + stamp(first.checked)
            }}</small>
            <div class="row links gapTop">
              <button
                class="soft"
                :aria-pressed="store.compared.includes(first.id)"
                @click="toggle(store.compared, first)"
              >
                <Scale />{{ store.compared.includes(first.id) ? '已加入对比' : '加入对比' }}
              </button>
              <button
                class="outline"
                :aria-pressed="store.favorites.includes(first.id)"
                @click="toggle(store.favorites, first)"
              >
                <Heart :fill="store.favorites.includes(first.id) ? 'currentColor' : 'none'" />{{
                  store.favorites.includes(first.id) ? '已收藏' : '收藏'
                }}
              </button>
              <button class="text" @click="startPrice(first)">记到手价</button>
            </div>
            <NotebookOffers
              :x="first"
              :key="first.id"
              :busy="active.includes(first.id)"
              :enabled="enabled"
              @check="refresh([$event])"
            />
            <form v-if="edit === first.id" @submit.prevent="savePrice(first)" class="bookEdit row gapTop">
              <input
                v-model="amount"
                type="number"
                step="0.01"
                placeholder="留空取消个人价"
                aria-label="笔记本到手价"
              /><button class="soft">应用个人价</button
              ><button type="button" class="text" @click="edit = ''">取消</button
              ><span role="alert">{{ warning }}</span>
            </form>
            <button
              v-if="closest && closest.paid > first.paid && f.budget - first.paid > f.budget * 0.12"
              class="text bookPair"
              @click="f.sort = 'near'"
            >
              看最接近预算的 {{ closest.name }} · {{ money(closest.paid) }} <ArrowUpRight />
            </button>
            <button v-if="nearby" class="text bookPair" @click="comparePair">
              同系统同容量起，便宜 {{ money(first.paid - nearby.paid) }} 的选择 <ArrowUpRight />
            </button>
          </div>
          <svg viewBox="0 0 340 220" aria-hidden="true" class="bookArt">
            <defs>
              <linearGradient id="machine" x2="0.9" y2="1">
                <stop stop-color="#c9d7ed" />
                <stop offset="1" stop-color="#667896" />
              </linearGradient>
              <linearGradient id="sky" x2="0" y2="1">
                <stop stop-color="#264879" />
                <stop offset=".63" stop-color="#8daacc" />
                <stop offset="1" stop-color="#f9c697" />
              </linearGradient>
            </defs>
            <ellipse cx="174" cy="196" rx="146" ry="9" fill="#102950" opacity=".14" />
            <g :style="{ transform: 'scale(' + (0.86 + first.size / 130) + ')' }">
              <rect x="45" y="19" width="250" height="166" rx="10" fill="url(#machine)" />
              <rect x="47" y="21" width="246" height="164" rx="9" fill="#10192b" />
              <rect x="54" y="29" width="232" height="146" rx="3" fill="url(#sky)" />
              <circle cx="216" cy="99" r="29" fill="#ffe4bd" />
              <path d="M54 123L121 79 178 119 216 115 286 87V175H54Z" fill="#506c9c" />
              <path d="M54 158L143 117 213 139 286 112V175H54Z" fill="#304d7c" />
              <path d="M54 139Q156 178 286 132V175H54Z" fill="#17315c" />
              <circle cx="170" cy="25" r="1.5" fill="#607293" />
              <path d="M16 181H324V186Q321 193 306 193H34Q19 193 16 186Z" fill="url(#machine)" />
              <path d="M143 181H197L193 185H147Z" fill="#546680" />
            </g>
          </svg>
        </div>
        <div v-else class="surface bookEmpty">
          <h2>
            {{
              saved
                ? '还没有收藏笔记本'
                : pending
                  ? '没有待核价配置'
                  : freshOnly
                    ? '暂无刚核实的预算内报价'
                    : '当前条件下没有可用报价'
            }}
          </h2>
          <p v-if="saved">返回符合条件的列表，点击心形即可收藏。</p>
          <p v-else-if="!pending && result.above && budgetOk">
            最接近的是 {{ result.above.name }}，还差 {{ money(result.above.paid - f.budget) }}。<button
              class="text"
              @click="f.budget = result.above.paid"
            >
              调至 {{ money(result.above.paid) }}
            </button>
          </p>
          <p v-else>请核对系统与显卡条件，或放宽尺寸与内存要求。</p>
          <button class="text" v-if="!saved && !pending && result.pending.length" @click="tab = 'pending'">
            查看 {{ result.pending.length }} 个待核价配置
          </button>
          <button class="text" v-if="freshOnly && !pending && !saved" @click="freshOnly = false">
            显示存档与个人价
          </button>
          <button class="outline" @click="clear">重置筛选</button>
        </div>
        <article v-for="x in listRows.slice(0, limit)" :key="x.id" class="surface bookRow">
          <div>
            <small
              >{{ x.brand || x.source }}　{{ x.os }}　{{ x.size }}″ {{ x.display }}
              {{ x.kg ? ' · ' + weight(x) : '' }}</small
            >
            <h3>{{ x.name }}</h3>
            <p>{{ x.cpu }}　{{ x.ram }} GB 内存　{{ disk(x) }} SSD　{{ x.gpu }}</p>
            <p class="byline">
              {{ x.basis }} {{ !x.personal && x.selected ? ' · ' + x.selected.shop : '' }}
              {{ !x.personal && x.selected?.variant ? ' · ' + x.selected.variant : '' }}
              {{ !x.personal && x.checked ? ' · ' + stamp(x.checked) : '' }}
            </p>
            <NotebookOffers
              :x="x"
              :busy="active.includes(x.id)"
              :enabled="enabled"
              @check="refresh([$event])"
            />
          </div>
          <div class="bookActions">
            <strong>{{ label(x) }}</strong>
            <small v-if="x.personal">我的报价</small>
            <div class="row">
              <button class="text" @click="startPrice(x)">改价</button
              ><button
                class="text"
                :aria-label="'收藏 ' + x.name"
                :aria-pressed="store.favorites.includes(x.id)"
                @click="toggle(store.favorites, x)"
              >
                <Heart :fill="store.favorites.includes(x.id) ? 'currentColor' : 'none'" />
              </button>
              <button
                class="outline"
                :aria-pressed="store.compared.includes(x.id)"
                @click="toggle(store.compared, x)"
              >
                {{ store.compared.includes(x.id) ? '已加入' : '对比' }}
              </button>
            </div>
          </div>
          <form v-if="edit === x.id" @submit.prevent="savePrice(x)" class="bookEdit row">
            <input
              v-model="amount"
              type="number"
              step="0.01"
              placeholder="留空取消个人价"
              aria-label="笔记本到手价"
            /><button class="soft">应用个人价</button
            ><button type="button" class="text" @click="edit = ''">取消</button
            ><span role="alert">{{ warning }}</span>
          </form>
        </article>
        <button class="outline" v-if="limit < listRows.length" @click="limit += 12">
          继续查看 · 还有 {{ listRows.length - limit }} 款
        </button>
      </section>
    </div>
  </div>
</template>
<style scoped>
.bookBands {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 6px;
}
.bookBands button {
  background: var(--surface);
  border: 1px solid var(--line);
  border-radius: var(--r-sm);
  font-size: var(--t-sm);
  min-height: 34px;
  padding: 3px;
}
.bookBands [aria-pressed='true'] {
  background: var(--signal-soft);
  border-color: var(--signal);
}
.bookBrand {
  font-size: var(--t-sm);
  color: var(--ink-2);
}
.bookFilter label.bookBrand {
  display: block;
  min-width: 0;
}
.bookBrandHead {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
}
.bookBrand select {
  display: block;
  width: 100%;
  height: 42px;
  max-height: 42px;
  padding: 0 12px;
  margin-top: 6px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  line-height: 40px;
}
.marketBar {
  border-block: 1px solid var(--line);
  padding: 10px 0;
  display: grid;
  gap: 6px;
}
.marketBar .row,
.links {
  flex-wrap: wrap;
  gap: 16px;
}
.links {
  margin-block: 5px;
}
.bookRow,
.bookPick {
  overflow-wrap: anywhere;
}
.bookRow .byline {
  margin-top: 6px;
  color: var(--signal);
}

.bookFilter .bookFields label,
.bookFilter .bookMoney {
  display: block;
  min-width: 0;
}
.bookMore {
  display: grid;
  gap: 13px;
  grid-template-columns: minmax(0, 1fr);
}
.bookRestore {
  padding: 8px 0;
}
.bookPair {
  display: flex;
  font-size: var(--t-sm);
  margin-top: 12px;
  text-align: left;
  white-space: normal;
}
.bookPick .bookArt {
  height: auto;
  aspect-ratio: 340/220;
}
.bookRow .bookActions button {
  min-height: 36px;
}
.notebooks .bookHead {
  row-gap: 6px;
}
.notebooks .bookFilter .bookJobs {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
}
.notebooks .bookJobs button:last-child {
  grid-column: 1/-1;
}
@media (max-width: 880px) {
  .bookFilter .bookJobs button {
    padding: 6px;
    font-size: var(--t-sm);
  }
  .bookFilter .bookMoney {
    display: flex;
    gap: 10px;
    justify-content: space-between;
  }
  .bookFilter .bookMoney input {
    width: 55%;
    font-size: var(--t-lg);
    margin: 0;
  }
}

.notebookLayout {
  display: grid;
  grid-template-columns: clamp(308px, 27%, 390px) minmax(0, 1fr);
  gap: 24px;
  align-items: start;
}
.bookFilter {
  display: grid;
  gap: 14px;
  min-width: 0;
}
.bookFilter h2 {
  font-size: var(--t-md);
}
.bookFilter input:not([type='checkbox']),
.bookFields select {
  width: 100%;
  min-width: 0;
}
.bookMoney input {
  font-size: var(--t-xl);
  font-weight: 700;
  margin-top: 6px;
  color: var(--signal);
}
.bookFields {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
}
.bookFields label,
.bookMoney,
.bookCheck,
.bookFilter details {
  font-size: var(--t-sm);
  color: var(--ink-2);
}
.bookFields select {
  display: block;
  margin-top: 6px;
  font-size: var(--t-sm);
  padding: 7px;
}
.bookCheck {
  display: flex;
  align-items: center;
  gap: 6px;
}
.bookFilter details {
  line-height: 1.65;
}
.bookFilter summary {
  cursor: pointer;
  color: var(--signal);
}
.bookResult {
  display: grid;
  min-width: 0;
  gap: 12px;
  grid-template-columns: minmax(0, 1fr);
}
.bookHead,
.bookActions .row,
.bookEdit {
  flex-wrap: wrap;
  gap: 12px;
}
.bookHead [aria-pressed='true'],
.bookActions [aria-pressed='true'] {
  color: var(--signal);
  font-weight: 700;
}
.bookPick {
  padding: clamp(20px, 2.25vw, 40px);
  display: grid;
  grid-template-columns: 1.35fr 1fr;
  background: linear-gradient(125deg, var(--surface) 5%, var(--signal-soft));
  border: 1px solid var(--line);
  border-radius: var(--r-lg);
  align-items: center;
}
.bookArt {
  width: 100%;
  max-height: 220px;
}
.bookArt g {
  transform-origin: center;
  transition: transform 0.25s;
}
.bookPick h2 {
  margin: 10px 0;
  line-height: 1.35;
  font-size: clamp(var(--t-lg), 2vw, var(--t-xl));
}
.bookPick p,
.bookRow p {
  color: var(--ink-2);
  line-height: 1.7;
}
.bookPrice {
  font-size: var(--t-xl);
  font-weight: 750;
  color: var(--signal);
  margin: 14px 0 4px;
}
.bookPrice small {
  font-size: var(--t-sm);
  font-weight: 500;
  color: var(--ink-2);
}
.bookRow {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: 12px;
  align-items: center;
}
.bookRow h3 {
  font-size: var(--t-md);
  margin: 6px 0;
  line-height: 1.45;
}
.bookRow a,
.bookRow p {
  font-size: var(--t-sm);
}
.bookActions {
  display: grid;
  justify-items: end;
  gap: 6px;
}
.bookActions strong {
  font-size: var(--t-lg);
}
.bookEdit {
  grid-column: 1/-1;
}
.bookEdit input {
  max-width: 100%;
}
.bookScroll {
  overflow: auto;
  max-height: 50vh;
}
.bookScroll th,
.bookScroll td {
  text-align: left;
  padding: 10px;
  white-space: normal;
  vertical-align: top;
  min-width: 130px;
}
.bookScroll th:first-child {
  min-width: 80px;
  background: var(--surface);
  position: sticky;
  left: 0;
}
.bookComparison,
.bookEmpty {
  min-width: 0;
}
@media (max-width: 920px) {
  .notebookLayout {
    grid-template-columns: minmax(0, 1fr);
    gap: 18px;
  }
  .bookFilter {
    gap: 9px;
  }
  .bookFields {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
  .bookRow {
    grid-template-columns: minmax(0, 1fr);
  }
  .bookActions {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    justify-content: space-between;
  }
}
@media (max-width: 600px) {
  .bookArt {
    display: none;
  }
  .bookPick {
    grid-template-columns: minmax(0, 1fr);
  }
  .bookFields {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .bookHead .push {
    margin-left: 0;
  }
  .bookFilter,
  .bookResult .surface {
    padding: 14px;
  }
}
</style>
