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
  <div class="card work-card" :class="isLandscape ? 'landscape' : 'portrait'">
    <div class="image-section" @click="openLb(currentImage)">
      <img :src="currentImage" class="card-img" alt="" loading="lazy" />
      <slot name="image-overlay" />
      <div class="zoom-hint">🔍</div>
    </div>
    <div class="text-section">
      <div class="magazine-elements">
        <div class="barcode"></div>
        <div class="date-stamp">{{ new Date().getFullYear() }}</div>
      </div>
      <div class="content">
        <div class="label-tag">WORK REPORT</div>
        <h1 class="main-title">{{ h1 }}</h1>
        <div class="red-line"></div>
        <p v-if="subtitle" class="subtitle-text">{{ subtitle }}</p>
        <p v-if="body" class="body-text">{{ body }}</p>
      </div>
      <div class="issue-number">#ISSUE 001</div>
      <slot name="controls" />
    </div>
  </div>

  <Teleport to="body">
    <div v-if="lbOpen" class="lightbox" @click="closeLb()" @wheel.prevent="lbWheel"
      @touchstart="lbTouchStart" @touchmove.prevent="lbTouchMove" @touchend="lbTouchEnd">
      <img :src="lbSrc" class="lb-img" :style="lbStyle" @click.stop @touchend.stop @dblclick="lbDblClick" />
      <button class="lb-close" @click.stop="closeLb()">✕</button>
    </div>
  </Teleport>
</template>

<style scoped>
.card { width: 100%; background: #000; }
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
  background: rgba(0,0,0,0.55); color: #fff; border-radius: 50%;
  width: 28px; height: 28px; display: flex; align-items: center; justify-content: center;
  font-size: 0.75rem; opacity: 0.7; transition: opacity 0.2s;
}
.image-section:hover .zoom-hint { opacity: 1; }

.text-section {
  position: relative;
  background: linear-gradient(135deg, #0a0a0a 0%, #1a1a1a 100%);
  display: flex;
  flex-direction: column;
  padding: 0 0 0.5rem;
}

.magazine-elements { position: relative; z-index: 1; }
.barcode {
  position: absolute; top: 1rem; right: 1rem;
  width: 80px; height: 40px;
  background: linear-gradient(90deg,
    #fff 0%,#fff 8%,transparent 8%,transparent 12%,
    #fff 12%,#fff 15%,transparent 15%,transparent 18%,
    #fff 18%,#fff 22%,transparent 22%,transparent 28%,
    #fff 28%,#fff 30%,transparent 30%,transparent 35%,
    #fff 35%,#fff 40%,transparent 40%,transparent 45%,
    #fff 45%,#fff 48%,transparent 48%,transparent 52%,
    #fff 52%,#fff 58%,transparent 58%,transparent 62%,
    #fff 62%,#fff 65%,transparent 65%,transparent 70%,
    #fff 70%,#fff 75%,transparent 75%,transparent 80%,
    #fff 80%,#fff 100%);
  opacity: 0.6;
}
.date-stamp {
  font-family: 'Roboto Condensed', sans-serif; font-size: 2.5rem; font-weight: 900;
  color: #ff0033; opacity: 0.85; padding: 1rem 1rem 0;
  text-shadow: 2px 2px 0 #000;
}

.content { position: relative; z-index: 2; padding: 0.5rem 1.2rem 1rem; flex: 1; border-top: 3px solid #ff0033; }
.label-tag {
  font-family: 'Roboto Condensed', sans-serif; font-size: 0.7rem; font-weight: 700;
  color: #ff0033; letter-spacing: 0.2em; margin-bottom: 0.6rem; text-transform: uppercase;
}
.main-title {
  font-family: 'Anton', 'Bebas Neue', impact, sans-serif;
  font-size: 2.5rem; font-weight: 400; color: #fff;
  line-height: 0.95; letter-spacing: 0.05em; text-transform: uppercase;
  margin-bottom: 0.8rem; text-shadow: 3px 3px 0 rgba(255,0,51,0.3);
}
.red-line { width: 70px; height: 5px; background: #ff0033; margin: 0.8rem 0; box-shadow: 0 0 10px rgba(255,0,51,0.5); }
.subtitle-text { font-family: 'Roboto Condensed', sans-serif; font-size: 1rem; color: #e0e0e0; line-height: 1.6; margin-bottom: 0.8rem; }
.body-text { font-family: 'Roboto Condensed', sans-serif; font-size: 0.9rem; color: #aaa; line-height: 1.6; }
.icon { font-size: 2rem; opacity: 0.8; filter: grayscale(1) brightness(2); margin-top: 0.8rem; }

.issue-number {
  font-family: 'Roboto Condensed', sans-serif; font-size: 0.8rem; font-weight: 700;
  color: #fff; background: #ff0033; padding: 0.3rem 0.8rem;
  align-self: flex-end; margin: 0 0 0.5rem;
}

.lightbox {
  position: fixed; inset: 0; background: rgba(0,0,0,0.92); z-index: 9999;
  display: flex; align-items: center; justify-content: center; touch-action: none;
}
.lb-img { object-fit: contain; max-width: 95vw; max-height: 95vh; display: block; }
.lb-close {
  position: fixed; top: 1rem; right: 1rem; width: 36px; height: 36px;
  background: rgba(255,255,255,0.15); border: 1px solid rgba(255,255,255,0.3);
  color: #fff; border-radius: 50%; font-size: 1rem; cursor: pointer;
  display: flex; align-items: center; justify-content: center; z-index: 10000;
}
.lb-close:hover { background: rgba(255,255,255,0.25); }
</style>
