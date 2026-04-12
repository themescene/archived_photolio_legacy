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
  <div class="card entertainment-card" :class="[isLandscape ? 'landscape' : 'portrait', themeStore.isDark ? 'is-dark' : 'is-light']">
    <div class="image-section" @click="openLb(currentImage, props.images, props.currentImageIndex)">
      <img :src="currentImage" class="card-img" alt="" loading="lazy" />
      <slot name="image-overlay" />
      <div class="zoom-hint"><SvgIcon name="zoom" size="1.2em" /></div>
    </div>
    <div class="text-section">
      <div class="content">
        <div class="ent-header">
          <span class="ent-label">{{ t('tpl_ent_label') }}</span>
          <span class="ent-year">{{ year }}</span>
        </div>
        <div class="gem-row">
          <span class="gem outline"></span>
          <span class="gem filled"></span>
          <span class="gem outline"></span>
        </div>
        <h1 class="main-title">{{ h1 }}</h1>
        <div class="divider-row">
          <span class="div-line"></span>
          <span class="div-gem">◆</span>
          <span class="div-line right"></span>
        </div>
        <p v-if="subtitle" class="subtitle-text">{{ subtitle }}</p>
        <p v-if="body" class="body-text">{{ body }}</p>
      </div>
      <div class="film-strip">
        <span v-for="i in 12" :key="i" class="film-cell"></span>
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
  background: #ffffff;
  border-left: 3px solid #c4973d;
  display: flex;
  flex-direction: column;
  font-family: 'Inter', 'PingFang SC', system-ui, sans-serif;
}

.content {
  flex: 1;
  padding: 1.75rem 1.5rem 1rem 1.75rem;
  display: flex;
  flex-direction: column;
}

.ent-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 1.2rem;
}
.ent-label {
  font-size: 0.6rem;
  font-weight: 700;
  letter-spacing: 0.25em;
  color: #c4973d;
  text-transform: uppercase;
}
.ent-year {
  font-size: 0.72rem;
  color: #c0b49a;
  letter-spacing: 0.06em;
}

.gem-row {
  display: flex;
  gap: 7px;
  align-items: center;
  margin-bottom: 1.1rem;
}
.gem {
  width: 9px;
  height: 9px;
  transform: rotate(45deg);
}
.gem.outline { border: 1.5px solid #d4c5a9; }
.gem.filled { background: #c4973d; border: 1.5px solid #c4973d; }

.main-title {
  font-size: 1.35rem;
  font-weight: 700;
  color: #1a1a1a;
  line-height: 1.3;
  letter-spacing: -0.01em;
  margin-bottom: 1.1rem;
  font-style: italic;
}

.divider-row {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  margin-bottom: 1rem;
}
.div-line {
  flex: 1;
  height: 1px;
  background: linear-gradient(to right, #e0cda8, transparent);
}
.div-line.right {
  background: linear-gradient(to left, #e0cda8, transparent);
}
.div-gem {
  font-size: 0.45rem;
  color: #c4973d;
  line-height: 1;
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

.film-strip {
  display: flex;
  gap: 3px;
  padding: 0.7rem 1.5rem 0.7rem 1.75rem;
  border-top: 1px solid #f5f0e8;
}
.film-cell {
  flex: 1;
  height: 7px;
  border-radius: 1px;
  background: #f0e8d8;
}
.film-cell:nth-child(2n) { background: #e8d5b0; }
.film-cell:nth-child(3n) { background: #f5f0e8; }

/* ====== Dark mode ====== */
.card.is-dark .text-section { background: #1a1610; border-left-color: #d4a84a; }
.card.is-dark .main-title { color: #e0e0e0; }
.card.is-dark .subtitle-text { color: #b0b8c4; }
.card.is-dark .body-text { color: #8a94a0; }
.card.is-dark .ent-year { color: #8a7e6a; }
.card.is-dark .gem.outline { border-color: #5a4e3a; }
.card.is-dark .div-line { background: linear-gradient(to right, #5a4e3a, transparent); }
.card.is-dark .div-line.right { background: linear-gradient(to left, #5a4e3a, transparent); }
.card.is-dark .film-strip { border-top-color: #2a2520; }
.card.is-dark .film-cell { background: #2a2520; }
.card.is-dark .film-cell:nth-child(2n) { background: #3a3020; }
.card.is-dark .film-cell:nth-child(3n) { background: #222; }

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
