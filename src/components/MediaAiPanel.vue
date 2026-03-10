<script setup lang="ts">
import { ref, computed, watch, onMounted, onUnmounted } from 'vue'
import { useReportStore } from '@/stores/report'
import { compressImageForUpload } from '@/utils/image'
import type { ImageAnalysis } from '@/types'
import { API_BASE } from '@/constants/api'

// 微信 X5 引擎不支持 blob: URL 视频，需用提取帧替代
const isWechatBrowser = /MicroMessenger/i.test(navigator.userAgent)

interface SelectedMedia {
  file: File
  type: 'image' | 'video'
  previewUrl: string
}

const props = defineProps<{
  selectedMediaFiles: SelectedMedia[]
  sessionId: string
}>()

const emit = defineEmits<{
  appendQuestion: [q: string]
  analysisChange: [analysis: ImageAnalysis | null]
}>()

const reportStore = useReportStore()

// Which media is currently shown in the preview
const activeIndex = ref(0)
// Per-media analysis cache
const analysisCache = ref(new Map<number, ImageAnalysis>())
const isAnalyzing = ref(false)
const analysisError = ref('')

// 存储每个视频索引对应的帧预览 URL（用于 WeChat 下显示静态帧，桌面端作为 poster）
const videoPosterUrls = ref<Record<number, string>>({})
const videoPreviewRef = ref<HTMLVideoElement | null>(null)
// 记录哪些视频索引在浏览器中无法播放（H.265 等不支持的编码）
const videoErrorIndexes = ref<Record<number, boolean>>({})
function markVideoError(index: number) { videoErrorIndexes.value = { ...videoErrorIndexes.value, [index]: true } }

onUnmounted(() => {
  Object.values(videoPosterUrls.value).forEach(u => URL.revokeObjectURL(u))
})

const activeMedia = computed(() => props.selectedMediaFiles[activeIndex.value] ?? null)
const currentAnalysis = computed(() => analysisCache.value.get(activeIndex.value) ?? null)

/** 采样 canvas 中心区域，判断是否是纯黑帧（平均亮度 < 12/255）。
 *  Firefox Android 有 HEVC 硬解码器，videoWidth 非零，但 seeked 后帧未完全渲染，
 *  drawImage 拿到的是全黑像素——这类"假成功"黑帧必须拦截，否则 AI 会识别"黑屏图片"。
 */
function isCanvasMostlyBlack(canvas: HTMLCanvasElement): boolean {
  const ctx = canvas.getContext('2d')
  if (!ctx) return true
  const size = Math.min(canvas.width, canvas.height, 80) // 采样中心 80×80 即可
  const x = Math.floor((canvas.width - size) / 2)
  const y = Math.floor((canvas.height - size) / 2)
  const { data } = ctx.getImageData(x, y, size, size)
  let total = 0
  for (let i = 0; i < data.length; i += 4) total += ((data[i] ?? 0) + (data[i + 1] ?? 0) + (data[i + 2] ?? 0)) / 3
  return total / (data.length / 4) < 12
}

/** Extract middle frame from a video file as JPEG Blob */
function extractVideoFrame(file: File): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const video = document.createElement('video')
    const url = URL.createObjectURL(file)
    video.src = url
    video.muted = true
    video.preload = 'metadata'
    let seekAttempts = 0 // 最多尝试 2 个不同时间戳（中间帧 → 0.1s）
    const cleanup = () => { URL.revokeObjectURL(url) }

    const tryCapture = () => {
      // rAF 确保帧已渲染到 GPU
      requestAnimationFrame(() => {
        // videoWidth=0：浏览器完全无法解码（HEVC 无硬件解码器）
        if (!video.videoWidth || !video.videoHeight) {
          cleanup()
          reject(new Error('无法解码视频（HEVC/H.265，设备不支持预览）'))
          return
        }
        const w = Math.min(video.videoWidth, 1280)
        const h = Math.min(video.videoHeight, 720)
        const canvas = document.createElement('canvas')
        canvas.width = w
        canvas.height = h
        canvas.getContext('2d')?.drawImage(video, 0, 0, w, h)

        // 检测黑帧：Firefox Android 有 HEVC 硬解，videoWidth 非零但帧未渲染完成
        // 导致 drawImage 得到全黑像素，必须拦截
        if (isCanvasMostlyBlack(canvas)) {
          seekAttempts++
          if (seekAttempts < 2) {
            // 换到 0.1s 重试（早期帧通常不黑）
            video.currentTime = 0.1
            return // 等待下一次 seeked 事件
          }
          // 两次都是黑帧 → 视频无法提取有效帧
          cleanup()
          reject(new Error('视频帧为黑屏，无法提取有效帧'))
          return
        }

        canvas.toBlob(blob => {
          cleanup()
          if (blob) resolve(blob)
          else reject(new Error('无法提取视频帧'))
        }, 'image/jpeg', 0.85)
      })
    }

    video.addEventListener('loadedmetadata', () => {
      video.currentTime = (video.duration || 2) * 0.5
    })
    video.addEventListener('seeked', tryCapture)
    video.addEventListener('error', () => { cleanup(); reject(new Error('视频加载失败')) })
    video.load()
  })
}

