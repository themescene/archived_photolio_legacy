<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted, watch } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import { useReportStore } from '@/stores/report'
import { useAuthStore } from '@/stores/auth'
import { useThemeStore } from '@/stores/theme'
import type { ImageAnalysis, ShareListItem } from '@/types'
type StyleKey = '家书' | '独白' | '给兄弟' | '给闺蜜'
type TemplateId = 'food' | 'work' | 'entertainment' | 'sports' | 'hobby' | 'reflection' | 'pixel_surf'
const TEMPLATES: { id: TemplateId; label: string }[] = [
  { id: 'food',          label: '美食' },
  { id: 'work',          label: '工作' },
  { id: 'entertainment', label: '娱乐' },
  { id: 'sports',        label: '运动' },
  { id: 'hobby',         label: '爱好' },
  { id: 'reflection',    label: '感悟' },
  { id: 'pixel_surf',    label: '像素风' },
]
import bg1 from '@/assets/bg1.jpg'
import bg2 from '@/assets/bg2.jpg'
import bg3 from '@/assets/bg3.jpg'
import CollectionCard from '@/components/CollectionCard.vue'
import ShareModal from '@/components/ShareModal.vue'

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

// ==================== 分享面板 ====================
const showSharePanel = ref(false)
const sharePanelItem = ref<ShareListItem | null>(null)

const openSharePanel = (share: ShareListItem, e: Event) => {
  e.stopPropagation()
  sharePanelItem.value = share
  showSharePanel.value = true
}

// ==================== 片语集 ====================
const myShares = ref<ShareListItem[]>([])
const loadingShares = ref(false)
const isCachingThumbnails = ref(false) // 首次后台压缩缓存时显示遮罩

// 删除片语
const deleteConfirmId = ref<string | null>(null)
const isDeleting = ref(false)

const confirmDeleteShare = (shareId: string, e: Event) => {
  e.stopPropagation()
  deleteConfirmId.value = shareId
}

const cancelDeleteShare = () => {
  deleteConfirmId.value = null
}

const executeDeleteShare = async () => {
  if (!deleteConfirmId.value) return
  isDeleting.value = true
  try {
    const res = await fetch(`/api/share/${deleteConfirmId.value}`, {
      method: 'DELETE',
      headers: authStore.token ? { 'Authorization': `Bearer ${authStore.token}` } : {}
    })
    if (!res.ok) {
      const data = await res.json()
      throw new Error(data.message || '删除失败')
    }
    deleteConfirmId.value = null
    await fetchShares()
  } catch (err: any) {
    alert(err.message || '删除失败')
  } finally {
    isDeleting.value = false
  }
}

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
      // 将绝对 URL 转为相对路径，通过 Vite 代理请求，避免 CORS 问题
      let fetchUrl = share.cover_image
      try { fetchUrl = new URL(share.cover_image).pathname } catch { /* 已经是相对路径 */ }
      const resp = await fetch(fetchUrl)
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
// 注意：已移除 'upload' 模式 — 用户均使用实时录音，无需上传音频文件
type InputMode = 'text' | 'record'
const inputMode = ref<InputMode>('record')
const textContent = ref('')
const errorMessage = ref('')

// ── 文风滤镜系统 ──
// 各文风的颜色（浅色/深色主题各一套）
const STYLE_COLORS: Record<StyleKey | 'user', { light: string; dark: string }> = {
  user:   { light: '#333333', dark: '#e0e0e0' },
  家书:   { light: '#9c5a1a', dark: '#e8a87c' },
  独白:   { light: '#1a5a9c', dark: '#89b4d8' },
  给兄弟: { light: '#1a7a3a', dark: '#82d4a3' },
  给闺蜜: { light: '#9c1a6a', dark: '#f09cc4' },
}
const STYLE_LABELS: Record<StyleKey, string> = {
  家书: '给家人', 独白: '给自己', 给兄弟: '给兄弟', 给闺蜜: '给闺蜜',
}

// 当前激活的文风（null = 原文模式）
const activeStyle = ref<StyleKey | null>(null)
// 原始 ASR/用户输入文字（永久基准）
const originalText = ref('')
// 上次生成报告时使用的 textContent 快照（用于完成键检测用户后续编辑幅度）
let _generatedTextSnapshot = ''
// 是否在后台报告生成完成后自动导航（供完成键触发的重新生成使用）
let _navigateWhenReady = false
// 是否正在应用文风（流式中）
const styleLoading = ref(false)
// 是否显示"查看原文"弹层
const showOriginalTextModal = ref(false)
// 用于中断正在进行的文风请求
let _styleAbort: AbortController | null = null

// ── 段落着色系统 ──
// 每段文字独立追踪原文和各文风缓存
interface SegmentInfo {
  id: string
  originalContent: string   // 该段原文（用户输入/ASR）
  style: StyleKey | 'user'  // 当前显示的文风
  cache: Partial<Record<StyleKey, string>>  // 各文风缓存
}
const segments = ref<SegmentInfo[]>([])

// 编辑器 DOM ref（contenteditable div）
const editorEl = ref<HTMLDivElement | null>(null)
let _editorUpdating = false

const _segId = () => `s${Date.now()}-${Math.random().toString(36).slice(2, 7)}`

/** 获取段落当前应显示的文字 */
const getSegDisplay = (seg: SegmentInfo, style: StyleKey | null): string => {
  if (!style) return seg.originalContent
  return seg.cache[style] ?? seg.originalContent
}

/** 获取段落的显示文风（用于染色） */
const getSegDisplayStyle = (seg: SegmentInfo, style: StyleKey | null): StyleKey | 'user' => {
  if (!style) return 'user'
  return seg.cache[style] ? style : 'user'
}

/** 从纯文本初始化 segments（每行一段，标记为 user） */
const initSegmentsFromText = (text: string) => {
  const paras = text.split('\n')
  segments.value = paras.map(p => ({
    id: _segId(), originalContent: p,
    style: 'user' as const, cache: {},
  }))
}

