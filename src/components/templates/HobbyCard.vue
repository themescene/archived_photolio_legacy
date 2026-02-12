<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted } from 'vue'
import { useLightbox } from '@/composables/useLightbox'

interface Props {
  h1: string; h2?: string; body?: string; images?: string[]
  currentImageIndex?: number; h3?: string; imageUrl?: string
}
const props = defineProps<Props>()
const currentImage = computed<string>(() => {
  if (props.images?.length) return props.images[props.currentImageIndex ?? 0] ?? props.images[0] ?? ''
  return props.imageUrl ?? ''
})
const subtitle = computed(() => props.h2 || props.h3 || '')
const isLandscape = ref(window.innerWidth > window.innerHeight)
const handleResize = () => { isLandscape.value = window.innerWidth > window.innerHeight }
onMounted(() => window.addEventListener('resize', handleResize))
onUnmounted(() => window.removeEventListener('resize', handleResize))
const { isOpen: lbOpen, imgSrc: lbSrc, imgStyle: lbStyle, open: openLb, close: closeLb, onWheel: lbWheel, onTouchStart: lbTouchStart, onTouchMove: lbTouchMove, onTouchEnd: lbTouchEnd, onDblClick: lbDblClick } = useLightbox()
</script>

<template>
  <div class="card hobby-card" :class="isLandscape ? 'landscape' : 'portrait'">
    <div class="image-section" @click="openLb(currentImage)">
      <img :src="currentImage" class="card-img" alt="" loading="lazy" />
      <div class="zoom-hint">🔍</div>
    </div>
    <div class="text-section">
      <div class="kaleidoscope-bg"></div>
      <div class="particles">
        <div class="particle" v-for="i in 6" :key="i"></div>
      </div>
      <div class="content">
        <div class="icon">🎨</div>
        <h1 class="main-title">{{ h1 }}</h1>
        <p v-if="subtitle" class="subtitle-text">{{ subtitle }}</p>
        <p v-if="body" class="body-text">{{ body }}</p>
      </div>
      <slot name="controls" />
    </div>
  </div>

  <Teleport to="body">
    <div v-if="lbOpen" class="lightbox" @click.self="closeLb()" @wheel.prevent="lbWheel"
      @touchstart.prevent="lbTouchStart" @touchmove.prevent="lbTouchMove" @touchend="lbTouchEnd">
      <img :src="lbSrc" class="lb-img" :style="lbStyle" @dblclick="lbDblClick" />
      <button class="lb-close" @click="closeLb()">✕</button>
    </div>
  </Teleport>
</template>

<style scoped>
.card { width: 100%; }
.portrait { display: flex; flex-direction: column; }
.portrait .image-section { width: 100%; aspect-ratio: 4 / 3; flex-shrink: 0; }
.portrait .text-section { width: 100%; }
.landscape { display: flex; flex-direction: row; height: 100%; }
.landscape .image-section { flex: 0 0 58%; height: 100%; }
.landscape .text-section { flex: 1; height: 100%; overflow-y: auto; }

.image-section { position: relative; overflow: hidden; cursor: pointer; }
.card-img { width: 100%; height: 100%; object-fit: cover; display: block; }
.zoom-hint {
  position: absolute; bottom: 0.5rem; right: 0.5rem;
  background: rgba(139,92,246,0.4); color: #fff; border-radius: 50%;
  width: 28px; height: 28px; display: flex; align-items: center; justify-content: center;
  font-size: 0.75rem; opacity: 0.7; transition: opacity 0.2s;
}
.image-section:hover .zoom-hint { opacity: 1; }

.text-section {
  position: relative;
  background: #0d0a1a;
  overflow: hidden;
  display: flex;
  flex-direction: column;
}

.kaleidoscope-bg {
  position: absolute; inset: 0; pointer-events: none;
  background: radial-gradient(circle at center, rgba(139,92,246,0.2) 0%, rgba(59,130,246,0.15) 35%, rgba(16,185,129,0.15) 60%, rgba(245,158,11,0.15) 80%);
  animation: kaleidoscope 10s linear infinite;
}
@keyframes kaleidoscope { 0% { transform: rotate(0deg); } 100% { transform: rotate(360deg); } }

.particles { position: absolute; inset: 0; overflow: hidden; pointer-events: none; }
.particle { position: absolute; width: 0; height: 0; animation: floatP 8s infinite ease-in-out; }
.particle::before {
  content: ''; position: absolute; width: 20px; height: 20px;
  background: linear-gradient(135deg, rgba(139,92,246,0.6), rgba(59,130,246,0.6));
  clip-path: polygon(50% 0%, 100% 50%, 50% 100%, 0% 50%);
  box-shadow: 0 0 15px rgba(139,92,246,0.4);
}
.particle:nth-child(1) { left: 15%; top: 15%; animation-delay: 0s; }
.particle:nth-child(2) { left: 80%; top: 20%; animation-delay: 1.3s; }
.particle:nth-child(3) { left: 85%; top: 65%; animation-delay: 2.6s; }
.particle:nth-child(4) { left: 10%; top: 70%; animation-delay: 3.9s; }
.particle:nth-child(5) { left: 45%; top: 85%; animation-delay: 5.2s; }
.particle:nth-child(6) { left: 50%; top: 10%; animation-delay: 6.5s; }
@keyframes floatP { 0%,100% { transform: translateY(0) scale(1) rotate(0deg); opacity: 0.6; } 50% { transform: translateY(-25px) scale(1.3) rotate(120deg); opacity: 1; } }

.content { position: relative; z-index: 2; text-align: center; padding: 1.5rem 1.2rem 1rem; flex: 1; }

.icon { font-size: 3rem; margin-bottom: 0.8rem; animation: rainbowPulse 3s infinite ease-in-out; filter: drop-shadow(0 0 15px rgba(139,92,246,0.6)); }
@keyframes rainbowPulse {
  0%,100% { transform: scale(1) rotate(0); filter: drop-shadow(0 0 15px rgba(139,92,246,0.6)); }
  50% { transform: scale(1.08) rotate(5deg); filter: drop-shadow(0 0 20px rgba(16,185,129,0.6)); }
}
.main-title { font-size: 2.2rem; font-weight: 800; color: #fff; margin-bottom: 0.8rem; text-shadow: 0 3px 10px rgba(0,0,0,0.4); letter-spacing: 0.05em; }
.subtitle-text { font-size: 1rem; color: rgba(255,255,255,0.92); line-height: 1.6; text-shadow: 0 2px 8px rgba(0,0,0,0.3); font-weight: 500; }
.body-text { font-size: 0.9rem; color: rgba(255,255,255,0.8); line-height: 1.6; text-shadow: 0 2px 8px rgba(0,0,0,0.3); margin-top: 0.8rem; }

.lightbox { position: fixed; inset: 0; background: rgba(0,0,0,0.92); z-index: 9999; display: flex; align-items: center; justify-content: center; touch-action: none; }
.lb-img { object-fit: contain; max-width: 95vw; max-height: 95vh; display: block; }
.lb-close { position: fixed; top: 1rem; right: 1rem; width: 36px; height: 36px; background: rgba(255,255,255,0.15); border: 1px solid rgba(255,255,255,0.3); color: #fff; border-radius: 50%; font-size: 1rem; cursor: pointer; display: flex; align-items: center; justify-content: center; z-index: 10000; }
.lb-close:hover { background: rgba(255,255,255,0.25); }
</style>
