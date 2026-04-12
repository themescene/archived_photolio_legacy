<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted } from 'vue'
import { useLightbox } from '@/composables/useLightbox'
import { useThemeStore } from '@/stores/theme'
import { useLangStore } from '@/stores/lang'

const themeStore = useThemeStore()
const langStore = useLangStore()
const t = (key: Parameters<typeof langStore.t>[0]) => langStore.t(key)

interface Props {
  h1: string
  h2?: string
  body?: string
  images?: string[]
  currentImageIndex?: number
  h3?: string
  imageUrl?: string
}

const props = defineProps<Props>()

const currentImage = computed<string>(() => {
  if (props.images?.length) {
    const idx = props.currentImageIndex ?? 0
    return props.images[idx] ?? props.images[0] ?? ''
  }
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
  <div class="card food-card" :class="[isLandscape ? 'landscape' : 'portrait', themeStore.isDark ? 'is-dark' : 'is-light']">
    <!-- 图片区域 -->
    <div class="image-section" @click="openLb(currentImage, props.images, props.currentImageIndex)">
      <img :src="currentImage" class="card-img" alt="" loading="lazy" />
      <slot name="image-overlay" />
      <div class="zoom-hint"><SvgIcon name="zoom" size="1.2em" /></div>
    </div>

    <!-- 文字区域 -->
    <div class="text-section">
      <div class="paper-texture"></div>
      <div class="content">
        <div class="icon">🍜</div>
        <h1 class="main-title">{{ h1 }}</h1>
        <div class="divider-line"></div>
        <p v-if="subtitle" class="subtitle-text">{{ subtitle }}</p>
        <p v-if="body" class="body-text">{{ body }}</p>
      </div>
      <div class="seal">{{ t('tpl_food_seal') }}</div>
      <slot name="controls" />
    </div>
  </div>

  <!-- 灯箱 -->
  <Teleport to="body">
    <div v-if="lbOpen" class="lightbox"
      @click="closeLb()"
      @wheel.prevent="lbWheel"
      @touchstart="lbTouchStart"
      @touchmove="lbTouchMove"
      @touchend="lbTouchEnd">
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
/* ====== 公共布局 ====== */
.card {
  width: 100%;
  background: #f5f1e8;
  position: relative;
}

/* 竖屏：上下堆叠 */
.portrait {
  display: flex;
  flex-direction: column;
  min-height: 100vh;
}
.portrait .image-section {
  width: 100%;
  aspect-ratio: 4 / 3;
  flex-shrink: 0;
}
.portrait .text-section {
  width: 100%;
  flex: 1;
}

/* 横屏：左右分屏 */
.landscape {
  display: flex;
  flex-direction: row;
  height: 100%;
}
.landscape .image-section {
  flex: 0 0 58%;
  height: 100%;
}
.landscape .text-section {
  flex: 1;
  height: 100%;
  overflow-y: auto;
}

/* ====== 图片区域 ====== */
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
.zoom-hint {
  position: absolute;
  bottom: 0.5rem;
  right: 0.5rem;
  background: rgba(0, 0, 0, 0.45);
  color: #fff;
  border-radius: 50%;
  width: 28px;
  height: 28px;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 0.75rem;
  opacity: 0.7;
  transition: opacity 0.2s;
}
.image-section:hover .zoom-hint { opacity: 1; }

/* ====== 文字区域 ====== */
.text-section {
  position: relative;
  background: linear-gradient(135deg, #fff8f0 0%, #f5f1e8 100%);
  display: flex;
  flex-direction: column;
}

.paper-texture {
  position: absolute;
  inset: 0;
  background-image: repeating-linear-gradient(
    0deg, transparent, transparent 2px,
    rgba(139, 69, 19, 0.03) 2px, rgba(139, 69, 19, 0.03) 4px
  );
  opacity: 0.5;
  pointer-events: none;
}

.content {
  position: relative;
  z-index: 2;
  text-align: center;
  padding: 1.5rem 1.2rem 1rem;
  flex: 1;
}

.icon {
  font-size: 2.5rem;
  margin-bottom: 0.8rem;
  animation: gentleBounce 3s infinite;
}

.main-title {
  font-family: 'Ma Shan Zheng', 'Zhi Mang Xing', cursive, serif;
  font-size: 1.5rem;
  font-weight: 400;
  color: #8b4513;
  margin-bottom: 1rem;
  line-height: 1.4;
  letter-spacing: 0.08em;
}

.divider-line {
  width: 50px;
  height: 2px;
  background: linear-gradient(to right, transparent, #d4a574, transparent);
  margin: 0.8rem auto;
}

.subtitle-text {
  font-family: 'Ma Shan Zheng', serif;
  font-size: 1rem;
  color: #a0826d;
  line-height: 1.8;
  letter-spacing: 0.06em;
  padding: 0 0.5rem;
}

.body-text {
  font-family: 'Ma Shan Zheng', serif;
  font-size: 0.92rem;
  color: #b8997f;
  line-height: 1.8;
  letter-spacing: 0.04em;
  padding: 0 0.5rem;
  margin-top: 0.8rem;
}

.seal {
  position: relative;
  z-index: 2;
  align-self: flex-end;
  margin: 0.5rem 1rem 1rem;
  width: 40px;
  height: 40px;
  background: #c13939;
  color: #fff8f0;
  font-family: 'Ma Shan Zheng', serif;
  font-size: 1.4rem;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 4px;
  box-shadow: 0 4px 12px rgba(193, 57, 57, 0.3);
}

@keyframes gentleBounce {
  0%, 100% { transform: translateY(0); }
  50% { transform: translateY(-6px); }
}

/* ====== Dark mode ====== */
.card.is-dark { background: #1a1410; }
.card.is-dark .text-section { background: linear-gradient(135deg, #1e1814 0%, #1a1410 100%); }
.card.is-dark .paper-texture { opacity: 0.15; }
.card.is-dark .main-title { color: #d4a574; }
.card.is-dark .subtitle-text { color: #b8997f; }
.card.is-dark .body-text { color: #9a8272; }
.card.is-dark .divider-line { background: linear-gradient(to right, transparent, #8b6b4a, transparent); }

/* ====== 灯箱 ====== */
.lightbox {
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, 0.92);
  z-index: 9999;
  display: flex;
  align-items: center;
  justify-content: center;
  touch-action: none;
}
.lb-img {
  object-fit: contain;
  max-width: 95vw;
  max-height: 95vh;
  display: block;
}
.lb-close {
  position: fixed;
  top: 1rem;
  right: 1rem;
  width: 36px;
  height: 36px;
  background: rgba(255, 255, 255, 0.15);
  border: 1px solid rgba(255, 255, 255, 0.3);
  color: #fff;
  border-radius: 50%;
  font-size: 1rem;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 10000;
}
.lb-close:hover { background: rgba(255, 255, 255, 0.25); }
.lb-nav { position: fixed; top: 50%; transform: translateY(-50%); width: 44px; height: 44px; background: rgba(0,0,0,0.5); border: 1px solid rgba(255,255,255,0.2); color: #fff; border-radius: 50%; cursor: pointer; display: flex; align-items: center; justify-content: center; z-index: 10000; transition: background 0.2s; }
.lb-nav:hover { background: rgba(0,0,0,0.75); }
.lb-prev { left: 0.75rem; }
.lb-next { right: 0.75rem; }
.lb-counter { position: fixed; bottom: 1.5rem; left: 50%; transform: translateX(-50%); background: rgba(0,0,0,0.6); color: #fff; font-size: 0.85rem; padding: 0.3rem 0.8rem; border-radius: 1rem; z-index: 10000; letter-spacing: 0.05em; }
</style>
