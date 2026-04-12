<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted } from 'vue'
import { useLightbox } from '@/composables/useLightbox'
import { useThemeStore } from '@/stores/theme'
import { useLangStore } from '@/stores/lang'

const themeStore = useThemeStore()
const langStore = useLangStore()
const t = (key: Parameters<typeof langStore.t>[0]) => langStore.t(key)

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
const { isOpen: lbOpen, imgSrc: lbSrc, imgStyle: lbStyle, hasMultiple: lbMulti, counterText: lbCounter, open: openLb, close: closeLb, prev: lbPrev, next: lbNext, onWheel: lbWheel, onTouchStart: lbTouchStart, onTouchMove: lbTouchMove, onTouchEnd: lbTouchEnd, onDblClick: lbDblClick } = useLightbox()
const year = new Date().getFullYear()
</script>

<template>
  <div class="card hobby-card" :class="[isLandscape ? 'landscape' : 'portrait', themeStore.isDark ? 'is-dark' : 'is-light']">
    <div class="image-section" @click="openLb(currentImage, props.images, props.currentImageIndex)">
      <img :src="currentImage" class="card-img" alt="" loading="lazy" />
      <slot name="image-overlay" />
      <div class="zoom-hint"><SvgIcon name="zoom" size="1.2em" /></div>
    </div>
    <div class="text-section">
      <div class="corner-mark"></div>
      <div class="content">
        <div class="hobby-header">
          <span class="hobby-icon">◎</span>
          <span class="hobby-label">{{ t('tpl_hobby_label') }}</span>
          <span class="hobby-sep"> · </span>
          <span class="hobby-year">{{ year }}</span>
        </div>
        <h1 class="main-title">{{ h1 }}</h1>
        <div class="dot-divider">
          <span class="dot sm"></span>
          <span class="dot lg"></span>
          <span class="dot sm"></span>
        </div>
        <p v-if="subtitle" class="subtitle-text">{{ subtitle }}</p>
        <p v-if="body" class="body-text">{{ body }}</p>
      </div>
      <div class="hobby-footer"></div>
      <slot name="controls" />
    </div>
  </div>

  <Teleport to="body">
    <div v-if="lbOpen" class="lightbox" @click="closeLb()" @wheel.prevent="lbWheel"
      @touchstart="lbTouchStart" @touchmove="lbTouchMove" @touchend="lbTouchEnd">
      <img :src="lbSrc" class="lb-img" :style="lbStyle" @click.stop @touchend.stop @dblclick="lbDblClick" />
      <button class="lb-close" @click.stop="closeLb()"><SvgIcon name="close" size="1.2em" /></button>
      <template v-if="lbMulti">
        <button class="lb-nav lb-prev" @click.stop="lbPrev"><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="15 18 9 12 15 6"/></svg></button>
        <button class="lb-nav lb-next" @click.stop="lbNext"><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="9 6 15 12 9 18"/></svg></button>
        <div class="lb-counter">{{ lbCounter }}</div>
      </template>
    </div>
  </Teleport>
</template>

<style scoped>
.card { width: 100%; }
.portrait { display: flex; flex-direction: column; min-height: 100vh; }
.portrait .image-section { width: 100%; aspect-ratio: 4 / 3; flex-shrink: 0; }
.portrait .text-section { width: 100%; flex: 1; }
.landscape { display: flex; flex-direction: row; height: 100%; }
.landscape .image-section { flex: 0 0 58%; height: 100%; }
.landscape .text-section { flex: 1; height: 100%; overflow-y: auto; }

.image-section { position: relative; overflow: hidden; cursor: pointer; }
.card-img { width: 100%; height: 100%; object-fit: cover; display: block; }
.zoom-hint {
  position: absolute; bottom: 0.5rem; right: 0.5rem;
  background: rgba(0,0,0,0.35); color: #fff; border-radius: 50%;
  width: 28px; height: 28px; display: flex; align-items: center; justify-content: center;
  font-size: 0.75rem; opacity: 0.6; transition: opacity 0.2s;
}
.image-section:hover .zoom-hint { opacity: 1; }

