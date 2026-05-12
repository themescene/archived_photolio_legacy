<script setup lang="ts">
import { ref, computed, watch, onMounted } from 'vue'
import { useReportStore } from '@/stores/report'
import { useLangStore } from '@/stores/lang'
import { compressImageForUpload, canSkipCompression } from '@/utils/image'
import type { ImageAnalysis } from '@/types'
import { API_BASE } from '@/constants/api'

interface SelectedMedia {
  file: File
  type: 'image' | 'video'
  previewUrl: string
}

interface AdditionalMedia {
  url: string
  media_type: 'image' | 'video'
  display_order: number
  thumbnailUrl?: string
  description?: string
  tags?: string[]
  duration?: number
}

const props = defineProps<{
  selectedMediaFiles: SelectedMedia[]
  sessionId: string
  isVideoUploading?: boolean
  additionalMediaItems?: AdditionalMedia[]
}>()

const emit = defineEmits<{
  appendQuestion: [q: string]
  analysisChange: [analysis: ImageAnalysis | null]
  removeMedia: [index: number]
  addMedia: [files: File[]]
}>()

// Long-press handling for mobile delete
let _longPressTimer: ReturnType<typeof setTimeout> | null = null
const longPressIndex = ref(-1)
const isMobile = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent)

const onThumbTouchStart = (idx: number) => {
  _longPressTimer = setTimeout(() => {
    longPressIndex.value = idx
    _longPressTimer = null
  }, 500)
}
const onThumbTouchEnd = () => {
  if (_longPressTimer) {
    clearTimeout(_longPressTimer)
    _longPressTimer = null
  }
}
const confirmRemove = (idx: number) => {
  longPressIndex.value = -1
  emit('removeMedia', idx)
  // Adjust activeIndex if needed
  if (idx === activeIndex.value) {
    activeIndex.value = Math.max(0, idx - 1)
  } else if (idx < activeIndex.value) {
    activeIndex.value--
  }
}
const cancelRemove = () => { longPressIndex.value = -1 }

// 添加图片入口
const addInputRef = ref<HTMLInputElement | null>(null)
const triggerAddInput = () => addInputRef.value?.click()
const onAddFiles = (e: Event) => {
  const files = Array.from((e.target as HTMLInputElement).files || [])
  if (files.length > 0) emit('addMedia', files)
  ;(e.target as HTMLInputElement).value = ''
}

const reportStore = useReportStore()
const langStore = useLangStore()
const t = (key: Parameters<typeof langStore.t>[0]) => langStore.t(key)
const tf = (key: Parameters<typeof langStore.tf>[0], ...args: (string | number)[]) => langStore.tf(key, ...args)

// Which media is currently shown in the preview
const activeIndex = ref(0)
// Per-media analysis cache
const analysisCache = ref(new Map<number, ImageAnalysis>())
const isAnalyzing = ref(false)
const analysisError = ref('')

const activeMedia = computed(() => props.selectedMediaFiles[activeIndex.value] ?? null)
const currentAnalysis = computed(() => analysisCache.value.get(activeIndex.value) ?? null)

// Map selectedMediaFiles video indices to server-side upload results
const videoResultByIndex = computed(() => {
  const result: Record<number, AdditionalMedia> = {}
  const videoResults = (props.additionalMediaItems ?? []).filter(m => m.media_type === 'video')
  let vIdx = 0
  props.selectedMediaFiles.forEach((m, i) => {
    if (m.type === 'video' && videoResults[vIdx]) {
      result[i] = videoResults[vIdx]!
      vIdx++
    }
  })
  return result
})

/**
 * Analyze media at given index.
 * useStore=true means this is the initial analysis for the primary image;
 * reportStore.analyzeImage is called to both upload and analyze, setting image_urls in the round.
 * useStore=false = direct API call only (no store mutation), used for media switches.
 * Videos: analysis is done server-side; this function returns empty analysis immediately.
 */
