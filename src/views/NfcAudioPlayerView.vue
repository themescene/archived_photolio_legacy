<script setup lang="ts">
import { ref, computed, onUnmounted } from 'vue'
import { useRoute } from 'vue-router'
import { useThemeStore } from '@/stores/theme'

const route = useRoute()
const themeStore = useThemeStore()

const audioUrl = decodeURIComponent((route.query.url as string) || '')
const title = decodeURIComponent((route.query.title as string) || '音频')
const hintDuration = Number(route.query.duration || 0)

const audioEl = ref<HTMLAudioElement | null>(null)
const isPlaying = ref(false)
const currentTime = ref(0)
const duration = ref(hintDuration)
const isLoaded = ref(false)

const fmt = (sec: number) => {
  const s = Math.max(0, Math.floor(sec))
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`
}

const progress = computed(() => duration.value > 0 ? (currentTime.value / duration.value) * 100 : 0)

const onLoadedMetadata = () => {
  if (audioEl.value) {
    duration.value = audioEl.value.duration || hintDuration
    isLoaded.value = true
  }
}

const onTimeUpdate = () => {
  if (audioEl.value) currentTime.value = audioEl.value.currentTime
}

const onEnded = () => { isPlaying.value = false }

const togglePlay = () => {
  if (!audioEl.value) return
  if (isPlaying.value) {
    audioEl.value.pause()
    isPlaying.value = false
  } else {
    audioEl.value.play()
    isPlaying.value = true
  }
}

const seek = (e: MouseEvent) => {
  if (!audioEl.value || !duration.value) return
  const bar = e.currentTarget as HTMLElement
  const rect = bar.getBoundingClientRect()
  const ratio = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width))
  audioEl.value.currentTime = ratio * duration.value
}

onUnmounted(() => { audioEl.value?.pause() })
</script>

<template>
  <div class="nfc-audio-page" :class="themeStore.isDark ? 'is-dark' : 'is-light'">
    <audio
      ref="audioEl"
      :src="audioUrl"
      preload="metadata"
      @loadedmetadata="onLoadedMetadata"
      @timeupdate="onTimeUpdate"
      @ended="onEnded"
    />

    <div class="nfc-audio-card">
      <!-- 文件名 -->
      <div class="nfc-audio-title">{{ title }}</div>

      <!-- 进度条 -->
      <div class="nfc-audio-progress-wrap" @click="seek">
        <div class="nfc-audio-progress-track">
          <div class="nfc-audio-progress-fill" :style="{ width: progress + '%' }"></div>
        </div>
      </div>

      <!-- 时间 -->
      <div class="nfc-audio-time">
        <span>{{ fmt(currentTime) }}</span>
        <span>{{ fmt(duration) }}</span>
      </div>

      <!-- 播放/暂停按钮 -->
      <button class="nfc-audio-play-btn" @click="togglePlay" :aria-label="isPlaying ? '暂停' : '播放'">
        <!-- 暂停图标 -->
        <svg v-if="isPlaying" width="28" height="28" viewBox="0 0 24 24" fill="currentColor">
          <rect x="6" y="4" width="4" height="16" rx="1"/>
          <rect x="14" y="4" width="4" height="16" rx="1"/>
        </svg>
        <!-- 播放图标 -->
        <svg v-else width="28" height="28" viewBox="0 0 24 24" fill="currentColor">
          <polygon points="6,3 20,12 6,21"/>
        </svg>
      </button>
    </div>
  </div>
</template>

<style scoped>
.nfc-audio-page {
  min-height: 100dvh;
  display: flex;
  align-items: center;
  justify-content: center;
  font-family: system-ui, -apple-system, sans-serif;
  padding: 2rem;
}
.is-dark.nfc-audio-page { background: #0f0f0f; color: #e5e5e5; }
.is-light.nfc-audio-page { background: #ffffff; color: #1a1a1a; }

.nfc-audio-card {
  width: 100%;
  max-width: 420px;
  display: flex;
  flex-direction: column;
  gap: 1rem;
  padding: 1.6rem 1.4rem;
  border-radius: 16px;
}
.is-dark .nfc-audio-card { background: #1a1a1a; border: 1px solid rgba(255,255,255,0.08); }
.is-light .nfc-audio-card { background: #f5f6f8; border: 1px solid rgba(0,0,0,0.06); box-shadow: 0 2px 12px rgba(0,0,0,0.06); }

.nfc-audio-title {
  font-size: 0.95rem;
  font-weight: 600;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.nfc-audio-progress-wrap {
  cursor: pointer;
  padding: 6px 0;
}
.nfc-audio-progress-track {
  height: 4px;
  border-radius: 2px;
  overflow: hidden;
}
.is-dark .nfc-audio-progress-track { background: rgba(255,255,255,0.12); }
.is-light .nfc-audio-progress-track { background: rgba(0,0,0,0.1); }
.nfc-audio-progress-fill {
  height: 100%;
  border-radius: 2px;
  background: #4361ee;
  transition: width 0.25s linear;
}

.nfc-audio-time {
  display: flex;
  justify-content: space-between;
  font-size: 0.8rem;
  opacity: 0.5;
  margin-top: -0.4rem;
}

.nfc-audio-play-btn {
  align-self: center;
  width: 56px;
  height: 56px;
  border-radius: 50%;
  border: none;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  background: #4361ee;
  color: white;
  transition: background 0.15s, transform 0.1s;
  margin-top: 0.4rem;
}
.nfc-audio-play-btn:hover { background: #3451de; }
.nfc-audio-play-btn:active { transform: scale(0.93); }
</style>
