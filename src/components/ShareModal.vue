<script setup lang="ts">
/**
 * ShareModal.vue
 *
 * 通用分享弹窗组件。功能：
 * 1. 分享链接（查看链接 + 邀请编辑链接生成）
 * 2. 编辑内容（标题/副标题/正文/模板/文风，含录音+ASR）
 * 3. 版本历史（查看快照 & 一键恢复）
 *
 * 用法：
 *   <ShareModal :shareId="xxx" :shareTitle="yyy" @close="..." @updated="..." />
 */
import { ref, computed, watch, onUnmounted, type Ref } from 'vue'
import { useAuthStore } from '@/stores/auth'
import { useThemeStore } from '@/stores/theme'
import type { EditPermissions, VersionSnapshot, AnnualReportData, Episode } from '@/types'

type StyleKey = '家书' | '独白' | '给兄弟' | '给闺蜜'
type TabKey = 'share' | 'edit' | 'history'
type TemplateId = 'food' | 'work' | 'entertainment' | 'sports' | 'hobby' | 'reflection' | 'pixel_surf'

const props = defineProps<{
  shareId: string
  shareTitle?: string
  initialTab?: TabKey
  initialEpisodeIdx?: number
}>()

const emit = defineEmits<{
  close: []
  updated: []  // 编辑保存后通知父组件刷新
}>()

const authStore = useAuthStore()
const themeStore = useThemeStore()
const apiBase = import.meta.env.VITE_API_BASE_URL || '/api'

// ── 通用状态 ──
const activeTab = ref<TabKey>(props.initialTab ?? 'share')

// ── 分享链接 ──
const viewLinkCopied = ref(false)
const inviteLinkCopied = ref(false)
const inviteMaxEditors = ref(1)
const inviteCode = ref('')
const inviteLoading = ref(false)
const inviteError = ref('')

const viewLink = computed(() => `${window.location.origin}/share/${props.shareId}`)
const inviteLink = computed(() =>
  inviteCode.value ? `${window.location.origin}/share/${props.shareId}/${inviteCode.value}` : ''
)

const copyText = async (text: string, onSuccess: () => void) => {
  try {
    await navigator.clipboard.writeText(text)
  } catch {
    const el = document.createElement('input')
    el.value = text
    document.body.appendChild(el)
    el.select()
    document.execCommand('copy')
    document.body.removeChild(el)
  }
  onSuccess()
}

const SHARE_MSG = `\n\n亲爱的朋友：\n\n新年快乐！好久不见，十分想念，不知道你近来如何？\n\n辞旧迎新之际，我把这一年的回忆做成了"记忆海报"分享给你 ，也想看看你这一年过得怎么样？\n\n看一看：点开链接，看看年终总结，重温那些记忆与时光。`
const INVITE_EXTRA = `\n\n传一个：也期盼你分享你的瞬间，让我们共创一段专属的记忆 。`

const copyViewLink = () => {
  copyText(viewLink.value + SHARE_MSG, () => {
    viewLinkCopied.value = true
    setTimeout(() => { viewLinkCopied.value = false }, 2500)
  })
}

const generateInviteLink = async () => {
  if (!authStore.isLoggedIn) {
    inviteError.value = '请先登录后再生成邀请链接'
    return
  }
  inviteLoading.value = true
  inviteError.value = ''
  inviteCode.value = ''
  try {
    const res = await fetch(`${apiBase}/share/${props.shareId}/invite`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${localStorage.getItem('auth_token') || ''}`
      },
      body: JSON.stringify({ max_editors: inviteMaxEditors.value })
    })
    const j = await res.json()
    if (j.status === 'success') {
      inviteCode.value = j.data.code
    } else {
      inviteError.value = j.message || '生成失败'
    }
  } catch {
    inviteError.value = '网络错误，请稍后重试'
  } finally {
    inviteLoading.value = false
  }
}

const copyInviteLink = () => {
  copyText(inviteLink.value + SHARE_MSG + INVITE_EXTRA, () => {
    inviteLinkCopied.value = true
    setTimeout(() => { inviteLinkCopied.value = false }, 2500)
  })
}

// ── 编辑权限 ──
const editPerms = ref<EditPermissions | null>(null)
const permsLoading = ref(false)
const hasEditLock = ref(false)

const canEdit = computed(() => {
  if (!authStore.isLoggedIn) return false
  if (!editPerms.value) return false
  return editPerms.value.can_edit
})

const lockBlocked = computed(() => {
  if (!editPerms.value) return false
  const lock = editPerms.value.editing_lock
  if (!lock) return false
  return !editPerms.value.lock_is_mine && !editPerms.value.lock_is_stale
})

const fetchPerms = async () => {
  permsLoading.value = true
  try {
    const headers: Record<string, string> = {}
    const tok = localStorage.getItem('auth_token')
    if (tok) headers['Authorization'] = `Bearer ${tok}`
    const res = await fetch(`${apiBase}/share/${props.shareId}/permissions`, { headers })
    if (res.ok) {
      const j = await res.json()
      if (j.status === 'success') editPerms.value = j.data
    }
  } catch { /* ignore */ }
  finally { permsLoading.value = false }
}

const acquireEditLock = async (): Promise<boolean> => {
  const tok = localStorage.getItem('auth_token')
  if (!tok) return false
  try {
    const res = await fetch(`${apiBase}/share/${props.shareId}/begin-edit`, {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${tok}` }
    })
    const j = await res.json()
    if (j.status === 'success') {
      hasEditLock.value = true
      return true
    }
    editError.value = j.message || '无法获取编辑锁'
    return false
  } catch {
    editError.value = '网络错误'
    return false
  }
}

