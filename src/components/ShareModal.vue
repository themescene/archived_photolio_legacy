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
import { ref, computed, watch, onUnmounted, onMounted, nextTick, watchEffect, type Ref } from 'vue'
import { useAuthStore } from '@/stores/auth'
import { useThemeStore } from '@/stores/theme'
import { useLangStore } from '@/stores/lang'
import { API_BASE, VIDEO_API_BASE } from '@/constants/api'
import { compressImageForUpload } from '@/utils/image'
import { readSSEStream } from '@/utils/sse'
import { useRecorder } from '@/composables/useRecorder'
import { useShareExport } from '@/composables/useShareExport'
import type { EditPermissions, VersionSnapshot, AnnualReportData, Episode } from '@/types'
import type { StyleKey, TemplateId } from '@/constants/editor'

type TabKey = 'share' | 'edit' | 'history'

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
const langStore = useLangStore()
const t = (key: Parameters<typeof langStore.t>[0]) => langStore.t(key)
const tf = (key: Parameters<typeof langStore.tf>[0], ...args: (string | number)[]) => langStore.tf(key, ...args)
const STYLE_LANG_KEYS: Record<StyleKey, Parameters<typeof langStore.t>[0]> = {
  '家书': 'style_family', '独白': 'style_self', '给兄弟': 'style_bros', '给闺蜜': 'style_besties',
}
const styleLabel = (key: StyleKey) => t(STYLE_LANG_KEYS[key])
// ── 通用状态 ──
const activeTab = ref<TabKey>(props.initialTab ?? 'share')

// 监听 props.initialTab 变化，同步更新 activeTab
watch(() => props.initialTab, (newTab) => {
  if (newTab) {
    console.log('📋 initialTab changed to:', newTab)
    activeTab.value = newTab
  }
}, { immediate: true })

// ── 分享链接 ──
const inviteCode = ref('')
const inviteLoading = ref(false)
const inviteError = ref('')

const viewLink = computed(() => `${window.location.origin}/share/${props.shareId}`)
const inviteLink = computed(() =>
  inviteCode.value ? `${window.location.origin}/share/${props.shareId}/${inviteCode.value}` : ''
)


const generateInviteLink = async () => {
  console.log('📞 generateInviteLink called', {
    isLoggedIn: authStore.isLoggedIn,
    inviteLoading: inviteLoading.value,
    inviteCode: inviteCode.value,
    inviteLink: inviteLink.value,
  })

  if (!authStore.isLoggedIn) {
    inviteError.value = t('invite_login_required')
    console.warn('❌ Not logged in, cannot generate invite link')
    return
  }

  inviteLoading.value = true
  inviteError.value = ''
  inviteCode.value = ''

  try {
    console.log('🌐 Fetching invite link from API...')
    const res = await fetch(`${API_BASE}/share/${props.shareId}/invite`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${localStorage.getItem('auth_token') || ''}`
      },
      body: JSON.stringify({ max_editors: null })
    })
    const j = await res.json()
    if (j.status === 'success') {
      inviteCode.value = j.data.code
      console.log('✅ Invite link generated successfully:', inviteLink.value)
    } else {
      inviteError.value = j.message || t('invite_gen_failed')
      console.error('❌ API returned error:', j.message)
    }
  } catch (err) {
    inviteError.value = t('share_network_retry')
    console.error('❌ Network error:', err)
  } finally {
    inviteLoading.value = false
  }
}


// ── 群组信息（分享 Tab）──
const shareGroupId = ref<string | null>(null)
const groupMemberCount = ref(0)
const groupMaxMembers = ref<number | null>(null)
const groupInfoLoaded = ref(false)

// ── 作者署名 ──
const authorDisplayName = ref('')
const authorNameSaving = ref(false)
const authorNameSuccess = ref(false)
const authorNameError = ref('')

const saveAuthorName = async () => {
  const tok = localStorage.getItem('auth_token')
  if (!tok) return
  authorNameSaving.value = true
  authorNameSuccess.value = false
  authorNameError.value = ''
  try {
    const res = await fetch(`${API_BASE}/share/${props.shareId}/author-name`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${tok}` },
      body: JSON.stringify({ author_display_name: authorDisplayName.value.trim() })
    })
    const j = await res.json()
    if (j.status === 'success') {
      authorNameSuccess.value = true
      setTimeout(() => { authorNameSuccess.value = false }, 2000)
    } else {
      authorNameError.value = j.message || t('sm_save_failed')
    }
  } catch {
    authorNameError.value = t('sm_network_error')
  } finally {
    authorNameSaving.value = false
  }
}

const fetchGroupInfo = async () => {
  if (groupInfoLoaded.value) return
  try {
    const res = await fetch(`${API_BASE}/share/${props.shareId}`)
    const j = await res.json()
    if (j.status === 'success') {
      const gid = j.data.group_id || null
      shareGroupId.value = gid
      editPersonalPinned.value = !!(j.data as any).personal_pinned
      initStorageScope()
      authorDisplayName.value = j.data.author_display_name || ''
      if (gid) {
        const r2 = await fetch(`${API_BASE}/group/${gid}/memories`)
        const j2 = await r2.json()
        if (j2.status === 'success') {
          groupMemberCount.value = (j2.data.memories || []).length
          groupMaxMembers.value = j2.data.max_members ?? null
        }
      }
    }
  } catch { /* ignore */ }
  groupInfoLoaded.value = true
}

// 文件夹归属（储存范围）
const editPersonalPinned = ref(false)
type StorageScope = 'group_only' | 'group_and_personal' | 'personal_only'
const editStorageScope = ref<StorageScope>('group_only')
const leavingGroup = ref(false)
const leaveGroupError = ref('')

// 从 personal_pinned 推导初始 storageScope
const initStorageScope = () => {
  editStorageScope.value = editPersonalPinned.value ? 'group_and_personal' : 'group_only'
}

