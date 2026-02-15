/**
 * 播放器逻辑复用 composable
 *
 * 从 PlayView.vue 提取的核心播放逻辑，
 * 供 PlayView 和 SharePlayView 共用。
 */
import { ref, computed, onUnmounted, type Ref } from 'vue'
import FoodCard from '@/components/templates/FoodCard.vue'
import WorkCard from '@/components/templates/WorkCard.vue'
import EntertainmentCard from '@/components/templates/EntertainmentCard.vue'
import SportsCard from '@/components/templates/SportsCard.vue'
import HobbyCard from '@/components/templates/HobbyCard.vue'
import ReflectionCard from '@/components/templates/ReflectionCard.vue'
import PixelSurfCard from '@/components/templates/PixelSurfCard.vue'
import type { TemplateType, Episode, AnnualReportData } from '@/types'

// 模板组件映射
const templateComponents: Record<TemplateType, any> = {
  food: FoodCard,
  work: WorkCard,
  entertainment: EntertainmentCard,
  sports: SportsCard,
  hobby: HobbyCard,
  reflection: ReflectionCard,
  pixel_surf: PixelSurfCard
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

  const currentImageUrl = computed(() => {
    if (!currentEpisode.value || currentEpisode.value.images.length === 0) return ''
    const sortedImages = [...currentEpisode.value.images].sort((a, b) => a.display_order - b.display_order)
    return sortedImages[currentImageIndex.value % sortedImages.length]?.image_url || ''
  })

  const currentImages = computed(() => {
    if (!currentEpisode.value) return []
    return [...currentEpisode.value.images]
      .sort((a, b) => a.display_order - b.display_order)
      .map(img => img.image_url)
  })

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
    const isValidAudioUrl = audioUrl && !audioUrl.startsWith('blob:')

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

    const transition = currentEpisode.value.image_transition
    const imageCount = currentEpisode.value.images.length

    if (transition.type === 'static' || imageCount <= 1 || transition.interval === 0) return

    imageRotationTimer = window.setInterval(() => {
      currentImageIndex.value = (currentImageIndex.value + 1) % imageCount
    }, transition.interval * 1000)
  }

  const stopImageRotation = () => {
    if (imageRotationTimer) {
      clearInterval(imageRotationTimer)
      imageRotationTimer = null
    }
  }

  const restartImageRotation = () => {
    stopImageRotation()
    if (!currentEpisode.value) return

    const transition = currentEpisode.value.image_transition
    const imageCount = currentEpisode.value.images.length

    if (transition.type === 'static' || imageCount <= 1 || transition.interval === 0) return

    imageRotationTimer = window.setInterval(() => {
      currentImageIndex.value = (currentImageIndex.value + 1) % imageCount
    }, transition.interval * 1000)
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

  const previousImage = () => {
    if (!currentEpisode.value || currentEpisode.value.images.length <= 1) return
    const imageCount = currentEpisode.value.images.length
    currentImageIndex.value = (currentImageIndex.value - 1 + imageCount) % imageCount
    restartImageRotation()
  }

  const nextImage = () => {
    if (!currentEpisode.value || currentEpisode.value.images.length <= 1) return
    const imageCount = currentEpisode.value.images.length
    currentImageIndex.value = (currentImageIndex.value + 1) % imageCount
    restartImageRotation()
  }

  // ==================== 触摸手势 ====================

  const handleTouchStart = (e: TouchEvent) => {
    const touch = e.touches[0]
    if (touch) touchStartX.value = touch.clientX
  }

  const handleTouchMove = (e: TouchEvent) => {
    const touch = e.touches[0]
    if (touch) touchEndX.value = touch.clientX
  }

  const handleTouchEnd = () => {
    if (!currentEpisode.value || currentEpisode.value.images.length <= 1) return
    if (touchStartX.value === 0) return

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

    // Touch
    handleTouchStart,
    handleTouchMove,
    handleTouchEnd,

    // Utils
    formatTime,
    cleanup
  }
}