const releaseEditLock = async () => {
  if (!hasEditLock.value) return
  const tok = localStorage.getItem('auth_token')
  if (!tok) return
  try {
    await fetch(`${apiBase}/share/${props.shareId}/end-edit`, {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${tok}` }
    })
  } catch { /* ignore */ }
  hasEditLock.value = false
}

// ── 编辑表单 ──
const fullReport = ref<AnnualReportData | null>(null)
const reportLoading = ref(false)
const editError = ref('')
const editSuccess = ref(false)
const editSaving = ref(false)
const selectedEpIdx = ref(0)

// 编辑字段（映射到当前 episode）
const editTitle = ref('')       // report_title
const editH1 = ref('')          // episode.copywriting.h1
const editH2 = ref('')          // episode.copywriting.h2
const editBody = ref('')        // episode.copywriting.body（当前显示内容）
const editTemplate = ref<TemplateId>('food')
const editAudioUrl = ref('')    // episode.audio_url（录音后更新）
const editImages = ref<Array<{ image_url: string; display_order: number }>>([])
const uploadingImage = ref(false)
// AI 分析返回的引导问题（上传图片时获取，点击可插入正文）
const editImageQuestions = ref<string[]>([])
// editStyle 是当前 episode 的文风 tag，始终与 editBody 一起保存，两者必须同步。
// 规则：只通过 applyStyle / clearStyle / populateEditFields 三处修改，不自动联动。
const editStyle = ref<StyleKey | null>(null)
const styleLoading = ref(false)
let _styleAbort: AbortController | null = null

// ── 协同编辑 ──
const currentUserId = computed(() => authStore.user?.user_id || null)
// 当前 episode 是否可被当前用户编辑：
//   - author_id 未设置（历史数据）→ 有 can_edit 权限即可改
//   - author_id 已设置 → 必须是本人
const isCurrentEpEditable = computed(() => {
  if (!authStore.isLoggedIn || !editPerms.value?.can_edit) return false
  if (!currentEp.value) return false
  const authorId = (currentEp.value as any).author_id
  if (!authorId) return true
  return authorId === currentUserId.value
})
// 有编辑权但不能改当前 episode → 可以追加自己的段落
const canAddSection = computed(
  () => authStore.isLoggedIn && !!editPerms.value?.can_edit && !isCurrentEpEditable.value
)

// 追加段落表单
const appendShown = ref(false)
const appendH1 = ref('')
const appendH2 = ref('')
const appendDisplayName = ref('')
const appendSaving = ref(false)
const appendError = ref('')

const appendSection = async () => {
  const tok = localStorage.getItem('auth_token')
  if (!tok) return
  appendSaving.value = true
  appendError.value = ''
  try {
    const res = await fetch(`${apiBase}/share/${props.shareId}/append-section`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${tok}` },
      body: JSON.stringify({
        display_name: appendDisplayName.value,
        copywriting: { h1: appendH1.value, h2: appendH2.value, body: '', style: null },
        template_id: 'reflection',
      }),
    })
    const j = await res.json()
    if (j.status === 'success') {
      appendShown.value = false
      appendH1.value = ''; appendH2.value = ''
      await loadReportForEdit()
      // 追加完成后自动跳转到新增的最后一个 episode，让用户立刻能看到自己的段落
      if (fullReport.value) {
        selectedEpIdx.value = fullReport.value.episodes.length - 1
      }
      emit('updated')
    } else {
      appendError.value = j.message || '添加失败'
    }
  } catch { appendError.value = '网络错误' }
  finally { appendSaving.value = false }
}

// 初始化时使用传入的 episode 索引（修复合并报告编辑时默认跳到第一章的问题）
if (props.initialEpisodeIdx !== undefined && props.initialEpisodeIdx > 0) {
  selectedEpIdx.value = props.initialEpisodeIdx
}

const TEMPLATES: { id: TemplateId; label: string }[] = [
  { id: 'food',          label: '美食'   },
  { id: 'work',          label: '工作'   },
  { id: 'entertainment', label: '娱乐'   },
  { id: 'sports',        label: '运动'   },
  { id: 'hobby',         label: '爱好'   },
  { id: 'reflection',    label: '感悟'   },
  { id: 'pixel_surf',    label: '像素风' },
]

const STYLE_LABELS: Record<StyleKey, string> = {
  家书: '给家人', 独白: '给自己', 给兄弟: '给兄弟', 给闺蜜: '给闺蜜',
}

const currentEp = computed((): Episode | null => {
  if (!fullReport.value) return null
  return fullReport.value.episodes[selectedEpIdx.value] ?? null
})

const loadReportForEdit = async () => {
  reportLoading.value = true
  editError.value = ''
  try {
    const res = await fetch(`${apiBase}/share/${props.shareId}`)
    const j = await res.json()
    if (j.status === 'success' && j.data?.report) {
      fullReport.value = j.data.report
      populateEditFields()
    } else {
      editError.value = '加载失败'
    }
  } catch {
    editError.value = '网络错误'
  } finally {
    reportLoading.value = false
  }
}

const populateEditFields = () => {
  if (!fullReport.value) return
  editTitle.value = fullReport.value.report_title || ''
  const ep = fullReport.value.episodes[selectedEpIdx.value]
  if (ep) {
    editH1.value = ep.copywriting.h1 || ''
    editH2.value = ep.copywriting.h2 || ''
    editBody.value = ep.copywriting.body || ''
    editTemplate.value = ep.template_id as TemplateId || 'food'
    editAudioUrl.value = ep.audio_url || ''
    editImages.value = [...(ep.images || [])].sort((a, b) => a.display_order - b.display_order)
  }
  editImageQuestions.value = []  // 切换章节时清空上一次的引导问题
  // 文风来源优先级：per-episode style > report 顶层 report_style > null
  const epStyle = ep ? (ep.copywriting as any).style as StyleKey | undefined : undefined
  const reportStyle = (fullReport.value as any).report_style as StyleKey | undefined
  editStyle.value = epStyle ?? reportStyle ?? null
}

watch(selectedEpIdx, populateEditFields)
// 注意：不再 watch editBody 来自动清除 editStyle。
// 文风 tag 只通过 applyStyle / clearStyle / populateEditFields 三处明确修改。

const onTabChange = async (tab: TabKey) => {
  activeTab.value = tab
  if (tab === 'edit') {
    await fetchPerms()
    await loadReportForEdit()
  } else if (tab === 'history') {
    await fetchVersions()
  }
}

// 如果 initialTab 为 edit/history，组件挂载时自动加载
import { onMounted } from 'vue'
onMounted(async () => {
  if (props.initialTab === 'edit') {
    await fetchPerms()
    await loadReportForEdit()
  } else if (props.initialTab === 'history') {
    await fetchVersions()
  }
})

