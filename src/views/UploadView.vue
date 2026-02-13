<script setup lang="ts">
import { ref, onMounted, onUnmounted, watch } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import { useReportStore } from '@/stores/report'
import { useAuthStore } from '@/stores/auth'
import { useThemeStore } from '@/stores/theme'
import type { ImageAnalysis, ShareListItem } from '@/types'
import bg1 from '@/assets/bg1.jpg'
import bg2 from '@/assets/bg2.jpg'
import bg3 from '@/assets/bg3.jpg'
import CollectionCard from '@/components/CollectionCard.vue'

const router = useRouter()
const route = useRoute()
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
const isSavingMemory = ref(false) // 登录后"正在保存您的回忆"遮罩

const handleQuickAuth = async () => {
  authError.value = ''
  authLoading.value = true
  // 登录前检测是否有待保存的回忆
  const hasPendingSession = !!localStorage.getItem('pianyu_pending_session')
  try {
    if (authIsRegister.value) {
      await authStore.register(authUsername.value, authPassword.value)
    } else {
      await authStore.login(authUsername.value, authPassword.value)
    }
    showAuthPanel.value = false
    authUsername.value = ''
    authPassword.value = ''
    // 若有新回忆待保存，显示遮罩后刷新页面
    if (hasPendingSession) {
      isSavingMemory.value = true
      setTimeout(() => { window.location.reload() }, 1200)
    }
  } catch (error: any) {
    authError.value = error.message || '操作失败'
  } finally {
    authLoading.value = false
  }
}

// ==================== 片语集 ====================
const myShares = ref<ShareListItem[]>([])
const loadingShares = ref(false)
const isCachingThumbnails = ref(false) // 首次后台压缩缓存时显示遮罩

// ==================== IndexedDB 缩略图缓存 ====================
// 存真实图片数据（ArrayBuffer），跨页面刷新有效，不受 5MB localStorage 限制
const _DB_NAME = 'pianyu_thumbs_v1'
const _DB_STORE = 'thumbs'
const _THUMB_TTL = 7 * 864e5 // 7天

