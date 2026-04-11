<script setup lang="ts">
import { ref, computed, onMounted } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import { useThemeStore } from '@/stores/theme'
import { useAuthStore } from '@/stores/auth'
import { useLangStore } from '@/stores/lang'
import { API_BASE } from '@/constants/api'
import CollectionCard from '@/components/CollectionCard.vue'
import type { GroupMemory } from '@/types'

const props = defineProps<{ groupId: string }>()

const router = useRouter()
const route = useRoute()
const themeStore = useThemeStore()
const authStore = useAuthStore()
const langStore = useLangStore()
const t = (key: Parameters<typeof langStore.t>[0]) => langStore.t(key)
const tf = (key: Parameters<typeof langStore.tf>[0], ...args: (string | number)[]) => langStore.tf(key, ...args)

// 群组名称：从路由 query.name 取，兜底用 groupId
const groupName = computed(() => (route.query.name as string) || props.groupId)

const memories = ref<GroupMemory[]>([])
const loading = ref(false)
const errorMsg = ref('')

// 人数上限编辑
const showMaxMembersEditor = ref(false)
const maxMembersInput = ref<string>('')
const savingMax = ref(false)

const memberCount = computed(() => memories.value.length)

const fetchMemories = async () => {
  loading.value = true
  errorMsg.value = ''
  try {
    const res = await fetch(`${API_BASE}/group/${props.groupId}/memories`)
    if (!res.ok) throw new Error(t('sm_load_failed'))
    const json = await res.json()
    memories.value = json.data?.memories || []
  } catch (e) {
    console.warn('获取群组画匣子失败', e)
    errorMsg.value = t('gv_load_failed')
  } finally {
    loading.value = false
  }
}

