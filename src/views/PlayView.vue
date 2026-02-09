<script setup lang="ts">
import { ref, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { useReportStore } from '@/stores/report'
import { usePlayer } from '@/composables/usePlayer'
import type { ShareInfo } from '@/types'

const router = useRouter()
const reportStore = useReportStore()

// 使用播放器 composable
const reportData = ref(reportStore.reportData)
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

// 分享相关
const shareInfo = ref<ShareInfo | null>(null)
const isSaving = ref(false)
const shareError = ref('')
const copySuccess = ref(false)

// 构建完整分享URL
const fullShareUrl = ref('')

const buildShareUrl = (shareUrl: string) => {
  return `${window.location.origin}${shareUrl}`
}

// 自动保存分享
const autoSaveShare = async () => {
  if (isSaving.value || shareInfo.value) return

  isSaving.value = true
  shareError.value = ''

  try {
    const result = await reportStore.saveShare()
    shareInfo.value = result
    fullShareUrl.value = buildShareUrl(result.share_url)
  } catch (error) {
    shareError.value = '保存失败，请稍后重试'
    console.error('自动保存分享失败:', error)
  } finally {
    isSaving.value = false
  }
}

// 复制链接
const copyLink = async () => {
  if (!fullShareUrl.value) return
  try {
    await navigator.clipboard.writeText(fullShareUrl.value)
    copySuccess.value = true
    setTimeout(() => { copySuccess.value = false }, 2000)
  } catch {
    // fallback
    const input = document.createElement('input')
    input.value = fullShareUrl.value
    document.body.appendChild(input)
    input.select()
    document.execCommand('copy')
    document.body.removeChild(input)
    copySuccess.value = true
    setTimeout(() => { copySuccess.value = false }, 2000)
  }
}

// 下载链接txt文件
const downloadLinkFile = () => {
  if (!fullShareUrl.value) return
  const blob = new Blob([fullShareUrl.value], { type: 'text/plain;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `分享链接_${shareInfo.value?.share_id || 'report'}.txt`
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  URL.revokeObjectURL(url)
}

// 返回上传页面
const goBack = () => {
  if (confirm('确定要返回吗？当前播放进度将丢失。')) {
    reportStore.reset()
    router.push('/')
  }
}

onMounted(() => {
  if (!reportStore.reportData) {
    router.push('/')
    return
  }
  reportData.value = reportStore.reportData
  startCoverRotation()
  // 自动保存分享
  autoSaveShare()
})
</script>

<template>
  <div class="play-container">
    <!-- 封面页（未开始播放时显示） -->
    <Transition name="fade">
      <div v-if="!hasStarted" class="cover-page" :style="{ backgroundImage: coverBg ? `url(${coverBg})` : undefined }">
        <div class="cover-overlay"></div>
        <div class="cover-content">
          <h1 class="cover-title">{{ reportStore.reportData?.report_title || '即将开始...' }}</h1>
          <p class="cover-subtitle">{{ totalEpisodes }} 个精彩瞬间 · {{ formatTime(reportStore.reportData?.total_duration || 0) }}</p>
          <button
            @click="startPlay"
            class="start-button"
            :class="{ loading: reportStore.isProcessing }"
            :disabled="reportStore.isProcessing"
          >
            <span v-if="!reportStore.isProcessing" class="play-icon">▶</span>
            <span v-else class="loading-spinner">⏳</span>
            <span>{{ reportStore.isProcessing ? '正在整理回忆中...' : '开启回忆之旅' }}</span>
          </button>

          <!-- 分享区域（封面页底部） -->
          <div class="share-section" v-if="shareInfo">
            <div class="share-link-row">
              <input class="share-input" readonly :value="fullShareUrl" @click="($event.target as HTMLInputElement)?.select()" />
              <button @click="copyLink" class="share-btn">
                {{ copySuccess ? '已复制!' : '复制链接' }}
              </button>
              <button @click="downloadLinkFile" class="share-btn share-btn-secondary">
                下载.txt
              </button>
            </div>
          </div>
          <div class="share-section" v-else-if="isSaving">
            <p class="share-status">正在生成分享链接...</p>
          </div>
          <div class="share-section" v-else-if="shareError">
            <p class="share-error">{{ shareError }}</p>
            <button @click="autoSaveShare" class="share-btn">重试</button>
          </div>
        </div>
      </div>
    </Transition>

    <!-- 主内容区（播放时显示） -->
    <div v-if="hasStarted" class="main-content">
      <!-- 模板卡片切换（带图片轮播） -->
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

        <!-- 图片切换按钮（仅多图时显示） -->
        <div v-if="currentEpisode && currentEpisode.images.length > 1" class="image-nav-buttons">
          <button @click="previousImage" class="image-nav-btn image-nav-prev" aria-label="上一张图片">
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <polyline points="15 18 9 12 15 6"></polyline>
            </svg>
          </button>
          <button @click="nextImage" class="image-nav-btn image-nav-next" aria-label="下一张图片">
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <polyline points="9 18 15 12 9 6"></polyline>
            </svg>
          </button>
        </div>
      </div>

      <!-- 控制栏 -->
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
          <button @click="goBack" class="control-btn back-btn">返回</button>
          <!-- 播放中也显示分享按钮 -->
          <button v-if="shareInfo" @click="copyLink" class="control-btn share-inline-btn">
            {{ copySuccess ? '已复制!' : '分享链接' }}
          </button>
        </div>
      </div>
    </div>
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
  width: auto;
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

.start-button:hover:not(:disabled) {
  transform: translateY(-3px) scale(1.01);
  box-shadow: 0 18px 60px rgba(0, 0, 0, 0.65);
}

.start-button:disabled {
  opacity: 0.8;
  cursor: not-allowed;
}

.start-button.loading {
  animation: pulse 2s infinite;
}

.play-icon {
  font-size: 1.2rem;
}

.loading-spinner {
  font-size: 1.2rem;
  animation: spin 1.5s linear infinite;
}

/* 分享区域 */
.share-section {
  margin-top: 2rem;
  animation: fadeInUp 0.6s ease-out;
}

.share-link-row {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  flex-wrap: wrap;
  justify-content: center;
}

.share-input {
  flex: 1;
  min-width: 200px;
  max-width: 400px;
  padding: 0.6rem 1rem;
  background: rgba(255, 255, 255, 0.1);
  border: 1px solid rgba(255, 255, 255, 0.25);
  border-radius: 8px;
  color: white;
  font-size: 0.85rem;
  outline: none;
}

.share-input:focus {
  border-color: rgba(102, 126, 234, 0.6);
}

.share-btn {
  padding: 0.6rem 1.2rem;
  background: rgba(102, 126, 234, 0.6);
  border: 1px solid rgba(102, 126, 234, 0.8);
  color: white;
  border-radius: 8px;
  cursor: pointer;
  font-size: 0.85rem;
  font-weight: 500;
  transition: all 0.2s ease;
  white-space: nowrap;
}

.share-btn:hover {
  background: rgba(102, 126, 234, 0.8);
}

.share-btn-secondary {
  background: rgba(255, 255, 255, 0.1);
  border-color: rgba(255, 255, 255, 0.25);
}

.share-btn-secondary:hover {
  background: rgba(255, 255, 255, 0.2);
}

.share-status {
  color: rgba(255, 255, 255, 0.7);
  font-size: 0.85rem;
}

.share-error {
  color: #ff6b6b;
  font-size: 0.85rem;
  margin-bottom: 0.5rem;
}

.share-inline-btn {
  background: rgba(102, 126, 234, 0.4);
  border-color: rgba(102, 126, 234, 0.6);
  font-size: 0.85rem;
  padding: 0.5rem 1rem;
}

.share-inline-btn:hover {
  background: rgba(102, 126, 234, 0.6);
}

@keyframes pulse {
  0%, 100% { opacity: 1; }
  50% { opacity: 0.7; }
}

@keyframes spin {
  from { transform: rotate(0deg); }
  to { transform: rotate(360deg); }
}

/* 主内容区样式 */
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

/* 图片切换按钮 */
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
  border-color: rgba(255, 255, 255, 0.5);
  transform: scale(1.1);
}

.image-nav-btn:active {
  transform: scale(0.95);
}

.image-nav-btn svg {
  width: 24px;
  height: 24px;
}

@media (max-width: 768px) {
  .image-nav-btn {
    width: 40px;
    height: 40px;
  }
  .image-nav-btn svg {
    width: 20px;
    height: 20px;
  }
  .image-nav-buttons {
    padding: 0 0.5rem;
  }
}

/* 控制栏样式 */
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

.nav-btn {
  font-size: 0.95rem;
}

.control-footer {
  display: flex;
  justify-content: center;
  gap: 1rem;
}

.back-btn {
  padding: 0.6rem 1.25rem;
  font-size: 0.9rem;
  background: rgba(255, 255, 255, 0.05);
  border-color: rgba(255, 255, 255, 0.1);
}

/* 过渡动画 */
.fade-enter-active, .fade-leave-active {
  transition: opacity 0.5s ease;
}
.fade-enter-from, .fade-leave-to {
  opacity: 0;
}

.slide-enter-active, .slide-leave-active {
  transition: all 0.8s ease;
}
.slide-enter-from {
  opacity: 0;
  transform: translateX(100%);
}
.slide-leave-to {
  opacity: 0;
  transform: translateX(-100%);
}

@keyframes fadeInDown {
  from { opacity: 0; transform: translateY(-30px); }
  to { opacity: 1; transform: translateY(0); }
}

@keyframes fadeInUp {
  from { opacity: 0; transform: translateY(30px); }
  to { opacity: 1; transform: translateY(0); }
}

/* 响应式设计 */
@media (max-width: 768px) {
  .cover-title { font-size: 2rem; }
  .cover-subtitle { font-size: 1rem; }
  .start-button { padding: 1.25rem 2.5rem; font-size: 1.1rem; }
  .control-buttons { flex-wrap: wrap; }
  .control-info { flex-direction: column; gap: 0.5rem; }
  .share-link-row { flex-direction: column; }
  .share-input { max-width: 100%; }
}
</style>