const _openThumbDB = (): Promise<IDBDatabase> =>
  new Promise((resolve, reject) => {
    const req = indexedDB.open(_DB_NAME, 1)
    req.onupgradeneeded = (e) => {
      const db = (e.target as IDBOpenDBRequest).result
      if (!db.objectStoreNames.contains(_DB_STORE)) db.createObjectStore(_DB_STORE)
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })

const _getThumb = async (key: string): Promise<string | null> => {
  try {
    const db = await _openThumbDB()
    const record: { data: ArrayBuffer; expiry: number } | undefined = await new Promise((res) => {
      const tx = db.transaction(_DB_STORE, 'readonly')
      const r = tx.objectStore(_DB_STORE).get(key)
      r.onsuccess = () => res(r.result)
      r.onerror = () => res(undefined)
    })
    if (record && record.expiry > Date.now()) {
      return URL.createObjectURL(new Blob([record.data], { type: 'image/jpeg' }))
    }
  } catch { /* ignore */ }
  return null
}

const _setThumb = async (key: string, blob: Blob): Promise<void> => {
  try {
    const db = await _openThumbDB()
    const data = await blob.arrayBuffer()
    await new Promise<void>((res) => {
      const tx = db.transaction(_DB_STORE, 'readwrite')
      tx.objectStore(_DB_STORE).put({ data, expiry: Date.now() + _THUMB_TTL }, key)
      tx.oncomplete = () => res()
      tx.onerror = () => res()
    })
  } catch { /* ignore */ }
}

// 压缩图片 Blob 为卡片缩略图（600×200，3:1），目标约 50-150KB
const _compressToCardThumb = (blob: Blob): Promise<Blob | null> =>
  new Promise((resolve) => {
    const img = new Image()
    const url = URL.createObjectURL(blob)
    img.onload = () => {
      const canvas = document.createElement('canvas')
      canvas.width = 600; canvas.height = 200
      let sx = 0, sy = 0, sw = img.width, sh = img.height
      if (img.width / img.height > 3) { sw = img.height * 3; sx = (img.width - sw) / 2 }
      else { sh = img.width / 3; sy = (img.height - sh) / 2 }
      canvas.getContext('2d')!.drawImage(img, sx, sy, sw, sh, 0, 0, 600, 200)
      URL.revokeObjectURL(url)
      canvas.toBlob(b => resolve(b), 'image/jpeg', 0.5)
    }
    img.onerror = () => { URL.revokeObjectURL(url); resolve(null) }
    img.src = url
  })

// 已创建的 ObjectURL，组件销毁时统一释放
const _createdObjectURLs: string[] = []

// 并行下载并压缩无缓存的缩略图（最多 3 个并发），完成后逐一更新列表
const _cacheShareThumbnails = async (shares: ShareListItem[]) => {
  const CONCURRENCY = 3
  const process = async (share: ShareListItem) => {
    if (!share.cover_image) return
    try {
      const resp = await fetch(share.cover_image)
      if (!resp.ok) return
      const blob = await resp.blob()
      const toCache = blob.size > 200 * 1024 ? (await _compressToCardThumb(blob) ?? blob) : blob
      await _setThumb(share.share_id, toCache)
      const localUrl = URL.createObjectURL(toCache)
      _createdObjectURLs.push(localUrl)
      const idx = myShares.value.findIndex(s => s.share_id === share.share_id)
      if (idx >= 0) myShares.value[idx] = { ...myShares.value[idx], cover_image: localUrl } as ShareListItem
    } catch { /* 保留原始 URL，不影响显示 */ }
  }
  // 分批并发：每批 CONCURRENCY 个，批间不等待完成直接更新 UI
  for (let i = 0; i < shares.length; i += CONCURRENCY) {
    await Promise.all(shares.slice(i, i + CONCURRENCY).map(process))
  }
}

const fetchShares = async () => {
  if (!authStore.isLoggedIn) return
  loadingShares.value = true
  try {
    const shares = await authStore.fetchMyShares()

    // Phase 1: 从 IndexedDB 取缓存（同步快速）
    const resolved: ShareListItem[] = []
    const needsCache: ShareListItem[] = []
    for (const share of shares) {
      if (share.cover_image) {
        const cached = await _getThumb(share.share_id)
        if (cached) {
          _createdObjectURLs.push(cached)
          resolved.push({ ...share, cover_image: cached })
        } else {
          resolved.push(share)   // 先用网络 URL 显示
          needsCache.push(share) // 标记需要后台缓存
        }
      } else {
        resolved.push(share)
      }
    }
    myShares.value = resolved

    // Phase 2: 后台下载压缩未缓存的缩略图（有遮罩提示）
    if (needsCache.length > 0) {
      isCachingThumbnails.value = true
      _cacheShareThumbnails(needsCache).finally(() => { isCachingThumbnails.value = false })
    }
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
  imageAnalysis.value = null
  imageAnalysisError.value = ''

  // 进入 COMPOSE 视图
  currentView.value = 'COMPOSE'

  // 压缩图片为两个版本
  let compressedImageBlob: Blob | undefined
  let thumbnailBlob: Blob | undefined

  try {
    const img = new Image()
    const url = URL.createObjectURL(file)
    img.src = url

    await new Promise<void>((resolve) => {
      img.onload = async () => {
        // 1️⃣ 生成高保真版（1920px宽，90%质量，用于AI和播放）
        const highQualityCanvas = document.createElement('canvas')
        const maxWidth = 1920
        let targetWidth = img.width
        let targetHeight = img.height

        if (img.width > maxWidth) {
          const scale = maxWidth / img.width
          targetWidth = maxWidth
          targetHeight = img.height * scale
        }

        highQualityCanvas.width = targetWidth
        highQualityCanvas.height = targetHeight
        const hqCtx = highQualityCanvas.getContext('2d')

        if (hqCtx) {
          hqCtx.drawImage(img, 0, 0, targetWidth, targetHeight)
          compressedImageBlob = await new Promise<Blob | undefined>((r) =>
            highQualityCanvas.toBlob((b) => r(b || undefined), 'image/jpeg', 0.9)
          )
        }

        // 2️⃣ 生成缩略图（600×200px，20%质量，用于列表）
        const thumbCanvas = document.createElement('canvas')
        const targetRatio = 3 / 1
        let srcWidth = img.width
        let srcHeight = img.height
        let srcX = 0
        let srcY = 0

        const imgRatio = img.width / img.height
        if (imgRatio > targetRatio) {
          srcWidth = img.height * targetRatio
          srcX = (img.width - srcWidth) / 2
        } else {
          srcHeight = img.width / targetRatio
          srcY = (img.height - srcHeight) / 2
        }

        thumbCanvas.width = 600
        thumbCanvas.height = 200
        const thumbCtx = thumbCanvas.getContext('2d')

        if (thumbCtx) {
          thumbCtx.drawImage(img, srcX, srcY, srcWidth, srcHeight, 0, 0, 600, 200)
          thumbnailBlob = await new Promise<Blob | undefined>((r) =>
            thumbCanvas.toBlob((b) => r(b || undefined), 'image/jpeg', 0.2)
          )
        }

        URL.revokeObjectURL(url)
        resolve()
      }
      img.onerror = () => {
        URL.revokeObjectURL(url)
        resolve()
      }
    })

    // 打印压缩结果
    if (compressedImageBlob) {
      console.log(`[压缩] 原图: ${(file.size / 1024).toFixed(0)}KB → 高保真: ${(compressedImageBlob.size / 1024).toFixed(0)}KB`)
    }
    if (thumbnailBlob) {
      console.log(`[压缩] 缩略图: ${(thumbnailBlob.size / 1024).toFixed(0)}KB`)
    }

    // 使用压缩后的图片
    const imageToUpload = compressedImageBlob
      ? new File([compressedImageBlob], file.name, { type: 'image/jpeg' })
      : file

    reportStore.setCurrentImages([imageToUpload])
  } catch (e) {
    console.warn('图片压缩失败，使用原图:', e)
    reportStore.setCurrentImages([file])
  }

  // 后台分析图片
  imageAnalyzing.value = true
  try {
    const imageToAnalyze = compressedImageBlob
      ? new File([compressedImageBlob], file.name, { type: 'image/jpeg' })
      : file

    imageAnalysis.value = await reportStore.analyzeImage(imageToAnalyze, thumbnailBlob)
  } catch (e: any) {
    imageAnalysisError.value = e.message || '图片分析失败'
    console.error('图片分析失败:', e)
  } finally {
    imageAnalyzing.value = false
  }
}

// ==================== 编辑区 ====================
type InputMode = 'text' | 'record' | 'upload'
const inputMode = ref<InputMode>('record')
const textContent = ref('')
const selectedStyle = ref<'letter' | 'documentary'>('letter')
const errorMessage = ref('')

// 录音相关
const isRecording = ref(false)
const recordingTime = ref(0)
const recordingCompleted = ref(false)  // 新增：标记录音是否已完成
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
  recordingCompleted.value = false  // 新增：重置录音完成状态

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
      recordingCompleted.value = true  // 新增：标记录音完成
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

  if (route.query.action === 'upload') {
    currentView.value = 'UPLOAD'
  }
  // 从播放页跳回来要求登录，自动打开登录面板（已登录则跳过，防止刷新后重复弹出）
  if (route.query.action === 'login') {
    if (!authStore.isLoggedIn) {
      showAuthPanel.value = true
    }
    // 无论是否登录，都清掉 URL 中的 ?action=login，避免刷新后重复触发
    history.replaceState(null, '', window.location.pathname)
  }
})

