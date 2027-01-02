<script setup>
import Flagship from './Flagship.vue';
import BatchCheck from './BatchCheck.vue';
import { mainstream } from './segments.js';
const includeOther = ref(false);
import { stableLabel, moved } from './market.js';
import { useNarrow } from './screen.js';
const narrow = useNarrow();
const controls = ref(false);
const batch = computed(() => (narrow.value ? 8 : 30));
watch(batch, () => {
  limit.value = batch.value;
});
import { support, summary, seriesList } from './support.js';
import { computed, ref, watch } from 'vue';
import {
  catalog,
  picks,
  s,
  go,
  o,
  data,
  see,
  history,
  note,
  desk,
  manualPick,
  compareAdd,
  favorite,
  byId,
  daily,
  fillHistory,
  parts,
  gotoList,
} from './state';
import {
  cats,
  matchQuery,
  clean,
  names,
  rawURL,
  money,
  med,
  round,
  gpuSource,
  cpuSource,
  resolutions,
  trend,
  rates,
} from './engine';
const market = ref(s.page === 'market'),
  rank = s.page === 'rank',
  brands = s.page === 'brands';
if (rank && !['gpu', 'cpu'].includes(s.cat)) s.cat = 'gpu';
const type = ref(''),
  order = ref(market.value ? 'drop' : 'normal'),
  limit = ref(batch.value),
  cap = ref(''),
  shops = ref(false),
  only = ref(false),
  avail = ref(true),
  rt = ref(false),
  level = ref(o.res),
  cpuMode = ref('game'),
  mstat = ref(''),
  range = ref(''),
  side = ref(null);
const category = computed(() => catalog.value.filter((x) => x.cat === s.cat)),
  brandList = computed(() =>
    [
      ...new Set(
        category.value
          .map((x) => x.brand)
          .filter(
            (b) => b && !/未标品牌|二手|充新|冲新/.test(b) && !(s.cat === 'ram' && /^(Intel|AMD)$/i.test(b))
          )
      ),
    ].sort()
  );