/** 将 segments 渲染到 contenteditable，染色显示 */
const renderEditor = () => {
  if (!editorEl.value || _editorUpdating) return
  _editorUpdating = true

  const sel = window.getSelection()
  let savedRange: Range | null = null
  if (sel && sel.rangeCount > 0) {
    savedRange = sel.getRangeAt(0).cloneRange()
  }

  const isDark = themeStore.isDark
  const curStyle = activeStyle.value
  const html = segments.value.map(seg => {
    const displayStyle = getSegDisplayStyle(seg, curStyle)
    const col = isDark ? STYLE_COLORS[displayStyle].dark : STYLE_COLORS[displayStyle].light
    const content = getSegDisplay(seg, curStyle)
    const esc = content.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    return `<span data-id="${seg.id}" data-style="${displayStyle}" style="color:${col}">${esc}</span>`
  }).join('<br>')
  editorEl.value.innerHTML = html

  if (savedRange && sel) {
    try { sel.removeAllRanges(); sel.addRange(savedRange) } catch { /* ignore */ }
  }
  _editorUpdating = false
}

/** 同步 textContent（用于提交时读取） */
const syncTextContent = () => {
  const curStyle = activeStyle.value
  textContent.value = segments.value.map(s => getSegDisplay(s, curStyle)).join('\n')
}

/** contenteditable input 事件：检测用户编辑
 *
 * 关键设计：以 editorEl.innerText 作为唯一真相来源。
 * innerText 会将 <br>、<div>、<p> 等块元素统一转换为 '\n'，
 * 因此无论用户怎么打字（在 span 内、回车新段、粘贴等），
 * 都能正确捕获全部内容，不会丢失 span 外的文字。
 * 按行位置与现有 segments 匹配，以便复用已有的文风缓存。
 */
const onSegmentEditorInput = () => {
  if (_editorUpdating || !editorEl.value) return

  // 从 DOM 读取全部纯文本，去掉 contenteditable 可能追加的末尾换行
  const rawText = (editorEl.value.innerText ?? '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(/\n$/, '')

  const lines = rawText ? rawText.split('\n') : []

  if (!lines.length) {
    segments.value = []
    textContent.value = ''
    originalText.value = ''
    return
  }

  // 按行位置匹配旧 segment，尽量复用文风缓存；新增或修改的行重置为 user
  const updated: SegmentInfo[] = lines.map((line, i) => {
    const existing = segments.value[i]
    if (!existing) {
      return { id: _segId(), originalContent: line, style: 'user' as const, cache: {} }
    }
    // 行内容与已显示文字一致 → 未改动，保留缓存
    if (line === getSegDisplay(existing, activeStyle.value) || line === existing.originalContent) {
      return existing
    }
    // 内容变了 → 这行成为新原文，清空缓存
    return { id: existing.id, originalContent: line, style: 'user' as const, cache: {} }
  })

  segments.value = updated
  originalText.value = updated.map(s => s.originalContent).join('\n')
  syncTextContent()
}

/** paste: 剥除 HTML，只插入纯文字 */
const onEditorPaste = (e: ClipboardEvent) => {
  e.preventDefault()
  const txt = e.clipboardData?.getData('text/plain') ?? ''
  document.execCommand('insertText', false, txt)
}

// ── ASR 即时转写 ──
const asrLoading = ref(false)
let _asrAbort: AbortController | null = null

const startImmediateASR = async (audioFile: File) => {
  if (_asrAbort) _asrAbort.abort()
  _asrAbort = new AbortController()

  // 强制将 DOM 最新内容（包括 span 外打的字、换行等）同步回 segments
  // 必须在加锁前做，否则 asrLoading=true 后 contenteditable 变 false，innerText 可能不准
  onSegmentEditorInput()

  // 追加模式：快照此刻的完整内容，ASR 结果追加在后面
  const existingText = textContent.value
  const existingSegments = [...segments.value]
  const existingOriginalText = originalText.value

  asrLoading.value = true
  // intentionally 不清空 textContent / segments / activeStyle，保留用户已有内容

  const formData = new FormData()
  formData.append('session_id', reportStore.sessionId)
  formData.append('audio', audioFile)

  let accumulated = ''  // 本次 ASR 新增的文字

  try {
    const resp = await fetch(`${reportStore.apiBaseUrl}/asr-quick`, {
      method: 'POST', body: formData, signal: _asrAbort.signal,
    })
    if (!resp.ok) throw new Error(`ASR请求失败 (${resp.status})`)
    if (!resp.body) throw new Error('响应体为空')

    const reader = resp.body.getReader()
    const decoder = new TextDecoder()
    let buf = ''

    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      buf += decoder.decode(value, { stream: true })
      const lines = buf.split('\n')
      buf = lines.pop() ?? ''
      for (const line of lines) {
        if (!line.startsWith('data: ')) continue
        const raw = line.slice(6).trim()
        if (!raw) continue
        try {
          const msg = JSON.parse(raw)
          if (msg.type === 'text') {
            accumulated += msg.text
            // 流式实时显示：已有内容 + 新录音流式转写
            const sep = existingText ? '\n' : ''
            textContent.value = existingText + sep + accumulated
            if (editorEl.value && !_editorUpdating) {
              _editorUpdating = true
              editorEl.value.innerHTML = textContent.value
                .replace(/&/g, '&amp;')
                .replace(/</g, '&lt;')
                .replace(/>/g, '&gt;')
                .replace(/\n/g, '<br>')
              _editorUpdating = false
            }
          } else if (msg.type === 'done') {
            const asrFull = msg.full_text || accumulated
            const sep = existingText ? '\n' : ''
            const combined = existingText + sep + asrFull
            textContent.value = combined
            // originalText 追加本次录音的原始转写（无文风）
            originalText.value = existingOriginalText
              ? existingOriginalText + '\n' + asrFull
              : asrFull
            // 保留已有 segments（含文风缓存），追加本次录音的新段落
            const newSegs = asrFull.split('\n')
              .filter((s: string) => s.trim())
              .map((s: string) => ({ id: _segId(), originalContent: s, style: 'user' as const, cache: {} as Record<string, string> }))
            segments.value = [...existingSegments, ...newSegs]
            renderEditor()
            // 保存服务器端音频URL
            if (msg.audio_url && reportStore.currentRound) {
              reportStore.currentRound.audio_url = msg.audio_url
            }
          } else if (msg.type === 'error') {
            console.warn('[ASR]', msg.message)
            errorMessage.value = `语音转写失败：${msg.message}。请手动输入内容。`
          }
        } catch { /* skip malformed */ }
      }
    }
    if (!accumulated.trim()) {
      errorMessage.value = '未能识别本次录音内容，请手动输入文字，或重新录音。'
    }
  } catch (e: any) {
    if (e?.name !== 'AbortError') {
      console.warn('ASR 失败:', e)
      errorMessage.value = '语音转写请求失败，请手动输入内容。'
    }
  } finally {
    asrLoading.value = false
    _asrAbort = null
  }
}

