<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted, watch, nextTick } from 'vue'
import { useRouter, useRoute, onBeforeRouteLeave } from 'vue-router'
import { useReportStore } from '@/stores/report'
import { useAuthStore } from '@/stores/auth'
import { useThemeStore } from '@/stores/theme'
import { useLangStore } from '@/stores/lang'
import { useCoupletStore } from '@/stores/couplet'
import type { ImageAnalysis, ShareListItem, HomeTab, GroupInfo, PresetLink } from '@/types'
import { TEMPLATES } from '@/constants/editor'
import type { StyleKey, TemplateId } from '@/constants/editor'
import { useThumbnailCache } from '@/composables/useThumbnailCache'
import { useRecorder } from '@/composables/useRecorder'
import { useSegmentEditor } from '@/composables/useSegmentEditor'
import { readSSEStream } from '@/utils/sse'
import { compressImageForUpload, canSkipCompression } from '@/utils/image'
import { API_BASE, VIDEO_API_BASE } from '@/constants/api'
import bg1 from '@/assets/bg1.jpg'
import bg2 from '@/assets/bg2.jpg'
import bg3 from '@/assets/bg3.jpg'
import CollectionCard from '@/components/CollectionCard.vue'
import GroupFolderCard from '@/components/GroupFolderCard.vue'
import ShareModal from '@/components/ShareModal.vue'
import AuthControl from '@/components/auth/AuthControl.vue'
import PageHeader from '@/components/globals/PageHeader.vue'
import Buttons from '@/components/globals/Buttons.vue'
import NewPianyuCard from '@/components/globals/NewPianyuCard.vue'
import UploadDropzone from '@/components/globals/UploadDropzone.vue'
import Notification from '@/components/globals/Notification.vue'
import MediaAiPanel from '@/components/MediaAiPanel.vue'

const router = useRouter()
const route = useRoute()
const reportStore = useReportStore()
const authStore = useAuthStore()
const themeStore = useThemeStore()
const langStore = useLangStore()
const t = (key: Parameters<typeof langStore.t>[0]) => langStore.t(key)
const STYLE_LANG_KEYS: Record<StyleKey, Parameters<typeof langStore.t>[0]> = {
  '家书': 'style_family', '独白': 'style_self', '给兄弟': 'style_bros', '给闺蜜': 'style_besties',
}
const styleLabel = (key: StyleKey) => t(STYLE_LANG_KEYS[key])
const coupletStore = useCoupletStore()

// ==================== 视图状态机 ====================
type ViewState = 'HOME' | 'UPLOAD' | 'COMPOSE'
// 通过 NFC「图文」卡片进入（?action=upload）时，setup 阶段直接落到 UPLOAD，
// 避免首屏先渲染 HOME 的「新建画匣子」全屏页造成闪烁/误以为多了一步。
const currentView = ref<ViewState>(route.query.action === 'upload' ? 'UPLOAD' : 'HOME')

// ==================== 主页 Tab ====================
const activeTab = ref<HomeTab>('personal')

// ── Tab 触摸滑动 ──
let _tabTouchStartX = 0
const TAB_ORDER: HomeTab[] = ['personal', 'activity', 'liked', 'groups']

const onTabTouchStart = (e: TouchEvent) => {
  _tabTouchStartX = e.touches[0]?.clientX ?? 0
}

const onTabTouchEnd = (e: TouchEvent) => {
  const endX = e.changedTouches[0]?.clientX ?? 0
  const diff = endX - _tabTouchStartX
  if (Math.abs(diff) < 50) return
  const idx = TAB_ORDER.indexOf(activeTab.value)
  if (diff < 0 && idx < TAB_ORDER.length - 1) {
    activeTab.value = TAB_ORDER[idx + 1]!
  } else if (diff > 0 && idx > 0) {
    activeTab.value = TAB_ORDER[idx - 1]!
  }
}

// ==================== 背景图轮播 ====================
const bgImages = [bg1, bg2, bg3]
const currentBgIndex = ref(0)
let bgTimer: number | null = null

// ==================== 用户认证（已拆分至 AuthControl 组件） ====================
const authControlRef = ref<InstanceType<typeof AuthControl> | null>(null)
const dropzoneRef = ref<InstanceType<typeof UploadDropzone> | null>(null)
const isSavingMemory = ref(false) // 登录后"正在保存您的回忆"遮罩（由 AuthControl emit 触发）
// NFC 图文直跳时隐藏上传界面直到文件选择器打开；初值同步绑定 ?action=upload
const autoPickPending = ref(route.query.action === 'upload')

// ==================== 预置链接 ====================
const activePresetId = ref<string | null>(null)

// ==================== 分享面板 ====================
const showSharePanel = ref(false)
const sharePanelItem = ref<ShareListItem | null>(null)

const openSharePanel = (share: ShareListItem, e: Event) => {
  e.stopPropagation()
  sharePanelItem.value = share
  showSharePanel.value = true
}

// ==================== 群组·画匣子 ====================
const myGroups = ref<GroupInfo[]>([])
const loadingGroups = ref(false)

const fetchGroups = async () => {
  if (!authStore.isLoggedIn) return
  loadingGroups.value = true
  try {
    const res = await fetch(`${API_BASE}/user/groups`, {
      headers: { 'Authorization': `Bearer ${authStore.token}` }
    })
    if (!res.ok) throw new Error(t('uv_fetch_groups_failed'))
    const json = await res.json()
    myGroups.value = (json.data?.groups || []).filter((g: GroupInfo) => g.group_id !== '__nfc__')
  } catch (e) {
    console.warn('获取群组列表失败', e)
  } finally {
    loadingGroups.value = false
  }
}

const onGroupShare = (groupId: string) => {
  const group = myGroups.value.find(g => g.group_id === groupId)
  if (!group) return
  sharePanelItem.value = {
    share_id: groupId,
    report_title: group.group_name,
    created_at: '',
    share_url: ''
  }
  showSharePanel.value = true
}

// 群组删除（删除当前用户在该群组中自己的画匣子）
const deleteConfirmGroupId = ref<string | null>(null)
const isGroupCreator = ref(false)

const onGroupDelete = (groupId: string) => {
  const group = myGroups.value.find(g => g.group_id === groupId)
  isGroupCreator.value = group?.my_role === 'creator'
  deleteConfirmGroupId.value = groupId
}

const cancelDeleteGroup = () => {
  deleteConfirmGroupId.value = null
}

const executeDeleteMyGroupShare = async () => {
  if (!deleteConfirmGroupId.value) return
  isDeleting.value = true
  try {
    const res = await fetch(`${API_BASE}/group/${deleteConfirmGroupId.value}/my-share`, {
      method: 'DELETE',
      headers: authStore.token ? { 'Authorization': `Bearer ${authStore.token}` } : {}
    })
    if (!res.ok) {
      const data = await res.json()
      throw new Error(data.message || t('sm_op_failed'))
    }
    deleteConfirmGroupId.value = null
    await fetchGroups()
  } catch (err: any) {
    alert(err.message || t('sm_op_failed'))
  } finally {
    isDeleting.value = false
  }
}

// ==================== 画匣子 ====================
const myShares = ref<ShareListItem[]>([])
const loadingShares = ref(false)

// 对联记录过滤（标题含"春联"或"对联"的视为活动记录）
const isCoupletShare = (s: ShareListItem) =>
  !!(s.report_title?.includes('春联') || s.report_title?.includes('对联'))
// NFC 记录过滤（NFC视频/音频/文件不在画匣子中显示）
const isNfcShare = (s: ShareListItem) =>
  !!(s.report_title?.startsWith('NFC视频:') || s.report_title?.startsWith('NFC音频:') || s.report_title?.startsWith('NFC文件:'))
const myActivities = computed(() => myShares.value.filter(isCoupletShare))
const myPersonalShares = computed(() => myShares.value.filter(s => !isCoupletShare(s) && !isNfcShare(s)))

// "我的画匣子" Tab 合并列表：个人画匣子 + 私人画匣子 + 选了"两边都放"的群组，按时间混排
type PersonalItem = { type: 'share'; data: ShareListItem; time: string } | { type: 'folder'; data: GroupInfo; time: string }
const personalItems = computed<PersonalItem[]>(() => {
  const items: PersonalItem[] = []
  for (const s of myPersonalShares.value) {
    items.push({ type: 'share', data: s, time: s.created_at || '' })
  }
  for (const g of myGroups.value) {
    if (g.is_solo || g.has_personal_pinned) {
      items.push({ type: 'folder', data: g, time: g.latest_created_at || '' })
    }
  }
  items.sort((a, b) => b.time.localeCompare(a.time))
  return items
})

// 点赞过的（他人画匣子）
const likedShares = ref<ShareListItem[]>([])
const loadingLiked = ref(false)
const fetchLikedShares = async () => {
  if (!authStore.isLoggedIn) return
  loadingLiked.value = true
  try {
    likedShares.value = await authStore.fetchMyShares('liked')
  } catch (e) {
    console.warn('获取点赞列表失败', e)
  } finally {
    loadingLiked.value = false
  }
}

// ==================== NFC 记录（localStorage + 服务器同步） ====================
interface NfcVideoRecord {
  url: string
  title: string
  created_at: string
  size_mb: number
  duration: number | null
  thumbnail?: string
  type?: 'video' | 'audio' | 'file'
}

const NFC_STORAGE_KEY = 'pianyu_nfc_videos'
const NFC_DELETED_KEY = 'pianyu_nfc_deleted'
const nfcVideoList = ref<NfcVideoRecord[]>([])
const nfcCopiedIdx = ref<number | null>(null)
const nfcPlayingUrl = ref<string | null>(null)
const nfcPlayingType = ref<string>('video')

const _getNfcDeleted = (): string[] => {
  try { return JSON.parse(localStorage.getItem(NFC_DELETED_KEY) || '[]') } catch { return [] }
}

const loadNfcVideos = () => {
  try {
    const raw = localStorage.getItem(NFC_STORAGE_KEY)
    nfcVideoList.value = raw ? JSON.parse(raw) : []
  } catch { /* silent */ }
  // 异步从服务器同步 NFC 记录
  loadNfcFromServer()
}

