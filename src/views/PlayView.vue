<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted, watch, nextTick } from 'vue'
import { useRouter } from 'vue-router'
import { useReportStore } from '@/stores/report'
import { useAuthStore } from '@/stores/auth'
import { useThemeStore } from '@/stores/theme'
import { useLangStore } from '@/stores/lang'
import { usePlayer } from '@/composables/usePlayer'
import { useShareExport } from '@/composables/useShareExport'
import ShareModal from '@/components/ShareModal.vue'
import CommentSection from '@/components/CommentSection.vue'
import InviteViewModal from '@/components/InviteViewModal.vue'
import InviteEditModal from '@/components/InviteEditModal.vue'
import type { ShareInfo, GroupMemory } from '@/types'
import { API_BASE } from '@/constants/api'
import iconMute from '@/assets/icon-mute.svg'
import iconUnmute from '@/assets/icon-unmute.svg'

const router = useRouter()
const reportStore = useReportStore()
const authStore = useAuthStore()
const themeStore = useThemeStore()
const langStore = useLangStore()
const t = (key: Parameters<typeof langStore.t>[0]) => langStore.t(key)
const tf = (key: Parameters<typeof langStore.tf>[0], ...args: (string | number)[]) => langStore.tf(key, ...args)

const reportData = ref(reportStore.reportData)
const {
  currentEpisodeIndex,
  currentImageIndex,
  isPlaying,
  hasStarted,
  coverBg,
  currentEpisode,
  currentImageUrl,
  currentImages,
  currentTemplateComponent,
  totalEpisodes,
  isCurrentItemVideo,
  playableImages,
  startCoverRotation,
  startPlay,
  togglePlay,
  previousEpisode,
  nextEpisode,
  jumpToEpisode,
  previousImage,
  nextImage,
  startImageRotation,
  handleTouchStart,
  handleTouchMove,
  handleTouchEnd,
  handleTouchCancel,
  formatTime
} = usePlayer(reportData)

// ── 视频播放 ──
const isVideoMuted = ref(false) // 默认有声；若 autoplay 失败则自动降级为静音

// ── 手机端视频 autoplay 策略适配 ──
const isMobileDevice = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent)
const inlineAutoplayBlocked = ref(false)
const currentVideoIsLandscape = ref(false)

/** Teleport 全屏状态：视频覆盖层直接挂在 body，绕过模板卡片的 CSS transform 限制 */
const isVideoExpanded = ref(false)
/** 标记是否已推入 history state（用于区分手动关闭 vs popstate 触发） */
let _videoFsHistoryPushed = false

/**
 * 退出全屏覆盖层
 * @param resumeOriginal 是否恢复原视频播放（用户手动关闭时=true；视频播放结束时=false）
 * @param fromPopState 是否由 popstate 触发（安卓返回键），此时不需要再 history.back()
 */
const exitVideoExpanded = (resumeOriginal = true, fromPopState = false) => {
  if (!isVideoExpanded.value) return
  isVideoExpanded.value = false
  // 手动关闭时弹出全屏推入的 history entry；popstate 触发时浏览器已自动弹出
  if (_videoFsHistoryPushed && !fromPopState) {
    _videoFsHistoryPushed = false
    history.back()
  } else {
    _videoFsHistoryPushed = false
  }
  if (resumeOriginal) {
    // 原视频在展开期间已 pause，退出后恢复播放
    const video = document.querySelector<HTMLVideoElement>('.video-in-slot')
    if (video) video.play().catch(() => {})
  }
}

const enterVideoFullscreen = () => {
  const video = document.querySelector<HTMLVideoElement>('.video-in-slot')
  if (!video) return

  if (isVideoExpanded.value) {
    exitVideoExpanded()
    return
  }
  // iOS Safari：使用原生视频全屏（webkitEnterFullscreen），无需 Teleport
  if ((video as any).webkitEnterFullscreen) {
    try { ;(video as any).webkitEnterFullscreen() } catch { /* ignore */ }
    return
  }

  // 所有平台（含手机端）：CSS 覆盖层全屏，不使用原生 Fullscreen API（避免 Edge 等强制旋转）
  _openTeleportOverlay(video)
}

/** Teleport 覆盖层全屏 */
const _openTeleportOverlay = (video: HTMLVideoElement) => {
  const resumeTime = video.currentTime
  video.pause()
  isVideoExpanded.value = true
  history.pushState({ videoFs: true }, '')
  _videoFsHistoryPushed = true
  nextTick(() => {
    const fsVideo = document.querySelector<HTMLVideoElement>('.video-fs-el')
    if (fsVideo) {
      fsVideo.currentTime = resumeTime
      fsVideo.play().catch(() => {})
    }
  })
}

// Escape 键退出全屏
const _onEscKey = (e: KeyboardEvent) => { if (e.key === 'Escape') exitVideoExpanded() }
// 安卓返回键 / 侧滑手势 → popstate → 关闭全屏覆盖层（fromPopState=true 避免再次 history.back）
const _onPopState = () => { if (isVideoExpanded.value) exitVideoExpanded(true, true) }
onMounted(() => {
  window.addEventListener('keydown', _onEscKey)
  window.addEventListener('popstate', _onPopState)
})
onUnmounted(() => {
  window.removeEventListener('keydown', _onEscKey)
  window.removeEventListener('popstate', _onPopState)
  if (isVideoExpanded.value) {
    isVideoExpanded.value = false
    if (_videoFsHistoryPushed) { _videoFsHistoryPushed = false; history.back() }
  }
})

// 覆盖层视频播放结束时的处理
const onTeleportVideoEnded = () => {
  exitVideoExpanded(false)  // 不恢复原视频（结束了就往下走）
  handleVideoEnded()
}

const handleVideoEnded = () => {
  const imageCount = playableImages.value.length
  if (currentImageIndex.value < imageCount - 1) {
    nextImage()
    if (!isCurrentItemVideo.value) startImageRotation()
  } else if (currentEpisodeIndex.value < totalEpisodes.value - 1) {
    setTimeout(() => {
      currentEpisodeIndex.value++
    }, 400)
  }
}

// Android WeChat 降级
const isAndroidWeChat = computed(() =>
  /MicroMessenger/i.test(navigator.userAgent) && /Android/i.test(navigator.userAgent)
)
const currentVideoPoster = computed(() => {
  const ep = currentEpisode.value
  if (!ep) return ''
  // 优先级1：后端提取的专用封面帧（is_cover_only）
  const coverOnly = ep.images.find(img => img.is_cover_only)
  if (coverOnly?.image_url) return coverOnly.image_url
  // 优先级2：当前视频条目上存储的 thumbnail_url
  const curImg = ep.images.find(img => img.image_url === currentImageUrl.value)
  if (curImg?.thumbnail_url) return curImg.thumbnail_url
  // 优先级3：任意视频条目的 thumbnail_url
  const anyThumb = ep.images.find(img => img.media_type === 'video' && img.thumbnail_url)
  if (anyThumb?.thumbnail_url) return anyThumb.thumbnail_url
  // 优先级4：兜底使用封面页背景图
  if (coverBg.value) return coverBg.value
  return ''
})
const openVideoInBrowser = () => window.open(currentImageUrl.value, '_blank')
const videoErroredUrls = ref(new Set<string>())
const handleVideoError = () => {
  videoErroredUrls.value = new Set([...videoErroredUrls.value, currentImageUrl.value])
}
const isCurrentVideoErrored = computed(() => videoErroredUrls.value.has(currentImageUrl.value))

// ── 手机端 autoplay 被拦截时的兜底：先尝试有声，失败则静音重试 ──
const onInlineVideoLoadedData = (e: Event) => {
  const video = e.target as HTMLVideoElement
  video.play().then(() => {
    inlineAutoplayBlocked.value = false
  }).catch(() => {
    // 有声 autoplay 失败 → 降级为静音重试
    isVideoMuted.value = true
    video.muted = true
    video.play().then(() => {
      inlineAutoplayBlocked.value = false
    }).catch(() => {
      inlineAutoplayBlocked.value = true
    })
  })
}
const manualPlayInline = () => {
  const video = document.querySelector<HTMLVideoElement>('.video-in-slot')
  if (video) {
    video.play().then(() => {
      inlineAutoplayBlocked.value = false
    }).catch(() => {})
  }
}
const onVideoMetadata = (e: Event) => {
  const video = e.target as HTMLVideoElement
  currentVideoIsLandscape.value = video.videoWidth > video.videoHeight
}
watch(currentImageUrl, () => {
  inlineAutoplayBlocked.value = false
  currentVideoIsLandscape.value = false
})

