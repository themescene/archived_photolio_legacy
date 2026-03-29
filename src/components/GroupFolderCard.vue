<script setup lang="ts">
import { computed, ref, onMounted, onUnmounted, nextTick } from 'vue'
import { useRouter } from 'vue-router'
import { useThemeStore } from '@/stores/theme'
import { API_BASE } from '@/constants/api'
import type { GroupInfo } from '@/types'

interface MemberInfo {
  share_id: string
  user_id: string
  author_name: string
  avatar_url: string
  title: string
}

const props = defineProps<{
  group: GroupInfo
}>()

const emit = defineEmits<{
  share: [groupId: string]
  delete: [groupId: string]
}>()

const themeStore = useThemeStore()
const router = useRouter()

/** 人数标签 */
const memberLabel = computed(() => {
  const n = props.group.member_count
  const m = props.group.max_members
  return m != null ? `${n}/${m}人` : `${n}人`
})

/* ── 成员浮窗 ── */
const showMemberPopover = ref(false)
const members = ref<MemberInfo[]>([])
const membersLoading = ref(false)
const membersLoaded = ref(false)
const memberBtnRef = ref<HTMLButtonElement | null>(null)
const popoverStyle = ref<Record<string, string>>({})

function updatePopoverPosition() {
  if (!memberBtnRef.value) return
  const rect = memberBtnRef.value.getBoundingClientRect()
  popoverStyle.value = {
    position: 'fixed',
    top: `${rect.bottom + 8}px`,
    right: `${window.innerWidth - rect.right}px`,
    zIndex: '9999',
  }
}

async function onMemberClick(e: MouseEvent) {
  e.stopPropagation()
  showMemberPopover.value = !showMemberPopover.value

  if (showMemberPopover.value) {
    await nextTick()
    updatePopoverPosition()
  }

  if (!membersLoaded.value && !membersLoading.value) {
    membersLoading.value = true
    try {
      const res = await fetch(`${API_BASE}/group/${props.group.group_id}/members`)
      const json = await res.json()
      if (json.status === 'success') {
        members.value = json.data.members || []
      }
      membersLoaded.value = true
    } catch {
      // silent
    } finally {
      membersLoading.value = false
    }
  }
}

function onClickOutside(e: MouseEvent) {
  if (!showMemberPopover.value) return
  const target = e.target as HTMLElement
  if (memberBtnRef.value?.contains(target)) return
  // Check if click is inside the popover (teleported to body)
  if (target.closest('.member-popover-teleport')) return
  showMemberPopover.value = false
}

onMounted(() => {
  document.addEventListener('click', onClickOutside, true)
})
onUnmounted(() => {
  document.removeEventListener('click', onClickOutside, true)
})

function getInitial(name: string) {
  return (name || '?').charAt(0).toUpperCase()
}

