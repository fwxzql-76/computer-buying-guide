import { ref, shallowRef, computed, watch, onBeforeUnmount, onMounted } from 'vue'
import { api, data } from './state'
import { findBook } from './notebooks'

// Only catalogue ids leave the device. Member prices and search terms never go to merchants.
export function useNotebookPrices(filters, targets) {
  const live = shallowRef({}),
    now = ref(Date.now()),
    progress = ref(''),
    active = ref([]),
    batch = ref(false)
  const enabled = computed(() => !!data.value && !data.value.container && !data.value.liveDisabled)
  let generation = 0,
    timer,
    clock,
    disposed = false,
    ready = false
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
  function stop() {
    generation++
    clearTimeout(timer)
    batch.value = false
    active.value = []
    progress.value = ''
  }
  async function refresh(ids, force = true) {
    if (!enabled.value || disposed) return
    stop()
    const keys = [...new Set(ids)].filter((id) => findBook(id)?.provider)
    if (!keys.length) return
    const job = generation
    let priced = 0,
      failed = 0,
      cached = 0,
      platform = 0,
      empty = 0
    batch.value = true
    // Independent retailers can load together. Issue only one request per retailer at a time.
    const providers = new Set()
    const waiting = keys.slice()
    let complete = 0
    async function next() {
      while (job === generation) {
        const index = waiting.findIndex((k) => !providers.has(findBook(k).provider))
        if (index < 0) return
        const [id] = waiting.splice(index, 1)
        const provider = findBook(id).provider
        providers.add(provider)
        active.value.push(id)
        progress.value = '正在核价 ' + complete + ' / ' + keys.length + ' · ' + findBook(id).name
        let item
        try {
          for (let n = 0; n < 5; n++) {
            if (job !== generation) return
            item = await api('notebook-prices', { id, refresh: force })
            if (!item.busy) break
            await sleep(900)
          }
          if (item.busy || item.id !== id || item.disabled) throw Error()
        } catch {
          item = { id, failed: true }
        }
        if (job !== generation) return
        if (item.failed) failed++
        else if (item.offers.some((v) => v.kind !== 'platform')) priced++
        else if (item.offers.length) platform++
        else empty++
        if (item.cached) cached++
        now.value = Date.now()
        live.value = { ...live.value, [id]: item }
        active.value = active.value.filter((k) => k !== id)
        providers.delete(provider)
        complete++
      }
    }
    await Promise.all([next(), next(), next()])
    if (job !== generation) return
    active.value = []
    batch.value = false
    progress.value =
      '本轮 ' +
      priced +
      ' 款有商家价' +
      (platform ? ' · ' + platform + ' 款仅平台卡' : '') +
      (cached ? ' · ' + cached + ' 款复用缓存' : '') +
      (empty ? ' · ' + empty + ' 款无有效报价' : '') +
      (failed ? ' · ' + failed + ' 款未能核实' : '')
  }
  function plan() {
    stop()
    if (!ready || !enabled.value) return
    timer = setTimeout(() => refresh(targets().slice(0, 4), false), 650)
  }
  watch(filters, plan, { deep: true })
  onMounted(async () => {
    if (!enabled.value) return
    clock = setInterval(() => {
      now.value = Date.now()
    }, 15000)
    const started = generation
    try {
      const result = await api('notebook-prices', { action: 'recent' })
      if (disposed) return
      live.value = { ...Object.fromEntries((result.recent || []).map((x) => [x.id, x])), ...live.value }
    } catch {
      /* Individual checks remain available. */
    }
    ready = true
    if (started === generation || !batch.value) plan()
  })
  onBeforeUnmount(() => {
    disposed = true
    stop()
    clearInterval(clock)
  })
  return { live, now, enabled, progress, active, batch, stop, refresh }
}