const NFC_PREFIXES_MAP: Record<string, 'video' | 'audio' | 'file'> = {
  'NFC视频:': 'video', 'NFC音频:': 'audio', 'NFC文件:': 'file',
}

const loadNfcFromServer = async () => {
  try {
    const token = localStorage.getItem('auth_token')
    if (!token) return
    const res = await fetch(`${API_BASE}/user/shares`, {
      headers: { 'Authorization': `Bearer ${token}` }
    })
    if (!res.ok) return
    const json = await res.json()
    const shares = json.data?.shares || []
    const deleted = _getNfcDeleted()
    const serverRecords: NfcVideoRecord[] = []

    for (const s of shares) {
      if (!s.is_owner) continue  // 只展示自己创建的 NFC 记录
      const prefix = Object.keys(NFC_PREFIXES_MAP).find(p => s.report_title?.startsWith(p))
      if (!prefix) continue
      try {
        const dr = await fetch(`${API_BASE}/share/${s.share_id}`, {
          headers: { 'Authorization': `Bearer ${token}` }
        })
        if (!dr.ok) continue
        const detail = await dr.json()
        const ep = detail.data?.report?.episodes?.[0]
        if (!ep) continue
        const img = ep.images?.[0]
        const itemType = NFC_PREFIXES_MAP[prefix]
        let itemUrl = ''
        let itemThumb: string | undefined
        if (itemType === 'audio') {
          itemUrl = ep.audio_url || ''
        } else {
          itemUrl = typeof img === 'string' ? img : img?.image_url || ''
          if (itemType === 'video') itemThumb = typeof img === 'object' ? img?.thumbnail_url : undefined
        }
        if (!itemUrl) continue
        if (deleted.includes(itemUrl)) continue
        if (nfcVideoList.value.some(h => h.url === itemUrl)) continue
        serverRecords.push({
          url: itemUrl, title: ep.copywriting?.h2 || s.report_title.replace(prefix + ' ', ''),
          created_at: s.created_at, size_mb: 0, duration: null, thumbnail: itemThumb, type: itemType,
        })
      } catch { /* skip */ }
    }
    if (serverRecords.length > 0) {
      nfcVideoList.value.push(...serverRecords)
      nfcVideoList.value.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
      if (nfcVideoList.value.length > 20) nfcVideoList.value.length = 20
      try { localStorage.setItem(NFC_STORAGE_KEY, JSON.stringify(nfcVideoList.value)) } catch {}
    }
  } catch { /* silent */ }
}

const removeNfcVideo = (idx: number) => {
  const removed = nfcVideoList.value[idx]
  nfcVideoList.value.splice(idx, 1)
  try {
    localStorage.setItem(NFC_STORAGE_KEY, JSON.stringify(nfcVideoList.value))
    // 加入黑名单防止服务器同步重新添加
    if (removed?.url) {
      const deleted = _getNfcDeleted()
      deleted.push(removed.url)
      localStorage.setItem(NFC_DELETED_KEY, JSON.stringify(deleted.slice(-50)))
    }
  } catch { /* silent */ }
}

const copyNfcUrl = async (url: string, idx: number) => {
  try {
    await navigator.clipboard.writeText(url)
  } catch {
    const el = document.createElement('input')
    el.value = url
    document.body.appendChild(el)
    el.select()
    document.execCommand('copy')
    document.body.removeChild(el)
  }
  nfcCopiedIdx.value = idx
  setTimeout(() => { nfcCopiedIdx.value = null }, 2000)
}

const formatNfcDate = (iso: string) => {
  try {
    const d = new Date(iso)
    return `${d.getMonth() + 1}/${d.getDate()} ${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`
  } catch { return '' }
}

// ==================== 预置链接管理 ====================
const PRESET_LIST_KEY = 'pianyu_preset_list'
const PRESET_COPIED_KEY = 'pianyu_preset_copied_ids'
const presetList = ref<PresetLink[]>([])
const presetLoading = ref(false)
// 持久化"已复制"状态（用于NFC批量烧录时追踪哪些链接已写入卡片）
const presetCopiedIds = ref<Set<string>>((() => {
  try {
    const stored = localStorage.getItem(PRESET_COPIED_KEY)
    return new Set<string>(stored ? JSON.parse(stored) : [])
  } catch { return new Set<string>() }
})())
const presetBatchCount = ref(3)
const presetShowBatchInput = ref(false)
const showUploadMoreModes = ref(true)

const loadPresets = async () => {
  if (!authStore.isLoggedIn) return
  presetLoading.value = true
  try {
    const res = await fetch(`${API_BASE}/presets/mine`, {
      headers: { 'Authorization': `Bearer ${authStore.token}` }
    })
    if (!res.ok) return
    const json = await res.json()
    presetList.value = (json.data?.presets || []).sort(
      (a: PresetLink, b: PresetLink) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
    )
    try { localStorage.setItem(PRESET_LIST_KEY, JSON.stringify(presetList.value)) } catch { /* silent */ }
  } catch { /* silent */ } finally {
    presetLoading.value = false
  }
}

const createPresets = async (count: number) => {
  if (!authStore.isLoggedIn) return
  try {
    const res = await fetch(`${API_BASE}/presets`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${authStore.token}`
      },
      body: JSON.stringify({ count })
    })
    if (!res.ok) return
    const json = await res.json()
    const newPresets: PresetLink[] = json.data?.presets || []
    presetList.value.unshift(...newPresets)
    try { localStorage.setItem(PRESET_LIST_KEY, JSON.stringify(presetList.value)) } catch { /* silent */ }
  } catch { /* silent */ }
}

const copyPresetUrl = async (presetId: string) => {
  const url = `${window.location.origin}/p/${presetId}`
  try {
    await navigator.clipboard.writeText(url)
  } catch {
    const el = document.createElement('input')
    el.value = url
    document.body.appendChild(el)
    el.select()
    document.execCommand('copy')
    document.body.removeChild(el)
  }
  presetCopiedIds.value.add(presetId)
  try { localStorage.setItem(PRESET_COPIED_KEY, JSON.stringify([...presetCopiedIds.value])) } catch { /* silent */ }
}

const deletePreset = async (presetId: string) => {
  if (!authStore.isLoggedIn) return
  try {
    const res = await fetch(`${API_BASE}/preset/${presetId}`, {
      method: 'DELETE',
      headers: { 'Authorization': `Bearer ${authStore.token}` }
    })
    if (!res.ok) return
    presetList.value = presetList.value.filter(p => p.preset_id !== presetId)
    try { localStorage.setItem(PRESET_LIST_KEY, JSON.stringify(presetList.value)) } catch { /* silent */ }
  } catch { /* silent */ }
}

const viewPresetContent = (shareId: string) => {
  router.push(`/share/${shareId}`)
}

const unbindPreset = async (presetId: string) => {
  if (!authStore.isLoggedIn) return
  if (!window.confirm(t('confirm_unbind'))) return
  try {
    await fetch(`${API_BASE}/preset/${presetId}/unbind`, {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${authStore.token}` }
    })
    const target = presetList.value.find(p => p.preset_id === presetId)
    if (target) {
      target.status = 'empty'
      target.bound_share_id = null
      try { localStorage.setItem(PRESET_LIST_KEY, JSON.stringify(presetList.value)) } catch { /* silent */ }
    }
    router.push(`/?preset=${presetId}`)
  } catch { /* silent */ }
}

