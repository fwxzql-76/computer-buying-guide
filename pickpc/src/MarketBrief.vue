<script setup>
import { computed, ref } from 'vue';
import { data, go } from './state';
import { names } from './engine';
import { pulse, feed, clockLabel, sync, refresh, busy } from './priceSync';
import BatchExplorer from './BatchExplorer.vue';
const report = computed(() => data.value.audit?.movement);
const counts = computed(() => report.value?.total);
const category = ref('');
function onToggle(e) {
  if (e.target.open && window.innerWidth < 991) {
    const header = document.querySelector('header')?.getBoundingClientRect().height || 62;
    // Reveal the entire interaction area so none of its buttons straddle the sticky header.
    const photo = e.target.closest('.home')?.querySelector('.photo');
    const anchor = photo && window.innerWidth <= 880 ? photo : e.target;
    window.scrollTo({
      top: window.scrollY + anchor.getBoundingClientRect().top - header,
      behavior: 'instant',
    });
  }
}
</script>
<template>
  <section
    class="marketBrief"
    :class="pulse[1] === '超过两天' ? 'stale' : pulse[0]"
    aria-label="渠道行情核对"
  >
    <details @toggle="onToggle">
      <summary>
        <span class="briefHead"
          ><span class="feedDot"></span><b>{{ pulse[1] === '超过两天' ? '本地快照' : pulse[1] }}</b>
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
          <BatchExplorer :category="category" @clear="category = ''" />
          <table>
            <caption>
              按品类查变化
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
                <th>
                  <button
                    class="categoryToggle"
                    :aria-pressed="category === k"
                    @click="category = category === k ? '' : k"
                  >
                    {{ names[k] }}
                  </button>
                </th>
                <td :class="{ rise: r.up > 0 }">{{ r.up }}</td>
                <td :class="{ fall: r.down > 0 }">{{ r.down }}</td>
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
    <div v-if="busy || pulse[0] === 'error' || data.audit.warning" class="briefError" role="status">
      {{
        sync ||
        data.audit.warning ||
        '当前使用 ' + data.date + ' 本地基准快照，购买前建议联网核对最新渠道价。'
      }}
      <button v-if="!busy && !feed.offline" class="text" @click="refresh">联网核价</button>
    </div>
  </section>
</template>
