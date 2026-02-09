<script setup lang="ts">
import { ref, onMounted } from 'vue'
import { usePlayer } from '@/composables/usePlayer'
import type { AnnualReportData } from '@/types'

const props = defineProps<{
  shareId: string
}>()

const reportData = ref<AnnualReportData | null>(null)
const isLoading = ref(true)
const loadError = ref('')

const apiBaseUrl = import.meta.env.VITE_API_BASE_URL || '/api'

// 使用播放器 composable
const {
  currentEpisodeIndex,
  currentImageIndex,
  isPlaying,
  hasStarted,
  coverBg,
  currentEpisode,
  currentImageUrl,
  currentImages,
  currentTemplateComponent,
  totalEpisodes,
  startCoverRotation,
  startPlay,
  togglePlay,
  previousEpisode,
  nextEpisode,
  previousImage,
  nextImage,
  handleTouchStart,
  handleTouchMove,
  handleTouchEnd,
  formatTime
} = usePlayer(reportData)

// 加载分享数据
onMounted(async () => {
  try {
    const response = await fetch(`${apiBaseUrl}/share/${props.shareId}`)
    if (!response.ok) {
      if (response.status === 404) {
        loadError.value = '分享不存在或已过期'
      } else {
        loadError.value = '加载失败，请稍后重试'
      }
      return
    }

    const result = await response.json()
    if (result.status === 'success' && result.data?.report) {
      reportData.value = result.data.report
      startCoverRotation()
    } else {
      loadError.value = '数据格式错误'
    }
  } catch (error) {
    loadError.value = '网络错误，请检查连接'
    console.error('加载分享失败:', error)
  } finally {
    isLoading.value = false
  }
})
</script>

<template>
  <div class="play-container">
    <!-- 加载中 -->
    <div v-if="isLoading" class="loading-page">
      <div class="loading-content">
        <div class="loading-spinner-large">⏳</div>
        <p>正在加载回忆...</p>
      </div>
    </div>

    <!-- 错误页 -->
    <div v-else-if="loadError" class="error-page">
      <div class="error-content">
        <div class="error-icon">😢</div>
        <h2>{{ loadError }}</h2>
        <p class="error-hint">链接可能已失效或输入有误</p>
        <a href="/" class="create-own-btn">创建你自己的年度回忆</a>
      </div>
    </div>

    <!-- 封面页 -->
    <template v-else>
      <Transition name="fade">
        <div v-if="!hasStarted" class="cover-page" :style="{ backgroundImage: coverBg ? `url(${coverBg})` : undefined }">
          <div class="cover-overlay"></div>
          <div class="cover-content">
            <h1 class="cover-title">{{ reportData?.report_title || '年度回忆' }}</h1>
            <p class="cover-subtitle">{{ totalEpisodes }} 个精彩瞬间 · {{ formatTime(reportData?.total_duration || 0) }}</p>
            <button @click="startPlay" class="start-button">
              <span class="play-icon">▶</span>
              <span>开启回忆之旅</span>
            </button>
            <a href="/" class="create-link">也来创建你的年度回忆?</a>
          </div>
        </div>
      </Transition>

      <!-- 主内容区（播放时显示） -->
      <div v-if="hasStarted" class="main-content">
        <div
          class="card-container"
          @touchstart="handleTouchStart"
          @touchmove="handleTouchMove"
          @touchend="handleTouchEnd"
        >
          <Transition name="slide" mode="out-in">
            <component
              v-if="currentTemplateComponent && currentEpisode"
              :is="currentTemplateComponent"
              :key="currentEpisodeIndex"
              :h1="currentEpisode.copywriting.h1"
              :h3="currentEpisode.copywriting.h2"
              :body="currentEpisode.copywriting.body"
              :imageUrl="currentImageUrl"
              :images="currentImages"
              :currentImageIndex="currentImageIndex"
            />
          </Transition>

          <div v-if="currentEpisode && currentEpisode.images.length > 1" class="image-nav-buttons">
            <button @click="previousImage" class="image-nav-btn" aria-label="上一张图片">
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <polyline points="15 18 9 12 15 6"></polyline>
              </svg>
            </button>
            <button @click="nextImage" class="image-nav-btn" aria-label="下一张图片">
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <polyline points="9 18 15 12 9 6"></polyline>
              </svg>
            </button>
          </div>
        </div>

        <div class="controls">
          <div class="control-info">
            <div class="episode-indicator">
              第 {{ currentEpisodeIndex + 1 }} / {{ totalEpisodes }} 章
            </div>
            <div class="image-indicator" v-if="currentEpisode && currentEpisode.images.length > 1">
              图片 {{ currentImageIndex + 1 }} / {{ currentEpisode.images.length }}
            </div>
          </div>

          <div class="control-buttons">
            <button @click="previousEpisode" class="control-btn nav-btn" :disabled="currentEpisodeIndex === 0">
              ⏮ 上一章
            </button>
            <button @click="togglePlay" class="control-btn play-pause-btn">
              <span v-if="isPlaying">⏸ 暂停</span>
              <span v-else>▶ 播放</span>
            </button>
            <button @click="nextEpisode" class="control-btn nav-btn" :disabled="currentEpisodeIndex === totalEpisodes - 1">
              下一章 ⏭
            </button>
          </div>

          <div class="control-footer">
            <a href="/" class="control-btn create-btn">创建我的回忆</a>
          </div>
        </div>
      </div>
    </template>
  </div>
