<script setup lang="ts">
import { ref, computed, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { useThemeStore } from '@/stores/theme'
import { VIDEO_API_BASE } from '@/constants/api'

const router = useRouter()
const themeStore = useThemeStore()

// ── 微信检测 ──
const isWeChat = /MicroMessenger/i.test(navigator.userAgent)

// ── 上传状态 ──
const uploadProgress = ref<number | null>(null)
const isUploading = ref(false)
const isTranscoding = ref(false)
const errorMsg = ref('')

// ── 结果 ──
const videoUrl = ref('')
const thumbnailUrl = ref('')
const compressionInfo = ref('')
const copied = ref(false)

// ── 历史记录 ──
interface NfcVideoRecord {
  url: string
  title: string
  created_at: string
  size_mb: number
  duration: number | null
  thumbnail?: string
}

const STORAGE_KEY = 'pianyu_nfc_videos'
const historyList = ref<NfcVideoRecord[]>([])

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

const removeHistory = (idx: number) => {
  historyList.value.splice(idx, 1)
  saveHistory()
}

// ── 文件选择 + 上传 ──
const fileInput = ref<HTMLInputElement | null>(null)

const triggerFileSelect = () => {
  fileInput.value?.click()
}

const VIDEO_MAX_BYTES = 500 * 1024 * 1024 // 500MB

const handleFileSelect = async (e: Event) => {
  const input = e.target as HTMLInputElement
  const file = input.files?.[0]
  if (!file) return
  input.value = '' // reset for re-selection

  if (!file.type.startsWith('video/')) {
    errorMsg.value = '请选择视频文件'
    return
  }
  if (file.size > VIDEO_MAX_BYTES) {
    errorMsg.value = `视频不能超过 ${VIDEO_MAX_BYTES / 1024 / 1024}MB`
    return
  }

  errorMsg.value = ''
  videoUrl.value = ''
  thumbnailUrl.value = ''
  compressionInfo.value = ''
  copied.value = false

  await uploadVideo(file)
}

const uploadVideo = async (file: File) => {
  isUploading.value = true
  uploadProgress.value = 0

  try {
    const form = new FormData()
    form.append('video', file)

    // XHR upload with progress (2 min timeout)
    const { text } = await new Promise<{ status: number; text: string }>((resolve, reject) => {
      const xhr = new XMLHttpRequest()
      xhr.timeout = 120000
      xhr.upload.addEventListener('progress', (e) => {
        if (e.lengthComputable) uploadProgress.value = Math.round((e.loaded / e.total) * 100)
      })
      xhr.addEventListener('load', () => resolve({ status: xhr.status, text: xhr.responseText }))
      xhr.addEventListener('error', () => reject(new Error('网络错误，请检查网络连接')))
      xhr.addEventListener('timeout', () => reject(new Error('上传超时，请检查网络或文件大小')))
      xhr.open('POST', `${VIDEO_API_BASE}/upload-video`)
      xhr.send(form)
    })

    uploadProgress.value = null
    const j = JSON.parse(text)
    if (j.status !== 'success' || !j.data?.job_id) {
      errorMsg.value = j.message || '视频上传失败'
      isUploading.value = false
      return
    }

    // Poll transcoding status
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
          videoUrl.value = sj.data.video_url
          thumbnailUrl.value = sj.data.thumbnail_url || ''

          // Build compression info
          if (sj.data.original_size_mb && sj.data.output_size_mb) {
            const ratio = (sj.data.original_size_mb / sj.data.output_size_mb).toFixed(1)
            compressionInfo.value = `${sj.data.original_size_mb}MB → ${sj.data.output_size_mb}MB (${ratio}x压缩) ${sj.data.resolution || ''} ${sj.data.bitrate_kbps ? sj.data.bitrate_kbps + 'kbps' : ''}`
          } else {
            compressionInfo.value = `${origSizeMb.toFixed(1)}MB → 转码完成`
          }

          // Save to history
          historyList.value.unshift({
            url: sj.data.video_url,
            title: file.name,
            created_at: new Date().toISOString(),
            size_mb: sj.data.output_size_mb || origSizeMb,
            duration: sj.data.duration || null,
            thumbnail: sj.data.thumbnail_url || undefined,
          })
          if (historyList.value.length > 20) historyList.value.pop()
          saveHistory()
          break
        } else if (sj.data?.status === 'error') {
          errorMsg.value = sj.data.message || '视频转码失败'
          break
        }
      } catch {
        consecutiveErrors++
        if (consecutiveErrors >= 5) {
          errorMsg.value = '无法连接服务器，请检查网络连接后重试'
          break
        }
      }
    }

    if (!videoUrl.value && !errorMsg.value) {
      errorMsg.value = '视频转码超时，请重试'
    }
  } catch (err: unknown) {
    errorMsg.value = err instanceof Error ? err.message : '上传失败'
  } finally {
    isUploading.value = false
    isTranscoding.value = false
    uploadProgress.value = null
  }
}

