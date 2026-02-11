<script setup lang="ts">
import { useThemeStore } from '@/stores/theme'

const themeStore = useThemeStore()

interface Props {
  title: string
  subtitle?: string
  coverImage?: string
}

defineProps<Props>()
</script>

<template>
  <div
    class="collection-card-root"
    :class="themeStore.isDark ? 'is-dark' : 'is-light'"
  >
    <!-- 背景图片（如果有） -->
    <div v-if="coverImage" class="card-bg-image">
      <img
        :src="coverImage"
        alt="封面"
        loading="lazy"
      />
    </div>
    <!-- 背景色块（无图时fallback） -->
    <div v-else class="card-bg-fallback"></div>

    <!-- 渐变蒙版确保文字可见 -->
    <div class="card-gradient-mask"></div>

    <!-- 内容 -->
    <div class="card-content">
      <div class="card-text-group">
        <h3 class="card-title">{{ title }}</h3>
        <span v-if="subtitle" class="card-subtitle">{{ subtitle }}</span>
      </div>
      <svg class="card-arrow" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M8.25 4.5l7.5 7.5-7.5 7.5"/>
      </svg>
    </div>
  </div>
</template>

<style scoped>
.collection-card-root {
  display: block;
  position: relative;
  width: 100%;
  height: 7rem;
  border-radius: 20px;
  overflow: hidden;
  cursor: pointer;
  transition: all 0.25s ease;
  border: 2px solid transparent;
}

.collection-card-root:hover {
  /* 去掉卡顿的 scale，改用边框和亮度 */
  opacity: 0.85;
}

.is-dark .collection-card-root:hover {
  border-color: rgba(255, 255, 255, 0.2);
}

.is-light .collection-card-root:hover {
  border-color: rgba(0, 0, 0, 0.1);
}

.collection-card-root:active {
  opacity: 0.7;
}

/* 背景图片容器 */
.card-bg-image {
  position: absolute;
  inset: 0;
  z-index: 1;
}

.card-bg-image img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  /* 移除缩放动画以提升性能 */
}

/* fallback 背景色 */
.card-bg-fallback {
  position: absolute;
  inset: 0;
  z-index: 1;
}

.is-dark .card-bg-fallback {
  background: rgba(255, 255, 255, 0.08);
}

.is-light .card-bg-fallback {
  background: #e8e8e8;
}

/* 阴影效果 */
.is-dark.collection-card-root {
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.4);
}

.is-light.collection-card-root {
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.1);
}

/* 渐变蒙版 */
.card-gradient-mask {
  position: absolute;
  inset: 0;
  z-index: 2;
  background: linear-gradient(to right, rgba(0, 0, 0, 0.75) 0%, rgba(0, 0, 0, 0.45) 50%, transparent 100%);
}

/* 内容区域 */
.card-content {
  position: relative;
  z-index: 3;
  display: flex;
  align-items: center;
  justify-content: space-between;
  height: 100%;
  padding: 0 1.5rem;
  color: white;
}

/* 文字区域 */
.card-text-group {
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: 0.25rem;
  max-width: 70%;
}

.card-title {
  font-size: 1.125rem;
  font-weight: 700;
  line-height: 1.4;
  word-break: break-word;
  text-shadow: 0 2px 4px rgba(0, 0, 0, 0.3);
  margin: 0;
  transition: text-shadow 0.2s ease;
}

.collection-card-root:hover .card-title {
  /* 去掉字号放大，改用阴影增强 */
  text-shadow: 0 3px 6px rgba(0, 0, 0, 0.5);
}

.card-subtitle {
  font-size: 0.875rem;
  font-weight: 400;
  opacity: 0.9;
  text-shadow: 0 1px 2px rgba(0, 0, 0, 0.2);
  margin: 0;
}

/* 箭头 */
.card-arrow {
  width: 1.25rem;
  height: 1.25rem;
  color: rgba(255, 255, 255, 0.6);
  transition: transform 0.3s ease;
  flex-shrink: 0;
}

.collection-card-root:hover .card-arrow {
  transform: translateX(4px);
}
</style>
