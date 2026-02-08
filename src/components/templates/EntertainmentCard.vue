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
  <div class="card entertainment-card" :class="{ landscape: isLandscape, portrait: !isLandscape }">
    <div class="background-image" :style="{ backgroundImage: `url(${currentImage})` }"></div>
    <div class="overlay"></div>
    <div class="floating-shapes">
      <div class="shape shape-1"></div>
      <div class="shape shape-2"></div>
      <div class="shape shape-3"></div>
    </div>
    <div class="content">
      <div class="icon">🎉</div>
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
  filter: blur(2px) brightness(0.5) saturate(1.4);
  transform: scale(1.05);
}

.overlay {
  position: absolute;
  top: 0;
  left: 0;
  width: 100%;
  height: 100%;
  background: linear-gradient(135deg,
    rgba(236, 72, 153, 0.4) 0%,    /* 粉色 */
    rgba(251, 191, 36, 0.35) 50%,   /* 黄色 */
    rgba(168, 85, 247, 0.4) 100%);  /* 紫色 */
  animation: colorShift 8s ease-in-out infinite alternate;
}

@keyframes colorShift {
  0% { opacity: 0.8; }
  50% { opacity: 1; }
  100% { opacity: 0.8; }
}

.floating-shapes {
  position: absolute;
  top: 0;
  left: 0;
  width: 100%;
  height: 100%;
  overflow: hidden;
}

/* 彩带效果 */
.shape {
  position: absolute;
  background: linear-gradient(45deg,
    rgba(255, 215, 0, 0.6),    /* 金色 */
    rgba(236, 72, 153, 0.6),   /* 粉色 */
    rgba(168, 85, 247, 0.6));  /* 紫色 */
  backdrop-filter: blur(8px);
  box-shadow: 0 8px 32px rgba(255, 215, 0, 0.3);
}

.shape-1 {
  width: 180px;
  height: 40px;
  top: 15%;
  left: -20%;
  border-radius: 20px;
  transform: rotate(-25deg);
  animation: ribbonFloat 7s infinite ease-in-out;
}

.shape-2 {
  width: 200px;
  height: 50px;
  bottom: 20%;
  right: -30%;
  border-radius: 25px;
  transform: rotate(35deg);
  animation: ribbonFloat 9s infinite ease-in-out 1.5s;
}

.shape-3 {
  width: 120px;
  height: 30px;
  top: 50%;
  right: 5%;
  border-radius: 15px;
  transform: rotate(-15deg);
  animation: ribbonFloat 6s infinite ease-in-out 3s;
}

@keyframes ribbonFloat {
  0%, 100% {
    transform: translateY(0) translateX(0) rotate(-25deg);
  }
  25% {
    transform: translateY(-40px) translateX(30px) rotate(-20deg);
  }
  50% {
    transform: translateY(-60px) translateX(60px) rotate(-30deg);
  }
  75% {
    transform: translateY(-30px) translateX(40px) rotate(-15deg);
  }
}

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
  animation: partyBounce 1.5s infinite ease-in-out;
  filter: drop-shadow(0 8px 16px rgba(255, 215, 0, 0.4));
}

@keyframes partyBounce {
  0%, 100% {
    transform: scale(1) rotate(0deg);
  }
  25% {
    transform: scale(1.1) rotate(-10deg);
  }
  50% {
    transform: scale(1.2) rotate(0deg);
  }
  75% {
    transform: scale(1.1) rotate(10deg);
  }
}

.main-title {
  font-size: 3.5rem;
  font-weight: 800;
  color: white;
  margin-bottom: 1rem;
  text-shadow: 0 4px 12px rgba(0, 0, 0, 0.3);
  letter-spacing: 0.05em;
  font-style: italic;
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

  .shape {
    display: none;
  }
}
</style>
