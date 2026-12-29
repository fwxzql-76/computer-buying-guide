import { ref, markRaw } from 'vue'
import { api, data, replaceObservations } from './state.js'
export const busy = ref(false),
  sync = ref('')
export async function refresh() {
  if (busy.value) return
  busy.value = true
  sync.value = '正在核对报价日期…'
  try {
    let response = await api('sync', {})
    while (response.state === 'busy') {
      sync.value = '已读取 ' + response.count + ' 条，正在按分类核对…'
      await new Promise((done) => setTimeout(done, 900))
      response = await api('sync')
    }
    if (response.state === 'ok') {
      const doc = await api('data')
      const old = data.value.updated
      data.value = markRaw(doc)
      replaceObservations(doc)
      sync.value =
        (old === doc.updated ? '来源仍为 ' : '已更新到 ') + doc.date + '，' + response.count + ' 条有价。'
    } else sync.value = response.message || '未读到完整报价，已保留原有数据。'
  } catch (e) {
    sync.value = e.message || '同步失败，原清单仍可用。'
  } finally {
    busy.value = false
  }
}