</template>

<style scoped>
.play-container {
  width: 100%;
  height: 100vh;
  position: relative;
  overflow: hidden;
  background: #000;
}

/* 加载页 */
.loading-page, .error-page {
  width: 100%;
  height: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  color: white;
}

.loading-content, .error-content {
  text-align: center;
}

.loading-spinner-large {
  font-size: 3rem;
  animation: spin 1.5s linear infinite;
  margin-bottom: 1rem;
}

.error-icon {
  font-size: 4rem;
  margin-bottom: 1rem;
}

.error-content h2 {
  font-size: 1.5rem;
  margin-bottom: 0.5rem;
}

.error-hint {
  color: rgba(255, 255, 255, 0.6);
  margin-bottom: 2rem;
}

.create-own-btn, .create-btn {
  display: inline-block;
  padding: 0.8rem 2rem;
  background: rgba(102, 126, 234, 0.6);
  border: 1px solid rgba(102, 126, 234, 0.8);
  color: white;
  border-radius: 10px;
  text-decoration: none;
  font-size: 1rem;
  transition: all 0.2s ease;
}

.create-own-btn:hover, .create-btn:hover {
  background: rgba(102, 126, 234, 0.8);
  transform: translateY(-2px);
}

.create-link {
  display: block;
  margin-top: 2rem;
  color: rgba(255, 255, 255, 0.5);
  font-size: 0.85rem;
  text-decoration: none;
  transition: color 0.2s;
}

.create-link:hover {
  color: rgba(255, 255, 255, 0.8);
}

/* 封面页样式 */
.cover-page {
  position: absolute;
  top: 0;
  left: 0;
  width: 100%;
  height: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  background-repeat: no-repeat;
  background-size: cover;
  background-position: center center;
  z-index: 10;
}

.cover-content {
  text-align: center;
  padding: 2rem;
  position: relative;
  z-index: 12;
}

.cover-overlay {
  position: absolute;
  inset: 0;
  background: rgba(0,0,0,0.62);
  z-index: 11;
}

.cover-title {
  font-size: 3rem;
  font-weight: 800;
  color: white;
  margin-bottom: 1rem;
  text-shadow: 0 4px 12px rgba(0, 0, 0, 0.3);
  animation: fadeInDown 1s ease-out;
}

.cover-subtitle {
  font-size: 1.2rem;
  color: rgba(255, 255, 255, 0.9);
  margin-bottom: 3rem;
  text-shadow: 0 2px 8px rgba(0, 0, 0, 0.3);
  animation: fadeInDown 1s ease-out 0.2s backwards;
}

.start-button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.75rem;
  padding: 1.25rem 3rem;
  background: rgba(132, 132, 132, 0.486);
  color: #ffffff;
  border: none;
  border-radius: 12px;
  font-size: 1.25rem;
  font-weight: 800;
  cursor: pointer;
  transition: transform 0.18s ease, box-shadow 0.18s ease;
  box-shadow: 0 8px 30px rgba(0, 0, 0, 0.338);
  animation: fadeInUp 1s ease-out 0.5s backwards;
}