async function analyzeForIndex(index: number, useStore: boolean): Promise<void> {
  const media = props.selectedMediaFiles[index]
  if (!media) return

  // Videos: AI analysis done server-side via upload-video, skip Canvas extraction
  if (media.type === 'video') {
    const emptyAnalysis: ImageAnalysis = {
      description: '', comment: '', memory_questions: [], visual_tags: [], ocr_text: '', image_url: ''
    }
    analysisCache.value.set(index, emptyAnalysis)
    emit('analysisChange', emptyAnalysis)
    return
  }

  // Return cached result immediately
  if (analysisCache.value.has(index)) {
    emit('analysisChange', analysisCache.value.get(index)!)
    return
  }

  isAnalyzing.value = true
  analysisError.value = ''

  try {
    let analysis: ImageAnalysis

    if (useStore) {
      // Primary image: use store (uploads + analyzes, sets currentRound.image_urls)
      let highQuality: File = media.file
      let thumbnail: Blob | undefined
      const useOriginal = reportStore.originalQuality && canSkipCompression(media.file)
      if (!useOriginal) {
        try {
          const r = await compressImageForUpload(media.file)
          highQuality = r.highQuality
          thumbnail = r.thumbnail
        } catch { /* use original */ }
      }
      analysis = await reportStore.analyzeImage(highQuality, thumbnail)
    } else {
      // Non-primary image switch: direct API call (no store mutation)
      const fd = new FormData()
      fd.append('session_id', props.sessionId)
      fd.append('image', media.file)
      fd.append('lang', langStore.lang)
      const analyzeUrl = reportStore.originalQuality ? `${API_BASE}/analyze-image?original=true` : `${API_BASE}/analyze-image`
      const res = await fetch(analyzeUrl, { method: 'POST', body: fd })
      const j = await res.json()
      if (j.status !== 'success') throw new Error(j.message || langStore.t('map_analysis_failed'))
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
    analysisError.value = e.message || langStore.t('map_analysis_failed')
    emit('analysisChange', null)
  } finally {
    isAnalyzing.value = false
  }
}

// Track which video indices are currently being analyzed via analyze-image-url
const videoAnalyzing = ref(new Set<number>())

/**
 * Call /api/analyze-image-url to get full AI analysis (comment + memory_questions)
 * for a server-side video thumbnail. Updates analysisCache for the given index.
 */
async function analyzeVideoThumbnail(index: number, thumbnailUrl: string): Promise<void> {
  if (videoAnalyzing.value.has(index)) return  // already in progress
  const newSet = new Set(videoAnalyzing.value)
  newSet.add(index)
  videoAnalyzing.value = newSet
  if (activeIndex.value === index) isAnalyzing.value = true

  try {
    const res = await fetch(`${API_BASE}/analyze-image-url`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ image_url: thumbnailUrl, lang: langStore.lang })
    })
    const j = await res.json()
    const analysis: ImageAnalysis = {
      description: j.data?.description || '',
      comment: j.data?.comment || '',
      memory_questions: j.data?.memory_questions || [],
      visual_tags: [],
      ocr_text: '',
      image_url: thumbnailUrl,
    }
    analysisCache.value.set(index, analysis)
    if (activeIndex.value === index) emit('analysisChange', analysis)
  } catch {
    // silent fail — leave cache empty, no questions shown
  } finally {
    const s = new Set(videoAnalyzing.value)
    s.delete(index)
    videoAnalyzing.value = s
    if (activeIndex.value === index) isAnalyzing.value = false
  }
}

/** Switch to a different media thumbnail */
function switchMedia(index: number) {
  if (index === activeIndex.value) return
  activeIndex.value = index
  emit('analysisChange', analysisCache.value.get(index) ?? null)
  const media = props.selectedMediaFiles[index]
  if (!media) return
  if (media.type === 'video') {
    // Trigger full analysis if thumbnail available but not yet analyzed
    const vResult = videoResultByIndex.value[index]
    if (vResult?.thumbnailUrl && !analysisCache.value.get(index)?.comment) {
      analyzeVideoThumbnail(index, vResult.thumbnailUrl)
    }
  } else if (!analysisCache.value.has(index)) {
    analyzeForIndex(index, false)
  }
}

function initAnalysis() {
  if (props.selectedMediaFiles.length === 0) return
  analysisCache.value.clear()
  videoAnalyzing.value = new Set()
  const firstImageIdx = props.selectedMediaFiles.findIndex(m => m.type === 'image')
  activeIndex.value = firstImageIdx >= 0 ? firstImageIdx : 0
  emit('analysisChange', null)
  analyzeForIndex(activeIndex.value, true)
}

