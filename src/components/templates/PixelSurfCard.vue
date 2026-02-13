<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted } from 'vue'
import { useLightbox } from '@/composables/useLightbox'
import avatarSvg from '@/assets/user-avatar.svg?url'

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
const isLandscape = ref(window.innerWidth > window.innerHeight)
const handleResize = () => { isLandscape.value = window.innerWidth > window.innerHeight }
onMounted(() => window.addEventListener('resize', handleResize))
onUnmounted(() => window.removeEventListener('resize', handleResize))
const { isOpen: lbOpen, imgSrc: lbSrc, imgStyle: lbStyle, open: openLb, close: closeLb, onWheel: lbWheel, onTouchStart: lbTouchStart, onTouchMove: lbTouchMove, onTouchEnd: lbTouchEnd, onDblClick: lbDblClick } = useLightbox()

const comments = [
  { user: '小明', time: '1小时前', text: '很棒的分享！对我启发很大。' },
  { user: '小华', time: '30分钟前', text: '受益匪浅，感谢你的整理与总结。' }
]
</script>

<template>
  <div class="card forum-card" :class="isLandscape ? 'landscape' : 'portrait'">
    <!-- 横屏：图片左，帖子内容右 -->
    <template v-if="isLandscape">
      <div class="image-section" @click="openLb(currentImage)">
        <img :src="currentImage" class="card-img" alt="" loading="lazy" />
        <div class="zoom-hint">🔍</div>
      </div>
      <div class="text-section">
        <div class="post-inner">
          <aside class="post-aside">
            <div class="avatar" :style="{ backgroundImage: `url(${avatarSvg})` }"></div>
            <div class="user-meta">
              <div class="username">匿名用户</div>
              <div class="post-time">2小时前</div>
            </div>
          </aside>
          <div class="post-main">
            <header class="post-header"><h1 class="post-title">{{ h1 }}</h1></header>
            <div class="post-body">
              <p v-if="subtitle" class="post-text">{{ subtitle }}</p>
              <p v-if="body" class="post-body-text">{{ body }}</p>
            </div>
            <footer class="post-footer">
              <div class="actions">
                <button class="btn like">赞</button>
                <button class="btn reply">回复</button>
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
        <slot name="controls" />
      </div>
    </template>

    <!-- 竖屏：帖子风格，图片在内容里 -->
    <template v-else>
      <div class="post-portrait">
        <aside class="post-aside">
          <div class="avatar" :style="{ backgroundImage: `url(${avatarSvg})` }"></div>
          <div class="user-meta">
            <div class="username">匿名用户</div>
            <div class="post-time">2小时前</div>
          </div>
        </aside>
        <div class="post-main">
          <header class="post-header"><h1 class="post-title">{{ h1 }}</h1></header>
          <div class="post-body">
            <p v-if="subtitle" class="post-text">{{ subtitle }}</p>
            <p v-if="body" class="post-body-text">{{ body }}</p>
            <!-- 图片在帖子内容里，可点击放大 -->
            <div v-if="currentImage" class="post-image-wrap" @click="openLb(currentImage)">
              <img :src="currentImage" class="post-img" alt="" loading="lazy" />
              <div class="zoom-hint">🔍</div>
            </div>
          </div>
          <footer class="post-footer">
            <div class="actions">
              <button class="btn like">赞</button>
              <button class="btn reply">回复</button>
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
      <slot name="controls" />
    </template>
  </div>

  <Teleport to="body">
    <div v-if="lbOpen" class="lightbox" @click="closeLb()" @wheel.prevent="lbWheel"
      @touchstart="lbTouchStart" @touchmove.prevent="lbTouchMove" @touchend="lbTouchEnd">
      <img :src="lbSrc" class="lb-img" :style="lbStyle" @click.stop @touchend.stop @dblclick="lbDblClick" />
      <button class="lb-close" style="pointer-events:none">✕</button>
    </div>
  </Teleport>
</template>

<style scoped>
.card {
  width: 100%;
  background: #f3f6fb;
  font-family: 'Inter', system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif;
}

/* 横屏 */
.landscape { display: flex; flex-direction: row; height: 100%; }
.landscape .image-section { flex: 0 0 55%; height: 100%; }
.landscape .text-section { flex: 1; height: 100%; overflow-y: auto; padding: 1rem; display: flex; flex-direction: column; }

