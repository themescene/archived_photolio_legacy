<script setup lang="ts">
import { ref } from 'vue'

const emit = defineEmits<{ fileChange: [event: Event] }>()
const imageInput = ref<HTMLInputElement | null>(null)
const openImagePicker = () => imageInput.value?.click()
</script>

<template>
  <main class="view-container upload-view">
    <div @click="openImagePicker" class="upload-dropzone">
      <div class="icon-circle">
        <svg class="w-8 h-8" fill="none" stroke="currentColor" viewBox="0 0 24 24"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="M21 15l-5-5L5 21"/></svg>
      </div>
      <p>点击选择一张图片</p>
    </div>
    <input ref="imageInput" type="file" accept="image/*" class="hidden" @change="emit('fileChange', $event)" />
  </main>
</template>

<style>
@import '../../styles/globals/buttons.css';
</style>