onUnmounted(() => {
  if (bgTimer) clearInterval(bgTimer)
  if (typewriterTimer) clearInterval(typewriterTimer)
  if (subtitleRotateTimer) clearInterval(subtitleRotateTimer)
  if (recordingTimer) clearInterval(recordingTimer)
  if (isRecording.value) stopRecording()
  if (selectedImageUrl.value) URL.revokeObjectURL(selectedImageUrl.value)
  _createdObjectURLs.forEach(url => URL.revokeObjectURL(url))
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

    <!-- 首次缩略图处理遮罩 -->
    <Transition name="fade-overlay">
      <div v-if="isCachingThumbnails" class="thumb-processing-overlay">
        <div class="thumb-processing-card">
          <div class="thumb-spinner"></div>
          <p class="thumb-processing-text">正在处理图片...</p>
          <p class="thumb-processing-sub">完成后下次打开无需等待</p>
        </div>
      </div>
    </Transition>

    <!-- 登录后保存回忆遮罩 -->
    <Transition name="fade-overlay">
      <div v-if="isSavingMemory" class="thumb-processing-overlay">
        <div class="thumb-processing-card">
          <div class="thumb-spinner"></div>
          <p class="thumb-processing-text">正在保存您的回忆...</p>
          <p class="thumb-processing-sub">马上就好</p>
        </div>
      </div>
    </Transition>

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
          <!-- 已登录：显示头像菜单 -->
          <div v-if="authStore.isLoggedIn" class="user-menu-wrapper">
             <button @click="showUserMenu = !showUserMenu" class="circle-btn user-avatar-btn">
               {{ authStore.user?.username?.charAt(0)?.toUpperCase() || '?' }}
             </button>
             <div v-if="showUserMenu" class="user-dropdown-card" @click="showUserMenu = false">
                <div class="username-label">{{ authStore.user?.username }}</div>
                <div class="dropdown-divider"></div>
                <button
                  class="dropdown-link"
                  @click.stop="showUserMenu = false; router.push('/my-shares')"
                  @touchend.stop.prevent="showUserMenu = false; router.push('/my-shares')"
                >片语集</button>
                <button @click="authStore.logout()" class="dropdown-link logout-text">退出登录</button>
             </div>
          </div>
          <!-- 未登录：显示登录按钮 -->
          <button v-else @click="showAuthPanel = true" class="circle-btn login-btn">
            登录
          </button>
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
          <!-- 未登录时，显示刚生成的回忆预览 -->
          <div v-if="!authStore.isLoggedIn && reportStore.reportData"
            class="pending-preview-card"
            @click="router.push('/play')">
            <div class="pending-preview-inner">
              <div class="pending-badge">未保存</div>
              <div class="pending-title">{{ reportStore.reportData.report_title || '新回忆' }}</div>
              <div class="pending-hint">点击预览 · 登录后永久保存</div>
            </div>
          </div>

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
          <div v-else-if="!reportStore.reportData" class="empty-placeholder-list">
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
                :class="{ 'recording': isRecording, 'completed': recordingCompleted }" class="record-trigger-btn">
                <span class="record-inner-circle"></span>
              </button>
              <div class="timer-text">
                {{ isRecording ? formatRecordingTime(recordingTime) : recordingCompleted ? '录音完成 ✓' : '点击开始录音' }}
              </div>
            </div>

            <div v-if="inputMode === 'upload'" class="audio-upload-ui">
               <label for="audio-up" class="upload-label">选择音频文件 (5分钟内)</label>
               <input id="audio-up" type="file" accept="audio/*" class="hidden" @change="handleAudioUpload">
            </div>
          </div>

          <div class="editor-footer-options">
            <span class="label">想分享给谁？</span>
            <div class="style-btns">
              <button
                class="style-pill"
                :class="{ active: reportStore.selectedStyle === '家书' }"
                @click="() => { reportStore.selectedStyle = '家书'; console.log('[风格选择] 给爸妈') }"
              >
                给家人
              </button>
              <button
                class="style-pill"
                :class="{ active: reportStore.selectedStyle === '独白' }"
                @click="() => { reportStore.selectedStyle = '独白'; console.log('[风格选择] 给自己') }"
              >
                给自己
              </button>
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

    <!-- 登录/注册面板 -->
    <div v-if="showAuthPanel" class="auth-overlay" @click.self="showAuthPanel = false">
      <div class="auth-panel" :class="themeStore.isDark ? 'is-dark' : 'is-light'">
        <div class="auth-tabs">
          <button :class="{ active: !authIsRegister }" @click="authIsRegister = false; authError = ''">登录</button>
          <button :class="{ active: authIsRegister }" @click="authIsRegister = true; authError = ''">注册</button>
        </div>
        <input v-model="authUsername" type="text" placeholder="用户名" class="auth-input" @keyup.enter="handleQuickAuth" />
        <input v-model="authPassword" type="password" placeholder="密码" class="auth-input" @keyup.enter="handleQuickAuth" />
        <p v-if="authError" class="auth-error">{{ authError }}</p>
        <button @click="handleQuickAuth" :disabled="authLoading" class="auth-submit-btn">
          {{ authLoading ? '处理中...' : (authIsRegister ? '注册' : '登录') }}
        </button>
      </div>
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
.full-img { width: 100%; height: 100%; object-fit: contain; }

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
  min-height: 30rem;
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
  width: 80px;
  height: 80px;
  border-radius: 50%;
  background: transparent;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: all 0.3s ease;
  cursor: pointer;
  border: 3px solid rgba(200, 200, 200, 0.5);
  position: relative;
}

.record-inner-circle {
  width: 28px;
  height: 28px;
  border-radius: 50%;
  background: rgba(200, 200, 200, 0.7);
  transition: all 0.3s ease;
}

.record-trigger-btn:hover:not(.recording):not(.completed) {
  border-color: rgba(200, 200, 200, 0.8);
}

.record-trigger-btn:hover:not(.recording):not(.completed) .record-inner-circle {
  background: rgba(200, 200, 200, 0.9);
  transform: scale(1.1);
}

.record-trigger-btn.recording {
  border-color: #ff4d4f;
  animation: pulse 1.5s ease-in-out infinite;
}

.record-trigger-btn.recording .record-inner-circle {
  background: #ff4d4f;
  width: 24px;
  height: 24px;
  border-radius: 4px;
}

.record-trigger-btn.completed {
  border-color: #52c41a;
}

.record-trigger-btn.completed .record-inner-circle {
  background: #52c41a;
}

@keyframes pulse {
  0%, 100% { box-shadow: 0 0 0 0 rgba(255, 77, 79, 0.7); }
  50% { box-shadow: 0 0 0 10px rgba(255, 77, 79, 0); }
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

/* 登录按钮 */
.login-btn {
  font-size: 0.8rem;
  font-weight: 600;
  padding: 0 0.75rem;
  width: auto;
  min-width: 40px;
}
.is-dark .login-btn { color: white; }
.is-light .login-btn { color: #323232; }

/* 认证面板遮罩 */
/* 缩略图处理遮罩 */
.thumb-processing-overlay {
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, 0.65);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 2000;
  backdrop-filter: blur(8px);
}

.thumb-processing-card {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.75rem;
  padding: 2rem 2.5rem;
  border-radius: 20px;
  background: rgba(255, 255, 255, 0.1);
  border: 1px solid rgba(255, 255, 255, 0.2);
}

.thumb-spinner {
  width: 2.5rem;
  height: 2.5rem;
  border: 3px solid rgba(255, 255, 255, 0.2);
  border-top-color: #ffffff;
  border-radius: 50%;
  animation: spin 0.8s linear infinite;
}

@keyframes spin {
  to { transform: rotate(360deg); }
}

.thumb-processing-text {
  color: #ffffff;
  font-size: 1.1rem;
  font-weight: 600;
  margin: 0;
}

.thumb-processing-sub {
  color: rgba(255, 255, 255, 0.65);
  font-size: 0.8rem;
  margin: 0;
}

.fade-overlay-enter-active,
.fade-overlay-leave-active {
  transition: opacity 0.4s ease;
}
.fade-overlay-enter-from,
.fade-overlay-leave-to {
  opacity: 0;
}

.auth-overlay {
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, 0.5);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 1000;
  backdrop-filter: blur(4px);
}

.auth-panel {
  width: 320px;
  border-radius: 20px;
  padding: 2rem;
  display: flex;
  flex-direction: column;
  gap: 1rem;
}
.auth-panel.is-dark {
  background: rgba(30, 30, 30, 0.95);
  border: 1px solid rgba(255, 255, 255, 0.1);
  color: white;
}
.auth-panel.is-light {
  background: white;
  border: 1px solid rgba(0, 0, 0, 0.08);
  box-shadow: 0 20px 60px rgba(0, 0, 0, 0.2);
  color: #1a1a1a;
}

.auth-tabs {
  display: flex;
  gap: 0.5rem;
  margin-bottom: 0.5rem;
}
.auth-tabs button {
  flex: 1;
  padding: 0.6rem;
  border-radius: 10px;
  font-size: 0.9rem;
  font-weight: 600;
  border: none;
  background: transparent;
  cursor: pointer;
  opacity: 0.4;
  transition: all 0.2s;
}
.auth-tabs button.active { opacity: 1; background: rgba(125, 125, 125, 0.15); }
.auth-panel.is-dark .auth-tabs button { color: white; }
.auth-panel.is-light .auth-tabs button { color: #333; }

.auth-input {
  width: 100%;
  padding: 0.85rem 1rem;
  border-radius: 12px;
  border: 1px solid;
  font-size: 0.95rem;
  outline: none;
  box-sizing: border-box;
  transition: border-color 0.2s;
}
.auth-panel.is-dark .auth-input {
  background: rgba(255, 255, 255, 0.06);
  border-color: rgba(255, 255, 255, 0.12);
  color: white;
}
.auth-panel.is-dark .auth-input::placeholder { color: rgba(255,255,255,0.3); }
.auth-panel.is-dark .auth-input:focus { border-color: rgba(255, 255, 255, 0.3); }
.auth-panel.is-light .auth-input {
  background: #f7f7f7;
  border-color: rgba(0, 0, 0, 0.1);
  color: #1a1a1a;
}
.auth-panel.is-light .auth-input:focus { border-color: rgba(0, 0, 0, 0.3); }

.auth-error {
  font-size: 0.85rem;
  color: #ff4d4f;
  margin: 0;
}

.auth-submit-btn {
  width: 100%;
  padding: 0.9rem;
  border-radius: 12px;
  font-size: 0.95rem;
  font-weight: 700;
  border: none;
  cursor: pointer;
  transition: opacity 0.2s;
  margin-top: 0.25rem;
}
.auth-submit-btn:disabled { opacity: 0.5; cursor: not-allowed; }
.auth-panel.is-dark .auth-submit-btn { background: white; color: black; }
.auth-panel.is-light .auth-submit-btn { background: #111; color: white; }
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

/* 未登录预览卡片 */
.pending-preview-card {
  width: 100%;
  border-radius: 16px;
  overflow: hidden;
  cursor: pointer;
  transition: transform 0.2s, box-shadow 0.2s;
  border: 1.5px dashed;
}
.is-dark .pending-preview-card {
  background: rgba(255,255,255,0.04);
  border-color: rgba(255,255,255,0.18);
}
.is-light .pending-preview-card {
  background: rgba(0,0,0,0.02);
  border-color: rgba(0,0,0,0.15);
  box-shadow: 0 2px 10px rgba(0,0,0,0.05);
}
.pending-preview-card:hover { transform: translateY(-2px); }
.pending-preview-inner {
  padding: 1.25rem 1.5rem;
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
}
.pending-badge {
  font-size: 0.72rem;
  font-weight: 700;
  padding: 0.2rem 0.6rem;
  border-radius: 99px;
  display: inline-block;
  align-self: flex-start;
  background: rgba(255,180,0,0.2);
  color: #e09900;
  border: 1px solid rgba(255,180,0,0.3);
}
.pending-title {
  font-size: 1.05rem;
  font-weight: 700;
}
.is-dark .pending-title { color: #fff; }
.is-light .pending-title { color: #1a1a1a; }
.pending-hint {
  font-size: 0.82rem;
  opacity: 0.5;
}
.is-dark .pending-hint { color: #fff; }
.is-light .pending-hint { color: #333; }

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