.image-section { position: relative; overflow: hidden; cursor: pointer; }
.card-img { width: 100%; height: 100%; object-fit: cover; display: block; }
.zoom-hint {
  position: absolute; bottom: 0.5rem; right: 0.5rem;
  background: rgba(0,0,0,0.45); color: #fff; border-radius: 50%;
  width: 28px; height: 28px; display: flex; align-items: center; justify-content: center;
  font-size: 0.75rem; opacity: 0.7; transition: opacity 0.2s;
}
.image-section:hover .zoom-hint { opacity: 1; }

/* 横屏帖子内容 */
.post-inner {
  background: #fff; border: 1px solid #e6e9ee; border-radius: 8px;
  box-shadow: 0 4px 12px rgba(20,30,50,0.05);
  display: flex; gap: 0.75rem; padding: 0.75rem; flex: 1;
}

/* 竖屏 */
.portrait { display: flex; flex-direction: column; min-height: 100vh; }
.post-portrait {
  background: #fff; border: 1px solid #e6e9ee; border-radius: 8px; margin: 0.75rem;
  flex: 1;
  box-shadow: 0 4px 12px rgba(20,30,50,0.05);
  display: flex; gap: 0.75rem; padding: 0.75rem;
}

.post-aside {
  width: 80px; flex-shrink: 0;
  display: flex; flex-direction: column; align-items: center; gap: 0.4rem; padding: 0.25rem 0;
}
.avatar {
  width: 56px; height: 56px; border-radius: 8px;
  background-size: cover; background-position: center;
  border: 1px solid #e6e9ee;
}
.user-meta { text-align: center; color: #6b7280; }
.username { font-weight: 600; color: #111827; font-size: 0.8rem; }
.post-time { font-size: 0.72rem; }

.post-main { flex: 1; display: flex; flex-direction: column; gap: 0.6rem; min-width: 0; }
.post-header { border-bottom: 1px solid #eef2f6; padding-bottom: 0.4rem; }
.post-title { margin: 0; font-size: 1.1rem; color: #0f172a; line-height: 1.4; }
.post-body { color: #334155; font-size: 0.92rem; line-height: 1.6; }
.post-text { margin: 0 0 0.5rem; }
.post-body-text { margin: 0 0 0.5rem; color: #64748b; font-size: 0.88rem; }

.post-image-wrap {
  position: relative; cursor: pointer; overflow: hidden;
  border-radius: 6px; border: 1px solid #e6eef8;
  margin-top: 0.5rem;
}
.post-img { width: 100%; height: auto; display: block; }
.post-image-wrap .zoom-hint { color: #fff; background: rgba(0,0,0,0.45); }
.post-image-wrap:hover .zoom-hint { opacity: 1; }

.post-footer { display: flex; justify-content: space-between; align-items: center; padding-top: 0.4rem; border-top: 1px solid #eef2f6; }
.actions { display: flex; gap: 0.4rem; }
.btn { background: transparent; border: 1px solid #e2e8f0; padding: 0.3rem 0.55rem; border-radius: 6px; cursor: pointer; font-size: 0.82rem; color: #0f172a; }
.btn:hover { background: #f1f5f9; }
.counts { color: #6b7280; font-size: 0.82rem; }

.comments { display: flex; flex-direction: column; gap: 0.5rem; }
.comment { display: flex; gap: 0.5rem; align-items: flex-start; }
.c-avatar { width: 32px; height: 32px; border-radius: 6px; background-size: cover; background-position: center; border: 1px solid #eef2f6; flex-shrink: 0; }
.c-body { background: #f8fafc; padding: 0.4rem 0.6rem; border-radius: 6px; flex: 1; }
.c-head { font-size: 0.78rem; color: #111827; margin-bottom: 0.2rem; }
.c-user { font-weight: 600; margin-right: 0.4rem; }
.c-time { color: #6b7280; }
.c-text { color: #334155; font-size: 0.85rem; }

.lightbox { position: fixed; inset: 0; background: rgba(0,0,0,0.92); z-index: 9999; display: flex; align-items: center; justify-content: center; touch-action: none; }
.lb-img { object-fit: contain; max-width: 95vw; max-height: 95vh; display: block; }
.lb-close { position: fixed; top: 1rem; right: 1rem; width: 36px; height: 36px; background: rgba(255,255,255,0.15); border: 1px solid rgba(255,255,255,0.3); color: #fff; border-radius: 50%; font-size: 1rem; cursor: pointer; display: flex; align-items: center; justify-content: center; z-index: 10000; }
.lb-close:hover { background: rgba(255,255,255,0.25); }
</style>