const saveEdit = async () => {
  if (!canEdit.value) return
  editSaving.value = true
  editError.value = ''
  editSuccess.value = false

  const tok = localStorage.getItem('auth_token')
  if (!tok) { editError.value = '请先登录'; editSaving.value = false; return }

  // 获取编辑锁
  const locked = await acquireEditLock()
  if (!locked) { editSaving.value = false; return }

  try {
    const ep = currentEp.value
    const updates: Record<string, unknown> = {
      report_title: editTitle.value,
      report_style: editStyle.value ?? null,  // 保持顶层兼容
    }
    if (ep) {
      updates.episode_patch = {
        episode_id: ep.episode_id,
        copywriting: {
          h1: editH1.value,
          h2: editH2.value,
          body: editBody.value,
          style: editStyle.value,  // ← 权威来源：per-episode style，与 body 同步
        },
        template_id: editTemplate.value,
        audio_url: editAudioUrl.value,
        images: editImages.value,
      }
    }

    const res = await fetch(`${apiBase}/share/${props.shareId}/update`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${tok}`
      },
      body: JSON.stringify(updates)
    })
    const j = await res.json()
    if (j.status === 'success') {
      editSuccess.value = true
      emit('updated')
      setTimeout(() => { editSuccess.value = false }, 2500)
    } else {
      editError.value = j.message || '保存失败'
    }
  } catch {
    editError.value = '网络错误'
  } finally {
    await releaseEditLock()
    editSaving.value = false
  }
}

// ── 文风应用 ──
/** 点"原文"：清除文风 tag，正文保持原样（用户自行决定内容）。*/
const clearStyle = () => {
  editStyle.value = null
}

const applyStyle = async (style: StyleKey) => {
  if (editStyle.value === style) return  // 已是该文风，跳过
  if (styleLoading.value || !editBody.value.trim()) return

  const currentText = editBody.value
  // 增量检测：用户在已保存正文末尾追加了 10 字以上 → 只处理新增部分
  const savedBody = currentEp.value?.copywriting?.body || ''
  const isIncremental = !!savedBody &&
    currentText.startsWith(savedBody) &&
    currentText.length > savedBody.length + 10
  const sendText = isIncremental ? currentText.slice(savedBody.length).trim() : currentText
  const context  = isIncremental ? savedBody : ''

  if (_styleAbort) _styleAbort.abort()
  _styleAbort = new AbortController()
  editStyle.value = style
  styleLoading.value = true
  // 增量时先展示已有部分，全量时清空等待流式填入
  editBody.value = isIncremental ? savedBody : ''

  try {
    const res = await fetch(`${apiBase}/apply-style`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: sendText, style, context, is_incremental: isIncremental }),
      signal: _styleAbort.signal,
    })
    if (!res.ok || !res.body) throw new Error('请求失败')

    const reader = res.body.getReader()
    const dec = new TextDecoder()
    let buf = ''
    let accumulated = ''
    let streamDone = false

    while (true) {
      const { done, value } = await reader.read()
      if (done || streamDone) break
      buf += dec.decode(value, { stream: true })
      const lines = buf.split('\n')
      buf = lines.pop() ?? ''
      for (const line of lines) {
        if (!line.startsWith('data: ')) continue
        const raw = line.slice(6).trim()
        if (!raw) continue
        try {
          const msg = JSON.parse(raw)
          if (msg.type === 'token') {
            accumulated += msg.text
            editBody.value = isIncremental ? (context + accumulated) : accumulated
          }
          else if (msg.type === 'done') { streamDone = true; break }
          else if (msg.type === 'error') { editError.value = '文风应用失败'; editBody.value = currentText; editStyle.value = null }
        } catch { /* skip */ }
      }
    }
  } catch (e: any) {
    if (e?.name !== 'AbortError') {
      editError.value = '文风应用失败'
      editBody.value = currentText
      editStyle.value = null
    }
  } finally {
    styleLoading.value = false
    _styleAbort = null
  }
}

// ── 录音 ──
const isRecording = ref(false)
const recordingTime = ref(0)
const asrLoading = ref(false)
let _mediaRecorder: MediaRecorder | null = null
let _mediaStream: MediaStream | null = null
let _audioChunks: Blob[] = []
let _recTimer: number | null = null

const formatRecTime = (s: number) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`

const startRecording = async () => {
  if (!navigator.mediaDevices?.getUserMedia) { editError.value = '浏览器不支持录音'; return }
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
    _mediaStream = stream
    const AUDIO_MIME_CANDIDATES = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/aac']
    const mimeType = AUDIO_MIME_CANDIDATES.find(t => MediaRecorder.isTypeSupported(t)) ?? ''
    const ext = mimeType.includes('webm') ? 'webm' : 'mp4'
    _mediaRecorder = new MediaRecorder(stream, mimeType ? { mimeType } : {})
    _audioChunks = []

    _mediaRecorder.ondataavailable = e => { if (e.data.size > 0) _audioChunks.push(e.data) }
    _mediaRecorder.onstop = () => {
      _mediaStream?.getTracks().forEach(t => t.stop())
      _mediaStream = null
      const blob = new Blob(_audioChunks, { type: mimeType })
      runASR(new File([blob], `rec.${ext}`, { type: mimeType }), editBody, url => { editAudioUrl.value = url })
    }
    _mediaRecorder.start()
    isRecording.value = true
    recordingTime.value = 0
    _recTimer = window.setInterval(() => { recordingTime.value++ }, 1000)
  } catch (e: any) {
    editError.value = e?.name === 'NotAllowedError' ? '麦克风权限被拒绝' : `录音失败: ${e?.message || ''}`
  }
}

const stopRecording = () => {
  if (_mediaRecorder && isRecording.value) {
    _mediaRecorder.stop()
    isRecording.value = false
    if (_recTimer) { clearInterval(_recTimer); _recTimer = null }
  }
}

const runASR = async (audioFile: File, targetBody: Ref<string>, onAudioUrl?: (url: string) => void, onDone?: () => void) => {
  const sessionId = (window as any).__pianyu_session_id ||
    localStorage.getItem('pianyu_session_id') ||
    crypto.randomUUID()

  asrLoading.value = true
  const form = new FormData()
  form.append('session_id', sessionId)
  form.append('audio', audioFile)
  let accumulated = ''

  try {
    const res = await fetch(`${apiBase}/asr-quick`, { method: 'POST', body: form })
    if (!res.ok || !res.body) throw new Error('ASR 请求失败')
    const reader = res.body.getReader()
    const dec = new TextDecoder()
    let buf = ''
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      buf += dec.decode(value, { stream: true })
      const lines = buf.split('\n')
      buf = lines.pop() ?? ''
      for (const line of lines) {
        if (!line.startsWith('data: ')) continue
        const raw = line.slice(6).trim()
        if (!raw) continue
        try {
          const msg = JSON.parse(raw)
          if (msg.type === 'text') { accumulated += msg.text; targetBody.value = targetBody.value + msg.text }
          else if (msg.type === 'done') {
            if (msg.full_text) targetBody.value = targetBody.value.slice(0, targetBody.value.length - accumulated.length) + msg.full_text
            // 后端在 done 事件里返回已保存的音频相对路径，拼成绝对 URL 供保存使用
            if (msg.audio_url && onAudioUrl) {
              const base = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/api$/, '') || window.location.origin.replace(/:\d+$/, ':5000')
              onAudioUrl(msg.audio_url.startsWith('http') ? msg.audio_url : base + msg.audio_url)
            }
            if (onDone) onDone()
          }
        } catch { /* skip */ }
      }
    }
  } catch { editError.value = '语音转写失败' }
  finally { asrLoading.value = false }
}

// ── 图片上传（编辑时更换图片）──

/** 前端压缩图片至最大 1920px 宽、90% 质量，避免直接把原图发给后端 */
const _compressForEdit = (file: File): Promise<File> => {
  return new Promise((resolve) => {
    const img = new Image()
    const objUrl = URL.createObjectURL(file)
    img.onload = () => {
      const maxWidth = 1920
      let w = img.width
      let h = img.height
      if (w > maxWidth) { h = Math.round(h * maxWidth / w); w = maxWidth }
      const canvas = document.createElement('canvas')
      canvas.width = w; canvas.height = h
      canvas.getContext('2d')?.drawImage(img, 0, 0, w, h)
      canvas.toBlob(
        (blob) => {
          URL.revokeObjectURL(objUrl)
          resolve(blob ? new File([blob], file.name, { type: 'image/jpeg' }) : file)
        },
        'image/jpeg', 0.9
      )
    }
    img.onerror = () => { URL.revokeObjectURL(objUrl); resolve(file) }
    img.src = objUrl
  })
}