// ── 模板偏好 ──
// null 表示"自动"（由 AI 决定），设置后传给后端 preferred_template
const selectedTemplate = computed({
  get: () => reportStore.preferredTemplate as TemplateId | null,
  set: (val: TemplateId | null) => { reportStore.preferredTemplate = val }
})

// ── 文风转换 ──

/** 切换到原文模式 */
const switchToOriginal = () => {
  if (_styleAbort) { _styleAbort.abort(); _styleAbort = null }
  activeStyle.value = null
  reportStore.selectedStyle = null
  syncTextContent()
  renderEditor()
}

/** 应用文风滤镜（流式，支持段落级缓存和增量处理）
 *
 * 逻辑：
 * - 点击不同滤镜 → 切换到该滤镜，已缓存段落直接显示，未缓存段落发 LLM
 * - 点击当前激活滤镜 → 检查是否有新未处理段落，有则增量处理，无则不操作
 * - 点击"原文" → switchToOriginal()
 */
const applyStyleFilter = async (style: StyleKey) => {
  if (styleLoading.value || isGenerating.value) return

  // 切换到目标文风
  activeStyle.value = style
  reportStore.selectedStyle = style

  // 分析哪些段落需要处理
  const needConvert = segments.value.filter(s => !s.cache[style] && s.originalContent.trim())
  const alreadyDone = segments.value.filter(s => !!s.cache[style])

  // 所有段落都已缓存 → 直接渲染，然后生成报告
  if (needConvert.length === 0) {
    syncTextContent()
    renderEditor()
    _setupRoundForGeneration()
    void _generateReport()
    return
  }

  // 同风格点击但有新内容 / 不同风格切换
  // 先渲染已缓存部分（缓存段落立即显示，未缓存段落显示原文颜色）
  renderEditor()

  // 收集已缓存的文字作为上下文，待处理段落的原文
  const context = alreadyDone.map(s => s.cache[style]!).join('\n')
  const textToConvert = needConvert.map(s => s.originalContent).join('\n')

  styleLoading.value = true
  if (_styleAbort) _styleAbort.abort()
  _styleAbort = new AbortController()

  let streamAccumulated = ''
  let _styleHadError = false

  try {
    const resp = await fetch(`${reportStore.apiBaseUrl}/apply-style`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        text: textToConvert,
        style,
        context,
        is_incremental: alreadyDone.length > 0,
      }),
      signal: _styleAbort.signal,
    })
    if (!resp.ok) throw new Error(`风格转换失败 (${resp.status})`)
    if (!resp.body) throw new Error('响应体为空')

    const reader = resp.body.getReader()
    const decoder = new TextDecoder()
    let buf = ''
    let streamDone = false

    while (true) {
      const { done, value } = await reader.read()
      if (done || streamDone) break
      buf += decoder.decode(value, { stream: true })
      const lines = buf.split('\n')
      buf = lines.pop() ?? ''
      for (const line of lines) {
        if (!line.startsWith('data: ')) continue
        const raw = line.slice(6).trim()
        if (!raw) continue
        try {
          const msg = JSON.parse(raw)
          if (msg.type === 'token') {
            streamAccumulated += msg.text
            // 流式更新：已缓存部分 + 正在生成的部分
            const cachedPart = alreadyDone.map(s => s.cache[style]!).join('\n')
            textContent.value = cachedPart + (cachedPart ? '\n' : '') + streamAccumulated
            // 实时显示：直接写 innerHTML，无需重建 segments
            if (editorEl.value && !_editorUpdating) {
              _editorUpdating = true
              editorEl.value.innerHTML = textContent.value
                .replace(/&/g, '&amp;')
                .replace(/</g, '&lt;')
                .replace(/>/g, '&gt;')
                .replace(/\n/g, '<br>')
              _editorUpdating = false
            }
          } else if (msg.type === 'done') {
            // LLM 完成 → 写入各段落的缓存
            const finalConverted = streamAccumulated
            const newParagraphs = finalConverted.split('\n')
            // 将结果按段落分配到 needConvert 的 cache 中
            // 如果 LLM 输出段落数 !== needConvert 段落数，将整体作为最后一段的缓存
            if (newParagraphs.length === needConvert.length) {
              needConvert.forEach((seg, i) => {
                seg.cache[style] = newParagraphs[i]!
                seg.style = style
              })
            } else {
              // LLM 段落数与原文段落数不匹配（常见：LLM 合并了段落）
              // 策略：将 LLM 输出整体赋给第一个待处理段落，
              //        并把多余的 needConvert 段落从 segments 中移除（合并 originalContent），
              //        绝对不创建 cache='' 空缓存——否则 renderEditor 会画出空 span，
              //        导致 innerText 行数比 segments 少，onSegmentEditorInput 截断丢段。
              const first = needConvert[0]!
              first.cache[style] = finalConverted
              first.originalContent = needConvert.map(s => s.originalContent).join('\n')
              first.style = style
              const toRemoveIds = new Set(needConvert.slice(1).map(s => s.id))
              if (toRemoveIds.size > 0) {
                segments.value = segments.value.filter(s => !toRemoveIds.has(s.id))
              }
            }
            alreadyDone.forEach(seg => { seg.style = style })
            syncTextContent()
            renderEditor()
            streamDone = true; break
          } else if (msg.type === 'error') {
            console.warn('[Style]', msg.message)
            _styleHadError = true
          }
        } catch { /* skip */ }
      }
    }
    // 流式完成且无错误 → 用当前数据生成完整报告（一波完成，不再需要点"完成"按钮来触发）
    if (!_styleHadError) {
      _setupRoundForGeneration()
      void _generateReport()
    }
  } catch (e: any) {
    if (e?.name === 'AbortError') return  // 被新请求中断，不回退
    console.warn('文风转换失败:', e)
    // 回退到原文
    activeStyle.value = null
    reportStore.selectedStyle = null
    syncTextContent()
    renderEditor()
  } finally {
    styleLoading.value = false
    _styleAbort = null
  }
}

