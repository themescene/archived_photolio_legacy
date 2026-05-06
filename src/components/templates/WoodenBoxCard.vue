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

/** 当前照片下方显示的两张"叠层背景照片"（取后续两张），用于堆叠视觉深度 */
const stackBgImages = computed<string[]>(() => {
  const imgs = props.images
  if (!imgs?.length || imgs.length < 2) return []
  const idx = props.currentImageIndex ?? 0
  const result: string[] = []
  for (let i = 1; i <= 2; i++) {
    const nextIdx = (idx + i) % imgs.length
    if (nextIdx !== idx && imgs[nextIdx]) result.push(imgs[nextIdx]!)
  }
  return result
})

const isLandscape = ref(window.innerWidth > window.innerHeight)
const handleResize = () => { isLandscape.value = window.innerWidth > window.innerHeight }
onMounted(() => window.addEventListener('resize', handleResize))
onUnmounted(() => window.removeEventListener('resize', handleResize))

const { isOpen: lbOpen, imgSrc: lbSrc, imgStyle: lbStyle, hasMultiple: lbMulti, counterText: lbCounter, open: openLb, close: closeLb, prev: lbPrev, next: lbNext, onWheel: lbWheel, onTouchStart: lbTouchStart, onTouchMove: lbTouchMove, onTouchEnd: lbTouchEnd, onDblClick: lbDblClick } = useLightbox()
</script>

<template>
  <div class="card wooden-box-card" :class="[isLandscape ? 'landscape' : 'portrait', themeStore.isDark ? 'is-dark' : 'is-light']">
    <!-- 图片区域：木盘 + 叠层照片 -->
    <div class="image-section" @click="openLb(currentImage, props.images, props.currentImageIndex)">
      <div class="tray">
        <div class="photo-stack-wrap">
          <!-- 背景叠层照片（旋转偏移，营造堆叠的视觉深度） -->
          <div v-for="(bg, i) in stackBgImages" :key="`bg-${i}-${bg}`"
            class="polaroid polaroid--bg"
            :class="`polaroid--bg-${i}`"
            :style="{ zIndex: stackBgImages.length - i }">
            <div class="polaroid-photo">
              <img :src="bg" class="polaroid-img" alt="" loading="lazy" />
            </div>
          </div>
          <!-- 顶层当前照片（带翻页过渡） -->
          <Transition name="polaroid-flip" mode="out-in">
            <div class="polaroid polaroid--top" :key="currentImage" :style="{ zIndex: 10 }">
              <div class="polaroid-photo">
                <img :src="currentImage" class="polaroid-img" alt="" loading="lazy" />
                <!-- 假反光：覆膜照片的高光斜线 -->
                <div class="gloss-sheen"></div>
              </div>
              <slot name="image-overlay" />
            </div>
          </Transition>
        </div>
      </div>
      <div class="zoom-hint"><SvgIcon name="zoom" size="1.2em" /></div>
    </div>

    <!-- 文字区域：纸质卡片 -->
    <div class="text-section">
      <div class="paper-card">
        <div class="content">
          <div v-if="subtitle" class="meta-line">
            <span class="meta-dot"></span>
            <span class="meta-text">{{ subtitle }}</span>
          </div>
          <h1 class="main-title">{{ h1 }}</h1>
          <p v-if="body" class="body-text">{{ body }}</p>
        </div>
      </div>
      <div class="tray-knob"></div>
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
/* ── 字体：思源黑体优先，简约现代 ─────────────── */
.card {
  width: 100%;
  font-family: 'Source Han Sans CN', 'Noto Sans SC', 'PingFang SC', 'HarmonyOS Sans SC', 'Microsoft YaHei', system-ui, sans-serif;
  /* 暖色木质底色（占位，后续替换为木纹） */
  background: #d9c2a0;
  color: #2c2620;
}

/* ── 布局骨架（与旧模板保持一致） ─────────────── */
.portrait { display: flex; flex-direction: column; min-height: 100vh; }
.portrait .image-section { width: 100%; aspect-ratio: 8 / 7; flex-shrink: 0; }
.portrait .text-section { width: 100%; flex: 1; }
.landscape { display: flex; flex-direction: row; height: 100%; }
.landscape .image-section { flex: 0 0 58%; height: 100%; }
.landscape .text-section { flex: 1; height: 100%; overflow-y: auto; padding-bottom: 80px; }

