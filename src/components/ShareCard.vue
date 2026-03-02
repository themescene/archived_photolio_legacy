<script setup lang="ts">
import { computed } from 'vue'
import type { TemplateType } from '@/types'

interface Props {
  shareId: string
  title: string
  subtitle?: string
  body?: string
  templateType: TemplateType
  images: string[]
  qrDataUrl: string
  inviteType: 'view' | 'edit'
}

const props = defineProps<Props>()

const displayImages = computed(() => props.images.slice(0, 4))

type ThemeConfig = { bg: string; text: string; accent: string }

const THEMES: Record<TemplateType, ThemeConfig> = {
  food:          { bg: '#fdf6ec', text: '#8b4513', accent: '#d4a574' },
  work:          { bg: '#0f0f0f', text: '#ffffff', accent: '#ff0033' },
  sports:        { bg: '#0a0a1a', text: '#00ff87', accent: '#ff00ff' },
  entertainment: { bg: '#1a0a2e', text: '#ec4899', accent: '#a855f7' },
  hobby:         { bg: '#0f1729', text: '#6366f1', accent: '#8b5cf6' },
  reflection:    { bg: '#f8f9fa', text: '#374151', accent: '#a78bfa' },
  pixel_surf:    { bg: '#ffffff', text: '#1d2129', accent: '#4361ee' },
}

const theme = computed(() => THEMES[props.templateType])

const INVITE_TEXTS: Record<'view' | 'edit', [string, string]> = {
  view: ['扫码查看我的年度回忆 ✨', '愿我们都不负这一年时光。'],
  edit: ['邀你共创年度回忆，扫码加入编辑 ✨', '一起记录这一年，属于我们的故事。'],
}

const inviteLines = computed(() => INVITE_TEXTS[props.inviteType])
</script>

<template>
  <div class="share-card">
    <!-- 图片区：flex row，height 180px，最多 4 张等宽 -->
    <div v-if="displayImages.length > 0" class="image-section">
      <img
        v-for="(src, i) in displayImages"
        :key="i"
        :src="src"
        class="image-item"
        alt=""
      />
    </div>

    <!-- 文案区：根据 templateType 切换背景色 + 主字色 -->
    <div
      class="text-section"
      :style="{ background: theme.bg, color: theme.text }"
    >
      <h1 class="text-title">{{ title }}</h1>
      <div class="text-divider" :style="{ background: theme.accent }"></div>
      <h2 v-if="subtitle" class="text-subtitle">{{ subtitle }}</h2>
      <p v-if="body" class="text-body">{{ body }}</p>
    </div>

    <!-- 底部区：左邀请语 2 句 + 右 QR（128×128）+ 左下"片语 · 年度回忆" -->
    <div
      class="bottom-section"
      :style="{
        background: theme.bg,
        color: theme.text,
        borderTop: `1px solid ${theme.accent}44`,
      }"
    >
      <div class="bottom-left">
        <p class="invite-line">{{ inviteLines[0] }}</p>
        <p class="invite-line">{{ inviteLines[1] }}</p>
        <p class="branding">片语 · 年度回忆</p>
      </div>
      <div class="bottom-right">
        <img :src="qrDataUrl" width="128" height="128" alt="QR Code" />
      </div>
    </div>
  </div>
</template>

<style scoped>
.share-card {
  width: 750px;
  font-family: 'PingFang SC', 'Hiragino Sans GB', system-ui, sans-serif;
  overflow: hidden;
}

/* ── 图片区 ── */
.image-section {
  display: flex;
  height: 180px;
}

.image-item {
  flex: 1;
  min-width: 0;
  object-fit: cover;
}

/* ── 文案区 ── */
.text-section {
  padding: 32px 40px 24px;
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
  opacity: 0.85;
}

.text-body {
  font-size: 0.9rem;
  margin: 0;
  line-height: 1.7;
  opacity: 0.75;
  white-space: pre-wrap;
}

/* ── 底部区 ── */
.bottom-section {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 24px 40px;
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
}

.branding {
  margin: 16px 0 0;
  font-size: 0.8rem;
  opacity: 0.5;
}

.bottom-right {
  flex-shrink: 0;
}

.bottom-right img {
  display: block;
}
</style>