/**
 * Analyze media at given index.
 * useStore=true means this is the initial analysis for the primary image;
 * reportStore.analyzeImage is called to both upload and analyze, setting image_urls in the round.
 * useStore=false = direct API call only (no store mutation), used for media switches.
 */
async function analyzeForIndex(index: number, useStore: boolean): Promise<void> {
  const media = props.selectedMediaFiles[index]
  if (!media) return

  // Return cached result immediately
  if (analysisCache.value.has(index)) {
    emit('analysisChange', analysisCache.value.get(index)!)
    return
  }

  isAnalyzing.value = true
  analysisError.value = ''

  try {
    let analysis: ImageAnalysis

    if (useStore && media.type === 'image') {
      // Primary image: use store (uploads + analyzes, sets currentRound.image_urls)
      let highQuality: File = media.file
      let thumbnail: Blob | undefined
      try {
        const r = await compressImageForUpload(media.file)
        highQuality = r.highQuality
        thumbnail = r.thumbnail
      } catch { /* use original */ }
      analysis = await reportStore.analyzeImage(highQuality, thumbnail)

    } else {
      // Video or non-primary switch: get image blob first
      let imgBlob: Blob | null = null
      if (media.type === 'video') {
        try {
          imgBlob = await extractVideoFrame(media.file)
          // 保存帧预览 URL（WeChat 用 <img> 显示，桌面端作为 poster）
          if (!videoPosterUrls.value[index]) {
            videoPosterUrls.value[index] = URL.createObjectURL(imgBlob)
          }
        } catch {
          // 设备不支持该视频编码（如 H.265），跳过帧提取，后续仅做文字生成
          imgBlob = null
        }
        // For initial video (no images in selection): also upload via store to set image_urls
        if (useStore && imgBlob) {
          try {
            analysis = await reportStore.analyzeImage(
              new File([imgBlob], 'frame.jpg', { type: 'image/jpeg' })
            )
            analysisCache.value.set(index, analysis)
            emit('analysisChange', analysis)
            return
          } catch { /* fall through to direct API */ }
        }
        if (!imgBlob) {
          // 无法提取帧：静默跳过识图，返回空分析
          analysisCache.value.set(index, { description: '', comment: '', memory_questions: [], visual_tags: [], ocr_text: '', image_url: '' })
          emit('analysisChange', analysisCache.value.get(index)!)
          isAnalyzing.value = false
          return
        }
      }
      if (!imgBlob) imgBlob = media.file

      // Direct API call (no store mutation) for switches or fallback
      const fd = new FormData()
      fd.append('session_id', props.sessionId)
      fd.append('image', imgBlob instanceof File ? imgBlob : new File([imgBlob], 'image.jpg', { type: 'image/jpeg' }))
      const res = await fetch(`${API_BASE}/analyze-image`, { method: 'POST', body: fd })
      const j = await res.json()
      if (j.status !== 'success') throw new Error(j.message || '分析失败')
      analysis = {
        description: j.data.description || '',
        comment: j.data.comment || '',
        memory_questions: j.data.memory_questions || [],
        visual_tags: j.data.visual_tags || [],
        ocr_text: j.data.ocr_text || '',
        image_url: j.data.image_url || '',
        thumbnail_url: j.data.thumbnail_url,
      }
    }

    analysisCache.value.set(index, analysis)
    emit('analysisChange', analysis)
  } catch (e: any) {
    analysisError.value = e.message || '分析失败'
    emit('analysisChange', null)
  } finally {
    isAnalyzing.value = false
  }
}

