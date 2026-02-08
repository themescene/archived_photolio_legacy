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
  <div class="card hobby-card" :class="{ landscape: isLandscape, portrait: !isLandscape }">
    <div class="background-image" :style="{ backgroundImage: `url(${currentImage})` }"></div>
    <div class="overlay"></div>
    <div class="particles">
      <div class="particle" v-for="i in 10" :key="i"></div>
    </div>
    <div class="content">
      <div class="icon">🎨</div>
      <h1 class="main-title">{{ h1 }}</h1>
      <p class="subtitle-text">{{ subtitle }}</p>
      <p v-if="body" class="body-text">{{ body }}</p>
    </div>
  </div>
</template>

<style scoped>
.card {
  width: 100%;
  height: 100%;
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
}

.background-image {
  position: absolute;
  top: 0;
  left: 0;
  width: 100%;
  height: 100%;
  background-size: cover;
  background-position: center;
  filter: blur(2px) brightness(0.5);
  transform: scale(1.05);
}

.overlay {
  position: absolute;
  top: 0;
  left: 0;
  width: 100%;
  height: 100%;
  background: radial-gradient(circle at center,
    rgba(139, 92, 246, 0.2) 0%,   /* 紫色中心 */
    rgba(59, 130, 246, 0.25) 25%,  /* 蓝色 */
    rgba(16, 185, 129, 0.2) 50%,  /* 绿色 */
    rgba(245, 158, 11, 0.25) 75%, /* 橙色 */
    rgba(239, 68, 68, 0.2) 100%); /* 红色 */
  animation: kaleidoscope 10s linear infinite;
}

@keyframes kaleidoscope {
  0% { transform: rotate(0deg); }
  100% { transform: rotate(360deg); }
}

.particles {
  position: absolute;
  top: 0;
  left: 0;
  width: 100%;
  height: 100%;
  overflow: hidden;
}

/* 万花筒多边形 */
.particle {
  position: absolute;
  width: 0;
  height: 0;
  animation: float-particle 8s infinite ease-in-out;
}

/* 创建三角形和六边形效果 */
.particle::before {
  content: '';
  position: absolute;
  width: 30px;
  height: 30px;
  background: linear-gradient(135deg,
    rgba(139, 92, 246, 0.7),
    rgba(59, 130, 246, 0.7));
  clip-path: polygon(50% 0%, 100% 50%, 50% 100%, 0% 50%);
  box-shadow: 0 0 20px rgba(139, 92, 246, 0.5);
}

.particle::after {
  content: '';
  position: absolute;
  width: 25px;
  height: 25px;
  background: linear-gradient(45deg,
    rgba(16, 185, 129, 0.6),
    rgba(245, 158, 11, 0.6));
  clip-path: polygon(50% 0%, 100% 25%, 100% 75%, 50% 100%, 0% 75%, 0% 25%);
  transform: translate(-15px, -15px);
  box-shadow: 0 0 15px rgba(16, 185, 129, 0.5);
}

/* 对称分布 - 万花筒效果 */
.particle:nth-child(1) { left: 50%; top: 10%; animation-delay: 0s; }
.particle:nth-child(2) { left: 85%; top: 30%; animation-delay: 0.8s; }
.particle:nth-child(3) { left: 90%; top: 70%; animation-delay: 1.6s; }
.particle:nth-child(4) { left: 50%; top: 90%; animation-delay: 2.4s; }
.particle:nth-child(5) { left: 10%; top: 70%; animation-delay: 3.2s; }
.particle:nth-child(6) { left: 15%; top: 30%; animation-delay: 4s; }
.particle:nth-child(7) { left: 50%; top: 50%; animation-delay: 4.8s; }
.particle:nth-child(8) { left: 70%; top: 20%; animation-delay: 5.6s; }
.particle:nth-child(9) { left: 30%; top: 20%; animation-delay: 6.4s; }
.particle:nth-child(10) { left: 50%; top: 35%; animation-delay: 7.2s; }

.content {
  position: relative;
  z-index: 2;
  text-align: center;
  padding: 2rem;
  max-width: 80%;
}

.icon {
  font-size: 4rem;
  margin-bottom: 1.5rem;
  animation: rainbow-pulse 3s infinite ease-in-out;
  filter: drop-shadow(0 0 20px rgba(139, 92, 246, 0.6));
}

@keyframes rainbow-pulse {
  0%, 100% {
    transform: scale(1) rotate(0deg);
    filter: drop-shadow(0 0 20px rgba(139, 92, 246, 0.6));
  }
  33% {
    transform: scale(1.05) rotate(5deg);
    filter: drop-shadow(0 0 25px rgba(59, 130, 246, 0.6));
  }
  66% {
    transform: scale(1.1) rotate(-5deg);
    filter: drop-shadow(0 0 25px rgba(16, 185, 129, 0.6));
  }
}

.main-title {
  font-size: 3.5rem;
  font-weight: 800;
  color: white;
  margin-bottom: 1rem;
  text-shadow: 0 4px 12px rgba(0, 0, 0, 0.3);
  letter-spacing: 0.05em;
}

.subtitle-text {
  font-size: 1.5rem;
  color: rgba(255, 255, 255, 0.95);
  line-height: 1.6;
  text-shadow: 0 2px 8px rgba(0, 0, 0, 0.2);
  font-weight: 500;
}

.body-text {
  font-size: 1.2rem;
  color: rgba(255, 255, 255, 0.85);
  line-height: 1.6;
  text-shadow: 0 2px 8px rgba(0, 0, 0, 0.2);
  font-weight: 400;
  margin-top: 1rem;
}

@keyframes float-particle {
  0%, 100% {
    transform: translateY(0) scale(1) rotate(0deg);
    opacity: 0.7;
  }
  33% {
    transform: translateY(-40px) scale(1.3) rotate(120deg);
    opacity: 1;
  }
  66% {
    transform: translateY(-20px) scale(1.1) rotate(240deg);
    opacity: 0.8;
  }
}

@media (max-width: 768px) {
  .main-title {
    font-size: 2.5rem;
  }

  .subtitle-text {
    font-size: 1.2rem;
  }

  .body-text {
    font-size: 1rem;
  }

  .icon {
    font-size: 3rem;
  }

  .particle {
    display: none;
  }
}
</style>
