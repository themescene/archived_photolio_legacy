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
</script>

<template>
  <div class="card valentine-card" :class="[isLandscape ? 'landscape' : 'portrait', themeStore.isDark ? 'is-dark' : 'is-light']">
    <!-- 图片区域：带爱心边框 -->
    <div class="image-section" @click="openLb(currentImage, props.images, props.currentImageIndex)">
      <img :src="currentImage" class="card-img" alt="" loading="lazy" />
      <slot name="image-overlay" />
      <!-- 浮动心形装饰 -->
      <div class="floating-hearts">
        <span class="heart h1">&#10084;</span>
        <span class="heart h2">&#10084;</span>
        <span class="heart h3">&#10084;</span>
      </div>
      <div class="zoom-hint"><SvgIcon name="zoom" size="1.2em" /></div>
    </div>

    <!-- 文字区域：粉色浪漫风 -->
    <div class="text-section">
      <div class="content">
        <div class="love-icon">&#128140;</div>
        <h1 class="main-title">{{ h1 }}</h1>
        <div class="heart-divider">
          <span class="line"></span>
          <span class="heart-center">&#10084;</span>
          <span class="line"></span>
        </div>
        <p v-if="subtitle" class="subtitle-text">{{ subtitle }}</p>
        <p v-if="body" class="body-text">{{ body }}</p>
      </div>
      <div class="card-footer">
        <span class="brand">{{ t('tpl_valentine_brand') }}</span>
      </div>
      <slot name="controls" />
    </div>
  </div>

  <!-- 灯箱 -->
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
/* ── 布局 ─────────────────────────────── */
.card {
  width: 100%;
  background: #fff0f3;
  font-family: 'Georgia', 'Noto Serif SC', serif;
}
.portrait { display: flex; flex-direction: column; min-height: 100vh; }
.portrait .image-section { width: 100%; aspect-ratio: 4 / 3; flex-shrink: 0; }
.portrait .text-section { width: 100%; flex: 1; }
.landscape { display: flex; flex-direction: row; height: 100%; }
.landscape .image-section { flex: 0 0 58%; height: 100%; }
.landscape .text-section { flex: 1; height: 100%; overflow-y: auto; padding-bottom: 80px; }

/* ── 图片区 ───────────────────────────── */
.image-section {
  position: relative;
  overflow: hidden;
  cursor: pointer;
}
.card-img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}

/* 浮动心形 */
.floating-hearts {
  position: absolute;
  inset: 0;
  pointer-events: none;
  overflow: hidden;
}
.heart {
  position: absolute;
  color: rgba(236, 72, 153, 0.5);
  animation: floatUp 4s ease-in-out infinite;
}
.h1 { font-size: 1.2rem; bottom: 10%; left: 15%; animation-delay: 0s; }
.h2 { font-size: 0.9rem; bottom: 5%; right: 20%; animation-delay: 1.5s; }
.h3 { font-size: 1.5rem; bottom: 8%; left: 55%; animation-delay: 3s; }

@keyframes floatUp {
  0% { transform: translateY(0) scale(1); opacity: 0.6; }
  50% { transform: translateY(-30px) scale(1.1); opacity: 0.9; }
  100% { transform: translateY(-60px) scale(0.8); opacity: 0; }
}

.zoom-hint {
  position: absolute;
  bottom: 0.5rem; right: 0.5rem;
  background: rgba(0,0,0,0.35); color: #fff; border-radius: 50%;
  width: 28px; height: 28px; display: flex; align-items: center; justify-content: center;
  font-size: 0.75rem; opacity: 0.6; transition: opacity 0.2s; z-index: 5;
}
.image-section:hover .zoom-hint { opacity: 1; }

/* ── 文字区 ───────────────────────────── */
.text-section {
  position: relative;
  background: linear-gradient(160deg, #fff0f3 0%, #fce7f3 50%, #fbcfe8 100%);
  display: flex;
  flex-direction: column;
}

.content {
  position: relative;
  z-index: 2;
  text-align: center;
  padding: 1.8rem 1.4rem 1rem;
  flex: 1;
}

.love-icon {
  font-size: 2.5rem;
  margin-bottom: 0.8rem;
  animation: pulse-heart 2s ease-in-out infinite;
}

@keyframes pulse-heart {
  0%, 100% { transform: scale(1); }
  50% { transform: scale(1.1); }
}

.main-title {
  font-size: 1.4rem;
  font-weight: 700;
  color: #be185d;
  margin: 0 0 0.8rem;
  line-height: 1.5;
  letter-spacing: 0.04em;
}

/* 心��分割线 */
.heart-divider {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 0.6rem;
  margin: 0.8rem 0 1rem;
}
.heart-divider .line {
  width: 36px;
  height: 1px;
  background: linear-gradient(to right, transparent, #ec4899, transparent);
}
.heart-center {
  color: #ec4899;
  font-size: 0.8rem;
}

.subtitle-text {
  font-size: 1rem;
  color: #9d174d;
  line-height: 1.8;
  letter-spacing: 0.03em;
  padding: 0 0.5rem;
}

.body-text {
  font-size: 0.9rem;
  color: #be5a83;
  line-height: 1.9;
  letter-spacing: 0.02em;
  padding: 0 0.5rem;
  margin-top: 0.6rem;
}

.card-footer {
  padding: 0.6rem 1rem 1rem;
  text-align: center;
}
.brand {
  font-size: 0.72rem;
  color: #d97ba8;
  letter-spacing: 0.06em;
}

/* ── Dark mode ────────────────────────── */
.card.is-dark { background: #1f0a14; }
.card.is-dark .text-section { background: linear-gradient(160deg, #1f0a14 0%, #2d1020 100%); }
.card.is-dark .main-title { color: #f472b6; }
.card.is-dark .subtitle-text { color: #ec98c0; }
.card.is-dark .body-text { color: #b0708a; }
.card.is-dark .heart-divider .line { background: linear-gradient(to right, transparent, #a8457a, transparent); }
.card.is-dark .heart-center { color: #d46a9f; }
.card.is-dark .brand { color: #7a4060; }

/* ── Lightbox ─────────────────────────── */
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