const uploadEpisodeImage = async (
  file: File,
  targetImages: Ref<Array<{ image_url: string; display_order: number }>>,
  targetQuestions: Ref<string[]>
) => {
  uploadingImage.value = true
  editError.value = ''
  const sessionId = (window as any).__pianyu_session_id || localStorage.getItem('pianyu_session_id') || `edit_${props.shareId}`

  try {
    // 1️⃣ 前端压缩（避免直接上传超大原图）
    const compressed = await _compressForEdit(file)

    // 2️⃣ 快速上传（不等 AI 识别），图片立即出现在界面上
    const form = new FormData()
    form.append('image', compressed)
    form.append('session_id', sessionId)
    form.append('analyze', '0')
    const res = await fetch(`${apiBase}/upload-image`, { method: 'POST', body: form })
    const j = await res.json()
    if (j.status !== 'success') { editError.value = j.message || '图片上传失败'; return }

    const newOrder = targetImages.value.length
    targetImages.value = [...targetImages.value, { image_url: j.data.image_url, display_order: newOrder }]
    uploadingImage.value = false  // ← 此时图片已展示，取消加载态

    // 3️⃣ 静默后台 AI 识别（不阻塞 UI，完成后更新引导问题）
    ;(async () => {
      try {
        const res2 = await fetch(`${apiBase}/analyze-image-url`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ image_url: j.data.image_url }),
        })
        const j2 = await res2.json()
        if (j2.status === 'success' && j2.data?.memory_questions?.length) {
          targetQuestions.value = j2.data.memory_questions
        }
      } catch { /* 静默失败，不影响上传结果 */ }
    })()
  } catch { editError.value = '图片上传失败'; uploadingImage.value = false }
}

const removeImage = (idx: number, targetImages: Ref<Array<{ image_url: string; display_order: number }>>) => {
  targetImages.value = targetImages.value.filter((_, i) => i !== idx).map((img, i) => ({ ...img, display_order: i }))
}

// 包装函数供模板调用（避免模板中 ref 自动解包导致的类型错误）
const addEditImage = (file: File) => uploadEpisodeImage(file, editImages, editImageQuestions)
const removeEditImage = (idx: number) => removeImage(idx, editImages)

// ── 版本历史 ──
const versions = ref<VersionSnapshot[]>([])
const versionsLoading = ref(false)
const versionRestoring = ref<string | null>(null)
const versionError = ref('')

const fetchVersions = async () => {
  versionsLoading.value = true
  versionError.value = ''
  try {
    const res = await fetch(`${apiBase}/share/${props.shareId}/versions`)
    const j = await res.json()
    if (j.status === 'success') versions.value = j.data.versions || []
    else versionError.value = j.message || '加载失败'
  } catch { versionError.value = '网络错误' }
  finally { versionsLoading.value = false }
}

