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
  <div class="card forum-card" :class="[isLandscape ? 'landscape' : 'portrait', themeStore.isDark ? 'is-dark' : 'is-light']">
    <div class="image-section" @click="openLb(currentImage, props.images, props.currentImageIndex)">
      <img :src="currentImage" class="card-img" alt="" loading="lazy" />
      <slot name="image-overlay" />
      <div class="zoom-hint"><SvgIcon name="zoom" size="1.2em" /></div>
    </div>

    <div class="text-section">
      <div class="content">
        <div class="topic-bar">
          <span class="topic-tag">{{ t('tpl_pixel_tag') }}</span>
          <span class="topic-sep">·</span>
          <span class="topic-year">{{ year }}</span>
        </div>
        <h1 class="main-title">{{ h1 }}</h1>
        <div class="divider"></div>
        <p v-if="subtitle" class="subtitle-text">{{ subtitle }}</p>
        <p v-if="body" class="body-text">{{ body }}</p>
      </div>
      <div class="card-footer">
        <span class="brand">{{ t('tpl_pixel_brand') }}</span>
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
/* ── 布局骨架 ─────────────────────────────────── */
.card {
  width: 100%;
  background: #f2f3f5;
  font-family: 'Inter', 'PingFang SC', 'Hiragino Sans GB', system-ui, sans-serif;
}
.portrait  { display: flex; flex-direction: column; min-height: 100vh; }
.portrait .image-section { width: 100%; aspect-ratio: 4 / 3; flex-shrink: 0; }
.portrait .text-section  { width: 100%; flex: 1; }
.landscape { display: flex; flex-direction: row; height: 100%; }
.landscape .image-section { flex: 0 0 58%; height: 100%; }
.landscape .text-section  { flex: 1; height: 100%; overflow-y: auto; padding-bottom: 80px; }

/* ── 图片区 ───────────────────────────────────── */
.image-section { position: relative; overflow: hidden; cursor: pointer; }
.card-img { width: 100%; height: 100%; object-fit: cover; display: block; }
.zoom-hint {
  position: absolute; bottom: 0.5rem; right: 0.5rem;
  background: rgba(0,0,0,0.35); color: #fff; border-radius: 50%;
  width: 28px; height: 28px; display: flex; align-items: center; justify-content: center;
  font-size: 0.75rem; opacity: 0.6; transition: opacity 0.2s;
}
.image-section:hover .zoom-hint { opacity: 1; }

/* ── 文字区 ───────────────────────────────────── */
.text-section {
  background: #ffffff;
  border-left: 4px solid #4361ee;
  display: flex;
  flex-direction: column;
}

.content {
  flex: 1;
  padding: 1.75rem 1.5rem 1rem;
  display: flex;
  flex-direction: column;
  gap: 0;
}

/* 话题栏 */
.topic-bar {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  margin-bottom: 1rem;
}
.topic-tag {
  font-size: 0.72rem;
  font-weight: 600;
  letter-spacing: 0.04em;
  color: #4361ee;
  background: #eef0fd;
  padding: 0.2rem 0.55rem;
  border-radius: 4px;
  text-transform: uppercase;
}
.topic-sep { color: #d1d5db; font-size: 0.8rem; }
.topic-year { color: #9ca3af; font-size: 0.8rem; }

/* 标题 */
.main-title {
  margin: 0 0 0.75rem;
  font-size: 1.3rem;
  font-weight: 700;
  color: #1d2129;
  line-height: 1.4;
  letter-spacing: -0.01em;
}

/* 分割线 */
.divider {
  height: 1px;
  background: #e8eaed;
  margin-bottom: 0.9rem;
}

/* 副标题 */
.subtitle-text {
  margin: 0 0 0.6rem;
  font-size: 1rem;
  font-weight: 400;
  color: #374151;
  line-height: 1.7;
}

/* 正文 */
.body-text {
  margin: 0;
  font-size: 0.9rem;
  color: #6b7280;
  line-height: 1.8;
}

/* ── 底部品牌栏 ───────────────────────────────── */
.card-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0.75rem 1.5rem;
  border-top: 1px solid #e8eaed;
  background: #fafafa;
}
.brand {
  font-size: 0.78rem;
  color: #9ca3af;
  letter-spacing: 0.04em;
}

/* ── Dark mode ────────────────────────────────── */
.card.is-dark { background: #141618; }
.card.is-dark .text-section { background: #1a1c20; border-left-color: #5a75f0; }
.card.is-dark .topic-tag { background: #1e2340; color: #7b8ff0; }
.card.is-dark .topic-sep { color: #444; }
.card.is-dark .topic-year { color: #666; }
.card.is-dark .main-title { color: #e0e0e0; }
.card.is-dark .divider { background: #2a2c30; }
.card.is-dark .subtitle-text { color: #b0b8c4; }
.card.is-dark .body-text { color: #8a94a0; }
.card.is-dark .card-footer { background: #141618; border-top-color: #2a2c30; }
.card.is-dark .brand { color: #555; }

/* ── Lightbox ─────────────────────────────────── */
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
