<script setup lang="ts">
import { ref, computed, onMounted, nextTick } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import { useThemeStore } from '@/stores/theme'
import { useLangStore } from '@/stores/lang'
import { useAuthStore } from '@/stores/auth'
import AuthControl from '@/components/auth/AuthControl.vue'
import { VIDEO_API_BASE, API_BASE } from '@/constants/api'

const router = useRouter()
const route = useRoute()
const themeStore = useThemeStore()
const langStore = useLangStore()
const authStore = useAuthStore()
const authControlRef = ref<InstanceType<typeof AuthControl> | null>(null)
const t = (key: Parameters<typeof langStore.t>[0]) => langStore.t(key)
const tf = (key: Parameters<typeof langStore.tf>[0], ...args: (string | number)[]) => langStore.tf(key, ...args)

// 未登录拦截：碰一碰进入后第一时间弹出登陆面板，登陆完毕仍停在本页，
// query 参数（uid/preset）与 localStorage 的 pianyu_active_preset 都保持不变。
// 仅在 NFC / preset 绑定流程中强制登陆；非绑定流程（无 activePresetId）放行。
const requireLoginOrOpenPanel = (): boolean => {
  if (!activePresetId.value) return true
  if (authStore.isLoggedIn) return true
  try { localStorage.setItem('pianyu_active_preset', activePresetId.value) } catch { /* silent */ }
  nextTick(() => authControlRef.value?.openPanel?.())
  return false
}

// ── NFC UID 绑定模式 ──
const UID_RE = /^04[0-9A-Fa-f]{12}$/i
const nfcUid = computed(() => {
  const uid = (route.query.uid as string || '').trim().toUpperCase()
  return UID_RE.test(uid) ? uid : ''
})
// 普通短码预置链接（/p/<id>），通过 ?preset=<id> 进入；与 NFC UID 共用本卡片页
const presetIdQuery = computed(() => (route.query.preset as string || '').trim())
// 当前激活的绑定目标：UID 优先，其次普通短码 preset
const activePresetId = computed(() => nfcUid.value || presetIdQuery.value)

const isWeChat = /MicroMessenger/i.test(navigator.userAgent)

// ── 合集：导航到主创作流 ──
const goToCollection = () => {
  if (!requireLoginOrOpenPanel()) return
  // 携带当前激活的 preset，UploadView 会把它写到 localStorage，PlayView 保存后绑定
  if (activePresetId.value) {
    router.push({ path: '/', query: { preset: activePresetId.value, action: 'upload' } })
  } else {
    router.push({ path: '/', query: { action: 'upload' } })
  }
}

// ════════════════════════════════════
//  上传逻辑（视频 / 音频 / 文件直链）
// ════════════════════════════════════

type NfcMode = 'video' | 'audio' | 'file'

const activeMode = ref<NfcMode>('video')
const fileInput = ref<HTMLInputElement | null>(null)

type UploadState = 'idle' | 'uploading' | 'transcoding' | 'done' | 'error'
const uploadState = ref<UploadState>('idle')
const uploadProgress = ref<number | null>(null)
const errorMsg = ref('')

const resultUrl = ref('')
const resultNfcUrl = ref('')
const thumbnailUrl = ref('')
const compressionInfo = ref('')
const copied = ref(false)
const bindSucceeded = ref(false)

const isBusy = computed(() => uploadState.value === 'uploading' || uploadState.value === 'transcoding')
const showSheet = computed(() => uploadState.value !== 'idle')

const VIDEO_MAX_BYTES = 500 * 1024 * 1024
const AUDIO_MAX_BYTES = 50 * 1024 * 1024
const FILE_MAX_BYTES = 200 * 1024 * 1024

const acceptForMode = computed(() => {
  if (activeMode.value === 'audio') return 'audio/*'
  if (activeMode.value === 'file') return '*/*'
  return 'video/*'
})
const maxBytesForMode = computed(() => {
  if (activeMode.value === 'audio') return AUDIO_MAX_BYTES
  if (activeMode.value === 'file') return FILE_MAX_BYTES
  return VIDEO_MAX_BYTES
})
const modeLabel = computed(() => {
  if (activeMode.value === 'audio') return t('nfc_type_audio')
  if (activeMode.value === 'file') return t('nfc_type_file')
  return t('nfc_type_video')
})

// 点击卡片 → 设置模式 → 直接触发文件选择
// 注：必须在 nextTick 后设置 accept 属性，否则 Vue 的响应式 DOM 更新可能在
// click() 调用前未完成，导致浏览器用上一次的 accept 值打开文件选择器
const triggerUpload = (mode: NfcMode) => {
  if (isBusy.value) return
  if (!requireLoginOrOpenPanel()) return
  activeMode.value = mode
  errorMsg.value = ''
  resultUrl.value = ''; resultNfcUrl.value = ''; thumbnailUrl.value = ''
  compressionInfo.value = ''; copied.value = false
  nextTick(() => {
    if (fileInput.value) {
      // 直接命令式地设置 accept，保证浏览器使用最新值
      fileInput.value.accept = mode === 'audio' ? 'audio/*' : mode === 'file' ? '*/*' : 'video/*'
      fileInput.value.click()
    }
  })
}

const handleFileSelect = async (e: Event) => {
  const input = e.target as HTMLInputElement
  const file = input.files?.[0]
  if (!file) return
  input.value = ''

  // 二次校验文件类型（防止浏览器忽略 accept 属性选了错误类型）
  if (activeMode.value === 'video' && !file.type.startsWith('video/')) {
    uploadState.value = 'error'; errorMsg.value = t('nfc_err_video_type'); return
  }
  if (activeMode.value === 'audio' && !file.type.startsWith('audio/')) {
    uploadState.value = 'error'; errorMsg.value = t('nfc_err_audio_type'); return
  }
  if (file.size > maxBytesForMode.value) {
    uploadState.value = 'error'
    errorMsg.value = tf('nfc_err_too_large', Math.round(maxBytesForMode.value / 1024 / 1024))
    return
  }

  if (activeMode.value === 'video') await uploadVideo(file)
  else if (activeMode.value === 'audio') await uploadAudio(file)
  else await uploadFile(file)
}

