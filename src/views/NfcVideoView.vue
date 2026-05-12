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

// ── NFC UID 绑定模式 ──
const UID_RE = /^04[0-9A-Fa-f]{12}$/i
const nfcUid = computed(() => {
  const uid = (route.query.uid as string || '').trim().toUpperCase()
  return UID_RE.test(uid) ? uid : ''
})

// ── 当前上传模式（来自路由 query） ──
type NfcMode = 'video' | 'audio' | 'file'
const activeMode = computed<NfcMode>(() => {
  const m = route.query.mode as string
  return (m === 'audio' || m === 'file') ? m : 'video'
})

const modeLabel = computed(() => {
  if (activeMode.value === 'audio') return t('nfc_type_audio')
  if (activeMode.value === 'file') return t('nfc_type_file')
  return t('nfc_type_video')
})

const isWeChat = /MicroMessenger/i.test(navigator.userAgent)

// ── 返回 Landing ──
const goBack = () => {
  const q: Record<string, string> = {}
  if (nfcUid.value) q.uid = nfcUid.value
  router.push({ name: 'nfcVideo', query: Object.keys(q).length ? q : undefined })
}

// ── 上传状态 ──
const uploadProgress = ref<number | null>(null)
const isUploading = ref(false)
const isTranscoding = ref(false)
const errorMsg = ref('')

// ── 结果 ──
const resultUrl = ref('')
const resultNfcUrl = ref('')  // 音频/文件的包装页 URL，视频为空
const thumbnailUrl = ref('')
const compressionInfo = ref('')
const copied = ref(false)

// 生成供 NFC 写入的包装 URL
const buildNfcUrl = (type: 'audio' | 'file', rawUrl: string, fileName: string, duration?: number) => {
  const base = window.location.origin
  if (type === 'audio') {
    return `${base}/nfc-audio?url=${encodeURIComponent(rawUrl)}&title=${encodeURIComponent(fileName)}&duration=${Math.round(duration || 0)}`
  }
  return `${base}/nfc-dl?url=${encodeURIComponent(rawUrl)}&name=${encodeURIComponent(fileName)}`
}

// ── 历史记录持久化（只写，不展示） ──
interface NfcRecord {
  url: string
  nfc_url?: string
  title: string
  created_at: string
  size_mb: number
  duration: number | null
  thumbnail?: string
  type?: 'video' | 'audio' | 'file'
}

const STORAGE_KEY = 'pianyu_nfc_videos'

const loadHistoryList = (): NfcRecord[] => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    return raw ? JSON.parse(raw) : []
  } catch { return [] }
}

const saveHistoryList = (list: NfcRecord[]) => {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(list)) } catch {}
}

// ── 服务器同步 ──
const prefixForType = (mode: string) => mode === 'audio' ? 'NFC音频' : mode === 'file' ? 'NFC文件' : 'NFC视频'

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
        episode_id: 0, round_index: 0,
        template_id: `nfc_${mediaType}`,
        audio_url: mediaType === 'audio' ? record.url : '',
        audio_start_time: 0, audio_duration: record.duration || 0,
        images: mediaType !== 'audio' ? [{
          media_type: mediaType, image_url: record.url,
          thumbnail_url: record.thumbnail || '',
        }] : [],
        image_transition: { type: 'static' as const, interval: 0 },
        copywriting: {
          h1: prefix, h2: record.title,
          body: `大小: ${record.size_mb.toFixed(1)}MB${record.duration ? ` · 时长: ${Math.round(record.duration)}s` : ''}`
        }
      }],
      report_style: '独白' as const
    }

    await fetch(`${API_BASE}/save-share`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
      body: JSON.stringify({
        session_id: `nfc_${Date.now()}`, report: reportData,
        cover_thumbnail: record.thumbnail || '',
        nfc_fullscreen: true, group_id: '__nfc__',
      })
    })
  } catch { /* silent */ }
}