const displayName = (name) => (name || '').replace(/\bRYzen/g, 'Ryzen');
const batchReport = ref(null);
const audit = computed(() =>
  batchReport.value?.catalog === data.value?.updated
    ? { at: batchReport.value.finished, models: batchReport.value.merchantModels }
    : data.value?.merchantAudit
);
function storePage(x) {
  s.sandbox = false;
  s.radarId = x.id;
  go('radar');
}
const list = computed(() =>
  category.value
    .filter(
      (x) =>
        moved(x, history, data.value, range.value) &&
        (!avail.value || x.price > 0) &&
        (!cap.value || (x.price > 0 && x.price <= +cap.value)) &&
        (!only.value || x.verified) &&
        (!shops.value || market.value || audit.value?.models?.[x.id]) &&
        (!type.value || x.brand === type.value) &&
        matchQuery(x, s.search) &&
        (!market.value ||
          range.value === 'review' ||
          (!x.custom && x.channel > 0 && !x.ask && !x.priceHold && !x.used && !x.bulk && !x.jump)) &&
        (!market.value ||
          !mstat.value ||
          (mstat.value === '低点'
            ? history[x.id]?.length >= 7 &&
              trend(history[x.id])?.low === x.channel &&
              trend(history[x.id])?.high !== x.channel
            : mstat.value === '上涨'
              ? x.dated?.delta > 0
              : x.dated?.delta < 0))
    )
    .sort(
      (a, b) =>
        ({
          low: (a.price || Infinity) - (b.price || Infinity),
          high: b.price - a.price,
          drop: delta(a) - delta(b),
          rise: delta(b) - delta(a),
          normal: +b.verified - +a.verified || a.price - b.price,
        })[order.value]
    )
);
const delta = (x) => (!x.custom && !x.ask ? x.dated?.delta || 0 : 0);
watch(
  [type, order, cap, shops, only, avail, mstat, range, () => s.search],
  () => (limit.value = batch.value)
);
const brandScores = computed(() => {
  const rows = brandList.value
    .map((n) => {
      let items = category.value.filter(
        (x) =>
          x.brand === n &&
          (includeOther.value || mainstream(x)) &&
          !x.used &&
          !x.bulk &&
          !x.jump &&
          !x.priceHold &&
          x.channel > 0 &&
          !x.ask
      );
      const prices = items.map((x) => x.channel);
      return {
        name: n,
        n: items.length,
        mid: med(prices),
        min: Math.min(...prices),
        max: Math.max(...prices),
        items,
        ...summary(items),
      };
    })
    .filter((x) => x.n > 0 && x.name !== '未标品牌')
    .sort((a, b) => b.n + b.checked - (a.n + a.checked) || b.eligible - a.eligible);
  const max = rows.length ? rows[0].n + rows[0].checked : 1;
  return rows.map((x) => ({
    ...x,
    ratio: (x.n + x.checked) / max,
    tier:
      x.n < 3
        ? '样本少'
        : (x.n + x.checked) / max >= 0.65
          ? '第一梯队'
          : (x.n + x.checked) / max >= 0.25
            ? '第二梯队'
            : '第三梯队',
  }));
});
const chosenBrand = ref('');
const currentBrand = computed(
  () => brandScores.value.find((x) => x.name === chosenBrand.value) || brandScores.value[0]
);
const highlights = computed(() => seriesList(currentBrand.value?.items || []));
function toggleMarket() {
  market.value = !market.value;
  order.value = market.value ? 'drop' : 'normal';
  mstat.value = '';
  limit.value = batch.value;
}
const activeFilters = computed(
  () =>
    [
      s.search.trim(),
      cap.value !== '' && cap.value != null,
      type.value,
      range.value,
      only.value,
      market.value ? mstat.value : avail.value,
      !market.value && shops.value,
    ].filter(Boolean).length
);
function clearFilters() {
  categoryChange(s.cat);
  range.value = '';
  only.value = false;
  avail.value = false;
  shops.value = false;
}
function categoryChange(k) {
  s.cat = k;
  s.search = '';
  limit.value = batch.value;
  cap.value = '';
  type.value = '';
  mstat.value = '';
}
function catalogFor(n) {
  s.search = n;
  go('parts');
}
const gpuRows = computed(() => {
  const groups = new Map();
  for (const x of picks.value.filter((x) => x.cat === s.cat && x.price && !x.used)) {
    let score =
      s.cat === 'cpu' ? (x.benchCPU ? x[cpuMode.value] : 0) : rates(x, { res: level.value, rt: rt.value });
    if (!score) continue;
    if (!groups.has(x.code) || x.price < groups.get(x.code).x.price)
      groups.set(x.code, { x, score, ratio: (score / x.price) * 1000 });
  }
  return Array.from(groups.values()).sort((a, b) =>
    order.value === 'ratio' ? b.ratio - a.ratio : b.score - a.score
  );
});
const featured = computed(
  () =>
    list.value.find(
      (x) => history[x.id]?.length >= 7 && trend(history[x.id]).high !== trend(history[x.id]).low
    ) ||
    list.value.find((x) => history[x.id]?.length >= 3) ||
    list.value[0]
);
const series = computed(() => (featured.value ? history[featured.value.id] || [] : []));
const change = computed(() => {
  const rows = category.value.filter(
    (x) => x.dated && x.channel && !x.used && !x.bulk && !x.jump && !x.priceHold
  );
  return [
    rows.filter((x) => x.dated.delta < 0).length,
    rows.filter((x) => x.dated.delta > 0).length,
    rows.filter((x) => x.dated.delta === 0).length,
  ];
});
const group = ref('RTX 5070 12GB');
const chips = computed(() => [...new Set(picks.value.filter((x) => x.cat === 'gpu').map((x) => x.code))]);
const family = computed(() =>
  picks.value
    .filter((x) => x.cat === 'gpu' && x.code === group.value && x.channel > 0 && !x.used)
    .sort((a, b) => a.channel - b.channel)
);
</script>
<template>
  <div class="max page">
    <div class="pagehead row">
      <div>
        <h1>硬件库</h1>
        <p>
          {{
            market
              ? '按报价日追踪变化。每个点都能回到同一条渠道记录。'
              : rank
                ? '同一套测试，同一种口径。点击型号查看关联报价。'
                : brands
                  ? '在同一品类比较品牌覆盖，再看具体产品的差别。'
                  : '先按类别缩小范围，点型号查详情，或选中多款对比。'
          }}
        </p>
      </div>
      <div class="push row pills">
        <button
          v-for="[key, n] in [
            ['parts', '配件'],

            ['rank', '天梯'],
            ['brands', '品牌'],
          ]"
          @click="
            s.search = '';
            go(key);
          "
          :class="{ active: s.page === key || (key === 'parts' && market) }"
        >
          {{ n }}
        </button>
      </div>
    </div>
    <div class="category">
      <button
        v-for="k in rank ? ['gpu', 'cpu'] : cats"
        :key="k"
        @click="categoryChange(k)"
        :class="{ active: s.cat === k }"
      >
        <Part :kind="k" />{{ names[k] }}
      </button>
    </div>
    <div class="disclaimer">
      <a href="https://diannaobaojia.com/" target="_blank" rel="noreferrer">电脑报价网 <ArrowUpRight /></a
      >　{{ data.date }} · 渠道参考价 / 未税 / 非最终售价。个人报价单独标识。<button
        @click="
          s.priceTab = 1;
          s.priceCat = s.cat;
          go('prices');
        "
        class="text"
      >
        第二份报价 <ChevronRight /></button
      ><button class="text push" v-if="!rank && !brands" @click="toggleMarket" :aria-pressed="market">
        {{ market ? '返回全部配件' : '查看本类涨跌' }}
      </button>
    </div>
    <BatchCheck
      v-if="!market && !rank && !brands && !data.liveDisabled && !data.container"
      @finished="(r) => (batchReport = r)"
      @filter="
        clearFilters();
        shops = true;
        controls = true;
      "
    />
    <template v-if="brands">
      <div class="grid2 alignStart">
        <div class="surface">
          <h2>样本覆盖梯队</h2>
          <label class="row"><input type="checkbox" v-model="includeOther" />包含老平台和专业型号</label>
          <p v-if="!brandScores.length">本品类没有符合筛选条件的报价。</p>
          <p class="guide">
            按有价样本数与已核规则数之和相对本类最高分排序。≥65% 为第一梯队，25% 至 65%
            为第二梯队，其余为第三梯队。少于三条不分级。仅说明本渠道的覆盖，不能推断质量、销量或售后好坏。
          </p>
          <button
            class="brandChoice"
            v-for="x in brandScores"
            :key="x.name"
            @click="chosenBrand = x.name"
            :aria-pressed="currentBrand?.name === x.name"
          >
            <div class="row">
              <b>{{ x.name }}</b><small>{{ x.tier }} · {{ x.n }} 条</small
              ><span class="push">中位 {{ money(x.mid) }}</span>
            </div>
            <div class="bar"><i :style="{ width: x.ratio * 100 + '%' }"></i></div>
            <small>{{ money(x.min) }} 至 {{ money(x.max) }}　·　{{ x.eligible }} 款参与自动筛选</small>
          </button>
        </div>
        <div class="surface" v-if="currentBrand">
          <div class="row">
            <h2>{{ currentBrand.name }} · {{ names[s.cat] }}</h2>
            <small v-if="currentBrand.items.some((x) => x.inferredBrand)"
              >部分品牌按 AG 系列型号推定，原始品牌字段为空，购买前请核对。</small
            >
            <button class="text push" @click="catalogFor(currentBrand.name)">查型号 <ArrowRight /></button>
          </div>
          <p class="gapTop">
            渠道有价 {{ currentBrand.n }} 款，已建规则 {{ currentBrand.checked }} 款，另有
            {{ currentBrand.links }} 个外部规格来源。
          </p>
          <div v-if="highlights.length" class="brandLines">
            <p v-for="[name, n] in highlights">
              {{ name }}<b>{{ n }}</b>
            </p>
          </div>
          <div class="guide">
            <b>买前核对售后</b>
            <p>
              {{
                support[currentBrand.name]?.note ||
                '请确认保修年限、是否支持个人送保和凭证要求。本站尚未核实该品牌的售后入口。'
              }}
            </p>
            <a
              v-if="support[currentBrand.name]"
              class="text"
              :href="support[currentBrand.name].url"
              target="_blank"
              rel="noreferrer"
              >厂商保修说明 <ArrowUpRight
            /></a>
          </div>
          <div class="rule" />
          <template v-if="s.cat === 'gpu'">
            <h2>同芯片，差在哪？</h2>
            <label class="stack"
              >显卡核心和容量<select v-model="group">
                <option v-for="q in chips">{{ q }}</option>
              </select></label
            >
            <div class="model" v-for="(x, i) in family">
              <button class="product" @click="see(x)">
                <Part kind="gpu" /><b>{{ x.name }}</b>
              </button>
              <div class="row">
                <strong>{{ money(x.channel) }}</strong><span>{{
                  i
                    ? '比最低多 ' +
                      money(x.channel - family[0].channel) +
                      '（+' +
                      round(100 * (x.channel / family[0].channel - 1)) +
                      '%）'
                    : '已核型号渠道最低'
                }}</span
                ><button class="text push" @click="compareAdd(x)"><Scale />对比</button>
              </div>
              <p>{{ x.length }} mm · {{ x.pins }} · 选配电源下限 {{ x.power }} W</p>
            </div>
            <p class="guide">
              有同条件数据的型号按同一核心与显存版本共用测试基准。差价还可能来自尺寸、供电、外观和售后。没有同环境的噪声、温度和保修证据时，无法据此判断谁更好。
            </p>
          </template>
          <template v-else>
            <h3>同一品牌，逐款看</h3>
            <p class="fine">先列有规格规则的型号。不同版本的中位价不能代表品牌溢价。</p>
            <button
              v-for="v in [...currentBrand.items]
                .sort((a, b) => Number(b.verified) - Number(a.verified) || a.channel - b.channel)
                .slice(0, 5)"
              class="brandChoice"
              @click="see(v)"
            >
              <span class="row"
                ><span>{{ v.title }}</span
                ><b class="push">{{ money(v.channel) }}</b></span
              >
              <small>{{ v.spec || '具体规格请向商家核对' }}</small>
            </button>
          </template>
          <button class="more" @click="go('learn')">怎么向商家确认售后 <ArrowRight /></button>
        </div>
      </div>
    </template>
    <template v-else-if="rank">
      <div class="surface">
        <div class="row pills">
          <template v-if="s.cat === 'gpu'"
            ><button v-for="(k, i) in resolutions" @click="level = i" :class="{ active: level === i }">
              {{ k }}</button
            ><label><input type="checkbox" v-model="rt" />光线追踪</label></template
          >
          <template v-else
            ><button @click="cpuMode = 'game'" :class="{ active: cpuMode === 'game' }">1080p 游戏</button
            ><button @click="cpuMode = 'multi'" :class="{ active: cpuMode === 'multi' }">
              多线程应用
            </button></template
          >
          <select v-model="order" class="push" aria-label="天梯排序">
            <option value="normal">按性能</option>
            <option value="ratio">按每千元表现</option>
          </select>
        </div>
        <p class="guide">
          {{
            s.cat === 'gpu'
              ? "Tom's Hardware 2026，Ultra 画质综合测试，按核心对齐，不含帧生成。各厂商版本可能有差异。"
              : "Tom's Hardware 2026，同一套件内相对百分比。只显示可核实的对应型号。"
          }}
          价格取对应样本中有价的最低项，条长表示本页相对水平。<a
            :href="s.cat === 'gpu' ? gpuSource : cpuSource"
            target="_blank"
            rel="noreferrer"
            >测试方法与环境 <ArrowUpRight
          /></a>
        </p>
        <div v-for="(e, i) in gpuRows" class="rankrow">
          <button class="row full" @click="see(e.x)">
            <small>{{ i + 1 }}</small><b>{{ e.x.code }}</b
            ><span>{{ money(e.x.price) }}{{ e.x.custom ? ' 个人' : '' }}</span
            ><strong class="push">{{ e.score }} {{ s.cat === 'gpu' ? 'FPS' : '%' }}</strong
            ><span class="fine">每千元 {{ round(e.ratio) }}</span
            ><ChevronRight />
          </button>
          <div class="bar">
            <i
              :style="{
                width:
                  ((order === 'ratio' ? e.ratio : e.score) /
                    (order === 'ratio' ? gpuRows[0].ratio : gpuRows[0].score)) *
                    100 +
                  '%',
              }"
            ></i>
          </div>
        </div>
      </div>
    </template>
    <template v-else>
      <div v-if="market && featured" class="markethead surface">
        <div>
          <small>当前分类 · 仅比较同款最近两个有价日</small>
          <h2>{{ names[s.cat] }}</h2>
          <div class="row counts">
            <span class="fall">↓ {{ change[0] }} 降价</span><span class="rise">↑ {{ change[1] }} 上涨</span
            ><span>{{ change[2] }} 持平</span>
          </div>
          <button class="product" @click="see(featured)">
            <Part :kind="s.cat" />
            <div>
              <b>{{ featured.title }}</b>
              <p>{{ money(featured.price) }} · {{ series.length }} 个观测日</p>
            </div>
          </button>
        </div>
        <Chart :points="series" />
      </div>
      <div class="filters row" :class="{ folded: narrow && !controls }">
        <button
          class="outline foldToggle"
          v-if="narrow"
          @click="controls = !controls"
          :aria-expanded="controls"
        >
          <SlidersHorizontal />{{ controls ? '收起筛选' : '筛选和排序' }} · {{ list.length }}
        </button>
        <div class="searchbox">
          <Search /><input
            type="search"
            v-model="s.search"
            placeholder="输入型号或参数…"
            aria-label="查找型号"
          />
        </div>
        <select v-model="type" aria-label="厂商">
          <option value="">所有厂商</option>
          <option v-for="b in brandList">{{ b }}</option></select
        ><input type="number" min="0" v-model="cap" placeholder="最高价" aria-label="最高价" /><select
          v-model="order"
          aria-label="排序"
        >
          <option value="normal">选配型号优先</option>
          <option value="low">价格从低到高</option>
          <option value="high">价格从高到低</option>
          <option value="drop">降价优先</option>
          <option value="rise">涨价优先</option>
        </select>
        <select v-model="range" aria-label="变动时间">
          <option value="">不限变动时间</option>
          <option value="batch">本批涨跌</option>
          <option value="review">价格待复核</option>
          <option value="short">不足 14 个报价日</option>
          <option value="week">近 7 天有变动</option>
        </select>
        <select v-if="market" v-model="mstat" aria-label="筛选价格变化">
          <option value="">全部变化</option>
          <option>降价</option>
          <option>上涨</option>
          <option>低点</option>
        </select>
        <label><input v-model="only" type="checkbox" />有选配规则</label
        ><label v-if="!market"><input type="checkbox" v-model="avail" />仅有价</label
        ><label v-if="!market && audit?.at"><input type="checkbox" v-model="shops" />有商家比价记录</label
        ><button v-if="activeFilters && list.length" class="text" @click="clearFilters">
          清除筛选（{{ activeFilters }}）</button
        ><small class="push" aria-live="polite">{{ list.length }} 条</small>
      </div>
      <p v-if="shops && !market" class="fine">
        依据
        {{ audit?.at?.slice(0, 10) }} 的商家和供货报价记录筛选。列表金额仍按清单口径展示，打开单品后重新查价。
      </p>
      <div
        v-if="!market && s.cat === 'gpu' && (!s.search.trim() || s.search.includes('5090'))"
        class="guide gapTop"
      >
        <strong>RTX 5090 FE · 32 GB</strong>
        <span>公版规格单独试配，不计入渠道报价数量。</span>
        <Flagship />
      </div>
      <div class="surface tablewrap">
        <div v-for="x in list.slice(0, limit)" class="catalogrow" :key="x.id">
          <button class="product" @click="see(x)">
            <Part :kind="x.cat" />
            <div>
              <b>{{ displayName(x.name) }}</b>
              <p>
                {{ x.brand }} ·
                {{ x.derived && !x.auto ? '部分规格 · 仅手选' : x.verified ? '可查适配' : '报价条目' }}
                {{
                  x.used ? '· 拆封或成色待核' : x.bulk ? '· 工包，需核保修' : x.jump ? '· 大幅变价待核' : ''
                }}
              </p>
            </div>
          </button>
          <div class="brief" :class="{ shopLink: shops && !market }">
            <button
              v-if="shops && !market"
              class="text"
              @click="storePage(x)"
              :aria-label="(data.liveDisabled ? '查看历史 ' : '查商家价 ') + x.name"
            >
              {{ data.liveDisabled ? '查看历史' : '查商家价' }} <ChevronRight />
            </button>
            <span v-else>{{ x.spec || '参数待补' }}</span><small v-if="x.length"
              >{{ x.length }} mm · {{ x.pins }}</small
            >
          </div>
          <Chart :points="history[x.id]" v-if="history[x.id]?.length > 1" mini /><button
            class="fine"
            v-else
            @click="see(x)"
          >
            查看历史
          </button>
          <button
            class="tagprice"
            @click="see(x)"
            :title="
              !x.custom && x.dated ? '较 ' + x.dated.day + ' 的 ' + money(x.dated.price) : '查看报价依据'
            "
          >
            <b>{{ x.price ? money(x.price) : x.ask || '询价' }}</b><small
              :class="delta(x) > 0 ? 'rise' : delta(x) < 0 ? 'fall' : ''"
              >{{ x.priceHold ? '须复核' : x.custom ? '个人报价' : stableLabel(x, history[x.id]) }}</small
            >
          </button>
          <div class="actions">
            <button title="收藏" @click="favorite(x)">
              <Heart :fill="desk.favorites.includes(x.id) ? 'currentColor' : 'none'" /></button
            ><button title="加入对比" @click="compareAdd(x)" :class="{ positive: s.compare.includes(x.id) }">
              <Scale /></button
            ><button
              class="soft"
              :disabled="!x.price"
              @click="
                manualPick(x);
                go('build');
              "
            >
              {{ parts[x.cat]?.id === x.id ? '已选' : '选用' }}
            </button>
          </div>
        </div>
        <div class="blank" v-if="!list.length">
          <h3>当前条件没有匹配结果</h3>
          <button class="text" @click="clearFilters">清除筛选</button>
        </div>
        <button v-else-if="list.length > limit" class="text full pad" @click="limit += batch">
          继续显示 {{ Math.min(batch, list.length - limit) }} 项
        </button>
      </div></template
    >
  </div>
</template>
<style scoped>
.brandChoice {
  width: 100%;
  display: block;
  padding: 14px 12px;
  border-bottom: 1px solid var(--line);
  text-align: left;
  overflow-wrap: anywhere;
}
.brandChoice[aria-pressed='true'],
.brandChoice:hover {
  background: var(--brand-warm-soft);
  border-radius: var(--r-sm);
  color: var(--brand-warm-ink);
}
.brandLines {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
  margin-top: 16px;
}
.brandLines p {
  display: flex;
  justify-content: space-between;
  padding: 6px 2px;
  border-bottom: 1px solid var(--line);
  color: var(--mute);
  font-size: var(--t-base);
}
.brandLines b {
  color: var(--ink);
}
@media (max-width: 720px) {
  .catalogrow .brief.shopLink {
    display: flex;
    align-items: center;
    justify-content: space-between;
    grid-column: 1/-1;
    grid-row: 3;
  }
}
</style>