// ── 报告生成辅助 ──

/**
 * 用当前已有信息（analyzeImage结果 + textContent）填充 currentRound，
 * 为 generateReport 做准备，跳过冗余的 processCurrentRound（避免二次ASR）。
 */
const _setupRoundForGeneration = () => {
  if (!reportStore.currentRound) return
  // 使用各段落原文（不含文风处理）作为 asr_text，让报告生成器通过 style 参数独立应用文风。
  // 避免"套娃"：/apply-style 已把文本改成目标文风，若再把它喂给 /generate-report 的文风指南，
  // 相当于同一段话被 LLM 用同一套风格指南处理两次，输出会变形。
  const rawForGeneration = segments.value.length > 0
    ? segments.value.map(s => s.originalContent).join('\n')
    : (originalText.value || textContent.value)
  reportStore.currentRound.asr_text = rawForGeneration
  // 快照依然用当前展示内容（含文风），供"完成键"检测后续编辑幅度
  _generatedTextSnapshot = textContent.value
  // 从 analyzeImage 的结果构造 image_tags（visual_tags + ocr_text）
  if (imageAnalysis.value) {
    reportStore.currentRound.image_tags = [{
      image_index: 0,
      ocr_text: imageAnalysis.value.ocr_text || '',
      visual_tags: imageAnalysis.value.visual_tags || [],
    }]
  }
}

/**
 * 生成完整报告（异步，管理 isGenerating 状态）。
 * 调用方不 await，让它在后台运行；isGenerating 会在同步阶段立即置 true，
 * 保证 styleLoading 置 false 前 tab 已锁定。
 */
const _generateReport = async () => {
  if (isGenerating.value) return  // 已有生成任务在跑，忽略
  isGenerating.value = true
  errorMessage.value = ''
  // 捕获生成前的原始正文（未加文风的 ASR 录音原文），供 ShareModal 编辑时作为文风输入基准
  const snapshotOriginalText = originalText.value
  // 消费导航标志（需在 await 前消费，避免并发问题）
  const shouldNavigate = _navigateWhenReady
  _navigateWhenReady = false
  try {
    await reportStore.generateReport()
    // 将原始正文写入对应 episode 的 copywriting.original_body
    if (reportStore.reportData && snapshotOriginalText) {
      const roundIdx = reportStore.currentRound?.round_index ?? 0
      for (const ep of reportStore.reportData.episodes) {
        if ((ep as any).round_index === roundIdx) {
          ;(ep.copywriting as any).original_body = snapshotOriginalText
          break
        }
      }
    }
    if (shouldNavigate) router.push('/play')
  } catch (e: any) {
    errorMessage.value = `生成回忆失败：${(e as any).message || '请重试'}`
  } finally {
    isGenerating.value = false
  }
}

// 录音相关
const isRecording = ref(false)
const recordingTime = ref(0)
const recordingCompleted = ref(false)
let mediaRecorder: MediaRecorder | null = null
let mediaStream: MediaStream | null = null  // 保存 stream 引用以便释放麦克风
let audioChunks: Blob[] = []
let recordingTimer: number | null = null
// audioInput 已移除（上传音频功能已注释）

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
    mediaStream = stream  // 保存引用以便 stopRecording 时释放

    const AUDIO_MIME_CANDIDATES = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/aac']
    const mimeType = AUDIO_MIME_CANDIDATES.find(t => MediaRecorder.isTypeSupported(t)) ?? ''
    const ext = mimeType.includes('webm') ? 'webm' : 'mp4'
    mediaRecorder = new MediaRecorder(stream, mimeType ? { mimeType } : {})
    audioChunks = []

    mediaRecorder.ondataavailable = (event) => {
      if (event.data.size > 0) audioChunks.push(event.data)
    }

    mediaRecorder.onstop = () => {
      const audioBlob = new Blob(audioChunks, { type: mimeType })
      const fileName = `recording_${Date.now()}.${ext}`
      const audioFile = new File([audioBlob], fileName, { type: mimeType })
      reportStore.setCurrentAudio(audioFile)
      // 立即释放麦克风，停止浏览器占用指示
      if (mediaStream) {
        mediaStream.getTracks().forEach(track => track.stop())
        mediaStream = null
      }
      recordingCompleted.value = true
      errorMessage.value = ''
      // 录音停止后立即开始 ASR 转写，结果流式注入编辑框
      startImmediateASR(audioFile)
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
    // 备用释放：如果 onstop 回调中未能释放（边缘情况保护）
    // onstop 中会再次检查并置 null，这里延迟释放确保 onstop 优先处理
    setTimeout(() => {
      if (mediaStream) {
        mediaStream.getTracks().forEach(track => track.stop())
        mediaStream = null
      }
    }, 3000)
  }
}

