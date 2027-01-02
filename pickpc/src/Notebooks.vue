<script setup>
import { useNarrow } from './screen';
import { computed, ref, watch } from 'vue';
import { desk, go, note, download, queue, flush } from './state';
import { money } from './engine';
import { validUnit } from './input';
import { MAX_BUDGET } from './budget';
import { notebooks, jobs, rankNotebooks, notebookDefaults } from './notebooks';
import BudgetSlider from './BudgetSlider.vue';
import { Heart, Check, ArrowUpRight, SlidersHorizontal, Scale, RotateCcw, Download } from 'lucide-vue-next';
const store = desk.books,
  f = store.filters;
store.visited = true;
const narrow = useNarrow();
const filtersVisible = ref(
  !!(f.search || f.os || f.gpu || f.size || f.weight || f.ram || f.disk || f.allowPast || f.allowEdu)
);
const saved = ref(false);
const personalRows = computed(() => notebooks.filter((x) => prices[x.id]));
function undoPrice(x) {
  delete prices[x.id];
  queue();
  flush();
  note('已恢复原参考价。');
}
function weight(x) {
  return x.kg ? x.kg + ' kg' + (x.weightFrom ? ' 起' : '') : '未核实';
}
function pickJob(i) {
  f.job = i;
  saved.value = false;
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
          x.disk >= first.value.disk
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
const result = computed(() => rankNotebooks(f, prices));
const rows = computed(() =>
  saved.value
    ? notebooks.filter((x) => store.favorites.includes(x.id)).map(withPrice)
    : budgetOk.value
      ? result.value.ok
      : []
);
const first = computed(() => rows.value[0]);
const compare = computed(() =>
  store.compared
    .map((id) => notebooks.find((x) => x.id === id))
    .filter(Boolean)
    .map(withPrice)
);
const edit = ref(''),
  amount = ref(''),
  warning = ref('');
function withPrice(x) {
  return { ...x, paid: prices[x.id] || x.price, personal: !!prices[x.id] };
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
  edit.value = x.id;
  amount.value = prices[x.id] || '';
  warning.value = '';
}
function savePrice(x) {
  if (amount.value === '') delete prices[x.id];
  else if (!validUnit(amount.value)) {
    warning.value = '请填写正数，最多两位小数，或留空恢复参考价。';
    return;
  } else prices[x.id] = Number(amount.value);
  queue();
  flush();
  edit.value = '';
  note('已按本机报价重新筛选。');
}
function clear() {
  const budget = budgetOk.value ? f.budget : 8000;
  Object.assign(f, notebookDefaults, { budget, job: f.job });
  saved.value = false;
  edit.value = '';
}
function explain(x) {
  const reason = [
    x.ram >= 32 ? '适合多开表格和应用' : '适合普通文档与网课',
    x.kg ? weight(x) + '，可按通勤负担取舍' : x.size < 15 ? '小屏机身，重量待核' : '大屏便于并排看文档',
    x.gpu + ' 笔记本显卡，购买前核对整机功耗限制',
    x.disk >= 1024 ? '至少 1 TB，便于暂存视频素材' : '建议为素材预留外置存储',
    x.os === 'macOS' ? '统一内存可供本地推理，不能运行 CUDA' : '适用于 CUDA 软件，请按模型核对实际显存',
  ];
  return reason[f.job];
}
function trade(x) {
  if (x.ram < 16) return '内存不足 16 GB，多开需谨慎';
  if (x.key === 'past') return '旧款活动样本，请先确认是否仍有货';
  if (x.key === 'edu') return '教育活动须核对资格和库存';
  if (x.os === 'macOS') return '先确认专业软件支持 macOS';
  return x.gpu.startsWith('RTX') ? '关注满载噪音和适配器重量' : '大型游戏及 GPU 渲染需另核显卡';
}
const specs = [
  ['预算参考', (x) => money(x.paid)],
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
  compare.value.length > 1
    ? Math.max(...compare.value.map((x) => x.paid)) - Math.min(...compare.value.map((x) => x.paid))
    : 0
);
function exportList() {
  const arr = compare.value.length ? compare.value : rows.value;
  const lines = arr
    .map((x) =>
      [x.name, ...specs.map(([k, show]) => k + ' ' + show(x)), x.url, x.specs].filter(Boolean).join('\n')
    )
    .join('\n\n');
  download(
    '装机雷达 · 笔记本选购\n公开样本核对日 2027-01-02。活动及首发价格仅供对照。\n\n' + lines,
    '笔记本选购对照.txt'
  );
}
watch(
  () => f.job,
  () => {
    saved.value = false;
  }
);
</script>
<template>
  <div class="max page notebooks">
    <div class="row pagehead">
      <div>
        <h1>笔记本选购</h1>
        <p>按整机筛选，直接比较你要带走的那一台。</p>
      </div>
      <button class="outline push" @click="go('home')">返回台式机装机</button>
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
        <button
          class="outline"
          v-if="narrow"
          @click="filtersVisible = !filtersVisible"
          :aria-expanded="filtersVisible"
        >
          <SlidersHorizontal />{{ filtersVisible ? '收起筛选' : '系统、尺寸与更多筛选' }}
        </button>
        <div v-show="!narrow || filtersVisible" class="bookMore">
          <div class="bookFields">
            <label
              >操作系统<select v-model="f.os">
                <option value="">不限系统</option>
                <option>Windows</option>
                <option>macOS</option>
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
                <option value="5090">RTX 5090 移动版</option>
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
          <input
            type="search"
            v-model.trim="f.search"
            placeholder="品牌、型号或处理器"
            aria-label="搜索笔记本"
          />
          <label class="bookCheck"><input type="checkbox" v-model="f.allowEdu" />纳入教育活动价</label>
          <label class="bookCheck"><input type="checkbox" v-model="f.allowPast" />纳入往期促销机型</label>
          <details v-if="personalRows.length">
            <summary>管理个人价（{{ personalRows.length }}）</summary>
            <div v-for="x in personalRows" class="bookRestore">
              {{ x.name }} · {{ money(prices[x.id]) }}
              <button class="text" @click="undoPrice(x)">恢复参考价</button>
            </div>
          </details>
          <details>
            <summary>如何挑选和核价？</summary>
            <p>
              按用途比较内存、硬盘、屏幕、便携和图形能力。相近条件下考虑预算利用率。游戏限 RTX 机型，本地 AI
              还允许 24 GB 起的 Mac。具体软件、显存、功耗、接口与库存请逐项确认。
            </p>
            <p>
              重量缺失时按尺寸粗分便携性，不推算重量。官方标价、活动价与首发起价均为公开样本，不能保证现在有货。可按本人报价重算。
            </p>
          </details>
        </div>
      </aside>
      <section class="bookResult">
        <div class="bookHead row">
          <button class="text" :aria-pressed="!saved" @click="saved = false">
            符合条件 {{ budgetOk ? result.ok.length : 0 }}</button
          ><button class="text" :aria-pressed="saved" @click="saved = true">
            <Heart />收藏 {{ store.favorites.length }}
          </button>
          <select v-if="!saved" v-model="f.sort" class="push" aria-label="笔记本排序">
            <option value="fit">用途优先</option>
            <option value="price">价格从低到高</option>
            <option value="near">最接近预算</option>
          </select>
          <button class="text" :disabled="!rows.length && !compare.length" @click="exportList">
            <Download />导出{{ compare.length ? '对比' : '清单' }}
          </button>
        </div>
        <p v-if="!saved && f.gpu === '5090' && !f.allowEdu && !rows.length" class="fine">
          仅筛选笔记本移动版。桌面 RTX 5090 FE 请返回台式机装机页，自行核实显卡报价。
        </p>
        <p class="fine">
          2027-01-02 核对的 {{ notebooks.length }} 个公开配置 · 价格以各项注明的口径为准，未含个人优惠。
        </p>
        <div v-if="compare.length" class="surface bookComparison">
          <div class="row">
            <h3><Scale /> 对比 {{ compare.length }} / 3</h3>
            <strong v-if="compare.length > 1">最大差价 {{ money(extra) }}</strong
            ><small v-else>再选一台查看差异</small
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
        <div v-if="saved" class="fine">正在查看全部已收藏机型，含筛选范围之外的配置。</div>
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
            <small>{{ first.personal ? '本机个人报价' : first.source + ' · ' + first.basis }}</small>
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
          <h2>{{ saved ? '还没有收藏笔记本' : '当前条件下没有整机样本' }}</h2>
          <p v-if="saved">返回符合条件的列表，点击心形即可收藏。</p>
          <p v-else-if="result.above && budgetOk">
            最接近的是 {{ result.above.name }}，还差 {{ money(result.above.paid - f.budget) }}。<button
              class="text"
              @click="f.budget = result.above.paid"
            >
              调至 {{ money(result.above.paid) }}
            </button>
          </p>
          <p v-else>请核对系统与显卡条件，或放宽尺寸与内存要求。</p>
          <p v-if="!saved && f.gpu === '5090' && !f.allowEdu">
            本批 5090 移动版仅有教育活动样本，需符合活动条件。
          </p>
          <button v-if="!saved && !f.allowPast" class="text" @click="f.allowPast = true">
            查看往期促销样本
          </button>
          <button class="outline" @click="clear">重置筛选</button>
          <button v-if="!saved && !f.allowEdu" class="text" @click="f.allowEdu = true">
            查看教育活动样本
          </button>
        </div>
        <article v-for="x in rows" :key="x.id" class="surface bookRow">
          <div>
            <small
              >{{ x.source }}　{{ x.os }}　{{ x.size }}″ {{ x.display }}
              {{ x.kg ? ' · ' + weight(x) : '' }}</small
            >
            <h3>{{ x.name }}</h3>
            <p>{{ x.cpu }}　{{ x.ram }} GB 内存　{{ disk(x) }} SSD　{{ x.gpu }}</p>
            <a :href="x.url" target="_blank" rel="noreferrer"
              >{{ x.basis }} {{ money(x.price) }} <ArrowUpRight /></a
            >　<a v-if="x.specs" :href="x.specs" target="_blank" rel="noreferrer">规格</a>
          </div>
          <div class="bookActions">
            <strong>{{ money(x.paid) }}</strong><small v-if="x.personal">我的报价</small>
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
              placeholder="留空恢复参考价"
              aria-label="笔记本到手价"
            /><button class="soft">应用个人价</button
            ><button type="button" class="text" @click="edit = ''">取消</button
            ><span role="alert">{{ warning }}</span>
          </form>
        </article>
      </section>
    </div>
  </div>
</template>
<style scoped>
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