/** Switch to a different media thumbnail */
function switchMedia(index: number) {
  if (index === activeIndex.value) return
  activeIndex.value = index
  // Emit cached result immediately (or null while loading)
  emit('analysisChange', analysisCache.value.get(index) ?? null)
  if (!analysisCache.value.has(index)) {
    analyzeForIndex(index, false)
  }
}

function initAnalysis() {
  if (props.selectedMediaFiles.length === 0) return
  analysisCache.value.clear()
  const firstImageIdx = props.selectedMediaFiles.findIndex(m => m.type === 'image')
  activeIndex.value = firstImageIdx >= 0 ? firstImageIdx : 0
  emit('analysisChange', null)
  analyzeForIndex(activeIndex.value, true)
}

onMounted(initAnalysis)

// Re-initialize when media list changes (user re-selects files)
watch(() => props.selectedMediaFiles, initAnalysis, { deep: false })
</script>

<template>
  <div class="map-root">
    <!-- Media preview frame -->
    <div class="map-preview-frame">
      <template v-if="activeMedia">
        <template v-if="activeMedia.type === 'video'">
          <!-- WeChat：blob: 视频不可用；有提取帧则显示图，否则显示文字提示 -->
          <img
            v-if="isWechatBrowser && videoPosterUrls[activeIndex]"
            :src="videoPosterUrls[activeIndex]"
            alt="视频预览"
            class="map-media"
          />
          <div v-else-if="isWechatBrowser" class="map-video-unsupported">
            <span>视频已选中，可继续录音完成上传</span>
            <small>（微信内不支持视频预览，视频仍会正常上传）</small>
          </div>
          <!-- 视频格式不支持（如 H.265）：显示提示而非破碎图标 -->
          <div v-else-if="videoErrorIndexes[activeIndex]" class="map-video-unsupported">
            <span>视频已选中，可继续录音完成上传</span>
            <small>（当前浏览器不支持预览此格式，推荐用微信打开）</small>
          </div>
          <!-- 桌面/其他：显示 video，加 controls 兜底 autoplay 失败 -->
          <video
            v-else
            ref="videoPreviewRef"
            :key="activeMedia.previewUrl"
            :src="activeMedia.previewUrl"
            :poster="videoPosterUrls[activeIndex]"
            class="map-media"
            muted
            playsinline
            autoplay
            loop
            controls
            @loadeddata="(e: Event) => (e.target as HTMLVideoElement).play().catch(() => {})"
            @error="markVideoError(activeIndex)"
          />
        </template>
        <img v-else :src="activeMedia.previewUrl" alt="预览" class="map-media" />
      </template>
      <div v-if="selectedMediaFiles.length > 1" class="map-count-badge">
        <template v-if="selectedMediaFiles.some(m => m.type === 'image')">
          {{ selectedMediaFiles.filter(m => m.type === 'image').length }} 张图片
        </template>
        <template v-if="selectedMediaFiles.some(m => m.type === 'image') && selectedMediaFiles.some(m => m.type === 'video')"> · </template>
        <template v-if="selectedMediaFiles.some(m => m.type === 'video')">
          {{ selectedMediaFiles.filter(m => m.type === 'video').length }} 个视频
        </template>
      </div>
    </div>

    <!-- Thumbnail strip (shown when multiple files) -->
    <div v-if="selectedMediaFiles.length > 1" class="map-thumb-strip">
      <div
        v-for="(item, idx) in selectedMediaFiles"
        :key="idx"
        class="map-thumb"
        :class="{ 'map-thumb-active': activeIndex === idx }"
        @click="switchMedia(idx)"
      >
        <!-- 缩略图：WeChat 用帧图，其他用 video -->
        <img v-if="item.type === 'video' && (isWechatBrowser || videoPosterUrls[idx])" :src="videoPosterUrls[idx] || item.previewUrl" class="map-thumb-el" alt="" />
        <video v-else-if="item.type === 'video'" :src="item.previewUrl" class="map-thumb-el" muted playsinline />
        <img v-else :src="item.previewUrl" class="map-thumb-el" alt="" />
        <span v-if="item.type === 'video'" class="map-thumb-overlay">▶</span>
      </div>
    </div>

    <!-- AI guidance area -->
    <div class="map-ai-area">
      <div v-if="isAnalyzing" class="map-ai-loading">
        <span class="map-dot-pulse"></span>
        正在感受你的回忆...
      </div>
      <p v-if="currentAnalysis?.comment && !isAnalyzing" class="map-ai-comment">{{ currentAnalysis.comment }}</p>
      <div v-if="currentAnalysis?.memory_questions?.length && !isAnalyzing" class="map-ai-questions">
        <button
          v-for="(q, idx) in currentAnalysis.memory_questions"
          :key="idx"
          class="map-tag-pill"
          @click="$emit('appendQuestion', q)"
        >{{ q }}</button>
      </div>
    </div>
  </div>
