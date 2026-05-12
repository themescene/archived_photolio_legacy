/**
 * 播放器逻辑复用 composable
 *
 * 从 PlayView.vue 提取的核心播放逻辑，
 * 供 PlayView 和 SharePlayView 共用。
 */
import { ref, computed, onUnmounted, type Ref } from 'vue'
import type { EpisodeImage } from '@/types'
import FoodCard from '@/components/templates/FoodCard.vue'
import WorkCard from '@/components/templates/WorkCard.vue'
import EntertainmentCard from '@/components/templates/EntertainmentCard.vue'
import SportsCard from '@/components/templates/SportsCard.vue'
import HobbyCard from '@/components/templates/HobbyCard.vue'
import ReflectionCard from '@/components/templates/ReflectionCard.vue'
import PixelSurfCard from '@/components/templates/PixelSurfCard.vue'
import WoodenBoxCard from '@/components/templates/WoodenBoxCard.vue'
import ValentineCard from '@/components/templates/ValentineCard.vue'
import TravelVlogCard from '@/components/templates/TravelVlogCard.vue'
import type { TemplateType, Episode, AnnualReportData } from '@/types'

// 模板组件映射
const templateComponents: Record<TemplateType, any> = {
  food: FoodCard,
  work: WorkCard,
  entertainment: EntertainmentCard,
  sports: SportsCard,
  hobby: HobbyCard,
  reflection: ReflectionCard,
  pixel_surf: PixelSurfCard,
  wooden_box: WoodenBoxCard,
  valentine: ValentineCard,
  travel_vlog: TravelVlogCard
}

/** 判断媒体项是否为视频（根据 media_type 字段或 URL 扩展名）*/
const isVideoItem = (item: EpisodeImage | null | undefined): boolean => {
  if (!item) return false
  if (item.media_type === 'video') return true
  return /\.(mp4|mov|webm|avi|mkv|3gp|m4v)(\?|$)/i.test(item.image_url)
}

