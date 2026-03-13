<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted, watch, nextTick } from 'vue'
import { useRouter } from 'vue-router'
import { usePlayer } from '@/composables/usePlayer'
import { useAuthStore } from '@/stores/auth'
import { useReportStore } from '@/stores/report'
import ShareModal from '@/components/ShareModal.vue'
import CommentSection from '@/components/CommentSection.vue'
import type { AnnualReportData, EditPermissions, GroupMemory } from '@/types'
import iconMute from '@/assets/icon-mute.svg'
import iconUnmute from '@/assets/icon-unmute.svg'

type TabKey = 'share' | 'edit' | 'history'

const props = defineProps<{
  shareId: string
  inviteCode?: string  // 可选，邀请编辑码（来自 /share/:shareId/:inviteCode）
}>()

const router = useRouter()
const authStore = useAuthStore()
const reportStore = useReportStore()

const reportData = ref<AnnualReportData | null>(null)
const isLoading = ref(true)
const loadError = ref('')

const apiBaseUrl = import.meta.env.VITE_API_BASE_URL || '/api'

// ── 群组上下文 ──
const groupId = ref<string | null>(null)
const groupMemories = ref<GroupMemory[]>([])

const currentGroupChapterIndex = computed(() => {
  if (!groupMemories.value.length) return 0
  return groupMemories.value.findIndex(m => m.share_id === props.shareId) + 1
})

const fetchGroupMemories = async (gid: string) => {
  try {
    const res = await fetch(`${apiBaseUrl}/group/${gid}/memories`)
    const j = await res.json()
    if (j.status === 'success') {
      groupMemories.value = j.data.memories || []
    }
  } catch { /* silent */ }
}

const isGroupMode = computed(() => groupMemories.value.length > 1)

const currentShareAuthorName = computed(() => {
  if (!groupId.value) return null
  const m = groupMemories.value.find(m => m.share_id === props.shareId)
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
  handleTouchEnd
} = usePlayer(reportData)

// ── 视频播放 ──
const isVideoMuted = ref(true) // 默认静音确保 autoplay 在 Edge/Chrome 生效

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

  // 桌面端 / 安卓：暂停原视频，展开 Teleport 覆盖层（position:fixed 挂在 body，不受父级 transform 影响）
  const resumeTime = video.currentTime
  video.pause()
  isVideoExpanded.value = true
  // 推入 history state：安卓侧滑/系统返回键触发 popstate → 关闭全屏，而非跳转页面
  history.pushState({ videoFs: true }, '')
  _videoFsHistoryPushed = true
  // 安卓 Edge 不一定响应 autoplay 属性，显式触发 play 并同步播放位置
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
  if ((curImg as any)?.thumbnail_url) return (curImg as any).thumbnail_url
  // 优先级3：任意视频条目的 thumbnail_url
  const anyThumb = ep.images.find(img => img.media_type === 'video' && (img as any).thumbnail_url)
  if (anyThumb) return (anyThumb as any).thumbnail_url
  return ''
})
const openVideoInBrowser = () => window.open(currentImageUrl.value, '_blank')
const videoErroredUrls = ref(new Set<string>())
const handleVideoError = () => {
  videoErroredUrls.value = new Set([...videoErroredUrls.value, currentImageUrl.value])
}
const isCurrentVideoErrored = computed(() => videoErroredUrls.value.has(currentImageUrl.value))

// 目录面板
const showChapterPanel = ref(false)