</template>

<!-- Global styles to respond to parent .is-dark / .is-light classes -->
<style>
.is-dark .map-ai-loading { color: rgba(255,255,255,0.85); }
.is-light .map-ai-loading { color: rgba(0,0,0,0.7); }
.is-dark .map-ai-comment { color: rgba(255,255,255,0.7); }
.is-light .map-ai-comment { color: rgba(0,0,0,0.6); }
.is-dark .map-tag-pill { color: #ffffff; }
.is-light .map-tag-pill { color: #333333; }
</style>

<style scoped>
.map-root { width: 100%; }

/* Preview frame */
.map-preview-frame {
  width: 100%;
  aspect-ratio: 16 / 9;
  border-radius: 20px;
  overflow: hidden;
  box-shadow: 0 10px 30px rgba(0,0,0,0.2);
  position: relative;
  background: rgba(0,0,0,0.1);
}
.map-media {
  width: 100%;
  height: 100%;
  object-fit: contain;
  display: block;
}
.map-count-badge {
  position: absolute;
  top: 0.5rem;
  right: 0.5rem;
  background: rgba(0,0,0,0.6);
  color: rgba(255,255,255,0.9);
  font-size: 0.72rem;
  padding: 0.2rem 0.55rem;
  border-radius: 999px;
  backdrop-filter: blur(4px);
  pointer-events: none;
}

/* Thumbnail strip */
.map-thumb-strip {
  display: flex;
  gap: 0.4rem;
  overflow-x: auto;
  padding: 0.4rem 0;
  scrollbar-width: none;
  margin-top: 0.5rem;
}
.map-thumb-strip::-webkit-scrollbar { display: none; }
.map-thumb {
  position: relative;
  flex-shrink: 0;
  width: 60px;
  height: 60px;
  border-radius: 6px;
  overflow: hidden;
  background: rgba(0,0,0,0.3);
  cursor: pointer;
  border: 2px solid transparent;
  transition: border-color 0.15s;
}
.map-thumb-active { border-color: rgba(102, 126, 234, 0.85); }
.map-thumb-el {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}
.map-video-unsupported {
  width: 100%;
  height: 100%;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 0.4rem;
  padding: 1rem;
  text-align: center;
  color: rgba(255,255,255,0.7);
}
.map-video-unsupported span { font-size: 0.9rem; }
.map-video-unsupported small { font-size: 0.75rem; opacity: 0.6; }
.map-thumb-overlay {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(0,0,0,0.4);
  color: white;
  font-size: 1rem;
  pointer-events: none;
}

/* AI guidance */
.map-ai-area {
  margin: 1.5rem 0;
  min-height: 2rem;
}
.map-ai-loading {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  font-size: 0.9rem;
  margin-bottom: 1rem;
}
.map-ai-comment {
  font-size: 0.95rem;
  line-height: 1.6;
  opacity: 0.7;
  margin-bottom: 1rem;
}
.map-ai-questions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
}
.map-tag-pill {
  padding: 0.5rem 1rem;
  border-radius: 99px;
  font-size: 0.85rem;
  background: rgba(125,125,125,0.1);
  border: 1px solid rgba(125,125,125,0.15);
  transition: all 0.2s;
  cursor: pointer;
}

/* Dot pulse animation */
.map-dot-pulse {
  display: inline-block;
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: currentColor;
  position: relative;
  animation: map-pulse 1.2s infinite ease-in-out;
}
.map-dot-pulse::before,
.map-dot-pulse::after {
  content: '';
  position: absolute;
  top: 0;
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: currentColor;
  animation: map-pulse 1.2s infinite ease-in-out;
}
.map-dot-pulse::before { left: -12px; animation-delay: -0.3s; }
.map-dot-pulse::after { left: 12px; animation-delay: 0.3s; }
@keyframes map-pulse {
  0%, 80%, 100% { transform: scale(0.6); opacity: 0.4; }
  40%           { transform: scale(1.0); opacity: 1; }
}
</style>