.text-section {
  position: relative;
  background: #fdfcf9;
  border-top: 3px solid #c48f85;
  display: flex;
  flex-direction: column;
  font-family: 'Inter', 'PingFang SC', system-ui, sans-serif;
}

/* Top-right L-bracket ornament */
.corner-mark {
  position: absolute;
  top: 10px; right: 10px;
  width: 18px; height: 18px;
  border-top: 2px solid #e2c0bc;
  border-right: 2px solid #e2c0bc;
  pointer-events: none;
}

.content {
  flex: 1;
  padding: 1.6rem 1.5rem 1rem;
  display: flex;
  flex-direction: column;
}

.hobby-header {
  display: flex;
  align-items: center;
  gap: 0.3rem;
  margin-bottom: 1.1rem;
}
.hobby-icon {
  font-size: 0.85rem;
  color: #c48f85;
  line-height: 1;
}
.hobby-label {
  font-size: 0.6rem;
  font-weight: 700;
  letter-spacing: 0.22em;
  color: #c48f85;
}
.hobby-sep { color: #d4b8b4; font-size: 0.7rem; }
.hobby-year { font-size: 0.72rem; color: #c0aeaa; }

.main-title {
  font-size: 1.35rem;
  font-weight: 700;
  color: #2a2a2a;
  line-height: 1.35;
  letter-spacing: -0.01em;
  margin-bottom: 1rem;
}

.dot-divider {
  display: flex;
  gap: 5px;
  align-items: center;
  margin-bottom: 1rem;
}
.dot {
  border-radius: 50%;
  background: #e2c0bc;
}
.dot.sm { width: 5px; height: 5px; }
.dot.lg { width: 7px; height: 7px; background: #c48f85; }

.subtitle-text {
  font-size: 0.97rem;
  color: #374151;
  line-height: 1.75;
  margin-bottom: 0.4rem;
}
.body-text {
  font-size: 0.88rem;
  color: #6b7280;
  line-height: 1.8;
}

.hobby-footer {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  padding: 0.65rem 1.5rem;
  border-top: 1px solid #f0e8e6;
}

/* ====== Dark mode ====== */
.card.is-dark .text-section { background: #1a1614; border-top-color: #d4a097; }
.card.is-dark .corner-mark { border-color: #5a4a45; }
.card.is-dark .main-title { color: #e0e0e0; }
.card.is-dark .subtitle-text { color: #b0b8c4; }
.card.is-dark .body-text { color: #8a94a0; }
.card.is-dark .hobby-sep { color: #5a4a45; }
.card.is-dark .hobby-year { color: #7a6e6a; }
.card.is-dark .dot { background: #5a4a45; }
.card.is-dark .dot.lg { background: #c48f85; }
.card.is-dark .hobby-footer { border-top-color: #2a2420; }

.lightbox { position: fixed; inset: 0; background: rgba(0,0,0,0.92); z-index: 9999; display: flex; align-items: center; justify-content: center; touch-action: none; }
.lb-img { object-fit: contain; max-width: 95vw; max-height: 95vh; display: block; }
.lb-close { position: fixed; top: 1rem; right: 1rem; width: 36px; height: 36px; background: rgba(255,255,255,0.15); border: 1px solid rgba(255,255,255,0.3); color: #fff; border-radius: 50%; font-size: 1rem; cursor: pointer; display: flex; align-items: center; justify-content: center; z-index: 10000; }
.lb-close:hover { background: rgba(255,255,255,0.25); }
.lb-nav { position: fixed; top: 50%; transform: translateY(-50%); width: 44px; height: 44px; background: rgba(0,0,0,0.5); border: 1px solid rgba(255,255,255,0.2); color: #fff; border-radius: 50%; cursor: pointer; display: flex; align-items: center; justify-content: center; z-index: 10000; transition: background 0.2s; }
.lb-nav:hover { background: rgba(0,0,0,0.75); }
.lb-prev { left: 0.75rem; }
.lb-next { right: 0.75rem; }
.lb-counter { position: fixed; bottom: 1.5rem; left: 50%; transform: translateX(-50%); background: rgba(0,0,0,0.6); color: #fff; font-size: 0.85rem; padding: 0.3rem 0.8rem; border-radius: 1rem; z-index: 10000; letter-spacing: 0.05em; }
</style>