// 包装页 URL
const buildNfcUrl = (type: 'audio' | 'file', rawUrl: string, fileName: string, duration?: number) => {
  const base = window.location.origin
  if (type === 'audio') {
    return `${base}/nfc-audio?url=${encodeURIComponent(rawUrl)}&title=${encodeURIComponent(fileName)}&duration=${Math.round(duration || 0)}`
  }
  return `${base}/nfc-dl?url=${encodeURIComponent(rawUrl)}&name=${encodeURIComponent(fileName)}`
}

// ── 视频上传 ──
const uploadVideo = async (file: File) => {
  uploadState.value = 'uploading'; uploadProgress.value = 0
  try {
    const form = new FormData(); form.append('video', file)
    const { text } = await xhrUpload(`${VIDEO_API_BASE}/upload-video`, form, 'video')
    uploadProgress.value = null
    const j = JSON.parse(text)
    if (j.status !== 'success' || !j.data?.job_id) {
      uploadState.value = 'error'; errorMsg.value = j.message || t('nfc_err_video_upload'); return
    }

    uploadState.value = 'transcoding'
    const jobId: string = j.data.job_id
    const origSizeMb = file.size / (1024 * 1024)
    let consecutiveErrors = 0

    for (let attempt = 0; attempt < 200; attempt++) {
      await new Promise((r) => setTimeout(r, 3000))
      try {
        const controller = new AbortController()
        const tid = setTimeout(() => controller.abort(), 10000)
        const sr = await fetch(`${VIDEO_API_BASE}/video-status/${jobId}`, { signal: controller.signal })
        clearTimeout(tid)
        const sj = await sr.json()
        consecutiveErrors = 0
        if (sj.data?.status === 'done') {
          resultUrl.value = sj.data.video_url; thumbnailUrl.value = sj.data.thumbnail_url || ''
          if (sj.data.original_size_mb && sj.data.output_size_mb) {
            const ratio = (sj.data.original_size_mb / sj.data.output_size_mb).toFixed(1)
            compressionInfo.value = `${sj.data.original_size_mb}MB → ${sj.data.output_size_mb}MB (${ratio}${t('nfc_x_compressed')}) ${sj.data.resolution || ''} ${sj.data.bitrate_kbps ? sj.data.bitrate_kbps + 'kbps' : ''}`
          } else {
            compressionInfo.value = `${origSizeMb.toFixed(1)}MB ${t('nfc_transcoded_done')}`
          }
          uploadState.value = 'done'
          addToHistory({
            url: sj.data.video_url, title: file.name,
            created_at: new Date().toISOString(),
            size_mb: sj.data.output_size_mb || origSizeMb,
            duration: sj.data.duration || null,
            thumbnail: sj.data.thumbnail_url || undefined, type: 'video',
          })
          break
        } else if (sj.data?.status === 'error') {
          uploadState.value = 'error'; errorMsg.value = sj.data.message || t('nfc_err_transcode'); break
        }
      } catch {
        consecutiveErrors++
        if (consecutiveErrors >= 5) { uploadState.value = 'error'; errorMsg.value = t('nfc_err_server'); break }
      }
    }
    if (uploadState.value === 'transcoding') {
      uploadState.value = 'error'; errorMsg.value = t('nfc_err_transcode_timeout')
    }
  } catch (err: unknown) {
    uploadState.value = 'error'; errorMsg.value = err instanceof Error ? err.message : t('nfc_err_upload')
  } finally {
    uploadProgress.value = null
    if (uploadState.value === 'uploading') uploadState.value = 'error'
  }
}

// ── 音频上传 ──
const uploadAudio = async (file: File) => {
  uploadState.value = 'uploading'; uploadProgress.value = 0
  try {
    const form = new FormData(); form.append('audio', file)
    const { text } = await xhrUpload(`${VIDEO_API_BASE}/upload-nfc-audio`, form, 'audio')
    uploadProgress.value = null
    const j = JSON.parse(text)
    if (j.status !== 'success' || !j.data?.audio_url) {
      uploadState.value = 'error'; errorMsg.value = j.message || t('nfc_err_audio_upload'); return
    }
    resultUrl.value = j.data.audio_url
    resultNfcUrl.value = buildNfcUrl('audio', j.data.audio_url, file.name, j.data.duration)
    compressionInfo.value = `${j.data.size_mb}MB${j.data.duration ? ` · ${Math.round(j.data.duration)}s` : ''}`
    uploadState.value = 'done'
    addToHistory({
      url: j.data.audio_url, nfc_url: resultNfcUrl.value,
      title: file.name, created_at: new Date().toISOString(),
      size_mb: j.data.size_mb || file.size / (1024 * 1024),
      duration: j.data.duration || null, type: 'audio',
    })
  } catch (err: unknown) {
    uploadState.value = 'error'; errorMsg.value = err instanceof Error ? err.message : t('nfc_err_upload')
  } finally {
    uploadProgress.value = null
    if (uploadState.value === 'uploading') uploadState.value = 'error'
  }
}

