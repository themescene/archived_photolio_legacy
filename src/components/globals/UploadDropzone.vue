<script setup lang="ts">
import { ref, computed } from 'vue'
import { useLangStore } from '@/stores/lang'

const langStore = useLangStore()
const t = (key: Parameters<typeof langStore.t>[0]) => langStore.t(key)

const emit = defineEmits<{ fileChange: [event: Event] }>()
const mediaInput = ref<HTMLInputElement | null>(null)
const videoInput = ref<HTMLInputElement | null>(null)
const isDragging = ref(false)

// 微信 WebView 中 accept 含视频类型会使多选失效，需分开选择
const isWechat = computed(() => /MicroMessenger/i.test(navigator.userAgent))
const isIosWechat = computed(() => isWechat.value && /iPhone/i.test(navigator.userAgent))

const openMediaPicker = () => mediaInput.value?.click()
const openVideoPicker = () => videoInput.value?.click()

defineExpose({ openMediaPicker })

const onDragOver = () => { isDragging.value = true }
const onDragLeave = (e: DragEvent) => {
  // 仅在真正离开本元素时重置（子元素触发 dragleave 时不重置）
  if (!(e.currentTarget as HTMLElement).contains(e.relatedTarget as Node)) {
    isDragging.value = false
  }
}
const onDrop = (e: DragEvent) => {
  isDragging.value = false
  const files = e.dataTransfer?.files
  if (!files?.length || !mediaInput.value) return
  // 将拖入的文件赋给 input，触发 change 事件，父组件逻辑不变
  const dt = new DataTransfer()
  Array.from(files).forEach(f => dt.items.add(f))
  mediaInput.value.files = dt.files
  mediaInput.value.dispatchEvent(new Event('change', { bubbles: true }))
}
</script>

<template>
  <main class="view-container upload-view">
    <!-- 主上传区 -->
    <div
      class="upload-dropzone"
      :class="{ 'is-dragging': isDragging }"
      @click="openMediaPicker"
      @dragover.prevent="onDragOver"
      @dragleave="onDragLeave"
      @drop.prevent="onDrop"
    >
      <div class="dropzone-body">
        <div class="dropzone-icon-wrap">
          <!-- 上传箭头图标 -->
          <svg width="32" height="32" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="1.6">
            <path stroke-linecap="round" stroke-linejoin="round" d="M3 16.5v2.25A2.25 2.25 0 0 0 5.25 21h13.5A2.25 2.25 0 0 0 21 18.75V16.5M16.5 12 12 7.5m0 0L7.5 12M12 7.5V18"/>
          </svg>
        </div>
        <template v-if="isDragging">
          <p class="dropzone-drag-active-text">{{ t('dropzone_drag_active') }}</p>
        </template>
        <template v-else>
          <p class="dropzone-main-text">
            {{ isWechat ? t('dropzone_main_wechat') : t('dropzone_main') }}
          </p>
          <p class="dropzone-hint">
            {{ isWechat ? t('dropzone_hint_wechat') : t('dropzone_hint') }}
          </p>
        </template>
      </div>
    </div>

    <!-- 图片/混合文件 input（微信仅 image/*，其他浏览器混合） -->
    <input
      ref="mediaInput"
      type="file"
      :accept="isWechat ? 'image/*' : 'image/*,video/*'"
      multiple
      class="hidden"
      @change="emit('fileChange', $event)"
    />

    <!-- 安卓微信：独立视频选择入口（iOS 微信 WKWebView 无法上传视频，不展示） -->
    <button v-if="isWechat && !isIosWechat" class="wechat-video-btn" @click.stop="openVideoPicker">
      <svg width="15" height="15" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2">
        <path d="M15 10l4.553-2.069A1 1 0 0 1 21 8.87v6.26a1 1 0 0 1-1.447.894L15 14M3 8a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8z"/>
      </svg>
      <span class="wechat-video-btn-label">{{ t('wechat_video_label') }}</span>
      <span class="wechat-video-btn-hint">{{ t('wechat_video_hint') }}</span>
    </button>

    <!-- iPhone 微信：视频上传不可用，改为引导说明条 -->
    <div v-if="isIosWechat" class="ios-wechat-notice">
      <svg width="14" height="14" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2" style="flex-shrink:0;margin-top:1px">
        <circle cx="12" cy="12" r="10"/>
        <line x1="12" y1="8" x2="12" y2="12"/>
        <circle cx="12" cy="16" r="0.5" fill="currentColor"/>
      </svg>
      <span>{{ t('ios_wechat_notice') }}</span>
    </div>

    <input
      v-if="isWechat && !isIosWechat"
      ref="videoInput"
      type="file"
      accept="video/*"
      class="hidden"
      @change="emit('fileChange', $event)"
    />
  </main>
</template>

<style>
@import '../../styles/globals/buttons.css';

/* ── 拖拽区内容 ── */
.dropzone-body {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  pointer-events: none;
  user-select: none;
}

