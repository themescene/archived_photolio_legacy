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
  <div class="card food-card" :class="{ landscape: isLandscape, portrait: !isLandscape }">
    <!-- 图片区域 - 非对称布局，横屏占据左侧 60%，竖屏占据上方 60% -->
    <div class="image-section">
      <div class="background-image" :style="{ backgroundImage: `url(${currentImage})` }"></div>
      <div class="image-overlay"></div>
    </div>

    <!-- 文字区域 - 横屏占据右侧 40%，竖屏占据下方 40% -->
    <div class="text-section">
      <div class="paper-texture"></div>
      <div class="content">
        <div class="icon">🍜</div>
        <h1 class="main-title">{{ h1 }}</h1>
        <div class="divider-line"></div>
        <p class="subtitle-text">{{ subtitle }}</p>
        <p v-if="body" class="body-text">{{ body }}</p>
        <div class="seal">食</div>
      </div>
    </div>
  </div>
</template>

<style scoped>
/* 中国风治愈系 - 烟火食记 */
@import url('https://fonts.googleapis.com/css2?family=Ma+Shan+Zheng&family=Zhi+Mang+Xing&display=swap');

.card {
  width: 100%;
  height: 100%;
  position: relative;
  overflow: hidden;
  background: #f5f1e8;
}

/* 横屏布局：左右分屏 */
.landscape {
  display: flex;
  flex-direction: row;
}

.landscape .image-section {
  position: relative;
  width: 60%;
  height: 100%;
  overflow: hidden;
}

.landscape .text-section {
  position: relative;
  width: 40%;
  height: 100%;
}

/* 竖屏布局：上下分屏 */
.portrait {
  display: flex;
  flex-direction: column;
}

.portrait .image-section {
  position: relative;
  width: 100%;
  height: 60%;
  overflow: hidden;
}

.portrait .text-section {
  position: relative;
  width: 100%;
  height: 40%;
}

/* 图片区域 */
.image-section {
  position: relative;
  overflow: hidden;
}

.background-image {
  width: 100%;
  height: 100%;
  background-size: cover;
  background-position: center;
  animation: slowZoom 20s infinite alternate;
}

.image-overlay {
  position: absolute;
  inset: 0;
  background: linear-gradient(to right, transparent 0%, rgba(245, 241, 232, 0.3) 100%);
}

/* 文字区域 */
.text-section {
  display: flex;
  align-items: center;
  justify-content: center;
  background: linear-gradient(135deg, #fff8f0 0%, #f5f1e8 100%);
}

.paper-texture {
  position: absolute;
  inset: 0;
  background-image:
    repeating-linear-gradient(0deg, transparent, transparent 2px, rgba(139, 69, 19, 0.03) 2px, rgba(139, 69, 19, 0.03) 4px);
  opacity: 0.5;
}

.content {
  position: relative;
  z-index: 2;
  text-align: center;
  padding: 3rem 2rem;
  max-width: 100%;
}

.icon {
  font-size: 3.5rem;
  margin-bottom: 1.5rem;
  animation: gentleBounce 3s infinite;
  filter: drop-shadow(0 4px 8px rgba(139, 69, 19, 0.2));
}

.main-title {
  font-family: 'Ma Shan Zheng', 'Zhi Mang Xing', cursive, serif;
  font-size: 2.8rem;
  font-weight: 400;
  color: #8b4513;
  margin-bottom: 1.5rem;
  line-height: 1.4;
  letter-spacing: 0.15em;
  writing-mode: horizontal-tb;
  text-shadow: 2px 2px 4px rgba(139, 69, 19, 0.1);
}

.divider-line {
  width: 60px;
  height: 2px;
  background: linear-gradient(to right, transparent, #d4a574, transparent);
  margin: 1.5rem auto;
}

.subtitle-text {
  font-family: 'Ma Shan Zheng', serif;
  font-size: 1.1rem;
  color: #a0826d;
  line-height: 1.8;
  font-weight: 400;
  letter-spacing: 0.08em;
  padding: 0 1rem;
}

.body-text {
  font-family: 'Ma Shan Zheng', serif;
  font-size: 1rem;
  color: #b8997f;
  line-height: 1.8;
  font-weight: 400;
  letter-spacing: 0.06em;
  padding: 0 1rem;
  margin-top: 1rem;
}

.seal {
  position: fixed;
  bottom: 2rem;
  right: 2rem;
  width: 50px;
  height: 50px;
  background: #c13939;
  color: #fff8f0;
  font-family: 'Ma Shan Zheng', serif;
  font-size: 1.8rem;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 4px;
  box-shadow: 0 4px 12px rgba(193, 57, 57, 0.3);
  animation: fadeIn 1s ease-out 1s backwards;
  z-index: 10;
}

@keyframes slowZoom {
  0% {
    transform: scale(1);
  }
  100% {
    transform: scale(1.05);
  }
}

@keyframes gentleBounce {
  0%, 100% {
    transform: translateY(0);
  }
  50% {
    transform: translateY(-8px);
  }
}

@keyframes fadeIn {
  from {
    opacity: 0;
    transform: scale(0.8);
  }
  to {
    opacity: 1;
    transform: scale(1);
  }
}

@media (max-width: 768px) {
  .main-title {
    font-size: 2rem;
  }

  .subtitle-text {
    font-size: 1rem;
  }

  .body-text {
    font-size: 0.9rem;
  }

  .seal {
    width: 40px;
    height: 40px;
    font-size: 1.5rem;
    bottom: 1rem;
    right: 1rem;
  }

  .content {
    padding: 2rem 1.5rem;
  }
}
</style>
