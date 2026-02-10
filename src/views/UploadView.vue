<script setup lang="ts">
import { ref, onMounted, onUnmounted, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useReportStore } from '@/stores/report'
import { useAuthStore } from '@/stores/auth'
import { useThemeStore } from '@/stores/theme'
import type { ImageAnalysis, ShareListItem } from '@/types'
import bg1 from '@/assets/bg1.jpg'
import bg2 from '@/assets/bg2.jpg'
import bg3 from '@/assets/bg3.jpg'
import CollectionCard from '@/components/CollectionCard.vue'

const router = useRouter()
const reportStore = useReportStore()
const authStore = useAuthStore()
const themeStore = useThemeStore()

// ==================== 视图状态机 ====================
type ViewState = 'HOME' | 'UPLOAD' | 'COMPOSE'
const currentView = ref<ViewState>('HOME')

// ==================== 背景图轮播 ====================
const bgImages = [bg1, bg2, bg3]
const currentBgIndex = ref(0)
let bgTimer: number | null = null

// ==================== 打字机效果 ====================
const subtitles = [
  '三两笔着墨，存成温情的诗',
  '把生活碎片，寄给想念的人',
  '记录此刻，温暖彼岸',
  '一张图，一段话，一封家书',
  '把平凡日子，过成电影画面'
]
const currentSubtitleIndex = ref(0)
const displayedText = ref('')
const isTyping = ref(true)
let typewriterTimer: number | null = null
let subtitleRotateTimer: number | null = null

const startTypewriter = () => {
  const fullText = subtitles[currentSubtitleIndex.value] ?? ''
  let charIndex = 0
  isTyping.value = true
  displayedText.value = ''

  typewriterTimer = window.setInterval(() => {
    if (charIndex < fullText.length) {
      displayedText.value = fullText.slice(0, charIndex + 1)
      charIndex++
    } else {
      isTyping.value = false
      if (typewriterTimer) clearInterval(typewriterTimer)
    }
  }, 80)
}

const rotateSubtitle = () => {
  subtitleRotateTimer = window.setInterval(() => {
    if (typewriterTimer) clearInterval(typewriterTimer)
    currentSubtitleIndex.value = (currentSubtitleIndex.value + 1) % subtitles.length
    startTypewriter()
  }, 7000)
}

// ==================== 用户认证 ====================
const showUserMenu = ref(false)
const showAuthPanel = ref(false)
const authIsRegister = ref(false)
const authUsername = ref('')
const authPassword = ref('')
const authError = ref('')
const authLoading = ref(false)

const handleQuickAuth = async () => {
  authError.value = ''
  authLoading.value = true
  try {
    if (authIsRegister.value) {
      await authStore.register(authUsername.value, authPassword.value)
    } else {
      await authStore.login(authUsername.value, authPassword.value)
    }
    showAuthPanel.value = false
    authUsername.value = ''
    authPassword.value = ''
    // 登录后保存 pending session
    localStorage.setItem('pianyu_pending_session', reportStore.sessionId)
  } catch (error: any) {
    authError.value = error.message || '操作失败'
  } finally {
    authLoading.value = false
  }
}

// ==================== 片语集 ====================
const myShares = ref<ShareListItem[]>([])
const loadingShares = ref(false)
const thumbnailsCached = ref(false) // 标记缩略图是否已加载缓存

// 缓存管理
const IMAGE_CACHE_KEY = 'pianyu_image_cache_'
const CACHE_EXPIRY_KEY = 'pianyu_cache_expiry'
const CACHE_DURATION = 7 * 24 * 60 * 60 * 1000 // 7天

const getCachedImage = (shareId: string): string | null => {
  try {
    const cached = localStorage.getItem(IMAGE_CACHE_KEY + shareId)
    const expiry = localStorage.getItem(CACHE_EXPIRY_KEY + shareId)

    if (cached && expiry && Date.now() < parseInt(expiry)) {
      return cached
    } else if (cached) {
      // 过期了，删除缓存
      localStorage.removeItem(IMAGE_CACHE_KEY + shareId)
      localStorage.removeItem(CACHE_EXPIRY_KEY + shareId)
    }
  } catch (e) {
    console.warn('读取缓存失败:', e)
  }
  return null
}

const setCachedImage = (shareId: string, imageUrl: string) => {
  try {
    localStorage.setItem(IMAGE_CACHE_KEY + shareId, imageUrl)
    localStorage.setItem(CACHE_EXPIRY_KEY + shareId, (Date.now() + CACHE_DURATION).toString())
  } catch (e) {
    console.warn('保存缓存失败(可能超出配额):', e)
  }
}