const copyUrl = async (url: string) => {
  try {
    await navigator.clipboard.writeText(url)
    copied.value = true
    setTimeout(() => { copied.value = false }, 2000)
  } catch {
    // Fallback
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
  } catch {
    return ''
  }
}

const isBusy = computed(() => isUploading.value || isTranscoding.value)

onMounted(() => {
  loadHistory()
})
</script>

<template>
  <div class="nfc-video-page" :class="themeStore.isDark ? 'is-dark' : 'is-light'">
    <!-- 微信提示 -->
    <div v-if="isWeChat" class="nfc-wechat-block">
      <div class="nfc-wechat-icon">&#x1F6AB;</div>
      <h2>请在浏览器中打开</h2>
      <p>NFC 视频功能不支持微信内使用</p>
      <p class="nfc-wechat-hint">点击右上角 "..." → "在浏览器中打开"</p>
    </div>

    <template v-else>
      <!-- Header -->
      <header class="nfc-header">
        <button class="nfc-back-btn" @click="router.push('/')">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="15 18 9 12 15 6"/></svg>
        </button>
        <h1 class="nfc-title">NFC 视频</h1>
      </header>

      <main class="nfc-main">
        <!-- Upload Section -->
        <section class="nfc-upload-section">
          <p class="nfc-desc">上传视频，获取直链。将链接写入 NFC 标签，碰一碰直接播放。</p>

          <input
            ref="fileInput"
            type="file"
            accept="video/*"
            style="display: none"
            @change="handleFileSelect"
          />

          <button class="nfc-upload-btn" :disabled="isBusy" @click="triggerFileSelect">
            {{ isBusy ? '处理中...' : '选择视频' }}
          </button>

          <!-- Upload Progress -->
          <div v-if="uploadProgress !== null" class="nfc-progress-section">
            <div class="nfc-progress-label">上传中 {{ uploadProgress }}%</div>
            <div class="nfc-progress-track">
              <div class="nfc-progress-fill" :style="{ width: uploadProgress + '%' }"></div>
            </div>
          </div>

          <!-- Transcoding -->
          <div v-if="isTranscoding" class="nfc-transcoding">
            <div class="nfc-spinner"></div>
            <span>视频转码中，请勿关闭页面...</span>
          </div>

          <!-- Error -->
          <div v-if="errorMsg" class="nfc-error">{{ errorMsg }}</div>

          <!-- Result -->
          <div v-if="videoUrl" class="nfc-result">
            <div class="nfc-result-header">转码完成</div>

            <!-- Video Preview -->
            <video
              v-if="videoUrl"
              :src="videoUrl"
              :poster="thumbnailUrl || undefined"
              controls
              playsinline
              class="nfc-preview-video"
            ></video>

            <!-- Compression Info -->
            <div v-if="compressionInfo" class="nfc-compression">{{ compressionInfo }}</div>

            <!-- URL + Copy -->
            <div class="nfc-url-box">
              <input class="nfc-url-input" :value="videoUrl" readonly @click="($event.target as HTMLInputElement).select()" />
              <button class="nfc-copy-btn" @click="copyUrl(videoUrl)">
                {{ copied ? '已复制' : '复制链接' }}
              </button>
            </div>

            <p class="nfc-hint">将此链接写入 NFC 标签，手机碰一碰即可在浏览器中直接播放视频。</p>
          </div>
        </section>

        <!-- History -->
        <section v-if="historyList.length > 0" class="nfc-history-section">
          <h3 class="nfc-history-title">上传记录</h3>
          <div v-for="(item, idx) in historyList" :key="item.url + idx" class="nfc-history-item">
            <div class="nfc-history-thumb" v-if="item.thumbnail">
              <img :src="item.thumbnail" alt="" />
            </div>
            <div class="nfc-history-info">
              <div class="nfc-history-name">{{ item.title }}</div>
              <div class="nfc-history-meta">
                {{ formatDate(item.created_at) }}
                {{ item.size_mb ? ` · ${item.size_mb.toFixed(1)}MB` : '' }}
                {{ item.duration ? ` · ${Math.round(item.duration)}s` : '' }}
              </div>
            </div>
            <div class="nfc-history-actions">
              <button class="nfc-history-copy" @click="copyUrl(item.url)" title="复制链接">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>
              </button>
              <button class="nfc-history-del" @click="removeHistory(idx)" title="删除记录">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
              </button>
            </div>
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
  padding: 1rem 0;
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
.nfc-history-item {
  display: flex; align-items: center; gap: 0.7rem;
  padding: 0.6rem 0; border-bottom: 1px solid;
}
.is-dark .nfc-history-item { border-bottom-color: rgba(255,255,255,0.06); }
.is-light .nfc-history-item { border-bottom-color: rgba(0,0,0,0.06); }
.nfc-history-thumb {
  width: 48px; height: 36px; border-radius: 4px; overflow: hidden; flex-shrink: 0;
}
.nfc-history-thumb img { width: 100%; height: 100%; object-fit: cover; }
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
</style>
