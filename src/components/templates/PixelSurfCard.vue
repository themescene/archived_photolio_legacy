<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted } from 'vue'
import avatarSvg from '@/assets/user-avatar.svg?url'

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

const comments = [
  { user: '小明', time: '1小时前', text: '很棒的分享！对我启发很大。' },
  { user: '小华', time: '30分钟前', text: '受益匪浅，感谢你的整理与总结。' }
]
</script>

<template>
  <div class="card forum-card" :class="{ landscape: isLandscape, portrait: !isLandscape }">
    <div class="post">
      <aside class="post-aside">
        <div class="avatar" :style="{ backgroundImage: `url(${avatarSvg})` }"></div>
        <div class="user-meta">
          <div class="username">匿名用户</div>
          <div class="post-time">2 小时前</div>
        </div>
      </aside>

      <div class="post-main">
        <header class="post-header">
          <h1 class="post-title">{{ h1 }}</h1>
        </header>

        <div class="post-body">
          <p class="post-text">{{ subtitle }}</p>
          <p v-if="body" class="post-body-text">{{ body }}</p>
          <div v-if="currentImage" class="post-image" :style="{ backgroundImage: `url(${currentImage})` }"></div>
        </div>

        <footer class="post-footer">
          <div class="actions">
            <button class="btn like">赞</button>
            <button class="btn reply">回复</button>
            <button class="btn share">分享</button>
          </div>
          <div class="counts">12 赞 · 3 回复</div>
        </footer>

        <section class="comments">
          <div class="comment" v-for="(c, idx) in comments" :key="idx">
            <div class="c-avatar" :style="{ backgroundImage: `url(${avatarSvg})` }"></div>
            <div class="c-body">
              <div class="c-head"><span class="c-user">{{ c.user }}</span> · <span class="c-time">{{ c.time }}</span></div>
              <div class="c-text">{{ c.text }}</div>
            </div>
          </div>
        </section>
      </div>
    </div>
  </div>
</template>

<style scoped>
/* 论坛 / 帖子风格 */
@import url('https://fonts.googleapis.com/css2?family=Inter:wght@300;400;600&display=swap');

.card {
  width: 100%;
  height: 100%;
  box-sizing: border-box;
  padding: 1.5rem;
  display: flex;
  align-items: center;
  justify-content: center;
  background: #f3f6fb;
  font-family: 'Inter', system-ui, -apple-system, 'Segoe UI', Roboto, 'Helvetica Neue', Arial;
  overflow: hidden;
}

.post {
  width: 100%;
  max-width: min(90%, 900px);
  max-height: min(90%, 800px);
  background: #ffffff;
  border: 1px solid #e6e9ee;
  border-radius: 8px;
  box-shadow: 0 6px 18px rgba(20, 30, 50, 0.06);
  display: flex;
  gap: 1rem;
  padding: 1rem;
  overflow-y: auto;
  overflow-x: hidden;
}

.post-aside {
  width: 110px;
  flex-shrink: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.5rem;
  padding: 0.5rem 0.25rem;
}

.avatar {
  width: 72px;
  height: 72px;
  border-radius: 8px;
  background-size: cover;
  background-position: center;
  background-repeat: no-repeat;
  border: 1px solid #e6e9ee;
}

.user-meta {
  text-align: center;
  color: #6b7280;
  font-size: 0.85rem;
}

.username { font-weight: 600; color: #111827; }
.post-time { font-size: 0.8rem; }

.post-main { flex: 1; display: flex; flex-direction: column; gap: 0.75rem; }

.post-header { border-bottom: 1px solid #eef2f6; padding-bottom: 0.5rem; }
.post-title { margin: 0; font-size: 1.25rem; color: #0f172a; }

.post-body { color: #334155; font-size: 1rem; line-height: 1.6; }
.post-text { margin: 0 0 0.75rem 0; }
.post-body-text { margin: 0.5rem 0 0.75rem 0; color: #64748b; font-size: 0.95rem; }

.post-image {
  width: 100%;
  aspect-ratio: 1 / 1;
  height: auto;
  background-size: contain;
  background-position: center;
  background-repeat: no-repeat;
  background-color: #f8fafc;
  border-radius: 6px;
  border: 1px solid #e6eef8;
}

.post-footer { display: flex; justify-content: space-between; align-items: center; gap: 1rem; padding-top: 0.5rem; border-top: 1px solid #eef2f6; }
.actions { display: flex; gap: 0.5rem; }
.btn { background: transparent; border: 1px solid #e2e8f0; padding: 0.4rem 0.65rem; border-radius: 6px; cursor: pointer; font-size: 0.9rem; color: #0f172a; }
.btn:hover { background: #f1f5f9; }

.counts { color: #6b7280; font-size: 0.9rem; }

.comments { margin-top: 0.75rem; display: flex; flex-direction: column; gap: 0.6rem; }
.comment { display: flex; gap: 0.6rem; align-items: flex-start; }
.c-avatar { width: 40px; height: 40px; border-radius: 6px; background-size: cover; background-position: center; border: 1px solid #eef2f6; }
.c-body { background: #f8fafc; padding: 0.5rem 0.75rem; border-radius: 6px; flex: 1; }
.c-head { font-size: 0.85rem; color: #111827; margin-bottom: 0.25rem; }
.c-user { font-weight: 600; margin-right: 0.5rem; }
.c-time { color: #6b7280; font-weight: 400; }
.c-text { color: #334155; font-size: 0.95rem; }

@media (max-width: 768px) {
  .post {
    flex-direction: column;
    padding: 0.75rem;
    max-width: 95%;
    max-height: 95%;
  }
  .post-aside { flex-direction: row; width: 100%; gap: 0.75rem; align-items: center; }
  .avatar { width: 52px; height: 52px; }
  .post-image { aspect-ratio: 1 / 1; height: auto; }
}
</style>
