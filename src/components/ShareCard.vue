<script setup lang="ts">
import { computed } from 'vue'
import type { TemplateType } from '@/types'

// 单个 episode 的展示数据
export interface EpisodeSlice {
  templateType: TemplateType
  images: string[]   // 已按 display_order 排好序的 URL 列表
  h1: string
  h2?: string
  body?: string
}

interface Props {
  episodes: EpisodeSlice[]   // 支持单 / 多 episode（合并报告）
  qrDataUrl: string
  inviteType: 'view' | 'edit'
  lang?: 'zh' | 'en'
}

const props = defineProps<Props>()

type ThemeConfig = { bg: string; text: string; accent: string }

const THEMES: Record<TemplateType, ThemeConfig> = {
  food:          { bg: '#f5f1e8', text: '#8b4513', accent: '#d4a574' },
  work:          { bg: '#fafafa', text: '#1a1a1a', accent: '#ff0033' },
  sports:        { bg: '#f7f7f7', text: '#1a1a1a', accent: '#10b981' },
  entertainment: { bg: '#ffffff', text: '#1a1a1a', accent: '#ec4899' },
  hobby:         { bg: '#fdfcf9', text: '#2a2a2a', accent: '#8b5cf6' },
  reflection:    { bg: '#f8f9fa', text: '#374151', accent: '#a78bfa' },
  pixel_surf:    { bg: '#ffffff', text: '#1d2129', accent: '#4361ee' },
  wooden_box:    { bg: '#2c1e12', text: '#c9a84c', accent: '#8b6914' },
  valentine:     { bg: '#fff0f3', text: '#be185d', accent: '#ec4899' },
  travel_vlog:   { bg: '#f8fafb', text: '#1a1a1a', accent: '#10b981' },
}

const INVITE_TEXTS: Record<'zh' | 'en', Record<'view' | 'edit', [string, string, string]>> = {
  zh: {
    view: ['扫码查看我们的共同时光', '点开链接，重温那些珍贵瞬间。', '画匣子 · 共同时光'],
    edit: ['邀你加入，一起记录共同时光', '扫码加入，留下你的故事。', '画匣子 · 共同时光'],
  },
  en: {
    view: ['Scan to view our shared moments', 'Tap the link to relive those memories.', 'Photolio · Shared Moments'],
    edit: ['Join me to co-create shared moments', 'Scan to join and add your story.', 'Photolio · Shared Moments'],
  },
}

const inviteLines = computed(() => INVITE_TEXTS[props.lang ?? 'zh'][props.inviteType])
</script>

<template>
  <div class="share-card">

    <!-- 每个 episode：图片（竖向全宽堆叠）+ 文案区 -->
    <template v-for="(ep, i) in episodes" :key="i">

      <!-- 图片区：每张图宽度撑满 750px，高度自然还原 -->
      <div v-if="ep.images.length > 0" class="images-section">
        <img
          v-for="(src, j) in ep.images"
          :key="j"
          :src="src"
          class="full-width-img"
          crossorigin="anonymous"
          alt=""
        />
      </div>

      <!-- 文案区：根据 templateType 切换背景色 + 主字色 -->
      <div
        class="text-section"
        :style="{ background: THEMES[ep.templateType].bg, color: THEMES[ep.templateType].text }"
      >
        <h1 class="text-title">{{ ep.h1 }}</h1>
        <div class="text-divider" :style="{ background: THEMES[ep.templateType].accent }"></div>
        <h2 v-if="ep.h2" class="text-subtitle">{{ ep.h2 }}</h2>
        <p v-if="ep.body" class="text-body">{{ ep.body }}</p>
      </div>

    </template>

    <!-- 底部区：整张长图唯一的 QR + 邀请语 -->
    <div class="bottom-section">
      <div class="bottom-left">
        <p class="invite-line">{{ inviteLines[0] }}</p>
        <p class="invite-line">{{ inviteLines[1] }}</p>
        <p class="branding">{{ inviteLines[2] }}</p>
      </div>
      <div class="bottom-right">
        <img :src="qrDataUrl" width="128" height="128" crossorigin="anonymous" alt="QR Code" />
      </div>
    </div>

  </div>
</template>

<style scoped>
.share-card {
  width: 750px;
  font-family: 'PingFang SC', 'Hiragino Sans GB', system-ui, sans-serif;
  background: #fff;
  /* 不限制高度，长度由内容决定 */
}

/* ── 图片区 ── */
.images-section {
  display: flex;
  flex-direction: column;  /* 竖向堆叠 */
}

.full-width-img {
  width: 100%;      /* 撑满 750px */
  height: auto;     /* 保持原始宽高比，不裁切 */
  display: block;
}

/* ── 文案区 ── */
.text-section {
  padding: 32px 40px 28px;
}

.text-title {
  font-size: 1.75rem;
  font-weight: 700;
  margin: 0 0 12px;
  line-height: 1.3;
}

.text-divider {
  height: 3px;
  width: 40px;
  border-radius: 2px;
  margin-bottom: 16px;
}

.text-subtitle {
  font-size: 1rem;
  font-weight: 500;
  margin: 0 0 12px;
  color: #6b7280;
}

.text-body {
  font-size: 0.9rem;
  margin: 0;
  line-height: 1.7;
  opacity: 0.75;
  white-space: pre-wrap;
}

/* ── 底部 QR 区（中性浅色，不受 episode 主题影响）── */
.bottom-section {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 28px 40px;
  background: #f8f9fa;
  border-top: 1px solid #e2e8f0;
}

.bottom-left {
  flex: 1;
  margin-right: 24px;
}

.invite-line {
  margin: 0 0 6px;
  font-size: 0.95rem;
  font-weight: 500;
  line-height: 1.5;
  color: #374151;
}

.branding {
  margin: 16px 0 0;
  font-size: 0.8rem;
  color: #9ca3af;
}

.bottom-right {
  flex-shrink: 0;
}

.bottom-right img {
  display: block;
}
</style>