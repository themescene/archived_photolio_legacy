<script setup lang="ts">
import { onMounted } from 'vue'
import { useRoute } from 'vue-router'
import { useThemeStore } from '@/stores/theme'

const route = useRoute()
const themeStore = useThemeStore()

const fileUrl = decodeURIComponent((route.query.url as string) || '')
const fileName = decodeURIComponent((route.query.name as string) || '')

onMounted(() => {
  if (fileUrl) {
    // 触发下载
    const a = document.createElement('a')
    a.href = fileUrl
    if (fileName) a.download = fileName
    a.target = '_blank'
    a.rel = 'noopener'
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
  }
})
</script>

<template>
  <div class="nfc-dl-page" :class="themeStore.isDark ? 'is-dark' : 'is-light'">
    <div class="nfc-dl-card">
      <div class="nfc-dl-icon">
        <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
          <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/>
          <polyline points="14 2 14 8 20 8"/>
          <polyline points="8 13 12 17 16 13"/>
          <line x1="12" y1="17" x2="12" y2="9"/>
        </svg>
      </div>
      <p class="nfc-dl-tip">文件已就绪，请点击弹出的链接保存文件</p>
      <p v-if="fileName" class="nfc-dl-name">{{ fileName }}</p>
      <a v-if="fileUrl" :href="fileUrl" target="_blank" rel="noopener" class="nfc-dl-btn">
        点击下载文件
      </a>
    </div>
  </div>
</template>

<style scoped>
.nfc-dl-page {
  min-height: 100dvh;
  display: flex;
  align-items: center;
  justify-content: center;
  font-family: system-ui, -apple-system, sans-serif;
  padding: 2rem;
}
.is-dark.nfc-dl-page { background: #0f0f0f; color: #e5e5e5; }
.is-light.nfc-dl-page { background: #f8f9fa; color: #1a1a1a; }

.nfc-dl-card {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 1rem;
  text-align: center;
  max-width: 320px;
  width: 100%;
}

.nfc-dl-icon {
  opacity: 0.5;
}
.is-dark .nfc-dl-icon { color: #aaa; }
.is-light .nfc-dl-icon { color: #555; }

.nfc-dl-tip {
  font-size: 1.05rem;
  font-weight: 600;
  line-height: 1.5;
  margin: 0;
}

.nfc-dl-name {
  font-size: 0.85rem;
  opacity: 0.55;
  margin: 0;
  word-break: break-all;
}

.nfc-dl-btn {
  display: inline-block;
  margin-top: 0.5rem;
  padding: 0.7rem 1.8rem;
  border-radius: 24px;
  background: #4361ee;
  color: white;
  font-size: 0.95rem;
  font-weight: 600;
  text-decoration: none;
  transition: background 0.15s;
}
.nfc-dl-btn:hover { background: #3451de; }
</style>
