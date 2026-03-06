<script setup lang="ts">
import { computed } from 'vue'
import { useRouter } from 'vue-router'
import { useThemeStore } from '@/stores/theme'
import type { GroupInfo } from '@/types'

const props = defineProps<{
  group: GroupInfo
}>()

const emit = defineEmits<{
  share: [groupId: string]
  delete: [groupId: string]
}>()

const themeStore = useThemeStore()
const router = useRouter()

/** 人数标签：有上限显示 (N/M)，无上限显示 (N) */
const memberLabel = computed(() => {
  const n = props.group.member_count
  const m = props.group.max_members
  return m != null ? `(${n}/${m})` : `(${n})`
})

function goToGroup() {
  router.push({ path: `/group/${props.group.group_id}`, query: { name: props.group.group_name } })
}

function onShare(e: MouseEvent) {
  e.stopPropagation()
  emit('share', props.group.group_id)
}

function onDelete(e: MouseEvent) {
  e.stopPropagation()
  emit('delete', props.group.group_id)
}
</script>

<template>
  <div
    class="group-folder-card"
    :class="themeStore.isDark ? 'is-dark' : 'is-light'"
    @click="goToGroup"
  >
    <!-- 背景图 -->
    <div v-if="group.cover_url" class="card-bg-image">
      <img :src="group.cover_url" alt="封面" loading="lazy" />
    </div>
    <div v-else class="card-bg-fallback"></div>

    <!-- 渐变蒙版 -->
    <div class="card-gradient-mask"></div>

    <!-- 人数标签（右上角） -->
    <div class="member-label">{{ memberLabel }}</div>

    <!-- 内容区 -->
    <div class="card-content">
      <div class="card-text-group">
        <!-- 文件夹图标 -->
        <span class="folder-icon">📁</span>
        <h3 class="card-title">{{ group.group_name }}</h3>
      </div>

      <!-- 操作按钮 -->
      <div class="card-actions">
        <button class="action-btn" @click="onShare" title="分享邀请链接">
          <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/>
            <line x1="8.59" y1="13.51" x2="15.42" y2="17.49"/><line x1="15.41" y1="6.51" x2="8.59" y2="10.49"/>
          </svg>
        </button>
        <button
          v-if="group.my_role === 'creator'"
          class="action-btn action-btn--delete"
          @click="onDelete"
          title="删除群组"
        >
          <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/>
            <path d="M10 11v6"/><path d="M14 11v6"/><path d="M9 6V4h6v2"/>
          </svg>
        </button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.group-folder-card {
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

.group-folder-card:hover {
  opacity: 0.85;
}

.is-dark.group-folder-card:hover {
  border-color: rgba(255, 255, 255, 0.2);
}

.is-light.group-folder-card:hover {
  border-color: rgba(0, 0, 0, 0.1);
}

.group-folder-card:active {
  opacity: 0.7;
}

.is-dark.group-folder-card {
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.4);
}

.is-light.group-folder-card {
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.1);
}

/* 背景图 */
.card-bg-image {
  position: absolute;
  inset: 0;
  z-index: 1;
}

.card-bg-image img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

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

/* 渐变蒙版 */
.card-gradient-mask {
  position: absolute;
  inset: 0;
  z-index: 2;
  background: linear-gradient(to right, rgba(0, 0, 0, 0.75) 0%, rgba(0, 0, 0, 0.45) 50%, transparent 100%);
}

/* 人数标签 */
.member-label {
  position: absolute;
  top: 0.6rem;
  right: 0.75rem;
  z-index: 4;
  font-size: 0.78rem;
  font-weight: 600;
  color: rgba(255, 255, 255, 0.9);
  background: rgba(0, 0, 0, 0.35);
  padding: 0.15rem 0.45rem;
  border-radius: 999px;
  backdrop-filter: blur(4px);
}

/* 内容区 */
.card-content {
  position: relative;
  z-index: 3;
  display: flex;
  align-items: center;
  justify-content: space-between;
  height: 100%;
  padding: 0 1rem 0 1.5rem;
  color: white;
}

.card-text-group {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  max-width: 65%;
}

.folder-icon {
  font-size: 1.25rem;
  flex-shrink: 0;
}

.card-title {
  font-size: 1.125rem;
  font-weight: 700;
  line-height: 1.4;
  word-break: break-word;
  text-shadow: 0 2px 4px rgba(0, 0, 0, 0.3);
  margin: 0;
}

/* 操作按钮区 */
.card-actions {
  display: flex;
  gap: 0.35rem;
  flex-shrink: 0;
}

.action-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 2rem;
  height: 2rem;
  border-radius: 50%;
  border: none;
  background: rgba(255, 255, 255, 0.15);
  color: white;
  cursor: pointer;
  transition: background 0.2s;
  backdrop-filter: blur(4px);
}

.action-btn:hover {
  background: rgba(255, 255, 255, 0.3);
}

.action-btn--delete:hover {
  background: rgba(220, 38, 38, 0.5);
}
</style>