// ── 文件上传 ──
const uploadFile = async (file: File) => {
  uploadState.value = 'uploading'; uploadProgress.value = 0
  try {
    const form = new FormData(); form.append('file', file)
    const { text } = await xhrUpload(`${VIDEO_API_BASE}/upload-nfc-file`, form, 'file')
    uploadProgress.value = null
    const j = JSON.parse(text)
    if (j.status !== 'success' || !j.data?.file_url) {
      uploadState.value = 'error'; errorMsg.value = j.message || t('nfc_err_file_upload'); return
    }
    resultUrl.value = j.data.file_url
    resultNfcUrl.value = buildNfcUrl('file', j.data.file_url, file.name)
    compressionInfo.value = `${j.data.size_mb}MB`
    uploadState.value = 'done'
    addToHistory({
      url: j.data.file_url, nfc_url: resultNfcUrl.value,
      title: file.name, created_at: new Date().toISOString(),
      size_mb: j.data.size_mb || file.size / (1024 * 1024),
      duration: null, type: 'file',
    })
  } catch (err: unknown) {
    uploadState.value = 'error'; errorMsg.value = err instanceof Error ? err.message : t('nfc_err_upload')
  } finally {
    uploadProgress.value = null
    if (uploadState.value === 'uploading') uploadState.value = 'error'
  }
}

// ── XHR 上传带进度 ──
const UPLOAD_TIMEOUT: Record<NfcMode, number> = { video: 600000, audio: 180000, file: 300000 }
const xhrUpload = (url: string, form: FormData, mode: NfcMode) =>
  new Promise<{ status: number; text: string }>((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    xhr.timeout = UPLOAD_TIMEOUT[mode]
    xhr.upload.addEventListener('progress', (e) => {
      if (e.lengthComputable) uploadProgress.value = Math.round((e.loaded / e.total) * 100)
    })
    xhr.addEventListener('load', () => resolve({ status: xhr.status, text: xhr.responseText }))
    xhr.addEventListener('error', () => reject(new Error(t('nfc_err_network'))))
    xhr.addEventListener('timeout', () => reject(new Error(t('nfc_err_timeout'))))
    xhr.open('POST', url); xhr.send(form)
  })

// ── 历史持久化 ──
interface NfcRecord {
  url: string; nfc_url?: string; title: string; created_at: string
  size_mb: number; duration: number | null; thumbnail?: string; type?: NfcMode
}
const STORAGE_KEY = 'pianyu_nfc_videos'
const loadHistoryList = (): NfcRecord[] => {
  try { return JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]') } catch { return [] }
}
const saveHistoryList = (list: NfcRecord[]) => {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(list)) } catch {}
}
const prefixForType = (mode: string) =>
  mode === 'audio' ? 'NFC音频' : mode === 'file' ? 'NFC文件' : 'NFC视频'

const saveToServer = async (record: NfcRecord) => {
  try {
    const token = localStorage.getItem('auth_token'); if (!token) return
    const prefix = prefixForType(record.type || 'video')
    const mediaType = record.type === 'audio' ? 'audio' : record.type === 'file' ? 'file' : 'video'
    const reportData = {
      report_title: `${prefix}: ${record.title}`,
      total_duration: record.duration || 0,
      episodes: [{
        episode_id: 0, round_index: 0, template_id: `nfc_${mediaType}`,
        audio_url: mediaType === 'audio' ? record.url : '',
        audio_start_time: 0, audio_duration: record.duration || 0,
        images: mediaType !== 'audio' ? [{ media_type: mediaType, image_url: record.url, thumbnail_url: record.thumbnail || '' }] : [],
        image_transition: { type: 'static' as const, interval: 0 },
        copywriting: { h1: prefix, h2: record.title, body: `大小: ${record.size_mb.toFixed(1)}MB${record.duration ? ` · 时长: ${Math.round(record.duration)}s` : ''}` }
      }], report_style: '独白' as const
    }
    await fetch(`${API_BASE}/save-share`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
      body: JSON.stringify({ session_id: `nfc_${Date.now()}`, report: reportData, cover_thumbnail: record.thumbnail || '', nfc_fullscreen: true, group_id: '__nfc__' })
    })
  } catch { /* silent */ }
}

const addToHistory = async (record: NfcRecord) => {
  const list = loadHistoryList()
  list.unshift(record); if (list.length > 20) list.pop()
  saveHistoryList(list); saveToServer(record)

  const pendingPreset = localStorage.getItem('pianyu_active_preset')
  if (pendingPreset && record.url) {
    const nfcMediaType = record.type || 'video'
    const bindUrl = record.nfc_url || record.url
    try {
      const bindRes = await fetch(`${API_BASE}/preset/${pendingPreset}/bind`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ bound_type: 'nfc', bound_url: bindUrl, nfc_media_type: nfcMediaType })
      })
      const bindJson = await bindRes.json()
      if (bindJson.status === 'success') {
        localStorage.removeItem('pianyu_active_preset')
        if (activePresetId.value) {
          bindSucceeded.value = true
          setTimeout(() => {
            // NFC UID 走 /share/?uid= 入口；普通短码 preset 走 /p/<id>，由各自落地页做多态跳转
            if (nfcUid.value) {
              router.replace({ name: 'nfcUidLanding', query: { uid: nfcUid.value } })
            } else {
              router.replace({ name: 'preset', params: { presetId: presetIdQuery.value } })
            }
          }, 1500)
        }
      }
    } catch (e) { console.warn('preset bind 失败', e) }
  }
}

// ── 复制链接 ──
const copyUrl = async (url: string) => {
  try { await navigator.clipboard.writeText(url) } catch {
    const el = document.createElement('input'); el.value = url
    document.body.appendChild(el); el.select(); document.execCommand('copy'); document.body.removeChild(el)
  }
  copied.value = true; setTimeout(() => { copied.value = false }, 2000)
}

const dismissSheet = () => {
  if (isBusy.value) return
  uploadState.value = 'idle'
}