const handleStorageScopeChange = async (scope: StorageScope) => {
  leaveGroupError.value = ''

  if (scope === 'personal_only') {
    // 需要确认：脱离群组不可逆
    if (!confirm(t('sm_confirm_leave_group'))) {
      // 恢复到之前的值
      editStorageScope.value = editPersonalPinned.value ? 'group_and_personal' : 'group_only'
      return
    }
    // 调用 leave-group 接口
    const tok = localStorage.getItem('auth_token')
    if (!tok) { leaveGroupError.value = t('sm_login_required'); return }

    leavingGroup.value = true
    try {
      const res = await fetch(`${API_BASE}/share/${props.shareId}/leave-group`, {
        method: 'PUT',
        headers: { 'Authorization': `Bearer ${tok}` },
      })
      const j = await res.json()
      if (j.status === 'success') {
        shareGroupId.value = null
        editPersonalPinned.value = true
        emit('updated')
      } else {
        leaveGroupError.value = j.message || t('sm_op_failed')
        editStorageScope.value = editPersonalPinned.value ? 'group_and_personal' : 'group_only'
      }
    } catch {
      leaveGroupError.value = t('sm_network_error')
      editStorageScope.value = editPersonalPinned.value ? 'group_and_personal' : 'group_only'
    } finally {
      leavingGroup.value = false
    }
    return
  }

  // group_only 或 group_and_personal：只更新 personal_pinned 状态
  editStorageScope.value = scope
  editPersonalPinned.value = scope === 'group_and_personal'
}

// 人数上限设置
const maxMembersShown = ref(false)
const maxMembersInput = ref('')
const maxMembersSaving = ref(false)
const maxMembersError = ref('')
const maxMembersSuccess = ref(false)

const updateMaxMembers = async () => {
  if (!shareGroupId.value) return
  const tok = localStorage.getItem('auth_token')
  if (!tok) return
  const val = maxMembersInput.value.trim()
  const newMax = val === '' ? null : parseInt(val, 10)
  if (newMax !== null && (isNaN(newMax) || newMax < groupMemberCount.value)) {
    maxMembersError.value = tf('sm_max_members_min_error', groupMemberCount.value)
    return
  }
  maxMembersSaving.value = true
  maxMembersError.value = ''
  try {
    const res = await fetch(`${API_BASE}/group/${shareGroupId.value}/max-members`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${tok}` },
      body: JSON.stringify({ max_members: newMax }),
    })
    const j = await res.json()
    if (j.status === 'success') {
      groupMaxMembers.value = newMax
      maxMembersSuccess.value = true
      maxMembersShown.value = false
      setTimeout(() => { maxMembersSuccess.value = false }, 2000)
    } else {
      maxMembersError.value = j.message || t('sm_set_failed')
    }
  } catch {
    maxMembersError.value = t('sm_network_error')
  } finally {
    maxMembersSaving.value = false
  }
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
    const res = await fetch(`${API_BASE}/share/${props.shareId}/permissions`, { headers })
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
    const res = await fetch(`${API_BASE}/share/${props.shareId}/begin-edit`, {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${tok}` }
    })
    const j = await res.json()
    if (j.status === 'success') {
      hasEditLock.value = true
      return true
    }
    editError.value = j.message || t('sm_lock_failed')
    return false
  } catch {
    editError.value = t('sm_network_error')
    return false
  }
}

