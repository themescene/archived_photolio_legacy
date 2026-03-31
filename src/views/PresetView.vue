<script setup lang="ts">
import { ref, onMounted } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import { API_BASE } from '@/constants/api'

const router = useRouter()
const route = useRoute()

const error = ref('')

onMounted(async () => {
  const presetId = route.params.presetId as string

  try {
    const res = await fetch(`${API_BASE}/preset/${presetId}`)

    if (res.status === 404) {
      error.value = '链接无效或已过期'
      return
    }

    if (!res.ok) {
      error.value = '链接加载失败，请稍后再试'
      return
    }

    const json = await res.json()
    const data = json.data

    if (data.status === 'empty') {
      router.replace({ name: 'upload', query: { preset: presetId } })
    } else if (data.status === 'filled') {
      const bt = data.bound_type
      if (bt === 'nfc' && data.bound_url) {
        // NFC 直链：直接跳到媒体 URL（视频/音频/文件）
        window.location.href = data.bound_url
      } else if (bt === 'couplet' && data.bound_share_id) {
        // 春联游戏
        router.replace({ name: 'coupletGameWithId', params: { gameId: data.bound_share_id } })
      } else if (data.bound_share_id) {
        // 画匣子 share（兼容旧数据 bound_type=null）
        router.replace({ name: 'share', params: { shareId: data.bound_share_id } })
      } else {
        error.value = '链接数据异常'
      }
    } else {
      error.value = '链接状态异常'
    }
  } catch {
    error.value = '网络错误，请检查连接后重试'
  }
})
</script>

<template>
  <div class="min-h-screen flex items-center justify-center bg-gray-50">
    <!-- 加载中 -->
    <div v-if="!error" class="flex flex-col items-center gap-4 text-gray-500">
      <svg class="w-10 h-10 animate-spin text-gray-400" fill="none" viewBox="0 0 24 24">
        <circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4" />
        <path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8z" />
      </svg>
      <span class="text-sm">正在跳转...</span>
    </div>

    <!-- 错误态 -->
    <div v-else class="flex flex-col items-center gap-4 text-center px-6">
      <p class="text-lg font-medium text-gray-700">{{ error }}</p>
      <button
        class="px-5 py-2 rounded-full bg-gray-800 text-white text-sm"
        @click="router.replace({ name: 'upload' })"
      >
        返回首页
      </button>
    </div>
  </div>
</template>