// 删除画匣子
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
    const res = await fetch(`${API_BASE}/share/${deleteConfirmId.value}`, {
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

// ==================== 取消点赞（移除"我赞过的"） ====================
const unlikeShare = async (shareId: string, e: Event) => {
  e.stopPropagation()
  if (!confirm(t('confirm_unlike'))) return
  try {
    const res = await fetch(`${API_BASE}/share/${shareId}/unlike`, {
      method: 'DELETE',
      headers: authStore.token ? { 'Authorization': `Bearer ${authStore.token}` } : {}
    })
    if (!res.ok) {
      const data = await res.json()
      throw new Error(data.message || '移除失败')
    }
    likedShares.value = likedShares.value.filter(s => s.share_id !== shareId)
  } catch (err: any) {
    alert(err.message || '移除失败')
  }
}

// ==================== IndexedDB 缩略图缓存 ====================
const { getThumb, cacheShareThumbnails } = useThumbnailCache()

const fetchShares = async () => {
  if (!authStore.isLoggedIn) return
  loadingShares.value = true
  try {
    const shares = await authStore.fetchMyShares('personal')

    // Phase 1: 从 IndexedDB 取缓存（同步快速）
    const resolved: ShareListItem[] = []
    const needsCache: ShareListItem[] = []
    for (const share of shares) {
      if (share.cover_image) {
        const cached = await getThumb(share.share_id)
        if (cached) {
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

    // Phase 2: 后台静默下载压缩未缓存的缩略图（无遮罩）
    if (needsCache.length > 0) {
      cacheShareThumbnails(needsCache, (shareId, localUrl) => {
        const idx = myShares.value.findIndex(s => s.share_id === shareId)
        if (idx >= 0) myShares.value[idx] = { ...myShares.value[idx], cover_image: localUrl } as ShareListItem
      })
    }
  } catch (e) {
    console.warn('获取分享列表失败', e)
  } finally {
    loadingShares.value = false
  }
}

// ==================== 媒体选择 & AI分析 ====================
interface SelectedMedia { file: File; type: 'image' | 'video'; previewUrl: string }

const selectedMediaFiles = ref<SelectedMedia[]>([])
const additionalMediaItems = ref<{
  url: string
  media_type: 'image' | 'video'
  display_order: number
  thumbnailUrl?: string
  description?: string
  tags?: string[]
  duration?: number
}[]>([])
const _additionalMediaUploadPromise = ref<Promise<void> | null>(null)
let _uploadLockedSessionId = ''
/** 视频正在服务器处理（转码+提帧+AI分析）时为 true，完成/失败后置 false */
const isVideoUploading = ref(false)
/** 视频上传/转码失败标记，阻止点击"完成"——用户必须重新上传或删除视频 */
const videoUploadFailed = ref(false)
const imageAnalysis = ref<ImageAnalysis | null>(null)
const showMediaHint = ref(false)
// 是否本次只上传了视频（无真实图片）——用于标记视频中间帧为封面专用
const _onlyVideosUploaded = ref(false)

const handleMediaSelect = async (event: Event) => {
  autoPickPending.value = false
  const target = event.target as HTMLInputElement
  const files = Array.from(target.files || [])
  if (files.length === 0) return

  // 清理旧预览 URL 和错误状态
  selectedMediaFiles.value.forEach(m => URL.revokeObjectURL(m.previewUrl))
  selectedMediaFiles.value = []
  additionalMediaItems.value = []
  imageAnalysis.value = null
  videoUploadFailed.value = false
  errorMessage.value = ''

  selectedMediaFiles.value = files.map(f => ({
    file: f,
    type: f.type.startsWith('video/') ? 'video' : 'image' as 'image' | 'video',
    previewUrl: URL.createObjectURL(f)
  }))

  // 记录本次是否只上传了视频（无真实图片），用于后续标记封面帧
  _onlyVideosUploaded.value = files.every(f => f.type.startsWith('video/'))

  // 进入 COMPOSE 视图（MediaAiPanel 挂载后会自动分析第一个媒体）
  currentView.value = 'COMPOSE'

  // Task 1 fix: 有 pendingGroupId 时默认"两边都放"
  if (reportStore.pendingGroupId && folderMode.value === 'personal') {
    folderMode.value = 'both'
    reportStore.personalPinned = true
  }

  // 确保 rounds 不为空（即使只上传视频），让 generateReport 不会因 rounds.length===0 报错
  if (!reportStore.currentRound) {
    reportStore.initNewRound()
  }

  const firstImageItem = selectedMediaFiles.value.find(m => m.type === 'image')
  const firstImageIdx = selectedMediaFiles.value.findIndex(m => m.type === 'image')

  // 兜底：预设 imageFiles，供 analyzeImage 失败时 processCurrentRound 直接上传
  if (firstImageItem) {
    reportStore.setCurrentImages([firstImageItem.file])
  }

  // 后台上传额外媒体（MediaAiPanel 负责通过 analyzeImage 上传并分析第一张图）
  _additionalMediaUploadPromise.value = _uploadAdditionalMedia(firstImageIdx)
}

const VIDEO_MAX_BYTES = 500 * 1024 * 1024 // 500MB
const VIDEO_WARN_BYTES = 50 * 1024 * 1024  // >50MB 提示上传可能较慢

/** 视频上传进度 0-100（null = 不在上传阶段） */
const videoUploadProgress = ref<number | null>(null)
/** 视频压缩信息（转码完成后显示） */
const videoCompressionInfo = ref('')

/** XHR 上传，支持 progress 事件，返回 {status, text} */
const _xhrUploadVideo = (url: string, form: FormData, signal: AbortSignal): Promise<{status: number, text: string}> => {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    xhr.upload.addEventListener('progress', (e) => {
      if (e.lengthComputable) videoUploadProgress.value = Math.round(e.loaded / e.total * 100)
    })
    xhr.addEventListener('load', () => resolve({ status: xhr.status, text: xhr.responseText }))
    xhr.addEventListener('error', () => reject(new Error('网络错误')))
    xhr.addEventListener('abort', () => {
      const err = new Error('The user aborted a request.')
      ;(err as any).name = 'AbortError'
      reject(err)
    })
    signal.addEventListener('abort', () => xhr.abort())
    xhr.open('POST', url)
    xhr.send(form)
  })
}

// 用于取消旧上传循环：每次启动新循环时递增，旧循环检测到不匹配后退出
let _uploadGeneration = 0

/** 后台上传额外媒体文件（不阻塞 UI，遇错提示用户） */
const _uploadAdditionalMedia = async (firstImageIdx: number) => {
  const myGen = ++_uploadGeneration
  // 锁定当前 sessionId，防止视频长时间上传后 store 已重置导致 patch 到错误画匣子
  const lockedSessionId = reportStore.sessionId
  _uploadLockedSessionId = lockedSessionId

  // 在循环开始前快照文件列表，避免删除操作替换数组引用后索引偏移读取错误文件
  const snapshot = [...selectedMediaFiles.value]

  // 如果本次选择中含视频，立即置 isVideoUploading，让"完成"按钮禁用
  const hasVideos = snapshot.some(m => m.type === 'video')
  if (hasVideos) isVideoUploading.value = true

  let orderIdx = 1
  try {
    for (let i = 0; i < snapshot.length; i++) {
      if (myGen !== _uploadGeneration) return  // 被新一轮删除触发的上传取代，中止
      const item = snapshot[i]
      if (!item) continue
      if (i === firstImageIdx && item.type === 'image') continue // 已由 analyzeImage 上传

      try {
        if (item.type === 'image') {
          const useOriginal = reportStore.originalQuality && canSkipCompression(item.file)
          const imageToUpload = useOriginal ? item.file : (await compressImageForUpload(item.file)).highQuality
          const form = new FormData()
          form.append('session_id', lockedSessionId)
          form.append('image', imageToUpload)
          form.append('analyze', '0')
          const uploadUrl = reportStore.originalQuality ? `${API_BASE}/upload-image?original=true` : `${API_BASE}/upload-image`
          const res = await fetch(uploadUrl, { method: 'POST', body: form })
          if (myGen !== _uploadGeneration) return
          const j = await res.json()
          if (j.status === 'success') {
            additionalMediaItems.value.push({ url: j.data.image_url, media_type: 'image', display_order: orderIdx++ })
          }
        } else {
          const sizeMB = (item.file.size / 1024 / 1024).toFixed(1)
          if (item.file.size > VIDEO_MAX_BYTES) {
            errorMessage.value = `视频 "${item.file.name}"（${sizeMB}MB）超过 500MB 限制，请压缩后重新选择`
            continue
          }
          // >50MB 给出提示（但继续上传）
          if (item.file.size > VIDEO_WARN_BYTES) {
            errorMessage.value = langStore.tf('sm_video_large_warn', sizeMB)
          }
          const isIosWechat = /MicroMessenger/i.test(navigator.userAgent) && /iPhone/i.test(navigator.userAgent)
          // iOS 微信 WKWebView 必须先将整个 HEVC 文件读入内存才能上传，
          // 内存压力极大会冻结 JS 线程，AbortController 也无法救场。
          // 100% 必现，唯一解是拦截并引导用户改用 Safari。
          if (isIosWechat) {
            errorMessage.value = '抱歉，iPhone微信暂不支持视频上传（会卡死）。请点击右上角"..."→"在浏览器中打开"，用Safari上传视频。'
            continue
          }
          // 分两步：① 上传文件（XHR，有进度条）→ ② 轮询转码结果
          const uploadAbort = new AbortController()
          // 单个文件最多等 10 分钟（100MB 慢网络场景）
          const uploadTimeout = setTimeout(() => uploadAbort.abort(), 600_000)
          try {
            const form = new FormData()
            form.append('session_id', lockedSessionId)
            form.append('video', item.file)
            videoUploadProgress.value = 0
            const videoUrl = `${VIDEO_API_BASE}/upload-video`
            const { text } = await _xhrUploadVideo(videoUrl, form, uploadAbort.signal)
            videoUploadProgress.value = null // 进入转码阶段，进度改由"转码中"文案表示
            clearTimeout(uploadTimeout)
            const j = JSON.parse(text)
            if (j.status !== 'success' || !j.data?.job_id) {
              errorMessage.value = j.message || '视频上传失败'
              continue
            }
            // ② 轮询转码进度（最多 10 分钟，每 3 秒一次；大视频服务端压缩需要更久）
            const jobId: string = j.data.job_id
            let done = false
            for (let attempt = 0; attempt < 200; attempt++) {
              await new Promise(r => setTimeout(r, 3000))
              if (myGen !== _uploadGeneration) return
              try {
                const sr = await fetch(`${VIDEO_API_BASE}/video-status/${jobId}`)
                const sj = await sr.json()
                if (sj.data?.status === 'done') {
                  additionalMediaItems.value.push({
                    url: sj.data.video_url,
                    media_type: 'video',
                    display_order: orderIdx++,
                    thumbnailUrl: sj.data.thumbnail_url || undefined,
                    duration: sj.data.duration || undefined,
                  })
                  // 显示压缩信息
                  if (sj.data.original_size_mb && sj.data.output_size_mb) {
                    const ratio = (sj.data.original_size_mb / sj.data.output_size_mb).toFixed(1)
                    videoCompressionInfo.value = `${sj.data.original_size_mb}MB → ${sj.data.output_size_mb}MB (${ratio}x) ${sj.data.resolution || ''} ${sj.data.bitrate_kbps ? sj.data.bitrate_kbps + 'kbps' : ''}`
                    setTimeout(() => { videoCompressionInfo.value = '' }, 8000)
                  }
                  errorMessage.value = ''
                  done = true
                  break
                } else if (sj.data?.status === 'error') {
                  errorMessage.value = sj.data.message || '视频转码失败'
                  videoUploadFailed.value = true
                  done = true
                  break
                }
              } catch { /* 轮询单次网络错误，继续重试 */ }
            }
            if (!done) {
              errorMessage.value = '视频转码超时，请重试'
              videoUploadFailed.value = true
            }
          } catch (uploadErr: unknown) {
            clearTimeout(uploadTimeout)
            videoUploadFailed.value = true
            if (uploadErr instanceof Error && uploadErr.name === 'AbortError') {
              errorMessage.value = '视频上传超时，请检查网络或压缩视频后重试'
            } else {
              throw uploadErr
            }
          }
        }
      } catch (e) {
        console.warn('上传额外媒体失败:', e)
        errorMessage.value = '视频上传失败，请检查网络后重新选择文件上传'
        videoUploadFailed.value = true
      }
    }
  } finally {
    isVideoUploading.value = false
    videoUploadProgress.value = null
  }
}

const _isVideoUrl = (url: string) =>
  /\.(mp4|mov|webm|avi|mkv|3gp|m4v)(\?|$)/i.test(url)

/** 将额外媒体合并到第一个 episode 的 images 数组（仅执行一次，执行后清空列表防止重复写入） */
const _patchEpisodeWithAdditionalMedia = () => {
  if (additionalMediaItems.value.length === 0) return
  // 若 sessionId 已变更（用户开启了新的上传流程），跳过 patch 防止媒体写入错误画匣子
  if (_uploadLockedSessionId && _uploadLockedSessionId !== reportStore.sessionId) return
  const ep = reportStore.reportData?.episodes[0]
  if (!ep) return

  // 若本次只上传了视频（无真实图片），ep.images 中已有的非视频条目
  // 都是从视频中间帧提取的封面帧——标记为仅封面，不参与轮播
  if (_onlyVideosUploaded.value) {
    ep.images.forEach(img => {
      if (!_isVideoUrl(img.image_url)) {
        img.is_cover_only = true
      }
    })
  }

  ep.images = [
    ...ep.images,
    ...additionalMediaItems.value.map(m => ({
      image_url: m.url,
      display_order: m.display_order,
      media_type: m.media_type as 'image' | 'video',
      // 保存视频缩略图，供 PlayView.currentVideoPoster 使用
      ...(m.thumbnailUrl ? { thumbnail_url: m.thumbnailUrl } : {}),
    }))
  ].sort((a, b) => a.display_order - b.display_order)
  if (ep.images.length > 1 && ep.image_transition.type === 'static') {
    ep.image_transition = { type: 'dissolve', interval: 5 }
  }

  // 清空，防止二次调用重复写入（_generateReport 和 handleFinish 均可能调用此函数）
  additionalMediaItems.value = []
}

// ==================== 编辑区 ====================
// 注意：已移除 'upload' 模式 — 用户均使用实时录音，无需上传音频文件
type InputMode = 'text' | 'record'
const inputMode = ref<InputMode>('record')
const errorMessage = ref('')

// ── 文风滤镜系统 ──

// 当前激活的文风（null = 原文模式）
const activeStyle = ref<StyleKey | null>(null)
// 是否在后台报告生成完成后自动导航（供完成键触发的重新生成使用）
let _navigateWhenReady = false
// 是否正在应用文风（流式中）
const styleLoading = ref(false)
// 是否显示"查看原文"弹层
const showOriginalTextModal = ref(false)
// 用于中断正在进行的文风请求
let _styleAbort: AbortController | null = null

// ── 段落着色编辑器 ──
const editorEl = ref<HTMLDivElement | null>(null)
const {
  segments, textContent, originalText,
  genSegId, getSegDisplay,
  syncTextContent, renderEditor, setRawHtml,
  initSegmentsFromText, onSegmentEditorInput, onEditorPaste,
} = useSegmentEditor({ editorEl, activeStyle, themeStore })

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

    await readSSEStream(resp, (msg: any) => {
      if (msg.type === 'text') {
        accumulated += msg.text
        // 流式实时显示：已有内容 + 新录音流式转写
        const sep = existingText ? '\n' : ''
        textContent.value = existingText + sep + accumulated
        setRawHtml(textContent.value
          .replace(/&/g, '&amp;')
          .replace(/</g, '&lt;')
          .replace(/>/g, '&gt;')
          .replace(/\n/g, '<br>'))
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
          .map((s: string) => ({ id: genSegId(), originalContent: s, style: 'user' as const, cache: {} as Record<string, string> }))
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
    })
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

// ── 文风下拉菜单开关 ──
const styleDropdownOpen = ref(false)

// ── 画匣子设置面板 ──
const settingsPanelOpen = ref(false)
const originalQualityUsage = ref<{ used_today: number; limit: number } | null>(null)

/** 查询原图模式今日用量 */
const fetchOriginalQualityUsage = async () => {
  const token = authStore.token
  if (!token) return
  try {
    const res = await fetch(`${API_BASE}/user/original-quality-usage`, {
      headers: { Authorization: `Bearer ${token}` },
    })
    if (res.ok) {
      const json = await res.json()
      if (json.status === 'success') originalQualityUsage.value = json.data
    }
  } catch { /* 静默 */ }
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
        lang: langStore.lang,
      }),
      signal: _styleAbort.signal,
    })
    if (!resp.ok) throw new Error(`风格转换失败 (${resp.status})`)

    await readSSEStream(resp, (msg: any) => {
      if (msg.type === 'token') {
        streamAccumulated += msg.text
        // 流式更新：已缓存部分 + 正在生成的部分
        const cachedPart = alreadyDone.map(s => s.cache[style]!).join('\n')
        textContent.value = cachedPart + (cachedPart ? '\n' : '') + streamAccumulated
        // 实时显示：直接写 innerHTML，无需重建 segments
        setRawHtml(textContent.value
          .replace(/&/g, '&amp;')
          .replace(/</g, '&lt;')
          .replace(/>/g, '&gt;')
          .replace(/\n/g, '<br>'))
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
        return true  // 提前终止读取（等价于旧代码的 streamDone = true; break）
      } else if (msg.type === 'error') {
        console.warn('[Style]', msg.message)
        _styleHadError = true
      }
    })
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
  // 从 analyzeImage 的结果构造 image_tags（visual_tags + ocr_text）
  if (imageAnalysis.value) {
    reportStore.currentRound.image_tags = [{
      image_index: 0,
      ocr_text: imageAnalysis.value.ocr_text || '',
      visual_tags: imageAnalysis.value.visual_tags || [],
    }]
  } else {
    // AI 分析未完成或无图片：设置空 tags，LLM 仍可根据文本内容生成报告
    reportStore.currentRound.image_tags = [{
      image_index: 0,
      ocr_text: '',
      visual_tags: [],
    }]
  }
}

