<script setup lang="ts">
import { ref, computed, onMounted } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import { useThemeStore } from '@/stores/theme'
import { useLangStore } from '@/stores/lang'
import { VIDEO_API_BASE, API_BASE } from '@/constants/api'

const router = useRouter()
const route = useRoute()

// ── NFC UID 绑定模式（从 /share/?uid= 落地页跳转来）──
const UID_RE = /^04[0-9A-Fa-f]{12}$/i
const nfcUid = computed(() => {
  const uid = (route.query.uid as string || '').trim().toUpperCase()
  return UID_RE.test(uid) ? uid : ''
})
const themeStore = useThemeStore()
const langStore = useLangStore()
const t = (key: Parameters<typeof langStore.t>[0]) => langStore.t(key)
const tf = (key: Parameters<typeof langStore.tf>[0], ...args: (string | number)[]) => langStore.tf(key, ...args)

// ── 微信检测 ──
const isWeChat = /MicroMessenger/i.test(navigator.userAgent)

// ── 模式切换 ──
type NfcMode = 'video' | 'audio' | 'file'
const activeMode = ref<NfcMode>('video')

// ── 上传状态 ──
const uploadProgress = ref<number | null>(null)
const isUploading = ref(false)
const isTranscoding = ref(false)
const errorMsg = ref('')

// ── 结果 ──
const resultUrl = ref('')
const thumbnailUrl = ref('')
const compressionInfo = ref('')
const copied = ref(false)

// 生成供 NFC 写入/preset 绑定的包装 URL（音频/文件）
const buildNfcUrl = (type: 'audio' | 'file', rawUrl: string, fileName: string, duration?: number) => {
  const base = window.location.origin
  if (type === 'audio') {
    return `${base}/nfc-audio?url=${encodeURIComponent(rawUrl)}&title=${encodeURIComponent(fileName)}&duration=${Math.round(duration || 0)}`
  }
  return `${base}/nfc-dl?url=${encodeURIComponent(rawUrl)}&name=${encodeURIComponent(fileName)}`
}

// ── 历史记录 ──
interface NfcRecord {
  url: string        // 原始文件 URL（用于历史记录内联播放）
  nfc_url?: string   // 包装页 URL（用于写入 NFC / preset 绑定，仅音频/文件有）
  title: string
  created_at: string
  size_mb: number
  duration: number | null
  thumbnail?: string
  type?: 'video' | 'audio' | 'file'
}

const STORAGE_KEY = 'pianyu_nfc_videos'
const historyList = ref<NfcRecord[]>([])

const loadHistory = () => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (raw) historyList.value = JSON.parse(raw)
  } catch { /* silent */ }
}

const saveHistory = () => {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(historyList.value))
  } catch { /* silent */ }
}

const NFC_DELETED_KEY = 'pianyu_nfc_deleted'
const _getNfcDeleted = (): string[] => {
  try { return JSON.parse(localStorage.getItem(NFC_DELETED_KEY) || '[]') } catch { return [] }
}

const removeHistory = (idx: number) => {
  const removed = historyList.value[idx]
  historyList.value.splice(idx, 1)
  saveHistory()
  // 加入删除黑名单，防止服务器同步重新添加
  if (removed?.url) {
    const deleted = _getNfcDeleted()
    deleted.push(removed.url)
    try { localStorage.setItem(NFC_DELETED_KEY, JSON.stringify(deleted.slice(-50))) } catch {}
  }
}

// ── 服务器同步（画匣子）──
const NFC_PREFIXES = ['NFC视频:', 'NFC音频:', 'NFC文件:'] as const
const prefixForType = (mode: string) => mode === 'audio' ? 'NFC音频' : mode === 'file' ? 'NFC文件' : 'NFC视频'

