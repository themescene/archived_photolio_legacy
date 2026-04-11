<script setup lang="ts">
import { ref, onMounted, onUnmounted } from 'vue'
import { useRoute } from 'vue-router'
import { useThemeStore } from '@/stores/theme'
import { useLangStore } from '@/stores/lang'

const route = useRoute()
const themeStore = useThemeStore()
const langStore = useLangStore()
const t = (key: Parameters<typeof langStore.t>[0]) => langStore.t(key)
const tf = (key: Parameters<typeof langStore.tf>[0], ...args: (string | number)[]) => langStore.tf(key, ...args)

// 对联数据
const coupletData = ref({
  topCouplet: '',
  bottomCouplet: '',
  horizontal: '',
  imageA: '',
  imageB: ''
})

const loading = ref(false)
const error = ref('')

// 图片轮播状态
const currentImageIndex = ref(0)
const autoPlayInterval = ref<number | null>(null)

// 图片轮播控制
const prevImage = () => {
  currentImageIndex.value = currentImageIndex.value === 0 ? 1 : 0
  resetAutoPlay()
}

const nextImage = () => {
  currentImageIndex.value = currentImageIndex.value === 0 ? 1 : 0
  resetAutoPlay()
}

// 自动轮播
const startAutoPlay = () => {
  stopAutoPlay()
  autoPlayInterval.value = window.setInterval(() => {
    currentImageIndex.value = currentImageIndex.value === 0 ? 1 : 0
  }, 3000) // 每3秒切换一次
}

const stopAutoPlay = () => {
  if (autoPlayInterval.value) {
    clearInterval(autoPlayInterval.value)
    autoPlayInterval.value = null
  }
}

const resetAutoPlay = () => {
  stopAutoPlay()
  startAutoPlay()
}

// 从URL参数获取对联数据
onMounted(async () => {
  const shareId = route.params.shareId as string

  try {
    loading.value = true
    const response = await fetch(`/api/share/${shareId}`)
    if (!response.ok) {
      throw new Error(t('cdv_fetch_failed'))
    }

    const result = await response.json()
    console.log('API响应状态:', result.status)
    if (result.status !== 'success') {
      throw new Error(tf('cdv_api_error', result.message || t('sm_unknown_error')))
    }

    const report = result.data.report

    // 从copywriting或body中提取对联内容
    const bodyText = report.episodes?.[0]?.copywriting?.body || report.episodes?.[0]?.body || ''

    // 解析对联内容
    const topMatch = bodyText.match(/上联：([^\n]+)/)
    const bottomMatch = bodyText.match(/下联：([^\n]+)/)
    const horizontalMatch = bodyText.match(/横批：([^\n]+)/)

    // 处理图片URL - 可能是对象或字符串
    const getImageUrl = (img: any): string => {
      if (!img) return ''
      // 如果是对象，取 image_url 字段
      if (typeof img === 'object' && img.image_url) {
        const url = img.image_url
        // 如果是相对路径，添加后端基础URL
        if (url.startsWith('/')) {
          return `${import.meta.env.VITE_API_BASE_URL || '/api'}${url}`
        }
        return url
      }
      // 如果是 base64 字符串，直接返回
      if (typeof img === 'string' && img.startsWith('data:')) {
        return img
      }
      // 如果是相对路径字符串
      if (typeof img === 'string' && img.startsWith('/')) {
        return `${import.meta.env.VITE_API_BASE_URL || '/api'}${img}`
      }
      // 其他情况，假设是完整 URL
      return img
    }

    const images = report.episodes?.[0]?.images || []

    coupletData.value = {
      topCouplet: topMatch?.[1]?.trim() || '',
      bottomCouplet: bottomMatch?.[1]?.trim() || '',
      horizontal: horizontalMatch?.[1]?.trim() || '',
      imageA: getImageUrl(images[0]),
      imageB: getImageUrl(images[1])
    }

    console.log('最终对联数据:', coupletData.value)
    console.log('原始图片数据:', images)

    // 启动自动轮播
    startAutoPlay()
  } catch (err: any) {
    error.value = err.message || t('sm_load_failed')
    console.error('加载对联数据失败:', err)
  } finally {
    loading.value = false
  }
})

// 组件卸载时清理定时器
onUnmounted(() => {
  stopAutoPlay()
})
</script>

