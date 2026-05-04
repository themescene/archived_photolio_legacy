<script setup lang="ts">
import { ref, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { useThemeStore } from '@/stores/theme'
import { useLangStore } from '@/stores/lang'

const router = useRouter()
const themeStore = useThemeStore()
const langStore = useLangStore()
const t = (key: Parameters<typeof langStore.t>[0]) => langStore.t(key)

// ── 历史记录 ──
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
const NFC_DELETED_KEY = 'pianyu_nfc_deleted'
const NFC_PREFIXES = ['NFC视频:', 'NFC音频:', 'NFC文件:'] as const

const historyList = ref<NfcRecord[]>([])

const _getNfcDeleted = (): string[] => {
  try { return JSON.parse(localStorage.getItem(NFC_DELETED_KEY) || '[]') } catch { return [] }
}

const loadHistory = () => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (raw) historyList.value = JSON.parse(raw)
  } catch { /* silent */ }
}

const saveHistory = () => {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(historyList.value)) } catch {}
}

const removeHistory = (idx: number) => {
  const removed = historyList.value[idx]
  historyList.value.splice(idx, 1)
  saveHistory()
  if (removed?.url) {
    const deleted = _getNfcDeleted()
    deleted.push(removed.url)
    try { localStorage.setItem(NFC_DELETED_KEY, JSON.stringify(deleted.slice(-50))) } catch {}
  }
}