.dropzone-icon-wrap {
  width: 54px;
  height: 54px;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  margin-bottom: 6px;
  transition: transform 0.25s ease, background 0.2s;
}
.is-dark .dropzone-icon-wrap  { background: rgba(255,255,255,0.08); color: rgba(255,255,255,0.65); }
.is-light .dropzone-icon-wrap { background: rgba(61,46,31,0.07);   color: rgba(44,34,24,0.55); }
.upload-dropzone.is-dragging .dropzone-icon-wrap { transform: translateY(-4px) scale(1.1); }
.is-dark .upload-dropzone.is-dragging  .dropzone-icon-wrap { background: rgba(96,165,250,0.2); color: #93bbfd; }
.is-light .upload-dropzone.is-dragging .dropzone-icon-wrap { background: rgba(59,130,246,0.1); color: #2563eb; }

.dropzone-main-text {
  font-size: 0.95rem;
  font-weight: 500;
  margin: 0;
}
.is-dark .dropzone-main-text  { color: rgba(247,243,238,0.82); }
.is-light .dropzone-main-text { color: rgba(44,34,24,0.75); }

.dropzone-drag-active-text {
  font-size: 1.05rem;
  font-weight: 600;
  margin: 0;
}
.is-dark .dropzone-drag-active-text  { color: #93bbfd; }
.is-light .dropzone-drag-active-text { color: #2563eb; }

.dropzone-hint {
  font-size: 0.78rem;
  margin: 0;
  letter-spacing: 0.01em;
}
.is-dark .dropzone-hint  { color: rgba(255,255,255,0.3); }
.is-light .dropzone-hint { color: rgba(44,34,24,0.38); }

/* ── 安卓微信视频入口按钮 ── */
.wechat-video-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 7px;
  margin-top: 0.6rem;
  padding: 9px 20px;
  border-radius: 999px;
  border: 1.5px dashed;
  background: transparent;
  cursor: pointer;
  width: 100%;
  transition: background 0.15s;
}
.is-dark .wechat-video-btn  { border-color: rgba(255,255,255,0.22); color: rgba(255,255,255,0.55); }
.is-light .wechat-video-btn { border-color: rgba(61,46,31,0.22);   color: rgba(44,34,24,0.5); }
.is-dark .wechat-video-btn:active  { background: rgba(255,255,255,0.05); }
.is-light .wechat-video-btn:active { background: rgba(61,46,31,0.05); }

.wechat-video-btn-label { font-size: 0.88rem; font-weight: 500; }
.wechat-video-btn-hint  { font-size: 0.75rem; opacity: 0.5; }

/* ── iPhone 微信提示条 ── */
.ios-wechat-notice {
  display: flex;
  align-items: flex-start;
  gap: 7px;
  margin-top: 0.6rem;
  padding: 10px 14px;
  border-radius: 10px;
  font-size: 0.78rem;
  line-height: 1.55;
}
.is-dark .ios-wechat-notice  { background: rgba(255,200,80,0.1);  color: rgba(255,205,100,0.85); }
.is-light .ios-wechat-notice { background: rgba(200,130,0,0.07);  color: rgba(150,90,0,0.85); }
</style>