/** 查找当前 Round 对应的 Episode */
const findCurrentEp = () =>
  reportStore.reportData?.episodes.find(
    ep => (ep as any).round_index === (reportStore.currentRound?.round_index ?? 0)
  ) ?? null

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
    // 并行等待：报告生成 + 视频上传/转码
    const videoPromise = _additionalMediaUploadPromise.value?.catch(() => {}) ?? Promise.resolve()
    await Promise.all([reportStore.generateReport(), videoPromise])
    _patchEpisodeWithAdditionalMedia()
    // 将原始正文写入对应 episode 的 copywriting.original_body
    if (snapshotOriginalText) {
      const ep = findCurrentEp()
      if (ep) (ep.copywriting as any).original_body = snapshotOriginalText
    }
    if (shouldNavigate) {
      reportStore.releaseRoundFiles()
      router.push('/play')
    }
  } catch (e: any) {
    errorMessage.value = `生成回忆失败：${(e as any).message || '请重试'}`
  } finally {
    isGenerating.value = false
  }
}

// 录音相关（逻辑已提取至 useRecorder composable）
const { isRecording, recordingTime, recordingCompleted, formatRecordingTime, startRecording, stopRecording } = useRecorder({
  onAudioReady: (audioFile: File) => {
    reportStore.setCurrentAudio(audioFile)
    errorMessage.value = ''
    startImmediateASR(audioFile)
  },
  onError: (msg: string) => { errorMessage.value = msg },
})

// 将AI引导问题追加到文本框
const appendQuestion = (question: string) => {
  if (textContent.value) {
    textContent.value += '\n' + question
  } else {
    textContent.value = question
  }
}

// 删除已选媒体项
const handleRemoveMedia = (index: number) => {
  if (index < 0 || index >= selectedMediaFiles.value.length) return
  const item = selectedMediaFiles.value[index]
  if (item) URL.revokeObjectURL(item.previewUrl)
  selectedMediaFiles.value = selectedMediaFiles.value.filter((_, i) => i !== index)
  // 如果全部删除，回退到上传页面
  if (selectedMediaFiles.value.length === 0) {
    currentView.value = 'UPLOAD'
    return
  }
  // 清除旧上传结果，以正确的新文件集重新启动额外媒体上传
  // （旧的 _uploadAdditionalMedia 循环会被 _uploadGeneration 机制检测后自动退出）
  additionalMediaItems.value = []
  const newFirstIdx = selectedMediaFiles.value.findIndex(m => m.type === 'image')
  _additionalMediaUploadPromise.value = _uploadAdditionalMedia(newFirstIdx)
}

// 追加图片/视频到当前选择（"+" 按钮触发）
const handleAddMedia = async (files: File[]) => {
  for (const file of files) {
    const type: 'image' | 'video' = file.type.startsWith('video/') ? 'video' : 'image'
    const previewUrl = URL.createObjectURL(file)
    const startOrder = selectedMediaFiles.value.length  // 新项的 display_order
    selectedMediaFiles.value.push({ file, type, previewUrl })

    if (type === 'image') {
      try {
        const useOriginal = reportStore.originalQuality && canSkipCompression(file)
        const imageToUpload = useOriginal ? file : (await compressImageForUpload(file)).highQuality
        const form = new FormData()
        form.append('session_id', reportStore.sessionId)
        form.append('image', imageToUpload)
        form.append('analyze', '0')
        const uploadUrl = reportStore.originalQuality ? `${API_BASE}/upload-image?original=true` : `${API_BASE}/upload-image`
        const res = await fetch(uploadUrl, { method: 'POST', body: form })
        const j = await res.json()
        if (j.status === 'success') {
          const ep = reportStore.reportData?.episodes[0]
          if (ep) {
            // 报告已生成：直接写入 episode.images
            ep.images.push({ image_url: j.data.image_url, display_order: startOrder, media_type: 'image' })
            ep.images.sort((a, b) => a.display_order - b.display_order)
            if (ep.images.length > 1 && ep.image_transition.type === 'static') {
              ep.image_transition = { type: 'dissolve', interval: 5 }
            }
          } else {
            // 报告未生成：加入待合并列表
            additionalMediaItems.value.push({ url: j.data.image_url, media_type: 'image', display_order: startOrder })
          }
        }
      } catch (e) {
        console.error('追加图片上传失败', e)
      }
    }
    // 视频追加暂不支持（视频需要转码流程，复杂度高）
  }
}