const saveMaxMembers = async () => {
  savingMax.value = true
  try {
    const val = maxMembersInput.value.trim()
    const maxMembers = val === '' || val === '0' ? null : parseInt(val)
    const res = await fetch(`${API_BASE}/group/${props.groupId}/max-members`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${authStore.token}`
      },
      body: JSON.stringify({ max_members: maxMembers })
    })
    if (!res.ok) throw new Error(t('sm_save_failed'))
    showMaxMembersEditor.value = false
  } catch (e: any) {
    alert(e.message || t('sm_save_failed'))
  } finally {
    savingMax.value = false
  }
}

onMounted(fetchMemories)
</script>

<template>
  <div class="group-view-root" :class="themeStore.isDark ? 'is-dark' : 'is-light'">
    <!-- 顶部导航 -->
    <header class="group-header">
      <button class="back-btn" @click="router.back()">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
          <polyline points="15 18 9 12 15 6"/>
        </svg>
      </button>
      <div class="group-header-info">
        <h2 class="group-title">{{ groupName }}</h2>
        <span class="member-count-label">{{ tf('gv_member_count', memberCount) }}</span>
      </div>
      <button
        v-if="authStore.isLoggedIn"
        class="edit-limit-btn"
        @click="showMaxMembersEditor = !showMaxMembersEditor"
        :title="t('gv_edit_limit_title')"
      >
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/>
          <circle cx="9" cy="7" r="4"/>
          <path d="M23 21v-2a4 4 0 0 0-3-3.87"/>
          <path d="M16 3.13a4 4 0 0 1 0 7.75"/>
        </svg>
      </button>
    </header>

    <!-- 人数上限编辑区 -->
    <div v-if="showMaxMembersEditor" class="max-members-editor">
      <label class="max-label">{{ t('gv_max_limit_label') }}</label>
      <div class="max-input-row">
        <input
          v-model="maxMembersInput"
          type="number"
          min="1"
          :placeholder="t('sm_no_limit')"
          class="max-input"
        />
        <button class="max-save-btn" @click="saveMaxMembers" :disabled="savingMax">
          {{ savingMax ? t('sm_saving') : t('gv_save_btn') }}
        </button>
        <button class="max-cancel-btn" @click="showMaxMembersEditor = false">{{ t('btn_cancel') }}</button>
      </div>
    </div>

    <!-- 画匣子列表 -->
    <main class="group-content">
      <div v-if="loading" class="loading-hint">{{ t('sm_loading') }}</div>
      <div v-else-if="errorMsg" class="error-hint">{{ errorMsg }}</div>
      <div v-else-if="memories.length === 0" class="empty-hint">{{ t('gv_empty') }}</div>
      <div v-else class="memories-list">
        <div
          v-for="memory in memories"
          :key="memory.share_id"
          class="memory-card-wrap"
        >
          <CollectionCard
            :title="memory.title"
            :subtitle="tf('play_chapter_label', memory.chapter_index, memory.author_name)"
            :cover-image="memory.cover_url"
            @click="router.push(`/share/${memory.share_id}`)"
          />
        </div>
      </div>
    </main>
  </div>
</template>

<style scoped>
.group-view-root {
  min-height: 100vh;
  padding: 0;
}

.is-dark.group-view-root {
  background: #0f0f0f;
  color: #f0f0f0;
}

.is-light.group-view-root {
  background: #f5f5f5;
  color: #1a1a1a;
}

/* 顶部 header */
.group-header {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  padding: 1rem 1.25rem;
  border-bottom: 1px solid;
}

.is-dark .group-header {
  border-color: rgba(255,255,255,0.1);
}

.is-light .group-header {
  border-color: rgba(0,0,0,0.08);
}

.back-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 2rem;
  height: 2rem;
  border-radius: 50%;
  border: none;
  cursor: pointer;
  background: transparent;
  flex-shrink: 0;
  transition: background 0.2s;
}

.is-dark .back-btn { color: #f0f0f0; }
.is-dark .back-btn:hover { background: rgba(255,255,255,0.1); }
.is-light .back-btn { color: #1a1a1a; }
.is-light .back-btn:hover { background: rgba(0,0,0,0.06); }

.group-header-info {
  flex: 1;
  display: flex;
  align-items: center;
  gap: 0.6rem;
  min-width: 0;
}

.group-title {
  font-size: 1.1rem;
  font-weight: 700;
  margin: 0;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.member-count-label {
  font-size: 0.8rem;
  padding: 0.15rem 0.5rem;
  border-radius: 999px;
  flex-shrink: 0;
}

.is-dark .member-count-label {
  background: rgba(255,255,255,0.12);
  color: rgba(255,255,255,0.7);
}

.is-light .member-count-label {
  background: rgba(0,0,0,0.08);
  color: rgba(0,0,0,0.55);
}

.edit-limit-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 2rem;
  height: 2rem;
  border-radius: 50%;
  border: none;
  cursor: pointer;
  background: transparent;
  flex-shrink: 0;
  transition: background 0.2s;
}

.is-dark .edit-limit-btn { color: rgba(255,255,255,0.6); }
.is-dark .edit-limit-btn:hover { background: rgba(255,255,255,0.1); }
.is-light .edit-limit-btn { color: rgba(0,0,0,0.45); }
.is-light .edit-limit-btn:hover { background: rgba(0,0,0,0.06); }

/* 人数上限编辑 */
.max-members-editor {
  padding: 0.75rem 1.25rem;
  border-bottom: 1px solid;
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}

.is-dark .max-members-editor { border-color: rgba(255,255,255,0.08); background: rgba(255,255,255,0.04); }
.is-light .max-members-editor { border-color: rgba(0,0,0,0.06); background: rgba(0,0,0,0.03); }

.max-label {
  font-size: 0.82rem;
  opacity: 0.6;
}

.max-input-row {
  display: flex;
  gap: 0.5rem;
  align-items: center;
}

.max-input {
  width: 6rem;
  padding: 0.35rem 0.6rem;
  border-radius: 8px;
  border: 1px solid;
  font-size: 0.9rem;
  background: transparent;
}

.is-dark .max-input { border-color: rgba(255,255,255,0.2); color: #f0f0f0; }
.is-light .max-input { border-color: rgba(0,0,0,0.2); color: #1a1a1a; }

.max-save-btn, .max-cancel-btn {
  padding: 0.35rem 0.8rem;
  border-radius: 8px;
  border: none;
  cursor: pointer;
  font-size: 0.85rem;
  transition: opacity 0.2s;
}

.max-save-btn {
  background: #c8a876;
  color: #1a1a1a;
  font-weight: 600;
}

.max-save-btn:disabled { opacity: 0.5; }

.is-dark .max-cancel-btn { background: rgba(255,255,255,0.1); color: #f0f0f0; }
.is-light .max-cancel-btn { background: rgba(0,0,0,0.08); color: #1a1a1a; }

/* 内容区 */
.group-content {
  padding: 1.25rem;
  max-width: 600px;
  margin: 0 auto;
}

.loading-hint, .error-hint, .empty-hint {
  text-align: center;
  padding: 3rem 0;
  opacity: 0.5;
  font-size: 0.95rem;
}

.memories-list {
  display: flex;
  flex-direction: column;
  gap: 0.85rem;
}

.memory-card-wrap {
  cursor: pointer;
}
</style>