// ── 文件选择 ──
const fileInput = ref<HTMLInputElement | null>(null)
const triggerFileSelect = () => {
  // NFC / preset 绑定流程：必须登录后再上传，避免内容绑到无主账号
  if (!authStore.isLoggedIn) {
    nextTick(() => authControlRef.value?.openPanel?.())
    return
  }
  fileInput.value?.click()
}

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

  if (activeMode.value === 'video' && !file.type.startsWith('video/')) {
    errorMsg.value = t('nfc_err_video_type'); return
  }
  if (activeMode.value === 'audio' && !file.type.startsWith('audio/')) {
    errorMsg.value = t('nfc_err_audio_type'); return
  }
  if (file.size > maxBytesForMode.value) {
    errorMsg.value = tf('nfc_err_too_large', Math.round(maxBytesForMode.value / 1024 / 1024)); return
  }

  errorMsg.value = ''
  resultUrl.value = ''
  thumbnailUrl.value = ''
  compressionInfo.value = ''
  copied.value = false

  if (activeMode.value === 'video') await uploadVideo(file)
  else if (activeMode.value === 'audio') await uploadAudio(file)
  else await uploadFile(file)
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
      isUploading.value = false; return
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
          addToHistory({
            url: sj.data.video_url, title: file.name,
            created_at: new Date().toISOString(),
            size_mb: sj.data.output_size_mb || origSizeMb,
            duration: sj.data.duration || null,
            thumbnail: sj.data.thumbnail_url || undefined, type: 'video',
          })
          break
        } else if (sj.data?.status === 'error') {
          errorMsg.value = sj.data.message || t('nfc_err_transcode'); break
        }
      } catch {
        consecutiveErrors++
        if (consecutiveErrors >= 5) { errorMsg.value = t('nfc_err_server'); break }
      }
    }
    if (!resultUrl.value && !errorMsg.value) errorMsg.value = t('nfc_err_transcode_timeout')
  } catch (err: unknown) {
    errorMsg.value = err instanceof Error ? err.message : t('nfc_err_upload')
  } finally {
    isUploading.value = false; isTranscoding.value = false; uploadProgress.value = null
  }
}

// ── 音频上传 ──
const uploadAudio = async (file: File) => {
  isUploading.value = true; uploadProgress.value = 0
  try {
    const form = new FormData()
    form.append('audio', file)
    const { text } = await xhrUpload(`${VIDEO_API_BASE}/upload-nfc-audio`, form, 'audio')
    uploadProgress.value = null
    const j = JSON.parse(text)
    if (j.status !== 'success' || !j.data?.audio_url) {
      errorMsg.value = j.message || t('nfc_err_audio_upload'); return
    }
    resultUrl.value = j.data.audio_url
    resultNfcUrl.value = buildNfcUrl('audio', j.data.audio_url, file.name, j.data.duration)
    compressionInfo.value = `${j.data.size_mb}MB${j.data.duration ? ` · ${Math.round(j.data.duration)}s` : ''}`
    addToHistory({
      url: j.data.audio_url,
      nfc_url: resultNfcUrl.value,
      title: file.name, created_at: new Date().toISOString(),
      size_mb: j.data.size_mb || file.size / (1024 * 1024),
      duration: j.data.duration || null, type: 'audio',
    })
  } catch (err: unknown) {
    errorMsg.value = err instanceof Error ? err.message : t('nfc_err_upload')
  } finally {
    isUploading.value = false; uploadProgress.value = null
  }
}

// ── 文件上传 ──
const uploadFile = async (file: File) => {
  isUploading.value = true; uploadProgress.value = 0
  try {
    const form = new FormData()
    form.append('file', file)
    const { text } = await xhrUpload(`${VIDEO_API_BASE}/upload-nfc-file`, form, 'file')
    uploadProgress.value = null
    const j = JSON.parse(text)
    if (j.status !== 'success' || !j.data?.file_url) {
      errorMsg.value = j.message || t('nfc_err_file_upload'); return
    }
    resultUrl.value = j.data.file_url
    resultNfcUrl.value = buildNfcUrl('file', j.data.file_url, file.name)
    compressionInfo.value = `${j.data.size_mb}MB`
    addToHistory({
      url: j.data.file_url,
      nfc_url: resultNfcUrl.value,
      title: file.name, created_at: new Date().toISOString(),
      size_mb: j.data.size_mb || file.size / (1024 * 1024),
      duration: null, type: 'file',
    })
  } catch (err: unknown) {
    errorMsg.value = err instanceof Error ? err.message : t('nfc_err_upload')
  } finally {
    isUploading.value = false; uploadProgress.value = null
  }
}