// ==================== 完成生成 ====================
const isGenerating = ref(false)

/** 调用报告生成并自动导航，统一管理 isGenerating / errorMessage 状态 */
const _runGenerateAndNavigate = async (setup?: () => void) => {
  isGenerating.value = true
  errorMessage.value = ''
  try {
    setup?.()
    _setupRoundForGeneration()
    // 并行等待：报告生成 + 视频上传/转码（两者无数据依赖）
    // 视频结果通过 _patchEpisodeWithAdditionalMedia 在两者均完成后合并
    const videoPromise = _additionalMediaUploadPromise.value?.catch(() => {}) ?? Promise.resolve()
    await Promise.all([reportStore.generateReport(), videoPromise])
    _patchEpisodeWithAdditionalMedia()
    reportStore.releaseRoundFiles()
    router.push('/play')
  } catch (e: any) {
    errorMessage.value = e.message || '生成失败，请重试'
  } finally {
    isGenerating.value = false
  }
}

const isFinishing = ref(false) // 完成流程中，跳过退出提示

const handleFinish = async () => {
  // 按钮已被 disabled 保护，此处为防御性兜底
  if (isGenerating.value || isRecording.value || asrLoading.value || isVideoUploading.value || videoUploadFailed.value) return
  isFinishing.value = true

  // 媒体偏多时显示提示
  const hasVideo = selectedMediaFiles.value.some(m => m.type === 'video')
  const imgCount = selectedMediaFiles.value.filter(m => m.type === 'image').length
  if (hasVideo || imgCount >= 3) {
    showMediaHint.value = true
    setTimeout(() => { showMediaHint.value = false }, 4000)
  }

  // 报告已预生成（样式 tab 点击后自动生成）→ 直接用当前文字更新 episode body
  if (reportStore.reportData) {
    syncTextContent()  // 先同步 contenteditable 的最新内容
    if (!textContent.value.trim()) {
      errorMessage.value = '请先录入内容，或选择一个文风'
      return
    }
    // 直接把当前文字写入已有报告的 body，不重新触发文风滤镜
    const ep = findCurrentEp()
    if (ep) ep.copywriting.body = textContent.value
    // 并行等待视频（若还在处理），然后跳转
    if (_additionalMediaUploadPromise.value) {
      isGenerating.value = true
      await _additionalMediaUploadPromise.value.catch(() => {})
      isGenerating.value = false
    }
    _patchEpisodeWithAdditionalMedia()
    reportStore.releaseRoundFiles()
    router.push('/play')
    return
  }

  // 报告尚未生成：兜底（用户直接打字/录音后未点任何文风 tab）
  const hasText = !!textContent.value.trim()
  if (!hasText) {
    errorMessage.value = '请先录入内容，或选择一个文风'
    return
  }

  await _runGenerateAndNavigate()
}

// ==================== 返回处理 ====================
const goBack = () => {
  if (currentView.value === 'COMPOSE' || currentView.value === 'UPLOAD') {
    // 有未保存内容时，确认退出
    if (isDirty.value) {
      if (!window.confirm(t('confirm_exit'))) return
    }
    currentView.value = currentView.value === 'COMPOSE' ? 'UPLOAD' : 'HOME'
  }
}

// ==================== 文件夹选择（COMPOSE 阶段） ====================
type FolderMode = 'personal' | 'group' | 'both'
const folderMode = ref<FolderMode>('personal')
const selectedGroupForFolder = ref<string>('')

/** pending 群组名称（用于 picker 按钮显示） */
const pendingGroupForPicker = computed(() =>
  reportStore.pendingGroupId ? (reportStore.pendingGroupName || '该群组') : null
)

/** 用户主动从 select 选择群组时，更新 pendingGroupId 并重置模式 */
const onFolderGroupChange = () => {
  if (selectedGroupForFolder.value) {
    reportStore.pendingGroupId = selectedGroupForFolder.value
    const g = myGroups.value.find(g => g.group_id === selectedGroupForFolder.value)
    reportStore.pendingGroupName = g?.group_name || null
    folderMode.value = 'group'
    reportStore.personalPinned = false
  } else {
    reportStore.pendingGroupId = null
    reportStore.pendingGroupName = null
    folderMode.value = 'personal'
    reportStore.personalPinned = false
  }
}

const startCoupletGame = () => {
  coupletStore.reset()
  router.push('/couplet-game')
}

const startNfcMode = () => {
  router.push('/nfc-video')
}

// NFC UID 模式：?preset= 参数是 14 位 UID（04 开头）时，隐藏 NFC 模式按钮，防止套娃
const isNfcUidPreset = computed(() => {
  const p = route.query.preset as string | undefined
  return !!(p && /^04[0-9A-Fa-f]{12}$/i.test(p))
})

// preset 模式：未登录时拦截创建，登录后自动继续
const pendingPresetCreate = ref(false)

watch(() => authStore.isLoggedIn, (loggedIn) => {
  if (loggedIn && pendingPresetCreate.value) {
    pendingPresetCreate.value = false
    startNewPianyu()
    // 碰一碰图文流程：登录后自动接力打开文件选择器；
    // 此前 autoPickPending 因登陆面板拦截一直为 true，必须在 picker 关闭后清掉
    // 否则全屏遮罩 .auto-pick-overlay 会持续覆盖 COMPOSE 视图导致图片无法显示
    if (route.query.action === 'upload') {
      autoPickPending.value = true
      nextTick(() => {
        dropzoneRef.value?.openMediaPicker()
        const onFocus = () => {
          autoPickPending.value = false
          window.removeEventListener('focus', onFocus)
        }
        window.addEventListener('focus', onFocus)
      })
    } else {
      autoPickPending.value = false
    }
  }
})

const startNewPianyu = () => {
  // preset 模式下要求登录
  if (route.query.preset && !authStore.isLoggedIn) {
    pendingPresetCreate.value = true
    authControlRef.value?.openPanel?.()
    return
  }
  reportStore.reset()
  reportStore.initNewRound()
  selectedMediaFiles.value.forEach(m => URL.revokeObjectURL(m.previewUrl))
  selectedMediaFiles.value = []
  additionalMediaItems.value = []
  showMediaHint.value = false
  imageAnalysis.value = null
  textContent.value = ''
  errorMessage.value = ''
  folderMode.value = 'personal'
  _onlyVideosUploaded.value = false
  videoUploadFailed.value = false
  currentView.value = 'UPLOAD'
}

// ==================== 未保存退出提示 ====================
/** COMPOSE/UPLOAD 阶段且有内容变更时视为"脏"状态 */
const isDirty = computed(() => {
  if (currentView.value === 'HOME') return false
  // UPLOAD 阶段：已选择了媒体文件
  if (currentView.value === 'UPLOAD' && selectedMediaFiles.value.length > 0) return true
  // COMPOSE 阶段：有文本内容或已上传媒体
  if (currentView.value === 'COMPOSE') {
    return !!(textContent.value.trim() || selectedMediaFiles.value.length > 0)
  }
  return false
})

const _beforeUnloadHandler = (e: BeforeUnloadEvent) => {
  if (isFinishing.value) return
  e.preventDefault()
  e.returnValue = ''
}

// ── 草稿恢复（暂时禁用，媒体恢复尚不完善）──
// const savedDraft = ref(reportStore.loadDraft())
// const formatDraftTime = (ts: number) => {
//   const d = new Date(ts)
//   return d.toLocaleString('zh-CN', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })
// }
// const restoreDraft = () => { ... }  // TODO: 完善媒体恢复后重新启用

// const deleteDraft = () => {
//   reportStore.clearDraft()
//   savedDraft.value = null
// }

watch(isDirty, (dirty) => {
  if (dirty) {
    window.addEventListener('beforeunload', _beforeUnloadHandler)
  } else {
    window.removeEventListener('beforeunload', _beforeUnloadHandler)
  }
})

onBeforeRouteLeave(() => {
  if (isDirty.value && !isFinishing.value) {
    return window.confirm(t('confirm_exit'))
  }
})

// ==================== 生命周期 ====================
onMounted(() => {
  bgTimer = window.setInterval(() => {
    currentBgIndex.value = (currentBgIndex.value + 1) % bgImages.length
  }, 5000)

  loadNfcVideos()

  if (authStore.isLoggedIn) {
    fetchShares()
    fetchGroups()
  }

  // ?preset=<id> 不带 action=upload 的情况已由 router.beforeEnter 守卫拦截到 NFC 卡片页，
  // 这里只处理「从卡片页『图文』入口正常进来的 ?preset=<id>&action=upload」分支。
  const presetFromQuery = route.query.preset as string | undefined

  // NFC / preset 绑定模式每次进入都视为全新会话：清掉上一次绑定残留的
  // savedShareId / reportData / rounds（这些会经 localStorage CACHE_KEY 持久化）。
  // 否则连续绑定多张 NFC 时，PlayView.autoSaveShare 会命中旧 savedShareId 短路，
  // 导致后续 NFC 被绑到上一张的 share_id（多卡指向同一匣子）。
  // NFC 模式强制登录，本就不需要离线草稿恢复，安全。
  if (presetFromQuery) {
    reportStore.reset()
    reportStore.initNewRound()
  }

  if (route.query.action === 'upload') {
    // preset 模式下，未登录必须先登录再开始上传，避免内容绑到无主账号
    if (route.query.preset && !authStore.isLoggedIn) {
      // 未登陆时必须先撤掉直跳遮罩（z-index 9999），否则会盖住登陆面板（z-index 1000）
      autoPickPending.value = false
      pendingPresetCreate.value = true
      nextTick(() => authControlRef.value?.openPanel?.())
    } else {
      currentView.value = 'UPLOAD'
      autoPickPending.value = true
      nextTick(() => {
        dropzoneRef.value?.openMediaPicker()
        const onFocus = () => { autoPickPending.value = false; window.removeEventListener('focus', onFocus) }
        window.addEventListener('focus', onFocus)
      })
    }
  }

  // preset 模式：仅从 URL ?preset= 参数读取并写入 localStorage
  // NfcVideoView / PlayView 直接读 localStorage，无需此处恢复
  // 若 URL 无 preset 但 localStorage 有残值（上次未完成流程），清除掉
  if (presetFromQuery) {
    activePresetId.value = presetFromQuery
    localStorage.setItem('pianyu_active_preset', presetFromQuery)
  } else {
    localStorage.removeItem('pianyu_active_preset')
  }

  // 从播放页跳回来要求登录，自动打开登录面板（已登录则跳过，防止刷新后重复弹出）
  if (route.query.action === 'login') {
    if (!authStore.isLoggedIn) {
      authControlRef.value?.openPanel()
    }
    // 无论是否登录，都清掉 URL 中的 ?action=login，避免刷新后重复触发
    history.replaceState(null, '', window.location.pathname)
  }
})

