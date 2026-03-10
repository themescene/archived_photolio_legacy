<script setup lang="ts">
import { ref, computed } from 'vue'

const emit = defineEmits<{ fileChange: [event: Event] }>()
const mediaInput = ref<HTMLInputElement | null>(null)
const videoInput = ref<HTMLInputElement | null>(null)

// 微信 WebView 中 accept 含视频类型会使多选失效，需分开选择
const isWechat = computed(() => /MicroMessenger/i.test(navigator.userAgent))
const isIosWechat = computed(() => isWechat.value && /iPhone/i.test(navigator.userAgent))

const openMediaPicker = () => mediaInput.value?.click()
const openVideoPicker = () => videoInput.value?.click()
</script>

<template>
  <main class="view-container upload-view">
    <div @click="openMediaPicker" class="upload-dropzone">
      <div class="icon-circle">
        <svg class="w-8 h-8" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <rect x="3" y="3" width="18" height="18" rx="2"/>
          <circle cx="8.5" cy="8.5" r="1.5"/>
          <path d="M21 15l-5-5L5 21"/>
        </svg>
      </div>
      <p>{{ isWechat ? '点击选择图片' : '点击选择图片或视频' }}</p>
      <p class="upload-hint">支持 JPG / PNG / MP4 / MOV 等格式，可多选</p>
    </div>
    <!-- 微信：仅 image/* 保证多选；其他浏览器：混合 accept -->
    <input
      ref="mediaInput"
      type="file"
      :accept="isWechat ? 'image/*' : 'image/*,video/*'"
      multiple
      class="hidden"
      @change="emit('fileChange', $event)"
    />
    <!-- 微信专用：独立视频选择入口（iOS 微信 WKWebView 无法上传视频，不展示） -->
    <div v-if="isWechat && !isIosWechat" @click="openVideoPicker" class="upload-dropzone upload-dropzone-video">
      <div class="icon-circle">
        <svg class="w-8 h-8" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <rect x="3" y="3" width="18" height="18" rx="2"/>
          <polygon points="10,8 16,12 10,16"/>
        </svg>
      </div>
      <p>点击选择视频</p>
      <p class="upload-hint">单个视频，上限 50MB</p>
    </div>
    <!-- iPhone 微信：视频上传不可用，改为引导文字 -->
    <div v-if="isIosWechat" class="upload-dropzone upload-dropzone-video upload-dropzone-disabled">
      <div class="icon-circle">
        <svg class="w-8 h-8" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <rect x="3" y="3" width="18" height="18" rx="2"/>
          <polygon points="10,8 16,12 10,16"/>
        </svg>
      </div>
      <p>视频上传</p>
      <p class="upload-hint upload-hint-warn">iPhone微信暂不支持，请点右上角"..."→"在浏览器中打开"后上传</p>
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
.upload-hint {
  font-size: 0.75rem;
  color: rgba(255,255,255,0.45);
  margin-top: 0.35rem;
}
.is-light .upload-hint {
  color: rgba(0,0,0,0.45);
}
.upload-dropzone-video {
  margin-top: 0.75rem;
  opacity: 0.85;
}
.upload-hint-warn {
  color: rgba(255, 200, 100, 0.85);
}
.is-light .upload-hint-warn {
  color: rgba(180, 100, 0, 0.85);
}
.upload-dropzone-disabled {
  opacity: 0.55;
  cursor: not-allowed;
  pointer-events: none;
}
</style>
