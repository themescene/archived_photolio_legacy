import { ref, watch } from 'vue'
import { defineStore } from 'pinia'
import { useLoadingStore } from './loading'

export const useThemeStore = defineStore('theme', () => {
  const THEME_KEY = 'pianyu_theme'

  const getInitialTheme = (): 'light' | 'dark' => {
    const saved = localStorage.getItem(THEME_KEY)
    if (saved === 'light' || saved === 'dark') return saved
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
  }

  const theme = ref<'light' | 'dark'>(getInitialTheme())
  const isDark = ref(theme.value === 'dark')

  const applyTheme = (t: 'light' | 'dark') => {
    if (t === 'dark') {
      document.documentElement.classList.add('dark')
      document.documentElement.classList.remove('light')
    } else {
      document.documentElement.classList.remove('dark')
      document.documentElement.classList.add('light')
    }
  }

  const toggle = () => {
    const loadingStore = useLoadingStore()
    loadingStore.showLoading(500)
    theme.value = theme.value === 'dark' ? 'light' : 'dark'
  }

  watch(theme, (val) => {
    isDark.value = val === 'dark'
    applyTheme(val)
    localStorage.setItem(THEME_KEY, val)
  }, { immediate: true })

  return { theme, isDark, toggle }
})
