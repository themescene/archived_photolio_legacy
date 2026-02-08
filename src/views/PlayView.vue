<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted } from 'vue'
import { useRouter } from 'vue-router'
import { useReportStore } from '@/stores/report'
import FoodCard from '@/components/templates/FoodCard.vue'
import WorkCard from '@/components/templates/WorkCard.vue'
import EntertainmentCard from '@/components/templates/EntertainmentCard.vue'
import SportsCard from '@/components/templates/SportsCard.vue'
import HobbyCard from '@/components/templates/HobbyCard.vue'
import ReflectionCard from '@/components/templates/ReflectionCard.vue'
import PixelSurfCard from '@/components/templates/PixelSurfCard.vue'
import type { TemplateType, Episode } from '@/types'

const router = useRouter()
const reportStore = useReportStore()

const audioRef = ref<HTMLAudioElement | null>(null)
const currentEpisodeIndex = ref(0)
const currentImageIndex = ref(0)
const isPlaying = ref(false)
const hasStarted = ref(false)
const currentCoverIndex = ref(0)

let coverTimer: number | null = null
let imageRotationTimer: number | null = null

// 触摸滑动相关
const touchStartX = ref(0)
const touchEndX = ref(0)

// 模板组件映射
const templateComponents: Record<TemplateType, any> = {
  food: FoodCard,
  work: WorkCard,
  entertainment: EntertainmentCard,
  sports: SportsCard,
  hobby: HobbyCard,
  reflection: ReflectionCard,
  pixel_surf: PixelSurfCard
}

// 检查是否有数据
onMounted(() => {
  if (!reportStore.reportData) {
    router.push('/')
    return
  }

  // 封面背景轮播（使用第一个Episode的图片）
  if (reportStore.reportData.episodes.length > 0) {
    const firstEpisode = reportStore.reportData.episodes[0]
    if (firstEpisode && firstEpisode.images.length > 0) {
      const imageCount = firstEpisode.images.length
      coverTimer = window.setInterval(() => {
        currentCoverIndex.value = (currentCoverIndex.value + 1) % imageCount
      }, 5000)
    }
  }
})

// 清理
onUnmounted(() => {
  if (audioRef.value) {
    audioRef.value.pause()
  }
  if (coverTimer) {
    clearInterval(coverTimer)
    coverTimer = null
  }
  if (imageRotationTimer) {
    clearInterval(imageRotationTimer)
    imageRotationTimer = null
  }
})

// 封面背景
const coverBg = computed(() => {
  if (!reportStore.reportData || reportStore.reportData.episodes.length === 0) return ''
  const firstEpisode = reportStore.reportData.episodes[0]
  if (!firstEpisode || firstEpisode.images.length === 0) return ''
  return firstEpisode.images[currentCoverIndex.value % firstEpisode.images.length]?.image_url || ''
})

// 当前Episode
const currentEpisode = computed<Episode | null>(() => {
  if (!reportStore.reportData) return null
  return reportStore.reportData.episodes[currentEpisodeIndex.value] || null
})

// 当前Episode的当前图片
const currentImageUrl = computed(() => {
  if (!currentEpisode.value || currentEpisode.value.images.length === 0) return ''
  const sortedImages = [...currentEpisode.value.images].sort((a, b) => a.display_order - b.display_order)
  return sortedImages[currentImageIndex.value % sortedImages.length]?.image_url || ''
})

// 当前Episode的所有图片（用于传递给模板）
const currentImages = computed(() => {
  if (!currentEpisode.value) return []
  return [...currentEpisode.value.images]
    .sort((a, b) => a.display_order - b.display_order)
    .map(img => img.image_url)
})

// 当前模板组件
const currentTemplateComponent = computed(() => {
  if (!currentEpisode.value) return null
  return templateComponents[currentEpisode.value.template_id]
})

// 总Episode数
const totalEpisodes = computed(() => reportStore.reportData?.episodes.length || 0)

// 开始播放
const startPlay = () => {
  if (reportStore.isProcessing || !reportStore.reportData) {
    return
  }
  hasStarted.value = true
  playCurrentEpisode()
}

// 播放当前Episode
const playCurrentEpisode = () => {
  if (!currentEpisode.value) return

  // 重置图片索引
  currentImageIndex.value = 0

  // 创建音频元素
  if (audioRef.value) {
    audioRef.value.pause()
  }

  const audio = new Audio(currentEpisode.value.audio_url)
  audioRef.value = audio

  // 启动图片轮播
  startImageRotation()

  // 播放音频
  audio.play()
  isPlaying.value = true

  // 音频播放结束
  audio.onended = () => {
    stopImageRotation()
    isPlaying.value = false

    // 播放下一个Episode
    if (currentEpisodeIndex.value < totalEpisodes.value - 1) {
      setTimeout(() => {
        currentEpisodeIndex.value++
        playCurrentEpisode()
      }, 500) // 500ms间隔
    } else {
      // 全部播放完成
      handlePlaybackComplete()
    }
  }
}

// 启动图片轮播
const startImageRotation = () => {
  stopImageRotation()

  if (!currentEpisode.value) return

  const transition = currentEpisode.value.image_transition
  const imageCount = currentEpisode.value.images.length

  // 如果是静态或只有一张图片，不轮播
  if (transition.type === 'static' || imageCount <= 1 || transition.interval === 0) {
    return
  }

  // 启动定时器
  imageRotationTimer = window.setInterval(() => {
    currentImageIndex.value = (currentImageIndex.value + 1) % imageCount
  }, transition.interval * 1000)
}