// handleAudioUpload 已停用 — 上传音频 Tab 已注释，用户均实时录音
/* const handleAudioUpload = (event: Event) => { ... } */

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
  // 正在生成中，按钮已被 disabled，此处保护性检查
  if (isGenerating.value) return

  // 报告已预生成（样式 tab 点击后自动生成）→ 检查用户是否有后续编辑
  if (reportStore.reportData) {
    syncTextContent()  // 先同步 contenteditable 的最新内容
    const diff = Math.abs(textContent.value.length - _generatedTextSnapshot.length)

    if (diff < 10) {
      // 字数变化极小：直接把当前文字写入已有报告的 body，零 AI 调用，直接跳转
      if (reportStore.currentRound) {
        const roundIdx = reportStore.currentRound.round_index ?? 0
        for (const ep of reportStore.reportData.episodes) {
          if ((ep as any).round_index === roundIdx) {
            ep.copywriting.body = textContent.value
            break
          }
        }
      }
      router.push('/play')
    } else {
      // 字数变化较大（≥10字）：需要重新套当前文风再保存
      reportStore.reportData = null
      if (activeStyle.value) {
        // applyStyleFilter 内部有增量逻辑：只处理无缓存的段落（新录音/新编辑），
        // 已缓存段落直接复用。不需要在这里清空缓存，否则会导致全量重转——
        // 已缓存段落会被重新请求一次，制造"连续两次触发同一文风"的现象。
        const style = activeStyle.value
        _navigateWhenReady = true  // 告知 _generateReport 转换完成后自动导航
        await applyStyleFilter(style)
        // 导航由 _generateReport 内部的 shouldNavigate 完成，此处直接返回
      } else {
        // 原文模式：直接用当前文字重新生成
        isGenerating.value = true
        errorMessage.value = ''
        try {
          _setupRoundForGeneration()
          await reportStore.generateReport()
          router.push('/play')
        } catch (e: any) {
          errorMessage.value = e.message || '生成失败，请重试'
        } finally {
          isGenerating.value = false
        }
      }
    }
    return
  }

  // 报告尚未生成：兜底（用户直接打字/录音后未点任何文风 tab）
  const hasText = !!textContent.value.trim()
  if (!hasText) {
    errorMessage.value = '请先录入内容，或选择一个文风'
    return
  }

  isGenerating.value = true
  errorMessage.value = ''
  try {
    _setupRoundForGeneration()
    await reportStore.generateReport()
    router.push('/play')
  } catch (e: any) {
    errorMessage.value = e.message || '生成失败，请重试'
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
  // 确保组件销毁时释放麦克风
  if (mediaStream) {
    mediaStream.getTracks().forEach(track => track.stop())
    mediaStream = null
  }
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
            <div v-for="share in myShares" :key="share.share_id" class="card-wrapper">
              <CollectionCard
                :title="share.report_title"
                :subtitle="share.subtitle || share.created_at?.slice(0, 10)"
                :cover-image="share.cover_image"
                @click="router.push(`/share/${share.share_id}`)"
                class="item-card"
              />
              <button class="card-share-icon-btn" @click="openSharePanel(share, $event)" title="分享">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/>
                  <line x1="8.59" y1="13.51" x2="15.42" y2="17.49"/><line x1="15.41" y1="6.51" x2="8.59" y2="10.49"/>
                </svg>
              </button>
              <button class="card-delete-icon-btn" @click="confirmDeleteShare(share.share_id, $event)" title="删除">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/>
                </svg>
              </button>
            </div>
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
          <!-- ── 标签栏 + 录音状态条（同一行）── -->
          <div class="input-tab-row">
            <nav class="input-mode-tabs">
              <button v-for="mode in (['text', 'record'] as InputMode[])" :key="mode"
                @click="inputMode = mode" :class="{ 'active': inputMode === mode }" class="tab-btn"
                :disabled="asrLoading">
                {{ mode === 'text' ? '打字' : '录音' }}
              </button>
            </nav>
            <!-- 录音控制区 —— 紧靠标签右侧 -->
            <div v-if="inputMode === 'record'" class="record-control-bar">
              <template v-if="isRecording">
                <span class="rec-live-dot"></span>
                <span class="rec-timer">{{ formatRecordingTime(recordingTime) }}</span>
                <button class="rec-action-btn" @click="stopRecording">停止</button>
              </template>
              <template v-else-if="asrLoading">
                <span class="asr-inline-pulse"></span>
                <span class="rec-status-text">转写中</span>
              </template>
              <template v-else-if="recordingCompleted">
                <span class="rec-done-text">✓ 完成</span>
                <button class="rec-action-btn rec-rerecord" @click="startRecording">+ 追加录音</button>
              </template>
              <template v-else>
                <button class="rec-action-btn rec-start-btn" @click="startRecording">● 开始录音</button>
              </template>
            </div>
          </div>

          <!-- ── 编辑区 ── -->
          <div class="editor-body">
            <!-- 录音前提示（录音模式、无内容、未开始时） -->
            <div v-if="inputMode === 'record' && !textContent && !isRecording && !asrLoading && !recordingCompleted"
              class="record-hint-placeholder">
              <p>点击右侧开始录音，说出你的回忆</p>
            </div>
            <!-- ASR 转写加载条 -->
            <div v-if="asrLoading" class="asr-loading-bar">
              <span class="dot-pulse"></span>
              <span class="asr-loading-text">正在转写语音...</span>
            </div>
            <!-- 段落着色编辑器（v-show 保持 ref 始终可用） -->
            <div
              ref="editorEl"
              v-show="inputMode === 'text' || !!textContent || asrLoading || recordingCompleted"
              class="segment-editor"
              :contenteditable="!asrLoading && !styleLoading"
              :class="{ 'editor-disabled': asrLoading || styleLoading }"
              @input="onSegmentEditorInput"
              @paste.prevent="onEditorPaste"
              :data-placeholder="asrLoading ? '' : '此刻在想什么？写点碎碎念吧...'"
            ></div>
          </div>

          <!-- ── 文风区：浏览器 tab 样式 ── -->
          <div class="style-section">
            <span class="style-section-label">文风</span>
            <div class="style-tab-bar">
              <!-- 原文 tab -->
              <button
                class="style-tab style-tab--original"
                :class="{ active: !activeStyle }"
                :disabled="styleLoading || isGenerating || asrLoading"
                @click="switchToOriginal"
              >原文</button>
              <button
                v-for="style in (['家书','独白','给兄弟','给闺蜜'] as StyleKey[])"
                :key="style"
                class="style-tab"
                :class="[`style-tab--${style}`, { active: activeStyle === style, 'is-loading': styleLoading && activeStyle === style }]"
                :disabled="styleLoading || isGenerating || asrLoading"
                @click="applyStyleFilter(style)"
              >
                <span v-if="styleLoading && activeStyle === style" class="btn-spinner"></span>
                {{ STYLE_LABELS[style] }}
              </button>
            </div>
          </div>

          <!-- ── 模板偏好 ── -->
          <div class="template-section">
            <span class="style-section-label">模板 <span class="template-hint">可选，留空则自动选择</span></span>
            <div class="template-pill-row">
              <button
                class="template-pill"
                :class="{ active: selectedTemplate === null }"
                @click="selectedTemplate = null"
              >自动</button>
              <button
                v-for="tpl in TEMPLATES"
                :key="tpl.id"
                class="template-pill"
                :class="{ active: selectedTemplate === tpl.id }"
                @click="selectedTemplate = tpl.id"
              >{{ tpl.label }}</button>
            </div>
          </div>
        </div>

        <div v-if="errorMessage" class="error-toast">{{ errorMessage }}</div>

        <footer class="compose-footer-actions">
          <button @click="handleFinish" :disabled="isGenerating || styleLoading" class="submit-finish-btn">
            {{ styleLoading ? '文风处理中...' : isGenerating ? '生成中...' : '完成' }}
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

    <!-- 分享面板 (ShareModal) -->
    <ShareModal
      v-if="showSharePanel && sharePanelItem"
      :shareId="sharePanelItem.share_id"
      :shareTitle="sharePanelItem.report_title"
      @close="showSharePanel = false"
      @updated="fetchShares"
    />

    <!-- 删除确认对话框 -->
    <div v-if="deleteConfirmId" class="delete-modal-overlay" @click.self="cancelDeleteShare">
      <div class="delete-dialog">
        <h3>删除片语</h3>
        <p>确定要删除这条片语吗？此操作不可撤销。</p>
        <div class="delete-dialog-actions">
          <button @click="cancelDeleteShare" class="delete-cancel-btn">取消</button>
          <button @click="executeDeleteShare" class="delete-confirm-btn" :disabled="isDeleting">
            {{ isDeleting ? '删除中...' : '确认删除' }}
          </button>
        </div>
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

/* ── 标签栏 + 录音控制同行布局 ── */
.input-tab-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 1rem;
  gap: 8px;
}