const currentChapterIndex = computed(() => {
  if (!reportData.value?.chapters) return -1
  for (let i = reportData.value.chapters.length - 1; i >= 0; i--) {
    if (currentEpisodeIndex.value >= (reportData.value.chapters[i]?.start_index ?? 0)) {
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
onMounted(() => {
  window.addEventListener('resize', onResize)
  window.addEventListener('keydown', _onEscKey)
  window.addEventListener('popstate', _onPopState)
})
onUnmounted(() => {
  window.removeEventListener('resize', onResize)
  window.removeEventListener('keydown', _onEscKey)
  window.removeEventListener('popstate', _onPopState)
  // 组件卸载时如果全屏还开着，清理 history state
  if (isVideoExpanded.value) {
    isVideoExpanded.value = false
    if (_videoFsHistoryPushed) { _videoFsHistoryPushed = false; history.back() }
  }
})

// 是否有音频
const hasAudio = computed(() => Boolean(currentEpisode.value?.audio_url))

// 是否展示播放录音按钮（show_audio 明确为 false 时隐藏，默认展示）
const showPlayButton = computed(() => hasAudio.value && currentEpisode.value?.show_audio !== false)

// 分享设置面板
const showShareModal = ref(false)
const shareModalTab = ref<TabKey>('share')
const openShareModal = (tab: TabKey = 'share') => {
  shareModalTab.value = tab
  showShareModal.value = true
}

// ── 登录弹窗（用于邀请码流程）──
const showAuthModal = ref(false)
const authIsRegister = ref(false)
const authUsername = ref('')
const authPassword = ref('')
const authError = ref('')
const authLoading = ref(false)

const handleQuickAuth = async () => {
  authError.value = ''
  authLoading.value = true
  try {
    if (authIsRegister.value) {
      await authStore.register(authUsername.value, authPassword.value)
    } else {
      await authStore.login(authUsername.value, authPassword.value)
    }
    showAuthModal.value = false
    authUsername.value = ''
    authPassword.value = ''
    // 登录成功后重新尝试消费邀请码
    if (props.inviteCode) await consumeInviteCode()
  } catch (e: any) {
    authError.value = e.message || '操作失败'
  } finally {
    authLoading.value = false
  }
}

// 收藏到片语集（加入 editors，使分享出现在自己的列表里）
const isSavingToCollection = ref(false)
const savedToCollection = ref(false)
const saveToCollectionError = ref('')

const saveToCollection = async () => {
  if (!authStore.isLoggedIn || isSavingToCollection.value) return
  isSavingToCollection.value = true
  saveToCollectionError.value = ''
  const tok = localStorage.getItem('auth_token')
  try {
    const res = await fetch(`${apiBaseUrl}/share/${props.shareId}/save-to-collection`, {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${tok || ''}` }
    })
    const j = await res.json()
    if (j.status === 'success') {
      savedToCollection.value = true
    } else {
      saveToCollectionError.value = j.message || '保存失败'
    }
  } catch {
    saveToCollectionError.value = '网络错误'
  } finally {
    isSavingToCollection.value = false
  }
}

// ── 协同编辑权限 ──
const editPerms = ref<EditPermissions | null>(null)
const inviteJoinMsg = ref('')   // 错误/提示 Toast
const joinGroupSuccess = ref(false)   // 成功加入群组，显示 CTA 横幅
const joinedGroupName = ref('')

/** 获取当前用户对该分享的权限 */
const fetchPerms = async () => {
  const token = localStorage.getItem('auth_token')
  const headers: Record<string, string> = {}
  if (token) headers['Authorization'] = `Bearer ${token}`
  try {
    const res = await fetch(`${apiBaseUrl}/share/${props.shareId}/permissions`, { headers })
    if (res.ok) {
      const j = await res.json()
      if (j.status === 'success') editPerms.value = j.data
    }
  } catch { /* ignore */ }
}

/** 通过邀请码加入群组（D4：调用 join-group API，引导新建片语） */
const consumeInviteCode = async () => {
  if (!props.inviteCode) return
  if (!authStore.isLoggedIn) {
    showAuthModal.value = true
    return
  }
  const token = localStorage.getItem('auth_token')
  try {
    const res = await fetch(
      `${apiBaseUrl}/share/${props.shareId}/join-group`,
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ invite_code: props.inviteCode })
      }
    )
    const j = await res.json()
    if (j.status === 'success') {
      const gid: string = j.data.group_id
      const gname: string = j.data.group_name || '片语集'
      reportStore.pendingGroupId = gid
      reportStore.pendingGroupName = gname
      joinedGroupName.value = gname
      joinGroupSuccess.value = true
    } else {
      inviteJoinMsg.value = j.message || '邀请码无效'
    }
  } catch {
    inviteJoinMsg.value = '网络错误，请稍后重试'
  }
}

const goCreateMemory = () => {
  router.push('/?action=upload')
}

const loadReport = async () => {
  try {
    const response = await fetch(`${apiBaseUrl}/share/${props.shareId}`)
    if (!response.ok) {
      loadError.value = response.status === 404 ? '分享不存在或已过期' : '加载失败，请稍后重试'
      return
    }
    const result = await response.json()
    if (result.status === 'success' && result.data?.report) {
      reportData.value = result.data.report
      // 加载群组上下文（同群组章节切换时复用已有 groupMemories，避免重复请求）
      const gid = result.data.group_id || null
      if (gid) {
        if (gid !== groupId.value) {
          groupId.value = gid
          await fetchGroupMemories(gid)
        } else {
          groupId.value = gid  // 同群组：沿用已缓存的 groupMemories
        }
      } else {
        groupId.value = null
        groupMemories.value = []
      }
    } else {
      loadError.value = '数据格式错误'
    }
  } catch (error) {
    loadError.value = '网络错误，请检查连接'
    console.error('加载分享失败:', error)
  }
}

// 群组章节切换：路由复用组件时 shareId prop 变化，重新加载报告并刷新权限
watch(() => props.shareId, async () => {
  isLoading.value = true
  loadError.value = ''
  reportData.value = null
  currentEpisodeIndex.value = 0
  currentImageIndex.value = 0
  hasStarted.value = false
  isPlaying.value = false
  try {
    await loadReport()
    if (reportData.value) { startCoverRotation(); startPlay() }
    await fetchPerms()  // 刷新对新 share 的权限，避免编辑按钮状态残留
  } finally {
    isLoading.value = false
  }
})

onMounted(async () => {
  try {
    await loadReport()
    if (reportData.value) { startCoverRotation(); startPlay() }
  } finally {
    isLoading.value = false
  }

  // 并行：获取权限 + 处理邀请码
  await fetchPerms()
  if (props.inviteCode) await consumeInviteCode()
})
</script>

<template>
  <div class="play-container">

    <!-- 邀请码错误 Toast -->
    <Transition name="fade">
      <div v-if="inviteJoinMsg" class="invite-toast" @click="inviteJoinMsg = ''">
        {{ inviteJoinMsg }}
      </div>
    </Transition>

    <!-- 加入群组成功横幅 -->
    <Transition name="fade">
      <div v-if="joinGroupSuccess" class="join-group-banner">
        <div class="join-group-banner-text">
          <span class="join-group-icon">✨</span>
          已加入「{{ joinedGroupName }}」
        </div>
        <button class="join-group-create-btn" @click="goCreateMemory">
          快来塑造这份回忆 →
        </button>
        <button class="join-group-comment-btn" @click="joinGroupSuccess = false">
          我只想速速加个评论
        </button>
      </div>
    </Transition>

    <!-- 加载中 -->
    <div v-if="isLoading" class="loading-page">
      <div class="loading-content">
        <div class="loading-spinner">⏳</div>
        <p>正在加载回忆...</p>
      </div>
    </div>

    <!-- 错误页 -->
    <div v-else-if="loadError" class="error-page">
      <div class="error-content">
        <div class="error-icon">😢</div>
        <h2>{{ loadError }}</h2>
        <p class="error-hint">链接可能已失效或输入有误</p>
        <a href="/" class="create-own-btn">创建你自己的年度回忆</a>
      </div>
    </div>

    <template v-else>
      <!-- 封面页 -->
      <Transition name="fade">
        <div v-if="!hasStarted" class="cover-page"
          :style="{ backgroundImage: coverBg ? `url(${coverBg})` : undefined }">
          <div class="cover-overlay"></div>
          <div class="cover-content">
            <h1 class="cover-title">{{ reportData?.report_title || '年度回忆' }}</h1>
            <p class="cover-subtitle">
              {{ totalEpisodes }} 个精彩瞬间
            </p>
            <button @click="startPlay" class="start-button">
              <span class="play-icon">▶</span>
              <span>开启回忆之旅</span>
            </button>
            <a href="/" class="create-link">也来创建你的年度回忆?</a>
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

        <!-- 竖屏：可滚动区（模板 + 评论） -->
        <div v-if="!isLandscape" class="portrait-scroll"
          :class="currentEpisode?.template_id ? `tpl-${currentEpisode.template_id}` : ''"
          @touchstart="handleTouchStart"
          @touchmove="handleTouchMove"
          @touchend="handleTouchEnd">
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
                    <template v-if="isAndroidWeChat">
                      <div class="video-in-slot android-wechat-video-wrapper" @click.stop="openVideoInBrowser">
                        <img v-if="currentVideoPoster" :src="currentVideoPoster" class="android-wechat-poster-img" />
                        <div v-else class="android-wechat-poster-placeholder"></div>
                        <div class="android-wechat-play-overlay"><span class="android-wechat-play-btn">▶ 点击在浏览器播放</span></div>
                      </div>
                    </template>
                    <template v-else>
                      <video v-show="!isCurrentVideoErrored" :key="currentImageUrl" class="video-in-slot" :src="currentImageUrl" :muted="isVideoMuted" :volume="isPlaying ? 0.7 : 1.0" autoplay playsinline webkit-playsinline x5-playsinline x5-video-player-type="h5-page" x5-video-orientation="portrait" @click.stop @ended="handleVideoEnded" @loadeddata="(e: Event) => (e.target as HTMLVideoElement).play().catch(() => {})" @error="handleVideoError" />
                      <div v-if="isCurrentVideoErrored" class="video-in-slot video-load-error">
                        <img v-if="currentVideoPoster" :src="currentVideoPoster" class="android-wechat-poster-img" />
                        <button @click.stop="enterVideoFullscreen" class="video-error-play-btn">格式不支持，点击全屏播放</button>
                      </div>
                    </template>
                  </template>
                </component>
                <div v-if="currentShareAuthorName" class="episode-author-badge">
                  作者：{{ currentShareAuthorName }}
                </div>
              </div>
            </Transition>
            <button v-if="isCurrentItemVideo" class="mute-btn" @click="isVideoMuted = !isVideoMuted" aria-label="切换静音">
              <img :src="isVideoMuted ? iconMute : iconUnmute" class="mute-icon" alt="" />
            </button>
            <button v-if="isCurrentItemVideo" class="fullscreen-btn" @click="enterVideoFullscreen" aria-label="全屏播放">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <polyline points="15 3 21 3 21 9"></polyline><polyline points="9 21 3 21 3 15"></polyline>
                <line x1="21" y1="3" x2="14" y2="10"></line><line x1="3" y1="21" x2="10" y2="14"></line>
              </svg>
            </button>
            <div v-if="playableImages.length > 1" class="image-nav-buttons">
              <button @click="previousImage" class="image-nav-btn" aria-label="上一张图片"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="15 18 9 12 15 6"></polyline></svg></button>
              <button @click="nextImage" class="image-nav-btn" aria-label="下一张图片"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="9 18 15 12 9 6"></polyline></svg></button>
            </div>
          </div>
          <!-- 竖屏评论区 -->
          <CommentSection :shareId="shareId" />
        </div>

        <!-- 横屏：模板填满全屏，评论区注入模板文字区 slot（右侧下滑可见） -->
        <div v-if="isLandscape" class="card-container"
          @touchstart="handleTouchStart"
          @touchmove="handleTouchMove"
          @touchend="handleTouchEnd">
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
                  <template v-if="isAndroidWeChat">
                    <div class="video-in-slot android-wechat-video-wrapper" @click.stop="openVideoInBrowser">
                      <img v-if="currentVideoPoster" :src="currentVideoPoster" class="android-wechat-poster-img" />
                      <div v-else class="android-wechat-poster-placeholder"></div>
                      <div class="android-wechat-play-overlay"><span class="android-wechat-play-btn">▶ 点击在浏览器播放</span></div>
                    </div>
                  </template>
                  <template v-else>
                    <video :key="currentImageUrl" class="video-in-slot" :src="currentImageUrl" :muted="isVideoMuted" :volume="isPlaying ? 0.7 : 1.0" autoplay playsinline webkit-playsinline x5-playsinline x5-video-player-type="h5-page" x5-video-orientation="portrait" @click.stop @ended="handleVideoEnded" @loadeddata="(e: Event) => (e.target as HTMLVideoElement).play().catch(() => {})" @error="handleVideoError" />
                    <div v-if="isCurrentVideoErrored" class="video-in-slot video-load-error">
                      <img v-if="currentVideoPoster" :src="currentVideoPoster" class="android-wechat-poster-img" />
                      <button @click.stop="enterVideoFullscreen" class="video-error-play-btn">格式不支持，点击全屏播放</button>
                    </div>
                  </template>
                </template>
                <template #controls>
                  <CommentSection :shareId="shareId" />
                </template>
              </component>
              <div v-if="currentShareAuthorName" class="episode-author-badge">
                作者：{{ currentShareAuthorName }}
              </div>
            </div>
          </Transition>
          <button v-if="isCurrentItemVideo" class="mute-btn" @click="isVideoMuted = !isVideoMuted" aria-label="切换静音">
            <img :src="isVideoMuted ? iconMute : iconUnmute" class="mute-icon" alt="" />
          </button>
          <button v-if="isCurrentItemVideo" class="fullscreen-btn" @click="enterVideoFullscreen" aria-label="全屏播放">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <polyline points="15 3 21 3 21 9"></polyline><polyline points="9 21 3 21 3 15"></polyline>
              <line x1="21" y1="3" x2="14" y2="10"></line><line x1="3" y1="21" x2="10" y2="14"></line>
            </svg>
          </button>
          <div v-if="playableImages.length > 1" class="image-nav-buttons">
            <button @click="previousImage" class="image-nav-btn" aria-label="上一张图片"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="15 18 9 12 15 6"></polyline></svg></button>
            <button @click="nextImage" class="image-nav-btn" aria-label="下一张图片"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="9 18 15 12 9 6"></polyline></svg></button>
          </div>
        </div>

        <!-- 控制栏：竖屏 flex 底部，横屏 position:fixed 覆盖底部 -->
        <div class="controls" :class="isLandscape ? '' : 'portrait-controls'">
          <!-- 指示器行 -->
          <div v-if="isGroupMode || totalEpisodes > 1 || playableImages.length > 1" class="ctrl-indicators">
            <span v-if="isGroupMode" class="episode-ind">第 {{ currentGroupChapterIndex }} / {{ groupMemories.length }} 章</span>
            <span v-else-if="totalEpisodes > 1" class="episode-ind">第 {{ currentEpisodeIndex + 1 }} / {{ totalEpisodes }} 段</span>
            <span v-if="playableImages.length > 1" class="img-ind">图 {{ currentImageIndex + 1 }} / {{ playableImages.length }}</span>
          </div>
          <!-- 主控按钮行 -->
          <div class="ctrl-main" v-if="isGroupMode || totalEpisodes > 1 || showPlayButton">
            <template v-if="isGroupMode">
              <button @click="navigateToPrevChapter" class="ctrl-btn nav-btn" :disabled="currentGroupChapterIndex <= 1">⏮ 上一章</button>
              <button v-if="showPlayButton" @click="togglePlay" class="ctrl-btn play-btn"><span v-if="isPlaying">⏸ 暂停</span><span v-else>▶ 播放</span></button>
              <button @click="navigateToNextChapter" class="ctrl-btn nav-btn" :disabled="currentGroupChapterIndex >= groupMemories.length">下一章 ⏭</button>
            </template>
            <template v-else>
              <button v-if="totalEpisodes > 1" @click="previousEpisode" class="ctrl-btn nav-btn" :disabled="currentEpisodeIndex === 0">⏮ 上一段</button>
              <button v-if="showPlayButton" @click="togglePlay" class="ctrl-btn play-btn"><span v-if="isPlaying">⏸ 暂停</span><span v-else>▶ 播放</span></button>
              <button v-if="totalEpisodes > 1" @click="nextEpisode" class="ctrl-btn nav-btn" :disabled="currentEpisodeIndex === totalEpisodes - 1">下一段 ⏭</button>
            </template>
          </div>
          <!-- 底部功能行 -->
          <div class="ctrl-footer">
            <a href="/" class="ctrl-btn back-btn">返回</a>
            <button v-if="editPerms?.can_edit" @click="openShareModal('edit')" class="ctrl-btn edit-btn">编辑</button>
            <button v-if="editPerms?.can_edit" @click="openShareModal('share')" class="ctrl-btn share-manage-btn">分享</button>
            <button v-if="authStore.isLoggedIn && !editPerms?.is_owner && !savedToCollection" @click="saveToCollection" class="ctrl-btn collect-btn" :disabled="isSavingToCollection">{{ isSavingToCollection ? '点赞中...' : '点赞' }}</button>
            <span v-if="savedToCollection" class="ctrl-saved-hint">已点赞 · 可在主页「我赞过的」里找到</span>
            <a href="/?action=upload" class="ctrl-btn create-btn">创建我的回忆</a>
          </div>
        </div>
      </div>

      <!-- 目录面板 -->
      <Transition name="slide-up">
        <div v-if="showChapterPanel && (isGroupMode || reportData?.chapters)" class="chapter-panel-overlay" @click.self="showChapterPanel = false">
          <div class="chapter-panel">
            <div class="chapter-panel-header">
              <h3>目录</h3>
              <button @click="showChapterPanel = false" class="chapter-close-btn">✕</button>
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
                  <h4 class="chapter-title">第 {{ idx + 1 }} 章 · {{ memory.title }}</h4>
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
    </template>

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

    <!-- 分享设置面板 -->
    <ShareModal
      v-if="showShareModal"
      :shareId="shareId"
      :shareTitle="reportData?.report_title"
      :initialTab="shareModalTab"
      :initialEpisodeIdx="currentEpisodeIndex"
      @close="showShareModal = false"
      @updated="loadReport"
    />

    <!-- 邀请码登录弹窗 -->
    <Transition name="fade">
      <div v-if="showAuthModal" class="auth-modal-overlay" @click.self="showAuthModal = false">
        <div class="auth-modal-card">
          <p class="auth-modal-title">登录后加入群组·写你的片语</p>
          <div class="auth-modal-tabs">
            <button :class="{ active: !authIsRegister }" @click="authIsRegister = false; authError = ''">登录</button>
            <button :class="{ active: authIsRegister }" @click="authIsRegister = true; authError = ''">注册</button>
          </div>
          <input v-model="authUsername" type="text" placeholder="用户名" class="auth-modal-input" @keyup.enter="handleQuickAuth" />
          <input v-model="authPassword" type="password" placeholder="密码" class="auth-modal-input" @keyup.enter="handleQuickAuth" />
          <p v-if="authError" class="auth-modal-error">{{ authError }}</p>
          <button @click="handleQuickAuth" :disabled="authLoading" class="auth-modal-submit">
            {{ authLoading ? '处理中...' : (authIsRegister ? '注册并加入' : '登录并加入') }}
          </button>
        </div>
      </div>
    </Transition>
  </div>
</template>

<style scoped>
/* ====== 容器 ====== */
.play-container {
  width: 100%;
  height: 100dvh;
  overflow: hidden;
  background: #000;
  position: relative;
}

/* 加载 / 错误页 */
.loading-page, .error-page {
  width: 100%; height: 100%;
  display: flex; align-items: center; justify-content: center; color: white;
}
.loading-content, .error-content { text-align: center; }
.loading-spinner { font-size: 2.5rem; animation: spin 1.5s linear infinite; margin-bottom: 0.75rem; }
.error-icon { font-size: 3.5rem; margin-bottom: 0.75rem; }
.error-content h2 { font-size: 1.3rem; margin-bottom: 0.4rem; }
.error-hint { color: rgba(255,255,255,0.6); margin-bottom: 1.5rem; font-size: 0.9rem; }
.create-own-btn {
  display: inline-block; padding: 0.65rem 1.5rem;
  background: rgba(102,126,234,0.6); border: 1px solid rgba(102,126,234,0.8);
  color: white; border-radius: 10px; text-decoration: none; font-size: 0.9rem;
  transition: all 0.2s ease;
}
.create-own-btn:hover { background: rgba(102,126,234,0.8); }

/* ====== 封面页 ====== */
.cover-page {
  position: absolute;
  top: 0; left: 0; width: 100%; height: 100%;
  display: flex; align-items: center; justify-content: center;
  background-repeat: no-repeat; background-size: cover; background-position: center; z-index: 10;
}
.cover-overlay { position: absolute; inset: 0; background: rgba(0,0,0,0.62); z-index: 11; }
.cover-content { text-align: center; padding: 2rem; position: relative; z-index: 12; max-width: 90%; }
.cover-title { font-size: 2.2rem; font-weight: 800; color: white; margin-bottom: 0.75rem; text-shadow: 0 4px 12px rgba(0,0,0,0.3); animation: fadeInDown 1s ease-out; }
.cover-subtitle { font-size: 1rem; color: rgba(255,255,255,0.9); margin-bottom: 2rem; animation: fadeInDown 1s ease-out 0.2s backwards; }
.start-button {
  display: inline-flex; align-items: center; justify-content: center; gap: 0.5rem;
  padding: 0.9rem 2.2rem; background: rgba(132,132,132,0.486); color: #fff; border: none;
  border-radius: 12px; font-size: 1.1rem; font-weight: 800; cursor: pointer;
  transition: transform 0.18s ease, box-shadow 0.18s ease;
  box-shadow: 0 8px 30px rgba(0,0,0,0.338); animation: fadeInUp 1s ease-out 0.5s backwards;
}
.start-button:hover { transform: translateY(-2px) scale(1.01); box-shadow: 0 14px 40px rgba(0,0,0,0.55); }
.play-icon { font-size: 1rem; }
.create-link { display: block; margin-top: 1.5rem; color: rgba(255,255,255,0.5); font-size: 0.82rem; text-decoration: none; transition: color 0.2s; }
.create-link:hover { color: rgba(255,255,255,0.8); }

/* ====== 主内容 ====== */
.main-content { width: 100%; height: 100dvh; display: flex; flex-direction: column; }
.main-content.landscape { flex-direction: row; position: relative; }

/* ====== 竖屏可滚动区 ====== */
.portrait-scroll {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  -webkit-overflow-scrolling: touch;
}

/* ====== 卡片容器 ====== */
.card-container { position: relative; overflow: hidden; }
.landscape .card-container { flex: 1; height: 100%; }
.portrait .card-container { position: relative; overflow: visible; min-height: 0; }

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
/* ── 美食模板：评论区浅色主题 ── */
.landscape .card-container :deep(.food-card .comment-section) {
  background: #f5f1e8;
  border-top-color: rgba(139,69,19,0.15);
}
.landscape .card-container :deep(.food-card .comment-title),
.landscape .card-container :deep(.food-card .comment-empty),
.landscape .card-container :deep(.food-card .comment-loading) { color: rgba(100,50,15,0.7); }
.landscape .card-container :deep(.food-card .comment-add-btn) {
  background: rgba(139,69,19,0.1); border-color: rgba(139,69,19,0.25); color: rgba(100,50,15,0.85);
}
.landscape .card-container :deep(.food-card .comment-item) {
  background: rgba(139,69,19,0.05); border-color: rgba(139,69,19,0.1);
}
.landscape .card-container :deep(.food-card .comment-author) { color: rgba(100,50,15,0.85); }
.landscape .card-container :deep(.food-card .comment-time) { color: rgba(139,69,19,0.5); }
.landscape .card-container :deep(.food-card .comment-content) { color: rgba(60,30,5,0.82); }
.landscape .card-container :deep(.food-card .form-input) {
  background: rgba(139,69,19,0.06); border-color: rgba(139,69,19,0.2); color: rgba(60,30,5,0.9);
}
.landscape .card-container :deep(.food-card .form-input::placeholder) { color: rgba(139,69,19,0.35); }
/* ── 感悟模板：评论区浅色主题 ── */
.landscape .card-container :deep(.reflection-card .comment-section) {
  background: #e9ecef;
  border-top-color: rgba(55,65,81,0.12);
}
.landscape .card-container :deep(.reflection-card .comment-title),
.landscape .card-container :deep(.reflection-card .comment-empty),
.landscape .card-container :deep(.reflection-card .comment-loading) { color: rgba(55,65,81,0.7); }
.landscape .card-container :deep(.reflection-card .comment-add-btn) {
  background: rgba(55,65,81,0.1); border-color: rgba(55,65,81,0.25); color: rgba(55,65,81,0.85);
}
.landscape .card-container :deep(.reflection-card .comment-item) {
  background: rgba(55,65,81,0.05); border-color: rgba(55,65,81,0.1);
}
.landscape .card-container :deep(.reflection-card .comment-author) { color: rgba(55,65,81,0.85); }
.landscape .card-container :deep(.reflection-card .comment-time) { color: rgba(55,65,81,0.45); }
.landscape .card-container :deep(.reflection-card .comment-content) { color: rgba(30,40,55,0.82); }
.landscape .card-container :deep(.reflection-card .form-input) {
  background: rgba(55,65,81,0.06); border-color: rgba(55,65,81,0.2); color: rgba(30,40,55,0.9);
}
.landscape .card-container :deep(.reflection-card .form-input::placeholder) { color: rgba(55,65,81,0.35); }
/* ── 竖屏：美食/感悟模板评论区浅色主题（通过 portrait-scroll 上的模板类名匹配） ── */
.portrait-scroll.tpl-food :deep(.comment-section) { background: #f5f1e8; border-top-color: rgba(139,69,19,0.15); }
.portrait-scroll.tpl-food :deep(.comment-title),
.portrait-scroll.tpl-food :deep(.comment-empty),
.portrait-scroll.tpl-food :deep(.comment-loading) { color: rgba(100,50,15,0.7); }
.portrait-scroll.tpl-food :deep(.comment-add-btn) { background: rgba(139,69,19,0.1); border-color: rgba(139,69,19,0.25); color: rgba(100,50,15,0.85); }
.portrait-scroll.tpl-food :deep(.comment-item) { background: rgba(139,69,19,0.05); border-color: rgba(139,69,19,0.1); }
.portrait-scroll.tpl-food :deep(.comment-author) { color: rgba(100,50,15,0.85); }
.portrait-scroll.tpl-food :deep(.comment-time) { color: rgba(139,69,19,0.5); }
.portrait-scroll.tpl-food :deep(.comment-content) { color: rgba(60,30,5,0.82); }
.portrait-scroll.tpl-food :deep(.form-input) { background: rgba(139,69,19,0.06); border-color: rgba(139,69,19,0.2); color: rgba(60,30,5,0.9); }
.portrait-scroll.tpl-food :deep(.form-input::placeholder) { color: rgba(139,69,19,0.35); }
.portrait-scroll.tpl-reflection :deep(.comment-section) { background: #e9ecef; border-top-color: rgba(55,65,81,0.12); }
.portrait-scroll.tpl-reflection :deep(.comment-title),
.portrait-scroll.tpl-reflection :deep(.comment-empty),
.portrait-scroll.tpl-reflection :deep(.comment-loading) { color: rgba(55,65,81,0.7); }
.portrait-scroll.tpl-reflection :deep(.comment-add-btn) { background: rgba(55,65,81,0.1); border-color: rgba(55,65,81,0.25); color: rgba(55,65,81,0.85); }
.portrait-scroll.tpl-reflection :deep(.comment-item) { background: rgba(55,65,81,0.05); border-color: rgba(55,65,81,0.1); }
.portrait-scroll.tpl-reflection :deep(.comment-author) { color: rgba(55,65,81,0.85); }
.portrait-scroll.tpl-reflection :deep(.comment-time) { color: rgba(55,65,81,0.45); }
.portrait-scroll.tpl-reflection :deep(.comment-content) { color: rgba(30,40,55,0.82); }
.portrait-scroll.tpl-reflection :deep(.form-input) { background: rgba(55,65,81,0.06); border-color: rgba(55,65,81,0.2); color: rgba(30,40,55,0.9); }
.portrait-scroll.tpl-reflection :deep(.form-input::placeholder) { color: rgba(55,65,81,0.35); }

/* ── 横屏：娱乐模板评论区浅色主题 ── */
.landscape .card-container :deep(.entertainment-card .comment-section) { background: #ffffff; border-top-color: rgba(196,151,61,0.15); }
.landscape .card-container :deep(.entertainment-card .comment-title),
.landscape .card-container :deep(.entertainment-card .comment-empty),
.landscape .card-container :deep(.entertainment-card .comment-loading) { color: rgba(90,70,20,0.7); }
.landscape .card-container :deep(.entertainment-card .comment-add-btn) { background: rgba(196,151,61,0.1); border-color: rgba(196,151,61,0.3); color: rgba(120,85,20,0.9); }
.landscape .card-container :deep(.entertainment-card .comment-item) { background: rgba(196,151,61,0.04); border-color: rgba(196,151,61,0.1); }
.landscape .card-container :deep(.entertainment-card .comment-author) { color: rgba(120,85,20,0.85); }
.landscape .card-container :deep(.entertainment-card .comment-time) { color: rgba(196,151,61,0.55); }
.landscape .card-container :deep(.entertainment-card .comment-content) { color: rgba(40,30,10,0.82); }
.landscape .card-container :deep(.entertainment-card .form-input) { background: rgba(196,151,61,0.05); border-color: rgba(196,151,61,0.2); color: rgba(40,30,10,0.9); }
.landscape .card-container :deep(.entertainment-card .form-input::placeholder) { color: rgba(196,151,61,0.4); }
/* ── 横屏：爱好模板评论区浅色主题 ── */
.landscape .card-container :deep(.hobby-card .comment-section) { background: #fdfcf9; border-top-color: rgba(196,143,133,0.15); }
.landscape .card-container :deep(.hobby-card .comment-title),
.landscape .card-container :deep(.hobby-card .comment-empty),
.landscape .card-container :deep(.hobby-card .comment-loading) { color: rgba(120,70,65,0.7); }
.landscape .card-container :deep(.hobby-card .comment-add-btn) { background: rgba(196,143,133,0.1); border-color: rgba(196,143,133,0.3); color: rgba(140,80,70,0.9); }
.landscape .card-container :deep(.hobby-card .comment-item) { background: rgba(196,143,133,0.05); border-color: rgba(196,143,133,0.1); }
.landscape .card-container :deep(.hobby-card .comment-author) { color: rgba(140,80,70,0.85); }
.landscape .card-container :deep(.hobby-card .comment-time) { color: rgba(196,143,133,0.55); }
.landscape .card-container :deep(.hobby-card .comment-content) { color: rgba(50,25,20,0.82); }
.landscape .card-container :deep(.hobby-card .form-input) { background: rgba(196,143,133,0.06); border-color: rgba(196,143,133,0.2); color: rgba(50,25,20,0.9); }
.landscape .card-container :deep(.hobby-card .form-input::placeholder) { color: rgba(196,143,133,0.4); }
/* ── 横屏：运动模板评论区浅色主题 ── */
.landscape .card-container :deep(.sports-card .comment-section) { background: #f7f7f7; border-top-color: rgba(191,57,49,0.12); }
.landscape .card-container :deep(.sports-card .comment-title),
.landscape .card-container :deep(.sports-card .comment-empty),
.landscape .card-container :deep(.sports-card .comment-loading) { color: rgba(60,25,20,0.7); }
.landscape .card-container :deep(.sports-card .comment-add-btn) { background: rgba(191,57,49,0.08); border-color: rgba(191,57,49,0.25); color: rgba(160,40,30,0.9); }
.landscape .card-container :deep(.sports-card .comment-item) { background: rgba(191,57,49,0.04); border-color: rgba(191,57,49,0.08); }
.landscape .card-container :deep(.sports-card .comment-author) { color: rgba(160,40,30,0.85); }
.landscape .card-container :deep(.sports-card .comment-time) { color: rgba(191,57,49,0.5); }
.landscape .card-container :deep(.sports-card .comment-content) { color: rgba(26,26,26,0.82); }
.landscape .card-container :deep(.sports-card .form-input) { background: rgba(191,57,49,0.05); border-color: rgba(191,57,49,0.18); color: rgba(26,26,26,0.9); }
.landscape .card-container :deep(.sports-card .form-input::placeholder) { color: rgba(191,57,49,0.38); }
/* ── 横屏：打工模板评论区浅色主题 ── */
.landscape .card-container :deep(.work-card .comment-section) { background: #fafafa; border-top-color: rgba(30,58,95,0.12); }
.landscape .card-container :deep(.work-card .comment-title),
.landscape .card-container :deep(.work-card .comment-empty),
.landscape .card-container :deep(.work-card .comment-loading) { color: rgba(30,58,95,0.7); }
.landscape .card-container :deep(.work-card .comment-add-btn) { background: rgba(30,58,95,0.08); border-color: rgba(30,58,95,0.25); color: rgba(20,45,80,0.9); }
.landscape .card-container :deep(.work-card .comment-item) { background: rgba(30,58,95,0.04); border-color: rgba(30,58,95,0.08); }
.landscape .card-container :deep(.work-card .comment-author) { color: rgba(20,45,80,0.85); }
.landscape .card-container :deep(.work-card .comment-time) { color: rgba(30,58,95,0.5); }
.landscape .card-container :deep(.work-card .comment-content) { color: rgba(26,26,40,0.82); }
.landscape .card-container :deep(.work-card .form-input) { background: rgba(30,58,95,0.05); border-color: rgba(30,58,95,0.18); color: rgba(26,26,40,0.9); }
.landscape .card-container :deep(.work-card .form-input::placeholder) { color: rgba(30,58,95,0.38); }
/* ── 横屏：像素冲浪模板评论区浅色主题 ── */
.landscape .card-container :deep(.forum-card .comment-section) { background: #ffffff; border-top-color: rgba(67,97,238,0.12); }
.landscape .card-container :deep(.forum-card .comment-title),
.landscape .card-container :deep(.forum-card .comment-empty),
.landscape .card-container :deep(.forum-card .comment-loading) { color: rgba(30,40,100,0.65); }
.landscape .card-container :deep(.forum-card .comment-add-btn) { background: rgba(67,97,238,0.08); border-color: rgba(67,97,238,0.28); color: rgba(50,75,200,0.9); }
.landscape .card-container :deep(.forum-card .comment-item) { background: rgba(67,97,238,0.04); border-color: rgba(67,97,238,0.08); }
.landscape .card-container :deep(.forum-card .comment-author) { color: rgba(50,75,200,0.85); }
.landscape .card-container :deep(.forum-card .comment-time) { color: rgba(67,97,238,0.5); }
.landscape .card-container :deep(.forum-card .comment-content) { color: rgba(29,33,41,0.82); }
.landscape .card-container :deep(.forum-card .form-input) { background: rgba(67,97,238,0.05); border-color: rgba(67,97,238,0.18); color: rgba(29,33,41,0.9); }
.landscape .card-container :deep(.forum-card .form-input::placeholder) { color: rgba(67,97,238,0.38); }
/* ── 竖屏：其余白色模板评论区浅色主题 ── */
.portrait-scroll.tpl-entertainment :deep(.comment-section) { background: #ffffff; border-top-color: rgba(196,151,61,0.15); }
.portrait-scroll.tpl-entertainment :deep(.comment-title),
.portrait-scroll.tpl-entertainment :deep(.comment-empty),
.portrait-scroll.tpl-entertainment :deep(.comment-loading) { color: rgba(90,70,20,0.7); }
.portrait-scroll.tpl-entertainment :deep(.comment-add-btn) { background: rgba(196,151,61,0.1); border-color: rgba(196,151,61,0.3); color: rgba(120,85,20,0.9); }
.portrait-scroll.tpl-entertainment :deep(.comment-item) { background: rgba(196,151,61,0.04); border-color: rgba(196,151,61,0.1); }
.portrait-scroll.tpl-entertainment :deep(.comment-author) { color: rgba(120,85,20,0.85); }
.portrait-scroll.tpl-entertainment :deep(.comment-time) { color: rgba(196,151,61,0.55); }
.portrait-scroll.tpl-entertainment :deep(.comment-content) { color: rgba(40,30,10,0.82); }
.portrait-scroll.tpl-entertainment :deep(.form-input) { background: rgba(196,151,61,0.05); border-color: rgba(196,151,61,0.2); color: rgba(40,30,10,0.9); }
.portrait-scroll.tpl-entertainment :deep(.form-input::placeholder) { color: rgba(196,151,61,0.4); }
.portrait-scroll.tpl-hobby :deep(.comment-section) { background: #fdfcf9; border-top-color: rgba(196,143,133,0.15); }
.portrait-scroll.tpl-hobby :deep(.comment-title),
.portrait-scroll.tpl-hobby :deep(.comment-empty),
.portrait-scroll.tpl-hobby :deep(.comment-loading) { color: rgba(120,70,65,0.7); }
.portrait-scroll.tpl-hobby :deep(.comment-add-btn) { background: rgba(196,143,133,0.1); border-color: rgba(196,143,133,0.3); color: rgba(140,80,70,0.9); }
.portrait-scroll.tpl-hobby :deep(.comment-item) { background: rgba(196,143,133,0.05); border-color: rgba(196,143,133,0.1); }
.portrait-scroll.tpl-hobby :deep(.comment-author) { color: rgba(140,80,70,0.85); }
.portrait-scroll.tpl-hobby :deep(.comment-time) { color: rgba(196,143,133,0.55); }
.portrait-scroll.tpl-hobby :deep(.comment-content) { color: rgba(50,25,20,0.82); }
.portrait-scroll.tpl-hobby :deep(.form-input) { background: rgba(196,143,133,0.06); border-color: rgba(196,143,133,0.2); color: rgba(50,25,20,0.9); }
.portrait-scroll.tpl-hobby :deep(.form-input::placeholder) { color: rgba(196,143,133,0.4); }
.portrait-scroll.tpl-sports :deep(.comment-section) { background: #f7f7f7; border-top-color: rgba(191,57,49,0.12); }
.portrait-scroll.tpl-sports :deep(.comment-title),
.portrait-scroll.tpl-sports :deep(.comment-empty),
.portrait-scroll.tpl-sports :deep(.comment-loading) { color: rgba(60,25,20,0.7); }
.portrait-scroll.tpl-sports :deep(.comment-add-btn) { background: rgba(191,57,49,0.08); border-color: rgba(191,57,49,0.25); color: rgba(160,40,30,0.9); }
.portrait-scroll.tpl-sports :deep(.comment-item) { background: rgba(191,57,49,0.04); border-color: rgba(191,57,49,0.08); }
.portrait-scroll.tpl-sports :deep(.comment-author) { color: rgba(160,40,30,0.85); }
.portrait-scroll.tpl-sports :deep(.comment-time) { color: rgba(191,57,49,0.5); }
.portrait-scroll.tpl-sports :deep(.comment-content) { color: rgba(26,26,26,0.82); }
.portrait-scroll.tpl-sports :deep(.form-input) { background: rgba(191,57,49,0.05); border-color: rgba(191,57,49,0.18); color: rgba(26,26,26,0.9); }
.portrait-scroll.tpl-sports :deep(.form-input::placeholder) { color: rgba(191,57,49,0.38); }
.portrait-scroll.tpl-work :deep(.comment-section) { background: #fafafa; border-top-color: rgba(30,58,95,0.12); }
.portrait-scroll.tpl-work :deep(.comment-title),
.portrait-scroll.tpl-work :deep(.comment-empty),
.portrait-scroll.tpl-work :deep(.comment-loading) { color: rgba(30,58,95,0.7); }
.portrait-scroll.tpl-work :deep(.comment-add-btn) { background: rgba(30,58,95,0.08); border-color: rgba(30,58,95,0.25); color: rgba(20,45,80,0.9); }
.portrait-scroll.tpl-work :deep(.comment-item) { background: rgba(30,58,95,0.04); border-color: rgba(30,58,95,0.08); }
.portrait-scroll.tpl-work :deep(.comment-author) { color: rgba(20,45,80,0.85); }
.portrait-scroll.tpl-work :deep(.comment-time) { color: rgba(30,58,95,0.5); }
.portrait-scroll.tpl-work :deep(.comment-content) { color: rgba(26,26,40,0.82); }
.portrait-scroll.tpl-work :deep(.form-input) { background: rgba(30,58,95,0.05); border-color: rgba(30,58,95,0.18); color: rgba(26,26,40,0.9); }
.portrait-scroll.tpl-work :deep(.form-input::placeholder) { color: rgba(30,58,95,0.38); }
.portrait-scroll.tpl-pixel_surf :deep(.comment-section) { background: #ffffff; border-top-color: rgba(67,97,238,0.12); }
.portrait-scroll.tpl-pixel_surf :deep(.comment-title),
.portrait-scroll.tpl-pixel_surf :deep(.comment-empty),
.portrait-scroll.tpl-pixel_surf :deep(.comment-loading) { color: rgba(30,40,100,0.65); }
.portrait-scroll.tpl-pixel_surf :deep(.comment-add-btn) { background: rgba(67,97,238,0.08); border-color: rgba(67,97,238,0.28); color: rgba(50,75,200,0.9); }
.portrait-scroll.tpl-pixel_surf :deep(.comment-item) { background: rgba(67,97,238,0.04); border-color: rgba(67,97,238,0.08); }
.portrait-scroll.tpl-pixel_surf :deep(.comment-author) { color: rgba(50,75,200,0.85); }
.portrait-scroll.tpl-pixel_surf :deep(.comment-time) { color: rgba(67,97,238,0.5); }
.portrait-scroll.tpl-pixel_surf :deep(.comment-content) { color: rgba(29,33,41,0.82); }
.portrait-scroll.tpl-pixel_surf :deep(.form-input) { background: rgba(67,97,238,0.05); border-color: rgba(67,97,238,0.18); color: rgba(29,33,41,0.9); }
.portrait-scroll.tpl-pixel_surf :deep(.form-input::placeholder) { color: rgba(67,97,238,0.38); }

/* ====== 横屏：贴在右侧文字区底部 */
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

/* 多图切换按钮 */
.image-nav-buttons {
  position: absolute; top: 0; bottom: 0; left: 0; right: 0;
  display: flex; justify-content: space-between; align-items: center;
  padding: 0 0.5rem; pointer-events: none; z-index: 50;
}
.image-nav-btn {
  pointer-events: auto; width: 36px; height: 36px; border-radius: 50%;
  background: rgba(0,0,0,0.5); border: 1px solid rgba(255,255,255,0.3); color: white;
  cursor: pointer; display: flex; align-items: center; justify-content: center;
  transition: all 0.2s ease; backdrop-filter: blur(4px);
}
.image-nav-btn:hover { background: rgba(0,0,0,0.7); }

/* ====== 控制栏 ====== */
.controls {
  flex-shrink: 0;
  background: rgba(0,0,0,0.88); backdrop-filter: blur(10px);
  padding: 0.6rem 1rem; display: flex; flex-direction: column; gap: 0.4rem;
}
/* 竖屏固定在底部的按钮区 */
.portrait-controls {
  flex-shrink: 0;
  background: rgba(0,0,0,0.88); backdrop-filter: blur(10px);
  padding: 0.6rem 1rem; display: flex; flex-direction: column; gap: 0.4rem;
}

.ctrl-indicators { display: flex; align-items: center; gap: 0.75rem; flex-wrap: wrap; }
.episode-ind { font-size: 0.78rem; font-weight: 600; color: rgba(255,255,255,0.9); padding: 0.25rem 0.6rem; background: rgba(102,126,234,0.3); border-radius: 6px; }
.img-ind { font-size: 0.72rem; color: rgba(255,255,255,0.6); }
.ctrl-main { display: flex; align-items: center; justify-content: center; gap: 0.5rem; flex-wrap: wrap; }
.ctrl-footer { display: flex; align-items: center; justify-content: center; gap: 0.5rem; }

.ctrl-btn {
  padding: 0.4rem 0.85rem; background: rgba(255,255,255,0.1);
  border: 1px solid rgba(255,255,255,0.2); color: white; border-radius: 7px;
  cursor: pointer; font-size: 0.82rem; font-weight: 500;
  transition: all 0.2s ease; text-decoration: none; display: inline-flex; align-items: center;
}
.ctrl-btn:hover:not(:disabled) { background: rgba(255,255,255,0.2); }
.ctrl-btn:disabled { opacity: 0.3; cursor: not-allowed; }
.play-btn { font-size: 0.88rem; padding: 0.45rem 1.1rem; background: rgba(102,126,234,0.6); border-color: rgba(102,126,234,0.8); }
.play-btn:hover:not(:disabled) { background: rgba(102,126,234,0.8); }
.back-btn { font-size: 0.78rem; padding: 0.35rem 0.75rem; }
.create-btn { font-size: 0.78rem; padding: 0.35rem 0.75rem; background: rgba(102,126,234,0.35); border-color: rgba(102,126,234,0.5); }
.edit-btn { font-size: 0.78rem; padding: 0.35rem 0.75rem; background: rgba(255,180,50,0.2); border-color: rgba(255,180,50,0.5); color: rgba(255,210,100,0.95); }
.edit-btn:hover:not(:disabled) { background: rgba(255,180,50,0.35); }
.share-manage-btn { font-size: 0.78rem; padding: 0.35rem 0.75rem; background: rgba(80,200,120,0.25); border-color: rgba(80,200,120,0.5); color: rgba(160,240,180,0.95); }
.share-manage-btn:hover:not(:disabled) { background: rgba(80,200,120,0.4); }
.collect-btn { font-size: 0.78rem; padding: 0.35rem 0.75rem; background: rgba(200,120,255,0.2); border-color: rgba(200,120,255,0.45); color: rgba(220,170,255,0.95); }
.collect-btn:hover:not(:disabled) { background: rgba(200,120,255,0.35); }
.ctrl-saved-hint { font-size: 0.72rem; color: rgba(200,255,200,0.7); padding: 0 0.25rem; }

/* ── 邀请码登录弹窗 ── */
.auth-modal-overlay {
  position: fixed; inset: 0; background: rgba(0,0,0,0.7);
  z-index: 500; display: flex; align-items: center; justify-content: center; padding: 1.5rem;
}
.auth-modal-card {
  background: rgba(25,25,35,0.97); border: 1px solid rgba(255,255,255,0.12);
  border-radius: 16px; padding: 1.75rem 1.5rem; max-width: 320px; width: 100%;
  backdrop-filter: blur(16px); display: flex; flex-direction: column; gap: 0.75rem;
}
.auth-modal-title { font-size: 1rem; font-weight: 700; color: white; text-align: center; margin: 0; }
.auth-modal-tabs { display: flex; gap: 0.5rem; }
.auth-modal-tabs button {
  flex: 1; padding: 0.4rem; border-radius: 8px; border: 1px solid rgba(255,255,255,0.15);
  background: rgba(255,255,255,0.06); color: rgba(255,255,255,0.55); font-size: 0.88rem; cursor: pointer;
}
.auth-modal-tabs button.active { background: rgba(102,126,234,0.35); border-color: rgba(102,126,234,0.55); color: white; }
.auth-modal-input {
  padding: 0.65rem 0.9rem; border-radius: 8px; font-size: 0.95rem; outline: none;
  background: rgba(255,255,255,0.08); border: 1px solid rgba(255,255,255,0.15); color: white;
}
.auth-modal-input:focus { border-color: rgba(102,126,234,0.6); }
.auth-modal-input::placeholder { color: rgba(255,255,255,0.35); }
.auth-modal-error { color: #ff6b6b; font-size: 0.82rem; margin: 0; }
.auth-modal-submit {
  padding: 0.7rem; border: none; border-radius: 10px;
  background: rgba(102,126,234,0.75); color: white; font-size: 0.95rem;
  font-weight: 600; cursor: pointer; transition: opacity 0.2s;
}
.auth-modal-submit:hover:not(:disabled) { opacity: 0.88; }
.auth-modal-submit:disabled { opacity: 0.45; cursor: not-allowed; }

/* 过渡 */
.fade-enter-active, .fade-leave-active { transition: opacity 0.5s ease; }
.fade-enter-from, .fade-leave-to { opacity: 0; }
.slide-enter-active, .slide-leave-active { transition: all 0.6s ease; }
.slide-enter-from { opacity: 0; transform: translateX(100%); }
.slide-leave-to { opacity: 0; transform: translateX(-100%); }

@keyframes fadeInDown { from { opacity: 0; transform: translateY(-25px); } to { opacity: 1; transform: translateY(0); } }
@keyframes fadeInUp { from { opacity: 0; transform: translateY(25px); } to { opacity: 1; transform: translateY(0); } }
@keyframes spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }

/* 邀请码 Toast */
.invite-toast {
  position: fixed;
  top: 20px;
  left: 50%;
  transform: translateX(-50%);
  z-index: 9999;
  background: rgba(30,30,50,0.92);
  color: #fff;
  padding: 10px 20px;
  border-radius: 24px;
  font-size: 14px;
  white-space: nowrap;
  cursor: pointer;
  box-shadow: 0 4px 16px rgba(0,0,0,0.3);
  backdrop-filter: blur(8px);
}

/* 加入群组成功横幅 */
.join-group-banner {
  position: fixed;
  bottom: 100px;
  left: 50%;
  transform: translateX(-50%);
  z-index: 9999;
  background: rgba(20, 20, 40, 0.96);
  border: 1px solid rgba(102, 126, 234, 0.5);
  border-radius: 16px;
  padding: 14px 20px;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
  box-shadow: 0 8px 32px rgba(0,0,0,0.4);
  backdrop-filter: blur(12px);
  min-width: 220px;
  max-width: 90vw;
}
.join-group-banner-text {
  font-size: 0.92rem;
  color: rgba(255,255,255,0.9);
  display: flex;
  align-items: center;
  gap: 6px;
}
.join-group-icon { font-size: 1rem; }
.join-group-create-btn {
  padding: 0.55rem 1.4rem;
  background: rgba(102, 126, 234, 0.75);
  border: 1px solid rgba(102, 126, 234, 0.9);
  color: white;
  border-radius: 10px;
  font-size: 0.9rem;
  font-weight: 600;
  cursor: pointer;
  transition: opacity 0.2s;
  white-space: nowrap;
}
.join-group-create-btn:hover { opacity: 0.85; }
.join-group-comment-btn {
  padding: 0.35rem 1rem;
  background: transparent;
  border: 1px solid rgba(255, 255, 255, 0.2);
  color: rgba(255, 255, 255, 0.55);
  border-radius: 8px;
  font-size: 0.8rem;
  cursor: pointer;
  transition: all 0.2s;
  white-space: nowrap;
}
.join-group-comment-btn:hover { color: rgba(255,255,255,0.8); border-color: rgba(255,255,255,0.4); }
.fade-enter-active, .fade-leave-active { transition: opacity 0.3s; }
.fade-enter-from, .fade-leave-to { opacity: 0; }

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
</style>

<!-- Teleport 全屏覆盖层样式（挂在 body，不受 scoped 限制） -->
<style>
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
</style>