/* ── 木盘：可缩放的圆角承托区，inset 阴影 + 隐隐约约的木纹 ── */
.image-section {
  position: relative;
  cursor: pointer;
  background: #d9c2a0;
  padding: 18px;
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
}
.tray {
  position: relative;
  width: 100%;
  height: 100%;
  background:
    /* 极淡的木纹横纹（透明度极低，营造氛围而不喧宾夺主）*/
    repeating-linear-gradient(
      92deg,
      transparent 0px,
      transparent 6px,
      rgba(110, 75, 35, 0.025) 6px,
      rgba(110, 75, 35, 0.025) 7px,
      transparent 7px,
      transparent 18px,
      rgba(110, 75, 35, 0.018) 18px,
      rgba(110, 75, 35, 0.018) 20px
    ),
    /* 不规则的色块叠加，增加木材的"自然感" */
    radial-gradient(ellipse 60% 14% at 30% 22%, rgba(150, 110, 60, 0.06), transparent 70%),
    radial-gradient(ellipse 50% 12% at 70% 65%, rgba(120, 80, 40, 0.05), transparent 70%),
    /* 主底色：温润奶咖渐变 */
    linear-gradient(165deg, #ecd6b2 0%, #d8b888 100%);
  border-radius: 28px;
  /* 更深更厚的内嵌阴影，强化"凹下去的木盘"感 */
  box-shadow:
    inset 0 6px 14px rgba(60, 35, 12, 0.32),
    inset 0 -3px 8px rgba(255, 240, 215, 0.45),
    inset 4px 0 8px rgba(60, 35, 12, 0.18),
    inset -4px 0 8px rgba(60, 35, 12, 0.18),
    inset 0 0 0 1px rgba(120, 85, 45, 0.18);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 6%;
  overflow: hidden;
}

/* ── 照片堆叠区 ─────────────────────────────── */
.photo-stack-wrap {
  position: relative;
  width: 78%;
  aspect-ratio: 1 / 1;
  display: flex;
  align-items: center;
  justify-content: center;
}

/* 单张拟物覆膜照片（Polaroid 风格）*/
.polaroid {
  position: absolute;
  inset: 0;
  background: #fdfcf7;
  border-radius: 4px;
  padding: 14px 14px 36px;  /* 底部更宽，Polaroid 下方留白 */
  box-shadow:
    0 1px 1px rgba(60, 40, 20, 0.12),
    0 6px 14px rgba(60, 40, 20, 0.18),
    0 18px 38px rgba(60, 40, 20, 0.22);
  transition: transform 0.4s cubic-bezier(0.4, 0, 0.2, 1);
}
.polaroid-photo {
  position: relative;
  width: 100%;
  height: 100%;
  background: #e8e8e6;
  overflow: hidden;
  border-radius: 1px;
}
.polaroid-img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}

/* 顶层当前照片：轻微正向倾斜 */
.polaroid--top {
  transform: rotate(-1.5deg);
}
/* 背景叠层：错位旋转，营造一沓照片的堆叠感 */
.polaroid--bg-0 {
  transform: rotate(4deg) translate(4%, 3%);
  filter: brightness(0.97);
}
.polaroid--bg-1 {
  transform: rotate(-5deg) translate(-5%, 5%);
  filter: brightness(0.93);
}

/* 假反光：模拟覆膜的斜向高光 */
.gloss-sheen {
  position: absolute;
  inset: 0;
  background: linear-gradient(
    118deg,
    rgba(255, 255, 255, 0.28) 0%,
    rgba(255, 255, 255, 0.10) 18%,
    rgba(255, 255, 255, 0.02) 35%,
    transparent 50%,
    transparent 70%,
    rgba(255, 255, 255, 0.06) 88%,
    rgba(255, 255, 255, 0.16) 100%
  );
  pointer-events: none;
  mix-blend-mode: screen;
}

/* 缩放提示按钮 */
.zoom-hint {
  position: absolute;
  bottom: 1rem; right: 1rem;
  background: rgba(50, 35, 20, 0.45);
  color: #fff8e8;
  border-radius: 50%;
  width: 28px; height: 28px;
  display: flex; align-items: center; justify-content: center;
  font-size: 0.75rem; opacity: 0; transition: opacity 0.25s;
  z-index: 20;
}
.image-section:hover .zoom-hint { opacity: 0.85; }

/* ── 翻页过渡：顶层照片飞出 → 新照片滑入 ───── */
.polaroid-flip-enter-active {
  transition: transform 0.55s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.4s ease;
}
.polaroid-flip-leave-active {
  transition: transform 0.5s cubic-bezier(0.55, 0, 0.7, 0.4), opacity 0.45s ease;
}
.polaroid-flip-leave-to {
  transform: translate(70%, -8%) rotate(18deg) scale(0.94);
  opacity: 0;
}
.polaroid-flip-enter-from {
  transform: translate(-30%, -12%) rotate(-12deg) scale(0.96);
  opacity: 0;
}

