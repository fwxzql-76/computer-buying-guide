<script setup>
import { ask } from './confirmation';
import { readTextFile, sumYuan } from './input.js';
import { readBackup } from './backup.js';
import GuideMode from './GuideMode.vue';
import { fromCsv, personalTemplate, importImpact } from './offers.js';
import { busy, sync, refresh, feed, toggleAuto, pulse, clockLabel } from './priceSync.js';
import { ref, computed, watch } from 'vue';
import {
  data,
  s,
  desk,
  go,
  byId,
  api,
  note,
  see,
  manualPick,
  favorite,
  flush,
  queue,
  decode,
  download,
  useBuild,
  importBuild,
  share,
  saveLocalPrice,
  status,
  replaceDesk,
  snap,
  currentPrices,
  boot,
} from './state';
import { cats, names, money, round, scenes, benefit, cost, rawURL } from './engine';
const opened = ref(false),
  recentChecks = ref([]),
  lastSchedule = ref(null),
  checkMessage = ref('');
async function readChecks() {
  if (!opened.value) return;
  try {
    const audit = await api('sync-log');
    recentChecks.value = audit.events;
    lastSchedule.value = audit.schedule;
    checkMessage.value = recentChecks.value.length ? '' : '尚未发起本机核价。随包快照的核对时间见上方。';
  } catch {
    checkMessage.value = '暂时无法读取本机核价记录。';
  }
}
watch(() => [opened.value, feed.value.finished], readChecks);
async function closeApp() {
  if (
    !(await ask(
      '停止本机服务',
      '停止服务',
      '将停止装机雷达本机服务，所有已打开的页面都会断开。下次双击启动装机雷达即可。'
    ))
  )
    return;
  try {
    queue();
    await flush();
    if (status.value.startsWith('未保存')) return note('当前修改尚未保存，请先导出备份。');
    await api('close', {});
    s.error = '本机服务已停止。请双击「启动装机雷达.cmd」重新打开。';
    data.value = null;
  } catch (e) {
    note(e.message);
  }
}
const selected = ref(desk.builds.length >= 2 ? desk.builds.slice(0, 2).map((t) => t.id) : []),
  upload = ref(),
  jsonFile = ref(),
  logs = ref('');
const onlyDiff = ref(false);
const isDiff = (k) =>
  new Set(active.value.map((b) => [b.ids?.[k], b.prices?.[k], b.own?.[k]].join('/'))).size > 1;