const loadServerHistory = async () => {
  try {
    const token = localStorage.getItem('auth_token')
    if (!token) return
    const res = await fetch('/api/user/shares', { headers: { 'Authorization': `Bearer ${token}` } })
    if (!res.ok) return
    const json = await res.json()
    const shares = json.data?.shares || []
    const deleted = _getNfcDeleted()
    const serverRecords: NfcRecord[] = []

    for (const s of shares) {
      if (!s.is_owner) continue
      const matchedPrefix = NFC_PREFIXES.find(p => s.report_title?.startsWith(p))
      if (!matchedPrefix) continue
      try {
        const detailRes = await fetch(`/api/share/${s.share_id}`, { headers: { 'Authorization': `Bearer ${token}` } })
        if (!detailRes.ok) continue
        const detail = await detailRes.json()
        const ep = detail.data?.report?.episodes?.[0]
        if (!ep) continue

        const img = ep.images?.[0]
        let itemUrl = '', itemThumb: string | undefined
        let itemType: 'video' | 'audio' | 'file' = 'video'

        if (matchedPrefix === 'NFC音频:') {
          itemUrl = ep.audio_url || ''; itemType = 'audio'
        } else if (matchedPrefix === 'NFC文件:') {
          itemUrl = typeof img === 'string' ? img : img?.image_url || ''; itemType = 'file'
        } else {
          itemUrl = typeof img === 'string' ? img : img?.image_url || ''
          itemThumb = typeof img === 'object' ? img?.thumbnail_url : undefined
          itemType = 'video'
        }
        if (!itemUrl || deleted.includes(itemUrl)) continue
        if (historyList.value.some(h => h.url === itemUrl)) continue

        serverRecords.push({
          url: itemUrl, title: ep.copywriting?.h2 || s.report_title.replace(matchedPrefix + ' ', ''),
          created_at: s.created_at, size_mb: 0, duration: null,
          thumbnail: itemThumb, type: itemType,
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

// ── 内联播放 ──
const playingIdx = ref<number | null>(null)
const togglePlay = (idx: number) => {
  playingIdx.value = playingIdx.value === idx ? null : idx
}

// ── 复制链接 ──
const copiedIdx = ref<number | null>(null)
const copyUrl = async (url: string, idx: number) => {
  try {
    await navigator.clipboard.writeText(url)
  } catch {
    const input = document.createElement('input')
    input.value = url
    document.body.appendChild(input); input.select()
    document.execCommand('copy'); document.body.removeChild(input)
  }
  copiedIdx.value = idx
  setTimeout(() => { copiedIdx.value = null }, 2000)
}

const formatDate = (iso: string) => {
  try {
    const d = new Date(iso)
    return `${d.getMonth() + 1}/${d.getDate()} ${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`
  } catch { return '' }
}

const typeLabel = (type?: string) =>
  type === 'audio' ? t('nfc_type_audio') : type === 'file' ? t('nfc_type_file') : t('nfc_type_video')

onMounted(() => {
  loadHistory()
  loadServerHistory()
})
</script>

<template>
  <div class="nfc-history-page" :class="themeStore.isDark ? 'is-dark' : 'is-light'">
    <!-- Header -->
    <header class="nfc-header">
      <button class="nfc-back-btn" @click="router.push({ name: 'nfcVideo' })">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
          <polyline points="15 18 9 12 15 6"/>
        </svg>
      </button>
      <h1 class="nfc-title">{{ t('nfc_history_title') }}</h1>
    </header>

    <main class="nfc-main">
      <!-- 空状态 -->
      <div v-if="historyList.length === 0" class="nfc-empty">
        <div class="nfc-empty-icon">
          <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
            <path d="M5 8h14M5 8a2 2 0 1 0 0-4h14a2 2 0 1 0 0 4M5 8v10a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8m-9 4h4"/>
          </svg>
        </div>
        <p class="nfc-empty-text">{{ t('nfc_history_empty') }}</p>
        <button class="nfc-empty-cta" @click="router.push({ name: 'nfcVideo' })">去上传</button>
      </div>

      <!-- 历史列表 -->
      <div v-else class="nfc-list">
        <div
          v-for="(item, idx) in historyList"
          :key="item.url + idx"
          class="nfc-history-card"
        >
          <!-- 主行 -->
          <div class="nfc-history-item" @click="togglePlay(idx)">
            <!-- 缩略图 or 类型徽章 -->
            <div v-if="item.thumbnail" class="nfc-thumb">
              <img :src="item.thumbnail" alt="" />
            </div>
            <div v-else class="nfc-type-badge">{{ typeLabel(item.type) }}</div>

            <!-- 信息 -->
            <div class="nfc-item-info">
              <div class="nfc-item-name">{{ item.title }}</div>
              <div class="nfc-item-meta">
                {{ formatDate(item.created_at) }}
                {{ item.size_mb ? ` · ${item.size_mb.toFixed(1)}MB` : '' }}
                {{ item.duration ? ` · ${Math.round(item.duration)}s` : '' }}
              </div>
            </div>

            <!-- 操作 -->
            <div class="nfc-item-actions" @click.stop>
              <button
                class="nfc-btn-icon"
                :class="{ copied: copiedIdx === idx }"
                @click="copyUrl(item.nfc_url || item.url, idx)"
                :title="t('nfc_copy_link_title')"
              >
                <svg v-if="copiedIdx !== idx" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>
                </svg>
                <svg v-else width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5">
                  <polyline points="20 6 9 17 4 12"/>
                </svg>
              </button>
              <button class="nfc-btn-icon nfc-btn-del" @click="removeHistory(idx)" :title="t('nfc_del_record')">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
                </svg>
              </button>
            </div>
          </div>

          <!-- 内联播放器 -->
          <div v-if="playingIdx === idx" class="nfc-player">
            <video
              v-if="!item.type || item.type === 'video'"
              :src="item.url" :poster="item.thumbnail || undefined"
              controls autoplay playsinline class="nfc-player-video"
            ></video>
            <audio
              v-else-if="item.type === 'audio'"
              :src="item.url" controls autoplay class="nfc-player-audio"
            ></audio>
            <div v-else class="nfc-player-file">
              <a :href="item.url" target="_blank" rel="noopener" class="nfc-dl-link">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
                  <polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/>
                </svg>
                {{ t('nfc_dl_file') }}
              </a>
            </div>
          </div>
        </div>
      </div>
    </main>
  </div>
</template>

<style scoped>
/* ── 页面 ── */
.nfc-history-page {
  min-height: 100dvh;
  padding: 0 1rem 3rem;
  font-family: "Source Han Sans CN", "Noto Sans CJK SC", "Microsoft YaHei", -apple-system, sans-serif;
}
.is-light.nfc-history-page { background: #F0E9DF; color: #2C2218; }
.is-dark.nfc-history-page  { background: #1C1410; color: #F7F3EE; }

/* ── Header ── */
.nfc-header {
  display: flex; align-items: center; gap: 0.5rem;
  padding: 1rem 0 0.75rem;
}
.nfc-back-btn {
  width: 36px; height: 36px; border-radius: 50%;
  border: none; background: none; cursor: pointer;
  display: flex; align-items: center; justify-content: center;
  flex-shrink: 0; transition: background 0.15s;
}
.is-light .nfc-back-btn { color: #3D2E1F; }
.is-light .nfc-back-btn:hover { background: rgba(61,46,31,0.08); }
.is-dark .nfc-back-btn  { color: #C4A882; }
.is-dark .nfc-back-btn:hover  { background: rgba(196,168,130,0.12); }

.nfc-title {
  flex: 1; font-size: 1.2rem; font-weight: 700; margin: 0;
}
.is-light .nfc-title { color: #2C2218; }
.is-dark .nfc-title  { color: #F7F3EE; }

/* ── Main ── */
.nfc-main { max-width: 460px; margin: 0 auto; }

/* ── 空状态 ── */
.nfc-empty {
  display: flex; flex-direction: column; align-items: center;
  justify-content: center; min-height: 50vh; gap: 1rem; text-align: center;
}
.nfc-empty-icon {
  width: 64px; height: 64px; border-radius: 50%;
  display: flex; align-items: center; justify-content: center;
}
.is-light .nfc-empty-icon { background: #EDE4D8; color: #6B4E37; }
.is-dark .nfc-empty-icon  { background: rgba(255,255,255,0.07); color: rgba(247,243,238,0.55); }

.nfc-empty-text { font-size: 0.95rem; margin: 0; }
.is-light .nfc-empty-text { color: rgba(44,34,24,0.5); }
.is-dark .nfc-empty-text  { color: rgba(247,243,238,0.4); }

.nfc-empty-cta {
  padding: 0.6rem 1.5rem; border-radius: 10px; border: none;
  font-size: 0.9rem; font-weight: 600; cursor: pointer;
}
.is-light .nfc-empty-cta { background: #3D2E1F; color: #F7F3EE; }
.is-dark .nfc-empty-cta  { background: #C4A882; color: #1C1410; }

/* ── 列表 ── */
.nfc-list { display: flex; flex-direction: column; gap: 0; }

.nfc-history-card {
  border-bottom: 1px solid;
}
.is-light .nfc-history-card { border-bottom-color: rgba(61,46,31,0.08); }
.is-dark .nfc-history-card  { border-bottom-color: rgba(255,255,255,0.06); }
.nfc-history-card:last-child { border-bottom: none; }

.nfc-history-item {
  display: flex; align-items: center; gap: 0.75rem;
  padding: 0.75rem 0; cursor: pointer;
  transition: opacity 0.15s;
}
.nfc-history-item:hover { opacity: 0.82; }

/* ── 缩略图 / 类型徽章 ── */
.nfc-thumb {
  width: 50px; height: 38px; border-radius: 6px;
  overflow: hidden; flex-shrink: 0;
}
.nfc-thumb img { width: 100%; height: 100%; object-fit: cover; }

.nfc-type-badge {
  width: 50px; height: 38px; border-radius: 6px; flex-shrink: 0;
  display: flex; align-items: center; justify-content: center;
  font-size: 0.68rem; font-weight: 700;
}
.is-light .nfc-type-badge { background: #EDE4D8; color: #6B4E37; }
.is-dark .nfc-type-badge  { background: rgba(255,255,255,0.08); color: rgba(247,243,238,0.55); }

/* ── 信息 ── */
.nfc-item-info { flex: 1; min-width: 0; }
.nfc-item-name {
  font-size: 0.88rem; font-weight: 500;
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
}
.is-light .nfc-item-name { color: #2C2218; }
.is-dark .nfc-item-name  { color: #F7F3EE; }
.nfc-item-meta { font-size: 0.75rem; margin-top: 2px; }
.is-light .nfc-item-meta { color: rgba(44,34,24,0.45); }
.is-dark .nfc-item-meta  { color: rgba(247,243,238,0.4); }

/* ── 操作按钮 ── */
.nfc-item-actions { display: flex; gap: 0.2rem; flex-shrink: 0; }
.nfc-btn-icon {
  width: 32px; height: 32px; border-radius: 8px;
  border: none; background: none; cursor: pointer;
  display: flex; align-items: center; justify-content: center;
  transition: background 0.15s, color 0.15s;
}
.is-light .nfc-btn-icon { color: rgba(44,34,24,0.4); }
.is-light .nfc-btn-icon:hover { background: rgba(61,46,31,0.08); color: #3D2E1F; }
.is-dark .nfc-btn-icon  { color: rgba(247,243,238,0.4); }
.is-dark .nfc-btn-icon:hover  { background: rgba(255,255,255,0.08); color: #F7F3EE; }
.nfc-btn-icon.copied { color: #476946 !important; }

.nfc-btn-del:hover { color: #B5432A !important; }
.is-light .nfc-btn-del:hover { background: rgba(180,67,42,0.08) !important; }
.is-dark .nfc-btn-del:hover  { background: rgba(255,100,80,0.1) !important; }

/* ── 内联播放器 ── */
.nfc-player { padding: 0.5rem 0 0.9rem; }
.nfc-player-video {
  width: 100%; max-height: 220px; border-radius: 10px; object-fit: contain;
}
.is-light .nfc-player-video { background: #EDE4D8; }
.is-dark .nfc-player-video  { background: #0C0A07; }
.nfc-player-audio { width: 100%; }
.nfc-player-file { padding: 0.4rem 0; }
.nfc-dl-link {
  display: inline-flex; align-items: center; gap: 0.4rem;
  padding: 0.5rem 1.1rem; border-radius: 10px;
  font-size: 0.88rem; font-weight: 600; text-decoration: none;
  transition: opacity 0.15s;
}
.is-light .nfc-dl-link { background: #3D2E1F; color: #F7F3EE; }
.is-dark .nfc-dl-link  { background: #C4A882; color: #1C1410; }
.nfc-dl-link:hover { opacity: 0.85; }
</style>