const restoreVersion = async (versionId: string) => {
  if (!authStore.isLoggedIn) { versionError.value = '请先登录'; return }
  const tok = localStorage.getItem('auth_token')
  versionRestoring.value = versionId
  versionError.value = ''
  try {
    const res = await fetch(`${apiBase}/share/${props.shareId}/versions/${versionId}/restore`, {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${tok || ''}` }
    })
    const j = await res.json()
    if (j.status === 'success') {
      emit('updated')
      await fetchVersions()
    } else {
      versionError.value = j.message || '恢复失败'
    }
  } catch { versionError.value = '网络错误' }
  finally { versionRestoring.value = null }
}

const formatDate = (iso: string) => {
  try {
    return new Date(iso).toLocaleString('zh-CN', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })
  } catch { return iso }
}

// 关闭时清理
const handleClose = async () => {
  if (_styleAbort) _styleAbort.abort()
  if (isRecording.value) stopRecording()
  if (_mediaStream) { _mediaStream.getTracks().forEach(t => t.stop()); _mediaStream = null }
  await releaseEditLock()
  emit('close')
}

onUnmounted(async () => {
  if (_styleAbort) _styleAbort.abort()
  if (isRecording.value) stopRecording()
  if (_mediaStream) { _mediaStream.getTracks().forEach(t => t.stop()); _mediaStream = null }
  await releaseEditLock()
})
</script>

<template>
  <Teleport to="body">
    <div class="sm-overlay">
      <div class="sm-panel" :class="themeStore.isDark ? 'is-dark' : 'is-light'">

        <!-- 头部 -->
        <div class="sm-header">
          <span class="sm-header-title">{{ shareTitle || '片语' }}</span>
          <button class="sm-close" @click="handleClose">✕</button>
        </div>

        <!-- Tab 栏 -->
        <div class="sm-tabs">
          <button
            v-for="t in ([['share','分享'],['edit','编辑'],['history','历史']] as [TabKey,string][])"
            :key="t[0]"
            class="sm-tab"
            :class="{ active: activeTab === t[0] }"
            @click="onTabChange(t[0])"
          >{{ t[1] }}</button>
        </div>

        <!-- ── 分享 Tab ── -->
        <div v-if="activeTab === 'share'" class="sm-body">
          <!-- 查看链接 -->
          <div class="sm-section">
            <div class="sm-section-label">查看链接</div>
            <div class="sm-link-row">
              <input class="sm-link-input" readonly :value="viewLink" @focus="($event.target as HTMLInputElement).select()" />
              <button class="sm-copy-btn" @click="copyViewLink">{{ viewLinkCopied ? '✓ 已复制' : '复制' }}</button>
            </div>
            <p class="sm-hint">获得此链接的任何人均可查看</p>
          </div>

          <div class="sm-divider"></div>

          <!-- 邀请编辑 -->
          <div class="sm-section">
            <div class="sm-section-label">邀请共同回忆</div>
            <p class="sm-hint">获得邀请链接后，登录即可编辑此片语</p>

            <!-- 人数选择 -->
            <div class="sm-invite-count-row">
              <span class="sm-invite-count-label">可邀请人数</span>
              <div class="sm-stepper">
                <button class="sm-step-btn" @click="inviteMaxEditors = Math.max(1, inviteMaxEditors - 1)" :disabled="inviteMaxEditors <= 1">−</button>
                <span class="sm-step-val">{{ inviteMaxEditors }}</span>
                <button class="sm-step-btn" @click="inviteMaxEditors = Math.min(10, inviteMaxEditors + 1)" :disabled="inviteMaxEditors >= 10">+</button>
              </div>
            </div>

            <button class="sm-generate-btn" @click="generateInviteLink" :disabled="inviteLoading">
              {{ inviteLoading ? '生成中...' : '生成邀请链接' }}
            </button>

            <p v-if="inviteError" class="sm-error">{{ inviteError }}</p>

            <div v-if="inviteLink" class="sm-link-row mt-8">
              <input class="sm-link-input" readonly :value="inviteLink" @focus="($event.target as HTMLInputElement).select()" />
              <button class="sm-copy-btn" @click="copyInviteLink">{{ inviteLinkCopied ? '✓ 已复制' : '复制' }}</button>
            </div>
            <p v-if="inviteLink" class="sm-hint warn">⚠️ 此链接只能使用 {{ inviteMaxEditors }} 次，请分享给信任的人</p>
          </div>
        </div>

        <!-- ── 编辑 Tab ── -->
        <div v-else-if="activeTab === 'edit'" class="sm-body">
          <!-- 未登录 -->
          <div v-if="!authStore.isLoggedIn" class="sm-notice">
            <p>请先登录后才能编辑此片语</p>
          </div>

          <!-- 权限加载中 -->
          <div v-else-if="permsLoading || reportLoading" class="sm-loading">
            <span class="sm-spinner"></span> 加载中...
          </div>

          <!-- 无编辑权限 -->
          <div v-else-if="editPerms && !editPerms.can_edit" class="sm-notice">
            <p>你没有编辑此片语的权限。<br>联系作者获取邀请链接后登录即可编辑。</p>
          </div>

          <!-- 被其他人锁定 -->
          <div v-else-if="lockBlocked" class="sm-notice">
            <p>🔒 当前有其他人正在编辑，请稍后再试</p>
          </div>

          <!-- 编辑表单 -->
          <template v-else-if="fullReport">
            <!-- 整体标题 -->
            <div class="sm-field">
              <label class="sm-label">片语标题</label>
              <input class="sm-input" v-model="editTitle" placeholder="片语标题" maxlength="60" />
            </div>

            <!-- 多 episode 时显示选择器；ASR 进行中禁止切换，防止结果写入错误的章节 -->
            <div v-if="fullReport.episodes.length > 1" class="sm-field">
              <label class="sm-label">选择章节</label>
              <div class="sm-ep-row">
                <button
                  v-for="(ep, idx) in fullReport.episodes"
                  :key="ep.episode_id"
                  class="sm-ep-btn"
                  :class="{ active: selectedEpIdx === idx }"
                  :disabled="asrLoading && selectedEpIdx !== idx"
                  :title="asrLoading && selectedEpIdx !== idx ? '语音转写中，请等待完成再切换' : ''"
                  @click="selectedEpIdx = idx"
                >
                  第 {{ idx + 1 }} 章
                  <span v-if="(ep as any).author_display_name" class="sm-ep-author">· {{ (ep as any).author_display_name }}</span>
                </button>
              </div>
              <p v-if="asrLoading" class="sm-hint" style="color:#f0a500">⚠️ 语音转写中，章节切换已锁定</p>
            </div>

            <!-- 当前 episode 可编辑：显示完整表单 -->
            <template v-if="isCurrentEpEditable">
              <!-- h1 / h2 -->
              <div class="sm-row2">
                <div class="sm-field">
                  <label class="sm-label">主标题</label>
                  <input class="sm-input" v-model="editH1" placeholder="主标题（3-12字）" maxlength="20" />
                </div>
                <div class="sm-field">
                  <label class="sm-label">副标题</label>
                  <input class="sm-input" v-model="editH2" placeholder="副标题（5-17字）" maxlength="30" />
                </div>
              </div>

              <!-- 正文 + 录音 -->
              <div class="sm-field">
                <div class="sm-label-row">
                  <label class="sm-label">正文</label>
                  <div class="sm-rec-row">
                    <template v-if="isRecording">
                      <span class="sm-rec-dot"></span>
                      <span class="sm-rec-time">{{ formatRecTime(recordingTime) }}</span>
                      <button class="sm-rec-btn" @click="stopRecording">停止</button>
                    </template>
                    <template v-else-if="asrLoading">
                      <span class="sm-asr-pulse"></span>
                      <span class="sm-rec-hint">转写中...</span>
                    </template>
                    <template v-else>
                      <button class="sm-rec-btn" @click="startRecording">● 录音</button>
                    </template>
                  </div>
                </div>
                <textarea
                  class="sm-textarea"
                  v-model="editBody"
                  :disabled="asrLoading || styleLoading"
                  placeholder="正文内容..."
                  rows="5"
                ></textarea>
                <!-- AI 引导问题（上传图片后出现，点击可追加到正文） -->
                <div v-if="editImageQuestions.length" class="sm-questions">
                  <p class="sm-questions-hint">💡 图片带来的回忆提示（点击追加到正文）</p>
                  <button
                    v-for="(q, i) in editImageQuestions"
                    :key="i"
                    class="sm-question-btn"
                    @click="editBody += (editBody ? '\n' : '') + q"
                  >{{ q }}</button>
                </div>
              </div>

              <!-- 文风滤镜 -->
              <div class="sm-field">
                <label class="sm-label">文风</label>
                <div class="sm-style-row">
                  <button class="sm-style-btn" :class="{ active: !editStyle }" @click="clearStyle">原文</button>
                  <button
                    v-for="sk in (['家书','独白','给兄弟','给闺蜜'] as StyleKey[])"
                    :key="sk"
                    class="sm-style-btn"
                    :class="{ active: editStyle === sk, loading: styleLoading && editStyle === sk }"
                    :disabled="styleLoading"
                    @click="applyStyle(sk)"
                  >
                    <span v-if="styleLoading && editStyle === sk" class="sm-spinner-sm"></span>
                    {{ STYLE_LABELS[sk] }}
                  </button>
                </div>
              </div>

              <!-- 图片管理 -->
              <div class="sm-field">
                <div class="sm-label-row">
                  <label class="sm-label">图片</label>
                  <label class="sm-rec-btn" :class="{ disabled: uploadingImage }">
                    {{ uploadingImage ? '上传中...' : '+ 添加图片' }}
                    <input type="file" accept="image/*" style="display:none" :disabled="uploadingImage"
                      @change="e => { const f = (e.target as HTMLInputElement).files?.[0]; if (f) addEditImage(f); (e.target as HTMLInputElement).value = '' }" />
                  </label>
                </div>
                <div v-if="editImages.length" class="sm-img-list">
                  <div v-for="(img, idx) in editImages" :key="idx" class="sm-img-item">
                    <img :src="img.image_url" class="sm-img-thumb" />
                    <button class="sm-img-del" @click="removeEditImage(idx)" title="删除">✕</button>
                  </div>
                </div>
                <p v-else class="sm-hint">暂无图片，点击"添加图片"上传</p>
              </div>

              <!-- 模板选择 -->
              <div class="sm-field">
                <label class="sm-label">模板</label>
                <div class="sm-template-grid">
                  <button
                    v-for="tpl in TEMPLATES"
                    :key="tpl.id"
                    class="sm-tpl-btn"
                    :class="{ active: editTemplate === tpl.id }"
                    @click="editTemplate = tpl.id"
                  >{{ tpl.label }}</button>
                </div>
              </div>

              <!-- 错误 / 成功 -->
              <p v-if="editError" class="sm-error">{{ editError }}</p>
              <p v-if="editSuccess" class="sm-success">✓ 已保存</p>

              <!-- 保存按钮 -->
              <button
                class="sm-save-btn"
                @click="saveEdit"
                :disabled="editSaving"
              >{{ editSaving ? '保存中...' : '保存修改' }}</button>
            </template>

            <!-- 当前 episode 不可编辑（他人的段落）：只读提示 + 追加入口 -->
            <template v-else>
              <div class="sm-notice" style="padding:1rem 0">
                <p>🔒 这是他人的回忆段落，无法修改。</p>
                <p v-if="canAddSection" style="margin-top:.5rem;opacity:.7;font-size:.85rem">你可以在末尾追加属于自己的段落。</p>
              </div>
              <!-- 追加段落表单 -->
              <div v-if="canAddSection" style="display:flex;flex-direction:column;gap:.75rem">
                <button v-if="!appendShown" class="sm-save-btn" style="margin-top:0" @click="appendShown = true">+ 追加我的段落</button>
                <template v-else>
                  <div class="sm-field">
                    <label class="sm-label">我的署名（可选）</label>
                    <input class="sm-input" v-model="appendDisplayName" placeholder="显示给所有人看的名字" maxlength="20" />
                  </div>
                  <div class="sm-row2">
                    <div class="sm-field">
                      <label class="sm-label">主标题</label>
                      <input class="sm-input" v-model="appendH1" maxlength="20" />
                    </div>
                    <div class="sm-field">
                      <label class="sm-label">副标题</label>
                      <input class="sm-input" v-model="appendH2" maxlength="30" />
                    </div>
                  </div>
                  <p class="sm-append-who">
                    ✍️ {{ appendDisplayName || authStore.user?.username || '我' }} 的回忆
                  </p>
                  <p v-if="appendError" class="sm-error">{{ appendError }}</p>
                  <div style="display:flex;gap:.5rem">
                    <button class="sm-save-btn" @click="appendSection" :disabled="appendSaving" style="flex:1">
                      {{ appendSaving ? '保存中...' : '提交段落' }}
                    </button>
                    <button class="sm-restore-btn" @click="appendShown = false" style="flex-shrink:0">取消</button>
                  </div>
                </template>
              </div>
            </template>
          </template>

          <div v-else class="sm-notice"><p>{{ editError || '加载中...' }}</p></div>
        </div>

        <!-- ── 版本历史 Tab ── -->
        <div v-else-if="activeTab === 'history'" class="sm-body">
          <div v-if="versionsLoading" class="sm-loading">
            <span class="sm-spinner"></span> 加载版本历史...
          </div>

          <div v-else-if="versions.length === 0" class="sm-notice">
            <p>暂无版本快照。<br>每次编辑保存后会自动生成快照（最多保留 5 个）。</p>
          </div>

          <div v-else class="sm-version-list">
            <p class="sm-hint">点击"恢复"可回退到该版本（当前版本会自动备份）</p>
            <div
              v-for="v in versions"
              :key="v.version_id"
              class="sm-version-item"
            >
              <div class="sm-version-info">
                <div class="sm-version-title">{{ v.report_title }}</div>
                <div class="sm-version-date">{{ formatDate(v.created_at) }}</div>
              </div>
              <button
                class="sm-restore-btn"
                :disabled="versionRestoring === v.version_id || !authStore.isLoggedIn"
                @click="restoreVersion(v.version_id)"
              >{{ versionRestoring === v.version_id ? '恢复中...' : '恢复' }}</button>
            </div>
          </div>

          <p v-if="versionError" class="sm-error">{{ versionError }}</p>
        </div>

      </div>
    </div>
  </Teleport>
</template>

<style scoped>
.sm-overlay {
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, 0.55);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 2000;
  padding: 1rem;
}

.sm-panel {
  width: 100%;
  max-width: 480px;
  max-height: 90vh;
  border-radius: 18px;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  box-shadow: 0 20px 60px rgba(0, 0, 0, 0.4);
}

.sm-panel.is-dark {
  background: #1a1a1a;
  border: 1px solid rgba(255, 255, 255, 0.1);
  color: #e0e0e0;
}

.sm-panel.is-light {
  background: #ffffff;
  border: 1px solid rgba(0, 0, 0, 0.1);
  color: #222;
}

/* Header */
.sm-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 1rem 1.25rem 0.75rem;
  flex-shrink: 0;
}

.sm-header-title {
  font-size: 1.05rem;
  font-weight: 700;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  max-width: 80%;
}

.sm-close {
  background: none;
  border: none;
  font-size: 1.1rem;
  cursor: pointer;
  padding: 0.25rem 0.5rem;
  border-radius: 6px;
  opacity: 0.5;
  transition: opacity 0.2s;
}
.sm-close:hover { opacity: 1; }
.is-dark .sm-close { color: white; }
.is-light .sm-close { color: #333; }

/* Tabs */
.sm-tabs {
  display: flex;
  gap: 0.25rem;
  padding: 0 1rem;
  border-bottom: 1px solid;
  flex-shrink: 0;
}
.is-dark .sm-tabs { border-color: rgba(255,255,255,0.08); }
.is-light .sm-tabs { border-color: rgba(0,0,0,0.1); }

.sm-tab {
  flex: 1;
  padding: 0.55rem 0;
  font-size: 0.9rem;
  font-weight: 500;
  background: none;
  border: none;
  border-bottom: 2px solid transparent;
  cursor: pointer;
  transition: all 0.2s;
  margin-bottom: -1px;
}
.is-dark .sm-tab { color: rgba(255,255,255,0.45); }
.is-dark .sm-tab.active { color: white; border-bottom-color: rgba(102,126,234,0.9); }
.is-dark .sm-tab:hover { color: rgba(255,255,255,0.75); }
.is-light .sm-tab { color: rgba(0,0,0,0.4); }
.is-light .sm-tab.active { color: #333; border-bottom-color: rgba(102,126,234,0.8); }
.is-light .sm-tab:hover { color: rgba(0,0,0,0.7); }

/* Body (scrollable) */
.sm-body {
  overflow-y: auto;
  padding: 1rem 1.25rem 1.25rem;
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
}

/* Section */
.sm-section { display: flex; flex-direction: column; gap: 0.6rem; }
.sm-section-label { font-size: 0.8rem; font-weight: 600; text-transform: uppercase; letter-spacing: 0.04em; opacity: 0.6; }
.sm-divider { height: 1px; flex-shrink: 0; }
.is-dark .sm-divider { background: rgba(255,255,255,0.07); }
.is-light .sm-divider { background: rgba(0,0,0,0.08); }

/* Links */
.sm-link-row { display: flex; gap: 0.5rem; }
.sm-link-input {
  flex: 1;
  padding: 0.55rem 0.75rem;
  font-size: 0.82rem;
  border-radius: 8px;
  outline: none;
}
.is-dark .sm-link-input {
  background: rgba(255,255,255,0.07);
  border: 1px solid rgba(255,255,255,0.1);
  color: rgba(255,255,255,0.8);
}
.is-light .sm-link-input {
  background: #f5f5f5;
  border: 1px solid rgba(0,0,0,0.12);
  color: #444;
}
.sm-copy-btn {
  padding: 0.55rem 0.9rem;
  border-radius: 8px;
  border: none;
  font-size: 0.82rem;
  font-weight: 600;
  cursor: pointer;
  white-space: nowrap;
  transition: all 0.2s;
}
.is-dark .sm-copy-btn { background: rgba(102,126,234,0.5); color: white; }
.is-dark .sm-copy-btn:hover { background: rgba(102,126,234,0.7); }
.is-light .sm-copy-btn { background: rgba(102,126,234,0.15); color: rgba(102,126,234,0.9); border: 1px solid rgba(102,126,234,0.3); }
.is-light .sm-copy-btn:hover { background: rgba(102,126,234,0.25); }

.sm-hint { font-size: 0.78rem; opacity: 0.5; line-height: 1.5; }
.sm-hint.warn { opacity: 0.75; color: #f0a500; }

/* Stepper */
.sm-invite-count-row { display: flex; align-items: center; justify-content: space-between; }
.sm-invite-count-label { font-size: 0.88rem; }
.sm-stepper { display: flex; align-items: center; gap: 0.75rem; }
.sm-step-btn {
  width: 28px; height: 28px;
  border-radius: 50%;
  border: none;
  font-size: 1.1rem;
  cursor: pointer;
  display: flex; align-items: center; justify-content: center;
  transition: background 0.2s;
}
.is-dark .sm-step-btn { background: rgba(255,255,255,0.1); color: white; }
.is-dark .sm-step-btn:hover:not(:disabled) { background: rgba(255,255,255,0.2); }
.is-light .sm-step-btn { background: #e8e8e8; color: #333; }
.is-light .sm-step-btn:hover:not(:disabled) { background: #d8d8d8; }
.sm-step-btn:disabled { opacity: 0.35; cursor: not-allowed; }
.sm-step-val { font-size: 1rem; font-weight: 700; min-width: 20px; text-align: center; }

.sm-generate-btn {
  padding: 0.65rem 1rem;
  border: none;
  border-radius: 10px;
  font-size: 0.9rem;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.2s;
}
.is-dark .sm-generate-btn { background: rgba(102,126,234,0.55); color: white; }
.is-dark .sm-generate-btn:hover:not(:disabled) { background: rgba(102,126,234,0.75); }
.is-light .sm-generate-btn { background: rgba(102,126,234,0.8); color: white; }
.is-light .sm-generate-btn:hover:not(:disabled) { background: rgba(102,126,234,1); }
.sm-generate-btn:disabled { opacity: 0.45; cursor: not-allowed; }

.mt-8 { margin-top: 0.5rem; }

/* Edit form */
.sm-notice { padding: 2rem 0; text-align: center; opacity: 0.6; font-size: 0.9rem; line-height: 1.7; }
.sm-loading { display: flex; align-items: center; gap: 0.5rem; padding: 2rem 0; justify-content: center; opacity: 0.6; }

.sm-field { display: flex; flex-direction: column; gap: 0.35rem; }
.sm-label { font-size: 0.78rem; font-weight: 600; opacity: 0.6; text-transform: uppercase; letter-spacing: 0.03em; }
.sm-label-row { display: flex; align-items: center; justify-content: space-between; }
.sm-row2 { display: grid; grid-template-columns: 1fr 1fr; gap: 0.75rem; }

.sm-input {
  padding: 0.55rem 0.75rem;
  border-radius: 8px;
  font-size: 0.9rem;
  outline: none;
  width: 100%;
  box-sizing: border-box;
}
.is-dark .sm-input { background: rgba(255,255,255,0.07); border: 1px solid rgba(255,255,255,0.1); color: #e0e0e0; }
.is-dark .sm-input:focus { border-color: rgba(102,126,234,0.5); }
.is-dark .sm-input::placeholder { color: rgba(255,255,255,0.3); }
.is-light .sm-input { background: #f5f5f5; border: 1px solid rgba(0,0,0,0.12); color: #333; }
.is-light .sm-input:focus { border-color: rgba(102,126,234,0.6); }
.is-light .sm-input::placeholder { color: rgba(0,0,0,0.35); }

.sm-textarea {
  padding: 0.6rem 0.75rem;
  border-radius: 8px;
  font-size: 0.9rem;
  outline: none;
  resize: vertical;
  width: 100%;
  box-sizing: border-box;
  font-family: inherit;
  line-height: 1.6;
}
.is-dark .sm-textarea { background: rgba(255,255,255,0.07); border: 1px solid rgba(255,255,255,0.1); color: #e0e0e0; }
.is-dark .sm-textarea:focus { border-color: rgba(102,126,234,0.5); }
.is-dark .sm-textarea::placeholder { color: rgba(255,255,255,0.3); }
.is-dark .sm-textarea:disabled { opacity: 0.5; }
.is-light .sm-textarea { background: #f5f5f5; border: 1px solid rgba(0,0,0,0.12); color: #333; }
.is-light .sm-textarea:focus { border-color: rgba(102,126,234,0.6); }
.is-light .sm-textarea:disabled { opacity: 0.5; }

/* Episode selector */
.sm-ep-row { display: flex; flex-wrap: wrap; gap: 0.4rem; }
.sm-ep-author { font-size: 0.72rem; opacity: 0.65; }
.sm-ep-btn {
  padding: 0.35rem 0.7rem;
  border-radius: 6px;
  font-size: 0.8rem;
  cursor: pointer;
  transition: all 0.2s;
}
.is-dark .sm-ep-btn { border: 1px solid rgba(255,255,255,0.15); background: rgba(255,255,255,0.06); color: rgba(255,255,255,0.65); }
.is-dark .sm-ep-btn.active { background: rgba(102,126,234,0.4); border-color: rgba(102,126,234,0.6); color: white; }
.is-light .sm-ep-btn { border: 1px solid rgba(0,0,0,0.15); background: #f0f0f0; color: #555; }
.is-light .sm-ep-btn.active { background: rgba(102,126,234,0.15); border-color: rgba(102,126,234,0.4); color: rgba(102,126,234,0.9); }

/* Recording */
.sm-rec-row { display: flex; align-items: center; gap: 0.4rem; }
.sm-rec-dot { width: 8px; height: 8px; background: #ff4444; border-radius: 50%; animation: pulse 1s ease-in-out infinite; }
@keyframes pulse { 0%,100% { opacity: 1; } 50% { opacity: 0.4; } }
.sm-rec-time { font-size: 0.8rem; font-variant-numeric: tabular-nums; opacity: 0.8; }
.sm-rec-hint { font-size: 0.8rem; opacity: 0.6; }
.sm-asr-pulse { width: 8px; height: 8px; background: #667eea; border-radius: 50%; animation: pulse 0.8s ease-in-out infinite; }
.sm-rec-btn {
  padding: 0.3rem 0.65rem;
  border-radius: 6px;
  border: none;
  font-size: 0.78rem;
  cursor: pointer;
  transition: all 0.2s;
}
.is-dark .sm-rec-btn { background: rgba(255,255,255,0.1); color: white; }
.is-dark .sm-rec-btn:hover { background: rgba(255,255,255,0.18); }
.is-light .sm-rec-btn { background: #e8e8e8; color: #333; }
.is-light .sm-rec-btn:hover { background: #d8d8d8; }

/* Style filter */
.sm-style-row { display: flex; flex-wrap: wrap; gap: 0.4rem; }
.sm-style-btn {
  padding: 0.35rem 0.8rem;
  border-radius: 20px;
  font-size: 0.82rem;
  cursor: pointer;
  transition: all 0.2s;
  display: flex; align-items: center; gap: 0.3rem;
}
.is-dark .sm-style-btn { border: 1px solid rgba(255,255,255,0.15); background: rgba(255,255,255,0.06); color: rgba(255,255,255,0.65); }
.is-dark .sm-style-btn.active { background: rgba(102,126,234,0.4); border-color: rgba(102,126,234,0.6); color: white; }
.is-dark .sm-style-btn:disabled { opacity: 0.4; cursor: not-allowed; }
.is-light .sm-style-btn { border: 1px solid rgba(0,0,0,0.15); background: #f0f0f0; color: #555; }
.is-light .sm-style-btn.active { background: rgba(102,126,234,0.12); border-color: rgba(102,126,234,0.4); color: rgba(102,126,234,0.9); }
.is-light .sm-style-btn:disabled { opacity: 0.4; cursor: not-allowed; }

/* Template grid */
.sm-template-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 0.4rem; }
@media (max-width: 380px) { .sm-template-grid { grid-template-columns: repeat(3, 1fr); } }
.sm-tpl-btn {
  display: flex; flex-direction: column; align-items: center; justify-content: center;
  padding: 0.5rem 0.25rem;
  border-radius: 10px;
  cursor: pointer;
  transition: all 0.2s;
  gap: 0.25rem;
}
.is-dark .sm-tpl-btn { border: 1px solid rgba(255,255,255,0.1); background: rgba(255,255,255,0.05); }
.is-dark .sm-tpl-btn.active { background: rgba(102,126,234,0.3); border-color: rgba(102,126,234,0.55); }
.is-dark .sm-tpl-btn:hover { background: rgba(255,255,255,0.1); }
.is-light .sm-tpl-btn { border: 1px solid rgba(0,0,0,0.1); background: #f5f5f5; }
.is-light .sm-tpl-btn.active { background: rgba(102,126,234,0.1); border-color: rgba(102,126,234,0.35); }
.is-light .sm-tpl-btn:hover { background: #ebebeb; }
.sm-tpl-btn { font-size: 0.8rem; }

/* Save button */
.sm-save-btn {
  width: 100%;
  padding: 0.75rem;
  border: none;
  border-radius: 12px;
  font-size: 0.95rem;
  font-weight: 600;
  cursor: pointer;
  margin-top: 0.25rem;
  transition: all 0.2s;
}
.is-dark .sm-save-btn { background: rgba(102,126,234,0.6); color: white; }
.is-dark .sm-save-btn:hover:not(:disabled) { background: rgba(102,126,234,0.8); }
.is-light .sm-save-btn { background: rgba(102,126,234,0.8); color: white; }
.is-light .sm-save-btn:hover:not(:disabled) { background: rgba(102,126,234,1); }
.sm-save-btn:disabled { opacity: 0.45; cursor: not-allowed; }

/* Version list */
.sm-version-list { display: flex; flex-direction: column; gap: 0.6rem; }
.sm-version-item {
  display: flex; align-items: center; justify-content: space-between;
  padding: 0.75rem 0.9rem;
  border-radius: 10px;
}
.is-dark .sm-version-item { background: rgba(255,255,255,0.05); border: 1px solid rgba(255,255,255,0.07); }
.is-light .sm-version-item { background: #f5f5f5; border: 1px solid rgba(0,0,0,0.08); }
.sm-version-info { flex: 1; }
.sm-version-title { font-size: 0.9rem; font-weight: 600; margin-bottom: 0.2rem; }
.sm-version-date { font-size: 0.75rem; opacity: 0.5; }
.sm-restore-btn {
  padding: 0.35rem 0.8rem;
  border-radius: 6px;
  font-size: 0.8rem;
  cursor: pointer;
  transition: all 0.2s;
  white-space: nowrap;
}
.is-dark .sm-restore-btn { border: 1px solid rgba(255,255,255,0.15); background: rgba(255,255,255,0.06); color: rgba(255,255,255,0.7); }
.is-dark .sm-restore-btn:hover:not(:disabled) { background: rgba(255,255,255,0.12); color: white; }
.is-light .sm-restore-btn { border: 1px solid rgba(0,0,0,0.15); background: white; color: #555; }
.is-light .sm-restore-btn:hover:not(:disabled) { background: #f0f0f0; }
.sm-restore-btn:disabled { opacity: 0.35; cursor: not-allowed; }

/* Feedback */
.sm-error { color: #ff6b6b; font-size: 0.82rem; }
.sm-success { color: #50c878; font-size: 0.82rem; }

/* Spinners */
.sm-spinner {
  display: inline-block;
  width: 16px; height: 16px;
  border: 2px solid rgba(102,126,234,0.3);
  border-top-color: rgba(102,126,234,0.9);
  border-radius: 50%;
  animation: spin 0.8s linear infinite;
}
.sm-spinner-sm {
  display: inline-block;
  width: 10px; height: 10px;
  border: 1.5px solid rgba(255,255,255,0.2);
  border-top-color: white;
  border-radius: 50%;
  animation: spin 0.8s linear infinite;
}
@keyframes spin { to { transform: rotate(360deg); } }

/* 图片列表 */
.sm-img-list {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  margin-top: 0.4rem;
}
.sm-img-item {
  position: relative;
  width: 72px;
  height: 72px;
  border-radius: 8px;
  overflow: hidden;
  flex-shrink: 0;
}
.sm-img-thumb {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}
.sm-img-del {
  position: absolute;
  top: 2px;
  right: 2px;
  width: 18px;
  height: 18px;
  border-radius: 50%;
  border: none;
  background: rgba(0,0,0,0.65);
  color: white;
  font-size: 0.65rem;
  line-height: 1;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 0;
  transition: background 0.15s;
}
.sm-img-del:hover { background: rgba(200,0,0,0.75); }
.sm-rec-btn.disabled { opacity: 0.5; cursor: not-allowed; }
.sm-append-who { font-size: .8rem; color: #aaa; margin: 0; }
.sm-questions { margin-top: .4rem; display: flex; flex-direction: column; gap: .3rem; }
.sm-questions-hint { font-size: .75rem; color: #f0a500; margin: 0 0 .15rem; }
.sm-question-btn {
  text-align: left; background: rgba(255,255,255,.06); border: 1px solid rgba(255,255,255,.15);
  border-radius: .4rem; padding: .3rem .55rem; font-size: .8rem; color: #ddd;
  cursor: pointer; transition: background .15s;
}
.sm-question-btn:hover { background: rgba(255,255,255,.14); }
</style>
