import { ref } from 'vue'
import { defineStore } from 'pinia'

export const useLoadingStore = defineStore('loading', () => {
  const isLoading = ref(false)

  const showLoading = (duration: number = 500) => {
    isLoading.value = true
    setTimeout(() => {
      isLoading.value = false
    }, duration)
  }

  return { isLoading, showLoading }
})