onMounted(initAnalysis)

// 监听文件列表变化：重新选择文件时全量初始化；删除文件时仅重映射缓存避免重复上传
watch(() => props.selectedMediaFiles, (newFiles, oldFiles) => {
  // 新选文件或追加（数量增加）：全量初始化
  if (!oldFiles || newFiles.length >= oldFiles.length) {
    initAnalysis()
    return
  }
  // 删除操作：将分析缓存按新索引重映射，不重新触发 analyzeImage 上传
  const newCache = new Map<number, ImageAnalysis>()
  for (let ni = 0; ni < newFiles.length; ni++) {
    const oi = oldFiles.findIndex(m => m.file === newFiles[ni]?.file)
    if (oi >= 0 && analysisCache.value.has(oi)) {
      newCache.set(ni, analysisCache.value.get(oi)!)
    }
  }
  analysisCache.value = newCache
  videoAnalyzing.value = new Set()
  // 若被删除的是"主图"（最初通过 analyzeImage 上传的第一张图），则重新分析新的第一张图
  // 以更新 currentRound.image_urls，确保生成报告时使用正确的图片 URL
  const oldFirstIdx = oldFiles.findIndex(m => m.type === 'image')
  const oldPrimaryFile = oldFirstIdx >= 0 ? oldFiles[oldFirstIdx]?.file : null
  const primaryDeleted = oldPrimaryFile != null && !newFiles.some(m => m.file === oldPrimaryFile)
  const newFirstIdx = newFiles.findIndex(m => m.type === 'image')
  if (primaryDeleted && newFirstIdx >= 0) {
    activeIndex.value = newFirstIdx
    analyzeForIndex(newFirstIdx, true)
  } else {
    activeIndex.value = Math.min(activeIndex.value, Math.max(0, newFiles.length - 1))
    emit('analysisChange', analysisCache.value.get(activeIndex.value) ?? null)
  }
}, { deep: false })

// When server video upload finishes, trigger full AI analysis for ALL completed video indices
watch(videoResultByIndex, (newVal) => {
  for (const [idxStr, result] of Object.entries(newVal)) {
    const index = Number(idxStr)
    if (!result?.thumbnailUrl) continue
    // Skip if already has full analysis (comment populated)
    if (analysisCache.value.get(index)?.comment) continue
    analyzeVideoThumbnail(index, result.thumbnailUrl)
  }
}, { deep: true })
</script>

