<script setup>
import { ask } from './confirmation';
import QuickQuote from './QuickQuote.vue';
import { computed, ref } from 'vue';
import {
  desk,
  today,
  parts,
  remember,
  note,
  saveLocalPrice,
  own,
  locks,
  manual,
  go,
  s,
  setIds,
  download,
} from './state';
import { money } from './engine';
import {
  platforms,
  retailQuery,
  packages,
  stockStates,
  sellerKinds,
  newOffer,
  normalizeOffer,
  eligible,
  offerGaps,
  comparableOffers,
  latestOffers,
  offerState,
  settled,
} from './offers.js';
const props = defineProps({ item: Object });
const form = ref(newOffer()),
  error = ref(''),
  more = ref(false);
const entries = computed(() => desk.stores[props.item.id] || []);
const recent = computed(() => latestOffers(entries.value));
const valid = computed(() => recent.value.filter((r) => eligible(r, today.value)));
const comparable = computed(() => comparableOffers(entries.value, today.value));
function explanation(row) {
  const gaps = offerGaps(row, today.value);
  if (gaps.length) return '暂不排名，待核对' + gaps.join('、');
  const group = comparable.value.get(row);
  if (!group) return '只有一份同条件报价';
  return group.delta === 0 ? '同条件最低 · ' + group.count + ' 家' : '比同条件最低高 ' + money(group.delta);
}
const value = computed(() => {
  try {
    return settled(form.value).price;
  } catch {
    return null;
  }
});
const term = computed(() => encodeURIComponent(retailQuery(props.item)));
function fillLive(row) {
  form.value = { ...newOffer(), channel: row.channel, base: row.price, link: row.link };
  error.value = '';
  document.querySelector('.myOffers')?.scrollIntoView({ block: 'center' });
  document.querySelector('.myOffers .priceEntry input')?.focus({ preventScroll: true });
  note('已填入京东标价，核实成色和费用后再保存。');
}
defineExpose({ fillLive });
function add() {
  error.value = '';
  try {
    if (entries.value.length >= 500) throw Error('这款配件已记录 500 条，请导出后清理旧报价。');
    const record = { ...normalizeOffer(form.value), key: crypto.randomUUID() };
    desk.stores[props.item.id] = [record, ...entries.value];
    form.value = newOffer();
    note(eligible(record) ? '已记入本机，点「按此价装机」可更换价格。' : '已留存记录，不计入全新最低价。');
  } catch (e) {
    error.value = e.message;
  }
}
async function usePrice(row) {
  if (!recent.value.includes(row) || !eligible(row, today.value))
    return note('这条报价已不能应用，请核对有效期和成色。');
  const x = props.item;
  const buy = await ask(
    '更换配件与试算价',
    '按此价装机',
    '确认采用 ' +
      row.channel +
      ' ' +
      (row.shop || '') +
      ' 的 ' +
      money(row.price) +
      (offerGaps(row, today.value).length ? ' 个人试算价（资料待核），并换为 ' : ' 全新到手价，并换为 ') +
      x.title +
      '？请确认优惠和库存。该价格将用于此型号的其他试算。'
  );
  if (!buy) return;
  const old = setIds(parts.value);
  remember();
  row.key ??= crypto.randomUUID();
  saveLocalPrice(x.id, row.price, row.key);
  manual.value = { ...old, [x.cat]: x.id };
  if (locks.value[x.cat] !== x.id) delete locks.value[x.cat];
  delete own.value[x.cat];
  s.edit = true;
  s.quoted = 0;
  go('build');
}
async function remove(row) {
  const x = props.item;
  const chosen = row.key && desk.offerKeys[x.id] === row.key;
  if (
    !(await ask(
      '删除这笔报价',
      '删除报价',
      chosen
        ? '删除 ' + x.title + ' 的 ' + money(row.price) + ' 报价并恢复渠道价？此操作无法撤销。'
        : '删除 ' + x.title + ' 的 ' + money(row.price) + ' 报价？此操作无法撤销。',
      true
    ))
  )
    return;
  if (chosen) saveLocalPrice(x.id, '');
  desk.stores[x.id] = entries.value.filter((r) => r !== row);
}
function exportLocal() {
  download(
    JSON.stringify({ id: props.item.id, name: props.item.name, offers: entries.value }, null, 2),
    '我的到手价.json',
    'application/json'
  );
}
</script>
<template>
  <div class="myOffers">
    <div class="row">
      <h3>我找到的到手价</h3>
      <button v-if="entries.length" @click="exportLocal" class="text push">导出记录</button>
    </div>
    <p class="fine gapTop">
      只填标价也能试算。要比较最低价，请补全费用、地区、保修和来源。只比较同型号、同包装、同地区、同保修和同优惠条件的全新有货记录。
    </p>
    <div class="shopLinks">
      <span>按当前型号查价</span>
      <a :href="'https://search.jd.com/Search?keyword=' + term" target="_blank" rel="noreferrer"
        >京东 <ArrowUpRight
      /></a>
      <a :href="'https://s.taobao.com/search?q=' + term" target="_blank" rel="noreferrer"
        >淘宝 <ArrowUpRight
      /></a>
      <small>打开外站，仅带品牌和型号</small>
    </div>
    <QuickQuote
      :item="item"
      @fill="
        (r) => {
          form = { ...newOffer(), base: r.price ?? '', channel: r.channel, link: r.link };
          error = '';
        }
      "
    />
    <form @submit.prevent="add">
      <div class="row priceEntry">
        <select v-model="form.channel" aria-label="报价平台">
          <option v-for="v in platforms">{{ v }}</option>
        </select>
        <select v-model="form.condition" aria-label="成色">
          <option>全新</option>
          <option>二手</option>
        </select>
        <input
          type="number"
          v-model="form.base"
          aria-label="商品标价"
          :placeholder="item.quantity ? '两条合计' : '商品标价（元）'"
          step=".01"
          min=".01"
          max="999999.99"
          class="grow"
          required
        />
        <button class="primary">记一笔</button>
      </div>
      <details>
        <summary>填写店铺、补贴、运费与售后</summary>
        <div class="offerDetail">
          <label>商家<input type="text" v-model="form.shop" maxlength="50" placeholder="店名或门店" /></label>
          <label
            >购买渠道<select v-model="form.sellerKind">
              <option v-for="kind in sellerKinds">{{ kind }}</option>
            </select></label
          >
          <label
            >包装<select v-model="form.pack">
              <option v-for="kind in packages">{{ kind }}</option>
            </select></label
          >
          <label
            >库存<select v-model="form.stock">
              <option v-for="kind in stockStates">{{ kind }}</option>
            </select></label
          >
          <label
            v-for="(label, key) in { discount: '确认可用的补贴和优惠', shipping: '运费', tax: '额外税费' }"
            >{{ label
            }}<input type="number" step=".01" min="0" max="999999.99" placeholder="0 元" v-model="form[key]"
          /></label>
          <label>有效至<input type="date" v-model="form.until" /></label>
          <label>地区<input maxlength="30" v-model="form.region" placeholder="适用省市" /></label>
          <label
            >优惠条件<input maxlength="70" v-model="form.conditionText" placeholder="如限会员、须领券"
          /></label>
          <label
            >保修方式<input maxlength="70" v-model="form.warranty" placeholder="保修年限、送修方式"
          /></label>
          <label
            >凭据编号<input
              maxlength="70"
              v-model="form.proof"
              placeholder="如报价单编号，不填私人信息" /></label
          ><label
            >商品链接<input type="url" maxlength="480" v-model="form.link" placeholder="https://…"
          /></label>
        </div>
      </details>
      <p v-if="form.base !== ''" class="fine">另需支付的费用或优惠为零时请填 0，留空的费用只按 0 试算。</p>
      <p class="fine" v-if="form.base !== ''" aria-live="polite">
        商品价 − 优惠 + 运费 + 税费
        <b>{{ value ? money(value) : '请核对金额' }}</b>。若已填最终价，请勿重复扣减。
      </p>
      <p class="warning" v-if="error" role="alert">{{ error }}</p>
    </form>
    <p class="fine gapTop" v-if="entries.length">
      {{ entries.length }} 笔报价 ·
      {{ valid.length }} 笔全新可试算。缺货、二手或已过期不参与全新最低价。库存待确认的记录须自行核实。
    </p>
    <article
      class="offerRow"
      v-for="r in entries.slice(0, more ? 500 : 5)"
      :key="r.key || r.date + r.channel + r.condition"
    >
      <div class="row">
        <b>{{ r.channel }} · {{ r.condition }} {{ r.shop }}</b>
        <small>{{
          r.at
            ? new Date(r.at).toLocaleString('zh-CN', {
                month: 'numeric',
                day: 'numeric',
                hour: '2-digit',
                minute: '2-digit',
              })
            : r.date
        }}</small>
        <strong>{{ money(r.price) }}</strong>
        <small
          v-if="recent.includes(r) && eligible(r, today)"
          :class="{ positive: comparable.get(r)?.delta === 0 }"
          >{{ explanation(r) }}</small
        >
        <small v-if="!recent.includes(r)">已被新报价替代</small>
        <button v-else-if="eligible(r, today)" class="text push" @click="usePrice(r)">按此价装机</button>
        <small v-else-if="offerState(r, today) !== '二手'" class="negative">{{ offerState(r, today) }}</small>
        <button aria-label="删除价格记录" class="dropOffer" @click="remove(r)"><Trash2 /></button>
      </div>
      <p class="fine">
        {{
          [
            r.pack,
            r.stock,
            r.region,
            r.sellerKind,
            r.warranty,
            r.proof,
            r.conditionText,
            r.until ? '有效至 ' + r.until : '',
          ]
            .filter(Boolean)
            .join(' · ')
        }}
        <a v-if="r.link?.startsWith('https://')" :href="r.link" target="_blank" rel="noreferrer"
          >核对原页 <ArrowUpRight
        /></a>
      </p>
      <small v-if="r.discount || r.shipping || r.tax"
        >标价 {{ money(r.base) }} − {{ money(r.discount) }} + 运费 {{ money(r.shipping) }} + 税费
        {{ money(r.tax) }}</small
      >
    </article>
    <button v-if="entries.length > 5" class="text" @click="more = !more">
      {{ more ? '收起' : '查看全部报价' }}
    </button>
    <p v-if="item.custom" class="fine gapTop">
      个人试算价 {{ money(item.price) }}。<button class="text" @click="saveLocalPrice(item.id, '')">
        恢复渠道价
      </button>
    </p>
    <p v-else-if="desk.offerKeys[item.id]" class="fine">原报价已被替代或失效，请核对新报价。</p>
  </div>
</template>
<style scoped>
.myOffers {
  overflow-wrap: anywhere;
}
.priceEntry {
  display: grid;
  grid-template-columns: 1fr 1fr 1.7fr auto;
}
.shopLinks {
  display: flex;
  align-items: center;
  gap: 12px;
  margin: 16px 0;
  flex-wrap: wrap;
  font-size: var(--t-base);
}
.myOffers a {
  color: var(--accent);
  font-weight: 550;
}
.myOffers a svg {
  width: 15px;
  height: 15px;
}
.myOffers details {
  margin: 12px 0;
  color: var(--mute);
  font-size: var(--t-base);
}
.offerDetail {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
  margin: 14px 0;
}
.offerDetail input[type='number'] {
  width: 100%;
}
.offerDetail label {
  flex-direction: column;
  align-items: stretch;
  gap: 4px;
}
.offerRow {
  border-bottom: 1px solid var(--line);
  padding: 13px 0;
}
.dropOffer {
  width: 40px;
  height: 40px;
}
@media (max-width: 680px) {
  .priceEntry {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .priceEntry input {
    width: 100%;
  }
  .offerDetail {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
