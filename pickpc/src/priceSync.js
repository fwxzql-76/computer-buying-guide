import { ref, computed, markRaw, watch } from 'vue'
import { api, data, replaceObservations } from './state.js'
import { freshness } from './market.js'
import { names } from './engine.js'

export const feed = ref({}),
  now = ref(Date.now())
const localError = ref('')
export const busy = computed(() => feed.value.state === 'busy')
export const pulse = computed(() =>
  localError.value ? ['error', '连接中断'] : freshness(data.value, feed.value, now.value)
)
export function clockLabel(t) {
  return t?.replace('T', ' ').slice(5, 16) || '未记录'
}
export const sync = computed(() => {
  const r = feed.value
  if (localError.value) return localError.value
  const location = r.cat === 'meta' ? '来源目录' : r.cat === 'check' ? '批次校验' : names[r.cat] || ''
  const where = location + (r.page ? '第 ' + r.page + ' 页' : '')
  if (busy.value)
    return (
      '正在核对' +
      where +
      '，已读取 ' +
      r.count +
      ' 条' +
      (r.attempt > 1 ? '，第 ' + r.attempt + ' 次尝试' : '') +
      (r.resumed ? '，复用 ' + r.resumed + ' 页' : '')
    )
  if (r.state === 'error')
    return (
      where +
      ' · 已读取 ' +
      r.count +
      ' 条。' +
      r.message +
      (r.next ? ' 下次检查 ' + clockLabel(r.next) + '。' : '')
    )
  if (r.message) return r.message
  if (r.state === 'ok')
    return (
      clockLabel(r.checkedAt) +
      ' 核对完成，' +
      r.count +
      ' 条有价。' +
      (r.resumed ? '复用 ' + r.resumed + ' 页。' : '')
    )
  return ''
})
let last = '',
  timer,
  request = 0
watch(
  data,
  (d, prior) => {
    if (d?.sync && d.sync !== prior?.sync) {
      feed.value = d.sync
      last = d.sync.finished || ''
    }
    if (!d) clearTimeout(timer)
  },
  { immediate: true, flush: 'sync' }
)
async function read(endpoint, payload) {
  if (!data.value) return
  const ticket = ++request
  clearTimeout(timer)
  try {
    const r = await api(endpoint, payload)
    if (ticket !== request || !data.value) return
    feed.value = r
    localError.value = ''
    if (
      r.state === 'ok' &&
      (r.finished !== last || r.batch !== data.value.updated || r.checkedAt !== data.value.audit.checkedAt)
    ) {
      const d = await api('data')
      if (ticket !== request || !data.value) return
      data.value = markRaw(d)
      replaceObservations(d)
    }
  } catch (e) {
    if (ticket === request) localError.value = '服务连接中断，保留当前清单。稍后自动重连。'
  } finally {
    if (ticket === request && data.value) {
      now.value = Date.now()
      timer = setTimeout(check, busy.value ? 1000 : 15000)
    }
  }
}
export function check() {
  return read('sync')
}
export function refresh() {
  if (!busy.value && !feed.value.offline) return read('sync', {})
}
export function toggleAuto(enabled) {
  return read('auto-sync', { enabled })
}
export function monitorFeed() {
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) check()
  })
  if (data.value) timer = setTimeout(check, 5000)
}