const loadThumbnailsInBackground = async (shares: ShareListItem[]) => {
  // 检查缓存标记，如果已经加载过就不再加载
  const cacheKey = 'pianyu_thumbnails_cached'
  if (sessionStorage.getItem(cacheKey) === 'true') {
    thumbnailsCached.value = true
    return
  }

  // 在后台加载缓存（不阻塞UI）
  setTimeout(() => {
    try {
      // 对每个分享项，检查或设置缓存
      shares.forEach(share => {
        if (share.cover_image && !getCachedImage(share.share_id)) {
          // 新的或过期的cover_image，保存到缓存
          setCachedImage(share.share_id, share.cover_image)
        }
      })
      thumbnailsCached.value = true
      sessionStorage.setItem(cacheKey, 'true')
    } catch (e) {
      console.warn('加载缓存失败:', e)
    }
  }, 0) // 立即执行但不阻塞
}

const fetchShares = async () => {
  if (!authStore.isLoggedIn) return
  loadingShares.value = true
  try {
    myShares.value = await authStore.fetchMyShares()
    // 使用缓存中的图片（如果有的话）
    myShares.value = myShares.value.map(share => {
      const cachedImage = getCachedImage(share.share_id)
      if (cachedImage) {
        return { ...share, cover_image: cachedImage }
      }
      return share
    })
    // 在后台加载并保存未缓存的图片
    await loadThumbnailsInBackground(myShares.value)
  } catch (e) {
    console.warn('获取分享列表失败', e)
  } finally {
    loadingShares.value = false
  }
}

// ==================== 图片选择 & AI分析 ====================
const imageInput = ref<HTMLInputElement | null>(null)
const selectedImageFile = ref<File | null>(null)
const selectedImageUrl = ref<string>('')
const imageAnalysis = ref<ImageAnalysis | null>(null)
const imageAnalyzing = ref(false)
const imageAnalysisError = ref('')

const openImagePicker = () => {
  imageInput.value?.click()
}

const handleImageSelect = async (event: Event) => {
  const target = event.target as HTMLInputElement
  const file = target.files?.[0]
  if (!file || !file.type.startsWith('image/')) return

  selectedImageFile.value = file
  selectedImageUrl.value = URL.createObjectURL(file)
  reportStore.setCurrentImages([file])
  imageAnalysis.value = null
  imageAnalysisError.value = ''

  // 进入 COMPOSE 视图
  currentView.value = 'COMPOSE'

  // 生成缩略图（宽度限制为300px，质量80%）
  let thumbnailBlob: Blob | undefined
  try {
    const img = new Image()
    const url = URL.createObjectURL(file)
    img.src = url

    await new Promise<void>((resolve, reject) => {
      img.onload = () => {
        const canvas = document.createElement('canvas')
        const maxWidth = 300
        const scale = maxWidth / img.width
        canvas.width = maxWidth
        canvas.height = img.height * scale

        const ctx = canvas.getContext('2d')
        if (ctx) {
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
          canvas.toBlob((blob) => {
            thumbnailBlob = blob || undefined
            URL.revokeObjectURL(url)
            resolve()
          }, 'image/jpeg', 0.8)
        } else {
          URL.revokeObjectURL(url)
          resolve()
        }
      }
      img.onerror = () => {
        URL.revokeObjectURL(url)
        resolve()
      }
    })
  } catch (e) {
    console.warn('缩略图生成失败:', e)
  }

  // 后台分析图片
  imageAnalyzing.value = true
  try {
    imageAnalysis.value = await reportStore.analyzeImage(file, thumbnailBlob)
  } catch (e: any) {
    imageAnalysisError.value = e.message || '图片分析失败'
    console.error('图片分析失败:', e)
  } finally {
    imageAnalyzing.value = false
  }
}

// ==================== 编辑区 ====================
type InputMode = 'text' | 'record' | 'upload'
const inputMode = ref<InputMode>('text')
const textContent = ref('')
const selectedStyle = ref<'letter' | 'documentary'>('letter')
const errorMessage = ref('')

// 录音相关
const isRecording = ref(false)
const recordingTime = ref(0)
let mediaRecorder: MediaRecorder | null = null
let audioChunks: Blob[] = []
let recordingTimer: number | null = null
const audioInput = ref<HTMLInputElement | null>(null)

