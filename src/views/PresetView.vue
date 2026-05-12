<script setup lang="ts">
import { ref, onMounted } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import { API_BASE } from '@/constants/api'
import { useLangStore } from '@/stores/lang'

const router = useRouter()
const route = useRoute()
const langStore = useLangStore()
const t = (key: Parameters<typeof langStore.t>[0]) => langStore.t(key)

const error = ref('')

onMounted(async () => {
  const presetId = route.params.presetId as string

  try {
    const res = await fetch(`${API_BASE}/preset/${presetId}`)

    if (res.status === 404) {
      error.value = t('pv_invalid_link')
      return
    }

    if (!res.ok) {
      error.value = t('pv_load_failed')
      return
    }

    const json = await res.json()
    const data = json.data

    if (data.status === 'empty') {
      // 空预置链接 → 先把 preset 写进 localStorage 给后续绑定流程读，
      // 再跳到 NFC 卡片页让用户选模式（图文/视频/音频/文件）。
      // 不再跳到 / 上的「新建画匣子」全屏页（只有一个按钮，体验差且对 NFC 链接不直观）。
      localStorage.setItem('pianyu_active_preset', presetId)
      const isNfcUid = /^04[0-9A-Fa-f]{12}$/i.test(presetId)
      router.replace({
        name: 'nfcVideo',
        query: isNfcUid ? { uid: presetId.toUpperCase() } : { preset: presetId },
      })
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
        error.value = t('pv_data_error')
      }
    } else {
      error.value = t('pv_status_error')
    }
  } catch {
    error.value = t('pv_network_error')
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
      <span class="text-sm">{{ t('pv_redirecting') }}</span>
    </div>

    <!-- 错误态 -->
    <div v-else class="flex flex-col items-center gap-4 text-center px-6">
      <p class="text-lg font-medium text-gray-700">{{ error }}</p>
      <button
        class="px-5 py-2 rounded-full bg-gray-800 text-white text-sm"
        @click="router.replace({ name: 'upload' })"
      >
        {{ t('pv_back_home') }}
      </button>
    </div>
  </div>
</template>
