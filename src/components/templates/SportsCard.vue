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
  <div class="card sports-card" :class="isLandscape ? 'landscape' : 'portrait'">
    <div class="image-section" @click="openLb(currentImage)">
      <img :src="currentImage" class="card-img" alt="" loading="lazy" />
      <div class="zoom-hint">🔍</div>
    </div>
    <div class="text-section">
      <div class="neon-blocks">
        <div class="neon-block block-1"></div>
        <div class="neon-block block-2"></div>
      </div>
      <div class="bg-text">ENERGY</div>
      <div class="content">
        <div class="icon">⚡</div>
        <h1 class="main-title">{{ h1 }}</h1>
        <div class="accent-bar"></div>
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
.card { width: 100%; background: #0a0a0a; }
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
  background: rgba(0,255,135,0.3); color: #fff; border-radius: 50%;
  width: 28px; height: 28px; display: flex; align-items: center; justify-content: center;
  font-size: 0.75rem; opacity: 0.7; transition: opacity 0.2s;
}
.image-section:hover .zoom-hint { opacity: 1; }

.text-section {
  position: relative;
  background: #0a0a0a;
  overflow: hidden;
  display: flex;
  flex-direction: column;
}

.neon-blocks { position: absolute; inset: 0; z-index: 0; pointer-events: none; }
.neon-block { position: absolute; mix-blend-mode: screen; filter: blur(50px); animation: colorShift 6s infinite alternate; }
.block-1 { width: 200px; height: 200px; background: radial-gradient(circle, #00ff87, transparent); top: -50px; left: -30px; }
.block-2 { width: 250px; height: 250px; background: radial-gradient(circle, #ff00ff, transparent); bottom: -80px; right: -50px; animation-delay: 3s; }

.bg-text {
  position: absolute; font-family: 'Bebas Neue', sans-serif; font-size: 8rem; font-weight: 700;
  color: transparent; -webkit-text-stroke: 2px rgba(255,255,255,0.05);
  z-index: 0; user-select: none; bottom: 0; right: -1rem; line-height: 1;
}

.content { position: relative; z-index: 2; text-align: center; padding: 1.5rem 1.2rem 1rem; flex: 1; }

.icon { font-size: 3rem; margin-bottom: 0.8rem; filter: drop-shadow(0 0 15px #00ff87); animation: iconPulse 2s infinite; }
.main-title {
  font-family: 'Oswald', 'Bebas Neue', sans-serif; font-size: 2.5rem; font-weight: 700; color: #fff;
  line-height: 1; letter-spacing: 0.05em; margin-bottom: 1rem; transform: skewX(-5deg); font-style: italic;
  text-shadow: 0 0 20px rgba(0,255,135,0.8), 3px 3px 0 rgba(0,0,0,0.5); animation: titleGlow 3s infinite alternate;
}
.accent-bar {
  width: 100px; height: 5px; background: linear-gradient(90deg, #00ff87, #00d4ff, #ff00ff);
  margin: 0 auto 1rem; box-shadow: 0 0 15px rgba(0,255,135,0.8); animation: barPulse 2s infinite;
}
.subtitle-text { font-family: 'Oswald', sans-serif; font-size: 1rem; color: #e0e0e0; line-height: 1.6; text-shadow: 0 2px 8px rgba(0,0,0,0.8); }
.body-text { font-family: 'Oswald', sans-serif; font-size: 0.9rem; color: #c0c0c0; line-height: 1.6; text-shadow: 0 2px 8px rgba(0,0,0,0.8); margin-top: 0.8rem; }

@keyframes colorShift { 0% { opacity: 0.6; transform: scale(1); } 100% { opacity: 0.9; transform: scale(1.2); } }
@keyframes iconPulse { 0%, 100% { transform: scale(1); } 50% { transform: scale(1.15); } }
@keyframes titleGlow {
  0% { text-shadow: 0 0 20px rgba(0,255,135,0.8), 3px 3px 0 rgba(0,0,0,0.5); }
  100% { text-shadow: 0 0 25px rgba(255,0,255,0.8), 3px 3px 0 rgba(0,0,0,0.5); }
}
@keyframes barPulse { 0%,100% { box-shadow: 0 0 15px rgba(0,255,135,0.8); } 50% { box-shadow: 0 0 25px rgba(255,0,255,0.8); } }

.lightbox { position: fixed; inset: 0; background: rgba(0,0,0,0.92); z-index: 9999; display: flex; align-items: center; justify-content: center; touch-action: none; }
.lb-img { object-fit: contain; max-width: 95vw; max-height: 95vh; display: block; }
.lb-close { position: fixed; top: 1rem; right: 1rem; width: 36px; height: 36px; background: rgba(255,255,255,0.15); border: 1px solid rgba(255,255,255,0.3); color: #fff; border-radius: 50%; font-size: 1rem; cursor: pointer; display: flex; align-items: center; justify-content: center; z-index: 10000; }
.lb-close:hover { background: rgba(255,255,255,0.25); }
</style>