function goToGroup() {
  if (showMemberPopover.value) return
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

    <!-- 内容区 -->
    <div class="card-content">
      <div class="card-text-group">
        <span class="folder-icon"><SvgIcon name="folder" size="1.2em" /></span>
        <h3 class="card-title">{{ group.group_name }}</h3>
      </div>
    </div>

    <!-- 操作按钮栏 -->
    <div class="card-actions-bar">
      <button ref="memberBtnRef" class="card-action-btn card-member-btn" @click="onMemberClick">
        {{ memberLabel }}
      </button>
      <button class="card-action-btn card-share-btn" @click="onShare">分享</button>
      <button class="card-action-btn card-delete-btn" @click="onDelete">删除</button>
    </div>
  </div>

  <!-- 成员浮窗 Teleport 到 body，避免被卡片 overflow/opacity 影响 -->
  <Teleport to="body">
    <Transition name="popover-fade">
      <div
        v-if="showMemberPopover"
        class="member-popover-teleport"
        :class="themeStore.isDark ? 'is-dark' : 'is-light'"
        :style="popoverStyle"
        @click.stop
      >
        <div class="popover-header">
          <span class="popover-title">作者</span>
          <button class="popover-close" @click="showMemberPopover = false">×</button>
        </div>
        <div class="popover-body">
          <div v-if="membersLoading" class="popover-loading">加载中…</div>
          <template v-else-if="members.length">
            <div v-for="m in members" :key="m.share_id" class="member-row">
              <div v-if="m.avatar_url" class="member-avatar">
                <img :src="m.avatar_url" alt="" />
              </div>
              <div v-else class="member-avatar member-avatar--initial">
                {{ getInitial(m.author_name) }}
              </div>
              <div class="member-info">
                <span class="member-name">{{ m.author_name }}</span>
                <span v-if="m.title" class="member-title">{{ m.title }}</span>
              </div>
            </div>
          </template>
          <div v-else class="popover-empty">暂无成员</div>
        </div>
      </div>
    </Transition>
  </Teleport>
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

/* 内容区 */
.card-content {
  position: relative;
  z-index: 3;
  display: flex;
  align-items: center;
  height: 100%;
  padding: 0 1.5rem;
  color: white;
}

.card-text-group {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  max-width: 70%;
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

/* ── 操作按钮栏（与"我的画匣子" card-actions-bar 风格一致） ── */
.card-actions-bar {
  position: absolute;
  bottom: 12px;
  right: 16px;
  display: flex;
  gap: 8px;
  z-index: 5;
}

.card-action-btn {
  padding: 7px 16px;
  border-radius: 8px;
  font-size: 0.8rem;
  font-weight: 500;
  border: none;
  cursor: pointer;
  backdrop-filter: blur(6px);
  -webkit-backdrop-filter: blur(6px);
  transition: background 0.15s;
  -webkit-tap-highlight-color: transparent;
  min-width: 52px;
  text-align: center;
}

/* 人数按钮 */
.is-dark .card-member-btn { background: rgba(255,255,255,0.18); color: #fff; }
.is-dark .card-member-btn:active { background: rgba(255,255,255,0.28); }
.is-light .card-member-btn { background: rgba(255,255,255,0.82); color: #333; box-shadow: 0 1px 4px rgba(0,0,0,0.12); }
.is-light .card-member-btn:active { background: rgba(240,240,240,0.95); }

/* 分享按钮 */
.is-dark .card-share-btn { background: rgba(255,255,255,0.18); color: #fff; }
.is-dark .card-share-btn:active { background: rgba(255,255,255,0.28); }
.is-light .card-share-btn { background: rgba(255,255,255,0.82); color: #333; box-shadow: 0 1px 4px rgba(0,0,0,0.12); }
.is-light .card-share-btn:active { background: rgba(240,240,240,0.95); }

/* 删除按钮 */
.is-dark .card-delete-btn { background: rgba(255,80,80,0.22); color: #ffaaaa; }
.is-dark .card-delete-btn:active { background: rgba(255,80,80,0.4); }
.is-light .card-delete-btn { background: rgba(255,255,255,0.82); color: #cc3333; box-shadow: 0 1px 4px rgba(0,0,0,0.12); }
.is-light .card-delete-btn:active { background: rgba(255,220,220,0.95); }
</style>

<!-- 浮窗样式不能 scoped，因为 Teleport 到 body -->
<style>
.member-popover-teleport {
  min-width: 200px;
  max-width: 280px;
  border-radius: 12px;
  overflow: hidden;
  box-shadow: 0 8px 32px rgba(0,0,0,0.18);
  pointer-events: auto;
}

.member-popover-teleport.is-dark {
  background: rgba(30, 30, 35, 0.96);
  border: 1px solid rgba(255,255,255,0.1);
}

.member-popover-teleport.is-light {
  background: rgba(255, 255, 255, 0.98);
  border: 1px solid rgba(0,0,0,0.08);
}

.member-popover-teleport .popover-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 10px 14px 6px;
}

.member-popover-teleport .popover-title {
  font-size: 0.8rem;
  font-weight: 600;
}

.member-popover-teleport.is-dark .popover-title { color: rgba(255,255,255,0.7); }
.member-popover-teleport.is-light .popover-title { color: #6b7280; }

.member-popover-teleport .popover-close {
  background: none;
  border: none;
  font-size: 1.1rem;
  cursor: pointer;
  padding: 0 2px;
  line-height: 1;
}

.member-popover-teleport.is-dark .popover-close { color: rgba(255,255,255,0.5); }
.member-popover-teleport.is-light .popover-close { color: #9ca3af; }

.member-popover-teleport .popover-body {
  padding: 4px 14px 12px;
  max-height: 240px;
  overflow-y: auto;
}

.member-popover-teleport .popover-loading,
.member-popover-teleport .popover-empty {
  font-size: 0.8rem;
  padding: 8px 0;
}

.member-popover-teleport.is-dark .popover-loading,
.member-popover-teleport.is-dark .popover-empty { color: rgba(255,255,255,0.5); }
.member-popover-teleport.is-light .popover-loading,
.member-popover-teleport.is-light .popover-empty { color: #9ca3af; }

.member-popover-teleport .member-row {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 6px 0;
}

.member-popover-teleport .member-avatar {
  width: 32px;
  height: 32px;
  border-radius: 50%;
  overflow: hidden;
  flex-shrink: 0;
}

.member-popover-teleport .member-avatar img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.member-popover-teleport .member-avatar--initial {
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 0.85rem;
  font-weight: 600;
}

.member-popover-teleport.is-dark .member-avatar--initial {
  background: rgba(255,255,255,0.15);
  color: rgba(255,255,255,0.8);
}

.member-popover-teleport.is-light .member-avatar--initial {
  background: #e5e7eb;
  color: #4b5563;
}

.member-popover-teleport .member-info {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.member-popover-teleport .member-name {
  font-size: 0.875rem;
  font-weight: 500;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.member-popover-teleport.is-dark .member-name { color: #fff; }
.member-popover-teleport.is-light .member-name { color: #1f2937; }

.member-popover-teleport .member-title {
  font-size: 0.75rem;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.member-popover-teleport.is-dark .member-title { color: rgba(255,255,255,0.45); }
.member-popover-teleport.is-light .member-title { color: #9ca3af; }

/* 浮窗过渡动画 */
.popover-fade-enter-active,
.popover-fade-leave-active {
  transition: opacity 0.15s ease, transform 0.15s ease;
}
.popover-fade-enter-from,
.popover-fade-leave-to {
  opacity: 0;
  transform: translateY(-4px);
}
</style>
