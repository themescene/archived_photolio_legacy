<script setup lang="ts">
defineProps<{
  h1: string
  h3: string
  imageUrl: string
}>()
</script>

<template>
  <div class="card food-card">
    <!-- 图片区域 - 非对称布局，占据左侧 60% -->
    <div class="image-section">
      <div class="background-image" :style="{ backgroundImage: `url(${imageUrl})` }"></div>
      <div class="image-overlay"></div>
    </div>

    <!-- 文字区域 - 占据右侧 40% -->
    <div class="text-section">
      <div class="paper-texture"></div>
      <div class="content">
        <div class="icon">🍜</div>
        <h1 class="main-title">{{ h1 }}</h1>
        <div class="divider-line"></div>
        <p class="subtitle">{{ h3 }}</p>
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
  display: flex;
  overflow: hidden;
  background: #f5f1e8;
}

/* 图片区域 - 左侧 60% */
.image-section {
  position: relative;
  width: 60%;
  height: 100%;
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

/* 文字区域 - 右侧 40% */
.text-section {
  position: relative;
  width: 40%;
  height: 100%;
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

.subtitle {
  font-family: 'Ma Shan Zheng', serif;
  font-size: 1.1rem;
  color: #a0826d;
  line-height: 1.8;
  font-weight: 400;
  letter-spacing: 0.08em;
  padding: 0 1rem;
}

.seal {
  position: absolute;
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
  .card {
    flex-direction: column;
  }

  .image-section {
    width: 100%;
    height: 50%;
  }

  .text-section {
    width: 100%;
    height: 50%;
  }

  .main-title {
    font-size: 2rem;
  }

  .subtitle {
    font-size: 1rem;
  }

  .seal {
    width: 40px;
    height: 40px;
    font-size: 1.5rem;
    bottom: 1rem;
    right: 1rem;
  }
}
</style>