onUnmounted(() => {
  if (bgTimer) clearInterval(bgTimer)
  // 录音清理由 useRecorder composable 的 onUnmounted 负责
  selectedMediaFiles.value.forEach(m => URL.revokeObjectURL(m.previewUrl))
  window.removeEventListener('beforeunload', _beforeUnloadHandler)
})

watch(() => authStore.isLoggedIn, (val) => {
  if (val) {
    fetchShares()
    fetchGroups()
  }
})

watch(activeTab, (tab) => {
  if (tab === 'activity') {
    loadNfcVideos()
    if (authStore.isLoggedIn) loadPresets()
  }
  if (tab === 'groups' && myGroups.value.length === 0) {
    fetchGroups()
  }
  if (tab === 'liked' && likedShares.value.length === 0) {
    fetchLikedShares()
  }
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

    <Notification :show-caching="false" :show-saving="isSavingMemory" />

    <!-- NFC 图文直跳遮罩：隐藏上传界面直到文件选择器弹出 -->
    <div v-if="autoPickPending" class="auto-pick-overlay"></div>

    <div class="main-content-scroll-area">
      
      <Buttons :show-back="currentView !== 'HOME'" @back="goBack">
        <AuthControl ref="authControlRef" @saving-memory="isSavingMemory = true" />
      </Buttons>

      <main v-if="currentView === 'HOME'" class="view-container home-view">

        <!-- ══ preset 模式：全屏只留「新建画匣子」（仅 URL 含 ?preset= 时触发，localStorage 残值不影响）══ -->
        <template v-if="route.query.preset">
          <div class="preset-landing-screen">
            <p class="preset-landing-hint">{{ t('preset_landing_hint') }}</p>
            <button class="preset-landing-btn" @click="startNewPianyu">{{ t('preset_landing_btn') }}</button>
            <p v-if="!authStore.isLoggedIn" class="preset-login-hint">{{ langStore.lang === 'en' ? 'Sign in to create' : '登录后即可创建' }}</p>
          </div>
        </template>

        <template v-else>
        <PageHeader />

        <!-- ══ 主页 Tab 栏（移至顶部）══ -->
        <div class="home-tabs" @touchstart="onTabTouchStart" @touchend="onTabTouchEnd">
          <button :class="{ active: activeTab === 'personal' }" @click="activeTab = 'personal'">{{ t('tab_personal') }}</button>
          <button :class="{ active: activeTab === 'activity' }" @click="activeTab = 'activity'">{{ t('tab_activity') }}</button>
          <button :class="{ active: activeTab === 'liked' }" @click="activeTab = 'liked'">{{ t('tab_liked') }}</button>
          <button :class="{ active: activeTab === 'groups' }" @click="activeTab = 'groups'">{{ t('tab_groups') }}</button>
          <a href="/about.html" class="home-tabs-about">{{ t('tab_about') }}</a>
        </div>

        <NewPianyuCard @new-pianyu="startNewPianyu" />

        <!-- ── 草稿恢复卡片（暂时禁用，媒体恢复尚不完善）── -->
        <!-- <div v-if="savedDraft" class="pending-preview-card draft-card" @click="restoreDraft">
          <button class="draft-close-btn" @click.stop="deleteDraft" aria-label="删除草稿">✕</button>
          <div class="pending-preview-inner">
            <div class="pending-badge draft-badge">草稿</div>
            <div class="pending-title">{{ savedDraft.text.slice(0, 40) || '未命名草稿' }}{{ savedDraft.text.length > 40 ? '...' : '' }}</div>
            <div class="pending-hint">{{ formatDraftTime(savedDraft.timestamp) }} · 本地缓存，更换设备或清空浏览器数据后将消失</div>
          </div>
        </div> -->

        <!-- ══ 画匣子 区域标题（旧版风格）══ -->
        <div class="section-divider-label">
          <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path d="M4 6h16M4 12h16M4 18h16"/></svg>
          <span>{{ t('section_memories') }}</span>
        </div>

        <!-- ── 我的画匣子 Tab ── -->
        <div v-show="activeTab === 'personal'" class="shares-list-flow">
          <!-- 未登录时，显示刚生成的回忆预览 -->
          <div v-if="!authStore.isLoggedIn && reportStore.reportData"
            class="pending-preview-card"
            @click="() => { reportStore.releaseRoundFiles(); router.push('/play') }">
            <div class="pending-preview-inner">
              <div class="pending-badge">{{ t('badge_unsaved') }}</div>
              <div class="pending-title">{{ reportStore.reportData.report_title || (langStore.lang === 'en' ? 'New Memory' : '新回忆') }}</div>
              <div class="pending-hint">{{ t('hint_preview_login') }}</div>
            </div>
          </div>

          <!-- 画匣子 + 私人画匣子 按时间混排 -->
          <template v-if="authStore.isLoggedIn && personalItems.length > 0">
            <template v-for="item in personalItems" :key="item.type === 'share' ? item.data.share_id : 'col-' + item.data.group_id">
              <GroupFolderCard
                v-if="item.type === 'folder'"
                :group="item.data"
                @share="onGroupShare"
                @delete="onGroupDelete"
              />
              <div v-else class="card-wrapper">
                <CollectionCard
                  :title="item.data.report_title"
                  :subtitle="item.data.subtitle || item.data.created_at?.slice(0, 10)"
                  :cover-image="item.data.cover_image"
                  @click="router.push(`/share/${item.data.share_id}`)"
                  class="item-card"
                />
                <div class="card-actions-bar">
                  <button class="card-action-btn card-share-btn" @click.stop="openSharePanel(item.data, $event)">{{ t('btn_share') }}</button>
                  <button class="card-action-btn card-delete-btn" @click.stop="confirmDeleteShare(item.data.share_id, $event)">{{ t('btn_delete') }}</button>
                </div>
              </div>
            </template>
          </template>
          <div v-else-if="!reportStore.reportData" class="empty-placeholder-list">
             <div class="dummy-card"></div>
             <div class="dummy-card"></div>
          </div>
        </div>

        <!-- ── 更多玩法 Tab ── -->
        <div v-show="activeTab === 'activity'" class="shares-list-flow">
          <!-- NFC -->
          <template v-if="nfcVideoList.length > 0">
            <div class="more-modes-section-label">NFC</div>
            <div v-for="(video, idx) in nfcVideoList" :key="video.url + idx" class="card-wrapper">
              <div class="nfc-list-card" :class="themeStore.isDark ? 'is-dark' : 'is-light'" @click="nfcPlayingUrl = video.url; nfcPlayingType = video.type || 'video'">
                <div class="nfc-list-thumb">
                  <img v-if="video.thumbnail" :src="video.thumbnail" alt="" />
                  <div v-else class="nfc-list-thumb-placeholder">
                    <span class="nfc-list-type-label">{{ video.type === 'audio' ? t('nfc_type_audio') : video.type === 'file' ? t('nfc_type_file') : t('nfc_type_video') }}</span>
                  </div>
                  <div v-if="video.type !== 'file'" class="nfc-list-play-icon">
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><polygon points="5,3 19,12 5,21"/></svg>
                  </div>
                  <div v-else class="nfc-list-play-icon">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
                  </div>
                </div>
                <div class="nfc-list-info">
                  <div class="nfc-list-title">{{ video.title }}</div>
                  <div class="nfc-list-meta">{{ formatNfcDate(video.created_at) }}{{ video.size_mb ? ` · ${video.size_mb.toFixed(1)}MB` : '' }}{{ video.duration ? ` · ${Math.round(video.duration)}s` : '' }}</div>
                </div>
              </div>
              <div class="card-actions-bar">
                <button class="card-action-btn card-share-btn" @click.stop="copyNfcUrl(video.url, idx)">{{ nfcCopiedIdx === idx ? t('btn_copied') : t('btn_copy_link') }}</button>
                <button class="card-action-btn card-delete-btn" @click.stop="removeNfcVideo(idx)">{{ t('btn_delete') }}</button>
              </div>
            </div>
          </template>

          <!-- 对联默契挑战记录：活动已过期，暂时不渲染，代码保留明年使用 -->
          <!-- <template v-if="authStore.isLoggedIn && myActivities.length > 0">
            <div v-if="nfcVideoList.length > 0" class="more-modes-section-label">{{ t('section_couplet') }}</div>
            <div v-for="share in myActivities" :key="share.share_id" class="card-wrapper">
              <CollectionCard
                :title="share.report_title"
                :subtitle="share.subtitle || share.created_at?.slice(0, 10)"
                :cover-image="share.cover_image"
                @click="router.push(`/couplet-game/${share.share_id}`)"
                class="item-card"
              />
              <div class="card-actions-bar">
                <button class="card-action-btn card-delete-btn" @click.stop="confirmDeleteShare(share.share_id, $event)">{{ t('btn_delete') }}</button>
              </div>
            </div>
          </template> -->

          <!-- 预置链接 -->
          <template v-if="authStore.isLoggedIn">
            <div class="more-modes-section-label">{{ t('section_preset') }}</div>
            <div class="preset-create-bar">
              <button class="card-action-btn card-share-btn preset-create-btn" @click="createPresets(1)">{{ t('preset_create_btn') }}</button>
              <template v-if="!presetShowBatchInput">
                <button class="card-action-btn card-share-btn preset-create-btn" @click="presetShowBatchInput = true">{{ t('preset_batch_btn') }}</button>
              </template>
              <template v-else>
                <input type="number" v-model.number="presetBatchCount" min="1" max="20" class="preset-batch-input" />
                <button class="card-action-btn card-share-btn preset-create-btn" @click="createPresets(presetBatchCount); presetShowBatchInput = false">{{ t('btn_confirm') }}</button>
                <button class="card-action-btn card-delete-btn preset-create-btn" @click="presetShowBatchInput = false">{{ t('btn_cancel') }}</button>
              </template>
            </div>
            <div v-for="preset in presetList" :key="preset.preset_id" class="card-wrapper">
              <div class="preset-list-card" :class="themeStore.isDark ? 'is-dark' : 'is-light'">
                <span class="preset-status-dot" :class="preset.status === 'filled' ? 'dot-filled' : 'dot-empty'"></span>
                <div class="nfc-list-info">
                  <div class="nfc-list-title">/p/{{ preset.preset_id }}{{ preset.label ? ` · ${preset.label}` : '' }}</div>
                  <div class="nfc-list-meta">{{ preset.status === 'filled' ? t('preset_filled') : t('preset_empty_status') }} · {{ formatNfcDate(preset.created_at) }}</div>
                </div>
              </div>
              <div class="card-actions-bar">
                <button class="card-action-btn card-share-btn" :class="{ 'btn-copied-state': presetCopiedIds.has(preset.preset_id) }" @click.stop="copyPresetUrl(preset.preset_id)">
                  {{ presetCopiedIds.has(preset.preset_id) ? t('btn_copied') : t('btn_copy_link') }}
                </button>
                <button v-if="preset.status === 'filled'" class="card-action-btn card-delete-btn" @click.stop="unbindPreset(preset.preset_id)">{{ t('btn_replace') }}</button>
                <button v-if="preset.status === 'empty'" class="card-action-btn card-delete-btn" @click.stop="deletePreset(preset.preset_id)">{{ t('btn_delete') }}</button>
              </div>
            </div>
            <div v-if="presetList.length === 0 && !presetLoading" class="preset-empty-hint">{{ t('preset_empty_hint') }}</div>
          </template>

          <div v-if="nfcVideoList.length === 0 && !authStore.isLoggedIn" class="empty-placeholder-list">
            <p class="tab-placeholder-text">{{ t('empty_content') }}</p>
          </div>
        </div>

        <!-- ── 我赞过的 Tab ── -->
        <div v-show="activeTab === 'liked'" class="shares-list-flow">
          <template v-if="authStore.isLoggedIn && likedShares.length > 0">
            <div v-for="share in likedShares" :key="share.share_id" class="card-wrapper">
              <CollectionCard
                :title="share.report_title"
                :subtitle="share.subtitle || share.created_at?.slice(0, 10)"
                :cover-image="share.cover_image"
                @click="router.push(`/share/${share.share_id}`)"
                class="item-card"
              />
              <div class="card-actions-bar">
                <button class="card-action-btn card-delete-btn" @click.stop="unlikeShare(share.share_id, $event)">{{ t('btn_remove') }}</button>
              </div>
            </div>
          </template>
          <div v-else-if="loadingLiked" class="empty-placeholder-list">
            <div class="dummy-card"></div>
            <div class="dummy-card"></div>
          </div>
          <div v-else class="empty-placeholder-list">
            <p class="tab-placeholder-text">{{ t('empty_liked') }}</p>
          </div>
        </div>

        <!-- ── 群组·画匣子 Tab ── -->
        <div v-show="activeTab === 'groups'" class="shares-list-flow">
          <template v-if="authStore.isLoggedIn && myGroups.length > 0">
            <GroupFolderCard
              v-for="group in myGroups"
              :key="group.group_id"
              :group="group"
              @share="onGroupShare"
              @delete="onGroupDelete"
            />
          </template>
          <div v-else-if="!authStore.isLoggedIn" class="empty-placeholder-list">
            <div class="dummy-card"></div>
            <div class="dummy-card"></div>
          </div>
          <div v-else class="empty-placeholder-list">
            <p class="tab-placeholder-text">{{ t('empty_groups') }}</p>
          </div>
        </div>

        </template><!-- end v-else (non-preset HOME) -->
      </main>

      <div v-if="currentView === 'UPLOAD' && reportStore.pendingGroupId" class="pending-group-notice">
        <span class="pending-group-icon"><SvgIcon name="group" size="1.2em" /></span>
        {{ langStore.lang === 'en' ? `Creating your memory for "${reportStore.pendingGroupName || 'Group'}"` : `正在为「${reportStore.pendingGroupName || '画匣子'}」创建你的画匣子` }}
        <input
          v-model="reportStore.authorDisplayName"
          class="author-name-input"
          type="text"
          :placeholder="t('author_placeholder')"
          maxlength="30"
        />
      </div>

      <UploadDropzone ref="dropzoneRef" v-if="currentView === 'UPLOAD'" @file-change="handleMediaSelect" />

      <!-- 上传页：更多玩法（NFC uid 绑定流程中整体隐藏，防止套娃） -->
      <div v-if="currentView === 'UPLOAD' && !isNfcUidPreset" class="upload-more-modes-wrapper" :class="themeStore.isDark ? 'is-dark' : 'is-light'">
        <button class="upload-more-modes-toggle" @click="showUploadMoreModes = !showUploadMoreModes">
          <span>{{ t('btn_more_modes') }}</span>
          <svg class="upload-more-modes-arrow" :class="{ open: showUploadMoreModes }" width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 8 10 12 14 8"/></svg>
        </button>
        <div v-if="showUploadMoreModes" class="upload-more-modes-list">
          <!-- NFC 模式：uid 绑定流程中隐藏，防止从画匣子再套跳 NFC，造成参数丢失 -->
          <button v-if="!isNfcUidPreset" class="upload-mode-item" @click="startNfcMode">
            <span class="upload-mode-icon"><SvgIcon name="phone" size="1.3rem" /></span>
            <div class="upload-mode-info">
              <span class="upload-mode-name">{{ t('upload_nfc_name') }}</span>
              <span class="upload-mode-desc">{{ t('upload_nfc_desc') }}</span>
            </div>
          </button>
          <!-- 对联默契挑战：活动已过期，暂时不渲染，代码保留明年使用 -->
          <!-- <button class="upload-mode-item" @click="startCoupletGame">
            <span class="upload-mode-icon"><SvgIcon name="red-envelope" size="1.3rem" /></span>
            <div class="upload-mode-info">
              <span class="upload-mode-name">{{ t('upload_couplet_name') }}</span>
              <span class="upload-mode-desc">{{ t('upload_couplet_desc') }}</span>
            </div>
          </button> -->
        </div>
      </div>

      <main v-if="currentView === 'COMPOSE'" class="view-container compose-view">
        <!-- 媒体预览 + AI引导（提取至 MediaAiPanel 组件） -->
        <MediaAiPanel
          :selected-media-files="selectedMediaFiles"
          :session-id="reportStore.sessionId"
          :is-video-uploading="isVideoUploading"
          :additional-media-items="additionalMediaItems"
          @append-question="appendQuestion"
          @analysis-change="imageAnalysis = $event"
          @remove-media="handleRemoveMedia"
          @add-media="handleAddMedia"
        />

        <div class="editor-main-card">
          <!-- ── 标签栏 + 录音状态条（同一行）── -->
          <div class="input-tab-row">
            <nav class="input-mode-tabs">
              <button v-for="mode in (['text', 'record'] as InputMode[])" :key="mode"
                @click="inputMode = mode" :class="{ 'active': inputMode === mode }" class="tab-btn"
                :disabled="asrLoading || isRecording">
                {{ mode === 'text' ? t('input_text') : t('input_record') }}
              </button>
            </nav>
            <!-- 录音控制区 —— 紧靠标签右侧 -->
            <div v-if="inputMode === 'record'" class="record-control-bar">
              <template v-if="isRecording">
                <span class="rec-live-dot"></span>
                <span class="rec-timer">{{ formatRecordingTime(recordingTime) }}</span>
                <button class="rec-action-btn" @click="stopRecording">{{ t('btn_stop') }}</button>
              </template>
              <template v-else-if="asrLoading">
                <span class="asr-inline-pulse"></span>
                <span class="rec-status-text">{{ t('text_transcribing') }}</span>
              </template>
              <template v-else-if="recordingCompleted">
                <span class="rec-done-text"><SvgIcon name="check" size="1em" /> {{ t('text_done') }}</span>
                <button class="rec-action-btn rec-rerecord" @click="startRecording">{{ t('btn_add_recording') }}</button>
              </template>
              <template v-else-if="textContent">
                <button class="rec-action-btn rec-rerecord" @click="startRecording">{{ t('btn_add_recording') }}</button>
              </template>
            </div>
          </div>

          <!-- ── 编辑区 ── -->
          <div class="editor-body">
            <!-- 录音前大按钮（录音模式、无内容、未开始时） -->
            <div v-if="inputMode === 'record' && !textContent && !isRecording && !asrLoading && !recordingCompleted"
              class="record-center-area">
              <button class="big-rec-btn" @click="startRecording" aria-label="开始录音">
                <svg width="44" height="44" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                  <rect x="9" y="2" width="6" height="12" rx="3" fill="currentColor"/>
                  <path d="M5 10a7 7 0 0 0 14 0" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" fill="none"/>
                  <line x1="12" y1="17" x2="12" y2="21" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>
                  <line x1="9" y1="21" x2="15" y2="21" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>
                </svg>
              </button>
            </div>
            <!-- ASR 转写加载条 -->
            <div v-if="asrLoading" class="asr-loading-bar">
              <span class="dot-pulse"></span>
              <span class="asr-loading-text">{{ t('asr_loading') }}</span>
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
              :data-placeholder="asrLoading ? '' : t('placeholder_text')"
            ></div>
          </div>

          <!-- ── 文风区：折叠下拉菜单 + 设置按钮 ── -->
          <div class="style-section">
            <div class="style-row">
              <div class="style-dropdown-wrapper">
                <button
                  class="style-dropdown-trigger"
                  :class="{ 'is-active': !!activeStyle }"
                  :disabled="styleLoading || isGenerating || asrLoading"
                  @click="styleDropdownOpen = !styleDropdownOpen"
                >
                  <span class="style-dropdown-label">
                    {{ t('style_label') }}{{ activeStyle ? styleLabel(activeStyle) : t('style_original') }}
                  </span>
                  <span v-if="styleLoading" class="btn-spinner"></span>
                  <span v-else class="style-dropdown-chevron">{{ styleDropdownOpen ? '▲' : '▼' }}</span>
                </button>
                <div v-if="styleDropdownOpen" class="style-dropdown-menu">
                  <button
                    class="style-dropdown-item"
                    :class="{ active: !activeStyle }"
                    @click="switchToOriginal(); styleDropdownOpen = false"
                  >{{ t('style_original') }}</button>
                  <button
                    v-for="style in (['家书','独白','给兄弟','给闺蜜'] as StyleKey[])"
                    :key="style"
                    class="style-dropdown-item"
                    :class="{ active: activeStyle === style }"
                    @click="applyStyleFilter(style); styleDropdownOpen = false"
                  >{{ styleLabel(style) }}</button>
                </div>
              </div>

              <!-- 设置按钮 -->
              <div class="settings-btn-wrapper">
                <button
                  class="settings-gear-btn"
                  :class="{ 'has-changes': !reportStore.autoPlayAudio }"
                  @click="settingsPanelOpen = !settingsPanelOpen"
                  :title="t('settings_title')"
                ><SvgIcon name="gear" size="1.1em" /></button>

                <!-- 设置面板 popover -->
                <div v-if="settingsPanelOpen" class="settings-backdrop" @click="settingsPanelOpen = false"></div>
                <div v-if="settingsPanelOpen" class="settings-panel">
                  <div class="settings-panel-title">{{ t('settings_title') }}</div>

                  <!-- 语音自动播放 -->
                  <label class="settings-toggle-row">
                    <span class="settings-label">{{ t('settings_auto_audio') }}</span>
                    <input type="checkbox" v-model="reportStore.autoPlayAudio" class="settings-checkbox">
                    <span class="settings-toggle-track" :class="{ on: reportStore.autoPlayAudio }">
                      <span class="settings-toggle-thumb"></span>
                    </span>
                  </label>
                  <div class="settings-hint">{{ t('settings_auto_audio_hint') }}</div>

                  <!-- 模板选择 -->
                  <div class="settings-template-section">
                    <span class="settings-label">{{ t('settings_template') }}</span>
                    <div class="template-pill-row" style="margin-top: 6px;">
                      <button class="template-pill" :class="{ active: !selectedTemplate }" @click="selectedTemplate = null">{{ t('template_auto') }}</button>
                      <button v-for="tmpl in (['wooden_box','food','work','sports','entertainment','hobby','reflection','pixel_surf','valentine','travel_vlog'] as const)" :key="tmpl"
                        class="template-pill" :class="{ active: selectedTemplate === tmpl }" @click="selectedTemplate = tmpl as any"
                      >{{ t(('template_' + tmpl) as Parameters<typeof t>[0]) }}</button>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>

        </div>

        <div v-if="errorMessage" class="error-toast">{{ errorMessage }}</div>

        <!-- ── 文件夹选择 ── -->
        <div class="folder-picker-section">
          <span class="style-section-label">{{ t('save_to') }}</span>
          <div class="folder-picker-row">
            <!-- 仅我的画匣子（无群组时默认，有 pendingGroup 时可选） -->
            <button
              class="folder-pill"
              :class="{ active: !reportStore.pendingGroupId || folderMode === 'personal' }"
              @click="folderMode = 'personal'; reportStore.pendingGroupId = null; reportStore.personalPinned = false"
            >{{ t('folder_personal') }}</button>
            <!-- 仅群组（有 pendingGroup 时显示） -->
            <button
              v-if="pendingGroupForPicker"
              class="folder-pill"
              :class="{ active: folderMode === 'group' }"
              @click="folderMode = 'group'; reportStore.personalPinned = false"
            >{{ langStore.lang === 'en' ? pendingGroupForPicker + ' only' : '仅 ' + pendingGroupForPicker }}</button>
            <!-- 两边都放（有 pendingGroup 时显示） -->
            <button
              v-if="pendingGroupForPicker"
              class="folder-pill"
              :class="{ active: folderMode === 'both' }"
              @click="folderMode = 'both'; reportStore.personalPinned = true"
            >{{ t('folder_both') }}</button>
            <!-- 选择放入某群组（无 pendingGroup 时，用户主动选择） -->
            <template v-if="!reportStore.pendingGroupId && myGroups.length > 0">
              <select
                class="folder-group-select"
                v-model="selectedGroupForFolder"
                @change="onFolderGroupChange"
              >
                <option value="">{{ t('folder_group_placeholder') }}</option>
                <option v-for="g in myGroups" :key="g.group_id" :value="g.group_id">{{ g.group_name }}</option>
              </select>
              <template v-if="selectedGroupForFolder">
                <button
                  class="folder-pill"
                  :class="{ active: folderMode === 'group' }"
                  @click="folderMode = 'group'; reportStore.personalPinned = false"
                >{{ t('folder_only_this_group') }}</button>
                <button
                  class="folder-pill"
                  :class="{ active: folderMode === 'both' }"
                  @click="folderMode = 'both'; reportStore.personalPinned = true"
                >{{ t('folder_both') }}</button>
              </template>
            </template>
          </div>
        </div>

        <footer class="compose-footer-actions">
          <div v-if="isVideoUploading" class="video-uploading-hint">
            <div class="video-upload-status-row">
              <span><SvgIcon :name="videoUploadProgress !== null ? 'upload' : 'gear'" size="1em" /> {{ videoUploadProgress !== null ? `${t('video_uploading')} ${videoUploadProgress}%` : t('video_transcoding') }}</span>
              <span class="upload-no-close">{{ t('no_close_page') }}</span>
            </div>
            <div v-if="videoUploadProgress !== null" class="video-upload-progress-track">
              <div class="video-upload-progress-fill" :style="{ width: videoUploadProgress + '%' }"></div>
            </div>
          </div>
          <div v-if="videoCompressionInfo" class="video-compression-info" @click="videoCompressionInfo = ''">
            {{ videoCompressionInfo }}
          </div>
          <div v-if="isGenerating && showMediaHint" class="media-hint-text">
            {{ t('media_hint') }}
          </div>
          <button @click="handleFinish" :disabled="isGenerating || styleLoading || isRecording || asrLoading || isVideoUploading || videoUploadFailed" class="submit-finish-btn">
            {{ isVideoUploading ? t('btn_video_processing') : videoUploadFailed ? t('btn_video_failed') : isRecording ? t('btn_recording') : asrLoading ? t('btn_transcribing_btn') : styleLoading ? t('btn_style_processing') : isGenerating ? t('btn_generating') : t('btn_finish') }}
          </button>
        </footer>
      </main>

    </div>

    <!-- NFC 播放弹窗 -->
    <div v-if="nfcPlayingUrl" class="nfc-play-modal-overlay" @click.self="nfcPlayingUrl = null">
      <div class="nfc-play-modal">
        <button class="nfc-play-modal-close" @click="nfcPlayingUrl = null"><SvgIcon name="close" size="1.2em" /></button>
        <video
          v-if="nfcPlayingType === 'video'"
          :src="nfcPlayingUrl"
          controls autoplay playsinline
          class="nfc-play-modal-video"
        ></video>
        <audio
          v-else-if="nfcPlayingType === 'audio'"
          :src="nfcPlayingUrl"
          controls autoplay
          style="width: 100%;"
        ></audio>
        <div v-else style="text-align: center; padding: 2rem;">
          <a :href="nfcPlayingUrl" target="_blank" rel="noopener" style="color: #4361ee; font-weight: 600; text-decoration: none;">{{ t('nfc_download') }}</a>
        </div>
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

    <!-- 删除画匣子确认对话框 -->
    <div v-if="deleteConfirmId" class="delete-modal-overlay" @click.self="cancelDeleteShare">
      <div class="delete-dialog">
        <h3>{{ t('delete_title') }}</h3>
        <p>{{ t('delete_confirm_text') }}</p>
        <div class="delete-dialog-actions">
          <button @click="cancelDeleteShare" class="delete-cancel-btn">{{ t('btn_cancel') }}</button>
          <button @click="executeDeleteShare" class="delete-confirm-btn" :disabled="isDeleting">
            {{ isDeleting ? t('btn_deleting') : t('btn_confirm_delete') }}
          </button>
        </div>
      </div>
    </div>

    <!-- 删除群组画匣子确认对话框 -->
    <div v-if="deleteConfirmGroupId" class="delete-modal-overlay" @click.self="cancelDeleteGroup">
      <div class="delete-dialog">
        <h3>{{ isGroupCreator ? t('delete_group_title_creator') : t('delete_group_title_member') }}</h3>
        <p v-if="isGroupCreator">{{ t('delete_group_creator_text') }}</p>
        <p v-else>{{ t('delete_group_member_text') }}</p>
        <div class="delete-dialog-actions">
          <button @click="cancelDeleteGroup" class="delete-cancel-btn">{{ t('btn_cancel') }}</button>
          <button @click="executeDeleteMyGroupShare" class="delete-confirm-btn" :disabled="isDeleting">
            {{ isDeleting ? t('btn_deleting') : t('btn_confirm_delete') }}
          </button>
        </div>
      </div>
    </div>

  </div>
</template>

<style scoped>
@import '../styles/UploadView.css';
</style>