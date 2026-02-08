<script setup lang="ts">
defineProps<{
  h1: string
  h3: string
  imageUrl: string
}>()
</script>

<template>
  <div class="card work-card">
    <!-- 背景图片 - 报纸拼贴感 -->
    <div class="background-image" :style="{ backgroundImage: `url(${imageUrl})` }"></div>

    <!-- 杂志风格装饰元素 -->
    <div class="magazine-elements">
      <div class="barcode"></div>
      <div class="date-stamp">{{ new Date().getFullYear() }}</div>
      <div class="issue-number">#ISSUE 001</div>
    </div>

    <!-- 文字内容区域 - 非对称布局 -->
    <div class="content">
      <div class="label-tag">WORK REPORT</div>
      <h1 class="main-title">{{ h1 }}</h1>
      <div class="red-line"></div>
      <p class="subtitle">{{ h3 }}</p>
      <div class="icon">💼</div>
    </div>
  </div>
</template>

<style scoped>
/* 社畜风/现代杂志 - 生存报告 */
@import url('https://fonts.googleapis.com/css2?family=Anton&family=Bebas+Neue&family=Roboto+Condensed:wght@700;900&display=swap');

.card {
  width: 100%;
  height: 100%;
  position: relative;
  display: flex;
  align-items: flex-end;
  justify-content: flex-start;
  overflow: hidden;
  background: #000;
}

.background-image {
  position: absolute;
  inset: 0;
  background-size: cover;
  background-position: center;
  filter: grayscale(0.7) contrast(1.3) brightness(0.4);
  clip-path: polygon(0 0, 70% 0, 50% 100%, 0 100%);
}

/* 杂志装饰元素 */
.magazine-elements {
  position: absolute;
  inset: 0;
  z-index: 1;
}

.barcode {
  position: absolute;
  top: 2rem;
  right: 2rem;
  width: 120px;
  height: 60px;
  background: linear-gradient(90deg,
    #fff 0%, #fff 8%, transparent 8%, transparent 12%,
    #fff 12%, #fff 15%, transparent 15%, transparent 18%,
    #fff 18%, #fff 22%, transparent 22%, transparent 28%,
    #fff 28%, #fff 30%, transparent 30%, transparent 35%,
    #fff 35%, #fff 40%, transparent 40%, transparent 45%,
    #fff 45%, #fff 48%, transparent 48%, transparent 52%,
    #fff 52%, #fff 58%, transparent 58%, transparent 62%,
    #fff 62%, #fff 65%, transparent 65%, transparent 70%,
    #fff 70%, #fff 75%, transparent 75%, transparent 80%,
    #fff 80%, #fff 85%, transparent 85%, transparent 90%,
    #fff 90%, #fff 100%);
  opacity: 0.9;
}

.date-stamp {
  position: absolute;
  top: 2rem;
  left: 2rem;
  font-family: 'Roboto Condensed', sans-serif;
  font-size: 4rem;
  font-weight: 900;
  color: #ff0033;
  opacity: 0.9;
  text-shadow: 2px 2px 0 #000;
}

.issue-number {
  position: absolute;
  bottom: 2rem;
  right: 2rem;
  font-family: 'Roboto Condensed', sans-serif;
  font-size: 0.9rem;
  font-weight: 700;
  color: #fff;
  background: #ff0033;
  padding: 0.5rem 1rem;
  letter-spacing: 0.1em;
}

/* 内容区域 */
.content {
  position: relative;
  z-index: 2;
  padding: 3rem;
  max-width: 65%;
  background: linear-gradient(135deg, rgba(0, 0, 0, 0.85), rgba(20, 20, 20, 0.9));
  backdrop-filter: blur(10px);
  border-top: 4px solid #ff0033;
}

.label-tag {
  font-family: 'Roboto Condensed', sans-serif;
  font-size: 0.8rem;
  font-weight: 700;
  color: #ff0033;
  letter-spacing: 0.2em;
  margin-bottom: 1rem;
  text-transform: uppercase;
}

.main-title {
  font-family: 'Anton', 'Bebas Neue', impact, sans-serif;
  font-size: 4rem;
  font-weight: 400;
  color: #fff;
  line-height: 0.95;
  letter-spacing: 0.05em;
  text-transform: uppercase;
  margin-bottom: 1rem;
  text-shadow: 4px 4px 0 rgba(255, 0, 51, 0.3);
}

.red-line {
  width: 100px;
  height: 6px;
  background: #ff0033;
  margin: 1.5rem 0;
  box-shadow: 0 0 10px rgba(255, 0, 51, 0.5);
}

.subtitle {
  font-family: 'Roboto Condensed', sans-serif;
  font-size: 1.2rem;
  color: #e0e0e0;
  line-height: 1.6;
  font-weight: 400;
  margin-bottom: 2rem;
}

.icon {
  font-size: 2.5rem;
  opacity: 0.8;
  filter: grayscale(1) brightness(2);
}

@media (max-width: 768px) {
  .background-image {
    clip-path: polygon(0 0, 100% 0, 100% 60%, 0 50%);
  }

  .content {
    max-width: 100%;
    padding: 2rem 1.5rem;
  }

  .main-title {
    font-size: 2.5rem;
  }

  .subtitle {
    font-size: 1rem;
  }

  .date-stamp {
    font-size: 2.5rem;
  }

  .barcode {
    width: 80px;
    height: 40px;
  }
}
</style>