// ── 修改 NFC 匣子 ──
const showRebindPanel = ref(false)
const rebindInputUrl = ref(''); const rebindLoading = ref(false); const rebindError = ref('')
const extractUidFromUrl = (url: string): string => {
  const m = url.match(/[?&]uid[=]?(04[0-9A-Fa-f]{12})/i)
  return m?.[1]?.toUpperCase() ?? ''
}
const doRebind = async () => {
  const uid = extractUidFromUrl(rebindInputUrl.value.trim())
  if (!uid) { rebindError.value = 'URL 无效，请粘贴碰一碰打开的完整链接'; return }
  rebindLoading.value = true; rebindError.value = ''
  try {
    const res = await fetch(`${API_BASE}/nfc/${uid}/reset`, { method: 'POST' })
    const j = await res.json()
    if (j.status !== 'success') { rebindError.value = j.message || '重置失败，请重试'; return }
    localStorage.setItem('pianyu_active_preset', uid)
    router.push({ name: 'nfcVideo', query: { uid } })
  } catch { rebindError.value = '网络错误，请检查连接后重试' }
  finally { rebindLoading.value = false }
}

onMounted(async () => {
  if (!activePresetId.value) return
  try {
    // NFC UID 用 /api/nfc/<uid>（首次自动建空壳），普通短码 preset 用 /api/preset/<id>
    const url = nfcUid.value
      ? `${API_BASE}/nfc/${nfcUid.value}`
      : `${API_BASE}/preset/${presetIdQuery.value}`
    const res = await fetch(url)
    const json = await res.json()
    if (json.data?.status === 'filled') {
      // 已绑定 → 弹回各自的多态落地页做正确跳转，避免在卡片页重复绑定
      if (nfcUid.value) {
        router.replace({ name: 'nfcUidLanding', query: { uid: nfcUid.value } })
      } else {
        router.replace({ name: 'preset', params: { presetId: presetIdQuery.value } })
      }
      return
    }
  } catch { /* continue */ }
  localStorage.setItem('pianyu_active_preset', activePresetId.value)

  // 碰一碰进入空壳卡片：未登录立刻弹登陆面板。
  // 登陆完成后用户仍在本页（路由 query 未变），可直接点击模式卡片继续绑定。
  if (!authStore.isLoggedIn) {
    nextTick(() => authControlRef.value?.openPanel?.())
  }
})
</script>