<template>
  <div class="map-root">
    <!-- Media preview frame -->
    <div class="map-preview-frame">
      <template v-if="activeMedia">
        <template v-if="activeMedia.type === 'video'">
          <!-- Video uploading: show spinner -->
          <div v-if="isVideoUploading" class="map-video-processing">
            <div class="map-video-spinner"></div>
            <p class="map-video-hint">{{ t('map_video_processing') }}</p>
            <p class="map-video-sub-hint">{{ t('map_video_processing_hint') }}</p>
          </div>
          <!-- Video done: show server thumbnail or placeholder -->
          <template v-else>
            <div v-if="videoResultByIndex[activeIndex]?.thumbnailUrl" class="map-video-thumb-wrapper">
              <img
                :src="videoResultByIndex[activeIndex]!.thumbnailUrl"
                :alt="t('map_alt_video')"
                class="map-media"
              />
              <div class="map-video-play-badge">
                <svg width="28" height="28" viewBox="0 0 28 28" fill="none">
                  <circle cx="14" cy="14" r="14" fill="rgba(0,0,0,0.45)"/>
                  <polygon points="11,9 21,14 11,19" fill="white"/>
                </svg>
                <span class="map-video-badge-text">{{ t('map_video_badge') }}</span>
              </div>
            </div>
            <div v-else class="map-video-placeholder">
              <span class="map-video-icon"><SvgIcon name="video" size="2em" /></span>
              <span class="map-video-ready-text">{{ t('map_video_ready') }}</span>
            </div>
          </template>
        </template>
        <img v-else :src="activeMedia.previewUrl" :alt="t('map_alt_image')" class="map-media" />
      </template>
      <div v-if="selectedMediaFiles.length > 1" class="map-count-badge">
        <template v-if="selectedMediaFiles.some(m => m.type === 'image')">
          {{ tf('map_count_images', selectedMediaFiles.filter(m => m.type === 'image').length) }}
        </template>
        <template v-if="selectedMediaFiles.some(m => m.type === 'image') && selectedMediaFiles.some(m => m.type === 'video')"> · </template>
        <template v-if="selectedMediaFiles.some(m => m.type === 'video')">
          {{ tf('map_count_videos', selectedMediaFiles.filter(m => m.type === 'video').length) }}
        </template>
      </div>
    </div>

    <!-- Thumbnail strip (shown when multiple files or single file with delete) -->
    <div v-if="selectedMediaFiles.length >= 1" class="map-thumb-strip">
      <div
        v-for="(item, idx) in selectedMediaFiles"
        :key="idx"
        class="map-thumb"
        :class="{ 'map-thumb-active': activeIndex === idx, 'map-thumb-longpress': longPressIndex === idx }"
        @click="switchMedia(idx)"
        @touchstart.passive="onThumbTouchStart(idx)"
        @touchend="onThumbTouchEnd"
        @touchcancel="onThumbTouchEnd"
      >
        <template v-if="item.type === 'video'">
          <img
            v-if="videoResultByIndex[idx]?.thumbnailUrl"
            :src="videoResultByIndex[idx]!.thumbnailUrl"
            class="map-thumb-el"
            alt=""
          />
          <div v-else class="map-thumb-el map-thumb-video-placeholder">
            <span v-if="isVideoUploading" class="map-thumb-spinner"></span>
            <span v-else><SvgIcon name="video" size="1.2em" /></span>
          </div>
        </template>
        <img v-else :src="item.previewUrl" class="map-thumb-el" alt="" />
        <span v-if="item.type === 'video'" class="map-thumb-overlay">▶</span>
        <!-- Delete button (always visible) -->
        <button class="map-thumb-del" @click.stop="confirmRemove(idx)" title="Delete">
          <svg width="10" height="10" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="2"><line x1="2" y1="2" x2="10" y2="10"/><line x1="10" y1="2" x2="2" y2="10"/></svg>
        </button>
      </div>
      <!-- 添加图片按钮 -->
      <div class="map-thumb map-thumb-add" @click="triggerAddInput" :title="t('map_add_image')">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
      </div>
      <input ref="addInputRef" type="file" accept="image/*,video/*" multiple style="display:none" @change="onAddFiles" />
    </div>
    <!-- Long-press delete confirmation (mobile) -->
    <Teleport to="body">
      <div v-if="longPressIndex >= 0" class="map-delete-overlay" @click="cancelRemove">
        <div class="map-delete-dialog" @click.stop>
          <p class="map-delete-text">{{ t('map_delete_confirm') }}</p>
          <div class="map-delete-actions">
            <button class="map-delete-cancel" @click="cancelRemove">{{ t('btn_cancel') }}</button>
            <button class="map-delete-confirm" @click="confirmRemove(longPressIndex)">{{ t('btn_delete') }}</button>
          </div>
        </div>
      </div>
    </Teleport>

    <!-- AI guidance area -->
    <!-- Loading indicator and question pills temporarily hidden: analysis still runs in background.
         Template selection uses the result when available; defaults to wooden_box if not ready. -->
    <div class="map-ai-area">
      <!-- <div v-if="isAnalyzing" class="map-ai-loading">
        <span class="map-dot-pulse"></span>
        {{ t('ai_analyzing') }}
      </div> -->
      <!-- AI comment hidden along with pills to keep UI clean
      <p v-if="currentAnalysis?.comment && !isAnalyzing" class="map-ai-comment">{{ currentAnalysis.comment }}</p>
      -->
      <!-- Question pills hidden to avoid interrupting user flow
      <div v-if="currentAnalysis?.memory_questions?.length && !isAnalyzing" class="map-ai-questions">
        <button
          v-for="(q, idx) in currentAnalysis.memory_questions"
          :key="idx"
          class="map-tag-pill"
          @click="$emit('appendQuestion', q)"
        >{{ q }}</button>
      </div>
      -->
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