.start-button:hover {
  transform: translateY(-3px) scale(1.01);
  box-shadow: 0 18px 60px rgba(0, 0, 0, 0.65);
}

.play-icon { font-size: 1.2rem; }

/* 主内容区 */
.main-content {
  width: 100%;
  height: 100%;
  display: flex;
  flex-direction: column;
}

.card-container {
  flex: 1;
  position: relative;
  overflow: hidden;
  touch-action: pan-y;
}

.image-nav-buttons {
  position: absolute;
  top: 50%;
  left: 0;
  right: 0;
  transform: translateY(-50%);
  display: flex;
  justify-content: space-between;
  padding: 0 1rem;
  pointer-events: none;
  z-index: 100;
}

.image-nav-btn {
  pointer-events: auto;
  width: 48px;
  height: 48px;
  border-radius: 50%;
  background: rgba(0, 0, 0, 0.5);
  border: 1px solid rgba(255, 255, 255, 0.3);
  color: white;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: all 0.3s ease;
  backdrop-filter: blur(5px);
}

.image-nav-btn:hover {
  background: rgba(0, 0, 0, 0.7);
  transform: scale(1.1);
}

/* 控制栏 */
.controls {
  background: rgba(0, 0, 0, 0.85);
  backdrop-filter: blur(10px);
  padding: 1.5rem;
}

.control-info {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 1rem;
  color: rgba(255, 255, 255, 0.9);
  font-size: 0.95rem;
}

.episode-indicator {
  font-weight: 600;
  padding: 0.5rem 1rem;
  background: rgba(102, 126, 234, 0.3);
  border-radius: 8px;
}

.image-indicator {
  font-size: 0.85rem;
  color: rgba(255, 255, 255, 0.7);
}

.control-buttons {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 1rem;
  margin-bottom: 1rem;
}

.control-btn {
  padding: 0.75rem 1.5rem;
  background: rgba(255, 255, 255, 0.1);
  border: 1px solid rgba(255, 255, 255, 0.2);
  color: white;
  border-radius: 8px;
  cursor: pointer;
  font-size: 1rem;
  font-weight: 500;
  transition: all 0.3s ease;
  text-decoration: none;
}

.control-btn:hover:not(:disabled) {
  background: rgba(255, 255, 255, 0.2);
  transform: translateY(-2px);
}

.control-btn:disabled {
  opacity: 0.3;
  cursor: not-allowed;
}

.play-pause-btn {
  font-size: 1.1rem;
  padding: 0.85rem 2rem;
  background: rgba(102, 126, 234, 0.6);
  border-color: rgba(102, 126, 234, 0.8);
}

.play-pause-btn:hover:not(:disabled) {
  background: rgba(102, 126, 234, 0.8);
  box-shadow: 0 4px 12px rgba(102, 126, 234, 0.5);
}

.nav-btn { font-size: 0.95rem; }

.control-footer {
  display: flex;
  justify-content: center;
}

/* 动画 */
.fade-enter-active, .fade-leave-active { transition: opacity 0.5s ease; }
.fade-enter-from, .fade-leave-to { opacity: 0; }

.slide-enter-active, .slide-leave-active { transition: all 0.8s ease; }
.slide-enter-from { opacity: 0; transform: translateX(100%); }
.slide-leave-to { opacity: 0; transform: translateX(-100%); }

@keyframes fadeInDown {
  from { opacity: 0; transform: translateY(-30px); }
  to { opacity: 1; transform: translateY(0); }
}
@keyframes fadeInUp {
  from { opacity: 0; transform: translateY(30px); }
  to { opacity: 1; transform: translateY(0); }
}
@keyframes spin {
  from { transform: rotate(0deg); }
  to { transform: rotate(360deg); }
}

@media (max-width: 768px) {
  .cover-title { font-size: 2rem; }
  .cover-subtitle { font-size: 1rem; }
  .start-button { padding: 1.25rem 2.5rem; font-size: 1.1rem; }
  .control-buttons { flex-wrap: wrap; }
  .control-info { flex-direction: column; gap: 0.5rem; }
  .image-nav-btn { width: 40px; height: 40px; }
  .image-nav-buttons { padding: 0 0.5rem; }
}
</style>