// 停止图片轮播
const stopImageRotation = () => {
  if (imageRotationTimer) {
    clearInterval(imageRotationTimer)
    imageRotationTimer = null
  }
}

// 播放完成
const handlePlaybackComplete = () => {
  // 可以显示分享按钮、重新播放等
  console.log('播放完成')
}

// 播放/暂停切换
const togglePlay = () => {
  if (!audioRef.value) return

  if (isPlaying.value) {
    audioRef.value.pause()
    stopImageRotation()
    isPlaying.value = false
  } else {
    audioRef.value.play()
    startImageRotation()
    isPlaying.value = true
  }
}

// 上一个Episode
const previousEpisode = () => {
  if (currentEpisodeIndex.value > 0) {
    // 停止当前播放
    stopImageRotation()
    if (audioRef.value) {
      audioRef.value.pause()
    }
    // 切换到上一章
    currentEpisodeIndex.value--
    // 重新播放（会自动启动图片轮播）
    playCurrentEpisode()
  }
}

// 下一个Episode
const nextEpisode = () => {
  if (currentEpisodeIndex.value < totalEpisodes.value - 1) {
    // 停止当前播放
    stopImageRotation()
    if (audioRef.value) {
      audioRef.value.pause()
    }
    // 切换到下一章
    currentEpisodeIndex.value++
    // 重新播放（会自动启动图片轮播）
    playCurrentEpisode()
  }
}

// 返回上传页面
const goBack = () => {
  if (confirm('确定要返回吗？当前播放进度将丢失。')) {
    stopImageRotation()
    if (audioRef.value) {
      audioRef.value.pause()
    }
    reportStore.reset()
    router.push('/')
  }
}

// 格式化时间（秒 -> mm:ss）
const formatTime = (seconds: number) => {
  const mins = Math.floor(seconds / 60)
  const secs = Math.floor(seconds % 60)
  return `${mins}:${secs.toString().padStart(2, '0')}`
}

// 手动切换到上一张图片
const previousImage = () => {
  if (!currentEpisode.value || currentEpisode.value.images.length <= 1) return

  const imageCount = currentEpisode.value.images.length
  currentImageIndex.value = (currentImageIndex.value - 1 + imageCount) % imageCount

  // 重启图片轮播定时器
  restartImageRotation()
}

// 手动切换到下一张图片
const nextImage = () => {
  if (!currentEpisode.value || currentEpisode.value.images.length <= 1) return

  const imageCount = currentEpisode.value.images.length
  currentImageIndex.value = (currentImageIndex.value + 1) % imageCount

  // 重启图片轮播定时器
  restartImageRotation()
}

// 重启图片轮播（用于手动切换后）
const restartImageRotation = () => {
  // 先停止当前定时器
  stopImageRotation()

  if (!currentEpisode.value) return

  const transition = currentEpisode.value.image_transition
  const imageCount = currentEpisode.value.images.length

  // 如果是静态或只有一张图片，不轮播
  if (transition.type === 'static' || imageCount <= 1 || transition.interval === 0) {
    return
  }

  // 重新启动定时器
  imageRotationTimer = window.setInterval(() => {
    currentImageIndex.value = (currentImageIndex.value + 1) % imageCount
  }, transition.interval * 1000)
}

// 触摸开始
const handleTouchStart = (e: TouchEvent) => {
  const touch = e.touches[0]
  if (touch) {
    touchStartX.value = touch.clientX
  }
}

// 触摸移动
const handleTouchMove = (e: TouchEvent) => {
  const touch = e.touches[0]
  if (touch) {
    touchEndX.value = touch.clientX
  }
}

// 触摸结束
const handleTouchEnd = () => {
  if (!currentEpisode.value || currentEpisode.value.images.length <= 1) return
  if (touchStartX.value === 0) return

  const swipeThreshold = 50 // 滑动阈值（像素）
  const diff = touchStartX.value - touchEndX.value

  if (Math.abs(diff) > swipeThreshold) {
    if (diff > 0) {
      // 向左滑动 -> 下一张
      nextImage()
    } else {
      // 向右滑动 -> 上一张
      previousImage()
    }
  }

  // 重置
  touchStartX.value = 0
  touchEndX.value = 0
}

// 移除这个watch，因为playCurrentEpisode中已经处理了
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

@keyframes pulse {
  0%,
  100% {
    opacity: 1;
  }
  50% {
    opacity: 0.7;
  }
}

@keyframes spin {
  from {
    transform: rotate(0deg);
  }
  to {
    transform: rotate(360deg);
  }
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
  touch-action: pan-y; /* 允许垂直滚动，但劫持水平滑动 */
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

/* 移动端优化 */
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
}

.back-btn {
  padding: 0.6rem 1.25rem;
  font-size: 0.9rem;
  background: rgba(255, 255, 255, 0.05);
  border-color: rgba(255, 255, 255, 0.1);
}

/* 过渡动画 */
.fade-enter-active,
.fade-leave-active {
  transition: opacity 0.5s ease;
}

.fade-enter-from,
.fade-leave-to {
  opacity: 0;
}

.slide-enter-active,
.slide-leave-active {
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
  from {
    opacity: 0;
    transform: translateY(-30px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

@keyframes fadeInUp {
  from {
    opacity: 0;
    transform: translateY(30px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

/* 响应式设计 */
@media (max-width: 768px) {
  .cover-title {
    font-size: 2rem;
  }

  .cover-subtitle {
    font-size: 1rem;
  }

  .start-button {
    padding: 1.25rem 2.5rem;
    font-size: 1.1rem;
  }

  .control-buttons {
    flex-wrap: wrap;
  }

  .control-info {
    flex-direction: column;
    gap: 0.5rem;
  }
}
</style>
