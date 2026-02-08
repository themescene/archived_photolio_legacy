<script setup lang="ts">
defineProps<{
  h1: string
  h3: string
  imageUrl: string
}>()
</script>

<template>
  <div class="card reflection-card">
    <!-- 极小化的图片 - 圆形装饰 -->
    <div class="mini-image" :style="{ backgroundImage: `url(${imageUrl})` }"></div>

    <!-- 呼吸感的背景渐变 -->
    <div class="breathing-gradient"></div>

    <!-- 留白较多的文字区域 -->
    <div class="content">
      <div class="quote-mark">"</div>
      <h1 class="main-title">{{ h1 }}</h1>
      <div class="breath-space"></div>
      <p class="subtitle">{{ h3 }}</p>
      <div class="signature">—</div>
    </div>
  </div>
</template>

<style scoped>
/* 感想/感慨 - 独白时刻 */
@import url('https://fonts.googleapis.com/css2?family=Noto+Serif+SC:wght@300;400&family=ZCOOL+QingKe+HuangYou&display=swap');

.card {
  width: 100%;
  height: 100%;
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
  background: linear-gradient(135deg, #f8f9fa 0%, #e9ecef 100%);
}

/* 背景图片：填充整张卡片，适应缩放（cover） */
.mini-image {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  background-size: cover;
  background-position: center;
  background-repeat: no-repeat;
  border-radius: 0;
  opacity: 1;
  filter: none;
  box-shadow: none;
  z-index: 0;
}

/* 渐变叠层：从上到下为 95% / 80% / 40% 不透明度（半透明叠层在图片上） */
.breathing-gradient {
  position: absolute;
  inset: 0;
  z-index: 1;
  pointer-events: none;
  background: linear-gradient(
    to bottom,
    rgba(255, 255, 255, 0.95) 0%,
    rgba(255, 255, 255, 0.892) 60%,
    rgba(255, 255, 255, 0.4) 100%
  );
}

/* 内容区域 - 大量留白 */
.content {
  position: relative;
  z-index: 2;
  text-align: center;
  padding: 4rem 3rem;
  max-width: 70%;
}

.quote-mark {
  font-family: Georgia, serif;
  font-size: 6rem;
  color: rgba(139, 92, 246, 0.15);
  line-height: 0.5;
  margin-bottom: 2rem;
  animation: fadeIn 2s ease-out;
}

.main-title {
  font-family: 'Noto Serif SC', 'ZCOOL QingKe HuangYou', serif;
  font-size: 2.2rem;
  font-weight: 300;
  color: #374151;
  line-height: 1.8;
  letter-spacing: 0.1em;
  margin-bottom: 0;
  animation: slowFadeIn 3s ease-out;
}

.breath-space {
  height: 3rem;
}

.subtitle {
  font-family: 'Noto Serif SC', serif;
  font-size: 1.1rem;
  color: #6b7280;
  line-height: 2;
  font-weight: 300;
  letter-spacing: 0.08em;
  max-width: 90%;
  margin: 0 auto;
  animation: slowFadeIn 3s ease-out 0.5s backwards;
}

.signature {
  font-family: 'Noto Serif SC', serif;
  font-size: 2rem;
  color: #9ca3af;
  margin-top: 3rem;
  animation: fadeIn 2s ease-out 1s backwards;
}

@keyframes gentleFloat {
  0%, 100% {
    transform: translateY(0) scale(1);
  }
  50% {
    transform: translateY(-15px) scale(1.05);
  }
}

@keyframes breathe {
  0% {
    opacity: 0.5;
  }
  100% {
    opacity: 1;
  }
}

@keyframes fadeIn {
  from {
    opacity: 0;
  }
  to {
    opacity: 1;
  }
}

@keyframes slowFadeIn {
  from {
    opacity: 0;
    transform: translateY(20px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

@media (max-width: 768px) {
  .content {
    max-width: 90%;
    padding: 3rem 2rem;
  }

  .main-title {
    font-size: 1.8rem;
  }

  .subtitle {
    font-size: 1rem;
  }

  .quote-mark {
    font-size: 4rem;
  }

  .mini-image {
    inset: 0;
    width: 100%;
    height: 100%;
  }
}
</style>