/** 覆盖层视频需要旋转（手机竖屏 + 横屏视频） */
const rotateOverlayVideo = computed(() =>
  isMobileDevice && currentVideoIsLandscape.value && !isLandscape.value
)

// 目录面板
const showChapterPanel = ref(false)

const currentChapterIndex = computed(() => {
  if (!reportData.value?.chapters) return -1
  const chapters = reportData.value.chapters
  for (let i = chapters.length - 1; i >= 0; i--) {
    const chapter = chapters[i]
    if (chapter && currentEpisodeIndex.value >= chapter.start_index) {
      return i
    }
  }
  return -1
})

const onChapterSelect = (chapterIndex: number) => {
  const chapter = reportData.value?.chapters?.[chapterIndex]
  if (chapter) {
    jumpToEpisode(chapter.start_index)
    showChapterPanel.value = false
  }
}

const onGroupChapterSelect = (shareId: string) => {
  showChapterPanel.value = false
  router.push(`/share/${shareId}`)
}

// 横竖屏检测
const isLandscape = ref(window.innerWidth > window.innerHeight)
const onResize = () => { isLandscape.value = window.innerWidth > window.innerHeight }
onMounted(() => window.addEventListener('resize', onResize))
onUnmounted(() => window.removeEventListener('resize', onResize))

// 是否有音频
const hasAudio = computed(() => Boolean(currentEpisode.value?.audio_url))

// 是否展示播放录音按钮（show_audio 明确为 false 时隐藏，默认展示）
const showPlayButton = computed(() => hasAudio.value && currentEpisode.value?.show_audio !== false)

// 登录提示弹窗
const showLoginPrompt = ref(false)

const linkCopiedForPrompt = ref(false)

const handleStartPlay = async () => {
  if (!authStore.isLoggedIn) {
    linkCopiedForPrompt.value = false
    if (fullShareUrl.value) {
      const text = fullShareUrl.value + t('play_share_msg')
      try {
        await navigator.clipboard.writeText(text)
        linkCopiedForPrompt.value = true
      } catch {
        try {
          const input = document.createElement('input')
          input.value = text
          document.body.appendChild(input)
          input.select()
          document.execCommand('copy')
          document.body.removeChild(input)
          linkCopiedForPrompt.value = true
        } catch { /* ignore */ }
      }
    }
    showLoginPrompt.value = true
    return
  }
  startPlay()
}

const goLoginFromPrompt = () => {
  // 将 session_id 存到 localStorage，让登录后自动关联到账号
  localStorage.setItem('pianyu_pending_session', reportStore.sessionId)
  showLoginPrompt.value = false
  router.push('/?action=login')
}

const continueWatchFromPrompt = () => {
  showLoginPrompt.value = false
  startPlay()
}

// 分享设置面板
const showShareModal = ref(false)
type TabKey = 'share' | 'edit' | 'history'
const shareModalTab = ref<TabKey>('share')
const openShareModal = (tab: TabKey = 'share') => {
  shareModalTab.value = tab
  showShareModal.value = true
}

// 邀请查看/共创弹窗
const showInviteViewModal = ref(false)
const showInviteEditModal = ref(false)

const isAnyModalOpen = computed(() =>
  showShareModal.value || showInviteViewModal.value || showInviteEditModal.value ||
  showLoginPrompt.value || showChapterPanel.value
)

// 调试：查看 reportData
watch(showInviteViewModal, (show) => {
  if (show) {
    console.log('PlayView - Opening InviteViewModal')
    console.log('PlayView - reportData:', reportData.value)
    console.log('PlayView - episodes:', reportData.value?.episodes)
  }
})

watch(showInviteEditModal, (show) => {
  if (show) {
    console.log('PlayView - Opening InviteEditModal')
    console.log('PlayView - reportData:', reportData.value)
    console.log('PlayView - episodes:', reportData.value?.episodes)
  }
})

// 分享相关
const shareInfo = ref<ShareInfo | null>(null)
const isSaving = ref(false)
const shareError = ref('')
const copySuccess = ref(false)
const showBindError = ref(false)
const fullShareUrl = ref('')
const showOriginalQualityTip = ref(false)

// ── 群组上下文 ──
const groupId = ref<string | null>(null)
const groupMemories = ref<GroupMemory[]>([])

const currentGroupChapterIndex = computed(() => {
  if (!groupMemories.value.length) return 0
  return groupMemories.value.findIndex(m => m.share_id === shareInfo.value?.share_id) + 1
})

const fetchGroupMemories = async (gid: string) => {
  try {
    const res = await fetch(`${API_BASE}/group/${gid}/memories`)
    const j = await res.json()
    if (j.status === 'success') {
      groupMemories.value = j.data.memories || []
    }
  } catch { /* silent */ }
}

const isGroupMode = computed(() => groupMemories.value.length > 1)

const currentShareAuthorName = computed(() => {
  if (!groupId.value) return null
  const m = groupMemories.value.find(m => m.share_id === shareInfo.value?.share_id)
  return m?.author_name || null
})

const navigateToPrevChapter = () => {
  const idx = currentGroupChapterIndex.value // 1-based
  if (idx > 1) {
    const prev = groupMemories.value[idx - 2]
    if (prev) router.push(`/share/${prev.share_id}`)
  }
}

const navigateToNextChapter = () => {
  const idx = currentGroupChapterIndex.value // 1-based
  if (idx < groupMemories.value.length) {
    const next = groupMemories.value[idx] // 0-based [idx] = next item
    if (next) router.push(`/share/${next.share_id}`)
  }
}

const buildShareUrl = (shareUrl: string) => `${window.location.origin}${shareUrl}`

const autoSaveShare = async () => {
  if (isSaving.value || shareInfo.value) return
  // 本次会话已保存过（PlayView 多次 mount 防重复）
  if (reportStore.savedShareId) {
    shareInfo.value = { share_id: reportStore.savedShareId, share_url: `/share/${reportStore.savedShareId}` } as any
    fullShareUrl.value = buildShareUrl(`/share/${reportStore.savedShareId}`)
    return
  }
  isSaving.value = true
  shareError.value = ''
  try {
    const result = await reportStore.saveShare()
    shareInfo.value = result
    fullShareUrl.value = buildShareUrl(result.share_url)
    // preset 模式：保存后自动绑定 preset → share
    const pendingPreset = localStorage.getItem('pianyu_active_preset')
    if (pendingPreset) {
      try {
        const bindRes = await fetch(`${API_BASE}/preset/${pendingPreset}/bind`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ share_id: result.share_id, bound_type: 'share' })
        })
        if (bindRes.ok) {
          localStorage.removeItem('pianyu_active_preset')
        } else {
          showBindError.value = true
          setTimeout(() => { showBindError.value = false }, 4000)
        }
      } catch {
        showBindError.value = true
        setTimeout(() => { showBindError.value = false }, 4000)
      }
    }
    // 加载群组上下文（若此画匣子属于某群组）
    const gid = result.group_id || null
    if (gid) {
      groupId.value = gid
      await fetchGroupMemories(gid)
    }
  } catch (error) {
    shareError.value = t('play_save_failed')
    console.error('自动保存分享失败:', error)
  } finally {
    isSaving.value = false
  }
}

// 分享导出（发送给朋友 = 复制链接 + 保存长图）
const { isExporting, exportShare } = useShareExport({
  shareId: computed(() => shareInfo.value?.share_id || ''),
  report: reportData,
})

const sendToFriend = async () => {
  if (!fullShareUrl.value) return
  await exportShare('view', fullShareUrl.value)
}

const copyLink = async () => {
  if (!fullShareUrl.value) return
  const text = fullShareUrl.value + t('play_share_msg')
  try {
    await navigator.clipboard.writeText(text)
    copySuccess.value = true
    setTimeout(() => { copySuccess.value = false }, 2000)
  } catch {
    const input = document.createElement('input')
    input.value = text
    document.body.appendChild(input)
    input.select()
    document.execCommand('copy')
    document.body.removeChild(input)
    copySuccess.value = true
    setTimeout(() => { copySuccess.value = false }, 2000)
  }
}


const goBack = () => {
  reportStore.reset()
  router.push('/')
}

const goAddChapter = () => {
  const gid = groupId.value || shareInfo.value?.share_id || ''
  const gname = groupMemories.value[0]?.title || reportData.value?.report_title || null
  reportStore.reset()
  reportStore.pendingGroupId = gid
  reportStore.pendingGroupName = gname
  router.push('/?action=upload')
}

