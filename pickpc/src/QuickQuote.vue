<script setup>
import { ref } from 'vue';
import { api, data } from './state';
import { money, clean } from './engine';
import { parseListing } from './quickQuote';
const props = defineProps({ item: Object });
const emit = defineEmits(['fill']);
const text = ref(''),
  draft = ref(null),
  info = ref(''),
  busy = ref(false);
function parse() {
  draft.value = null;
  info.value = '';
  try {
    const r = parseListing(text.value);
    if (r.model && !clean(props.item.name + ' ' + (props.item.code || '')).includes(clean(r.model)))
      throw Error('识别的型号为 ' + r.model + '，与当前配件不同，请先切换型号。');
    if (!r.link && !r.price)
      throw Error(
        r.ambiguous
          ? '有多个价格，请只保留一款商品的报价。'
          : '未找到带价格标记的金额，请添加“售价”或“到手价”。'
      );
    draft.value = r;
  } catch (e) {
    info.value = e.message;
  }
}
async function read(e) {
  const f = e.target.files?.[0];
  if (!f) return;
  e.target.value = '';
  draft.value = null;
  info.value = '';
  if (f.size > 8 * 1024 * 1024) {
    info.value = '请上传小于 8 MB 的图片。';
    return;
  }
  busy.value = true;
  try {
    text.value = (await api('ocr', f)).text;
    parse();
  } catch (e) {
    info.value = e.message;
  } finally {
    busy.value = false;
  }
}
</script>
<template>
  <details class="fastQuote">
    <summary>粘贴商品链接、报价文字或截图</summary>
    <p>此处只解析粘贴内容，查京东链接请用上方“查链接”。先遮住订单号、地址和账号。</p>
    <textarea
      aria-label="粘贴商品与报价"
      v-model="text"
      @input="draft = null"
      maxlength="6000"
      placeholder="例如 京东 i5-13400F 券后价 ¥699"
    />
    <div class="row">
      <button class="soft" @click="parse" :disabled="busy">识别报价</button>
      <label v-if="data.ocr" class="text"
        >从截图识别<input
          type="file"
          accept="image/png,image/jpeg,image/webp"
          @change="read"
          :disabled="busy"
      /></label>
    </div>
    <p role="status" v-if="busy || info">{{ busy ? '本机识别中…' : info }}</p>
    <div v-if="draft" class="guide">
      {{ draft.channel }} · {{ draft.model || '请核对型号' }} ·
      {{ draft.price ? money(draft.price) : '请手填价格' }}
      <p>
        {{ item.title }}。{{
          draft.final ? '识别到到手价，请勿重复抵扣优惠。' : ''
        }}费用与库存留待确认，填写后再点“记一笔”。
      </p>
      <button
        class="text"
        @click="
          emit('fill', draft);
          draft = null;
          text = '';
        "
      >
        确认型号并填入表单
      </button>
    </div>
  </details>
</template>
