<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted } from 'vue'

interface Props {
  h1: string
  h2?: string
  body?: string
  images?: string[]
  currentImageIndex?: number
  // 向后兼容
  h3?: string
  imageUrl?: string
}

const props = defineProps<Props>()

// 计算当前显示的图片
const currentImage = computed(() => {
  if (props.images && props.images.length > 0) {
    const index = props.currentImageIndex ?? 0
    return props.images[index] || props.images[0]
  }
  return props.imageUrl || ''
})

// 计算副标题（向后兼容）
const subtitle = computed(() => props.h2 || props.h3 || '')

// 检测横竖屏
const isLandscape = ref(window.innerWidth / window.innerHeight >= 1)

const handleResize = () => {
  isLandscape.value = window.innerWidth / window.innerHeight >= 1
}

onMounted(() => {
  window.addEventListener('resize', handleResize)
})

onUnmounted(() => {
  window.removeEventListener('resize', handleResize)
})
</script>

<template>
  <div class="card sports-card" :class="{ landscape: isLandscape, portrait: !isLandscape }">
    <!-- 背景图片 -->
    <div class="background-image" :style="{ backgroundImage: `url(${currentImage})` }"></div>

    <!-- 荧光色块装饰 -->
    <div class="neon-blocks">
      <div class="neon-block block-1"></div>
      <div class="neon-block block-2"></div>
      <div class="neon-block block-3"></div>
    </div>

    <!-- 动态线条 -->
    <div class="dynamic-lines">
      <div class="line line-1"></div>
      <div class="line line-2"></div>
      <div class="line line-3"></div>
    </div>

    <!-- 大字背景 -->
    <div class="bg-text">ENERGY</div>

    <!-- 内容区域 -->
    <div class="content">
      <div class="icon">⚡</div>
      <h1 class="main-title">{{ h1 }}</h1>
      <div class="accent-bar"></div>
      <p class="subtitle-text">{{ subtitle }}</p>
      <p v-if="body" class="body-text">{{ body }}</p>
    </div>
  </div>
</template>

<style scoped>
/* 运动风/潮流 - 多巴胺 */
@import url('https://fonts.googleapis.com/css2?family=Oswald:wght@700&family=Bebas+Neue&display=swap');

.card {
  width: 100%;
  height: 100%;
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
  background: #0a0a0a;
}

.background-image {
  position: absolute;
  inset: 0;
  background-size: cover;
  background-position: center;
  filter: brightness(0.3) saturate(1.5) contrast(1.1);
  opacity: 0.6;
}

/* 荧光色块 */
.neon-blocks {
  position: absolute;
  inset: 0;
  z-index: 1;
}

.neon-block {
  position: absolute;
  mix-blend-mode: screen;
  filter: blur(60px);
  animation: colorShift 6s infinite alternate;
}