const refreshReportData = async () => {
  if (!shareInfo.value) return
  const apiBaseUrl = import.meta.env.VITE_API_BASE_URL || '/api'
  try {
    const res = await fetch(`${apiBaseUrl}/share/${shareInfo.value.share_id}`)
    const j = await res.json()
    if (j.status === 'success' && j.data?.report) {
      reportData.value = j.data.report
    }
  } catch { /* silent */ }
}

onMounted(() => {
  if (!reportStore.reportData) {
    router.push('/')
    return
  }
  reportData.value = reportStore.reportData
  if (reportStore.originalQuality) {
    showOriginalQualityTip.value = true
    setTimeout(() => { showOriginalQualityTip.value = false }, 3000)
  }
  startCoverRotation()
  autoSaveShare()
  // iOS Safari: defer startPlay to the next macrotask so the cover page paints first
  // and UploadView finishes teardown before the heavy player UI mounts.
  // Calling startPlay() synchronously caused a render stall on iOS because Vue was
  // simultaneously unmounting UploadView and mounting the full player template.
  setTimeout(() => {
    if (!hasStarted.value) startPlay()
  }, 0)
})
</script>

<template>
  <div class="play-container"
    :class="[
      themeStore.isDark ? 'is-dark' : 'is-light',
      currentEpisode?.template_id ? `tpl-${currentEpisode.template_id}` : ''
    ]">

    <!-- 原图模式提示 -->
    <Transition name="fade">
      <div v-if="showOriginalQualityTip" class="original-quality-tip" @click="showOriginalQualityTip = false">
        {{ t('play_hd_tip') }}
      </div>
    </Transition>

    <!-- Preset 绑定失败提示 -->
    <Transition name="fade">
      <div v-if="showBindError" class="original-quality-tip" style="background:rgba(200,60,60,0.92)" @click="showBindError = false">
        链接绑定失败，画匣子已保存，请下次打开此链接时重试
      </div>
    </Transition>

    <!-- 封面页 -->
    <Transition name="fade">
      <div v-if="!hasStarted" class="cover-page"
        :style="{ backgroundImage: coverBg ? `url(${coverBg})` : undefined }">
        <div class="cover-overlay"></div>
        <!-- 返回按钮（从主页进入时显示） -->
        <button @click="router.back()" class="cover-back-btn" aria-label="返回">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <polyline points="15 18 9 12 15 6"></polyline>
          </svg>
        </button>
        <div class="cover-content">
          <h1 class="cover-title">{{ reportStore.reportData?.report_title || t('play_starting') }}</h1>
          <button @click="handleStartPlay" class="start-button"
            :class="{ loading: reportStore.isProcessing }"
            :disabled="reportStore.isProcessing">
            <span v-if="!reportStore.isProcessing" class="play-icon">▶</span>
            <span v-else class="loading-spinner"></span>
            <span>{{ reportStore.isProcessing ? t('play_preparing') : t('play_start_btn') }}</span>
          </button>
          <div class="share-section" v-if="shareInfo">
            <div class="share-action-row">
              <button @click="openShareModal('edit')" class="share-btn share-btn-edit">{{ t('play_edit') }}</button>
              <button @click="sendToFriend" class="share-btn" :disabled="isExporting">{{ isExporting ? t('play_generating') : t('play_send_friend') }}</button>
              <button @click="showInviteEditModal = true" class="share-btn share-btn-secondary">{{ t('play_invite_cocreate') }}</button>
            </div>
          </div>
          <div class="share-section" v-else-if="isSaving">
            <p class="share-status">{{ t('play_saving_link') }}</p>
          </div>
          <div class="share-section" v-else-if="shareError">
            <p class="share-error">{{ shareError }}</p>
            <button @click="autoSaveShare" class="share-btn">{{ t('play_retry') }}</button>
          </div>
        </div>
      </div>
    </Transition>

    <!-- 播放主内容 -->
    <div v-if="hasStarted" class="main-content" :class="isLandscape ? 'landscape' : 'portrait'">
      <!-- 目录按钮（群组模式或有旧式 chapters 时显示） -->
      <button v-if="isGroupMode || reportData?.chapters" @click="showChapterPanel = true" class="chapter-btn" aria-label="打开目录">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <line x1="8" y1="6" x2="21" y2="6"></line>
          <line x1="8" y1="12" x2="21" y2="12"></line>
          <line x1="8" y1="18" x2="21" y2="18"></line>
          <line x1="3" y1="6" x2="3.01" y2="6"></line>
          <line x1="3" y1="12" x2="3.01" y2="12"></line>
          <line x1="3" y1="18" x2="3.01" y2="18"></line>
        </svg>
      </button>

      <!-- 竖屏：可滚动区（模板卡片 + 评论） -->
      <div v-if="!isLandscape" class="portrait-scroll"
        :class="currentEpisode?.template_id ? `tpl-${currentEpisode.template_id}` : ''"
        @touchstart="handleTouchStart"
        @touchmove="handleTouchMove"
        @touchend="handleTouchEnd"
        @touchcancel="handleTouchCancel">
        <div class="card-container">
          <Transition name="slide" mode="out-in">
            <div v-if="currentTemplateComponent && currentEpisode"
              :key="currentEpisodeIndex"
              class="episode-slide-wrapper">
              <component
                :is="currentTemplateComponent"
                :h1="currentEpisode.copywriting.h1"
                :h3="currentEpisode.copywriting.h2"
                :body="currentEpisode.copywriting.body"
                :imageUrl="currentImageUrl"
                :images="currentImages"
                :currentImageIndex="currentImageIndex"
              >
                <template v-if="isCurrentItemVideo" #image-overlay>
                  <!-- 安卓微信：统一显示封面图+点击在浏览器播放（视频已转为 H.264，但 TBS 自动播放受限） -->
                  <template v-if="isAndroidWeChat">
                    <div class="video-in-slot android-wechat-video-wrapper" @click.stop="openVideoInBrowser">
                      <img v-if="currentVideoPoster" :src="currentVideoPoster" class="android-wechat-poster-img" />
                      <div v-else class="android-wechat-poster-placeholder"></div>
                      <div class="android-wechat-play-overlay"><span class="android-wechat-play-btn">{{ t('play_browser_play') }}</span></div>
                    </div>
                  </template>
                  <template v-else>
                    <video v-show="!isCurrentVideoErrored && !isAnyModalOpen" :key="currentImageUrl" class="video-in-slot" :src="currentImageUrl" :poster="currentVideoPoster" :muted="isVideoMuted" :volume="isPlaying ? 0.7 : 1.0" autoplay playsinline webkit-playsinline x5-playsinline x5-video-player-type="h5-page" @ended="handleVideoEnded" @loadeddata="onInlineVideoLoadedData" @loadedmetadata="onVideoMetadata" @error="handleVideoError" />
                    <div v-if="isCurrentVideoErrored" class="video-in-slot video-load-error">
                      <img v-if="currentVideoPoster" :src="currentVideoPoster" class="android-wechat-poster-img" />
                      <button @click.stop="enterVideoFullscreen" class="video-error-play-btn">{{ t('play_format_error') }}</button>
                    </div>
                    <div v-if="inlineAutoplayBlocked && !isCurrentVideoErrored" class="video-in-slot video-autoplay-overlay" @click.stop="manualPlayInline">
                      <span class="video-autoplay-play-btn">▶</span>
                    </div>
                  </template>
                </template>
              </component>
              <div v-if="currentShareAuthorName" class="episode-author-badge">
                {{ t('play_author') }}{{ currentShareAuthorName }}
              </div>
            </div>
          </Transition>
          <button v-if="isCurrentItemVideo && !inlineAutoplayBlocked" v-show="!isAnyModalOpen" class="mute-btn" @click="isVideoMuted = !isVideoMuted" aria-label="切换静音">
            <img :src="isVideoMuted ? iconMute : iconUnmute" class="mute-icon" alt="" />
          </button>
          <button v-if="isCurrentItemVideo" class="fullscreen-btn" @click="enterVideoFullscreen" aria-label="全屏播放">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <polyline points="15 3 21 3 21 9"></polyline><polyline points="9 21 3 21 3 15"></polyline>
              <line x1="21" y1="3" x2="14" y2="10"></line><line x1="3" y1="21" x2="10" y2="14"></line>
            </svg>
          </button>
          <!-- 桌面端悬停翻页区域（移动端隐藏，依赖触摸滑动） -->
          <div v-if="playableImages.length > 1" class="image-nav-hover">
            <div class="image-nav-zone image-nav-zone--prev" @click="previousImage" aria-label="上一张图片">
              <svg class="image-nav-arrow" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="15 18 9 12 15 6"></polyline></svg>
            </div>
            <div class="image-nav-zone image-nav-zone--next" @click="nextImage" aria-label="下一张图片">
              <svg class="image-nav-arrow" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="9 18 15 12 9 6"></polyline></svg>
            </div>
          </div>
          <!-- 移动端实体按钮（仅图片区可见，避开文字区；与触摸滑动并存） -->
          <div v-if="playableImages.length > 1" class="image-nav-mobile">
            <button class="image-nav-mbtn image-nav-mbtn--prev" @click.stop="previousImage" aria-label="上一张图片">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="15 18 9 12 15 6"></polyline></svg>
            </button>
            <button class="image-nav-mbtn image-nav-mbtn--next" @click.stop="nextImage" aria-label="下一张图片">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="9 18 15 12 9 6"></polyline></svg>
            </button>
          </div>
        </div>
        <!-- 竖屏评论区（卡片下方，向下滚动可见） -->
        <CommentSection v-if="shareInfo" :shareId="shareInfo.share_id" />
      </div>

      <!-- 横屏：模板填满全屏，评论区注入模板文字区 slot（右侧下滑可见） -->
      <div v-if="isLandscape" class="card-container"
        @touchstart="handleTouchStart"
        @touchmove="handleTouchMove"
        @touchend="handleTouchEnd"
        @touchcancel="handleTouchCancel">
        <Transition name="slide" mode="out-in">
          <div v-if="currentTemplateComponent && currentEpisode"
            :key="currentEpisodeIndex"
            class="episode-slide-wrapper">
            <component
              :is="currentTemplateComponent"
              :h1="currentEpisode.copywriting.h1"
              :h3="currentEpisode.copywriting.h2"
              :body="currentEpisode.copywriting.body"
              :imageUrl="currentImageUrl"
              :images="currentImages"
              :currentImageIndex="currentImageIndex"
            >
              <template v-if="isCurrentItemVideo" #image-overlay>
                <!-- 安卓微信：统一显示封面图+点击在浏览器播放 -->
                <template v-if="isAndroidWeChat">
                  <div class="video-in-slot android-wechat-video-wrapper" @click.stop="openVideoInBrowser">
                    <img v-if="currentVideoPoster" :src="currentVideoPoster" class="android-wechat-poster-img" />
                    <div v-else class="android-wechat-poster-placeholder"></div>
                    <div class="android-wechat-play-overlay"><span class="android-wechat-play-btn">{{ t('play_browser_play') }}</span></div>
                  </div>
                </template>
                <template v-else>
                  <video v-show="!isCurrentVideoErrored && !isAnyModalOpen" :key="currentImageUrl" class="video-in-slot" :src="currentImageUrl" :poster="currentVideoPoster" :muted="isVideoMuted" :volume="isPlaying ? 0.7 : 1.0" autoplay playsinline webkit-playsinline x5-playsinline x5-video-player-type="h5-page" @click.stop @ended="handleVideoEnded" @loadeddata="onInlineVideoLoadedData" @loadedmetadata="onVideoMetadata" @error="handleVideoError" />
                  <div v-if="isCurrentVideoErrored" class="video-in-slot video-load-error">
                    <img v-if="currentVideoPoster" :src="currentVideoPoster" class="android-wechat-poster-img" />
                    <button @click.stop="enterVideoFullscreen" class="video-error-play-btn">{{ t('play_format_error') }}</button>
                  </div>
                  <div v-if="inlineAutoplayBlocked && !isCurrentVideoErrored" class="video-in-slot video-autoplay-overlay" @click.stop="manualPlayInline">
                    <span class="video-autoplay-play-btn">▶</span>
                  </div>
                </template>
              </template>
              <template #controls>
                <CommentSection v-if="shareInfo" :shareId="shareInfo.share_id" />
              </template>
            </component>
            <div v-if="currentShareAuthorName" class="episode-author-badge">
              {{ t('play_author') }}{{ currentShareAuthorName }}
            </div>
          </div>
        </Transition>
        <button v-if="isCurrentItemVideo && !inlineAutoplayBlocked" v-show="!isAnyModalOpen" class="mute-btn" @click="isVideoMuted = !isVideoMuted" aria-label="切换静音">
          <img :src="isVideoMuted ? iconMute : iconUnmute" class="mute-icon" alt="" />
        </button>
        <button v-if="isCurrentItemVideo" class="fullscreen-btn" @click="enterVideoFullscreen" aria-label="全屏播放">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <polyline points="15 3 21 3 21 9"></polyline><polyline points="9 21 3 21 3 15"></polyline>
            <line x1="21" y1="3" x2="14" y2="10"></line><line x1="3" y1="21" x2="10" y2="14"></line>
          </svg>
        </button>
        <!-- 桌面端悬停翻页区域 -->
        <div v-if="playableImages.length > 1" class="image-nav-hover">
          <div class="image-nav-zone image-nav-zone--prev" @click="previousImage" aria-label="上一张图片">
            <svg class="image-nav-arrow" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="15 18 9 12 15 6"></polyline></svg>
          </div>
          <div class="image-nav-zone image-nav-zone--next" @click="nextImage" aria-label="下一张图片">
            <svg class="image-nav-arrow" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="9 18 15 12 9 6"></polyline></svg>
          </div>
        </div>
        <!-- 移动端实体按钮（横屏限定在左侧图片区 58%/60%） -->
        <div v-if="playableImages.length > 1" class="image-nav-mobile">
          <button class="image-nav-mbtn image-nav-mbtn--prev" @click.stop="previousImage" aria-label="上一张图片">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="15 18 9 12 15 6"></polyline></svg>
          </button>
          <button class="image-nav-mbtn image-nav-mbtn--next" @click.stop="nextImage" aria-label="下一张图片">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="9 18 15 12 9 6"></polyline></svg>
          </button>
        </div>
      </div>

      <!-- 浮动图片计数器（在图片区域右上角） -->
      <div v-if="playableImages.length > 1" class="img-counter-floating">
        {{ tf('play_image', currentImageIndex + 1, playableImages.length) }}
      </div>

      <!-- 控制栏：竖屏 flex 底部固定，横屏 position:fixed 覆盖底部 -->
      <div class="controls">
        <!-- 指示器行：仅多章/段时显示 -->
        <div v-if="isGroupMode || totalEpisodes > 1" class="ctrl-indicators">
          <span v-if="isGroupMode" class="episode-ind">
            {{ tf('play_chapter', currentGroupChapterIndex, groupMemories.length) }}
          </span>
          <span v-else-if="totalEpisodes > 1" class="episode-ind">
            {{ tf('play_part', currentEpisodeIndex + 1, totalEpisodes) }}
          </span>
        </div>

        <!-- 主控按钮行 -->
        <div class="ctrl-main" v-if="isGroupMode || totalEpisodes > 1 || showPlayButton">
          <!-- 群组模式：跨 share 导航 -->
          <template v-if="isGroupMode">
            <button
              @click="navigateToPrevChapter"
              class="ctrl-btn nav-btn"
              :disabled="currentGroupChapterIndex <= 1">
              <svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor" style="vertical-align:middle;margin-right:3px">
                <polygon points="19,5 9,12 19,19"/><rect x="5" y="5" width="2.5" height="14"/>
              </svg>{{ t('play_prev_chapter') }}
            </button>
            <button v-if="showPlayButton" @click="togglePlay" class="ctrl-btn play-btn">
              <span v-if="isPlaying">⏸ {{ t('play_pause') }}</span>
              <span v-else>▶ {{ t('play_play') }}</span>
            </button>
            <button
              @click="navigateToNextChapter"
              class="ctrl-btn nav-btn"
              :disabled="currentGroupChapterIndex >= groupMemories.length">
              {{ t('play_next_chapter') }}<svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor" style="vertical-align:middle;margin-left:3px">
                <polygon points="5,5 15,12 5,19"/><rect x="16.5" y="5" width="2.5" height="14"/>
              </svg>
            </button>
          </template>
          <!-- 单画匣子模式：episode 导航 -->
          <template v-else>
            <button v-if="totalEpisodes > 1"
              @click="previousEpisode"
              class="ctrl-btn nav-btn"
              :disabled="currentEpisodeIndex === 0">
              <svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor" style="vertical-align:middle;margin-right:3px">
                <polygon points="19,5 9,12 19,19"/><rect x="5" y="5" width="2.5" height="14"/>
              </svg>{{ t('play_prev_part') }}
            </button>
            <button v-if="showPlayButton" @click="togglePlay" class="ctrl-btn play-btn">
              <span v-if="isPlaying">⏸ {{ t('play_pause') }}</span>
              <span v-else>▶ {{ t('play_play') }}</span>
            </button>
            <button v-if="totalEpisodes > 1"
              @click="nextEpisode"
              class="ctrl-btn nav-btn"
              :disabled="currentEpisodeIndex === totalEpisodes - 1">
              {{ t('play_next_part') }}<svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor" style="vertical-align:middle;margin-left:3px">
                <polygon points="5,5 15,12 5,19"/><rect x="16.5" y="5" width="2.5" height="14"/>
              </svg>
            </button>
          </template>
        </div>

        <!-- 底部功能行 -->
        <div class="ctrl-footer">
          <button @click="goBack" class="ctrl-btn back-btn">{{ t('play_back') }}</button>
          <button v-if="shareInfo" @click="openShareModal('edit')" class="ctrl-btn edit-btn">{{ t('play_edit_btn') }}</button>
          <button v-if="shareInfo" @click="showInviteViewModal = true" class="ctrl-btn share-btn-inline">
            {{ t('play_invite_view') }}
          </button>
          <button v-if="shareInfo" @click="showInviteEditModal = true" class="ctrl-btn share-manage-btn">{{ t('play_invite_edit') }}</button>
          <button v-if="shareInfo && authStore.isLoggedIn" @click="goAddChapter" class="ctrl-btn add-chapter-btn">{{ t('play_add_chapter') }}</button>
        </div>
      </div>
    </div>

    <!-- 分享设置面板 -->
    <ShareModal
      v-if="showShareModal && shareInfo"
      :shareId="shareInfo.share_id"
      :shareTitle="reportStore.reportData?.report_title"
      :initialTab="shareModalTab"
      :initialEpisodeIdx="currentEpisodeIndex"
      @close="showShareModal = false"
      @updated="refreshReportData"
    />

    <!-- 邀请查看弹窗 -->
    <InviteViewModal
      v-if="showInviteViewModal && shareInfo"
      :shareUrl="shareInfo.share_url"
      :shareId="shareInfo.share_id"
      :report="reportData"
      @close="showInviteViewModal = false"
    />

    <!-- 邀请共创弹窗 -->
    <InviteEditModal
      v-if="showInviteEditModal && shareInfo"
      :shareId="shareInfo.share_id"
      :report="reportData"
      @close="showInviteEditModal = false"
    />

    <!-- 未登录提示弹窗 -->
    <Transition name="fade">
      <div v-if="showLoginPrompt" class="login-prompt-overlay">
        <div class="login-prompt-card">
          <p class="login-prompt-title">{{ t('play_login_title') }}</p>
          <p class="login-prompt-sub">{{ linkCopiedForPrompt ? t('play_login_link_copied') : '' }}{{ t('play_login_sub') }}</p>
          <div class="login-prompt-actions">
            <button @click="goLoginFromPrompt" class="prompt-btn prompt-btn-primary">{{ t('play_go_login') }}</button>
            <button @click="continueWatchFromPrompt" class="prompt-btn prompt-btn-secondary">{{ t('play_continue') }}</button>
          </div>
        </div>
      </div>
    </Transition>

    <!-- 全屏视频覆盖层：Teleport 到 body，绕过模板卡片 CSS transform 导致 position:fixed 失效的问题 -->
    <Teleport to="body">
      <div v-if="isVideoExpanded" class="video-fs-overlay" @click.self="exitVideoExpanded()">
        <video
          :src="currentImageUrl"
          :poster="currentVideoPoster"
          :muted="isVideoMuted"
          autoplay
          playsinline
          webkit-playsinline
          x5-playsinline
          x5-video-player-type="h5-page"
          class="video-fs-el"
          :class="{ 'rotated-landscape': rotateOverlayVideo }"
          @ended="onTeleportVideoEnded"
        />
        <button class="video-fs-close" @click.stop="exitVideoExpanded()" aria-label="退出全屏">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <polyline points="4 14 10 14 10 20"></polyline><polyline points="20 10 14 10 14 4"></polyline>
            <line x1="10" y1="14" x2="3" y2="21"></line><line x1="21" y1="3" x2="14" y2="10"></line>
          </svg>
        </button>
        <button class="video-fs-mute" @click.stop="isVideoMuted = !isVideoMuted" aria-label="切换静音">
          <img :src="isVideoMuted ? iconMute : iconUnmute" class="mute-icon" alt="" />
        </button>
      </div>
    </Teleport>

    <!-- 目录面板 -->
    <Transition name="slide-up">
      <div v-if="showChapterPanel && (isGroupMode || reportData?.chapters)" class="chapter-panel-overlay" @click.self="showChapterPanel = false">
        <div class="chapter-panel">
          <div class="chapter-panel-header">
            <h3>{{ t('play_contents') }}</h3>
            <button @click="showChapterPanel = false" class="chapter-close-btn"><SvgIcon name="close" size="1.1em" /></button>
          </div>
          <!-- 群组模式：展示 groupMemories -->
          <div v-if="isGroupMode" class="chapter-list">
            <div
              v-for="(memory, idx) in groupMemories"
              :key="memory.share_id"
              class="chapter-item"
              :class="{ 'is-current': currentGroupChapterIndex === idx + 1 }"
              @click="onGroupChapterSelect(memory.share_id)"
            >
              <div v-if="memory.cover_url" class="chapter-cover">
                <img :src="memory.cover_url" :alt="memory.title" />
              </div>
              <div class="chapter-info">
                <h4 class="chapter-title">{{ tf('play_chapter_label', idx + 1, memory.title) }}</h4>
                <p class="chapter-meta">{{ memory.author_name }}</p>
              </div>
            </div>
          </div>
          <!-- 旧式 chapters（向后兼容） -->
          <div v-else class="chapter-list">
            <div
              v-for="(chapter, idx) in reportData?.chapters"
              :key="idx"
              class="chapter-item"
              :class="{ 'is-current': currentChapterIndex === idx }"
              @click="onChapterSelect(idx)"
            >
              <div v-if="chapter.cover_image" class="chapter-cover">
                <img :src="chapter.cover_image" :alt="chapter.title" />
              </div>
              <div class="chapter-info">
                <h4 class="chapter-title">{{ chapter.title }}</h4>
              </div>
            </div>
          </div>
        </div>
      </div>
    </Transition>
  </div>