/* Video states */
.map-video-processing {
  width: 100%;
  height: 100%;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 0.5rem;
  color: rgba(255,255,255,0.85);
}
.map-video-spinner {
  width: 36px;
  height: 36px;
  border: 3px solid rgba(255,255,255,0.2);
  border-top-color: rgba(255,255,255,0.85);
  border-radius: 50%;
  animation: map-spin 0.8s linear infinite;
}
.map-video-hint {
  font-size: 0.95rem;
  margin: 0;
}
.map-video-sub-hint {
  font-size: 0.78rem;
  opacity: 0.6;
  margin: 0;
  text-align: center;
  padding: 0 1rem;
}
.map-video-placeholder {
  width: 100%;
  height: 100%;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 0.5rem;
  color: rgba(255,255,255,0.7);
}
.map-video-icon { font-size: 2.5rem; }
.map-video-ready-text { font-size: 0.85rem; opacity: 0.7; }
.map-video-thumb-wrapper {
  width: 100%;
  height: 100%;
  position: relative;
}
.map-video-play-badge {
  position: absolute;
  bottom: 0.6rem;
  left: 0.6rem;
  display: flex;
  align-items: center;
  gap: 0.35rem;
  pointer-events: none;
}
.map-video-badge-text {
  font-size: 0.75rem;
  color: rgba(255,255,255,0.9);
  background: rgba(0,0,0,0.45);
  padding: 0.15rem 0.45rem;
  border-radius: 999px;
  backdrop-filter: blur(4px);
}

@keyframes map-spin {
  to { transform: rotate(360deg); }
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
.map-thumb-video-placeholder {
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(0,0,0,0.4);
  color: white;
  font-size: 1.2rem;
}
.map-thumb-spinner {
  display: inline-block;
  width: 16px;
  height: 16px;
  border: 2px solid rgba(255,255,255,0.3);
  border-top-color: white;
  border-radius: 50%;
  animation: map-spin 0.8s linear infinite;
}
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
/* Delete button on thumbnail (always visible) */
.map-thumb-del {
  position: absolute;
  top: 2px;
  right: 2px;
  width: 20px;
  height: 20px;
  border-radius: 50%;
  background: rgba(200,0,0,0.7);
  border: none;
  color: white;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 0;
  z-index: 5;
  transition: background 0.15s;
}
.map-thumb-del:hover { background: rgba(200,0,0,0.9); }
/* 添加图片按钮 */
.map-thumb-add {
  background: rgba(128,128,128,0.15);
  border: 1.5px dashed rgba(128,128,128,0.5);
  color: rgba(128,128,128,0.8);
  cursor: pointer;
  flex-shrink: 0;
  display: flex;
  align-items: center;
  justify-content: center;
}
.map-thumb-add:hover {
  background: rgba(128,128,128,0.25);
  border-color: rgba(128,128,128,0.8);
  color: rgba(128,128,128,1);
}
/* Long-press visual feedback */
.map-thumb-longpress {
  border-color: rgba(200,0,0,0.8) !important;
  animation: map-shake 0.3s ease;
}
@keyframes map-shake {
  0%, 100% { transform: translateX(0); }
  25% { transform: translateX(-2px); }
  75% { transform: translateX(2px); }
}
/* Delete confirmation overlay (mobile) */
.map-delete-overlay {
  position: fixed;
  inset: 0;
  background: rgba(0,0,0,0.5);
  z-index: 10000;
  display: flex;
  align-items: center;
  justify-content: center;
}
.map-delete-dialog {
  background: #fff;
  border-radius: 12px;
  padding: 1.25rem 1.5rem;
  max-width: 280px;
  text-align: center;
  box-shadow: 0 10px 40px rgba(0,0,0,0.3);
}
.map-delete-text { margin: 0 0 1rem; font-size: 0.95rem; color: #333; }
.map-delete-actions { display: flex; gap: 0.75rem; justify-content: center; }
.map-delete-cancel, .map-delete-confirm {
  padding: 0.45rem 1.25rem;
  border-radius: 8px;
  border: none;
  font-size: 0.88rem;
  cursor: pointer;
}
.map-delete-cancel { background: #e5e7eb; color: #333; }
.map-delete-confirm { background: #ef4444; color: white; }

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