<template>
  <div class="nfc-landing" :class="themeStore.isDark ? 'is-dark' : 'is-light'">

    <!-- 微信提示 -->
    <div v-if="isWeChat" class="nfc-wechat-block">
      <div class="nfc-wechat-icon">&#x1F6AB;</div>
      <h2>{{ t('nfc_wechat_open') }}</h2>
      <p>{{ t('nfc_wechat_unsupported') }}</p>
      <p class="nfc-wechat-hint">{{ t('nfc_wechat_instruction') }}</p>
    </div>

    <!-- 绑定成功覆盖 -->
    <div v-else-if="bindSucceeded" class="nfc-bind-success">
      <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="#6B9B6A" stroke-width="2">
        <circle cx="12" cy="12" r="10"/><polyline points="9 12 11 14 15 10"/>
      </svg>
      <p>绑定成功！</p>
      <span>正在跳转到内容...</span>
    </div>

    <template v-else>
      <!-- Header -->
      <header class="nfc-header">
        <button class="nfc-back-btn" @click="router.push('/')">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
            <polyline points="15 18 9 12 15 6"/>
          </svg>
        </button>
        <h1 class="nfc-title">NFC</h1>
        <button v-if="!activePresetId" class="nfc-history-btn" @click="router.push({ name: 'nfcHistory' })" title="上传记录">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M12 8v4l3 3"/><circle cx="12" cy="12" r="10"/>
          </svg>
        </button>
        <AuthControl v-else ref="authControlRef" class="nfc-auth-slot" />
      </header>

      <!-- 绑定提示条：UID 镜像 / 普通短码 preset 共用 -->
      <div v-if="activePresetId" class="nfc-uid-banner">
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="2" y="7" width="20" height="14" rx="2"/><path d="M16 7V5a2 2 0 0 0-4 0v2"/></svg>
        正在为 NFC 卡片绑定内容
      </div>

      <main class="nfc-main">
        <!-- 所有模式卡片 -->
        <div class="nfc-mode-cards">
          <!-- 图文 -->
          <button class="nfc-mode-card" @click="goToCollection">
            <div class="nfc-card-icon-wrap">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">
                <rect x="3" y="3" width="18" height="18" rx="2" ry="2"/>
                <circle cx="8.5" cy="8.5" r="1.5"/>
                <polyline points="21 15 16 10 5 21"/>
              </svg>
            </div>
            <div class="nfc-card-body">
              <div class="nfc-card-name">{{ t('nfc_collection_name') }}</div>
              <div class="nfc-card-desc">{{ t('nfc_collection_desc') }}</div>
            </div>
            <svg class="nfc-card-chevron" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <polyline points="9 18 15 12 9 6"/>
            </svg>
          </button>
          <!-- 视频 -->
          <button class="nfc-mode-card" :class="{ active: activeMode === 'video' && showSheet }" @click="triggerUpload('video')">
            <div class="nfc-card-icon-wrap">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">
                <polygon points="5 3 19 12 5 21 5 3"/>
              </svg>
            </div>
            <div class="nfc-card-body">
              <div class="nfc-card-name">{{ t('nfc_type_video') }}</div>
              <div class="nfc-card-desc">{{ t('nfc_card_video_desc') }}</div>
            </div>
            <svg class="nfc-card-chevron" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <polyline points="9 18 15 12 9 6"/>
            </svg>
          </button>

          <!-- 音频 -->
          <button class="nfc-mode-card" :class="{ active: activeMode === 'audio' && showSheet }" @click="triggerUpload('audio')">
            <div class="nfc-card-icon-wrap">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">
                <path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z"/>
                <path d="M19 10v2a7 7 0 0 1-14 0v-2"/>
                <line x1="12" y1="19" x2="12" y2="23"/><line x1="8" y1="23" x2="16" y2="23"/>
              </svg>
            </div>
            <div class="nfc-card-body">
              <div class="nfc-card-name">{{ t('nfc_type_audio') }}</div>
              <div class="nfc-card-desc">{{ t('nfc_card_audio_desc') }}</div>
            </div>
            <svg class="nfc-card-chevron" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <polyline points="9 18 15 12 9 6"/>
            </svg>
          </button>

          <!-- 文件 -->
          <button class="nfc-mode-card" :class="{ active: activeMode === 'file' && showSheet }" @click="triggerUpload('file')">
            <div class="nfc-card-icon-wrap">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">
                <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/>
                <polyline points="14 2 14 8 20 8"/>
                <line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/>
              </svg>
            </div>
            <div class="nfc-card-body">
              <div class="nfc-card-name">{{ t('nfc_type_file') }}</div>
              <div class="nfc-card-desc">{{ t('nfc_card_file_desc') }}</div>
            </div>
            <svg class="nfc-card-chevron" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <polyline points="9 18 15 12 9 6"/>
            </svg>
          </button>
        </div>

        <!-- 修改 NFC 匣子（仅在没有 active preset / 不在绑定流程中时显示，防止套娃） -->
        <section v-if="!activePresetId" class="nfc-rebind-section">
          <button class="nfc-rebind-toggle" @click="showRebindPanel = !showRebindPanel">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
            修改 NFC 匣子内容
            <svg class="nfc-rebind-arrow" :class="{ open: showRebindPanel }" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"/></svg>
          </button>
          <div v-if="showRebindPanel" class="nfc-rebind-panel">
            <p class="nfc-rebind-hint">粘贴碰一碰打开的链接，将为该 NFC 卡片更换绑定内容</p>
            <input v-model="rebindInputUrl" class="nfc-rebind-input" type="text" placeholder="https://pian-yu.com/share/?uid=04..." @keydown.enter="doRebind" />
            <div v-if="rebindError" class="nfc-rebind-error">{{ rebindError }}</div>
            <button class="nfc-rebind-btn" :disabled="rebindLoading || !rebindInputUrl.trim()" @click="doRebind">
              {{ rebindLoading ? '处理中...' : '确认更换' }}
            </button>
          </div>
        </section>
      </main>

      <!-- 隐藏文件选择器 -->
      <input ref="fileInput" type="file" :accept="acceptForMode" style="display:none" @change="handleFileSelect" />

      <!-- 上传底部面板遮罩 -->
      <div v-if="showSheet" class="nfc-sheet-backdrop" @click="dismissSheet"></div>

      <!-- 上传底部面板 -->
      <div v-if="showSheet" class="nfc-sheet">
        <div class="nfc-sheet-handle"></div>

        <!-- 面板 header -->
        <div class="nfc-sheet-header">
          <span class="nfc-sheet-title">{{ modeLabel }}</span>
          <button v-if="!isBusy" class="nfc-sheet-close" @click="dismissSheet">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
            </svg>
          </button>
        </div>

        <!-- 上传中 -->
        <template v-if="uploadState === 'uploading'">
          <div class="nfc-sheet-loading">
            <div class="nfc-spinner-lg"></div>
            <template v-if="uploadProgress !== null">
              <p class="nfc-sheet-loading-text">{{ tf('nfc_progress_uploading', uploadProgress) }}</p>
              <div class="nfc-progress-track">
                <div class="nfc-progress-fill" :style="{ width: uploadProgress + '%' }"></div>
              </div>
            </template>
            <p v-else class="nfc-sheet-loading-text">正在处理...</p>
          </div>
        </template>

        <!-- 转码中 -->
        <template v-else-if="uploadState === 'transcoding'">
          <div class="nfc-sheet-loading">
            <div class="nfc-spinner-lg"></div>
            <p class="nfc-sheet-loading-text">{{ t('nfc_transcoding_hint') }}</p>
          </div>
        </template>

        <!-- 完成 -->
        <template v-else-if="uploadState === 'done'">
          <div class="nfc-sheet-done">
            <div class="nfc-done-badge">
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="20 6 9 17 4 12"/></svg>
              {{ t('nfc_upload_done') }}
            </div>

            <video
              v-if="activeMode === 'video'"
              :src="resultUrl" :poster="thumbnailUrl || undefined"
              controls autoplay playsinline class="nfc-preview-video"
            ></video>
            <audio
              v-else-if="activeMode === 'audio'"
              :src="resultUrl" controls autoplay class="nfc-preview-audio"
            ></audio>
            <div v-else class="nfc-file-card">
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
                <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/>
                <polyline points="14 2 14 8 20 8"/>
              </svg>
              <span>{{ t('nfc_file_uploaded') }}</span>
            </div>

            <div v-if="compressionInfo" class="nfc-compression">{{ compressionInfo }}</div>

            <div class="nfc-url-row">
              <input :value="resultNfcUrl || resultUrl" readonly class="nfc-url-input" />
              <button class="nfc-copy-btn" @click="copyUrl(resultNfcUrl || resultUrl)">
                {{ copied ? t('nfc_copied') : t('nfc_copy_link') }}
              </button>
            </div>

            <p class="nfc-hint">
              <template v-if="activeMode === 'video'">{{ t('nfc_hint_video') }}</template>
              <template v-else-if="activeMode === 'audio'">{{ t('nfc_hint_audio') }}</template>
              <template v-else>{{ t('nfc_hint_file') }}</template>
            </p>

            <div class="nfc-done-actions">
              <button class="nfc-action-secondary" @click="dismissSheet">{{ t('nfc_btn_upload_again') }}</button>
              <button class="nfc-action-primary" @click="router.push({ name: 'nfcHistory' })">{{ t('nfc_btn_view_history') }}</button>
            </div>
          </div>
        </template>

        <!-- 错误 -->
        <template v-else-if="uploadState === 'error'">
          <div class="nfc-sheet-error">
            <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>
            <p>{{ errorMsg }}</p>
            <button class="nfc-retry-btn" @click="triggerUpload(activeMode)">重新选择</button>
          </div>
        </template>
      </div>
    </template>
  </div>