</template>

<style scoped>
.original-quality-tip {
  position: fixed;
  top: 20px;
  left: 50%;
  transform: translateX(-50%);
  z-index: 9999;
  background: rgba(59, 130, 246, 0.92);
  color: #fff;
  padding: 10px 20px;
  border-radius: 24px;
  font-size: 14px;
  white-space: nowrap;
  cursor: pointer;
  box-shadow: 0 4px 16px rgba(0,0,0,0.2);
  backdrop-filter: blur(8px);
}

/* ====== 容器 ====== */
.play-container {
  width: 100%;
  height: 100dvh;
  overflow: hidden;
  background: #000;
  position: relative;
}

/* 封面返回按钮 */
.cover-back-btn {
  position: absolute;
  top: 1rem;
  left: 1rem;
  z-index: 13;
  width: 38px; height: 38px;
  border-radius: 50%;
  background: rgba(0,0,0,0.45);
  border: 1px solid rgba(255,255,255,0.25);
  color: white;
  cursor: pointer;
  display: flex; align-items: center; justify-content: center;
  transition: all 0.2s ease;
  backdrop-filter: blur(4px);
}
.cover-back-btn:hover { background: rgba(0,0,0,0.65); border-color: rgba(255,255,255,0.45); }

/* ====== 封面页 ====== */
.cover-page {
  position: absolute;
  top: 0; left: 0; width: 100%; height: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  background-repeat: no-repeat;
  background-size: cover;
  background-position: center;
  z-index: 10;
}
.cover-overlay {
  position: absolute;
  inset: 0;
  background: rgba(0, 0, 0, 0.62);
  z-index: 11;
}
.cover-content {
  text-align: center;
  padding: 2rem;
  position: relative;
  z-index: 12;
  max-width: 90%;
}
.cover-title {
  font-size: 2.2rem;
  font-weight: 800;
  color: white;
  margin-bottom: 0.75rem;
  text-shadow: 0 4px 12px rgba(0,0,0,0.3);
  animation: fadeInDown 1s ease-out;
}
.cover-subtitle {
  font-size: 1rem;
  color: rgba(255,255,255,0.9);
  margin-bottom: 2rem;
  animation: fadeInDown 1s ease-out 0.2s backwards;
}
.start-button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.5rem;
  padding: 0.9rem 2.2rem;
  background: rgba(132,132,132,0.486);
  color: #fff;
  border: none;
  border-radius: 12px;
  font-size: 1.1rem;
  font-weight: 800;
  cursor: pointer;
  transition: transform 0.18s ease, box-shadow 0.18s ease;
  box-shadow: 0 8px 30px rgba(0,0,0,0.338);
  animation: fadeInUp 1s ease-out 0.5s backwards;
}
.start-button:hover:not(:disabled) {
  transform: translateY(-2px) scale(1.01);
  box-shadow: 0 14px 40px rgba(0,0,0,0.55);
}
.start-button:disabled { opacity: 0.8; cursor: not-allowed; }
.start-button.loading { animation: pulse 2s infinite; }
.play-icon, .loading-spinner { font-size: 1rem; }
.loading-spinner { animation: spin 1.5s linear infinite; }