const releaseEditLock = async () => {
  if (!hasEditLock.value) return
  const tok = localStorage.getItem('auth_token')
  if (!tok) return
  try {
    await fetch(`${API_BASE}/share/${props.shareId}/end-edit`, {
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
const editImages = ref<Array<{ image_url: string; display_order: number; media_type?: 'image' | 'video'; is_cover_only?: boolean; thumbnail_url?: string | null }>>([])
const uploadingImage = ref(false)
const uploadingVideo = ref(false)
// AI 分析返回的引导问题（上传图片时获取，点击可插入正文）
const editImageQuestions = ref<string[]>([])
// editStyle 是当前 episode 的文风 tag，始终与 editBody 一起保存，两者必须同步。
// 规则：只通过 applyStyle / clearStyle / populateEditFields 三处修改，不自动联动。
const editStyle = ref<StyleKey | null>(null)
// 是否在成品中展示播放录音按钮（默认 true）
const editShowAudio = ref(true)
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
// 初始化时使用传入的 episode 索引（修复合并报告编辑时默认跳到第一章的问题）
if (props.initialEpisodeIdx !== undefined && props.initialEpisodeIdx > 0) {
  selectedEpIdx.value = props.initialEpisodeIdx
}

const TEMPLATES = computed(() => ([
  { id: 'wooden_box' as TemplateId,    label: t('template_wooden_box') },
  { id: 'food' as TemplateId,          label: t('template_food') },
  { id: 'work' as TemplateId,          label: t('template_work') },
  { id: 'entertainment' as TemplateId, label: t('template_entertainment') },
  { id: 'sports' as TemplateId,        label: t('template_sports') },
  { id: 'hobby' as TemplateId,         label: t('template_hobby') },
  { id: 'reflection' as TemplateId,    label: t('template_reflection') },
  { id: 'pixel_surf' as TemplateId,    label: t('template_pixel_surf') },
  { id: 'valentine' as TemplateId,     label: t('template_valentine') },
  { id: 'travel_vlog' as TemplateId,   label: t('template_travel_vlog') },
]))


const currentEp = computed((): Episode | null => {
  if (!fullReport.value) return null
  return fullReport.value.episodes[selectedEpIdx.value] ?? null
})

// ── 分享导出 ──
const { isExporting, exportError: shareExportError, exportShare } = useShareExport({
  shareId: computed(() => props.shareId),
  report: fullReport,   // 支持合并报告（多 episode）
})

// 分别跟踪两个下载按钮的加载状态
const isExportingInvite = ref(false)
const isExportingView = ref(false)

const copyViewLink = async () => {
  if (!fullReport.value) await loadReportForEdit()
  isExportingView.value = true
  try {
    await exportShare('view', viewLink.value)
  } finally {
    isExportingView.value = false
  }
}

const copyInviteLink = async () => {
  if (!fullReport.value) await loadReportForEdit()
  isExportingInvite.value = true
  try {
    await exportShare('edit', inviteLink.value)
  } finally {
    isExportingInvite.value = false
  }
}

// 复制成功反馈
const copyViewSuccess = ref(false)
const copyInviteSuccess = ref(false)

// 纯复制链接文本（不下载图片）
const copyViewLinkText = async () => {
  try {
    await navigator.clipboard.writeText(viewLink.value)
  } catch {
    const input = document.createElement('input')
    input.value = viewLink.value
    document.body.appendChild(input)
    input.select()
    document.execCommand('copy')
    document.body.removeChild(input)
  }
  copyViewSuccess.value = true
  setTimeout(() => { copyViewSuccess.value = false }, 2000)
}

const copyInviteLinkText = async () => {
  try {
    await navigator.clipboard.writeText(inviteLink.value)
  } catch {
    const input = document.createElement('input')
    input.value = inviteLink.value
    document.body.appendChild(input)
    input.select()
    document.execCommand('copy')
    document.body.removeChild(input)
  }
  copyInviteSuccess.value = true
  setTimeout(() => { copyInviteSuccess.value = false }, 2000)
}

const loadReportForEdit = async () => {
  reportLoading.value = true
  editError.value = ''
  try {
    const res = await fetch(`${API_BASE}/share/${props.shareId}`)
    const j = await res.json()
    if (j.status === 'success' && j.data?.report) {
      fullReport.value = j.data.report
      populateEditFields()
    } else {
      editError.value = t('sm_load_failed')
    }
  } catch {
    editError.value = t('sm_network_error')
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
    _originalEditBody.value = editBody.value
    editTemplate.value = ep.template_id as TemplateId || 'food'
    editAudioUrl.value = ep.audio_url || ''
    editImages.value = [...(ep.images || [])].sort((a, b) => a.display_order - b.display_order)
  }
  editImageQuestions.value = []  // 切换章节时清空上一次的引导问题
  // 文风来源优先级：per-episode style > report 顶层 report_style > null
  const epStyle = ep ? (ep.copywriting as any).style as StyleKey | undefined : undefined
  const reportStyle = (fullReport.value as any).report_style as StyleKey | undefined
  editStyle.value = epStyle ?? reportStyle ?? null
  // show_audio 默认 true，只有明确设为 false 时才关闭
  editShowAudio.value = ep ? (ep as any).show_audio !== false : true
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

// 如果 initialTab 为 edit/history/share，组件挂载时自动加载
onMounted(async () => {
  fetchGroupInfo()  // fire & forget，不阻塞弹窗打开

  // 使用 nextTick 确保 DOM 和响应式数据都已准备好
  await nextTick()

  if (props.initialTab === 'edit') {
    await fetchPerms()
    await loadReportForEdit()
  } else if (props.initialTab === 'history') {
    await fetchVersions()
  } else if (props.initialTab === 'share' || activeTab.value === 'share') {
    // 自动生成邀请链接
    if (!inviteLink.value && !inviteLoading.value && !inviteError.value) {
      console.log('🔄 Auto-generating invite link on mount')
      generateInviteLink()
    }
  }
})

// 使用 watchEffect 监听 activeTab，首次加载和每次切换都会执行
watchEffect(() => {
  if (activeTab.value === 'share' && !inviteLink.value && !inviteLoading.value && !inviteError.value) {
    generateInviteLink()
  }
})

const saveEdit = async () => {
  if (!canEdit.value) return
  editSaving.value = true
  editError.value = ''
  editSuccess.value = false

  const tok = localStorage.getItem('auth_token')
  if (!tok) { editError.value = t('sm_login_required'); editSaving.value = false; return }

  // 获取编辑锁
  const locked = await acquireEditLock()
  if (!locked) { editSaving.value = false; return }

  try {
    const ep = currentEp.value
    const updates: Record<string, unknown> = {
      report_title: editTitle.value,
      report_style: editStyle.value ?? null,  // 保持顶层兼容
      ...(shareGroupId.value ? { personal_pinned: editPersonalPinned.value } : {}),
      author_display_name: authorDisplayName.value.trim(),  // 署名（空字符串 = 用户名默认）
    }
    if (ep) {
      updates.episode_patch = {
        episode_id: ep.episode_id,
        copywriting: {
          h1: editTitle.value,
          h2: editH2.value,
          body: editBody.value,
          style: editStyle.value,  // ← 权威来源：per-episode style，与 body 同步
        },
        template_id: editTemplate.value,
        audio_url: editAudioUrl.value,
        images: editImages.value,
        show_audio: editShowAudio.value,
      }
    }

    const res = await fetch(`${API_BASE}/share/${props.shareId}/update`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${tok}`
      },
      body: JSON.stringify(updates)
    })
    const j = await res.json()
    if (j.status === 'success') {
      _originalEditBody.value = editBody.value  // 保存成功后重置脏状态
      editSuccess.value = true
      emit('updated')
      setTimeout(() => { editSuccess.value = false }, 2500)
    } else {
      editError.value = j.message || t('sm_save_failed')
    }
  } catch {
    editError.value = t('sm_network_error')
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
    const res = await fetch(`${API_BASE}/apply-style`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: sendText, style, context, is_incremental: isIncremental, lang: langStore.lang }),
      signal: _styleAbort.signal,
    })
    if (!res.ok || !res.body) throw new Error(t('sm_request_failed'))

    let accumulated = ''
    await readSSEStream(res, (msg: any) => {
      if (msg.type === 'token') {
        accumulated += msg.text
        editBody.value = isIncremental ? (context + accumulated) : accumulated
      } else if (msg.type === 'done') {
        return true  // 提前终止读取
      } else if (msg.type === 'error') {
        editError.value = t('sm_style_failed')
        editBody.value = currentText
        editStyle.value = null
      }
    })
  } catch (e: any) {
    if (e?.name !== 'AbortError') {
      editError.value = t('sm_style_failed')
      editBody.value = currentText
      editStyle.value = null
    }
  } finally {
    styleLoading.value = false
    _styleAbort = null
  }
}

// ── 录音 ──（使用 useRecorder composable）
const { isRecording, recordingTime, formatRecordingTime, startRecording, stopRecording } = useRecorder({
  onAudioReady: (audioFile) => runASR(audioFile, editBody, url => { editAudioUrl.value = url }),
  onError: (msg) => { editError.value = msg },
})
const asrLoading = ref(false)

const runASR = async (audioFile: File, targetBody: Ref<string>, onAudioUrl?: (url: string) => void, onDone?: () => void) => {
  const sessionId = (window as any).__pianyu_session_id ||
    localStorage.getItem('pianyu_session_id') ||
    crypto.randomUUID()

  console.log('[ShareModal] runASR called, audioFile:', audioFile.name, audioFile.size, audioFile.type)
  asrLoading.value = true
  const form = new FormData()
  form.append('session_id', sessionId)
  form.append('audio', audioFile)
  let accumulated = ''

  try {
    console.log('[ShareModal] Sending ASR request to:', `${API_BASE}/asr-quick`)
    const res = await fetch(`${API_BASE}/asr-quick`, { method: 'POST', body: form })
    console.log('[ShareModal] ASR response status:', res.status, res.ok)
    if (!res.ok || !res.body) throw new Error(tf('sm_asr_req_failed', res.status))

    await readSSEStream(res, (msg: any) => {
      console.log('[ShareModal] ASR SSE message:', msg)
      if (msg.type === 'text') {
        accumulated += msg.text
        targetBody.value = targetBody.value + msg.text
      } else if (msg.type === 'done') {
        if (msg.full_text) {
          targetBody.value = targetBody.value.slice(0, targetBody.value.length - accumulated.length) + msg.full_text
        }
        // 后端在 done 事件里返回已保存的音频相对路径，拼成绝对 URL 供保存使用
        if (msg.audio_url && onAudioUrl) {
          const base = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/api$/, '') || window.location.origin.replace(/:\d+$/, ':5000')
          onAudioUrl(msg.audio_url.startsWith('http') ? msg.audio_url : base + msg.audio_url)
        }
        if (onDone) onDone()
      } else if (msg.type === 'error') {
        console.error('[ShareModal] ASR error from backend:', msg)
        editError.value = tf('sm_transcribe_failed', msg.message || t('sm_unknown_error'))
      }
    })
  } catch (e: any) {
    console.error('[ShareModal] runASR exception:', e)
    editError.value = tf('sm_transcribe_failed', e?.message || t('sm_unknown_error'))
  }
  finally { asrLoading.value = false }
}

// ── 图片上传（编辑时更换图片）──

const uploadEpisodeImage = async (
  file: File,
  targetImages: Ref<Array<{ image_url: string; display_order: number; media_type?: 'image' | 'video'; is_cover_only?: boolean; thumbnail_url?: string | null }>>,
  targetQuestions: Ref<string[]>
) => {
  uploadingImage.value = true
  editError.value = ''
  const sessionId = (window as any).__pianyu_session_id || localStorage.getItem('pianyu_session_id') || `edit_${props.shareId}`

  try {
    // 1️⃣ 前端压缩（避免直接上传超大原图）
    const { highQuality: compressed } = await compressImageForUpload(file)

    // 2️⃣ 快速上传（不等 AI 识别），图片立即出现在界面上
    const form = new FormData()
    form.append('image', compressed)
    form.append('session_id', sessionId)
    form.append('analyze', '0')
    const res = await fetch(`${API_BASE}/upload-image`, { method: 'POST', body: form })
    const j = await res.json()
    if (j.status !== 'success') { editError.value = j.message || t('sm_img_upload_failed'); return }

    const newOrder = targetImages.value.length
    targetImages.value = [...targetImages.value, { image_url: j.data.image_url, display_order: newOrder, media_type: 'image' as const }]
    uploadingImage.value = false  // ← 此时图片已展示，取消加载态

    // 3️⃣ 静默后台 AI 识别（不阻塞 UI，完成后更新引导问题）
    ;(async () => {
      try {
        const res2 = await fetch(`${API_BASE}/analyze-image-url`, {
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
  } catch { editError.value = t('sm_img_upload_failed'); uploadingImage.value = false }
}

const removeImage = (idx: number, targetImages: Ref<Array<{ image_url: string; display_order: number; media_type?: 'image' | 'video'; is_cover_only?: boolean; thumbnail_url?: string | null }>>) => {
  targetImages.value = targetImages.value.filter((_, i) => i !== idx).map((img, i) => ({ ...img, display_order: i }))
}

// 包装函数供模板调用（避免模板中 ref 自动解包导致的类型错误）
const addEditImage = (file: File) => uploadEpisodeImage(file, editImages, editImageQuestions)
const removeEditImage = (idx: number) => removeImage(idx, editImages)

// ── 视频上传（编辑时追加视频，与 UploadView 保持一致：异步转码 + 轮询）──
const VIDEO_MAX_BYTES_SM = 500 * 1024 * 1024  // 500MB 上限
const VIDEO_WARN_BYTES_SM = 50 * 1024 * 1024  // >50MB 给提示但不拦截

/** 视频上传进度（0-100；null = 不在上传/转码阶段显示百分比） */
const videoUploadProgress = ref<number | null>(null)
const videoLargeWarn = ref(false)  // tracks whether the current editError is the large-file warning

/** XHR 上传（有进度事件） */
const _xhrUploadVideoSM = (url: string, form: FormData, signal: AbortSignal): Promise<{status: number, text: string}> =>
  new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    xhr.upload.addEventListener('progress', (e) => {
      if (e.lengthComputable) videoUploadProgress.value = Math.round(e.loaded / e.total * 100)
    })
    xhr.addEventListener('load', () => resolve({ status: xhr.status, text: xhr.responseText }))
    xhr.addEventListener('error', () => reject(new Error(t('sm_network_error'))))
    xhr.addEventListener('abort', () => { const e = new Error('AbortError'); e.name = 'AbortError'; reject(e) })
    signal.addEventListener('abort', () => xhr.abort())
    xhr.open('POST', url)
    xhr.send(form)
  })

const uploadEpisodeVideo = async (file: File) => {
  // iOS 微信 WKWebView 会冻结 JS 线程，必须拦截
  const isIosWechat = /MicroMessenger/i.test(navigator.userAgent) && /iPhone/i.test(navigator.userAgent)
  if (isIosWechat) {
    editError.value = t('sm_video_ios_wechat')
    return
  }
  const sizeMB = (file.size / 1024 / 1024).toFixed(1)
  if (file.size > VIDEO_MAX_BYTES_SM) {
    editError.value = tf('sm_video_too_large', sizeMB)
    return
  }
  if (file.size > VIDEO_WARN_BYTES_SM) {
    editError.value = tf('sm_video_large_warn', sizeMB)
    videoLargeWarn.value = true
  }

  uploadingVideo.value = true
  videoUploadProgress.value = 0
  editError.value = videoLargeWarn.value ? editError.value : ''  // 保留大文件提示
  const sessionId = (window as any).__pianyu_session_id || localStorage.getItem('pianyu_session_id') || `edit_${props.shareId}`

  const uploadAbort = new AbortController()
  const uploadTimeout = setTimeout(() => uploadAbort.abort(), 600_000)  // 10分钟上传超时

  try {
    // ① 上传文件（XHR，有进度条）
    const form = new FormData()
    form.append('video', file)
    form.append('session_id', sessionId)
    const { text } = await _xhrUploadVideoSM(`${VIDEO_API_BASE}/upload-video`, form, uploadAbort.signal)
    videoUploadProgress.value = null  // 进入转码阶段
    clearTimeout(uploadTimeout)

    const j = JSON.parse(text)
    if (j.status !== 'success' || !j.data?.job_id) {
      editError.value = j.message || t('sm_video_upload_failed')
      return
    }

    // ② 轮询转码进度（最多 10 分钟，每 3 秒一次）
    const jobId: string = j.data.job_id
    let done = false
    for (let attempt = 0; attempt < 200; attempt++) {
      await new Promise(r => setTimeout(r, 3000))
      try {
        const sr = await fetch(`${VIDEO_API_BASE}/video-status/${jobId}`)
        const sj = await sr.json()
        if (sj.data?.status === 'done') {
          const newOrder = editImages.value.length
          editImages.value = [...editImages.value, {
            image_url: sj.data.video_url,
            display_order: newOrder,
            media_type: 'video' as const,
            thumbnail_url: sj.data.thumbnail_url || null,
          }]
          if (!file.size || videoLargeWarn.value) { editError.value = ''; videoLargeWarn.value = false }
          done = true
          break
        } else if (sj.data?.status === 'error') {
          editError.value = sj.data.message || t('sm_video_transcode_failed')
          done = true
          break
        }
      } catch { /* 单次网络抖动，继续重试 */ }
    }
    if (!done) editError.value = t('sm_video_transcode_timeout')
  } catch (err: any) {
    clearTimeout(uploadTimeout)
    if (err?.name === 'AbortError') {
      editError.value = t('sm_video_upload_timeout')
    } else {
      editError.value = t('sm_video_upload_network')
    }
  } finally {
    uploadingVideo.value = false
    videoUploadProgress.value = null
  }
}

// ── 版本历史 ──
const versions = ref<VersionSnapshot[]>([])
const versionsLoading = ref(false)
const versionRestoring = ref<string | null>(null)
const versionError = ref('')

const fetchVersions = async () => {
  versionsLoading.value = true
  versionError.value = ''
  try {
    const res = await fetch(`${API_BASE}/share/${props.shareId}/versions`)
    const j = await res.json()
    if (j.status === 'success') versions.value = j.data.versions || []
    else versionError.value = j.message || t('sm_load_failed')
  } catch { versionError.value = t('sm_network_error') }
  finally { versionsLoading.value = false }
}

const restoreVersion = async (versionId: string) => {
  if (!authStore.isLoggedIn) { versionError.value = t('sm_login_required'); return }
  const tok = localStorage.getItem('auth_token')
  versionRestoring.value = versionId
  versionError.value = ''
  try {
    const res = await fetch(`${API_BASE}/share/${props.shareId}/versions/${versionId}/restore`, {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${tok || ''}` }
    })
    const j = await res.json()
    if (j.status === 'success') {
      emit('updated')
      await fetchVersions()
    } else {
      versionError.value = j.message || t('sm_restore_failed')
    }
  } catch { versionError.value = t('sm_network_error') }
  finally { versionRestoring.value = null }
}

const formatDate = (iso: string) => {
  try {
    const locale = langStore.lang === 'zh' ? 'zh-CN' : 'en-US'
    return new Date(iso).toLocaleString(locale, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })
  } catch { return iso }
}

// ==================== 未保存退出提示 ====================
/** 编辑 Tab 加载时的原始 body，用于判断是否有未保存修改 */
const _originalEditBody = ref('')

/** 编辑模式下内容发生了变化 */
const isEditDirty = computed(() =>
  activeTab.value === 'edit' && editBody.value !== _originalEditBody.value
)

const _smBeforeUnloadHandler = (e: BeforeUnloadEvent) => {
  e.preventDefault()
  e.returnValue = ''
}

watch(isEditDirty, (dirty) => {
  if (dirty) {
    window.addEventListener('beforeunload', _smBeforeUnloadHandler)
  } else {
    window.removeEventListener('beforeunload', _smBeforeUnloadHandler)
  }
})

// 关闭时清理
const handleClose = async () => {
  if (_styleAbort) _styleAbort.abort()
  if (isRecording.value) stopRecording()
  window.removeEventListener('beforeunload', _smBeforeUnloadHandler)
  await releaseEditLock()
  emit('close')
}

onUnmounted(async () => {
  if (_styleAbort) _styleAbort.abort()
  window.removeEventListener('beforeunload', _smBeforeUnloadHandler)
  await releaseEditLock()
})
</script>

<template>
  <Teleport to="body">
    <div class="sm-overlay">
      <div class="sm-panel" :class="themeStore.isDark ? 'is-dark' : 'is-light'">

        <!-- 头部 -->
        <div class="sm-header">
          <span class="sm-header-title">{{ shareTitle || t('site_title') }}</span>
          <button class="sm-close" @click="handleClose"><SvgIcon name="close" size="1.1em" /></button>
        </div>

        <!-- Tab 栏 -->
        <div class="sm-tabs">
          <button
            v-for="tab in ([['share', t('sm_tab_share')],['edit', t('sm_tab_edit')],['history', t('sm_tab_history')]] as [TabKey,string][])"
            :key="tab[0]"
            class="sm-tab"
            :class="{ active: activeTab === tab[0] }"
            @click="onTabChange(tab[0])"
          >{{ tab[1] }}</button>
        </div>

        <!-- ── 分享 Tab ── -->
        <div v-if="activeTab === 'share'" class="sm-body">
          <!-- 邀 TA 共创回忆 -->
          <div class="sm-section">
            <div class="sm-section-label">{{ t('sm_invite_cocreate_label') }}</div>

            <!-- 群组成员数 -->
            <div v-if="groupInfoLoaded" class="sm-member-status">
              <template v-if="shareGroupId">
                {{ t('sm_current_members') }}<strong v-if="groupMaxMembers !== null">({{ groupMemberCount }}/{{ groupMaxMembers }})</strong><strong v-else>({{ groupMemberCount }})</strong>
              </template>
              <span v-else class="sm-member-none">{{ t('sm_no_members') }}</span>
            </div>

            <!-- 设置人数上限（有群组时可见） -->
            <div v-if="shareGroupId && groupInfoLoaded" class="sm-max-members-section">
              <button class="sm-text-btn" @click="maxMembersShown = !maxMembersShown">
                {{ maxMembersShown ? '▾' : '▸' }} {{ t('sm_set_max_members') }}
                <span class="sm-current-limit">{{ groupMaxMembers !== null ? tf('sm_max_limit_set', groupMaxMembers) : t('sm_max_limit_none') }}</span>
              </button>
              <div v-if="maxMembersShown" class="sm-max-members-form">
                <p class="sm-hint">{{ t('sm_max_members_hint') }}</p>
                <div class="sm-max-members-input-row">
                  <input
                    class="sm-input sm-max-members-num"
                    v-model="maxMembersInput"
                    type="number"
                    :min="groupMemberCount"
                    :placeholder="t('sm_max_members_placeholder')"
                  />
                  <button class="sm-step-btn sm-no-limit-btn" @click="maxMembersInput = ''">{{ t('sm_no_limit') }}</button>
                  <button class="sm-save-btn sm-confirm-btn" @click="updateMaxMembers" :disabled="maxMembersSaving">
                    {{ maxMembersSaving ? t('sm_saving') : t('btn_confirm') }}
                  </button>
                </div>
                <p v-if="maxMembersError" class="sm-error">{{ maxMembersError }}</p>
                <p v-if="maxMembersSuccess" class="sm-success"><SvgIcon name="check" size="1em" /> {{ t('sm_updated') }}</p>
              </div>
            </div>

            <!-- 加载中状态 -->
            <div v-if="inviteLoading" class="sm-loading-box">
              <div class="sm-spinner"></div>
              <p>{{ t('invite_generating') }}</p>
            </div>

            <!-- 错误状态 -->
            <template v-else-if="inviteError">
              <p class="sm-error">{{ inviteError }}</p>
              <button class="sm-generate-btn" @click="generateInviteLink">
                {{ t('sm_retry_invite') }}
              </button>
            </template>

            <!-- 成功状态：显示下载按钮和链接 -->
            <template v-else-if="inviteLink">
              <button class="sm-download-btn" @click="copyInviteLink" :disabled="isExportingInvite">
                {{ isExportingInvite ? t('invite_exporting') : t('sm_download_invite') }}
              </button>

              <div class="sm-link-row mt-8">
                <input class="sm-link-input" readonly :value="inviteLink" @focus="($event.target as HTMLInputElement).select()" />
                <button class="sm-copy-btn" :class="{ 'sm-copy-success': copyInviteSuccess }" @click="copyInviteLinkText">{{ copyInviteSuccess ? t('copied') : t('invite_copy') }}</button>
              </div>
              <p class="sm-hint warn"><SvgIcon name="warning" size="1em" /> {{ t('sm_invite_warn') }}</p>

              <!-- 重新生成链接（小按钮，不突出） -->
              <button class="sm-text-btn" style="margin-top: 0.5rem; font-size: 0.8rem;" @click="generateInviteLink">
                <SvgIcon name="refresh" size="1em" /> {{ t('sm_regen_invite') }}
              </button>
            </template>
          </div>

          <div class="sm-divider"></div>

          <!-- 邀 TA 查看回忆 -->
          <div class="sm-section">
            <div class="sm-section-label">{{ t('sm_invite_view_label') }}</div>

            <button class="sm-download-btn" @click="copyViewLink" :disabled="isExportingView">
              {{ isExportingView ? t('invite_exporting') : t('sm_download_view') }}
            </button>

            <div class="sm-link-row mt-8">
              <input class="sm-link-input" readonly :value="viewLink" @focus="($event.target as HTMLInputElement).select()" />
              <button class="sm-copy-btn" :class="{ 'sm-copy-success': copyViewSuccess }" @click="copyViewLinkText">{{ copyViewSuccess ? t('copied') : t('invite_copy') }}</button>
            </div>
            <p class="sm-hint">{{ t('sm_view_hint') }}</p>
          </div>

          <div class="sm-divider"></div>


          <div class="sm-divider"></div>

          <!-- 我的署名 -->
          <div v-if="authStore.isLoggedIn && groupInfoLoaded" class="sm-section sm-author-section">
            <div class="sm-section-label">{{ t('sm_my_signature') }}</div>
            <p class="sm-hint">{{ t('sm_signature_hint') }}</p>
            <div class="sm-author-row">
              <input
                class="sm-input sm-author-input"
                v-model="authorDisplayName"
                :placeholder="t('sm_signature_placeholder')"
                maxlength="30"
              />
              <button class="sm-save-btn" @click="saveAuthorName" :disabled="authorNameSaving">
                {{ authorNameSaving ? t('sm_saving') : t('btn_confirm') }}
              </button>
            </div>
            <p v-if="authorNameError" class="sm-error">{{ authorNameError }}</p>
            <p v-if="authorNameSuccess" class="sm-success"><SvgIcon name="check" size="1em" /> {{ t('sm_updated') }}</p>
          </div>

          <p v-if="shareExportError" class="sm-error" style="margin-top:12px">{{ t('sm_export_failed_prefix') }}{{ shareExportError }}</p>
        </div>

        <!-- ── 编辑 Tab ── -->
        <div v-else-if="activeTab === 'edit'" class="sm-body">
          <!-- 未登录 -->
          <div v-if="!authStore.isLoggedIn" class="sm-notice">
            <p>{{ t('sm_edit_login_required') }}</p>
          </div>

          <!-- 权限加载中 -->
          <div v-else-if="permsLoading || reportLoading" class="sm-loading">
            <span class="sm-spinner"></span> {{ t('sm_loading') }}
          </div>

          <!-- 无编辑权限 -->
          <div v-else-if="editPerms && !editPerms.can_edit" class="sm-notice">
            <p style="white-space: pre-line">{{ t('sm_no_edit_perm') }}</p>
          </div>

          <!-- 被其他人锁定 -->
          <div v-else-if="lockBlocked" class="sm-notice">
            <p><SvgIcon name="lock" size="1em" /> {{ t('sm_edit_locked') }}</p>
          </div>

          <!-- 编辑表单 -->
          <template v-else-if="fullReport">
            <!-- 标题（画匣子标题与主标题合并） -->
            <div class="sm-field">
              <label class="sm-label">{{ t('sm_title_label') }}</label>
              <input class="sm-input" v-model="editTitle" :placeholder="t('sm_title_placeholder')" maxlength="60" />
            </div>

            <!-- 作者署名（群组模式下，且当前用户可编辑自己的章节时显示） -->
            <div v-if="shareGroupId && groupInfoLoaded && isCurrentEpEditable" class="sm-field">
              <label class="sm-label">{{ t('sm_my_signature') }}</label>
              <input class="sm-input" v-model="authorDisplayName" :placeholder="t('sm_signature_placeholder')" maxlength="30" />
              <p class="sm-hint" style="margin-top:4px">{{ t('sm_signature_save_hint') }}</p>
            </div>

            <!-- 储存范围（有 group_id 时显示下拉） -->
            <div v-if="shareGroupId && groupInfoLoaded" class="sm-field">
              <label class="sm-label">{{ t('sm_save_location') }}</label>
              <select
                class="sm-input sm-scope-select"
                :value="editStorageScope"
                :disabled="leavingGroup"
                @change="handleStorageScopeChange(($event.target as HTMLSelectElement).value as any)"
              >
                <option value="group_only">{{ t('sm_scope_group_only') }}</option>
                <option value="group_and_personal">{{ t('sm_scope_both') }}</option>
                <option value="personal_only">{{ t('sm_scope_personal') }}</option>
              </select>
              <p v-if="editStorageScope === 'group_and_personal'" class="sm-hint" style="margin-top:4px">{{ t('sm_scope_both_hint') }}</p>
              <p v-if="leavingGroup" class="sm-hint" style="margin-top:4px;color:#f0a500">{{ t('sm_leaving_group') }}</p>
              <p v-if="leaveGroupError" class="sm-error" style="margin-top:4px">{{ leaveGroupError }}</p>
            </div>

            <!-- 多 episode 时显示选择器；ASR 进行中禁止切换，防止结果写入错误的章节 -->
            <div v-if="fullReport.episodes.length > 1" class="sm-field">
              <label class="sm-label">{{ t('sm_select_chapter') }}</label>
              <div class="sm-ep-row">
                <button
                  v-for="(ep, idx) in fullReport.episodes"
                  :key="ep.episode_id"
                  class="sm-ep-btn"
                  :class="{ active: selectedEpIdx === idx }"
                  :disabled="asrLoading && selectedEpIdx !== idx"
                  :title="asrLoading && selectedEpIdx !== idx ? t('sm_asr_lock_tooltip') : ''"
                  @click="selectedEpIdx = idx"
                >
                  {{ tf('sm_chapter_num', idx + 1) }}
                  <span v-if="(ep as any).author_display_name" class="sm-ep-author">· {{ (ep as any).author_display_name }}</span>
                </button>
              </div>
              <p v-if="asrLoading" class="sm-hint" style="color:#f0a500"><SvgIcon name="warning" size="1em" /> {{ t('sm_asr_locked') }}</p>
            </div>

            <!-- 当前 episode 可编辑：显示完整表单 -->
            <template v-if="isCurrentEpEditable">

              <!-- 正文 + 录音 -->
              <div class="sm-field">
                <div class="sm-label-row">
                  <label class="sm-label">{{ t('sm_body_label') }}</label>
                  <div class="sm-rec-row">
                    <template v-if="isRecording">
                      <span class="sm-rec-dot"></span>
                      <span class="sm-rec-time">{{ formatRecordingTime(recordingTime) }}</span>
                      <button class="sm-rec-btn" @click="stopRecording">{{ t('btn_stop') }}</button>
                    </template>
                    <template v-else-if="asrLoading">
                      <span class="sm-asr-pulse"></span>
                      <span class="sm-rec-hint">{{ t('text_transcribing') }}</span>
                    </template>
                    <template v-else>
                      <button class="sm-rec-btn" @click="startRecording">{{ t('sm_record_btn') }}</button>
                    </template>
                  </div>
                </div>
                <textarea
                  class="sm-textarea"
                  v-model="editBody"
                  :disabled="asrLoading || styleLoading"
                  :placeholder="t('sm_body_placeholder')"
                  rows="5"
                ></textarea>
                <!-- AI 引导问题（上传图片后出现，点击可追加到正文） -->
                <div v-if="editImageQuestions.length" class="sm-questions">
                  <p class="sm-questions-hint"><SvgIcon name="lightbulb" size="1em" /> {{ t('sm_img_questions_hint') }}</p>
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
                <label class="sm-label">{{ t('style_label') }}</label>
                <div class="sm-style-row">
                  <button class="sm-style-btn" :class="{ active: !editStyle }" @click="clearStyle">{{ t('style_original') }}</button>
                  <button
                    v-for="sk in (['家书','独白','给兄弟','给闺蜜'] as StyleKey[])"
                    :key="sk"
                    class="sm-style-btn"
                    :class="{ active: editStyle === sk, loading: styleLoading && editStyle === sk }"
                    :disabled="styleLoading"
                    @click="applyStyle(sk)"
                  >
                    <span v-if="styleLoading && editStyle === sk" class="sm-spinner-sm"></span>
                    {{ styleLabel(sk) }}
                  </button>
                </div>
              </div>

              <!-- 展示录音按钮 -->
              <div class="sm-field">
                <label class="sm-label">{{ t('sm_audio_playback') }}</label>
                <label class="sm-folder-check">
                  <input type="checkbox" v-model="editShowAudio" />
                  <span>{{ t('sm_show_audio') }}</span>
                </label>
              </div>

              <!-- 图片/视频管理 -->
              <div class="sm-field">
                <div class="sm-label-row">
                  <label class="sm-label">{{ t('sm_media_label') }}</label>
                  <label class="sm-rec-btn" :class="{ disabled: uploadingImage || uploadingVideo }">
                    {{ uploadingImage ? t('sm_img_uploading') : t('sm_add_image') }}
                    <input type="file" accept="image/*" style="display:none" :disabled="uploadingImage || uploadingVideo"
                      @change="e => { const f = (e.target as HTMLInputElement).files?.[0]; if (f) addEditImage(f); (e.target as HTMLInputElement).value = '' }" />
                  </label>
                  <label class="sm-rec-btn" :class="{ disabled: uploadingImage || uploadingVideo }" style="margin-left:6px">
                    {{ uploadingVideo ? (videoUploadProgress !== null ? tf('sm_video_uploading_pct', videoUploadProgress) : t('sm_video_transcoding_text')) : t('sm_add_video') }}
                    <input type="file" accept="video/*" style="display:none" :disabled="uploadingImage || uploadingVideo"
                      @change="e => { const f = (e.target as HTMLInputElement).files?.[0]; if (f) uploadEpisodeVideo(f); (e.target as HTMLInputElement).value = '' }" />
                  </label>
                  <!-- 视频上传进度条 -->
                  <div v-if="uploadingVideo && videoUploadProgress !== null" class="sm-video-progress-track" style="width:100%;margin-top:6px">
                    <div class="sm-video-progress-fill" :style="{ width: videoUploadProgress + '%' }"></div>
                  </div>
                </div>
                <div v-if="editImages.filter(i => !i.is_cover_only).length" class="sm-img-list">
                  <template v-for="(img, idx) in editImages" :key="idx">
                    <div v-if="!img.is_cover_only" class="sm-img-item">
                      <template v-if="img.media_type === 'video'">
                        <div class="sm-video-thumb">
                          <img v-if="img.thumbnail_url" :src="img.thumbnail_url" class="sm-img-thumb" />
                          <div v-else class="sm-video-placeholder"><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><polygon points="5,3 19,12 5,21"/></svg></div>
                          <span class="sm-video-play-icon">▶</span>
                        </div>
                      </template>
                      <template v-else-if="/\.(mp4|mov|webm|avi|mkv|3gp|m4v)(\?|$)/i.test(img.image_url)">
                        <div class="sm-video-thumb">
                          <div class="sm-video-placeholder"><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><polygon points="5,3 19,12 5,21"/></svg></div>
                          <span class="sm-video-play-icon">▶</span>
                        </div>
                      </template>
                      <img v-else :src="img.image_url" class="sm-img-thumb" />
                      <button class="sm-img-del" @click="removeEditImage(idx)" :title="t('sm_img_delete_title')"><SvgIcon name="close" size="0.9em" /></button>
                    </div>
                  </template>
                </div>
                <p v-else class="sm-hint">{{ t('sm_no_media') }}</p>
              </div>

              <!-- 模板选择 -->
              <div class="sm-field">
                <label class="sm-label">{{ t('sm_template_label') }}</label>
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
              <p v-if="editSuccess" class="sm-success"><SvgIcon name="check" size="1em" /> {{ t('sm_saved') }}</p>

              <!-- 保存按钮 -->
              <button
                class="sm-save-btn"
                @click="saveEdit"
                :disabled="editSaving"
              >{{ editSaving ? t('sm_saving') : t('sm_save_changes') }}</button>
            </template>

            <!-- 当前 episode 不可编辑（他人的段落）：只读提示 -->
            <template v-else>
              <div class="sm-notice" style="padding:1rem 0">
                <p><SvgIcon name="lock" size="1em" /> {{ t('sm_others_episode') }}</p>
              </div>
            </template>
          </template>

          <div v-else class="sm-notice"><p>{{ editError || t('sm_loading') }}</p></div>
        </div>

        <!-- ── 版本历史 Tab ── -->
        <div v-else-if="activeTab === 'history'" class="sm-body">
          <div v-if="versionsLoading" class="sm-loading">
            <span class="sm-spinner"></span> {{ t('sm_loading_history') }}
          </div>

          <div v-else-if="versions.length === 0" class="sm-notice">
            <p style="white-space: pre-line">{{ t('sm_no_versions') }}</p>
          </div>

          <div v-else class="sm-version-list">
            <p class="sm-hint">{{ t('sm_version_restore_hint') }}</p>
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
              >{{ versionRestoring === v.version_id ? t('sm_restoring') : t('sm_restore') }}</button>
            </div>
          </div>

          <p v-if="versionError" class="sm-error">{{ versionError }}</p>
        </div>

      </div>
    </div>
  </Teleport>
</template>

<style scoped>
@import '../styles/ShareModal.css';
</style>