// 保存到服务器（仅登录用户，用于 NFC 历史记录管理，与 preset 逻辑分离）
const saveToServer = async (record: NfcRecord) => {
  try {
    const token = localStorage.getItem('auth_token')
    if (!token) return

    const prefix = prefixForType(record.type || 'video')
    const mediaType = record.type === 'audio' ? 'audio' : record.type === 'file' ? 'file' : 'video'

    const reportData = {
      report_title: `${prefix}: ${record.title}`,
      total_duration: record.duration || 0,
      episodes: [{
        episode_id: 0,
        round_index: 0,
        template_id: `nfc_${mediaType}`,
        audio_url: mediaType === 'audio' ? record.url : '',
        audio_start_time: 0,
        audio_duration: record.duration || 0,
        images: mediaType !== 'audio' ? [{
          media_type: mediaType,
          image_url: record.url,
          thumbnail_url: record.thumbnail || '',
        }] : [],
        image_transition: { type: 'static' as const, interval: 0 },
        copywriting: {
          h1: prefix,
          h2: record.title,
          body: `大小: ${record.size_mb.toFixed(1)}MB${record.duration ? ` · 时长: ${Math.round(record.duration)}s` : ''}`
        }
      }],
      report_style: '独白' as const
    }

    await fetch(`${API_BASE}/save-share`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token}`
      },
      body: JSON.stringify({
        session_id: `nfc_${Date.now()}`,
        report: reportData,
        cover_thumbnail: record.thumbnail || '',
        nfc_fullscreen: true,
        group_id: '__nfc__',
      })
    })
  } catch { /* silent */ }
}

const loadServerHistory = async () => {
  try {
    const token = localStorage.getItem('auth_token')
    if (!token) return

    const res = await fetch('/api/user/shares', {
      headers: { 'Authorization': `Bearer ${token}` }
    })
    if (!res.ok) return

    const json = await res.json()
    const shares = json.data?.shares || []

    const deleted = _getNfcDeleted()
    const serverRecords: NfcRecord[] = []
    for (const s of shares) {
      if (!s.is_owner) continue  // 只展示自己创建的 NFC 记录
      const matchedPrefix = NFC_PREFIXES.find(p => s.report_title?.startsWith(p))
      if (!matchedPrefix) continue

      try {
        const detailRes = await fetch(`/api/share/${s.share_id}`, {
          headers: { 'Authorization': `Bearer ${token}` }
        })
        if (!detailRes.ok) continue
        const detail = await detailRes.json()
        const ep = detail.data?.report?.episodes?.[0]
        if (!ep) continue

        // 提取 URL：视频/文件在 images[0]，音频在 audio_url
        const img = ep.images?.[0]
        let itemUrl = ''
        let itemThumb: string | undefined
        let itemType: 'video' | 'audio' | 'file' = 'video'

        if (matchedPrefix === 'NFC音频:') {
          itemUrl = ep.audio_url || ''
          itemType = 'audio'
        } else if (matchedPrefix === 'NFC文件:') {
          itemUrl = typeof img === 'string' ? img : img?.image_url || ''
          itemType = 'file'
        } else {
          itemUrl = typeof img === 'string' ? img : img?.image_url || ''
          itemThumb = typeof img === 'object' ? img?.thumbnail_url : undefined
          itemType = 'video'
        }
        if (!itemUrl) continue
        if (deleted.includes(itemUrl)) continue

        const exists = historyList.value.some(h => h.url === itemUrl)
        if (exists) continue

        serverRecords.push({
          url: itemUrl,
          title: ep.copywriting?.h2 || s.report_title.replace(matchedPrefix + ' ', ''),
          created_at: s.created_at,
          size_mb: 0,
          duration: null,
          thumbnail: itemThumb,
          type: itemType,
        })
      } catch { /* skip */ }
    }

    if (serverRecords.length > 0) {
      historyList.value.push(...serverRecords)
      historyList.value.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
      if (historyList.value.length > 20) historyList.value.length = 20
      saveHistory()
    }
  } catch { /* silent */ }
}

// ── 文件选择 ──
const fileInput = ref<HTMLInputElement | null>(null)
const triggerFileSelect = () => { fileInput.value?.click() }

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

const handleFileSelect = async (e: Event) => {
  const input = e.target as HTMLInputElement
  const file = input.files?.[0]
  if (!file) return
  input.value = ''

  // 类型校验
  if (activeMode.value === 'video' && !file.type.startsWith('video/')) {
    errorMsg.value = t('nfc_err_video_type')
    return
  }
  if (activeMode.value === 'audio' && !file.type.startsWith('audio/')) {
    errorMsg.value = t('nfc_err_audio_type')
    return
  }

  if (file.size > maxBytesForMode.value) {
    errorMsg.value = tf('nfc_err_too_large', Math.round(maxBytesForMode.value / 1024 / 1024))
    return
  }

  errorMsg.value = ''
  resultUrl.value = ''
  thumbnailUrl.value = ''
  compressionInfo.value = ''
  copied.value = false

  if (activeMode.value === 'video') {
    await uploadVideo(file)
  } else if (activeMode.value === 'audio') {
    await uploadAudio(file)
  } else {
    await uploadFile(file)
  }
}

// ── 视频上传 ──
const uploadVideo = async (file: File) => {
  isUploading.value = true
  uploadProgress.value = 0

  try {
    const form = new FormData()
    form.append('video', file)

    const { text } = await xhrUpload(`${VIDEO_API_BASE}/upload-video`, form, 'video')

    uploadProgress.value = null
    const j = JSON.parse(text)
    if (j.status !== 'success' || !j.data?.job_id) {
      errorMsg.value = j.message || t('nfc_err_video_upload')
      isUploading.value = false
      return
    }

    isTranscoding.value = true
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
          resultUrl.value = sj.data.video_url
          thumbnailUrl.value = sj.data.thumbnail_url || ''

          if (sj.data.original_size_mb && sj.data.output_size_mb) {
            const ratio = (sj.data.original_size_mb / sj.data.output_size_mb).toFixed(1)
            compressionInfo.value = `${sj.data.original_size_mb}MB → ${sj.data.output_size_mb}MB (${ratio}${t('nfc_x_compressed')}) ${sj.data.resolution || ''} ${sj.data.bitrate_kbps ? sj.data.bitrate_kbps + 'kbps' : ''}`
          } else {
            compressionInfo.value = `${origSizeMb.toFixed(1)}MB ${t('nfc_transcoded_done')}`
          }

          const newRecord: NfcRecord = {
            url: sj.data.video_url,
            title: file.name,
            created_at: new Date().toISOString(),
            size_mb: sj.data.output_size_mb || origSizeMb,
            duration: sj.data.duration || null,
            thumbnail: sj.data.thumbnail_url || undefined,
            type: 'video',
          }
          addToHistory(newRecord)
          break
        } else if (sj.data?.status === 'error') {
          errorMsg.value = sj.data.message || t('nfc_err_transcode')
          break
        }
      } catch {
        consecutiveErrors++
        if (consecutiveErrors >= 5) {
          errorMsg.value = t('nfc_err_server')
          break
        }
      }
    }

    if (!resultUrl.value && !errorMsg.value) {
      errorMsg.value = t('nfc_err_transcode_timeout')
    }
  } catch (err: unknown) {
    errorMsg.value = err instanceof Error ? err.message : t('nfc_err_upload')
  } finally {
    isUploading.value = false
    isTranscoding.value = false
    uploadProgress.value = null
  }
}

// ── 音频上传 ──
const uploadAudio = async (file: File) => {
  isUploading.value = true
  uploadProgress.value = 0

  try {
    const form = new FormData()
    form.append('audio', file)

    const { text } = await xhrUpload(`${VIDEO_API_BASE}/upload-nfc-audio`, form, 'audio')

    uploadProgress.value = null
    const j = JSON.parse(text)
    if (j.status !== 'success' || !j.data?.audio_url) {
      errorMsg.value = j.message || t('nfc_err_audio_upload')
      return
    }

    resultUrl.value = j.data.audio_url
    compressionInfo.value = `${j.data.size_mb}MB${j.data.duration ? ` · ${Math.round(j.data.duration)}s` : ''}`

    const newRecord: NfcRecord = {
      url: j.data.audio_url,
      nfc_url: buildNfcUrl('audio', j.data.audio_url, file.name, j.data.duration),
      title: file.name,
      created_at: new Date().toISOString(),
      size_mb: j.data.size_mb || file.size / (1024 * 1024),
      duration: j.data.duration || null,
      type: 'audio',
    }
    addToHistory(newRecord)
  } catch (err: unknown) {
    errorMsg.value = err instanceof Error ? err.message : t('nfc_err_upload')
  } finally {
    isUploading.value = false
    uploadProgress.value = null
  }
}

// ── 文件上传 ──
const uploadFile = async (file: File) => {
  isUploading.value = true
  uploadProgress.value = 0

  try {
    const form = new FormData()
    form.append('file', file)

    const { text } = await xhrUpload(`${VIDEO_API_BASE}/upload-nfc-file`, form, 'file')

    uploadProgress.value = null
    const j = JSON.parse(text)
    if (j.status !== 'success' || !j.data?.file_url) {
      errorMsg.value = j.message || t('nfc_err_file_upload')
      return
    }

    resultUrl.value = j.data.file_url
    compressionInfo.value = `${j.data.size_mb}MB`

    const newRecord: NfcRecord = {
      url: j.data.file_url,
      nfc_url: buildNfcUrl('file', j.data.file_url, file.name),
      title: file.name,
      created_at: new Date().toISOString(),
      size_mb: j.data.size_mb || file.size / (1024 * 1024),
      duration: null,
      type: 'file',
    }
    addToHistory(newRecord)
  } catch (err: unknown) {
    errorMsg.value = err instanceof Error ? err.message : t('nfc_err_upload')
  } finally {
    isUploading.value = false
    uploadProgress.value = null
  }
}

// ── 公共 XHR 上传（带进度）──
const UPLOAD_TIMEOUT: Record<NfcMode, number> = {
  video: 600000,  // 10min：500MB 大视频在慢速网络也够
  audio:  180000, // 3min：上限 50MB
  file:   300000, // 5min：上限 200MB
}
const xhrUpload = (url: string, form: FormData, mode: NfcMode = activeMode.value) =>
  new Promise<{ status: number; text: string }>((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    xhr.timeout = UPLOAD_TIMEOUT[mode]
    xhr.upload.addEventListener('progress', (e) => {
      if (e.lengthComputable) uploadProgress.value = Math.round((e.loaded / e.total) * 100)
    })
    xhr.addEventListener('load', () => resolve({ status: xhr.status, text: xhr.responseText }))
    xhr.addEventListener('error', () => reject(new Error(t('nfc_err_network'))))
    xhr.addEventListener('timeout', () => reject(new Error(t('nfc_err_timeout'))))
    xhr.open('POST', url)
    xhr.send(form)
  })

// ── 添加历史记录 + 同步 + preset 绑定 ──
const addToHistory = async (record: NfcRecord) => {
  historyList.value.unshift(record)
  if (historyList.value.length > 20) historyList.value.pop()
  saveHistory()
  saveToServer(record)  // 登录用户保存到 __nfc__ 历史（fire-and-forget）

  // preset / uid 模式：直接绑定 raw URL，不经过画匣子
  const pendingPreset = localStorage.getItem('pianyu_active_preset')
  if (pendingPreset && record.url) {
    const nfcMediaType = record.type || 'video'
    // 音频/文件用包装页 URL，视频直接用原始 URL
    const bindUrl = record.nfc_url || record.url
    try {
      const bindRes = await fetch(`${API_BASE}/preset/${pendingPreset}/bind`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          bound_type: 'nfc',
          bound_url: bindUrl,
          nfc_media_type: nfcMediaType
        })
      })
      const bindJson = await bindRes.json()
      if (bindJson.status === 'success') {
        localStorage.removeItem('pianyu_active_preset')
        // uid 绑定模式：显示成功提示，然后跳转到内容页
        if (nfcUid.value) {
          bindSucceeded.value = true
          setTimeout(() => {
            router.replace({ name: 'nfcUidLanding', query: { uid: nfcUid.value } })
          }, 1500)
        }
      }
    } catch (e) {
      console.warn('preset bind 失败', e)
    }
  }
}

const copyUrl = async (url: string) => {
  try {
    await navigator.clipboard.writeText(url)
    copied.value = true
    setTimeout(() => { copied.value = false }, 2000)
  } catch {
    const input = document.createElement('input')
    input.value = url
    document.body.appendChild(input)
    input.select()
    document.execCommand('copy')
    document.body.removeChild(input)
    copied.value = true
    setTimeout(() => { copied.value = false }, 2000)
  }
}

const formatDate = (iso: string) => {
  try {
    const d = new Date(iso)
    return `${d.getMonth() + 1}/${d.getDate()} ${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`
  } catch { return '' }
}

const typeLabel = (type?: string) => type === 'audio' ? langStore.t('nfc_type_audio') : type === 'file' ? langStore.t('nfc_type_file') : langStore.t('nfc_type_video')

// ── 历史记录内联播放 ──
const playingIdx = ref<number | null>(null)
const togglePlay = (idx: number) => {
  playingIdx.value = playingIdx.value === idx ? null : idx
}

const isBusy = computed(() => isUploading.value || isTranscoding.value)

const switchMode = (mode: NfcMode) => {
  if (isBusy.value) return
  activeMode.value = mode
  errorMsg.value = ''
  resultUrl.value = ''
  thumbnailUrl.value = ''
  compressionInfo.value = ''
  copied.value = false
}

// ── 图文模式：跳转到 UploadView，携带 uid 作为 preset 参数 ──
const goToImageText = () => {
  if (!nfcUid.value) return
  // 用 router.push 而非 replace，保留历史记录让用户可以按浏览器返回回来
  router.push({ path: '/', query: { preset: nfcUid.value } })
}

// ── 绑定成功状态（uid 模式上传完成后显示） ──
const bindSucceeded = ref(false)

// ── 修改 NFC 匣子（重新绑定）──
const showRebindPanel = ref(false)
const rebindInputUrl = ref('')
const rebindLoading = ref(false)
const rebindError = ref('')

const extractUidFromUrl = (url: string): string => {
  // 兼容 ?uid=04XX...（含=）和 ?uid04XX...（= 被覆盖）两种格式
  const m = url.match(/[?&]uid[=]?(04[0-9A-Fa-f]{12})/i)
  return m?.[1]?.toUpperCase() ?? ''
}

const doRebind = async () => {
  const uid = extractUidFromUrl(rebindInputUrl.value.trim())
  if (!uid) {
    rebindError.value = 'URL 无效，请粘贴碰一碰打开的完整链接'
    return
  }
  rebindLoading.value = true
  rebindError.value = ''
  try {
    const res = await fetch(`${API_BASE}/nfc/${uid}/reset`, { method: 'POST' })
    const j = await res.json()
    if (j.status !== 'success') {
      rebindError.value = j.message || '重置失败，请重试'
      return
    }
    // 重置成功：存 uid 并跳转到绑定流程
    localStorage.setItem('pianyu_active_preset', uid)
    router.push({ name: 'nfcVideo', query: { uid } })
  } catch {
    rebindError.value = '网络错误，请检查连接后重试'
  } finally {
    rebindLoading.value = false
  }
}

onMounted(async () => {
  loadHistory()
  loadServerHistory()

  if (nfcUid.value) {
    // 先检查该 uid 是否已绑定，已绑定则直接跳转到内容，不展示上传界面
    try {
      const res = await fetch(`${API_BASE}/nfc/${nfcUid.value}`)
      const json = await res.json()
      if (json.data?.status === 'filled') {
        // 已有内容：走落地页跳转逻辑
        router.replace({ name: 'nfcUidLanding', query: { uid: nfcUid.value } })
        return
      }
    } catch { /* 网络异常时继续显示上传界面 */ }
    // 未绑定：写入 localStorage 保证上传完成后能自动绑定
    localStorage.setItem('pianyu_active_preset', nfcUid.value)
  }
})
</script>

<template>
  <div class="nfc-video-page" :class="themeStore.isDark ? 'is-dark' : 'is-light'">
    <!-- 微信提示 -->
    <div v-if="!bindSucceeded && isWeChat" class="nfc-wechat-block">
      <div class="nfc-wechat-icon">&#x1F6AB;</div>
      <h2>{{ t('nfc_wechat_open') }}</h2>
      <p>{{ t('nfc_wechat_unsupported') }}</p>
      <p class="nfc-wechat-hint">{{ t('nfc_wechat_instruction') }}</p>
    </div>

    <!-- 绑定成功覆盖层（uid 模式上传后显示） -->
    <div v-if="bindSucceeded" class="nfc-bind-success">
      <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="#10b981" stroke-width="2"><circle cx="12" cy="12" r="10"/><polyline points="9 12 11 14 15 10"/></svg>
      <p>绑定成功！</p>
      <span>正在跳转到内容...</span>
    </div>

    <template v-else-if="!isWeChat">
      <!-- Header -->
      <header class="nfc-header">
        <button class="nfc-back-btn" @click="router.push('/')">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="15 18 9 12 15 6"/></svg>
        </button>
        <h1 class="nfc-title">NFC</h1>
      </header>

      <!-- uid 绑定模式提示条 -->
      <div v-if="nfcUid" class="nfc-uid-banner">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="2" y="7" width="20" height="14" rx="2"/><path d="M16 7V5a2 2 0 0 0-4 0v2"/><path d="M12 12v3"/></svg>
        正在为 NFC 卡片绑定内容
      </div>

      <!-- Mode Tabs + 图文按钮 -->
      <div class="nfc-mode-tabs">
        <button
          v-for="m in (['video', 'audio', 'file'] as NfcMode[])" :key="m"
          class="nfc-mode-tab"
          :class="{ active: activeMode === m }"
          :disabled="isBusy && activeMode !== m"
          @click="switchMode(m)"
        >
          {{ m === 'video' ? t('nfc_type_video') : m === 'audio' ? t('nfc_type_audio') : t('nfc_type_file') }}
        </button>
        <!-- 图文按钮：仅 uid 绑定模式下显示 -->
        <button
          v-if="nfcUid"
          class="nfc-mode-tab nfc-mode-tab-text"
          :disabled="isBusy"
          @click="goToImageText"
        >
          图文
        </button>
      </div>

      <main class="nfc-main">
        <!-- Upload Section -->
        <section class="nfc-upload-section">
          <p class="nfc-desc">
            <template v-if="activeMode === 'video'">{{ t('nfc_desc_video') }}</template>
            <template v-else-if="activeMode === 'audio'">{{ t('nfc_desc_audio') }}</template>
            <template v-else>{{ t('nfc_desc_file') }}</template>
          </p>

          <input
            ref="fileInput"
            type="file"
            :accept="acceptForMode"
            style="display: none"
            @change="handleFileSelect"
          />

          <button class="nfc-upload-btn" :disabled="isBusy" @click="triggerFileSelect">
            {{ isBusy ? t('nfc_btn_processing') : activeMode === 'video' ? t('nfc_btn_select_video') : activeMode === 'audio' ? t('nfc_btn_select_audio') : t('nfc_btn_select_file') }}
          </button>

          <!-- Upload Progress -->
          <div v-if="uploadProgress !== null" class="nfc-progress-section">
            <div class="nfc-progress-label">{{ tf('nfc_progress_uploading', uploadProgress) }}</div>
            <div class="nfc-progress-track">
              <div class="nfc-progress-fill" :style="{ width: uploadProgress + '%' }"></div>
            </div>
          </div>

          <!-- Transcoding (video only) -->
          <div v-if="isTranscoding" class="nfc-transcoding">
            <div class="nfc-spinner"></div>
            <span>{{ t('nfc_transcoding_hint') }}</span>
          </div>

          <!-- Error -->
          <div v-if="errorMsg" class="nfc-error">{{ errorMsg }}</div>

          <!-- Result -->
          <div v-if="resultUrl" class="nfc-result">
            <div class="nfc-result-header">{{ t('nfc_upload_done') }}</div>

            <!-- Video Preview -->
            <video
              v-if="activeMode === 'video'"
              :src="resultUrl"
              :poster="thumbnailUrl || undefined"
              controls
              autoplay
              playsinline
              class="nfc-preview-video"
            ></video>

            <!-- Audio Preview -->
            <audio
              v-else-if="activeMode === 'audio'"
              :src="resultUrl"
              controls
              autoplay
              class="nfc-preview-audio"
            ></audio>

            <!-- File Info -->
            <div v-else class="nfc-file-info">
              <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>
              <span>{{ t('nfc_file_uploaded') }}</span>
            </div>

            <!-- Info -->
            <div v-if="compressionInfo" class="nfc-compression">{{ compressionInfo }}</div>

          </div>
        </section>

        <!-- History -->
        <section v-if="historyList.length > 0" class="nfc-history-section">
          <h3 class="nfc-history-title">{{ t('nfc_history_title') }}</h3>
          <div v-for="(item, idx) in historyList" :key="item.url + idx" class="nfc-history-card">
            <div class="nfc-history-item" @click="togglePlay(idx)">
              <div class="nfc-history-thumb" v-if="item.thumbnail">
                <img :src="item.thumbnail" alt="" />
              </div>
              <div v-else class="nfc-history-type-badge">{{ typeLabel(item.type) }}</div>
              <div class="nfc-history-info">
                <div class="nfc-history-name">{{ item.title }}</div>
                <div class="nfc-history-meta">
                  {{ formatDate(item.created_at) }}
                  {{ item.size_mb ? ` · ${item.size_mb.toFixed(1)}MB` : '' }}
                  {{ item.duration ? ` · ${Math.round(item.duration)}s` : '' }}
                </div>
              </div>
              <div class="nfc-history-actions" @click.stop>
                <button class="nfc-history-copy" @click="copyUrl(item.nfc_url || item.url)" :title="t('nfc_copy_link_title')">
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>
                </button>
                <button class="nfc-history-del" @click="removeHistory(idx)" :title="t('nfc_del_record')">
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
                </button>
              </div>
            </div>
            <!-- Inline player -->
            <div v-if="playingIdx === idx" class="nfc-history-player">
              <video
                v-if="!item.type || item.type === 'video'"
                :src="item.url"
                :poster="item.thumbnail || undefined"
                controls autoplay playsinline
                class="nfc-history-video"
              ></video>
              <audio
                v-else-if="item.type === 'audio'"
                :src="item.url"
                controls autoplay
                class="nfc-history-audio"
              ></audio>
              <div v-else class="nfc-history-file-dl">
                <a :href="item.url" target="_blank" rel="noopener" class="nfc-dl-link">
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
                  {{ t('nfc_dl_file') }}
                </a>
              </div>
            </div>
          </div>
        </section>
        <!-- 修改 NFC 匣子（uid 绑定模式下隐藏：当前就是在绑定，不该同时改别的卡） -->
        <section v-if="!nfcUid" class="nfc-rebind-section">
          <button class="nfc-rebind-toggle" @click="showRebindPanel = !showRebindPanel">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
            修改 NFC 匣子内容
            <svg class="nfc-rebind-arrow" :class="{ open: showRebindPanel }" width="14" height="14" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 8 10 12 14 8"/></svg>
          </button>
          <div v-if="showRebindPanel" class="nfc-rebind-panel">
            <p class="nfc-rebind-hint">粘贴碰一碰打开的链接，将为该 NFC 卡片更换绑定内容</p>
            <input
              v-model="rebindInputUrl"
              class="nfc-rebind-input"
              type="text"
              placeholder="https://pian-yu.com/share/?uid=04..."
              @keydown.enter="doRebind"
            />
            <div v-if="rebindError" class="nfc-rebind-error">{{ rebindError }}</div>
            <button class="nfc-rebind-btn" :disabled="rebindLoading || !rebindInputUrl.trim()" @click="doRebind">
              {{ rebindLoading ? '处理中...' : '确认更换' }}
            </button>
          </div>
        </section>
      </main>
    </template>
  </div>
</template>

<style scoped>
.nfc-video-page {
  min-height: 100dvh;
  padding: 0 1rem 2rem;
  font-family: system-ui, -apple-system, sans-serif;
}
.is-dark.nfc-video-page { background: #0f0f0f; color: #e5e5e5; }
.is-light.nfc-video-page { background: #f8f9fa; color: #1a1a1a; }

/* Header */
.nfc-header {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  padding: 1rem 0 0.5rem;
}
.nfc-back-btn {
  background: none; border: none; cursor: pointer;
  width: 36px; height: 36px; border-radius: 50%;
  display: flex; align-items: center; justify-content: center;
}
.is-dark .nfc-back-btn { color: #ccc; }
.is-dark .nfc-back-btn:hover { background: rgba(255,255,255,0.1); }
.is-light .nfc-back-btn { color: #333; }
.is-light .nfc-back-btn:hover { background: rgba(0,0,0,0.06); }
.nfc-title {
  font-size: 1.3rem; font-weight: 700; margin: 0;
}

/* Mode Tabs */
.nfc-mode-tabs {
  display: flex; gap: 0.5rem; margin: 0.5rem 0 1rem;
  max-width: 480px; margin-left: auto; margin-right: auto;
}
.nfc-mode-tab {
  flex: 1; padding: 0.55rem 0; border: 1.5px solid; border-radius: 8px;
  font-size: 0.88rem; font-weight: 600; cursor: pointer; transition: all 0.15s;
  background: transparent;
}
.is-dark .nfc-mode-tab { border-color: rgba(255,255,255,0.15); color: rgba(255,255,255,0.5); }
.is-dark .nfc-mode-tab.active { border-color: #4361ee; color: #4361ee; background: rgba(67,97,238,0.1); }
.is-dark .nfc-mode-tab:hover:not(:disabled):not(.active) { border-color: rgba(255,255,255,0.3); color: rgba(255,255,255,0.8); }
.is-light .nfc-mode-tab { border-color: rgba(0,0,0,0.12); color: rgba(0,0,0,0.4); }
.is-light .nfc-mode-tab.active { border-color: #4361ee; color: #4361ee; background: rgba(67,97,238,0.06); }
.is-light .nfc-mode-tab:hover:not(:disabled):not(.active) { border-color: rgba(0,0,0,0.25); color: rgba(0,0,0,0.7); }
.nfc-mode-tab:disabled { opacity: 0.4; cursor: not-allowed; }

/* Main */
.nfc-main { max-width: 480px; margin: 0 auto; }

/* Upload Section */
.nfc-upload-section { margin-bottom: 2rem; }
.nfc-desc {
  font-size: 0.88rem; opacity: 0.6; margin: 0 0 1.2rem; line-height: 1.5;
}
.nfc-upload-btn {
  width: 100%; padding: 0.9rem; border: 2px dashed; border-radius: 12px;
  font-size: 1rem; font-weight: 600; cursor: pointer; transition: all 0.15s;
}
.is-dark .nfc-upload-btn { background: rgba(255,255,255,0.04); border-color: rgba(255,255,255,0.2); color: #e5e5e5; }
.is-dark .nfc-upload-btn:hover:not(:disabled) { border-color: rgba(255,255,255,0.4); background: rgba(255,255,255,0.08); }
.is-light .nfc-upload-btn { background: white; border-color: rgba(0,0,0,0.15); color: #1a1a1a; }
.is-light .nfc-upload-btn:hover:not(:disabled) { border-color: rgba(0,0,0,0.3); background: rgba(0,0,0,0.02); }
.nfc-upload-btn:disabled { opacity: 0.5; cursor: not-allowed; }

/* Progress */
.nfc-progress-section { margin-top: 1rem; }
.nfc-progress-label { font-size: 0.82rem; margin-bottom: 0.4rem; opacity: 0.7; }
.nfc-progress-track {
  height: 6px; border-radius: 3px; overflow: hidden;
}
.is-dark .nfc-progress-track { background: rgba(255,255,255,0.1); }
.is-light .nfc-progress-track { background: rgba(0,0,0,0.08); }
.nfc-progress-fill {
  height: 100%; border-radius: 3px; transition: width 0.3s ease;
  background: linear-gradient(90deg, #4361ee, #7c3aed);
}

/* Transcoding */
.nfc-transcoding {
  display: flex; align-items: center; gap: 0.6rem;
  margin-top: 1rem; font-size: 0.85rem; opacity: 0.7;
}
.nfc-spinner {
  width: 18px; height: 18px; border: 2px solid transparent; border-top-color: currentColor;
  border-radius: 50%; animation: nfc-spin 0.8s linear infinite;
}
@keyframes nfc-spin { to { transform: rotate(360deg); } }

/* Error */
.nfc-error {
  margin-top: 0.8rem; padding: 0.6rem 0.8rem; border-radius: 8px;
  font-size: 0.85rem;
}
.is-dark .nfc-error { background: rgba(255,80,80,0.12); color: #ff8888; }
.is-light .nfc-error { background: rgba(220,50,50,0.08); color: #c03030; }

/* Result */
.nfc-result {
  margin-top: 1.2rem; padding: 1rem; border-radius: 12px;
}
.is-dark .nfc-result { background: rgba(255,255,255,0.04); border: 1px solid rgba(255,255,255,0.1); }
.is-light .nfc-result { background: white; border: 1px solid rgba(0,0,0,0.08); box-shadow: 0 1px 4px rgba(0,0,0,0.06); }
.nfc-result-header {
  font-size: 0.95rem; font-weight: 600; margin-bottom: 0.8rem;
  color: #10b981;
}
.nfc-preview-video {
  width: 100%; max-height: 240px; border-radius: 8px; object-fit: contain; margin-bottom: 0.8rem;
}
.is-dark .nfc-preview-video { background: #000; }
.is-light .nfc-preview-video { background: #f0f0f0; }
.nfc-preview-audio {
  width: 100%; margin-bottom: 0.8rem;
}
.nfc-file-info {
  display: flex; align-items: center; gap: 0.6rem;
  margin-bottom: 0.8rem; padding: 1rem; border-radius: 8px;
  font-size: 0.9rem; font-weight: 500;
}
.is-dark .nfc-file-info { background: rgba(255,255,255,0.06); color: rgba(255,255,255,0.7); }
.is-light .nfc-file-info { background: rgba(0,0,0,0.03); color: rgba(0,0,0,0.6); }
.nfc-compression {
  font-size: 0.78rem; opacity: 0.6; margin-bottom: 0.8rem; word-break: break-all;
}
.nfc-url-box {
  display: flex; gap: 0.5rem; margin-bottom: 0.6rem;
}
.nfc-url-input {
  flex: 1; padding: 0.55rem 0.7rem; border-radius: 8px; border: 1px solid;
  font-size: 0.82rem; font-family: monospace; outline: none;
}
.is-dark .nfc-url-input { background: rgba(255,255,255,0.06); border-color: rgba(255,255,255,0.15); color: #e5e5e5; }
.is-light .nfc-url-input { background: #f8f9fa; border-color: rgba(0,0,0,0.12); color: #1a1a1a; }
.nfc-copy-btn {
  padding: 0.55rem 1rem; border: none; border-radius: 8px;
  font-size: 0.85rem; font-weight: 600; cursor: pointer; white-space: nowrap;
  background: #4361ee; color: white; transition: background 0.15s;
}
.nfc-copy-btn:hover { background: #3451de; }
.nfc-hint {
  font-size: 0.8rem; opacity: 0.5; margin: 0; line-height: 1.4;
}

/* WeChat Block */
.nfc-wechat-block {
  display: flex; flex-direction: column; align-items: center; justify-content: center;
  min-height: 60vh; text-align: center; padding: 2rem;
}
.nfc-wechat-icon { font-size: 3rem; margin-bottom: 1rem; }
.nfc-wechat-block h2 { font-size: 1.3rem; margin: 0 0 0.5rem; }
.nfc-wechat-block p { font-size: 0.9rem; opacity: 0.6; margin: 0.3rem 0; }
.nfc-wechat-hint { margin-top: 1rem !important; opacity: 0.8 !important; font-weight: 500; }

/* History */
.nfc-history-section { margin-top: 1.5rem; }
.nfc-history-title {
  font-size: 1rem; font-weight: 600; margin: 0 0 0.8rem; opacity: 0.8;
}
.nfc-history-card {
  border-bottom: 1px solid;
}
.is-dark .nfc-history-card { border-bottom-color: rgba(255,255,255,0.06); }
.is-light .nfc-history-card { border-bottom-color: rgba(0,0,0,0.06); }
.nfc-history-item {
  display: flex; align-items: center; gap: 0.7rem;
  padding: 0.6rem 0; cursor: pointer;
}
.nfc-history-item:hover { opacity: 0.85; }
.nfc-history-thumb {
  width: 48px; height: 36px; border-radius: 4px; overflow: hidden; flex-shrink: 0;
}
.nfc-history-thumb img { width: 100%; height: 100%; object-fit: cover; }
.nfc-history-type-badge {
  width: 48px; height: 36px; border-radius: 4px; flex-shrink: 0;
  display: flex; align-items: center; justify-content: center;
  font-size: 0.7rem; font-weight: 600;
}
.is-dark .nfc-history-type-badge { background: rgba(255,255,255,0.08); color: rgba(255,255,255,0.5); }
.is-light .nfc-history-type-badge { background: rgba(0,0,0,0.05); color: rgba(0,0,0,0.4); }
.nfc-history-info { flex: 1; min-width: 0; }
.nfc-history-name {
  font-size: 0.85rem; font-weight: 500;
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
}
.nfc-history-meta { font-size: 0.75rem; opacity: 0.5; margin-top: 2px; }
.nfc-history-actions { display: flex; gap: 0.3rem; flex-shrink: 0; }
.nfc-history-copy, .nfc-history-del {
  background: none; border: none; cursor: pointer; padding: 6px;
  border-radius: 6px; display: flex; align-items: center; justify-content: center;
}
.is-dark .nfc-history-copy, .is-dark .nfc-history-del { color: rgba(255,255,255,0.5); }
.is-dark .nfc-history-copy:hover { color: #4361ee; background: rgba(67,97,238,0.1); }
.is-dark .nfc-history-del:hover { color: #ef4444; background: rgba(239,68,68,0.1); }
.is-light .nfc-history-copy, .is-light .nfc-history-del { color: rgba(0,0,0,0.4); }
.is-light .nfc-history-copy:hover { color: #4361ee; background: rgba(67,97,238,0.06); }
.is-light .nfc-history-del:hover { color: #ef4444; background: rgba(239,68,68,0.06); }

/* Inline player */
.nfc-history-player {
  padding: 0.5rem 0 0.8rem;
}
.nfc-history-video {
  width: 100%; max-height: 220px; border-radius: 8px; object-fit: contain;
}
.is-dark .nfc-history-video { background: #000; }
.is-light .nfc-history-video { background: #f0f0f0; }
.nfc-history-audio {
  width: 100%;
}
.nfc-history-file-dl {
  padding: 0.5rem 0;
}
.nfc-dl-link {
  display: inline-flex; align-items: center; gap: 0.4rem;
  padding: 0.5rem 1rem; border-radius: 8px;
  font-size: 0.88rem; font-weight: 500; text-decoration: none;
  background: #4361ee; color: white; transition: background 0.15s;
}
.nfc-dl-link:hover { background: #3451de; }

/* 绑定成功覆盖层 */
.nfc-bind-success {
  position: fixed;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 0.75rem;
  background: rgba(0,0,0,0.85);
  z-index: 100;
}
.nfc-bind-success p {
  font-size: 1.4rem;
  font-weight: 700;
  color: #10b981;
  margin: 0;
}
.nfc-bind-success span {
  font-size: 0.9rem;
  color: rgba(255,255,255,0.6);
}

/* uid 绑定模式提示条 */
.nfc-uid-banner {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  font-size: 0.8rem;
  font-weight: 600;
  padding: 0.4rem 0.75rem;
  border-radius: 8px;
  margin-bottom: 0.5rem;
  max-width: 480px;
  margin-left: auto;
  margin-right: auto;
  background: rgba(67,97,238,0.1);
  color: #4361ee;
}

/* 图文按钮（特殊样式，区分于音视频模式） */
.nfc-mode-tab-text {
  flex: none;
  padding-left: 1rem;
  padding-right: 1rem;
}
.is-dark .nfc-mode-tab-text { border-color: rgba(16,185,129,0.4); color: #10b981; }
.is-dark .nfc-mode-tab-text:hover:not(:disabled) { background: rgba(16,185,129,0.1); border-color: #10b981; }
.is-light .nfc-mode-tab-text { border-color: rgba(5,150,105,0.4); color: #059669; }
.is-light .nfc-mode-tab-text:hover:not(:disabled) { background: rgba(5,150,105,0.06); border-color: #059669; }

/* 修改 NFC 匣子 */
.nfc-rebind-section {
  margin-top: 2.5rem;
  padding-top: 1.5rem;
  border-top: 1px solid;
}
.is-dark .nfc-rebind-section { border-color: rgba(255,255,255,0.08); }
.is-light .nfc-rebind-section { border-color: rgba(0,0,0,0.08); }

.nfc-rebind-toggle {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  background: none;
  border: none;
  cursor: pointer;
  font-size: 0.85rem;
  font-weight: 500;
  padding: 0;
}
.is-dark .nfc-rebind-toggle { color: rgba(255,255,255,0.45); }
.is-dark .nfc-rebind-toggle:hover { color: rgba(255,255,255,0.7); }
.is-light .nfc-rebind-toggle { color: rgba(0,0,0,0.4); }
.is-light .nfc-rebind-toggle:hover { color: rgba(0,0,0,0.65); }

.nfc-rebind-arrow { transition: transform 0.2s; margin-left: auto; }
.nfc-rebind-arrow.open { transform: rotate(180deg); }

.nfc-rebind-panel {
  margin-top: 1rem;
  display: flex;
  flex-direction: column;
  gap: 0.6rem;
}
.nfc-rebind-hint {
  font-size: 0.8rem;
  opacity: 0.55;
  margin: 0;
  line-height: 1.4;
}
.nfc-rebind-input {
  width: 100%;
  padding: 0.6rem 0.75rem;
  border-radius: 8px;
  border: 1px solid;
  font-size: 0.85rem;
  font-family: monospace;
  outline: none;
  box-sizing: border-box;
}
.is-dark .nfc-rebind-input { background: rgba(255,255,255,0.05); border-color: rgba(255,255,255,0.15); color: #e5e5e5; }
.is-light .nfc-rebind-input { background: white; border-color: rgba(0,0,0,0.12); color: #1a1a1a; }
.nfc-rebind-error {
  font-size: 0.82rem;
  color: #ef4444;
}
.nfc-rebind-btn {
  align-self: flex-start;
  padding: 0.5rem 1.2rem;
  border: none;
  border-radius: 8px;
  font-size: 0.85rem;
  font-weight: 600;
  cursor: pointer;
  background: #4361ee;
  color: white;
  transition: background 0.15s;
}
.nfc-rebind-btn:hover:not(:disabled) { background: #3451de; }
.nfc-rebind-btn:disabled { opacity: 0.45; cursor: not-allowed; }
</style>
