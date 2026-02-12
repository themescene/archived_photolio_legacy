<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted } from 'vue'
import { useRouter } from 'vue-router'
import { useReportStore } from '@/stores/report'
import { usePlayer } from '@/composables/usePlayer'
import type { ShareInfo } from '@/types'

const router = useRouter()
const reportStore = useReportStore()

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

// 横竖屏检测
const isLandscape = ref(window.innerWidth > window.innerHeight)
const onResize = () => { isLandscape.value = window.innerWidth > window.innerHeight }
onMounted(() => window.addEventListener('resize', onResize))
onUnmounted(() => window.removeEventListener('resize', onResize))

// 是否有音频
const hasAudio = computed(() => Boolean(currentEpisode.value?.audio_url))

// 分享相关
const shareInfo = ref<ShareInfo | null>(null)
const isSaving = ref(false)
const shareError = ref('')
const copySuccess = ref(false)
const fullShareUrl = ref('')

const buildShareUrl = (shareUrl: string) => `${window.location.origin}${shareUrl}`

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

const copyLink = async () => {
  if (!fullShareUrl.value) return
  try {
    await navigator.clipboard.writeText(fullShareUrl.value)
    copySuccess.value = true
    setTimeout(() => { copySuccess.value = false }, 2000)
  } catch {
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

const goBack = () => {
  reportStore.reset()
  router.push('/')
}

onMounted(() => {
  if (!reportStore.reportData) {
    router.push('/')
    return
  }
  reportData.value = reportStore.reportData
  startCoverRotation()
  autoSaveShare()
})
</script>

<template>
  <div class="play-container" :class="{ 'full-height': !hasStarted || isLandscape }">

    <!-- 封面页 -->
    <Transition name="fade">
      <div v-if="!hasStarted" class="cover-page"
        :style="{ backgroundImage: coverBg ? `url(${coverBg})` : undefined }">
        <div class="cover-overlay"></div>
        <div class="cover-content">
          <h1 class="cover-title">{{ reportStore.reportData?.report_title || '即将开始...' }}</h1>
          <p class="cover-subtitle">
            {{ totalEpisodes }} 个精彩瞬间 · {{ formatTime(reportStore.reportData?.total_duration || 0) }}
          </p>
          <button @click="startPlay" class="start-button"
            :class="{ loading: reportStore.isProcessing }"
            :disabled="reportStore.isProcessing">
            <span v-if="!reportStore.isProcessing" class="play-icon">▶</span>
            <span v-else class="loading-spinner">⏳</span>
            <span>{{ reportStore.isProcessing ? '正在整理回忆中...' : '开启回忆之旅' }}</span>
          </button>
          <div class="share-section" v-if="shareInfo">
            <div class="share-link-row">
              <input class="share-input" readonly :value="fullShareUrl"
                @click="($event.target as HTMLInputElement)?.select()" />
              <button @click="copyLink" class="share-btn">{{ copySuccess ? '已复制!' : '复制链接' }}</button>
              <button @click="downloadLinkFile" class="share-btn share-btn-secondary">下载.txt</button>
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

    <!-- 播放主内容 -->
    <div v-if="hasStarted" class="main-content" :class="isLandscape ? 'landscape' : 'portrait'">
      <!-- 卡片容器 -->
      <div class="card-container"
        @touchstart="handleTouchStart"
        @touchmove="handleTouchMove"
        @touchend="handleTouchEnd">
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

        <!-- 多图切换按钮 -->
        <div v-if="currentEpisode && currentEpisode.images.length > 1" class="image-nav-buttons">
          <button @click="previousImage" class="image-nav-btn" aria-label="上一张图片">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <polyline points="15 18 9 12 15 6"></polyline>
            </svg>
          </button>
          <button @click="nextImage" class="image-nav-btn" aria-label="下一张图片">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <polyline points="9 18 15 12 9 6"></polyline>
            </svg>
          </button>
        </div>
      </div>

      <!-- 控制栏 -->
      <div class="controls">
        <!-- 指示器行：仅多章时显示 -->
        <div v-if="totalEpisodes > 1 || (currentEpisode && currentEpisode.images.length > 1)" class="ctrl-indicators">
          <span v-if="totalEpisodes > 1" class="episode-ind">
            第 {{ currentEpisodeIndex + 1 }} / {{ totalEpisodes }} 章
          </span>
          <span v-if="currentEpisode && currentEpisode.images.length > 1" class="img-ind">
            图 {{ currentImageIndex + 1 }} / {{ currentEpisode.images.length }}
          </span>
        </div>

        <!-- 主控按钮行 -->
        <div class="ctrl-main" v-if="totalEpisodes > 1 || hasAudio">
          <button v-if="totalEpisodes > 1"
            @click="previousEpisode"
            class="ctrl-btn nav-btn"
            :disabled="currentEpisodeIndex === 0">
            ⏮ 上一章
          </button>

          <button v-if="hasAudio"
            @click="togglePlay"
            class="ctrl-btn play-btn">
            <span v-if="isPlaying">⏸ 暂停</span>
            <span v-else>▶ 播放</span>
          </button>

          <button v-if="totalEpisodes > 1"
            @click="nextEpisode"
            class="ctrl-btn nav-btn"
            :disabled="currentEpisodeIndex === totalEpisodes - 1">
            下一章 ⏭
          </button>
        </div>

        <!-- 底部功能行 -->
        <div class="ctrl-footer">
          <button @click="goBack" class="ctrl-btn back-btn">返回</button>
          <button v-if="shareInfo" @click="copyLink" class="ctrl-btn share-btn-inline">
            {{ copySuccess ? '已复制!' : '分享链接' }}
          </button>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
/* ====== 容器 ====== */
.play-container {
  width: 100%;
  background: #000;
  position: relative;
}
.play-container.full-height {
  height: 100vh;
  overflow: hidden;
}

/* ====== 封面页 ====== */
.cover-page {
  position: absolute;
  top: 0; left: 0; width: 100%; height: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  background-repeat: no-repeat;
  background-size: cover;
  background-position: center;
  z-index: 10;
}
.cover-overlay {
  position: absolute;
  inset: 0;
  background: rgba(0, 0, 0, 0.62);
  z-index: 11;
}
.cover-content {
  text-align: center;
  padding: 2rem;
  position: relative;
  z-index: 12;
  max-width: 90%;
}
.cover-title {
  font-size: 2.2rem;
  font-weight: 800;
  color: white;
  margin-bottom: 0.75rem;
  text-shadow: 0 4px 12px rgba(0,0,0,0.3);
  animation: fadeInDown 1s ease-out;
}
.cover-subtitle {
  font-size: 1rem;
  color: rgba(255,255,255,0.9);
  margin-bottom: 2rem;
  animation: fadeInDown 1s ease-out 0.2s backwards;
}
.start-button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.5rem;
  padding: 0.9rem 2.2rem;
  background: rgba(132,132,132,0.486);
  color: #fff;
  border: none;
  border-radius: 12px;
  font-size: 1.1rem;
  font-weight: 800;
  cursor: pointer;
  transition: transform 0.18s ease, box-shadow 0.18s ease;
  box-shadow: 0 8px 30px rgba(0,0,0,0.338);
  animation: fadeInUp 1s ease-out 0.5s backwards;
}
.start-button:hover:not(:disabled) {
  transform: translateY(-2px) scale(1.01);
  box-shadow: 0 14px 40px rgba(0,0,0,0.55);
}
.start-button:disabled { opacity: 0.8; cursor: not-allowed; }
.start-button.loading { animation: pulse 2s infinite; }
.play-icon, .loading-spinner { font-size: 1rem; }
.loading-spinner { animation: spin 1.5s linear infinite; }

/* 分享区 */
.share-section { margin-top: 1.5rem; animation: fadeInUp 0.6s ease-out; }
.share-link-row { display: flex; align-items: center; gap: 0.5rem; flex-wrap: wrap; justify-content: center; }
.share-input {
  flex: 1; min-width: 150px; max-width: 360px;
  padding: 0.5rem 0.8rem; background: rgba(255,255,255,0.1);
  border: 1px solid rgba(255,255,255,0.25); border-radius: 8px;
  color: white; font-size: 0.8rem; outline: none;
}
.share-btn {
  padding: 0.5rem 1rem; background: rgba(102,126,234,0.6);
  border: 1px solid rgba(102,126,234,0.8); color: white;
  border-radius: 8px; cursor: pointer; font-size: 0.8rem;
  font-weight: 500; transition: all 0.2s ease; white-space: nowrap;
}
.share-btn:hover { background: rgba(102,126,234,0.8); }
.share-btn-secondary { background: rgba(255,255,255,0.1); border-color: rgba(255,255,255,0.25); }
.share-btn-secondary:hover { background: rgba(255,255,255,0.2); }
.share-status { color: rgba(255,255,255,0.7); font-size: 0.8rem; }
.share-error { color: #ff6b6b; font-size: 0.8rem; margin-bottom: 0.5rem; }

/* ====== 主内容 ====== */
.main-content {
  width: 100%;
  display: flex;
  flex-direction: column;
}
.main-content.landscape {
  height: 100vh;
}
.main-content.portrait {
  /* 自然流动，整页滚动 */
}

/* ====== 卡片容器 ====== */
.card-container {
  position: relative;
  overflow: hidden;
}
.landscape .card-container {
  flex: 1;
  min-height: 0;
}
.portrait .card-container {
  /* 自然高度 */
}

/* 多图切换按钮 */
.image-nav-buttons {
  position: absolute;
  top: 0; bottom: 0; left: 0; right: 0;
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 0 0.5rem;
  pointer-events: none;
  z-index: 50;
}
.image-nav-btn {
  pointer-events: auto;
  width: 36px; height: 36px;
  border-radius: 50%;
  background: rgba(0,0,0,0.5);
  border: 1px solid rgba(255,255,255,0.3);
  color: white;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: all 0.2s ease;
  backdrop-filter: blur(4px);
}
.image-nav-btn:hover { background: rgba(0,0,0,0.7); }

/* ====== 控制栏 ====== */
.controls {
  background: rgba(0,0,0,0.88);
  backdrop-filter: blur(10px);
  padding: 0.6rem 1rem;
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
}

.ctrl-indicators {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  flex-wrap: wrap;
}
.episode-ind {
  font-size: 0.78rem;
  font-weight: 600;
  color: rgba(255,255,255,0.9);
  padding: 0.25rem 0.6rem;
  background: rgba(102,126,234,0.3);
  border-radius: 6px;
}
.img-ind {
  font-size: 0.72rem;
  color: rgba(255,255,255,0.6);
}

.ctrl-main {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 0.5rem;
  flex-wrap: wrap;
}

.ctrl-footer {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 0.5rem;
}

.ctrl-btn {
  padding: 0.4rem 0.85rem;
  background: rgba(255,255,255,0.1);
  border: 1px solid rgba(255,255,255,0.2);
  color: white;
  border-radius: 7px;
  cursor: pointer;
  font-size: 0.82rem;
  font-weight: 500;
  transition: all 0.2s ease;
}
.ctrl-btn:hover:not(:disabled) { background: rgba(255,255,255,0.2); }
.ctrl-btn:disabled { opacity: 0.3; cursor: not-allowed; }

.play-btn {
  font-size: 0.88rem;
  padding: 0.45rem 1.1rem;
  background: rgba(102,126,234,0.6);
  border-color: rgba(102,126,234,0.8);
}
.play-btn:hover:not(:disabled) { background: rgba(102,126,234,0.8); }

.back-btn { font-size: 0.78rem; padding: 0.35rem 0.75rem; background: rgba(255,255,255,0.05); border-color: rgba(255,255,255,0.1); }
.share-btn-inline { font-size: 0.78rem; padding: 0.35rem 0.75rem; background: rgba(102,126,234,0.35); border-color: rgba(102,126,234,0.5); }

/* ====== 过渡动画 ====== */
.fade-enter-active, .fade-leave-active { transition: opacity 0.5s ease; }
.fade-enter-from, .fade-leave-to { opacity: 0; }

.slide-enter-active, .slide-leave-active { transition: all 0.6s ease; }
.slide-enter-from { opacity: 0; transform: translateX(100%); }
.slide-leave-to { opacity: 0; transform: translateX(-100%); }

@keyframes fadeInDown { from { opacity: 0; transform: translateY(-25px); } to { opacity: 1; transform: translateY(0); } }
@keyframes fadeInUp { from { opacity: 0; transform: translateY(25px); } to { opacity: 1; transform: translateY(0); } }
@keyframes pulse { 0%,100% { opacity: 1; } 50% { opacity: 0.7; } }
@keyframes spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }
</style>