<template>
  <div class="couplet-display-root" :class="themeStore.isDark ? 'is-dark' : 'is-light'">
    <!-- 加载状态 -->
    <div v-if="loading" class="loading-overlay">
      <div class="loading-content">
        <div class="spinner"></div>
        <p class="loading-text">{{ t('sm_loading') }}</p>
      </div>
    </div>

    <!-- 错误提示 -->
    <div v-if="error" class="error-toast">
      {{ error }}
    </div>

    <!-- 对联展示区域 -->
    <div v-if="!loading && !error" class="display-container">
      <!-- 传统春联展示区域 -->
      <div class="traditional-couplet-container">
        <!-- 横批 -->
        <div class="couplet-horizontal">
          <div class="horizontal-paper">
            {{ coupletData.horizontal }}
          </div>
        </div>

        <!-- 主体：上联区域 + 照片区 + 下联区域 -->
        <div class="couplet-body">
          <!-- 左侧：下联区域 -->
          <div class="couplet-side left-side">
            <div class="couplet-paper vertical-text">
              {{ coupletData.bottomCouplet }}
            </div>
          </div>

          <!-- 中间：照片轮播（主要展示区） -->
          <div class="photo-slider-container">
            <div class="photo-slider" :class="{ 'slide-left': currentImageIndex === 0, 'slide-right': currentImageIndex === 1 }">
              <!-- 照片A -->
              <div class="photo-slide photo-a" v-if="coupletData.imageA">
                <img :src="coupletData.imageA" alt="Photo A" />
              </div>
              <!-- 照片B -->
              <div class="photo-slide photo-b" v-if="coupletData.imageB">
                <img :src="coupletData.imageB" alt="Photo B" />
              </div>
            </div>

            <!-- 左右箭头 -->
            <button @click="prevImage" class="slider-arrow arrow-left">
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M15 19l-7-7 7-7" />
              </svg>
            </button>
            <button @click="nextImage" class="slider-arrow arrow-right">
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M9 5l7 7-7 7" />
              </svg>
            </button>

            <!-- 指示器 -->
            <div class="slider-indicators">
              <div
                class="indicator"
                :class="{ active: currentImageIndex === 0 }"
                @click="currentImageIndex = 0"
              ></div>
              <div
                class="indicator"
                :class="{ active: currentImageIndex === 1 }"
                @click="currentImageIndex = 1"
              ></div>
            </div>
          </div>

          <!-- 右侧：上联 -->
          <div class="couplet-side right-side">
            <div class="couplet-paper vertical-text">
              {{ coupletData.topCouplet }}
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
/* ==================== 基础容器 ==================== */
.couplet-display-root {
  min-height: 100vh;
  width: 100%;
  position: relative;
  background: linear-gradient(135deg, #AA381E 0%, #C41E3A 100%);
  color: #FFD700;
  font-family: system-ui, -apple-system, sans-serif;
}

.is-dark .couplet-display-root {
  background: linear-gradient(135deg, #5a1a0a 0%, #7a0f1a 100%);
}

/* ==================== 展示容器 ==================== */
.display-container {
  max-width: 800px;
  margin: 0 auto;
  padding: 2rem 1rem;
  min-height: 100vh;
  display: flex;
  flex-direction: column;
}

/* ==================== 横批 ==================== */
.couplet-horizontal {
  display: flex;
  justify-content: center;
  padding: 0 1rem 1rem 1rem;
}

.horizontal-paper {
  background: linear-gradient(180deg, #C41E3A 0%, #AA381E 100%);
  color: #FFD700;
  font-size: 1.8rem;
  font-weight: 700;
  font-family: 'SimSun', 'STSong', 'Noto Serif SC', serif;
  letter-spacing: 0.3em;
  padding: 0.8rem 2rem;
  border-radius: 0.5rem;
  border: 3px solid #FFD700;
  box-shadow:
    0 4px 12px rgba(0, 0, 0, 0.3),
    inset 0 1px 2px rgba(255, 215, 0, 0.2);
  text-align: center;
  writing-mode: horizontal-tb;
}

/* ==================== 春联主体 ==================== */
.couplet-body {
  display: flex;
  gap: 1rem;
  padding: 1rem 0;
  flex: 1;
}

/* ==================== 春联两侧 ==================== */
.couplet-side {
  flex: 0 0 80px;
  display: flex;
  flex-direction: column;
  justify-content: center;
  align-items: center;
  gap: 0.5rem;
}

/* ==================== 侧边照片 ==================== */
.side-photo {
  width: 100%;
  aspect-ratio: 3/4;
  border-radius: 0.5rem;
  overflow: hidden;
  border: 2px solid rgba(255, 215, 0, 0.3);
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.2);
}

.side-photo img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

/* ==================== 春联纸张 ==================== */
.couplet-paper {
  background: linear-gradient(180deg, #C41E3A 0%, #AA381E 100%);
  color: #FFD700;
  font-size: 1.4rem;
  font-weight: 700;
  font-family: 'SimSun', 'STSong', 'Noto Serif SC', serif;
  letter-spacing: 0.15em;
  padding: 1.5rem 0.8rem;
  border: 2px solid #FFD700;
  border-radius: 0.3rem;
  box-shadow:
    0 4px 12px rgba(0, 0, 0, 0.3),
    inset 0 1px 2px rgba(255, 215, 0, 0.2);
  display: flex;
  align-items: center;
  justify-content: center;
  writing-mode: vertical-rl;
  text-orientation: upright;
  line-height: 1.8;
}

.left-side .couplet-paper {
  border-top-left-radius: 0.5rem;
  border-bottom-left-radius: 0.5rem;
}

.right-side .couplet-paper {
  border-top-right-radius: 0.5rem;
  border-bottom-right-radius: 0.5rem;
}

.vertical-text {
  writing-mode: vertical-rl;
  text-orientation: upright;
}

/* ==================== 照片轮播容器 ==================== */
.photo-slider-container {
  flex: 1;
  position: relative;
  background: rgba(0, 0, 0, 0.3);
  border: 2px solid rgba(255, 215, 0, 0.3);
  border-radius: 1rem;
  overflow: hidden;
  min-height: 300px;
}

.photo-slider {
  position: relative;
  width: 200%;
  height: 100%;
  display: flex;
  transition: transform 0.5s ease-in-out;
}

.photo-slider.slide-left {
  transform: translateX(0);
}

.photo-slider.slide-right {
  transform: translateX(-50%);
}

.photo-slide {
  width: 50%;
  height: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
}

.photo-slide img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

/* ==================== 导航箭头 ==================== */
.slider-arrow {
  position: absolute;
  top: 50%;
  transform: translateY(-50%);
  width: 48px;
  height: 48px;
  border-radius: 50%;
  background: rgba(255, 215, 0, 0.2);
  border: 2px solid rgba(255, 215, 0, 0.4);
  color: #FFD700;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: all 0.2s;
  z-index: 10;
}

.slider-arrow:hover {
  background: rgba(255, 215, 0, 0.3);
}

.slider-arrow:active {
  transform: translateY(-50%) scale(0.95);
}

.arrow-left {
  left: 0.5rem;
}

.arrow-right {
  right: 0.5rem;
}

/* ==================== 指示器 ==================== */
.slider-indicators {
  position: absolute;
  bottom: 1rem;
  left: 50%;
  transform: translateX(-50%);
  display: flex;
  gap: 0.5rem;
  z-index: 10;
}

.indicator {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: rgba(255, 215, 0, 0.3);
  cursor: pointer;
  transition: all 0.2s;
}

.indicator:hover {
  background: rgba(255, 215, 0, 0.5);
}

.indicator.active {
  background: #FFD700;
  width: 24px;
  border-radius: 1rem;
}

/* ==================== 加载遮罩 ==================== */
.loading-overlay {
  position: fixed;
  inset: 0;
  background: rgba(170, 56, 30, 0.9);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 1000;
  backdrop-filter: blur(4px);
}

.loading-content {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 1rem;
}

.spinner {
  width: 4rem;
  height: 4rem;
  border: 4px solid rgba(255, 215, 0, 0.2);
  border-top-color: #FFD700;
  border-radius: 50%;
  animation: spin 0.8s linear infinite;
}

@keyframes spin {
  to { transform: rotate(360deg); }
}

.loading-text {
  font-size: 1.2rem;
  font-weight: 600;
  color: #FFD700;
  animation: pulse 1.5s ease-in-out infinite;
}

@keyframes pulse {
  0%, 100% { opacity: 1; }
  50% { opacity: 0.5; }
}

/* ==================== 错误提示 ==================== */
.error-toast {
  position: fixed;
  top: 1rem;
  left: 50%;
  transform: translateX(-50%);
  background: #ff4d4f;
  color: white;
  padding: 0.75rem 1.5rem;
  border-radius: 0.75rem;
  font-size: 0.9rem;
  z-index: 1001;
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.2);
  animation: slideDown 0.3s ease-out;
}

@keyframes slideDown {
  from {
    opacity: 0;
    transform: translate(-50%, -20px);
  }
  to {
    opacity: 1;
    transform: translate(-50%, 0);
  }
}

/* ==================== 移动端适配 ==================== */
@media (max-width: 768px) {
  .display-container {
    padding: 1rem 0.4rem;
  }

  .couplet-body {
    gap: 0.4rem;
  }

  .couplet-side {
    flex: 0 0 58px;
  }

  .horizontal-paper {
    font-size: 1.3rem;
    padding: 0.6rem 1rem;
    letter-spacing: 0.2em;
  }

  .couplet-paper {
    font-size: 1.05rem;
    padding: 1rem 0.45rem;
    letter-spacing: 0.1em;
  }

  .slider-arrow {
    width: 32px;
    height: 32px;
  }

  .slider-arrow svg {
    width: 16px;
    height: 16px;
  }

  .arrow-left  { left: 0.25rem; }
  .arrow-right { right: 0.25rem; }
}
</style>