.block-1 {
  width: 300px;
  height: 300px;
  background: radial-gradient(circle, #00ff87, transparent);
  top: -50px;
  left: -50px;
}

.block-2 {
  width: 400px;
  height: 400px;
  background: radial-gradient(circle, #ff00ff, transparent);
  bottom: -100px;
  right: -100px;
  animation-delay: 2s;
}

.block-3 {
  width: 250px;
  height: 250px;
  background: radial-gradient(circle, #00d4ff, transparent);
  top: 50%;
  left: 50%;
  transform: translate(-50%, -50%);
  animation-delay: 4s;
}

/* 动态线条 */
.dynamic-lines {
  position: absolute;
  inset: 0;
  overflow: hidden;
  z-index: 2;
}

.line {
  position: absolute;
  height: 5px;
  background: linear-gradient(90deg, transparent, #00ff87, transparent);
  transform: skewY(-8deg);
  box-shadow: 0 0 20px #00ff87;
}

.line-1 {
  width: 400px;
  top: 25%;
  left: -400px;
  animation: slide 4s infinite ease-in-out;
}

.line-2 {
  width: 500px;
  top: 55%;
  left: -500px;
  background: linear-gradient(90deg, transparent, #ff00ff, transparent);
  box-shadow: 0 0 20px #ff00ff;
  animation: slide 4s infinite ease-in-out 1.5s;
}

.line-3 {
  width: 350px;
  top: 75%;
  left: -350px;
  background: linear-gradient(90deg, transparent, #00d4ff, transparent);
  box-shadow: 0 0 20px #00d4ff;
  animation: slide 4s infinite ease-in-out 3s;
}

/* 大字背景 */
.bg-text {
  position: absolute;
  font-family: 'Bebas Neue', sans-serif;
  font-size: 15rem;
  font-weight: 700;
  color: transparent;
  -webkit-text-stroke: 2px rgba(255, 255, 255, 0.05);
  z-index: 1;
  user-select: none;
  animation: bgTextShift 10s infinite alternate;
}

/* 内容区域 */
.content {
  position: relative;
  z-index: 3;
  text-align: center;
  padding: 3rem 2rem;
  max-width: 85%;
}

.icon {
  font-size: 5rem;
  margin-bottom: 2rem;
  filter: drop-shadow(0 0 20px #00ff87);
  animation: iconPulse 2s infinite;
}

.main-title {
  font-family: 'Oswald', 'Bebas Neue', sans-serif;
  font-size: 4.5rem;
  font-weight: 700;
  color: #fff;
  line-height: 1;
  letter-spacing: 0.05em;
  margin-bottom: 1.5rem;
  transform: skewX(-8deg);
  font-style: italic;
  text-shadow:
    0 0 20px rgba(0, 255, 135, 0.8),
    0 0 40px rgba(0, 255, 135, 0.4),
    4px 4px 0 rgba(0, 0, 0, 0.5);
  animation: titleGlow 3s infinite alternate;
}

.accent-bar {
  width: 150px;
  height: 6px;
  background: linear-gradient(90deg, #00ff87, #00d4ff, #ff00ff);
  margin: 0 auto 2rem;
  box-shadow: 0 0 20px rgba(0, 255, 135, 0.8);
  animation: barPulse 2s infinite;
}

.subtitle-text {
  font-family: 'Oswald', sans-serif;
  font-size: 1.4rem;
  color: #e0e0e0;
  line-height: 1.6;
  font-weight: 400;
  letter-spacing: 0.05em;
  text-shadow: 0 2px 10px rgba(0, 0, 0, 0.8);
}

.body-text {
  font-family: 'Oswald', sans-serif;
  font-size: 1.1rem;
  color: #c0c0c0;
  line-height: 1.6;
  font-weight: 400;
  letter-spacing: 0.03em;
  text-shadow: 0 2px 10px rgba(0, 0, 0, 0.8);
  margin-top: 1rem;
}

@keyframes slide {
  0% {
    left: -100%;
  }
  100% {
    left: 120%;
  }
}

@keyframes colorShift {
  0% {
    opacity: 0.6;
    transform: scale(1);
  }
  100% {
    opacity: 0.9;
    transform: scale(1.2);
  }
}

@keyframes iconPulse {
  0%, 100% {
    transform: scale(1);
  }
  50% {
    transform: scale(1.2);
  }
}

@keyframes titleGlow {
  0% {
    text-shadow:
      0 0 20px rgba(0, 255, 135, 0.8),
      0 0 40px rgba(0, 255, 135, 0.4),
      4px 4px 0 rgba(0, 0, 0, 0.5);
  }
  100% {
    text-shadow:
      0 0 30px rgba(255, 0, 255, 0.8),
      0 0 50px rgba(255, 0, 255, 0.4),
      4px 4px 0 rgba(0, 0, 0, 0.5);
  }
}

@keyframes barPulse {
  0%, 100% {
    box-shadow: 0 0 20px rgba(0, 255, 135, 0.8);
  }
  50% {
    box-shadow: 0 0 40px rgba(255, 0, 255, 0.8);
  }
}

@keyframes bgTextShift {
  0% {
    transform: translateX(-10%);
  }
  100% {
    transform: translateX(10%);
  }
}

@media (max-width: 768px) {
  .main-title {
    font-size: 2.8rem;
    transform: skewX(-5deg);
  }

  .subtitle-text {
    font-size: 1.1rem;
  }

  .body-text {
    font-size: 1rem;
  }

  .icon {
    font-size: 3.5rem;
  }

  .bg-text {
    font-size: 8rem;
  }

  .neon-block {
    filter: blur(40px);
  }
}
</style>
