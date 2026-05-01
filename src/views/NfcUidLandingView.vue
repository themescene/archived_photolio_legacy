<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import { API_BASE } from '@/constants/api'

const router = useRouter()
const route = useRoute()
const errorMsg = ref('')

const UID_RE = /^04[0-9A-Fa-f]{12}$/i

onMounted(async () => {
  // 兼容两种格式：
  //   正确格式：?uid=0485EE54C82A81   (偏移量设在 = 之后)
  //   芯片实际：?uid0485EE54C82A810  (偏移量误设在 = 位置，= 被 UID 第一位覆盖)
  // 统一用 raw query string + regex 提取，避免依赖 ? 后面的等号
  let rawUid = (route.query.uid as string || '').trim()

  if (!rawUid) {
    // 尝试从 window.location.search 中提取 uid 后紧跟的 14 位十六进制
    // 匹配 ?uid=04XX...（含=）和 ?uid04XX...（不含=）两种写法
    const m = window.location.search.match(/[?&]uid[=]?([0-9A-Fa-f]{14})/i)
    rawUid = m?.[1] ?? ''
  }

  if (!rawUid) {
    errorMsg.value = '链接无效：缺少 UID 参数'
    return
  }

  if (!UID_RE.test(rawUid)) {
    errorMsg.value = '链接无效：UID 格式不正确'
    return
  }

  const uid = rawUid.toUpperCase()

  try {
    const res = await fetch(`${API_BASE}/nfc/${uid}`)
    if (!res.ok) {
      errorMsg.value = '网络错误，请重试'
      return
    }

    const json = await res.json()
    const data = json.data

    if (!data) {
      errorMsg.value = '服务器返回数据异常'
      return
    }

    if (data.status === 'empty') {
      // 首次扫描：存 uid 到 localStorage，跳转到 NFC 上传页
      localStorage.setItem('pianyu_active_preset', uid)
      router.replace({ name: 'nfcVideo', query: { uid } })
    } else if (data.status === 'filled') {
      const bt = data.bound_type
      if (bt === 'nfc' && data.bound_url) {
        // NFC 直链（视频/音频/文件）：直接跳转到媒体
        window.location.replace(data.bound_url)
      } else if (bt === 'couplet' && data.bound_share_id) {
        router.replace({ name: 'coupletGameWithId', params: { gameId: data.bound_share_id } })
      } else if (data.bound_share_id) {
        // 画匣子 share
        router.replace({ name: 'share', params: { shareId: data.bound_share_id } })
      } else {
        errorMsg.value = '数据异常，无法跳转'
      }
    } else {
      errorMsg.value = '未知状态，请联系客服'
    }
  } catch {
    errorMsg.value = '网络连接失败，请检查网络后重试'
  }
})
</script>

<template>
  <div class="uid-landing">
    <div v-if="!errorMsg" class="uid-loading">
      <svg class="uid-spinner" fill="none" viewBox="0 0 24 24">
        <circle style="opacity:.25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"/>
        <path style="opacity:.75" fill="currentColor" d="M4 12a8 8 0 018-8v8z"/>
      </svg>
      <span>正在识别...</span>
    </div>
    <div v-else class="uid-error">
      <p>{{ errorMsg }}</p>
      <button @click="router.replace('/')">返回首页</button>
    </div>
  </div>
</template>

<style scoped>
.uid-landing {
  min-height: 100dvh;
  display: flex;
  align-items: center;
  justify-content: center;
  background: #f8f9fa;
  font-family: system-ui, -apple-system, sans-serif;
}
.uid-loading {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 1rem;
  color: #888;
}
.uid-spinner {
  width: 2.5rem;
  height: 2.5rem;
  animation: uid-spin 0.8s linear infinite;
}
@keyframes uid-spin { to { transform: rotate(360deg); } }
.uid-error {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 1rem;
  text-align: center;
  padding: 1.5rem;
}
.uid-error p {
  font-size: 1rem;
  color: #555;
  font-weight: 500;
  margin: 0;
}
.uid-error button {
  padding: .6rem 1.5rem;
  border-radius: 999px;
  background: #1a1a1a;
  color: white;
  border: none;
  font-size: .9rem;
  cursor: pointer;
}
</style>