const reprice = (b) => {
  const purchase = Object.entries(b.ids).filter(([k, id]) => b.own?.[k] !== id);
  if (purchase.some(([, id]) => !byId.value[id]?.price)) return null;
  return sumYuan(purchase.map(([, id]) => byId.value[id].price));
};
const active = computed(() => selected.value.map((k) => desk.builds.find((x) => x.id === k)).filter(Boolean));
const alerts = computed(() => Object.entries(desk.alerts).filter(([k]) => byId.value[k]));
const favorites = computed(() => desk.favorites.map((k) => byId.value[k]).filter(Boolean));
const waiting = computed(() =>
  alerts.value.filter(
    ([k, v]) => !byId.value[k]?.priceHold && byId.value[k]?.channel > 0 && byId.value[k].channel <= +v
  )
);
async function forget(b) {
  if (
    !(await ask(
      '删除已存方案',
      '删除方案',
      '删除「' + b.title + '」？其他清单和当前工作台不变，删除后 5 秒内可撤销。',
      true
    ))
  )
    return;
  const at = desk.builds.findIndex((x) => x.id === b.id),
    wasSelected = selected.value.includes(b.id);
  if (at < 0) return;
  desk.builds = desk.builds.filter((x) => x.id !== b.id);
  note('已删除此版本', () => {
    if (desk.builds.some((x) => x.id === b.id)) return note('清单已存在');
    desk.builds.splice(at, 0, b);
    if (wasSelected && selected.value.length < 3) selected.value.push(b.id);
    note('已恢复清单');
  });
  selected.value = selected.value.filter((id) => id !== b.id);
}
async function loadFile(e, pricing = false) {
  try {
    const f = e.target.files[0];
    if (!f) return;
    if (f.size > 2000000) throw Error('文件限 2 MB');
    if (!pricing) {
      importBuild(JSON.parse(await f.text()));
      return;
    }
    const raw = await readTextFile(f);
    const prices = fromCsv(raw, byId.value);
    const { updates, added, replaced, same, unchanged } = importImpact(prices, byId.value, desk.custom);
    const count = added + replaced;
    const text =
      '新增 ' +
      added +
      ' 条，覆盖 ' +
      replaced +
      ' 条。与渠道同价 ' +
      same.length +
      ' 条、个人价未变 ' +
      unchanged.length +
      ' 条，均跳过。';
    if (!count) {
      logs.value = text;
      return;
    }
    const details = Object.entries(updates).map(
      ([id, v]) =>
        byId.value[id].title +
        '　' +
        money(currentPrices.value[id] ?? byId.value[id].channel) +
        ' → ' +
        money(v)
    );
    if (
      !(await ask(
        '导入个人价',
        '确认导入',
        text + '只有下列型号会固定使用个人价，渠道历史不变。',
        false,
        details
      ))
    )
      return;
    for (const id of Object.keys(updates)) delete desk.offerKeys[id];
    Object.assign(desk.custom, updates);
    logs.value = '已导入 ' + count + ' 条。' + text;
  } catch (e) {
    note(e.message);
  } finally {
    e.target.value = '';
  }
}
const exportCSV = () => download(personalTemplate(byId.value), '个人报价模板.csv', 'text/csv');
async function clearPrices() {
  const ids = Object.keys(desk.custom);
  if (
    !ids.length ||
    !(await ask(
      '恢复全部渠道价',
      '恢复渠道价',
      '将清除 ' + ids.length + ' 条固定个人价，恢复随渠道更新。保留门店报价，操作无法撤销，请先备份。',
      true
    ))
  )
    return;
  desk.custom = {};
  desk.offerKeys = {};
  logs.value = '已恢复全部渠道价。';
}
const recovery = ref();
const restoring = ref(false);
function backup() {
  download(
    JSON.stringify({ format: 'radar-backup-v1', desk: { ...desk, last: snap() } }),
    '装机雷达个人清单备份.json',
    'application/json'
  );
}
async function restoreFile(e) {
  try {
    const f = e.target.files?.[0];
    if (!f || restoring.value) return;
    if (f.size > 3500000) throw Error('请选择小于 3.5 MB 的个人备份。');
    const next = readBackup(await f.text());
    const n = Object.values(next.stores).reduce((s, rows) => s + rows.length, 0);
    if (
      !(await ask(
        '恢复个人备份',
        '替换本机数据',
        '恢复这份备份的 ' +
          next.builds.length +
          ' 个已存方案、' +
          n +
          ' 笔报价和偏好？将替换本机当前清单与个人数据。无法直接撤销，请先导出旧备份。',
        true
      ))
    )
      return;
    restoring.value = true;
    await replaceDesk(next);
  } catch (err) {
    note(err instanceof SyntaxError ? '文件不是有效的个人 JSON 备份。' : err.message);
  } finally {
    restoring.value = false;
    e.target.value = '';
  }
}
function saveCopy(b) {
  download(
    JSON.stringify(share(b.ids, b.pref, b.own, b.appearance), null, 2),
    '装机雷达分享.json',
    'application/json'
  );
}
</script>
<template>
  <div class="max page" v-if="s.page === 'saved'">
    <div class="pagehead row">
      <div>
        <h1>我的清单</h1>
        <p>每次保存都留下一份独立快照。可同时选择两到三份，比较用料和价格变化。</p>
      </div>
      <button class="outline push" @click="jsonFile.click()"><Upload />导入 JSON</button
      ><input ref="jsonFile" type="file" accept=".json" hidden @change="loadFile($event)" /><button
        class="primary"
        @click="go('build')"
      >
        去装机 <ArrowRight />
      </button>
    </div>
    <div v-if="desk.books.favorites.length" class="surface row">
      <strong>已收藏 {{ desk.books.favorites.length }} 款笔记本</strong
      ><button class="text push" @click="go('notebooks')">查看笔记本</button>
    </div>
    <div class="surface" v-if="waiting.length">
      <h3>已经达到目标价</h3>
      <button v-for="[k, v] in waiting" @click="see(byId[k])" class="text">
        {{ byId[k].title }}　{{ money(byId[k].channel) }} ≤ {{ money(v) }}
      </button>
    </div>
    <div v-if="!desk.builds.length" class="blank surface">
      <Bookmark />
      <h3>留住第一份清单</h3>
      <p>到工作台点「保存配置」，就能在这里重开、分享和对比。</p>
      <button class="soft" @click="go('auto')">帮我配一台</button>
    </div>
    <div class="surface gapTop" v-else>
      <div class="rankrow row" v-for="b in desk.builds">
        <input
          v-if="desk.builds.length >= 2"
          type="checkbox"
          :aria-label="'对比' + b.title"
          v-model="selected"
          :value="b.id"
          :disabled="selected.length >= 3 && !selected.includes(b.id)"
        />
        <div class="grow">
          <b>{{ b.title }}</b>
          <p class="fine">
            {{ b.date }} · {{ scenes[b.pref.use] }} · {{ byId[b.ids.cpu]?.code || '待选' }} /
            {{ byId[b.ids.gpu]?.code || '无独显' }}
          </p>
          <details class="savedParts">
            <summary>查看明细（{{ Object.keys(b.ids || {}).length }} 件）</summary>
            <div class="savedPartsList">
              <div v-for="[k, id] in Object.entries(b.ids || {})" :key="k">
                <span>{{ names[k] || k }}</span>
                <b>{{ byId[id]?.title || id }}</b>
                <small>{{ b.own?.[k] ? '已有' : money(b.prices?.[k] ?? byId[id]?.price) }}</small>
              </div>
            </div>
          </details>
        </div>
        <strong>{{ money(b.cost) }}</strong><button class="soft" @click="useBuild(b)">载入工作台</button
        ><button @click="saveCopy(b)" title="导出分享文件"><Download /></button
        ><button @click="forget(b)" title="删除此版本"><Trash2 /></button>
      </div>
      <p v-if="desk.builds.length === 1" class="fine savedHint">
        再保存 1 份配置方案，即可开启多版本用料与价格并排对照。
      </p>
      <div v-if="active.length >= 2" class="gapTop">
        <div class="row">
          <h3>版本对照</h3>
          <label class="push"><input type="checkbox" v-model="onlyDiff" />只看差异</label>
        </div>
        <p class="fine">
          价差相对第一列。当前重算按最新可用渠道价和已采用的个人价，不计已有配件。缺价时不计算总额。
        </p>
        <div class="versions">
          <table>
            <thead>
              <tr>
                <th>已存方案</th>
                <th v-for="b in active">{{ b.title }}</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <th>保存时</th>
                <td v-for="(b, i) in active">
                  <b>{{ money(b.cost) }}</b><small v-if="i"
                    >{{ b.cost > active[0].cost ? '+' : '' }}{{ money(b.cost - active[0].cost) }}</small
                  >
                </td>
              </tr>
              <tr>
                <th>按当前价</th>
                <td v-for="b in active">
                  <b>{{ money(reprice(b)) }}</b><small>{{
                    reprice(b) == null
                      ? '有配件已缺价'
                      : '较保存时 ' + (reprice(b) > b.cost ? '+' : '') + money(reprice(b) - b.cost)
                  }}</small>
                </td>
              </tr>
              <tr
                v-for="k in cats.filter((k) => active.some((b) => b.ids[k]) && (!onlyDiff || isDiff(k)))"
                :class="{ different: isDiff(k) }"
              >
                <th>{{ names[k] }}</th>
                <td v-for="b in active">
                  <span>{{ byId[b.ids[k]]?.title || b.ids[k] || '—' }}</span><small v-if="b.ids[k]">{{
                    b.own?.[k] ? '已有' : money(b.prices?.[k])
                  }}</small>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </div>
    <div class="lineTitle"><h2>关注的配件</h2></div>
    <div class="surface">
      <p v-if="!favorites.length">点硬件旁的心形图标即可收藏。</p>
      <div v-for="x in favorites" class="row rankrow">
        <button class="product grow" @click="see(x)"><Part :kind="x.cat" />{{ x.title }}</button
        ><b>{{ money(x.price) }}</b
        ><button @click="favorite(x)" aria-label="取消收藏"><Heart fill="currentColor" /></button>
      </div>
    </div>
    <div class="lineTitle">
      <h2>我的到价提醒</h2>
      <small>按每次同步后的未税渠道价核对，仅在站内显示。</small>
    </div>
    <div class="surface">
      <p v-if="!alerts.length">在商品详情设置目标价格。</p>
      <div v-for="[k, v] in alerts" class="row rankrow">
        <button class="text grow" @click="see(byId[k])">{{ byId[k].title }}</button><span
          >目标 {{ money(v) }} · 渠道 {{ money(byId[k]?.channel) }}</span
        ><button @click="delete desk.alerts[k]"><X /></button>
      </div>
    </div>
  </div>
  <div class="max page" v-else>
    <div class="pagehead">
      <h1>偏好与数据</h1>
      <p>清单保存在本机。自动核价只请求公开目录，不会发送个人清单。</p>
    </div>
    <div class="grid2 alignStart">
      <div class="surface">
        <h2>渠道快照</h2>
        <div class="feedPreference" :class="pulse[1] === '超过两天' ? 'stale' : pulse[0]">
          <b><i class="feedDot" />{{ pulse[1] === '超过两天' ? '本地快照' : pulse[1] }}</b>
          <span>最近成功核对 {{ clockLabel(feed.checkedAt) }}</span>
          <label
            ><input
              type="checkbox"
              :checked="feed.auto"
              :disabled="!feed.canEnable"
              @change="toggleAuto($event.target.checked)"
            />
            每日自动核价</label
          >
        </div>
        <p class="fine">
          {{
            feed.offline
              ? '离线启动，不会访问报价源。'
              : !feed.canEnable
                ? '启动配置已停用自动核价，可手动核对。'
                : feed.auto
                  ? '服务开启时按北京时间 11:05 检查。已有当日批次会跳过，失败后间隔 15 分钟重试。'
                  : '只在你点击同步时核对。'
          }}
        </p>
        <p class="fine" v-if="feed.next">下次检查 {{ clockLabel(feed.next) }} · 北京时间</p>
        <p class="fine" v-if="feed.started">
          上次尝试 {{ clockLabel(feed.started) }}，已复用 {{ feed.resumed || 0 }} 页。
        </p>
        <p class="guide">
          电脑报价网 · {{ data.updated }} ·
          {{ data.items.length }}
          条<br />仅供选购比较，未税、非最终售价。失败会保留旧数据。
        </p>
        <div class="row">
          <button class="primary" @click="refresh" :disabled="busy || feed.offline">
            <RefreshCw />同步报价</button
          ><button class="text" @click="s.panel = 'source'">数据来源 <Info /></button>
        </div>
        <p role="status">{{ sync }}</p>
        <details class="syncLog" @toggle="opened = $event.target.open">
          <summary>本机核价记录</summary>
          <p v-if="lastSchedule" class="fine">
            Windows 任务上次执行 {{ clockLabel(lastSchedule.time) }} · {{ lastSchedule.message }}，批次
            {{ lastSchedule.batch }}。
          </p>
          <p class="fine">{{ checkMessage || '最近 30 次，时间按北京时间显示。只记录核价结果。' }}</p>
          <article v-for="(entry, i) in recentChecks" :key="i">
            <strong
              >{{ clockLabel(entry.finished) }} ·
              {{ entry.mode === 'scheduled' ? '计划任务' : entry.mode === 'auto' ? '自动' : '手动' }} ·
              {{ entry.state === 'ok' ? '完成' : '失败' }}</strong
            >
            <p class="fine">
              批次 {{ clockLabel(entry.batch) }} ·
              {{ entry.state === 'ok' ? entry.count + ' 条有价' : '已读取 ' + entry.count + ' 条' }} · 复用
              {{ entry.resumed || 0 }} 页
            </p>
            <p v-if="entry.message">
              {{ names[entry.cat] || '目录检查' }}{{ entry.page ? '第 ' + entry.page + ' 页' : '' }} ·
              {{ entry.message }}
            </p>
            <small v-if="entry.movement"
              >涨 {{ entry.movement.up }}　跌 {{ entry.movement.down }}　同价 {{ entry.movement.flat }}</small
            >
          </article>
        </details>
        <div class="rule" />
        <h3>个人价格 · {{ Object.keys(desk.custom).length }} 条</h3>
        <p class="fine gapTop">
          下载模板，在第二列填到手价，留空的行不会导入，同渠道价自动跳过，再以 UTF-8 或 GB18030 CSV
          导入。保留首行。个人价格只影响选配，不写进原始历史。
        </p>
        <div class="row gapTop">
          <button class="outline" @click="exportCSV">下载模板</button
          ><button class="soft" @click="upload.click()">导入报价</button
          ><button v-if="Object.keys(desk.custom).length" class="text" @click="clearPrices">
            恢复全部渠道价
          </button>
        </div>
        <input
          aria-label="个人价格 CSV"
          type="file"
          ref="upload"
          hidden
          accept=".csv"
          @change="loadFile($event, true)"
        />
        <p class="fine">{{ logs }}</p>
        <div class="rankrow row" v-for="(v, k) in desk.custom">
          <button class="text grow" @click="see(byId[k])">{{ byId[k]?.name || k }}</button>{{ money(v)
          }}<small v-if="!currentPrices[k]">已失效 · 已用渠道价</small
          ><button title="恢复渠道价" @click="saveLocalPrice(k, '')"><RotateCcw /></button>
        </div>
        <div class="rule" />
        <h3>个人备份</h3>
        <p class="fine gapTop">包含清单、偏好与个人到手价，请私密保存。同步的渠道历史需另外备份数据库。</p>
        <div class="row gapTop">
          <button @click="backup" class="text"><Download />导出清单与偏好备份</button>
          <button @click="recovery.click()" class="text push" :disabled="restoring">
            <Upload />恢复个人备份
          </button>
          <input
            ref="recovery"
            hidden
            aria-label="恢复个人备份文件"
            type="file"
            accept=".json"
            @change="restoreFile"
          />
        </div>
      </div>
      <div class="surface">
        <div class="row">
          <h2>我的偏好</h2>
          <GuideMode class="push" />
        </div>
        <p class="fine gapTop">新手模式解释配件作用，专业模式展示规格、筛选依据与详细检查。</p>
        <div class="checks gapTop">
          <label><input type="checkbox" v-model="desk.dark" />深色界面</label
          ><label><input type="checkbox" v-model="desk.reduced" />减少动态</label>
        </div>
        <div class="rule" />
        <h3>装机顾问与推理模式</h3>
        <p class="guide">
          本地规则引擎始终可用（离线可核对，不消耗外部额度）。{{
            data.ai.local ? '已检测到本机 Qwen3-4B 模型，可在顾问内切换。' : ''
          }}
          {{ data.ai.cloud ? '已配置云接口 ' + data.ai.host + ' · ' + data.ai.model + '。' : '' }}
        </p>
        <p class="fine" v-if="data.ai.cloud || data.ai.usage[0] > 0">
          云端今日请求 {{ data.ai.usage[0] }} 次，输入 / 输出 {{ data.ai.usage[1] }} /
          {{ data.ai.usage[2] }} token。累计估算及待核预留 ¥{{ data.ai.usage[3].toFixed(4) }}。
        </p>
        <div class="row gapTop">
          <button class="primary" @click="s.panel = 'assistant'">打开装机顾问</button>
        </div>
        <div class="rule" />
        <details class="devSection">
          <summary>高级设置与本机服务管理</summary>
          <p class="fine gapTop">
            可选模型与 API 配置：规则解答无需配置。如需启用本机模型，请查阅
            docs/AI_AGENT.md；如需接入自己的兼容 OpenAI 格式 API Key，可将目录中的 .env.example 复制为 .env
            并在本地填写后重启服务（请勿在网页粘贴密钥）。
          </p>
          <div class="row gapTop">
            <button
              v-if="data.ai.local"
              class="outline"
              @click="
                api('unload', {})
                  .then(() => note('模型已从内存释放'))
                  .catch((e) => note(e.message))
              "
            >
              释放本机模型
            </button>
            <button v-if="!data.container" class="outline" @click="closeApp">停止本机服务</button>
          </div>
          <p class="fine gapTop">
            OCR 识图模块：{{ data.ocr ? '本机已就绪' : '未安装（可使用文字或表格导入）' }} · 装机雷达本机版
          </p>
        </details>
      </div>
    </div>
  </div>
</template>
<style scoped>
.versions {
  overflow: auto;
  margin-top: 16px;
  max-width: 100%;
}
.versions table {
  border-collapse: collapse;
  min-width: 560px;
  width: 100%;
  font-size: var(--t-base);
  table-layout: fixed;
}
.versions tr {
  border-bottom: 1px solid var(--line);
}
.versions td,
.versions th {
  padding: 14px;
  text-align: left;
  vertical-align: top;
  overflow-wrap: anywhere;
}
.versions th:first-child {
  width: 95px;
  position: sticky;
  left: 0;
  background: var(--paper);
  color: var(--mute);
}
.versions .different {
  background: color-mix(in srgb, var(--tint) 65%, transparent);
}
.versions small {
  display: block;
  margin-top: 4px;
}
.versions thead {
  background: var(--tint);
  color: var(--accent);
}
</style>