/* Tabs 样式 */
.input-mode-tabs {
  display: flex;
  gap: 0.5rem;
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





/* ── 录音控制条（紧靠 tab 右侧）── */
.record-control-bar {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-shrink: 0;
}

.rec-live-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: #ff4d4f;
  animation: dot-pulse 1s ease-in-out infinite;
  flex-shrink: 0;
}

.rec-timer {
  font-size: 13px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  opacity: 0.75;
  min-width: 36px;
}
.is-dark .rec-timer { color: #fff; }
.is-light .rec-timer { color: #333; }

.rec-status-text {
  font-size: 12px;
  opacity: 0.55;
  font-style: italic;
}

.rec-done-text {
  font-size: 12px;
  font-weight: 600;
  color: #52c41a;
}

.asr-inline-pulse {
  display: inline-block;
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: currentColor;
  opacity: 0.6;
  animation: dot-pulse 1s ease-in-out infinite;
}

.rec-action-btn {
  padding: 3px 10px;
  border-radius: 7px;
  font-size: 12px;
  font-weight: 600;
  border: 1px solid;
  cursor: pointer;
  transition: opacity 0.15s;
  background: transparent;
}
.is-dark .rec-action-btn { border-color: rgba(255,255,255,0.2); color: rgba(255,255,255,0.85); }
.is-light .rec-action-btn { border-color: rgba(0,0,0,0.18); color: #444; }
.rec-action-btn:hover { opacity: 0.7; }

.rec-start-btn {
  color: #52c41a !important;
  border-color: #52c41a !important;
}

.rec-rerecord {
  opacity: 0.6;
}

/* ── 录音前占位提示 ── */
.record-hint-placeholder {
  min-height: 60px;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 14px;
  opacity: 0.38;
}
.is-dark .record-hint-placeholder { color: #fff; }
.is-light .record-hint-placeholder { color: #333; }

/* ── 文风区：浏览器 tab 样式 ── */
.style-section {
  margin-top: 1.25rem;
  padding-top: 1rem;
  border-top: 1px solid rgba(125,125,125,0.1);
}

.style-section-label {
  display: block;
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.06em;
  opacity: 0.45;
  margin-bottom: 6px;
}
.is-dark .style-section-label { color: #fff; }
.is-light .style-section-label { color: #333; }

/* 模板偏好区 */
.template-section {
  margin-top: 1rem;
  padding: 0 0.25rem;
}
.template-hint {
  font-size: 0.72rem;
  font-weight: 400;
  opacity: 0.45;
  margin-left: 0.4rem;
}
.template-pill-row {
  display: flex;
  flex-wrap: wrap;
  gap: 0.35rem;
  margin-top: 0.5rem;
}
.template-pill {
  padding: 0.3rem 0.7rem;
  border-radius: 20px;
  font-size: 0.8rem;
  cursor: pointer;
  transition: all 0.2s;
  border: 1px solid transparent;
}
.is-dark .template-pill {
  background: rgba(255, 255, 255, 0.06);
  border-color: rgba(255, 255, 255, 0.1);
  color: rgba(255, 255, 255, 0.55);
}
.is-dark .template-pill.active {
  background: rgba(102, 126, 234, 0.3);
  border-color: rgba(102, 126, 234, 0.55);
  color: rgba(255, 255, 255, 0.95);
}
.is-light .template-pill {
  background: rgba(0, 0, 0, 0.04);
  border-color: rgba(0, 0, 0, 0.1);
  color: rgba(0, 0, 0, 0.5);
}
.is-light .template-pill.active {
  background: rgba(102, 126, 234, 0.12);
  border-color: rgba(102, 126, 234, 0.35);
  color: rgba(102, 126, 234, 0.9);
}

.style-tab-bar {
  display: flex;
  align-items: flex-end;
  gap: 2px;
  border-bottom: 1px solid rgba(125,125,125,0.15);
  flex-wrap: nowrap;
  overflow-x: auto;
  scrollbar-width: none;
}
.style-tab-bar::-webkit-scrollbar { display: none; }

.style-tab {
  padding: 5px 13px;
  font-size: 13px;
  border: 1px solid transparent;
  border-bottom: 2px solid transparent;
  border-radius: 6px 6px 0 0;
  cursor: pointer;
  background: transparent;
  transition: all 0.15s;
  opacity: 0.5;
  margin-bottom: -1px;
  white-space: nowrap;
  flex-shrink: 0;
}
.is-dark .style-tab { color: rgba(255,255,255,0.85); }
.is-light .style-tab { color: rgba(0,0,0,0.7); }
.style-tab:hover:not(:disabled) { opacity: 0.78; background: rgba(125,125,125,0.08); }

/* 激活态：标签页凸起 + 颜色 */
.style-tab.active {
  opacity: 1;
  font-weight: 600;
  color: var(--sc, inherit);
  border-color: rgba(125,125,125,0.12) rgba(125,125,125,0.12) transparent;
  background: rgba(125,125,125,0.06);
  border-bottom-color: var(--sc, rgba(125,125,125,0.15));
}
.style-tab:disabled { opacity: 0.3; cursor: not-allowed; }

/* 每个文风的颜色变量 —— 深色主题 */
.style-tab--original { --sc: #e0e0e0; }
.style-tab--家书   { --sc: #e8a87c; }
.style-tab--独白   { --sc: #89b4d8; }
.style-tab--给兄弟 { --sc: #82d4a3; }
.style-tab--给闺蜜 { --sc: #f09cc4; }
/* 浅色主题覆盖 */
:root:not(.dark) .style-tab--original { --sc: #333333; }
:root:not(.dark) .style-tab--家书   { --sc: #9c5a1a; }
:root:not(.dark) .style-tab--独白   { --sc: #1a5a9c; }
:root:not(.dark) .style-tab--给兄弟 { --sc: #1a7a3a; }
:root:not(.dark) .style-tab--给闺蜜 { --sc: #9c1a6a; }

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

/* 编辑区域 */
.editor-body {
  margin-bottom: 0.5rem;
}

/* .audio-record-ui / .timer-text 已移除（录音控制现在内联在标签栏） */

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

/* ── 音频上传UI（已停用，保留样式防止报错） ── */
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

/* ═══════════════════════════════════════════════════
   段落编辑器 (contenteditable)
═══════════════════════════════════════════════════ */
.text-editor-area {
  display: flex;
  flex-direction: column;
  gap: 6px;
  flex: 1;
}

.segment-editor {
  min-height: 80px;
  max-height: 320px;
  overflow-y: auto;
  padding: 12px 14px;
  border-radius: 10px;
  font-size: 15px;
  line-height: 1.75;
  outline: none;
  white-space: pre-wrap;
  word-break: break-word;
  background: rgba(255,255,255,0.07);
  border: 1px solid rgba(255,255,255,0.15);
  transition: border-color 0.2s, background 0.2s;
  cursor: text;
  /* Placeholder via data attribute */
}
.segment-editor:empty:before {
  content: attr(data-placeholder);
  color: rgba(180,180,180,0.6);
  pointer-events: none;
}
.segment-editor:focus {
  border-color: rgba(255,255,255,0.35);
  background: rgba(255,255,255,0.10);
}
.segment-editor.editor-disabled {
  cursor: not-allowed;
  opacity: 0.7;
}

/* 浅色主题覆盖 */
:root:not(.dark) .segment-editor {
  background: rgba(0,0,0,0.04);
  border-color: rgba(0,0,0,0.12);
  color: #333;
}
:root:not(.dark) .segment-editor:focus {
  border-color: rgba(0,0,0,0.3);
  background: rgba(0,0,0,0.06);
}

/* ── ASR 加载条 ── */
.asr-loading-bar {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px 2px;
  font-size: 13px;
  color: rgba(200,200,200,0.85);
}
.asr-loading-text { font-style: italic; }

/* 三点跳动动画 */
.dot-pulse {
  position: relative;
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: currentColor;
  animation: dot-pulse 1.2s infinite ease-in-out;
}
.dot-pulse::before,
.dot-pulse::after {
  content: '';
  position: absolute;
  top: 0;
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: currentColor;
  animation: dot-pulse 1.2s infinite ease-in-out;
}
.dot-pulse::before { left: -10px; animation-delay: -0.3s; }
.dot-pulse::after  { left:  10px; animation-delay:  0.3s; }
@keyframes dot-pulse {
  0%, 80%, 100% { transform: scale(0.6); opacity: 0.4; }
  40%           { transform: scale(1.0); opacity: 1;   }
}

/* ── 按钮加载转圈 ── */
.btn-spinner {
  display: inline-block;
  width: 10px;
  height: 10px;
  border: 2px solid currentColor;
  border-top-color: transparent;
  border-radius: 50%;
  animation: spin 0.7s linear infinite;
  margin-right: 4px;
  vertical-align: middle;
}
@keyframes spin { to { transform: rotate(360deg); } }

/* 查看原文按钮（在 style-tab-bar 右端） */
.original-text-btn {
  margin-left: auto;
  padding: 3px 10px;
  border-radius: 14px;
  font-size: 12px;
  border: 1px solid rgba(180,180,180,0.35);
  background: transparent;
  color: rgba(200,200,200,0.7);
  cursor: pointer;
  transition: background 0.15s;
  flex-shrink: 0;
  align-self: center;
  margin-bottom: 2px;
}
.original-text-btn:hover { background: rgba(255,255,255,0.1); }
:root:not(.dark) .original-text-btn { color: rgba(80,80,80,0.65); border-color: rgba(0,0,0,0.18); }
:root:not(.dark) .original-text-btn:hover { background: rgba(0,0,0,0.06); }

/* ═══════════════════════════════════════════════════
   查看原文 弹层
═══════════════════════════════════════════════════ */
.orig-modal-overlay {
  position: fixed;
  inset: 0;
  z-index: 500;
  background: rgba(0,0,0,0.55);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 20px;
  backdrop-filter: blur(4px);
}
.orig-modal {
  width: 100%;
  max-width: 440px;
  border-radius: 16px;
  padding: 0;
  overflow: hidden;
  box-shadow: 0 16px 48px rgba(0,0,0,0.4);
}
.orig-modal.is-dark {
  background: #1e1e2e;
  color: #e0e0e0;
  border: 1px solid rgba(255,255,255,0.1);
}
.orig-modal.is-light {
  background: #ffffff;
  color: #222;
  border: 1px solid rgba(0,0,0,0.1);
}
.orig-modal-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 16px 20px;
  border-bottom: 1px solid rgba(128,128,128,0.15);
}
.orig-modal-title { font-size: 15px; font-weight: 600; }
.orig-modal-close {
  background: none;
  border: none;
  font-size: 18px;
  cursor: pointer;
  opacity: 0.6;
  transition: opacity 0.15s;
}
.orig-modal-close:hover { opacity: 1; }
.orig-modal-body {
  padding: 16px 20px 20px;
  max-height: 60vh;
  overflow-y: auto;
  font-size: 15px;
  line-height: 1.8;
}
.orig-line {
  margin: 0 0 6px;
  color: inherit;
}
.orig-line:last-child { margin-bottom: 0; }

/* ── 片语集卡片包裹（相对定位，放分享按钮） ── */
.card-wrapper {
  position: relative;
  width: 100%;
}

.card-share-icon-btn {
  position: absolute;
  top: 10px;
  right: 10px;
  width: 32px;
  height: 32px;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  border: none;
  cursor: pointer;
  transition: opacity 0.15s, background 0.15s;
  opacity: 0;
  z-index: 5;
}
.card-wrapper:hover .card-share-icon-btn { opacity: 1; }
.is-dark .card-share-icon-btn { background: rgba(0,0,0,0.5); color: #fff; }
.is-light .card-share-icon-btn { background: rgba(255,255,255,0.8); color: #333; }

.card-delete-icon-btn {
  position: absolute;
  top: 10px;
  right: 48px;
  width: 32px;
  height: 32px;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  border: none;
  cursor: pointer;
  transition: opacity 0.15s, background 0.15s;
  opacity: 0;
  z-index: 5;
}
.card-wrapper:hover .card-delete-icon-btn { opacity: 1; }
.is-dark .card-delete-icon-btn { background: rgba(0,0,0,0.5); color: #ff8080; }
.is-dark .card-delete-icon-btn:hover { background: rgba(180,40,40,0.7); color: #fff; }
.is-light .card-delete-icon-btn { background: rgba(255,255,255,0.8); color: #cc3333; }
.is-light .card-delete-icon-btn:hover { background: rgba(220,50,50,0.15); }

.delete-modal-overlay {
  position: fixed;
  inset: 0;
  background: rgba(0,0,0,0.5);
  display: flex;
  justify-content: center;
  align-items: center;
  z-index: 1000;
  padding: 1rem;
}
.delete-dialog {
  background: #1a1a1a;
  border: 1px solid rgba(255,255,255,0.1);
  border-radius: 16px;
  padding: 2rem;
  max-width: 360px;
  width: 100%;
  box-shadow: 0 10px 40px rgba(0,0,0,0.4);
  color: white;
}
.is-light .delete-dialog {
  background: white;
  border-color: rgba(0,0,0,0.1);
  color: #333;
}
.delete-dialog h3 { font-size: 1.2rem; font-weight: 600; margin-bottom: 0.5rem; }
.delete-dialog p { font-size: 0.9rem; opacity: 0.7; margin-bottom: 1.5rem; }
.delete-dialog-actions { display: flex; gap: 0.75rem; }
.delete-cancel-btn, .delete-confirm-btn {
  flex: 1;
  padding: 0.7rem 1rem;
  border: none;
  border-radius: 8px;
  font-size: 0.95rem;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.2s;
}
.delete-cancel-btn { background: rgba(255,255,255,0.1); color: rgba(255,255,255,0.8); border: 1px solid rgba(255,255,255,0.2); }
.delete-cancel-btn:hover { background: rgba(255,255,255,0.18); color: white; }
.is-light .delete-cancel-btn { background: #f0f0f0; color: #333; border-color: rgba(0,0,0,0.12); }
.is-light .delete-cancel-btn:hover { background: #e0e0e0; }
.delete-confirm-btn { background: rgba(220,50,50,0.8); color: white; }
.delete-confirm-btn:hover:not(:disabled) { background: rgba(220,50,50,1); }
.delete-confirm-btn:disabled { opacity: 0.5; cursor: not-allowed; }

/* ── 分享面板 ── */
.share-panel {
  width: 340px !important;
  gap: 0 !important;
  padding: 0 !important;
  overflow: hidden;
}

.share-panel-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 16px 20px;
  border-bottom: 1px solid rgba(128,128,128,0.12);
}
.share-panel-title { font-size: 15px; font-weight: 700; }
.is-dark .share-panel-title { color: #fff; }
.is-light .share-panel-title { color: #1a1a1a; }

.share-panel-name {
  font-size: 13px;
  opacity: 0.5;
  margin: 0;
  padding: 10px 20px 4px;
}

.share-option-block {
  padding: 12px 20px 16px;
  border-bottom: 1px solid rgba(128,128,128,0.08);
}
.share-option-block:last-child { border-bottom: none; }

.share-option-label {
  font-size: 12px;
  font-weight: 700;
  opacity: 0.6;
  margin-bottom: 8px;
  display: flex;
  align-items: center;
  gap: 6px;
}
.is-dark .share-option-label { color: #fff; }
.is-light .share-option-label { color: #333; }

.share-link-row {
  display: flex;
  gap: 6px;
}
.share-link-input {
  flex: 1;
  padding: 7px 10px;
  border-radius: 8px;
  border: 1px solid;
  font-size: 12px;
  outline: none;
  min-width: 0;
}
.is-dark .share-link-input { background: rgba(255,255,255,0.06); border-color: rgba(255,255,255,0.12); color: #ccc; }
.is-light .share-link-input { background: #f5f5f5; border-color: rgba(0,0,0,0.1); color: #555; }

.share-copy-btn {
  padding: 7px 14px;
  border-radius: 8px;
  font-size: 12px;
  font-weight: 700;
  border: none;
  cursor: pointer;
  white-space: nowrap;
  transition: opacity 0.15s;
}
.is-dark .share-copy-btn { background: white; color: black; }
.is-light .share-copy-btn { background: #111; color: white; }

.share-option-hint {
  font-size: 11px;
  opacity: 0.4;
  margin: 6px 0 0;
}
.is-dark .share-option-hint { color: #fff; }
.is-light .share-option-hint { color: #333; }

.share-option-edit { opacity: 0.6; }

.coming-soon-badge {
  font-size: 10px;
  font-weight: 600;
  padding: 2px 6px;
  border-radius: 6px;
  background: rgba(128,128,128,0.15);
  opacity: 0.8;
}
</style>