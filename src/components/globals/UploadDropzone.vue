<script setup lang="ts">
import { ref } from 'vue'

const emit = defineEmits<{ fileChange: [event: Event] }>()
const mediaInput = ref<HTMLInputElement | null>(null)
const openMediaPicker = () => mediaInput.value?.click()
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
      <p>点击选择图片或视频</p>
      <p class="upload-hint">支持 JPG / PNG / MP4 / MOV 等格式，可多选</p>
    </div>
    <input
      ref="mediaInput"
      type="file"
      accept="image/*,video/mp4,video/quicktime,video/webm,video/avi,video/x-matroska,video/3gpp,video/x-m4v,.mov,.mp4,.webm,.avi,.mkv,.3gp,.m4v"
      multiple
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
</style>