// ── XHR 上传（带进度）──
const UPLOAD_TIMEOUT: Record<NfcMode, number> = { video: 600000, audio: 180000, file: 300000 }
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

// ── 添加历史 + 同步 + preset 绑定 ──
const bindSucceeded = ref(false)

const addToHistory = async (record: NfcRecord) => {
  const list = loadHistoryList()
  list.unshift(record)
  if (list.length > 20) list.pop()
  saveHistoryList(list)
  saveToServer(record)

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
    copied.value = true; setTimeout(() => { copied.value = false }, 2000)
  } catch {
    const input = document.createElement('input')
    input.value = url
    document.body.appendChild(input); input.select()
    document.execCommand('copy'); document.body.removeChild(input)
    copied.value = true; setTimeout(() => { copied.value = false }, 2000)
  }
}

const uploadAgain = () => {
  resultUrl.value = ''; resultNfcUrl.value = ''; thumbnailUrl.value = ''
  compressionInfo.value = ''; errorMsg.value = ''; copied.value = false
}

const isBusy = computed(() => isUploading.value || isTranscoding.value)

// 上传页不再需要检查 UID 状态：Landing 已经处理过
onMounted(() => {
  if (nfcUid.value && !localStorage.getItem('pianyu_active_preset')) {
    localStorage.setItem('pianyu_active_preset', nfcUid.value)
  }
})
</script>

<template>
  <div class="nfc-upload-page" :class="themeStore.isDark ? 'is-dark' : 'is-light'">

    <!-- 微信提示 -->
    <div v-if="!bindSucceeded && isWeChat" class="nfc-wechat-block">
      <div class="nfc-wechat-icon">&#x1F6AB;</div>
      <h2>{{ t('nfc_wechat_open') }}</h2>
      <p>{{ t('nfc_wechat_unsupported') }}</p>
      <p class="nfc-wechat-hint">{{ t('nfc_wechat_instruction') }}</p>
    </div>

    <!-- 绑定成功覆盖层 -->
    <div v-if="bindSucceeded" class="nfc-bind-success">
      <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="#6B9B6A" stroke-width="2">
        <circle cx="12" cy="12" r="10"/><polyline points="9 12 11 14 15 10"/>
      </svg>
      <p>绑定成功！</p>
      <span>正在跳转到内容...</span>
    </div>

    <template v-else-if="!isWeChat">
      <!-- Header -->
      <header class="nfc-header">
        <button class="nfc-back-btn" @click="goBack">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
            <polyline points="15 18 9 12 15 6"/>
          </svg>
        </button>
        <h1 class="nfc-title">NFC · {{ modeLabel }}</h1>
        <AuthControl ref="authControlRef" class="nfc-auth-slot" />
        <button class="nfc-history-btn" @click="router.push({ name: 'nfcHistory' })" title="上传记录">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M12 8v4l3 3"/><circle cx="12" cy="12" r="10"/>
          </svg>
        </button>
      </header>

      <!-- UID 绑定提示条 -->
      <div v-if="nfcUid" class="nfc-uid-banner">
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="2" y="7" width="20" height="14" rx="2"/><path d="M16 7V5a2 2 0 0 0-4 0v2"/></svg>
        正在为 NFC 卡片绑定内容
      </div>

      <main class="nfc-main">
        <!-- 上传区 -->
        <section class="nfc-upload-section">
          <p class="nfc-desc">
            <template v-if="activeMode === 'video'">{{ t('nfc_desc_video') }}</template>
            <template v-else-if="activeMode === 'audio'">{{ t('nfc_desc_audio') }}</template>
            <template v-else>{{ t('nfc_desc_file') }}</template>
          </p>

          <input ref="fileInput" type="file" :accept="acceptForMode" style="display:none" @change="handleFileSelect" />

          <!-- 上传区域（未上传 / 上传中） -->
          <div v-if="!resultUrl" class="nfc-dropzone" :class="{ busy: isBusy }" @click="!isBusy && triggerFileSelect()">
            <div class="nfc-dropzone-icon">
              <svg v-if="!isBusy" width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
                <polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/>
              </svg>
              <div v-else class="nfc-spinner"></div>
            </div>

            <div v-if="!isBusy" class="nfc-dropzone-text">
              {{ activeMode === 'audio' ? t('nfc_btn_select_audio') : activeMode === 'file' ? t('nfc_btn_select_file') : t('nfc_btn_select_video') }}
            </div>

            <!-- 进度 -->
            <template v-if="uploadProgress !== null">
              <div class="nfc-progress-label">{{ tf('nfc_progress_uploading', uploadProgress) }}</div>
              <div class="nfc-progress-track">
                <div class="nfc-progress-fill" :style="{ width: uploadProgress + '%' }"></div>
              </div>
            </template>

            <!-- 转码 -->
            <div v-if="isTranscoding" class="nfc-dropzone-hint">{{ t('nfc_transcoding_hint') }}</div>
          </div>

          <!-- 错误 -->
          <div v-if="errorMsg" class="nfc-error">{{ errorMsg }}</div>

          <!-- 上传成功 -->
          <div v-if="resultUrl" class="nfc-result">
            <div class="nfc-result-badge">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="20 6 9 17 4 12"/></svg>
              {{ t('nfc_upload_done') }}
            </div>

            <!-- 视频预览 -->
            <video
              v-if="activeMode === 'video'"
              :src="resultUrl"
              :poster="thumbnailUrl || undefined"
              controls autoplay playsinline
              class="nfc-preview-video"
            ></video>

            <!-- 音频预览 -->
            <audio
              v-else-if="activeMode === 'audio'"
              :src="resultUrl"
              controls autoplay
              class="nfc-preview-audio"
            ></audio>

            <!-- 文件信息 -->
            <div v-else class="nfc-file-card">
              <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
                <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/>
                <polyline points="14 2 14 8 20 8"/>
              </svg>
              <span>{{ t('nfc_file_uploaded') }}</span>
            </div>

            <div v-if="compressionInfo" class="nfc-compression">{{ compressionInfo }}</div>

            <!-- URL 复制区 -->
            <div class="nfc-url-row">
              <input
                :value="resultNfcUrl || resultUrl"
                readonly class="nfc-url-input"
              />
              <button class="nfc-copy-btn" @click="copyUrl(resultNfcUrl || resultUrl)">
                {{ copied ? t('nfc_copied') : t('nfc_copy_link') }}
              </button>
            </div>

            <p class="nfc-hint">
              <template v-if="activeMode === 'video'">{{ t('nfc_hint_video') }}</template>
              <template v-else-if="activeMode === 'audio'">{{ t('nfc_hint_audio') }}</template>
              <template v-else>{{ t('nfc_hint_file') }}</template>
            </p>

            <!-- 成功后操作 -->
            <div class="nfc-success-actions">
              <button class="nfc-action-secondary" @click="uploadAgain">{{ t('nfc_btn_upload_again') }}</button>
              <button class="nfc-action-primary" @click="router.push({ name: 'nfcHistory' })">{{ t('nfc_btn_view_history') }}</button>
            </div>
          </div>
        </section>
      </main>
    </template>
  </div>