</template>

<style scoped>
/* ── 页面 ── */
.nfc-landing {
  min-height: 100dvh;
  padding: 0 1rem 3rem;
  font-family: "Source Han Sans CN", "Noto Sans CJK SC", "Microsoft YaHei", -apple-system, sans-serif;
}
.is-light.nfc-landing { background: #F0E9DF; color: #2C2218; }
.is-dark.nfc-landing  { background: #1C1410; color: #F7F3EE; }

/* ── Header ── */
.nfc-header {
  display: flex; align-items: center; gap: 0.5rem;
  padding: 1rem 0 0.75rem;
}
.nfc-back-btn, .nfc-history-btn {
  width: 36px; height: 36px; border-radius: 50%;
  border: none; background: none; cursor: pointer;
  display: flex; align-items: center; justify-content: center;
  flex-shrink: 0; transition: background 0.15s;
}
.is-light .nfc-back-btn, .is-light .nfc-history-btn { color: #3D2E1F; }
.is-light .nfc-back-btn:hover, .is-light .nfc-history-btn:hover { background: rgba(61,46,31,0.08); }
.is-dark .nfc-back-btn, .is-dark .nfc-history-btn  { color: #C4A882; }
.is-dark .nfc-back-btn:hover, .is-dark .nfc-history-btn:hover  { background: rgba(196,168,130,0.12); }
.nfc-title { flex: 1; font-size: 1.3rem; font-weight: 700; margin: 0; }
.is-light .nfc-title { color: #2C2218; }
.is-dark .nfc-title  { color: #F7F3EE; }
.nfc-header-spacer { width: 36px; flex-shrink: 0; }

/* ── UID banner ── */
.nfc-uid-banner {
  display: flex; align-items: center; gap: 0.45rem;
  font-size: 0.8rem; font-weight: 600;
  padding: 0.45rem 0.85rem; border-radius: 10px;
  margin-bottom: 1rem; max-width: 460px; margin-left: auto; margin-right: auto;
}
.is-light .nfc-uid-banner { background: rgba(61,46,31,0.08); color: #5C4033; }
.is-dark .nfc-uid-banner  { background: rgba(196,168,130,0.12); color: #C4A882; }

/* ── Main ── */
.nfc-main { max-width: 460px; margin: 0 auto; }

/* ── 模式卡片列表 ── */
.nfc-mode-cards { display: flex; flex-direction: column; gap: 0.65rem; }

.nfc-mode-card {
  width: 100%; display: flex; align-items: center; gap: 0.9rem;
  padding: 1rem; border-radius: 14px; border: 1px solid;
  background: none; cursor: pointer; text-align: left;
  transition: transform 0.12s, box-shadow 0.12s, border-color 0.12s;
}
.nfc-mode-card:active { transform: scale(0.985); }

.is-light .nfc-mode-card {
  background: #FFFFFF; border-color: rgba(61,46,31,0.08);
  box-shadow: 0 2px 8px rgba(61,46,31,0.05);
}
.is-light .nfc-mode-card:hover { box-shadow: 0 4px 14px rgba(61,46,31,0.09); }
.is-light .nfc-mode-card.active { border-color: rgba(61,46,31,0.3); background: #FAF6F1; }
.is-dark .nfc-mode-card {
  background: rgba(255,255,255,0.05); border-color: rgba(255,255,255,0.08);
}
.is-dark .nfc-mode-card:hover  { background: rgba(255,255,255,0.08); }
.is-dark .nfc-mode-card.active { border-color: rgba(196,168,130,0.35); background: rgba(196,168,130,0.07); }

.nfc-card-icon-wrap {
  width: 44px; height: 44px; border-radius: 50%;
  display: flex; align-items: center; justify-content: center; flex-shrink: 0;
}
.is-light .nfc-card-icon-wrap { background: #EDE4D8; color: #6B4E37; }
.is-dark .nfc-card-icon-wrap  { background: rgba(255,255,255,0.08); color: rgba(247,243,238,0.65); }

.nfc-card-body { flex: 1; min-width: 0; }
.nfc-card-name { font-size: 0.95rem; font-weight: 700; margin-bottom: 0.2rem; }
.is-light .nfc-card-name { color: #2C2218; }
.is-dark .nfc-card-name  { color: #F7F3EE; }
.nfc-card-desc { font-size: 0.78rem; line-height: 1.45; }
.is-light .nfc-card-desc { color: #7A6B5D; }
.is-dark .nfc-card-desc  { color: rgba(247,243,238,0.45); }

.nfc-card-chevron { flex-shrink: 0; opacity: 0.3; }
.is-light .nfc-card-chevron { color: #3D2E1F; }
.is-dark .nfc-card-chevron  { color: #F7F3EE; }

/* ── 修改 NFC 匣子 ── */
.nfc-rebind-section {
  margin-top: 2.25rem; padding-top: 1.5rem; border-top: 1px solid;
}
.is-light .nfc-rebind-section { border-color: rgba(61,46,31,0.08); }
.is-dark .nfc-rebind-section  { border-color: rgba(255,255,255,0.07); }
.nfc-rebind-toggle {
  display: flex; align-items: center; gap: 0.4rem;
  background: none; border: none; cursor: pointer; font-size: 0.82rem; font-weight: 500; padding: 0;
}
.is-light .nfc-rebind-toggle { color: rgba(44,34,24,0.4); }
.is-light .nfc-rebind-toggle:hover { color: rgba(44,34,24,0.65); }
.is-dark .nfc-rebind-toggle  { color: rgba(247,243,238,0.38); }
.is-dark .nfc-rebind-toggle:hover  { color: rgba(247,243,238,0.65); }
.nfc-rebind-arrow { margin-left: auto; transition: transform 0.2s; }
.nfc-rebind-arrow.open { transform: rotate(180deg); }
.nfc-rebind-panel { margin-top: 0.9rem; display: flex; flex-direction: column; gap: 0.6rem; }
.nfc-rebind-hint { font-size: 0.79rem; line-height: 1.45; margin: 0; }
.is-light .nfc-rebind-hint { color: rgba(44,34,24,0.45); }
.is-dark .nfc-rebind-hint  { color: rgba(247,243,238,0.4); }
.nfc-rebind-input {
  width: 100%; padding: 0.6rem 0.75rem; border-radius: 10px; border: 1px solid;
  font-size: 0.82rem; font-family: monospace; outline: none; box-sizing: border-box;
}
.is-light .nfc-rebind-input { background: #FDFBF8; border-color: rgba(61,46,31,0.15); color: #2C2218; }
.is-dark .nfc-rebind-input  { background: rgba(255,255,255,0.05); border-color: rgba(255,255,255,0.12); color: #F7F3EE; }
.nfc-rebind-error { font-size: 0.8rem; color: #B5432A; }
.nfc-rebind-btn {
  align-self: flex-start; padding: 0.48rem 1.1rem; border: none; border-radius: 9px;
  font-size: 0.82rem; font-weight: 600; cursor: pointer; transition: opacity 0.15s;
}
.is-light .nfc-rebind-btn { background: #3D2E1F; color: #F7F3EE; }
.is-dark .nfc-rebind-btn  { background: #C4A882; color: #1C1410; }
.nfc-rebind-btn:disabled { opacity: 0.4; cursor: not-allowed; }

/* ══ 底部上传面板 ══ */
.nfc-sheet-backdrop {
  position: fixed; inset: 0;
  background: rgba(0,0,0,0.38);
  z-index: 40;
  animation: fade-in 0.2s ease;
}
@keyframes fade-in { from { opacity: 0 } to { opacity: 1 } }

.nfc-sheet {
  position: fixed; bottom: 0; left: 0; right: 0;
  border-radius: 20px 20px 0 0;
  max-height: 80vh; overflow-y: auto;
  z-index: 41; padding: 0 1.25rem 2.5rem;
  animation: slide-up 0.28s cubic-bezier(0.25, 0.46, 0.45, 0.94);
}
.is-light .nfc-sheet { background: #FDFBF8; }
.is-dark .nfc-sheet  { background: #261E18; }
@keyframes slide-up { from { transform: translateY(100%) } to { transform: translateY(0) } }

.nfc-sheet-handle {
  width: 36px; height: 4px; border-radius: 2px;
  margin: 0.75rem auto 1.25rem; flex-shrink: 0;
}
.is-light .nfc-sheet-handle { background: rgba(61,46,31,0.15); }
.is-dark .nfc-sheet-handle  { background: rgba(255,255,255,0.15); }

.nfc-sheet-header {
  display: flex; align-items: center; justify-content: space-between;
  margin-bottom: 1.25rem;
}
.nfc-sheet-title { font-size: 1.05rem; font-weight: 700; }
.is-light .nfc-sheet-title { color: #2C2218; }
.is-dark .nfc-sheet-title  { color: #F7F3EE; }

.nfc-sheet-close {
  width: 32px; height: 32px; border-radius: 50%; border: none; background: none;
  cursor: pointer; display: flex; align-items: center; justify-content: center;
  transition: background 0.15s;
}
.is-light .nfc-sheet-close { color: rgba(44,34,24,0.5); }
.is-light .nfc-sheet-close:hover { background: rgba(61,46,31,0.08); color: #2C2218; }
.is-dark .nfc-sheet-close  { color: rgba(247,243,238,0.45); }
.is-dark .nfc-sheet-close:hover  { background: rgba(255,255,255,0.08); color: #F7F3EE; }

/* ── loading ── */
.nfc-sheet-loading {
  display: flex; flex-direction: column; align-items: center;
  gap: 1rem; padding: 2rem 0;
}
.nfc-spinner-lg {
  width: 36px; height: 36px; border: 3px solid transparent;
  border-top-color: currentColor; border-radius: 50%;
  animation: nfc-spin 0.8s linear infinite;
}
.is-light .nfc-spinner-lg { color: #3D2E1F; }
.is-dark .nfc-spinner-lg  { color: #C4A882; }
@keyframes nfc-spin { to { transform: rotate(360deg) } }

.nfc-sheet-loading-text { font-size: 0.9rem; margin: 0; }
.is-light .nfc-sheet-loading-text { color: rgba(44,34,24,0.6); }
.is-dark .nfc-sheet-loading-text  { color: rgba(247,243,238,0.55); }

.nfc-progress-track {
  width: 180px; height: 5px; border-radius: 3px; overflow: hidden;
}
.is-light .nfc-progress-track { background: rgba(61,46,31,0.1); }
.is-dark .nfc-progress-track  { background: rgba(255,255,255,0.1); }
.nfc-progress-fill {
  height: 100%; border-radius: 3px; transition: width 0.3s ease;
}
.is-light .nfc-progress-fill { background: #3D2E1F; }
.is-dark .nfc-progress-fill  { background: #C4A882; }

/* ── done ── */
.nfc-sheet-done { display: flex; flex-direction: column; gap: 0.9rem; }
.nfc-done-badge {
  display: inline-flex; align-items: center; gap: 0.4rem;
  font-size: 0.82rem; font-weight: 600; padding: 0.3rem 0.7rem;
  border-radius: 20px; width: fit-content;
}
.is-light .nfc-done-badge { background: rgba(107,154,106,0.12); color: #476946; }
.is-dark .nfc-done-badge  { background: rgba(107,154,106,0.15); color: #8BBB8A; }

.nfc-preview-video {
  width: 100%; max-height: 220px; border-radius: 12px; object-fit: contain;
}
.is-light .nfc-preview-video { background: #EDE4D8; }
.is-dark .nfc-preview-video  { background: #0C0A07; }
.nfc-preview-audio { width: 100%; }

.nfc-file-card {
  display: flex; align-items: center; gap: 0.65rem;
  padding: 0.9rem 1rem; border-radius: 10px;
  font-size: 0.88rem; font-weight: 500;
}
.is-light .nfc-file-card { background: rgba(61,46,31,0.05); color: #5C4033; }
.is-dark .nfc-file-card  { background: rgba(255,255,255,0.05); color: rgba(247,243,238,0.6); }

.nfc-compression { font-size: 0.76rem; word-break: break-all; }
.is-light .nfc-compression { color: rgba(44,34,24,0.42); }
.is-dark .nfc-compression  { color: rgba(247,243,238,0.38); }

.nfc-url-row { display: flex; gap: 0.5rem; }
.nfc-url-input {
  flex: 1; padding: 0.6rem 0.7rem; border-radius: 10px; border: 1px solid;
  font-size: 0.78rem; font-family: monospace; outline: none;
}
.is-light .nfc-url-input { background: #F5EEE5; border-color: rgba(61,46,31,0.12); color: #2C2218; }
.is-dark .nfc-url-input  { background: rgba(255,255,255,0.05); border-color: rgba(255,255,255,0.1); color: #F7F3EE; }
.nfc-copy-btn {
  padding: 0.6rem 0.9rem; border: none; border-radius: 10px;
  font-size: 0.8rem; font-weight: 600; cursor: pointer; white-space: nowrap; transition: opacity 0.15s;
}
.is-light .nfc-copy-btn { background: #3D2E1F; color: #F7F3EE; }
.is-dark .nfc-copy-btn  { background: #C4A882; color: #1C1410; }

.nfc-hint { font-size: 0.78rem; line-height: 1.5; margin: 0; }
.is-light .nfc-hint { color: rgba(44,34,24,0.42); }
.is-dark .nfc-hint  { color: rgba(247,243,238,0.38); }

.nfc-done-actions { display: flex; gap: 0.6rem; margin-top: 0.2rem; }
.nfc-action-secondary, .nfc-action-primary {
  flex: 1; padding: 0.75rem; border-radius: 12px;
  font-size: 0.88rem; font-weight: 600; cursor: pointer;
  border: 1px solid; transition: opacity 0.15s;
}
.is-light .nfc-action-secondary { border-color: rgba(61,46,31,0.2); color: #3D2E1F; background: transparent; }
.is-dark .nfc-action-secondary  { border-color: rgba(196,168,130,0.3); color: #C4A882; background: transparent; }
.is-light .nfc-action-secondary:hover { background: rgba(61,46,31,0.04); }
.is-dark .nfc-action-secondary:hover  { background: rgba(196,168,130,0.08); }
.is-light .nfc-action-primary { background: #3D2E1F; border-color: #3D2E1F; color: #F7F3EE; }
.is-dark .nfc-action-primary  { background: #C4A882; border-color: #C4A882; color: #1C1410; }
.nfc-action-primary:hover { opacity: 0.88; }

/* ── 错误 ── */
.nfc-sheet-error {
  display: flex; flex-direction: column; align-items: center;
  gap: 0.75rem; padding: 1.5rem 0; text-align: center;
}
.is-light .nfc-sheet-error { color: #B5432A; }
.is-dark .nfc-sheet-error  { color: #FF8877; }
.nfc-sheet-error p { font-size: 0.9rem; margin: 0; }
.nfc-retry-btn {
  padding: 0.5rem 1.2rem; border: none; border-radius: 10px;
  font-size: 0.85rem; font-weight: 600; cursor: pointer;
}
.is-light .nfc-retry-btn { background: #3D2E1F; color: #F7F3EE; }
.is-dark .nfc-retry-btn  { background: #C4A882; color: #1C1410; }

/* ── 绑定成功 / 微信 ── */
.nfc-bind-success {
  position: fixed; inset: 0; z-index: 100;
  display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 0.8rem;
}
.is-light .nfc-bind-success { background: rgba(240,233,223,0.96); }
.is-dark .nfc-bind-success  { background: rgba(28,20,16,0.96); }
.nfc-bind-success p { font-size: 1.4rem; font-weight: 700; margin: 0; }
.is-light .nfc-bind-success p { color: #476946; }
.is-dark .nfc-bind-success p  { color: #8BBB8A; }
.nfc-bind-success span { font-size: 0.9rem; }
.is-light .nfc-bind-success span { color: rgba(44,34,24,0.5); }
.is-dark .nfc-bind-success span  { color: rgba(247,243,238,0.5); }

.nfc-wechat-block {
  display: flex; flex-direction: column; align-items: center;
  justify-content: center; min-height: 65vh; text-align: center; padding: 2rem;
}
.nfc-wechat-icon { font-size: 3rem; margin-bottom: 1rem; }
.nfc-wechat-block h2 { font-size: 1.3rem; margin: 0 0 0.5rem; }
.nfc-wechat-block p { font-size: 0.9rem; opacity: 0.6; margin: 0.3rem 0; }
.nfc-wechat-hint { margin-top: 1rem !important; opacity: 0.8 !important; font-weight: 500; }
</style>