/* ── 文字区：纸质卡片 ────────────────────────── */
.text-section {
  position: relative;
  background: #d9c2a0;
  padding: 18px;
  display: flex;
  flex-direction: column;
  gap: 14px;
}
/* 横屏：右侧"承托面"也是木色（带极淡的木纹），纸卡片立在其上 */
.landscape .text-section {
  padding: 22px 22px 80px;
  background:
    repeating-linear-gradient(
      92deg,
      transparent 0px,
      transparent 6px,
      rgba(110, 75, 35, 0.022) 6px,
      rgba(110, 75, 35, 0.022) 7px,
      transparent 7px,
      transparent 18px
    ),
    linear-gradient(170deg, #e2cba8 0%, #d4bb91 100%);
  gap: 0;
}

.paper-card {
  position: relative;
  background: #fdfbf6;
  border-radius: 18px;
  padding: 1.5rem 1.4rem 1.6rem;
  box-shadow:
    0 1px 2px rgba(60, 40, 20, 0.08),
    0 10px 26px rgba(60, 40, 20, 0.16),
    0 28px 56px rgba(60, 40, 20, 0.10);
  flex: 1;
  display: flex;
  flex-direction: column;
}
/* 横屏：纸卡片不撑满高度，留出评论区空间 */
.landscape .paper-card {
  flex: 0 0 auto;
  margin-bottom: 14px;
}

.content {
  flex: 1;
  display: flex;
  flex-direction: column;
}
/* 横屏：内容自适应高度，配合评论区的 :deep 规则 */
.landscape .content {
  flex: 0 0 auto;
}

/* 副标题/元信息行 */
.meta-line {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 0.85rem;
}
.meta-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: #b8956a;
  flex-shrink: 0;
}
.meta-text {
  font-size: 0.78rem;
  color: #8a7050;
  letter-spacing: 0.06em;
  font-weight: 500;
}

.main-title {
  margin: 0 0 0.85rem;
  font-size: 1.45rem;
  font-weight: 700;
  color: #1f1a14;
  line-height: 1.45;
  letter-spacing: 0.005em;
}

.body-text {
  margin: 0;
  font-size: 0.92rem;
  font-weight: 400;
  color: #524638;
  line-height: 1.95;
  letter-spacing: 0.01em;
}

/* 木盘底部装饰按钮：现代极简圆点 */
.tray-knob {
  position: absolute;
  bottom: 14px;
  right: 18px;
  width: 14px;
  height: 14px;
  border-radius: 50%;
  background: linear-gradient(145deg, #f6ecdb 0%, #c9b48f 100%);
  box-shadow:
    inset 0 1px 0 rgba(255, 250, 235, 0.85),
    0 1px 2px rgba(60, 40, 20, 0.25),
    0 0 0 1px rgba(120, 85, 45, 0.15);
}
.landscape .tray-knob {
  bottom: 18px;
  right: 22px;
  width: 16px;
  height: 16px;
}

/* ── Dark mode ────────────────────────────────── */
.card.is-dark {
  background: #2a2218;
  color: #e8d8c0;
}
.card.is-dark .image-section,
.card.is-dark .text-section {
  background: #2a2218;
}
.card.is-dark .landscape .text-section,
.card.is-dark.landscape .text-section {
  background: linear-gradient(170deg, #322619 0%, #261c12 100%);
}
.card.is-dark .tray {
  background: linear-gradient(165deg, #3a2c1d 0%, #2a2014 100%);
  box-shadow:
    inset 0 2px 6px rgba(0, 0, 0, 0.55),
    inset 0 -2px 4px rgba(180, 140, 90, 0.12),
    inset 0 0 0 1px rgba(60, 40, 20, 0.45);
}
.card.is-dark .polaroid {
  background: #f0e8d8;
  box-shadow:
    0 1px 1px rgba(0, 0, 0, 0.4),
    0 6px 14px rgba(0, 0, 0, 0.5),
    0 18px 38px rgba(0, 0, 0, 0.55);
}
.card.is-dark .paper-card {
  background: #f5ede0;
  box-shadow:
    0 1px 2px rgba(0, 0, 0, 0.3),
    0 8px 22px rgba(0, 0, 0, 0.45),
    0 24px 48px rgba(0, 0, 0, 0.35);
}
.card.is-dark .main-title { color: #1f1a14; }
.card.is-dark .body-text { color: #524638; }
.card.is-dark .meta-text { color: #8a7050; }
.card.is-dark .tray-knob {
  background: linear-gradient(145deg, #6e5538 0%, #3a2a1a 100%);
  box-shadow:
    inset 0 1px 0 rgba(255, 220, 180, 0.25),
    0 1px 2px rgba(0, 0, 0, 0.5),
    0 0 0 1px rgba(20, 12, 4, 0.55);
}

/* ── Lightbox（与其他模板一致） ────────────────── */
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