const formatRecordingTime = (seconds: number) => {
  const mins = Math.floor(seconds / 60)
  const secs = seconds % 60
  return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`
}

const MAX_RECORDING_SECONDS = 300 // 5分钟

const startRecording = async () => {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    errorMessage.value = '您的浏览器不支持录音功能'
    return
  }

  const isSecureContext = window.isSecureContext || window.location.protocol === 'https:' ||
    window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1'

  if (!isSecureContext) {
    errorMessage.value = '录音功能需要在HTTPS或localhost环境下使用'
    return
  }

  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true }
    })

    const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
      ? 'audio/webm;codecs=opus'
      : MediaRecorder.isTypeSupported('audio/webm')
        ? 'audio/webm'
        : 'audio/mp4'
    const ext = mimeType.includes('webm') ? 'webm' : 'mp4'
    mediaRecorder = new MediaRecorder(stream, { mimeType })
    audioChunks = []

    mediaRecorder.ondataavailable = (event) => {
      if (event.data.size > 0) audioChunks.push(event.data)
    }

    mediaRecorder.onstop = () => {
      const audioBlob = new Blob(audioChunks, { type: mimeType })
      const fileName = `recording_${Date.now()}.${ext}`
      const audioFile = new File([audioBlob], fileName, { type: mimeType })
      reportStore.setCurrentAudio(audioFile)
      stream.getTracks().forEach(track => track.stop())
      errorMessage.value = ''
    }

    mediaRecorder.start()
    isRecording.value = true
    recordingTime.value = 0
    recordingTimer = window.setInterval(() => {
      recordingTime.value++
      if (recordingTime.value >= MAX_RECORDING_SECONDS) {
        stopRecording()
        errorMessage.value = '已达到5分钟上限，录音自动停止'
      }
    }, 1000)
    errorMessage.value = ''
  } catch (error: any) {
    if (error.name === 'NotAllowedError') {
      errorMessage.value = '麦克风权限被拒绝，请在浏览器设置中允许'
    } else if (error.name === 'NotFoundError') {
      errorMessage.value = '未检测到麦克风设备'
    } else {
      errorMessage.value = `录音失败: ${error.message || '未知错误'}`
    }
  }
}

const stopRecording = () => {
  if (mediaRecorder && isRecording.value) {
    mediaRecorder.stop()
    isRecording.value = false
    if (recordingTimer) {
      clearInterval(recordingTimer)
      recordingTimer = null
    }
  }
}

const handleAudioUpload = (event: Event) => {
  const target = event.target as HTMLInputElement
  const file = target.files?.[0]
  if (!file || !file.type.startsWith('audio/')) return

  // 校验时长不超过5分钟
  const tempAudio = document.createElement('audio')
  tempAudio.preload = 'metadata'
  const url = URL.createObjectURL(file)
  tempAudio.src = url
  tempAudio.onloadedmetadata = () => {
    URL.revokeObjectURL(url)
    if (tempAudio.duration > 300) {
      errorMessage.value = '音频时长超过5分钟，请裁剪后再上传'
      target.value = ''
    } else {
      reportStore.setCurrentAudio(file)
      errorMessage.value = ''
    }
  }
  tempAudio.onerror = () => {
    URL.revokeObjectURL(url)
    // 无法读取时长则直接允许，后端会拦截
    reportStore.setCurrentAudio(file)
    errorMessage.value = ''
  }
}

// 将AI引导问题追加到文本框
const appendQuestion = (question: string) => {
  if (textContent.value) {
    textContent.value += '\n' + question
  } else {
    textContent.value = question
  }
}

// ==================== 完成生成 ====================
const isGenerating = ref(false)

const handleFinish = async () => {
  // 验证
  const hasAudio = !!reportStore.currentRound?.audioFile
  const hasText = !!textContent.value.trim()

  if (!hasAudio && !hasText) {
    errorMessage.value = '请输入文字或录制/上传音频'
    return
  }

  isGenerating.value = true
  errorMessage.value = ''

  try {
    // 设置文字内容
    if (hasText) {
      reportStore.setCurrentText(textContent.value.trim())
    }

    // 处理当前轮次
    await reportStore.processCurrentRound()

    // 生成报告
    await reportStore.generateReport()

    // 保存 pending session for login association
    if (!authStore.isLoggedIn) {
      localStorage.setItem('pianyu_pending_session', reportStore.sessionId)
    }

    // 跳转到播放页
    router.push('/play')
  } catch (error: any) {
    errorMessage.value = error.message || '生成失败，请重试'
  } finally {
    isGenerating.value = false
  }
}

// ==================== 返回处理 ====================
const goBack = () => {
  if (currentView.value === 'COMPOSE') {
    currentView.value = 'UPLOAD'
  } else if (currentView.value === 'UPLOAD') {
    currentView.value = 'HOME'
  }
}

const startNewPianyu = () => {
  reportStore.reset()
  reportStore.initNewRound()
  selectedImageFile.value = null
  selectedImageUrl.value = ''
  imageAnalysis.value = null
  textContent.value = ''
  errorMessage.value = ''
  currentView.value = 'UPLOAD'
}

// ==================== 生命周期 ====================
onMounted(() => {
  bgTimer = window.setInterval(() => {
    currentBgIndex.value = (currentBgIndex.value + 1) % bgImages.length
  }, 5000)

  startTypewriter()
  rotateSubtitle()

  if (authStore.isLoggedIn) {
    fetchShares()
  }
})

onUnmounted(() => {
  if (bgTimer) clearInterval(bgTimer)
  if (typewriterTimer) clearInterval(typewriterTimer)
  if (subtitleRotateTimer) clearInterval(subtitleRotateTimer)
  if (recordingTimer) clearInterval(recordingTimer)
  if (isRecording.value) stopRecording()
  if (selectedImageUrl.value) URL.revokeObjectURL(selectedImageUrl.value)
})

watch(() => authStore.isLoggedIn, (val) => {
  if (val) fetchShares()
})
</script>

<template>
  <div class="upload-page-root font-system" :class="themeStore.isDark ? 'is-dark' : 'is-light'">
    
    <div class="fixed-bg-wrapper">
      <div v-for="(img, i) in bgImages" :key="i" class="bg-slide"
        :style="{ backgroundImage: `url(${img})`, opacity: currentBgIndex === i ? 1 : 0 }">
      </div>
      <div class="bg-blur-mask"></div>
    </div>

    <div class="main-content-scroll-area">
      
      <header class="top-nav-bar">
        <div class="nav-left">
          <button v-if="currentView !== 'HOME'" @click="goBack" class="circle-btn">
            <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path d="M15 19l-7-7 7-7" stroke-width="2"/></svg>
          </button>
        </div>
        <div class="nav-right">
          <button @click="themeStore.toggle()" class="circle-btn">
             <svg v-if="themeStore.isDark" class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.22 4.22l1.42 1.42M18.36 18.36l1.42 1.42M2 12h2M20 12h2M4.22 19.78l1.42-1.42M18.36 5.64l1.42-1.42"/></svg>
             <svg v-else class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path d="M21 12.79A9 9 0 1111.21 3 7 7 0 0021 12.79z"/></svg>
          </button>
          <div class="user-menu-wrapper">
             <button @click="showUserMenu = !showUserMenu" class="circle-btn user-avatar-btn">
               {{ authStore.user?.username?.charAt(0)?.toUpperCase() || 'U' }}
             </button>
             <div v-if="showUserMenu" class="user-dropdown-card" @click="showUserMenu = false">
                <div class="username-label">{{ authStore.user?.username }}</div>
                <div class="dropdown-divider"></div>
                <a @click.prevent="router.push('/my-shares')" class="dropdown-link">片语集</a>
                <button @click="authStore.logout()" class="dropdown-link logout-text">退出登录</button>
             </div>
          </div>
        </div>
      </header>

      <main v-if="currentView === 'HOME'" class="view-container home-view">
        <div class="page-header-group">
          <h1 class="main-title">片语</h1>
          <p class="sub-title-typewriter">
            {{ displayedText }}<span class="cursor-blink" :class="{ 'is-typing': isTyping }"></span>
          </p>
        </div>

        <button @click="startNewPianyu" class="action-card-btn new-pianyu-card">
          <div class="card-text">
            <h2 class="card-title">新建片语</h2>
            <p class="card-desc">记录此刻的心情</p>
          </div>
          <div class="card-icon-plus">+</div>
        </button>

        <div class="section-divider-label">
          <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path d="M4 6h16M4 12h16M4 18h16"/></svg>
          <span>片语集</span>
        </div>

        <div class="shares-list-flow">
          <template v-if="authStore.isLoggedIn && myShares.length > 0">
            <CollectionCard
              v-for="share in myShares"
              :key="share.share_id"
              :title="share.report_title"
              :subtitle="share.subtitle || share.created_at?.slice(0, 10)"
              :cover-image="share.cover_image"
              @click="router.push(`/share/${share.share_id}`)"
              class="item-card"
            />
          </template>
          <div v-else class="empty-placeholder-list">
             <div class="dummy-card"></div>
             <div class="dummy-card"></div>
          </div>
        </div>
      </main>

      <main v-if="currentView === 'UPLOAD'" class="view-container upload-view">
        <div @click="openImagePicker" class="upload-dropzone">
          <div class="icon-circle">
            <svg class="w-8 h-8" fill="none" stroke="currentColor" viewBox="0 0 24 24"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="M21 15l-5-5L5 21"/></svg>
          </div>
          <p>点击选择一张图片</p>
        </div>
        <input ref="imageInput" type="file" accept="image/*" class="hidden" @change="handleImageSelect" />
      </main>

      <main v-if="currentView === 'COMPOSE'" class="view-container compose-view">
        <div class="image-preview-frame">
          <img v-if="selectedImageUrl" :src="selectedImageUrl" alt="Selected" class="full-img" />
        </div>

        <div class="ai-interaction-area">
          <div v-if="imageAnalyzing" class="ai-loading-status">
            <span class="dot-pulse"></span> 正在感受这张图片...
          </div>
          <p v-if="imageAnalysis?.comment" class="ai-commentary">{{ imageAnalysis.comment }}</p>
          <div class="ai-questions-row">
            <button v-for="(q, idx) in imageAnalysis?.memory_questions" :key="idx" 
              @click="appendQuestion(q)" class="tag-pill">
              {{ q }}
            </button>
          </div>
        </div>

        <div class="editor-main-card">
          <nav class="input-mode-tabs">
            <button v-for="mode in (['text', 'record', 'upload'] as InputMode[])" :key="mode"
              @click="inputMode = mode" :class="{ 'active': inputMode === mode }" class="tab-btn">
              {{ mode === 'text' ? '打字' : mode === 'record' ? '录音' : '上传音频' }}
            </button>
          </nav>

          <div class="editor-body">
            <textarea v-if="inputMode === 'text'" v-model="textContent" 
              placeholder="此刻在想什么？写点碎碎念吧..." class="seamless-textarea"></textarea>
            
            <div v-if="inputMode === 'record'" class="audio-record-ui">
              <button @click="isRecording ? stopRecording() : startRecording()" 
                :class="{ 'recording': isRecording }" class="record-trigger-btn">
                <svg class="w-8 h-8" fill="currentColor" viewBox="0 0 24 24"><path d="M12 14c1.66 0 3-1.34 3-3V5c0-1.66-1.34-3-3-3S9 3.34 9 5v6c0 1.66 1.34 3 3 3z"/></svg>
              </button>
              <div class="timer-text">{{ isRecording ? formatRecordingTime(recordingTime) : '点击开始' }}</div>
            </div>

            <div v-if="inputMode === 'upload'" class="audio-upload-ui">
               <label for="audio-up" class="upload-label">选择音频文件 (5分钟内)</label>
               <input id="audio-up" type="file" accept="audio/*" class="hidden" @change="handleAudioUpload">
            </div>
          </div>

          <div class="editor-footer-options">
            <span class="label">文字润色</span>
            <div class="style-btns">
              <button class="style-pill active">家书风</button>
              <button class="style-pill disabled" disabled>文艺纪录片风 <small>即将</small></button>
            </div>
          </div>
        </div>

        <div v-if="errorMessage" class="error-toast">{{ errorMessage }}</div>

        <footer class="compose-footer-actions">
          <button @click="handleFinish" :disabled="isGenerating" class="submit-finish-btn">
            {{ isGenerating ? '正在整理...' : '完成' }}
          </button>
        </footer>
      </main>

    </div>
  </div>
</template>

<style scoped>
/* 1. 基础容器：彻底解除高度锁定 */
.upload-page-root {
  min-height: 100vh;
  width: 100%;
  position: relative;
  height: auto !important;
  /* 允许滚动 */
  overflow-y: visible !important;
  overflow-x: hidden;
}

/* 2. 背景装饰 (Fixed) */
.fixed-bg-wrapper {
  position: fixed;
  inset: 0;
  z-index: 0;
}
.bg-slide {
  position: absolute;
  inset: 0;
  background-size: cover;
  background-position: center;
  transition: opacity 1.5s ease-in-out;
}
.bg-blur-mask {
  position: absolute;
  inset: 0;
  backdrop-filter: blur(25px);
  -webkit-backdrop-filter: blur(25px);
  transition: background 0s !important;
}
.is-dark .bg-blur-mask { background: rgba(10, 10, 10, 0.85); }
.is-light .bg-blur-mask { background: rgba(255, 255, 255, 0.78); }

.main-content-scroll-area {
  position: relative;
  z-index: 10;
  max-width: 700px;
  margin: 0 auto;
  /* 增加侧边内边距，确保文字不顶边 */
  padding: 0 1.5rem; 
  /* 允许自然滚动 */
  height: auto;
  min-height: 100vh;
}

/* 4. 顶栏样式 */
.top-nav-bar {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 1.5rem 0;
}
.nav-right { display: flex; gap: 0.75rem; }

.circle-btn {
  width: 40px;
  height: 40px;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  backdrop-filter: blur(10px);
  transition: all 0.05s;
  border: 1px solid transparent;
}
.is-dark .circle-btn { background: rgba(255,255,255,0.1); border-color: rgba(255,255,255,0.1); color: white; }
.is-light .circle-btn { background: rgba(0,0,0,0.05); border-color: rgba(0,0,0,0.05); color: #333; }

/* 5. 标题组：拉开间距，加粗 */
.page-header-group {
  margin: 1.5rem 0 1.5rem 0;
}
.main-title {
  font-size: 2.25rem;
  font-weight: 800;
  margin-bottom: 0.2rem;
}
.is-dark .main-title { color: #ffffff; }
.is-light .main-title { color: #1a1a1a; }

.sub-title-typewriter {
  font-size: 1rem;
  opacity: 0.5;
  height: 1.5rem;
}
.is-dark .sub-title-typewriter { color: #ffffff; }
.is-light .sub-title-typewriter { color: #333333; }

.cursor-blink { border-right: 2px solid; opacity: 0; }
.is-typing { animation: blink 0.8s infinite; opacity: 1; }

/* 6. 卡片样式：对齐 MySharesView */
.action-card-btn {
  width: 100%;
  padding: 1.5rem 1.25rem;
  border-radius: 16px;
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 1rem;
  border: 1px solid;
  transition: transform 0.2s;
  text-align: left;
}
.is-dark .action-card-btn { background: rgba(255,255,255,0.05); border-color: rgba(255,255,255,0.1); color: white; }
.is-light .action-card-btn { background: white; border-color: rgba(0,0,0,0.08); box-shadow: 0 4px 12px rgba(0,0,0,0.05); }

.card-title {
  font-size: 1.25rem;
  font-weight: 700;
  margin-bottom: 0.25rem;
}
.is-dark .card-title { color: #ffffff; }
.is-light .card-title { color: #1a1a1a; }

.card-desc {
  font-size: 0.9rem;
  opacity: 0.5;
}

.card-icon-plus {
  font-size: 1.5rem;
  width: 44px;
  height: 44px;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  font-weight: 700;
  flex-shrink: 0;
}
.is-dark .card-icon-plus {
  background: rgb(189, 189, 189);
  color: rgb(63, 63, 63);
}
.is-light .card-icon-plus {
  background: #333333;
  color: white;
}

/* 7. 分割线和片语列表 */
.section-divider-label {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  font-size: 0.85rem;
  font-weight: 700;
  margin: 1.5rem 0 1rem 0;
}
.is-dark .section-divider-label { color: #ffffff; }
.is-light .section-divider-label { color: #333333; opacity: 1; }

/* 片语列表流 - 强制宽度限制 */
.shares-list-flow {
  display: flex;
  flex-direction: column;
  gap: 1rem;
  padding-bottom: 4rem;
  margin-left: 0;
  margin-right: 0;
  width: 100%;
  box-sizing: border-box;
}
.section-divider-label {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  font-size: 0.85rem;
  font-weight: 600;
  opacity: 0.4;
  margin-bottom: 1.25rem;
}

/* 编辑界面 */
.view-container {
  display: flex;
  flex-direction: column;
  width: 100%;
}
.is-light .view-container { color: #333333; }
.is-dark .view-container { color: #ffffff; }

.image-preview-frame {
  width: 100%;
  aspect-ratio: 16 / 9;
  border-radius: 20px;
  overflow: hidden;
  box-shadow: 0 10px 30px rgba(0,0,0,0.2);
}
.full-img { width: 100%; height: 100%; object-cover: cover; }

.ai-interaction-area {
  margin: 1.5rem 0;
}

.ai-loading-status {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  font-size: 0.9rem;
  margin-bottom: 1rem;
}
.is-dark .ai-loading-status { color: #ffffff; }
.is-light .ai-loading-status { color: #333333; }

.ai-commentary {
  font-size: 0.95rem;
  line-height: 1.6;
  opacity: 0.7;
  margin-bottom: 1rem;
}

.ai-questions-row {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
}

.tag-pill {
  padding: 0.5rem 1rem;
  border-radius: 99px;
  font-size: 0.85rem;
  background: rgba(125,125,125,0.1);
  border: 1px solid rgba(125,125,125,0.15);
  transition: all 0.2s;
  cursor: pointer;
}
.is-dark .tag-pill { color: #ffffff; }
.is-light .tag-pill { color: #333333; }

.editor-main-card {
  border-radius: 24px;
  padding: 1.5rem;
  backdrop-filter: blur(15px);
  border: 1px solid;
  margin-bottom: 2rem;
}
.is-dark .editor-main-card { background: rgba(255,255,255,0.06); border-color: rgba(255,255,255,0.1); color: #ffffff; }
.is-light .editor-main-card { background: rgba(255,255,255,0.85); border-color: rgba(0,0,0,0.05); color: #333333; box-shadow: 0 8px 32px rgba(0,0,0,0.1); }

/* Tabs 样式 */
.input-mode-tabs {
  display: flex;
  gap: 0.5rem;
  margin-bottom: 1.5rem;
}
.tab-btn {
  padding: 0.5rem 1rem;
  border-radius: 10px;
  font-size: 0.85rem;
  font-weight: 600;
  opacity: 0.5;
  border: none;
  background: transparent;
  cursor: pointer;
  transition: all 0.2s;
}
.tab-btn.active {
  opacity: 1;
  background: rgba(125,125,125,0.15);
}

/* 输入区：自适应高度 */
.seamless-textarea {
  width: 100%;
  min-height: 150px;
  background: transparent;
  border: none;
  outline: none;
  font-size: 1rem;
  line-height: 1.6;
  resize: none;
  font-family: inherit;
}
.is-dark .seamless-textarea { color: #ffffff; }
.seamless-textarea::placeholder { opacity: 0.4; }
.is-light .seamless-textarea { color: #333333; }

.upload-dropzone {
  width: 100%;
  min-height: 50rem;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  border: 2px dashed rgba(125,125,125,0.3);
  border-radius: 24px;
  margin-top: 2rem;
}
.is-dark .upload-dropzone { color: #ffffff; }
.is-light .upload-dropzone { color: #333333; }
.upload-dropzone p { font-size: 1rem; font-weight: 500; }

.icon-circle {
  width: 60px;
  height: 60px;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  margin-bottom: 1rem;
  background: rgba(125, 125, 125, 0.1);
}





.record-trigger-btn {
  width: 64px;
  height: 64px;
  border-radius: 50%;
  background: rgba(125,125,125,0.2); /* 给予默认背景 */
  display: flex;
  align-items: center;
  justify-content: center;
}
.record-trigger-btn.recording {
  background: #ff4d4f; /* 录音中变红 */
  color: white;
}

/* 文字润色区域修复 */
.editor-footer-options {
  margin-top: 1.5rem;
  padding-top: 1rem;
  border-top: 1px solid rgba(125,125,125,0.1);
}

.editor-footer-options .label {
  display: block;
  font-size: 0.85rem;
  font-weight: 600;
  margin-bottom: 0.75rem;
}

.style-btns {
  display: flex;
  gap: 10px;
  margin-top: 0.5rem;
  flex-wrap: wrap;
}

.style-pill {
  padding: 8px 16px;
  border-radius: 20px;
  font-size: 13px;
  cursor: pointer;
  border: 1px solid;
  transition: all 0.2s;
  background: rgba(125, 125, 125, 0.08);
  border-color: rgba(125, 125, 125, 0.15);
}

.style-pill.active {
  font-weight: 600;
}

.is-dark .style-pill.active {
  background: rgba(255,255,255,0.15);
  border-color: rgba(255,255,255,0.2);
  color: white;
}

.is-light .style-pill.active {
  background: #f0f0f0;
  color: #333;
  border-color: #ddd;
}

.style-pill:disabled,
.style-pill.disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.style-pill small {
  font-size: 0.7rem;
  opacity: 0.6;
  display: block;
  margin-top: 2px;
}

/* 黑色模式加号修复 */
.is-dark .card-icon-plus {
  background: rgb(189, 189, 189);
  color: rgb(63, 63, 63);
}

/* 浅色模式文字修复（确保对比度） */
.is-light .main-title { color: #1a1a1a; }
.is-light .sub-title-typewriter { color: #4a4a4a; }
.is-light .card-title { color: #1a1a1a; }
.is-light .card-desc { color: #666; }

/* 修复浅色模式下 CollectionCard 的背景和文字 */
.is-light .item-card {
  color: #333 !important;
}

.item-card {
  width: 100% !important;
  box-sizing: border-box !important;
  display: block !important;
}

/* 完成按钮：沉到底部 */
.compose-footer-actions {
  padding: 2rem 0 4rem 0;
}
.submit-finish-btn {
  width: 100%;
  padding: 1.25rem;
  border-radius: 16px;
  font-size: 1rem;
  font-weight: 700;
  transition: transform 0.2s;
}
.is-dark .submit-finish-btn { background: white; color: black; }
.is-light .submit-finish-btn { background: #111; color: white; }
.submit-finish-btn:active { transform: scale(0.98); }

/* 错字层次区 */
.editor-body {
  min-height: 180px;
  margin-bottom: 1rem;
}

/* 错音和上传音频UI */
.audio-record-ui {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 1.5rem;
  padding: 2rem 0;
  min-height: 180px;
  justify-content: center;
}

.timer-text {
  font-size: 1rem;
  font-weight: 600;
  opacity: 0.7;
}
.is-dark .timer-text { color: #ffffff; }
.is-light .timer-text { color: #333333; }

.dot-pulse {
  display: inline-block;
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: currentColor;
  animation: pulse-dot 1.5s ease-in-out infinite;
}

@keyframes pulse-dot {
  0%, 100% { opacity: 0.3; }
  50% { opacity: 1; }
}

/* 音频上传UI */
.audio-upload-ui {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 1rem;
  padding: 2rem 0;
  min-height: 180px;
  justify-content: center;
}

.upload-label {
  padding: 0.75rem 1.5rem;
  border: 2px solid rgba(125, 125, 125, 0.2);
  border-radius: 12px;
  cursor: pointer;
  font-size: 0.9rem;
  font-weight: 500;
  transition: all 0.2s;
  display: inline-block;
}

.is-dark .upload-label {
  background: rgba(255, 255, 255, 0.05);
  border-color: rgba(255, 255, 255, 0.15);
  color: white;
}
.is-dark .upload-label:hover {
  background: rgba(255, 255, 255, 0.1);
  border-color: rgba(255, 255, 255, 0.2);
}

.is-light .upload-label {
  background: rgba(0, 0, 0, 0.03);
  border-color: rgba(0, 0, 0, 0.1);
  color: #333;
}
.is-light .upload-label:hover {
  background: rgba(0, 0, 0, 0.05);
  border-color: rgba(0, 0, 0, 0.15);
}

/* 空占位符列表 */
.empty-placeholder-list {
  display: flex;
  flex-direction: column;
  gap: 1rem;
  padding-bottom: 4rem;
}

.dummy-card {
  height: 7rem;
  border-radius: 20px;
  background: rgba(125, 125, 125, 0.08);
  animation: pulse 2s cubic-bezier(0.4, 0, 0.6, 1) infinite;
}

/* 错误提示 */
.error-toast {
  padding: 1rem;
  border-radius: 12px;
  background: #ff4d4f;
  color: white;
  font-size: 0.9rem;
  margin-bottom: 1rem;
  animation: slideUp 0.3s ease-out;
}

@keyframes slideUp {
  from {
    opacity: 0;
    transform: translateY(10px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

@keyframes pulse {
  0%, 100% { opacity: 0.6; }
  50% { opacity: 0.8; }
}

@keyframes blink { 50% { opacity: 1; } }
.user-menu-wrapper {
  position: relative;
}

.user-avatar-btn {
  font-weight: 700;
  font-size: 0.9rem;
}

.is-dark .user-avatar-btn { color: white; }
.is-light .user-avatar-btn { color: #323232; }

.user-dropdown-card {
  position: absolute;
  top: 100%;
  right: 0;
  margin-top: 0.5rem;
  backdrop-filter: blur(15px);
  border-radius: 12px;
  border: 1px solid;
  min-width: 160px;
  z-index: 50;
  box-shadow: 0 10px 30px rgba(0, 0, 0, 0.2);
}
.is-dark .user-dropdown-card {
  background: rgba(255, 255, 255, 0.08);
  border-color: rgba(255, 255, 255, 0.1);
}
.is-light .user-dropdown-card {
  background: white;
  border-color: rgba(0, 0, 0, 0.12);
  box-shadow: 0 10px 30px rgba(0, 0, 0, 0.15);
}
.is-light .dropdown-link {
  color: #333333;
}

.username-label {
  padding: 0.75rem 1rem;
  font-size: 0.85rem;
  font-weight: 600;
}

.is-dark .username-label {
  color: rgba(255, 255, 255, 0.5);
}

.is-light .username-label {
  color: #333333;
}

.dropdown-divider {
  height: 1px;
  background: rgba(125, 125, 125, 0.1);
  margin: 0.5rem 0;
}

.dropdown-link {
  display: block;
  width: 100%;
  padding: 0.75rem 1rem;
  text-align: left;
  font-size: 0.85rem;
  background: transparent;
  border: none;
  cursor: pointer;
  transition: background 0.2s;
  text-decoration: none;
}
.is-dark .dropdown-link:hover {
  background: rgba(255, 255, 255, 0.1);
}
.is-light .dropdown-link:hover {
  background: rgba(0, 0, 0, 0.05);
}
.dropdown-link.logout-text {
  color: #ff4d4f;
}

/* 修复片语集卡片左右边距 */
.shares-list-flow {
  display: flex;
  flex-direction: column;
  gap: 1rem;
  padding-bottom: 4rem;
  margin-left: 0;
  margin-right: 0;
}

.item-card {
  width: 100% !important;
  box-sizing: border-box !important;
  display: block !important;
}
</style>