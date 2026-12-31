import { shallowRef } from 'vue'
export const pending = shallowRef(null)
export function ask(title, action, message, danger = false, details = []) {
  if (pending.value) return Promise.resolve(false)
  return new Promise((resolve) => {
    pending.value = { title, action, message, danger, details, resolve }
  })
}
export function settle(ok = false) {
  const item = pending.value
  pending.value = null
  item?.resolve(ok === true)
}