export function usePlayer(reportData: Ref<AnnualReportData | null>) {
  const audioRef = ref<HTMLAudioElement | null>(null)
  const currentEpisodeIndex = ref(0)
  const currentImageIndex = ref(0)
  const isPlaying = ref(false)
  const hasStarted = ref(false)
  const currentCoverIndex = ref(0)

  let coverTimer: number | null = null
  let imageRotationTimer: number | null = null

  // 触摸滑动
  const touchStartX = ref(0)
  const touchEndX = ref(0)
  const hasTouchMoved = ref(false) // 标记是否真正发生了滑动（区分点击与滑动）

  // ==================== Computed ====================

  const coverBg = computed(() => {
    if (!reportData.value || reportData.value.episodes.length === 0) return ''
    const firstEpisode = reportData.value.episodes[0]
    if (!firstEpisode || firstEpisode.images.length === 0) return ''
    return firstEpisode.images[currentCoverIndex.value % firstEpisode.images.length]?.image_url || ''
  })

  const currentEpisode = computed<Episode | null>(() => {
    if (!reportData.value) return null
    return reportData.value.episodes[currentEpisodeIndex.value] || null
  })

  /** 排除封面专用帧（is_cover_only），只保留真正参与轮播的媒体 */
  const playableImages = computed<EpisodeImage[]>(() => {
    if (!currentEpisode.value) return []
    return [...currentEpisode.value.images]
      .filter(img => !img.is_cover_only)
      .sort((a, b) => a.display_order - b.display_order)
  })

  const currentImageUrl = computed(() => {
    if (!playableImages.value.length) return ''
    return playableImages.value[currentImageIndex.value % playableImages.value.length]?.image_url || ''
  })

  const currentImages = computed(() => {
    return playableImages.value.map(img => img.image_url)
  })

  /** 当前媒体项（含 media_type 信息，供视频判断用）*/
  const currentMediaItem = computed<EpisodeImage | null>(() => {
    if (!playableImages.value.length) return null
    return playableImages.value[currentImageIndex.value % playableImages.value.length] ?? null
  })

  /** 当前媒体是否为视频 */
  const isCurrentItemVideo = computed(() => isVideoItem(currentMediaItem.value))

  const currentTemplateComponent = computed(() => {
    if (!currentEpisode.value) return null
    return templateComponents[currentEpisode.value.template_id]
  })

  const totalEpisodes = computed(() => reportData.value?.episodes.length || 0)

  // ==================== 播放控制 ====================

  const startCoverRotation = () => {
    if (!reportData.value || reportData.value.episodes.length === 0) return
    const firstEpisode = reportData.value.episodes[0]
    if (firstEpisode && firstEpisode.images.length > 0) {
      const imageCount = firstEpisode.images.length
      coverTimer = window.setInterval(() => {
        currentCoverIndex.value = (currentCoverIndex.value + 1) % imageCount
      }, 5000)
    }
  }

  const startPlay = () => {
    if (!reportData.value) return
    hasStarted.value = true
    playCurrentEpisode()
  }

  const playCurrentEpisode = () => {
    if (!currentEpisode.value) return

    currentImageIndex.value = 0

    if (audioRef.value) {
      audioRef.value.pause()
      audioRef.value = null
    }

    const audioUrl = currentEpisode.value.audio_url
    startImageRotation()

    // blob: URL 只在创建它的会话里有效，跨会话加载时已失效，跳过音频播放
    // show_audio === false 时也跳过（用户在编辑界面选择不展示录音）
    const isValidAudioUrl = audioUrl && !audioUrl.startsWith('blob:') && currentEpisode.value.show_audio !== false

    if (isValidAudioUrl) {
      const audio = new Audio(audioUrl)
      audioRef.value = audio

      audio.play().catch(() => {})
      isPlaying.value = true

      audio.onended = () => {
        stopImageRotation()
        isPlaying.value = false

        if (currentEpisodeIndex.value < totalEpisodes.value - 1) {
          setTimeout(() => {
            currentEpisodeIndex.value++
            playCurrentEpisode()
          }, 500)
        }
      }
    } else {
      isPlaying.value = false
    }
  }

  const startImageRotation = () => {
    stopImageRotation()
    if (!currentEpisode.value) return

    // 当前项为视频时不启动计时器，由视频 onended 驱动前进
    if (isCurrentItemVideo.value) return

    const transition = currentEpisode.value.image_transition
    const imageCount = playableImages.value.length

    if (transition.type === 'static' || imageCount <= 1 || transition.interval === 0) return

    imageRotationTimer = window.setInterval(() => {
      const newIdx = (currentImageIndex.value + 1) % imageCount
      currentImageIndex.value = newIdx
      // 切换到视频项：停止计时器，由视频 onended 接管
      if (isVideoItem(playableImages.value[newIdx])) {
        stopImageRotation()
      }
    }, transition.interval * 1000)
  }

  const stopImageRotation = () => {
    if (imageRotationTimer) {
      clearInterval(imageRotationTimer)
      imageRotationTimer = null
    }
  }

  const togglePlay = () => {
    if (!audioRef.value) return

    if (isPlaying.value) {
      audioRef.value.pause()
      stopImageRotation()
      isPlaying.value = false
    } else {
      audioRef.value.play()
      startImageRotation()
      isPlaying.value = true
    }
  }

  const previousEpisode = () => {
    if (currentEpisodeIndex.value > 0) {
      stopImageRotation()
      if (audioRef.value) audioRef.value.pause()
      currentEpisodeIndex.value--
      playCurrentEpisode()
    }
  }

  const nextEpisode = () => {
    if (currentEpisodeIndex.value < totalEpisodes.value - 1) {
      stopImageRotation()
      if (audioRef.value) audioRef.value.pause()
      currentEpisodeIndex.value++
      playCurrentEpisode()
    }
  }

  const jumpToEpisode = (index: number) => {
    if (index < 0 || index >= totalEpisodes.value) return
    stopImageRotation()
    if (audioRef.value) audioRef.value.pause()
    currentEpisodeIndex.value = index
    playCurrentEpisode()
  }

  /** 暂停并释放所有 video 元素的音频资源（防止移动端切换时音频重叠）*/
  const pauseAllVideos = () => {
    document.querySelectorAll<HTMLVideoElement>('video').forEach(v => {
      if (!v.paused) {
        v.pause()
      }
      v.removeAttribute('src')
      v.load()
    })
  }

  const previousImage = () => {
    const imageCount = playableImages.value.length
    if (imageCount <= 1) return
    pauseAllVideos()
    currentImageIndex.value = (currentImageIndex.value - 1 + imageCount) % imageCount
    startImageRotation()
  }

  const nextImage = () => {
    const imageCount = playableImages.value.length
    if (imageCount <= 1) return
    pauseAllVideos()
    currentImageIndex.value = (currentImageIndex.value + 1) % imageCount
    startImageRotation()
  }

  // ==================== 触摸手势 ====================

  const handleTouchStart = (e: TouchEvent) => {
    const touch = e.touches[0]
    if (touch) {
      touchStartX.value = touch.clientX
      hasTouchMoved.value = false
    }
  }

  const handleTouchMove = (e: TouchEvent) => {
    const touch = e.touches[0]
    if (touch) {
      touchEndX.value = touch.clientX
      hasTouchMoved.value = true
    }
  }

  const handleTouchEnd = () => {
    if (playableImages.value.length <= 1) return
    if (touchStartX.value === 0) return
    // 仅在手指真正滑动时才触发切换，避免点击导航按钮时与 click 事件重复触发
    if (!hasTouchMoved.value) {
      touchStartX.value = 0
      touchEndX.value = 0
      return
    }

    const swipeThreshold = 50
    const diff = touchStartX.value - touchEndX.value

    if (Math.abs(diff) > swipeThreshold) {
      if (diff > 0) {
        nextImage()
      } else {
        previousImage()
      }
    }

    touchStartX.value = 0
    touchEndX.value = 0
    hasTouchMoved.value = false
  }

  /** iOS 原生滚动接管时发出 touchcancel，重置触摸状态防止脏数据残留 */
  const handleTouchCancel = () => {
    touchStartX.value = 0
    touchEndX.value = 0
    hasTouchMoved.value = false
  }

  // ==================== 工具 ====================

  const formatTime = (seconds: number) => {
    const mins = Math.floor(seconds / 60)
    const secs = Math.floor(seconds % 60)
    return `${mins}:${secs.toString().padStart(2, '0')}`
  }

  const cleanup = () => {
    if (audioRef.value) audioRef.value.pause()
    if (coverTimer) {
      clearInterval(coverTimer)
      coverTimer = null
    }
    stopImageRotation()
  }

  onUnmounted(cleanup)

  return {
    // State
    currentEpisodeIndex,
    currentImageIndex,
    isPlaying,
    hasStarted,

    // Computed
    coverBg,
    currentEpisode,
    currentImageUrl,
    currentImages,
    currentMediaItem,
    playableImages,
    isCurrentItemVideo,
    currentTemplateComponent,
    totalEpisodes,

    // Actions
    startCoverRotation,
    startPlay,
    togglePlay,
    previousEpisode,
    nextEpisode,
    jumpToEpisode,
    previousImage,
    nextImage,
    startImageRotation,

    // Touch
    handleTouchStart,
    handleTouchMove,
    handleTouchEnd,
    handleTouchCancel,

    // Utils
    formatTime,
    cleanup
  }
}