/* 分享区 */
.share-section { margin-top: 1.5rem; animation: fadeInUp 0.6s ease-out; }
.share-link-row { display: flex; align-items: center; gap: 0.5rem; flex-wrap: wrap; justify-content: center; }
.share-input {
  flex: 1; min-width: 150px; max-width: 360px;
  padding: 0.5rem 0.8rem; background: rgba(255,255,255,0.1);
  border: 1px solid rgba(255,255,255,0.25); border-radius: 8px;
  color: white; font-size: 0.8rem; outline: none;
}
.share-btn {
  padding: 0.5rem 1rem; background: rgba(102,126,234,0.6);
  border: 1px solid rgba(102,126,234,0.8); color: white;
  border-radius: 8px; cursor: pointer; font-size: 0.8rem;
  font-weight: 500; transition: all 0.2s ease; white-space: nowrap;
}
.share-btn:hover { background: rgba(102,126,234,0.8); }
.share-btn-secondary { background: rgba(255,255,255,0.1); border-color: rgba(255,255,255,0.25); }
.share-btn-secondary:hover { background: rgba(255,255,255,0.2); }
.share-status { color: rgba(255,255,255,0.7); font-size: 0.8rem; }
.share-error { color: #ff6b6b; font-size: 0.8rem; margin-bottom: 0.5rem; }

/* ====== 主内容 ====== */
.main-content {
  width: 100%;
  height: 100%;
  display: flex;
  flex-direction: column;
}
.main-content.landscape {
  flex-direction: row;
  position: relative;
}

/* ====== 竖屏可滚动区（模板 + 评论）====== */
.portrait-scroll {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  -webkit-overflow-scrolling: touch;
}

/* ====== 卡片容器 ====== */
.card-container {
  position: relative;
  overflow: hidden;
}
.landscape .card-container {
  flex: 1;
  height: 100%;
}
.portrait .card-container {
  position: relative;
  overflow: visible;
  min-height: 0;
}

/* 横屏：不在文字区加 padding，由评论区自身底部内边距避开按钮区 */
.landscape .card-container :deep(.text-section) {
  padding-bottom: 0;
}
/* 横屏：取消 .content 的 flex 伸展，让评论区紧贴正文 */
.landscape .card-container :deep(.content) {
  flex: 0 0 auto;
}
/* 横屏：评论区填满剩余空间，延伸到底部；底部 padding 留出按钮高度 */
.landscape .card-container :deep(.comment-section) {
  flex: 1;
  min-height: 80px;
  margin-top: 2rem;
  padding-bottom: 80px;
}
.episode-slide-wrapper { display: contents; }
.episode-author-badge {
  position: absolute; bottom: 3.2rem; left: 50%; transform: translateX(-50%);
  background: rgba(0,0,0,0.45); backdrop-filter: blur(6px);
  color: rgba(255,255,255,0.88); font-size: 0.78rem; white-space: nowrap;
  padding: 0.22rem 0.7rem; border-radius: 999px; pointer-events: none; z-index: 20;
}

/* 视频：在模板的 image-section 内铺满（通过 #image-overlay slot 注入） */
.video-in-slot {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
  z-index: 5;
  background: #000;
}
/* Android WeChat 视频降级 */
.android-wechat-video-wrapper { cursor: pointer; }
.android-wechat-poster-img { width: 100%; height: 100%; object-fit: cover; }
.android-wechat-play-overlay { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; background: rgba(0,0,0,0.3); }
.android-wechat-play-btn { color: #fff; font-size: 0.95rem; padding: 0.45rem 1.1rem; border: 1.5px solid rgba(255,255,255,0.85); border-radius: 2rem; }
.android-wechat-poster-placeholder { width: 100%; height: 100%; background: rgba(0,0,0,0.6); }
/* 手机端 autoplay 被拦截时的播放按钮覆盖层 */
.video-autoplay-overlay {
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(0,0,0,0.35);
  cursor: pointer;
}
.video-autoplay-play-btn {
  width: 64px;
  height: 64px;
  border-radius: 50%;
  background: rgba(0,0,0,0.5);
  border: 2px solid rgba(255,255,255,0.6);
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 1.5rem;
  color: white;
  backdrop-filter: blur(4px);
}
/* video onerror 降级：必须有背景色，否则透明遮罩透出原生 broken icon */
.video-load-error { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 0.5rem; background: rgba(10,10,10,0.92); }
.video-error-play-btn { color: #fff; font-size: 0.85rem; padding: 0.4rem 1rem; border: 1.5px solid rgba(255,255,255,0.7); border-radius: 2rem; background: rgba(0,0,0,0.5); cursor: pointer; }
/* 静音按钮 */
.mute-btn {
  position: absolute;
  top: 0.75rem;
  left: 0.75rem;
  z-index: 30;
  width: 36px;
  height: 36px;
  border-radius: 50%;
  background: rgba(0,0,0,0.55);
  border: 1px solid rgba(255,255,255,0.25);
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  backdrop-filter: blur(4px);
  padding: 0;
  transition: background 0.2s;
}
.mute-btn:hover { background: rgba(0,0,0,0.75); }
.mute-icon { width: 16px; height: 16px; filter: invert(1); }

/* 全屏按钮 */
.fullscreen-btn {
  position: absolute;
  top: 0.75rem;
  left: 3.8rem;
  z-index: 30;
  width: 36px;
  height: 36px;
  border-radius: 50%;
  background: rgba(0,0,0,0.55);
  border: 1px solid rgba(255,255,255,0.25);
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  backdrop-filter: blur(4px);
  padding: 0;
  transition: background 0.2s;
  color: white;
}
.fullscreen-btn:hover { background: rgba(0,0,0,0.75); }

/* ====== Teleport 全屏视频覆盖层 ====== */
/* 直接挂在 body，不受任何父级 transform/stacking context 影响 */
.video-fs-overlay {
  position: fixed;
  inset: 0;
  z-index: 9999;
  background: #000;
  display: flex;
  align-items: center;
  justify-content: center;
}
.video-fs-el {
  width: 100%;
  height: 100%;
  object-fit: contain;
}
/* 手机竖屏 + 横屏视频：旋转 90° 填满屏幕 */
.video-fs-el.rotated-landscape {
  transform: rotate(90deg);
  width: 100vh;
  height: 100vw;
  object-fit: contain;
}
.video-fs-close,
.video-fs-mute {
  position: fixed;
  top: 1rem;
  z-index: 10000;
  width: 40px;
  height: 40px;
  border-radius: 50%;
  background: rgba(0,0,0,0.55);
  border: 1px solid rgba(255,255,255,0.25);
  color: white;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  backdrop-filter: blur(4px);
  padding: 0;
}
.video-fs-close { right: 1rem; }
.video-fs-mute  { left: 1rem; }
.video-fs-close:hover,
.video-fs-mute:hover  { background: rgba(0,0,0,0.75); }

/* 桌面端悬停翻页区域（移动端隐藏） */
.image-nav-hover {
  position: absolute;
  top: 0; bottom: 0; left: 0; right: 0;
  display: flex;
  justify-content: space-between;
  align-items: stretch;
  pointer-events: none;
  z-index: 60;
}
/* 横屏：仅覆盖左侧图片区域（约 58% / 60%），不延伸到文字区，避免在文字区误触发翻页 */
.landscape .image-nav-hover {
  right: 42%;
}
.tpl-travel_vlog .landscape .image-nav-hover {
  right: 40%;
}
/* 仅在窄屏（真·移动端）隐藏，依赖触摸滑动；
   桌面/触屏笔记本(任意宽屏) 都保留悬停箭头，避免 Windows 触屏笔记本误把 pointer:coarse
   报给浏览器导致箭头消失的情况。与 .fs-nav-btn 的 max-width:768px 行为保持一致。 */
@media (max-width: 768px) {
  .image-nav-hover { display: none; }
}

/* 浮动图片计数器（图片区域右上角） */
.img-counter-floating {
  position: absolute;
  top: 0.85rem;
  right: 0.85rem;
  z-index: 80;
  background: rgba(0, 0, 0, 0.55);
  color: rgba(255, 255, 255, 0.95);
  font-size: 0.72rem;
  letter-spacing: 0.04em;
  padding: 0.28rem 0.62rem;
  border-radius: 999px;
  backdrop-filter: blur(6px);
  pointer-events: none;
  font-weight: 500;
}
.landscape .img-counter-floating {
  /* 横屏图片在左侧 58%/60%，计数器贴在图片区右上角 */
  right: auto;
  left: calc(58% - 0.85rem);
  transform: translateX(-100%);
}
.tpl-travel_vlog .landscape .img-counter-floating {
  left: calc(60% - 0.85rem);
}
.image-nav-zone {
  pointer-events: auto;
  width: 15%;
  min-width: 36px;
  max-width: 64px;
  display: flex;
  align-items: center;
  justify-content: center;
  opacity: 0;
  transition: opacity 0.2s ease;
  -webkit-tap-highlight-color: transparent;
}
.image-nav-zone--prev { cursor: w-resize; padding-left: 4px; }
.image-nav-zone--next { cursor: e-resize; padding-right: 4px; }
.image-nav-zone:hover { opacity: 1; }
.image-nav-arrow {
  color: white;
  filter: drop-shadow(0 1px 3px rgba(0,0,0,0.6));
}

/* 移动端实体翻页按钮（与悬停区互补：移动端兼容性兜底） */
.image-nav-mobile {
  position: absolute;
  top: 0; bottom: 0; left: 0; right: 0;
  pointer-events: none;
  z-index: 65;
  display: none;
}
/* 横屏：仅覆盖左侧图片区域（与 .image-nav-hover 同步） */
.landscape .image-nav-mobile { right: 42%; }
.tpl-travel_vlog .landscape .image-nav-mobile { right: 40%; }
/* 仅在窄屏（真·移动端）显示，避免与桌面端悬停箭头叠加 */
@media (max-width: 768px) {
  .image-nav-mobile { display: block; }
}
.image-nav-mbtn {
  pointer-events: auto;
  position: absolute;
  top: 50%;
  transform: translateY(-50%);
  width: 40px;
  height: 40px;
  padding: 0;
  border: 1px solid rgba(255,255,255,0.22);
  border-radius: 50%;
  background: rgba(0,0,0,0.42);
  color: white;
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;
  backdrop-filter: blur(6px);
  filter: drop-shadow(0 1px 3px rgba(0,0,0,0.55));
  transition: background 0.15s ease, transform 0.1s ease;
}
.image-nav-mbtn:active {
  background: rgba(0,0,0,0.7);
  transform: translateY(-50%) scale(0.94);
}
.image-nav-mbtn--prev { left: 0.55rem; }
.image-nav-mbtn--next { right: 0.55rem; }

/* ====== 控制栏 ====== */
/* 竖屏：自然底部（flex-shrink:0 撑开 flex 列底部） */
.controls {
  flex-shrink: 0;
  background: rgba(248,249,250,0.98);
  backdrop-filter: blur(10px);
  border-top: 1px solid rgba(0,0,0,0.06);
  padding: 0.6rem 1rem;
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
}
/* 横屏：贴在右侧文字区底部（与旧版保持一致） */
.landscape .controls {
  position: absolute;
  bottom: 0;
  left: 58%;
  right: 0;
  z-index: 100;
  padding: 0.4rem 0.75rem;
  gap: 0.3rem;
}
.landscape .ctrl-btn {
  padding: 0.28rem 0.55rem;
  font-size: 0.75rem;
}
.landscape .play-btn {
  padding: 0.32rem 0.85rem;
  font-size: 0.8rem;
}
.landscape .ctrl-indicators {
  gap: 0.5rem;
}
.landscape .episode-ind {
  font-size: 0.72rem;
  padding: 0.2rem 0.5rem;
}

.ctrl-indicators {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  flex-wrap: wrap;
}
.episode-ind {
  font-size: 0.78rem;
  font-weight: 600;
  color: #4b5563;
  padding: 0.25rem 0.6rem;
  background: rgba(102,126,234,0.12);
  border-radius: 6px;
}
.img-ind {
  font-size: 0.72rem;
  color: rgba(0,0,0,0.45);
}

.ctrl-main {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 0.5rem;
  flex-wrap: wrap;
}

.ctrl-footer {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 0.5rem;
  flex-wrap: wrap;
}

.ctrl-btn {
  padding: 0.4rem 0.85rem;
  background: rgba(0,0,0,0.05);
  border: 1px solid rgba(0,0,0,0.12);
  color: #4b5563;
  border-radius: 7px;
  cursor: pointer;
  font-size: 0.82rem;
  font-weight: 500;
  transition: all 0.2s ease;
}
.ctrl-btn:hover:not(:disabled) { background: rgba(0,0,0,0.1); color: #1f2937; }
.ctrl-btn:disabled { opacity: 0.3; cursor: not-allowed; }

.play-btn {
  font-size: 0.88rem;
  padding: 0.45rem 1.1rem;
  background: rgba(102,126,234,0.85);
  border-color: rgba(102,126,234,0.9);
  color: white;
}
.play-btn:hover:not(:disabled) { background: rgba(102,126,234,1); }

.back-btn { font-size: 0.78rem; padding: 0.35rem 0.75rem; background: rgba(0,0,0,0.04); border-color: rgba(0,0,0,0.1); }
.share-btn-inline { font-size: 0.78rem; padding: 0.35rem 0.75rem; background: rgba(102,126,234,0.1); border-color: rgba(102,126,234,0.3); color: rgba(67,97,238,0.9); }
.edit-btn { font-size: 0.78rem; padding: 0.35rem 0.75rem; background: rgba(245,158,11,0.1); border-color: rgba(245,158,11,0.3); color: #b45309; }
.edit-btn:hover:not(:disabled) { background: rgba(245,158,11,0.2); }
.share-manage-btn { font-size: 0.78rem; padding: 0.35rem 0.75rem; background: rgba(16,185,129,0.1); border-color: rgba(16,185,129,0.3); color: #047857; }
.share-manage-btn:hover:not(:disabled) { background: rgba(16,185,129,0.2); }
.add-chapter-btn { font-size: 0.78rem; padding: 0.35rem 0.75rem; background: rgba(102,126,234,0.1); border-color: rgba(102,126,234,0.3); color: rgba(67,97,238,0.9); }
.add-chapter-btn:hover:not(:disabled) { background: rgba(102,126,234,0.2); }
.share-action-row { display: flex; gap: 0.5rem; justify-content: center; margin-top: 0.5rem; }
.login-hint-btn { font-size: 0.78rem; padding: 0.35rem 0.75rem; background: rgba(245,158,11,0.1); border-color: rgba(245,158,11,0.3); color: #b45309; }
.login-hint-btn:hover:not(:disabled) { background: rgba(245,158,11,0.2); }

/* ====== 登录提示弹窗 ====== */
.login-prompt-overlay {
  position: fixed;
  inset: 0;
  background: rgba(0,0,0,0.7);
  z-index: 200;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 1.5rem;
}
.login-prompt-card {
  background: rgba(30,30,30,0.96);
  border: 1px solid rgba(255,255,255,0.12);
  border-radius: 16px;
  padding: 2rem 1.75rem;
  max-width: 340px;
  width: 100%;
  text-align: center;
  backdrop-filter: blur(16px);
}
.login-prompt-title {
  font-size: 1.1rem;
  font-weight: 700;
  color: white;
  margin-bottom: 0.6rem;
}
.login-prompt-sub {
  font-size: 0.82rem;
  color: rgba(255,255,255,0.55);
  margin-bottom: 1.5rem;
  line-height: 1.6;
}
.login-prompt-actions {
  display: flex;
  gap: 0.75rem;
  justify-content: center;
}
.prompt-btn {
  flex: 1;
  padding: 0.65rem 1rem;
  border-radius: 10px;
  font-size: 0.9rem;
  font-weight: 600;
  cursor: pointer;
  border: none;
  transition: opacity 0.2s;
}
.prompt-btn:hover { opacity: 0.85; }
.prompt-btn-primary { background: rgba(102,126,234,0.85); color: white; }
.prompt-btn-secondary { background: rgba(255,255,255,0.1); color: rgba(255,255,255,0.8); border: 1px solid rgba(255,255,255,0.2); }

/* ====== 过渡动画 ====== */
.fade-enter-active, .fade-leave-active { transition: opacity 0.5s ease; }
.fade-enter-from, .fade-leave-to { opacity: 0; }

.slide-enter-active, .slide-leave-active { transition: all 0.6s ease; }
.slide-enter-from { opacity: 0; transform: translateX(100%); }
.slide-leave-to { opacity: 0; transform: translateX(-100%); }

@keyframes fadeInDown { from { opacity: 0; transform: translateY(-25px); } to { opacity: 1; transform: translateY(0); } }
@keyframes fadeInUp { from { opacity: 0; transform: translateY(25px); } to { opacity: 1; transform: translateY(0); } }
@keyframes pulse { 0%,100% { opacity: 1; } 50% { opacity: 0.7; } }
@keyframes spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }

/* ====== 目录按钮 ====== */
.chapter-btn {
  position: fixed;
  top: 1rem;
  right: 1rem;
  z-index: 150;
  width: 40px;
  height: 40px;
  border-radius: 50%;
  background: rgba(0, 0, 0, 0.5);
  border: 1px solid rgba(255, 255, 255, 0.3);
  color: white;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: all 0.2s ease;
  backdrop-filter: blur(4px);
}
.chapter-btn:hover {
  background: rgba(0, 0, 0, 0.7);
  border-color: rgba(255, 255, 255, 0.5);
}

/* ====== 目录面板 ====== */
.chapter-panel-overlay {
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, 0.5);
  z-index: 200;
  backdrop-filter: blur(4px);
}

.chapter-panel {
  position: fixed;
  bottom: 0;
  left: 0;
  right: 0;
  max-height: 70vh;
  background: rgba(20, 20, 20, 0.98);
  border-top: 1px solid rgba(255, 255, 255, 0.1);
  border-radius: 16px 16px 0 0;
  display: flex;
  flex-direction: column;
  backdrop-filter: blur(10px);
}

.chapter-panel-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 1.25rem 1.5rem;
  border-bottom: 1px solid rgba(255, 255, 255, 0.08);
}

.chapter-panel-header h3 {
  font-size: 1.1rem;
  font-weight: 600;
  color: white;
  margin: 0;
}

.chapter-close-btn {
  background: none;
  border: none;
  color: rgba(255, 255, 255, 0.6);
  font-size: 1.2rem;
  cursor: pointer;
  padding: 0.25rem 0.5rem;
  transition: color 0.2s;
}

.chapter-close-btn:hover {
  color: white;
}

.chapter-list {
  overflow-y: auto;
  flex: 1;
  padding: 0.75rem 0.75rem;
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}

.chapter-item {
  display: flex;
  align-items: center;
  gap: 1rem;
  padding: 0.75rem 1rem;
  border-radius: 12px;
  background: rgba(255, 255, 255, 0.04);
  cursor: pointer;
  transition: all 0.2s ease;
  border: 1px solid rgba(255, 255, 255, 0.08);
}

.chapter-item:hover {
  background: rgba(255, 255, 255, 0.08);
  border-color: rgba(255, 255, 255, 0.15);
}

.chapter-item.is-current {
  background: rgba(102, 126, 234, 0.2);
  border-color: rgba(102, 126, 234, 0.4);
}

.chapter-cover {
  flex-shrink: 0;
  width: 60px;
  height: 60px;
  border-radius: 8px;
  overflow: hidden;
  background: rgba(0, 0, 0, 0.3);
}

.chapter-cover img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.chapter-info {
  flex: 1;
  min-width: 0;
}

.chapter-title {
  font-size: 0.95rem;
  font-weight: 600;
  color: white;
  margin: 0 0 0.25rem 0;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.chapter-meta {
  font-size: 0.8rem;
  color: rgba(255, 255, 255, 0.5);
  margin: 0;
}

/* 目录面板动画 */
.slide-up-enter-active, .slide-up-leave-active {
  transition: all 0.3s ease;
}

.slide-up-enter-from {
  opacity: 0;
}

.slide-up-enter-from .chapter-panel {
  transform: translateY(100%);
}

.slide-up-leave-to {
  opacity: 0;
}

.slide-up-leave-to .chapter-panel {
  transform: translateY(100%);
}

/* 移动设备适配 */
@media (max-width: 600px) {
  .chapter-panel {
    max-height: 80vh;
  }

  .chapter-item {
    gap: 0.75rem;
  }

  .chapter-cover {
    width: 50px;
    height: 50px;
  }

  .chapter-title {
    font-size: 0.9rem;
  }
}

/* ====== Dark mode for controls ====== */
.is-dark .controls {
  background: rgba(20, 20, 22, 0.98);
  border-top-color: rgba(255,255,255,0.06);
}
.is-dark .ctrl-btn {
  background: rgba(255,255,255,0.06);
  border-color: rgba(255,255,255,0.12);
  color: #b0b8c4;
}
.is-dark .ctrl-btn:hover:not(:disabled) {
  background: rgba(255,255,255,0.12);
  color: #e0e0e0;
}
.is-dark .play-btn {
  background: rgba(102,126,234,0.7);
  border-color: rgba(102,126,234,0.8);
  color: white;
}
.is-dark .play-btn:hover:not(:disabled) { background: rgba(102,126,234,0.9); }
.is-dark .episode-ind {
  color: #b0b8c4;
  background: rgba(102,126,234,0.15);
}
.is-dark .img-ind { color: rgba(255,255,255,0.4); }
.is-dark .edit-btn {
  background: rgba(245,158,11,0.15);
  border-color: rgba(245,158,11,0.3);
  color: #f0a030;
}
.is-dark .share-btn-inline {
  background: rgba(102,126,234,0.12);
  border-color: rgba(102,126,234,0.3);
  color: #8a9ff0;
}
.is-dark .share-manage-btn {
  background: rgba(16,185,129,0.12);
  border-color: rgba(16,185,129,0.3);
  color: #34d399;
}
.is-dark .add-chapter-btn {
  background: rgba(102,126,234,0.12);
  border-color: rgba(102,126,234,0.3);
  color: #8a9ff0;
}

/* ====== 新模板：评论区 + 控制栏配色 ====== */
/* wooden_box：木质暖色系 */
.tpl-wooden_box .controls {
  background: rgba(217, 194, 160, 0.96);
  border-top: 1px solid rgba(120, 85, 45, 0.15);
}
.tpl-wooden_box.is-dark .controls {
  background: rgba(42, 34, 24, 0.96);
  border-top-color: rgba(80, 55, 30, 0.45);
}
.tpl-wooden_box .card-container :deep(.comment-section) {
  background: transparent;
}
.tpl-wooden_box.is-dark .card-container :deep(.comment-section) {
  background: transparent;
}
.portrait-scroll.tpl-wooden_box {
  background: #d9c2a0;
}
.portrait-scroll.tpl-wooden_box :deep(.comment-section) {
  background: rgba(217, 194, 160, 0.85) !important;
  border-top: 1px solid rgba(120, 85, 45, 0.12) !important;
}
.portrait-scroll.tpl-wooden_box.is-dark {
  background: #2a2218;
}
.portrait-scroll.tpl-wooden_box.is-dark :deep(.comment-section) {
  background: rgba(42, 34, 24, 0.95) !important;
  border-top-color: rgba(80, 55, 30, 0.35) !important;
}

/* travel_vlog：户外翠绿系 */
.tpl-travel_vlog .controls {
  background: rgba(240, 247, 244, 0.97);
  border-top: 1px solid rgba(16, 185, 129, 0.18);
}
.tpl-travel_vlog.is-dark .controls {
  background: rgba(17, 23, 20, 0.97);
  border-top-color: rgba(5, 150, 105, 0.25);
}
.tpl-travel_vlog .card-container :deep(.comment-section) {
  background: transparent;
}
.tpl-travel_vlog.is-dark .card-container :deep(.comment-section) {
  background: transparent;
}
.portrait-scroll.tpl-travel_vlog :deep(.comment-section) {
  background: rgba(240, 247, 244, 0.85);
}
.portrait-scroll.tpl-travel_vlog.is-dark :deep(.comment-section) {
  background: rgba(22, 29, 26, 0.85);
}

/* valentine：粉色系 */
.tpl-valentine .controls {
  background: rgba(252, 231, 243, 0.97);
  border-top: 1px solid rgba(236, 72, 153, 0.18);
}
.tpl-valentine.is-dark .controls {
  background: rgba(31, 10, 20, 0.97);
  border-top-color: rgba(168, 69, 122, 0.3);
}
.tpl-valentine .card-container :deep(.comment-section) { background: transparent; }
.tpl-valentine.is-dark .card-container :deep(.comment-section) { background: transparent; }
.portrait-scroll.tpl-valentine :deep(.comment-section) {
  background: rgba(252, 231, 243, 0.85);
}
.portrait-scroll.tpl-valentine.is-dark :deep(.comment-section) {
  background: rgba(45, 16, 32, 0.85);
}
</style>
