<script setup>
import { computed } from 'vue';
import { data, catalog, see, go } from './state';
import { names, money } from './engine';
import { pulse, feed, clockLabel, sync, refresh, busy } from './priceSync';
import { movers } from './market';
const report = computed(() => data.value.audit?.movement);
const counts = computed(() => report.value?.total);
const rows = computed(() => movers(catalog.value, report.value?.previous));
</script>
<template>
  <section class="marketBrief" :class="pulse[0]" aria-label="渠道行情核对">
    <details>
      <summary>
        <span class="briefHead"
          ><span class="feedDot"></span><b>{{ pulse[1] }}</b>
          <span>渠道批次 {{ clockLabel(data.updated) }}</span></span
        >
        <span v-if="counts" class="totals"
          ><b class="rise">↑ {{ counts.up }} 涨</b><b class="fall">↓ {{ counts.down }} 跌</b
          ><span>{{ counts.flat.toLocaleString() }} 同价</span><span>新增 {{ counts.added }}</span></span
        >
        <span class="briefTail"
          ><small>核对 {{ clockLabel(feed.checkedAt) }}</small
          >主流涨跌榜 <ChevronDown
        /></span>
      </summary>
      <div class="briefBody">
        <p>
          电脑报价网 · {{ data.items.length.toLocaleString() }} 条未税渠道记录，不能当作零售成交价。<template
            v-if="report"
            >与 {{ report.previous }} 同编号对比，{{ counts.removed }} 个编号本批未收录，另有
            {{ counts.unavailable }} 条缺少可比价格。新增编号可能来自改名。</template
          ><template v-else>缺少上批完整目录，暂不统计批次涨跌。</template>
        </p>
        <div v-if="report" class="briefGrid">
          <div>
            <h3>主流型号 · 按价差排序</h3>
            <p v-if="!rows.length">本批暂无符合条件的变价型号。</p>
            <button
              v-for="x in rows.slice(0, 8)"
              :key="x.id"
              @click="see(x)"
              :title="x.title"
              class="briefItem"
            >
              <span>{{ x.code || x.name }}</span><strong>{{ money(x.channel) }}</strong>
              <b :class="x.dated.delta > 0 ? 'rise' : 'fall'"
                >{{ x.dated.delta > 0 ? '+' : '' }}{{ x.dated.delta }} 元</b
              >
            </button>
            <small>限可自动选配的新品，过滤工包、个人报价与待复核项。</small>
          </div>
          <table>
            <caption>
              十类渠道记录
            </caption>
            <thead>
              <tr>
                <th>类别</th>
                <th>涨</th>
                <th>跌</th>
                <th>同价</th>
                <th>新增</th>
                <th>移出</th>
                <th>缺价</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="(r, k) in report.categories" :key="k">
                <th>{{ names[k] }}</th>
                <td>{{ r.up }}</td>
                <td>{{ r.down }}</td>
                <td>{{ r.flat }}</td>
                <td>{{ r.added }}</td>
                <td>{{ r.removed }}</td>
                <td>{{ r.unavailable }}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <div class="row">
          <button class="outline" :disabled="busy || feed.offline" @click="refresh">重新核对</button>
          <button class="text" @click="go('setup')">{{ feed.auto ? '自动同步已开' : '同步设置' }}</button>
          <button class="text" @click="go('prices')">逐件核价</button>
        </div>
      </div>
    </details>
    <div v-if="busy || feed.state === 'error' || data.audit.warning" class="briefError" role="status">
      {{ sync || data.audit.warning }}
      <button v-if="!busy && !feed.offline" class="text" @click="refresh">重试</button>
    </div>
  </section>
</template>
