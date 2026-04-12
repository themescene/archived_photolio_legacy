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
  <div class="card work-card" :class="[isLandscape ? 'landscape' : 'portrait', themeStore.isDark ? 'is-dark' : 'is-light']">
    <div class="image-section" @click="openLb(currentImage, props.images, props.currentImageIndex)">
      <img :src="currentImage" class="card-img" alt="" loading="lazy" />
      <slot name="image-overlay" />
      <div class="zoom-hint"><SvgIcon name="zoom" size="1.2em" /></div>
    </div>
    <div class="text-section">
      <div class="work-header">
        <div class="work-badge">
          <span class="badge-icon">{{ t('tpl_work_badge_icon') }}</span>
          <span class="badge-label">{{ t('tpl_work_badge_label') }}</span>
        </div>
        <span class="work-year">{{ year }}</span>
      </div>
      <div class="content">
        <h1 class="main-title">{{ h1 }}</h1>
        <div class="work-rule"></div>
        <p v-if="subtitle" class="subtitle-text">{{ subtitle }}</p>
        <p v-if="body" class="body-text">{{ body }}</p>
      </div>
      <div class="grid-deco">
        <span v-for="i in 6" :key="i" class="grid-cell"></span>
      </div>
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
  background: #fafafa;
  border-top: 4px solid #1e3a5f;
  display: flex;
  flex-direction: column;
  font-family: 'Inter', 'PingFang SC', system-ui, sans-serif;
}

.work-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 1.1rem 1.5rem 0.85rem;
  border-bottom: 1px solid #eaeaea;
}
.work-badge {
  display: flex;
  align-items: center;
  gap: 0.5rem;
}
.badge-icon {
  width: 22px; height: 22px;
  background: #1e3a5f;
  color: #fff;
  font-size: 0.72rem;
  font-weight: 800;
  display: flex;
  align-items: center;
  justify-content: center;
  letter-spacing: 0;
}
.badge-label {
  font-size: 0.6rem;
  font-weight: 700;
  letter-spacing: 0.2em;
  color: #1e3a5f;
}
.work-year {
  font-size: 1.8rem;
  font-weight: 800;
  color: rgba(0,0,0,0.06);
  letter-spacing: -0.04em;
  line-height: 1;
}

.content {
  flex: 1;
  padding: 1.25rem 1.5rem 1rem;
  display: flex;
  flex-direction: column;
}

.main-title {
  font-size: 1.35rem;
  font-weight: 700;
  color: #1a1a1a;
  line-height: 1.3;
  letter-spacing: -0.02em;
  margin-bottom: 0.9rem;
}

.work-rule {
  width: 36px;
  height: 3px;
  background: #1e3a5f;
  margin-bottom: 1rem;
}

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

/* Decorative grid dots at bottom */
.grid-deco {
  display: flex;
  gap: 5px;
  padding: 0.75rem 1.5rem;
  border-top: 1px solid #eaeaea;
}
.grid-cell {
  width: 10px; height: 10px;
  border: 1px solid #d8d8d8;
  border-radius: 2px;
}
.grid-cell:nth-child(1),
.grid-cell:nth-child(4) {
  background: #1e3a5f;
  border-color: #1e3a5f;
}
.grid-cell:nth-child(2) {
  background: #4a6fa5;
  border-color: #4a6fa5;
}

/* ====== Dark mode ====== */
.card.is-dark .text-section { background: #141a22; border-top-color: #2d5a8e; }
.card.is-dark .work-header { border-bottom-color: #2a2a2a; }
.card.is-dark .badge-icon { background: #2d5a8e; }
.card.is-dark .badge-label { color: #6a9fd8; }
.card.is-dark .work-year { color: rgba(255,255,255,0.06); }
.card.is-dark .main-title { color: #e0e0e0; }
.card.is-dark .subtitle-text { color: #b0b8c4; }
.card.is-dark .body-text { color: #8a94a0; }
.card.is-dark .work-rule { background: #2d5a8e; }
.card.is-dark .grid-deco { border-top-color: #2a2a2a; }
.card.is-dark .grid-cell { border-color: #3a3a3a; }
.card.is-dark .grid-cell:nth-child(1),
.card.is-dark .grid-cell:nth-child(4) { background: #2d5a8e; border-color: #2d5a8e; }
.card.is-dark .grid-cell:nth-child(2) { background: #3a6a9e; border-color: #3a6a9e; }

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
