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
  <div class="card travel-card" :class="[isLandscape ? 'landscape' : 'portrait', themeStore.isDark ? 'is-dark' : 'is-light']">
    <!-- 图片区域：大画幅风景 + 胶片边框 -->
    <div class="image-section" @click="openLb(currentImage, props.images, props.currentImageIndex)">
      <img :src="currentImage" class="card-img" alt="" loading="lazy" />
      <slot name="image-overlay" />
      <!-- 胶片穿孔装饰 -->
      <div class="film-strip film-strip--top">
        <span v-for="i in 8" :key="i" class="perforation"></span>
      </div>
      <div class="film-strip film-strip--bottom">
        <span v-for="i in 8" :key="i" class="perforation"></span>
      </div>
      <!-- 位置标签 -->
      <div class="location-badge">
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/></svg>
        <span>{{ t('tpl_travel_location') }}</span>
      </div>
      <div class="zoom-hint"><SvgIcon name="zoom" size="1.2em" /></div>
    </div>

    <!-- 文字区域：Vlog日记风 -->
    <div class="text-section">
      <div class="content">
        <div class="vlog-header">
          <span class="vlog-tag">VLOG</span>
          <span class="vlog-date">{{ new Date().toLocaleDateString('zh-CN', { month: 'short', day: 'numeric' }) }}</span>
        </div>
        <h1 class="main-title">{{ h1 }}</h1>
        <div class="route-line">
          <span class="dot dot-start"></span>
          <span class="line"></span>
          <span class="dot dot-end"></span>
        </div>
        <p v-if="subtitle" class="subtitle-text">{{ subtitle }}</p>
        <p v-if="body" class="body-text">{{ body }}</p>
      </div>
      <div class="card-footer">
        <span class="brand">{{ t('tpl_travel_brand') }}</span>
        <span class="stamp">&#9992;</span>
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
  background: #f8fafb;
  font-family: 'Inter', 'PingFang SC', system-ui, sans-serif;
}
.portrait { display: flex; flex-direction: column; min-height: 100vh; }
.portrait .image-section { width: 100%; aspect-ratio: 16 / 10; flex-shrink: 0; }
.portrait .text-section { width: 100%; flex: 1; }
.landscape { display: flex; flex-direction: row; height: 100%; }
.landscape .image-section { flex: 0 0 60%; height: 100%; }
.landscape .text-section { flex: 1; height: 100%; overflow-y: auto; padding-bottom: 80px; }
.landscape .content { flex: 0 0 auto; }

/* ── 图片区 ───────────────────────────── */
.image-section {
  position: relative;
  overflow: hidden;
  cursor: pointer;
  background: #111;
}
.card-img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}

/* 胶片穿孔 */
.film-strip {
  position: absolute;
  left: 0; right: 0;
  height: 14px;
  display: flex;
  justify-content: space-around;
  align-items: center;
  background: rgba(0,0,0,0.7);
  pointer-events: none;
  z-index: 3;
}
.film-strip--top { top: 0; }
.film-strip--bottom { bottom: 0; }
.perforation {
  width: 8px;
  height: 5px;
  background: #222;
  border-radius: 1px;
  border: 1px solid #444;
}

/* 位置徽章 */
.location-badge {
  position: absolute;
  bottom: 1.5rem;
  left: 1rem;
  display: flex;
  align-items: center;
  gap: 0.35rem;
  background: rgba(0,0,0,0.55);
  backdrop-filter: blur(6px);
  color: #fff;
  font-size: 0.75rem;
  padding: 0.3rem 0.65rem;
  border-radius: 20px;
  z-index: 5;
}

.zoom-hint {
  position: absolute;
  bottom: 1.5rem; right: 0.75rem;
  background: rgba(0,0,0,0.4); color: #fff; border-radius: 50%;
  width: 28px; height: 28px; display: flex; align-items: center; justify-content: center;
  font-size: 0.75rem; opacity: 0.6; transition: opacity 0.2s; z-index: 5;
}
.image-section:hover .zoom-hint { opacity: 1; }

/* ── 文字区 ───────────────────────────── */
.text-section {
  position: relative;
  background: linear-gradient(180deg, #ffffff 0%, #f0f7f4 100%);
  display: flex;
  flex-direction: column;
  border-left: 4px solid #10b981;
}

.content {
  position: relative;
  z-index: 2;
  padding: 1.6rem 1.4rem 1rem;
  flex: 1;
}

/* Vlog 头部 */
.vlog-header {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  margin-bottom: 1rem;
}
.vlog-tag {
  font-size: 0.68rem;
  font-weight: 800;
  letter-spacing: 0.12em;
  color: #fff;
  background: linear-gradient(135deg, #10b981, #059669);
  padding: 0.2rem 0.6rem;
  border-radius: 4px;
}
.vlog-date {
  font-size: 0.8rem;
  color: #6b7280;
  font-weight: 500;
}

.main-title {
  font-size: 1.35rem;
  font-weight: 800;
  color: #1a1a1a;
  margin: 0 0 0.6rem;
  line-height: 1.4;
  letter-spacing: -0.01em;
}

/* 路线分割 */
.route-line {
  display: flex;
  align-items: center;
  gap: 0;
  margin: 0.8rem 0 1rem;
  padding: 0 0.5rem;
}
.dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  flex-shrink: 0;
}
.dot-start { background: #10b981; }
.dot-end { background: #f59e0b; }
.route-line .line {
  flex: 1;
  height: 2px;
  background: repeating-linear-gradient(90deg, #d1d5db 0, #d1d5db 6px, transparent 6px, transparent 10px);
}

.subtitle-text {
  font-size: 1rem;
  color: #374151;
  line-height: 1.8;
  padding: 0 0.2rem;
}

.body-text {
  font-size: 0.9rem;
  color: #6b7280;
  line-height: 1.9;
  padding: 0 0.2rem;
  margin-top: 0.5rem;
}

.card-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0.6rem 1.4rem 1rem;
}
.brand {
  font-size: 0.75rem;
  color: #9ca3af;
  letter-spacing: 0.04em;
}
.stamp {
  font-size: 1.4rem;
  opacity: 0.3;
}

/* ── Dark mode ────────────────────────── */
.card.is-dark { background: #111714; }
.card.is-dark .text-section { background: linear-gradient(180deg, #161d1a 0%, #111714 100%); border-left-color: #059669; }
.card.is-dark .main-title { color: #e0e8e4; }
.card.is-dark .subtitle-text { color: #a8b8b0; }
.card.is-dark .body-text { color: #7a8a82; }
.card.is-dark .vlog-date { color: #6b7a72; }
.card.is-dark .route-line .line { background: repeating-linear-gradient(90deg, #3a4a42 0, #3a4a42 6px, transparent 6px, transparent 10px); }
.card.is-dark .card-footer { border-top-color: #2a3a32; }
.card.is-dark .brand { color: #556; }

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
