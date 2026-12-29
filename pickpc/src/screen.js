import { onBeforeUnmount, ref } from 'vue'
export function useNarrow() {
  const media = window.matchMedia('(max-width: 880px)')
  const narrow = ref(media.matches)
  const change = (e) => {
    narrow.value = e.matches
  }
  media.addEventListener('change', change)
  onBeforeUnmount(() => media.removeEventListener('change', change))
  return narrow
}