</template>

<style scoped>
/* ── 页面 ── */
.nfc-upload-page {
  min-height: 100dvh;
  padding: 0 1rem 3rem;
  font-family: "Source Han Sans CN", "Noto Sans CJK SC", "Microsoft YaHei", -apple-system, sans-serif;
}
.is-light.nfc-upload-page { background: #F0E9DF; color: #2C2218; }
.is-dark.nfc-upload-page  { background: #1C1410; color: #F7F3EE; }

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
.is-dark .nfc-back-btn, .is-dark .nfc-history-btn { color: #C4A882; }
.is-dark .nfc-back-btn:hover, .is-dark .nfc-history-btn:hover { background: rgba(196,168,130,0.12); }

.nfc-title {
  flex: 1; font-size: 1.2rem; font-weight: 700; margin: 0;
}
.is-light .nfc-title { color: #2C2218; }
.is-dark .nfc-title  { color: #F7F3EE; }

/* ── UID banner ── */
.nfc-uid-banner {
  display: flex; align-items: center; gap: 0.45rem;
  font-size: 0.8rem; font-weight: 600;
  padding: 0.45rem 0.85rem; border-radius: 10px;
  margin-bottom: 1rem; max-width: 460px;
  margin-left: auto; margin-right: auto;
}
.is-light .nfc-uid-banner { background: rgba(61,46,31,0.08); color: #5C4033; }
.is-dark .nfc-uid-banner  { background: rgba(196,168,130,0.12); color: #C4A882; }

/* ── Main ── */
.nfc-main { max-width: 460px; margin: 0 auto; }

/* ── 描述文字 ── */
.nfc-desc {
  font-size: 0.88rem; line-height: 1.6; margin: 0 0 1.25rem;
}
.is-light .nfc-desc { color: #7A6B5D; }
.is-dark .nfc-desc  { color: rgba(247,243,238,0.5); }

/* ── 上传区域 ── */
.nfc-dropzone {
  width: 100%; min-height: 160px;
  display: flex; flex-direction: column; align-items: center; justify-content: center;
  gap: 0.6rem; border-radius: 16px; border: 2px dashed;
  cursor: pointer; padding: 2rem 1rem;
  transition: border-color 0.15s, background 0.15s;
}
.nfc-dropzone.busy { cursor: default; }

.is-light .nfc-dropzone { border-color: rgba(61,46,31,0.2); background: rgba(255,255,255,0.6); }
.is-light .nfc-dropzone:not(.busy):hover { border-color: rgba(61,46,31,0.4); background: #FFFFFF; }
.is-dark .nfc-dropzone { border-color: rgba(255,255,255,0.15); background: rgba(255,255,255,0.03); }
.is-dark .nfc-dropzone:not(.busy):hover { border-color: rgba(255,255,255,0.3); background: rgba(255,255,255,0.06); }

.nfc-dropzone-icon {
  width: 52px; height: 52px; border-radius: 50%;
  display: flex; align-items: center; justify-content: center;
}
.is-light .nfc-dropzone-icon { background: #EDE4D8; color: #6B4E37; }
.is-dark .nfc-dropzone-icon  { background: rgba(255,255,255,0.08); color: rgba(247,243,238,0.7); }

.nfc-dropzone-text {
  font-size: 0.95rem; font-weight: 600;
}
.is-light .nfc-dropzone-text { color: #2C2218; }
.is-dark .nfc-dropzone-text  { color: #F7F3EE; }

.nfc-dropzone-hint { font-size: 0.8rem; }
.is-light .nfc-dropzone-hint { color: rgba(44,34,24,0.5); }
.is-dark .nfc-dropzone-hint  { color: rgba(247,243,238,0.45); }

/* ── 进度条 ── */
.nfc-progress-label { font-size: 0.82rem; opacity: 0.65; }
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

/* ── Spinner ── */
.nfc-spinner {
  width: 22px; height: 22px; border: 2.5px solid transparent;
  border-top-color: currentColor; border-radius: 50%;
  animation: nfc-spin 0.8s linear infinite;
}
@keyframes nfc-spin { to { transform: rotate(360deg); } }

/* ── 错误 ── */
.nfc-error {
  margin-top: 0.9rem; padding: 0.65rem 0.9rem; border-radius: 10px;
  font-size: 0.85rem;
}
.is-light .nfc-error { background: rgba(180,67,42,0.08); color: #B5432A; }
.is-dark .nfc-error  { background: rgba(255,100,80,0.1); color: #FF8877; }

/* ── 上传结果区 ── */
.nfc-result { margin-top: 1.25rem; display: flex; flex-direction: column; gap: 0.9rem; }

.nfc-result-badge {
  display: inline-flex; align-items: center; gap: 0.4rem;
  font-size: 0.85rem; font-weight: 600; padding: 0.35rem 0.75rem;
  border-radius: 20px; width: fit-content;
}
.is-light .nfc-result-badge { background: rgba(107,154,106,0.12); color: #476946; }
.is-dark .nfc-result-badge  { background: rgba(107,154,106,0.15); color: #8BBB8A; }

.nfc-preview-video {
  width: 100%; max-height: 240px; border-radius: 12px; object-fit: contain;
}
.is-light .nfc-preview-video { background: #EDE4D8; }
.is-dark .nfc-preview-video  { background: #0C0A07; }

.nfc-preview-audio { width: 100%; }

.nfc-file-card {
  display: flex; align-items: center; gap: 0.75rem;
  padding: 1rem 1.1rem; border-radius: 12px;
  font-size: 0.9rem; font-weight: 500;
}
.is-light .nfc-file-card { background: rgba(61,46,31,0.05); color: #5C4033; }
.is-dark .nfc-file-card  { background: rgba(255,255,255,0.05); color: rgba(247,243,238,0.65); }

.nfc-compression {
  font-size: 0.78rem; line-height: 1.4; word-break: break-all;
}
.is-light .nfc-compression { color: rgba(44,34,24,0.45); }
.is-dark .nfc-compression  { color: rgba(247,243,238,0.4); }

/* ── URL 行 ── */
.nfc-url-row { display: flex; gap: 0.5rem; }
.nfc-url-input {
  flex: 1; padding: 0.6rem 0.75rem; border-radius: 10px; border: 1px solid;
  font-size: 0.8rem; font-family: monospace; outline: none;
}
.is-light .nfc-url-input {
  background: #FDFBF8; border-color: rgba(61,46,31,0.15); color: #2C2218;
}
.is-dark .nfc-url-input {
  background: rgba(255,255,255,0.05); border-color: rgba(255,255,255,0.12); color: #F7F3EE;
}
.nfc-copy-btn {
  padding: 0.6rem 0.95rem; border: none; border-radius: 10px;
  font-size: 0.82rem; font-weight: 600; cursor: pointer; white-space: nowrap;
  transition: opacity 0.15s;
}
.is-light .nfc-copy-btn { background: #3D2E1F; color: #F7F3EE; }
.is-dark .nfc-copy-btn  { background: #C4A882; color: #1C1410; }

/* ── 提示文字 ── */
.nfc-hint { font-size: 0.8rem; line-height: 1.5; margin: 0; }
.is-light .nfc-hint { color: rgba(44,34,24,0.45); }
.is-dark .nfc-hint  { color: rgba(247,243,238,0.4); }

/* ── 成功后操作按钮 ── */
.nfc-success-actions {
  display: flex; gap: 0.65rem; margin-top: 0.25rem;
}
.nfc-action-secondary, .nfc-action-primary {
  flex: 1; padding: 0.75rem; border-radius: 12px;
  font-size: 0.9rem; font-weight: 600; cursor: pointer;
  border: 1px solid; transition: opacity 0.15s;
}
.nfc-action-secondary {
  background: transparent;
}
.is-light .nfc-action-secondary { border-color: rgba(61,46,31,0.2); color: #3D2E1F; }
.is-dark .nfc-action-secondary  { border-color: rgba(196,168,130,0.3); color: #C4A882; }
.is-light .nfc-action-secondary:hover { background: rgba(61,46,31,0.04); }
.is-dark .nfc-action-secondary:hover  { background: rgba(196,168,130,0.08); }

.is-light .nfc-action-primary { background: #3D2E1F; border-color: #3D2E1F; color: #F7F3EE; }
.is-dark .nfc-action-primary  { background: #C4A882; border-color: #C4A882; color: #1C1410; }
.nfc-action-primary:hover { opacity: 0.88; }

/* ── 绑定成功覆盖 ── */
.nfc-bind-success {
  position: fixed; inset: 0;
  display: flex; flex-direction: column; align-items: center; justify-content: center;
  gap: 0.8rem; z-index: 100;
}
.is-light .nfc-bind-success { background: rgba(240,233,223,0.95); }
.is-dark .nfc-bind-success  { background: rgba(28,20,16,0.95); }
.nfc-bind-success p { font-size: 1.4rem; font-weight: 700; margin: 0; }
.is-light .nfc-bind-success p { color: #476946; }
.is-dark .nfc-bind-success p  { color: #8BBB8A; }
.nfc-bind-success span { font-size: 0.9rem; }
.is-light .nfc-bind-success span { color: rgba(44,34,24,0.5); }
.is-dark .nfc-bind-success span  { color: rgba(247,243,238,0.5); }

/* ── 微信提示 ── */
.nfc-wechat-block {
  display: flex; flex-direction: column; align-items: center;
  justify-content: center; min-height: 65vh; text-align: center; padding: 2rem;
}
.nfc-wechat-icon { font-size: 3rem; margin-bottom: 1rem; }
.nfc-wechat-block h2 { font-size: 1.3rem; margin: 0 0 0.5rem; }
.nfc-wechat-block p { font-size: 0.9rem; opacity: 0.6; margin: 0.3rem 0; }
.nfc-wechat-hint { margin-top: 1rem !important; opacity: 0.8 !important; font-weight: 500; }
</style>
