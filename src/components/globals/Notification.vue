<script setup lang="ts">
defineProps<{
  showCaching: boolean
  showSaving: boolean
}>()
</script>

<template>
  <Transition name="fade-overlay">
    <div v-if="showCaching" class="thumb-processing-overlay">
      <div class="thumb-processing-card">
        <div class="thumb-spinner"></div>
        <p class="thumb-processing-text">正在处理图片...</p>
        <p class="thumb-processing-sub">完成后下次打开无需等待</p>
      </div>
    </div>
  </Transition>

  <Transition name="fade-overlay">
    <div v-if="showSaving" class="thumb-processing-overlay">
      <div class="thumb-processing-card">
        <div class="thumb-spinner"></div>
        <p class="thumb-processing-text">正在保存您的回忆...</p>
        <p class="thumb-processing-sub">马上就好</p>
      </div>
    </div>
  </Transition>
</template>

<style scoped>
.thumb-processing-overlay {
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, 0.65);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 2000;
  backdrop-filter: blur(8px);
}

.thumb-processing-card {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.75rem;
  padding: 2rem 2.5rem;
  border-radius: 20px;
  background: rgba(255, 255, 255, 0.1);
  border: 1px solid rgba(255, 255, 255, 0.2);
}

.thumb-spinner {
  width: 2.5rem;
  height: 2.5rem;
  border: 3px solid rgba(255, 255, 255, 0.2);
  border-top-color: #ffffff;
  border-radius: 50%;
  animation: spin 0.8s linear infinite;
}

@keyframes spin {
  to { transform: rotate(360deg); }
}

.thumb-processing-text {
  color: #ffffff;
  font-size: 1.1rem;
  font-weight: 600;
  margin: 0;
}

.thumb-processing-sub {
  color: rgba(255, 255, 255, 0.65);
  font-size: 0.8rem;
  margin: 0;
}

.fade-overlay-enter-active,
.fade-overlay-leave-active {
  transition: opacity 0.4s ease;
}
.fade-overlay-enter-from,
.fade-overlay-leave-to {
  opacity: 0;
}
</style>
