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
  <div class="card entertainment-card" :class="isLandscape ? 'landscape' : 'portrait'">
    <div class="image-section" @click="openLb(currentImage)">
      <img :src="currentImage" class="card-img" alt="" loading="lazy" />
      <div class="zoom-hint">🔍</div>
    </div>
    <div class="text-section">
      <div class="color-overlay"></div>
      <div class="ribbons">
        <div class="ribbon r1"></div>
        <div class="ribbon r2"></div>
      </div>
      <div class="content">
        <div class="icon">🎉</div>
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
  background: rgba(236,72,153,0.4); color: #fff; border-radius: 50%;
  width: 28px; height: 28px; display: flex; align-items: center; justify-content: center;
  font-size: 0.75rem; opacity: 0.7; transition: opacity 0.2s;
}
.image-section:hover .zoom-hint { opacity: 1; }

.text-section {
  position: relative;
  background: #1a0030;
  overflow: hidden;
  display: flex;
  flex-direction: column;
}

.color-overlay {
  position: absolute; inset: 0; pointer-events: none;
  background: linear-gradient(135deg, rgba(236,72,153,0.35) 0%, rgba(251,191,36,0.3) 50%, rgba(168,85,247,0.35) 100%);
  animation: colorShift 8s ease-in-out infinite alternate;
}
@keyframes colorShift { 0% { opacity: 0.8; } 100% { opacity: 1; } }

.ribbons { position: absolute; inset: 0; overflow: hidden; pointer-events: none; }
.ribbon {
  position: absolute;
  background: linear-gradient(45deg, rgba(255,215,0,0.5), rgba(236,72,153,0.5), rgba(168,85,247,0.5));
  backdrop-filter: blur(4px); border-radius: 20px;
}
.r1 { width: 120px; height: 28px; top: 12%; left: -20px; transform: rotate(-20deg); animation: rf 7s infinite ease-in-out; }
.r2 { width: 100px; height: 24px; bottom: 15%; right: -10px; transform: rotate(25deg); animation: rf 9s infinite ease-in-out 2s; }
@keyframes rf {
  0%,100% { transform: translateY(0) rotate(-20deg); }
  50% { transform: translateY(-20px) rotate(-15deg); }
}

.content { position: relative; z-index: 2; text-align: center; padding: 1.5rem 1.2rem 1rem; flex: 1; }

.icon { font-size: 3rem; margin-bottom: 0.8rem; animation: partyBounce 1.5s infinite ease-in-out; filter: drop-shadow(0 6px 12px rgba(255,215,0,0.4)); }
@keyframes partyBounce {
  0%,100% { transform: scale(1) rotate(0); }
  25% { transform: scale(1.1) rotate(-8deg); }
  75% { transform: scale(1.1) rotate(8deg); }
}
.main-title { font-size: 2.2rem; font-weight: 800; color: #fff; margin-bottom: 0.8rem; text-shadow: 0 3px 10px rgba(0,0,0,0.3); letter-spacing: 0.05em; font-style: italic; }
.subtitle-text { font-size: 1rem; color: rgba(255,255,255,0.95); line-height: 1.6; text-shadow: 0 2px 6px rgba(0,0,0,0.2); font-weight: 500; }
.body-text { font-size: 0.9rem; color: rgba(255,255,255,0.85); line-height: 1.6; text-shadow: 0 2px 6px rgba(0,0,0,0.2); margin-top: 0.8rem; }

.lightbox { position: fixed; inset: 0; background: rgba(0,0,0,0.92); z-index: 9999; display: flex; align-items: center; justify-content: center; touch-action: none; }
.lb-img { object-fit: contain; max-width: 95vw; max-height: 95vh; display: block; }
.lb-close { position: fixed; top: 1rem; right: 1rem; width: 36px; height: 36px; background: rgba(255,255,255,0.15); border: 1px solid rgba(255,255,255,0.3); color: #fff; border-radius: 50%; font-size: 1rem; cursor: pointer; display: flex; align-items: center; justify-content: center; z-index: 10000; }
.lb-close:hover { background: rgba(255,255,255,0.25); }
</style>
