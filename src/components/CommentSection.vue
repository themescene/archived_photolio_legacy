<script setup lang="ts">
import { ref, onMounted, computed, watch } from 'vue'
import { useAuthStore } from '@/stores/auth'
import { useThemeStore } from '@/stores/theme'
import { useLangStore } from '@/stores/lang'
import type { Comment } from '@/types'
import { API_BASE } from '@/constants/api'

const props = defineProps<{
  shareId: string
}>()

const authStore = useAuthStore()
const themeStore = useThemeStore()
const langStore = useLangStore()
const t = (key: Parameters<typeof langStore.t>[0]) => langStore.t(key)
const tf = (key: Parameters<typeof langStore.tf>[0], ...args: (string | number)[]) => langStore.tf(key, ...args)

const comments = ref<Comment[]>([])
const isLoading = ref(false)
const isSubmitting = ref(false)
const submitError = ref('')

// 输入状态
const inputContent = ref('')
const inputAuthorName = ref('')
const showForm = ref(false)

// Draft caching
const draftKey = computed(() => `comment_draft_${props.shareId}`)

const defaultAuthorName = computed(
  () => authStore.user?.default_display_name || authStore.user?.username || ''
)

const fetchComments = async () => {
  isLoading.value = true
  try {
    const res = await fetch(`${API_BASE}/share/${props.shareId}/comments`)
    const j = await res.json()
    if (j.status === 'success') {
      comments.value = j.data.comments || []
    }
  } catch { /* silent */ } finally {
    isLoading.value = false
  }
}

const openForm = () => {
  if (!authStore.isLoggedIn) {
    alert(t('comment_login_required'))
    return
  }
  inputAuthorName.value = defaultAuthorName.value
  showForm.value = true
}

const clearDraft = () => {
  localStorage.removeItem(draftKey.value)
}

const submitComment = async () => {
  if (!inputContent.value.trim()) {
    submitError.value = t('comment_content_required')
    return
  }
  isSubmitting.value = true
  submitError.value = ''
  const tok = localStorage.getItem('auth_token')
  try {
    const res = await fetch(`${API_BASE}/share/${props.shareId}/comments`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${tok || ''}`
      },
      body: JSON.stringify({
        content: inputContent.value.trim(),
        author_display_name: inputAuthorName.value.trim() || defaultAuthorName.value,
        media_urls: [],
      })
    })
    const j = await res.json()
    if (j.status === 'success') {
      comments.value.push(j.data.comment)
      inputContent.value = ''
      showForm.value = false
      clearDraft()
    } else {
      submitError.value = j.message || t('comment_send_failed')
    }
  } catch {
    submitError.value = t('comment_network_error')
  } finally {
    isSubmitting.value = false
  }
}

const formatTime = (iso: string) => {
  const d = new Date(iso)
  const now = new Date()
  const diffMs = now.getTime() - d.getTime()
  const diffMin = Math.floor(diffMs / 60000)
  if (diffMin < 1) return t('time_just_now')
  if (diffMin < 60) return tf('time_min_ago', diffMin)
  const diffH = Math.floor(diffMin / 60)
  if (diffH < 24) return tf('time_hour_ago', diffH)
  const diffD = Math.floor(diffH / 24)
  if (diffD < 30) return tf('time_day_ago', diffD)
  return d.toLocaleDateString(langStore.lang === 'en' ? 'en-US' : 'zh-CN', { month: 'short', day: 'numeric' })
}

// Save draft to localStorage whenever content changes
watch(inputContent, (val) => {
  if (val.trim()) {
    localStorage.setItem(draftKey.value, JSON.stringify({
      content: val,
      authorName: inputAuthorName.value,
    }))
  } else {
    clearDraft()
  }
})

onMounted(() => {
  fetchComments()
  // Restore draft if any
  try {
    const saved = localStorage.getItem(draftKey.value)
    if (saved) {
      const { content, authorName } = JSON.parse(saved)
      if (content) inputContent.value = content
      if (authorName) inputAuthorName.value = authorName
    }
  } catch { /* ignore */ }
})
</script>

<template>
  <div class="comment-section" :class="themeStore.isDark ? 'is-dark' : 'is-light'">
    <div class="comment-header">
      <span class="comment-title">{{ t('comment_title') }} {{ comments.length > 0 ? `(${comments.length})` : '' }}</span>
      <button class="comment-add-btn" @click="showForm ? (showForm = false) : openForm()">
        {{ showForm ? t('comment_collapse') : t('comment_add_btn') }}
      </button>
    </div>

    <!-- 评论表单 -->
    <Transition name="form-slide">
      <div v-if="showForm" class="comment-form">
        <input
          v-model="inputAuthorName"
          class="form-input name-input"
          :placeholder="t('comment_name_placeholder')"
          maxlength="20"
        />
        <textarea
          v-model="inputContent"
          class="form-input content-input"
          :placeholder="t('comment_placeholder')"
          rows="3"
          maxlength="500"
        />
        <div class="form-actions">
          <span v-if="submitError" class="submit-error">{{ submitError }}</span>
          <button
            class="submit-btn"
            @click="submitComment"
            :disabled="isSubmitting"
          >{{ isSubmitting ? t('comment_submitting') : t('comment_submit') }}</button>
        </div>
      </div>
    </Transition>

    <!-- 评论列表 -->
    <div v-if="isLoading" class="comment-loading">{{ t('comment_loading') }}</div>
    <div v-else-if="comments.length === 0 && !showForm" class="comment-empty">
      {{ t('comment_empty') }}
    </div>
    <div v-else class="comment-list">
      <div v-for="cmt in comments" :key="cmt.comment_id" class="comment-item">
        <div class="comment-meta">
          <span class="comment-author">{{ cmt.author_display_name }}</span>
          <span class="comment-time">{{ formatTime(cmt.created_at) }}</span>
        </div>
        <p v-if="cmt.content" class="comment-content">{{ cmt.content }}</p>
      </div>
    </div>
  </div>
</template>

<style scoped>
.comment-section {
  background: rgba(248, 249, 250, 0.98);
  border-top: 1px solid rgba(0, 0, 0, 0.06);
  padding: 1rem;
  min-height: 80px;
}

.comment-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 0.75rem;
}

.comment-title {
  font-size: 0.88rem;
  font-weight: 600;
  color: #374151;
  letter-spacing: 0.03em;
}

.comment-add-btn {
  font-size: 0.8rem;
  padding: 0.3rem 0.75rem;
  background: rgba(102, 126, 234, 0.1);
  border: 1px solid rgba(102, 126, 234, 0.3);
  color: rgba(67, 97, 238, 0.9);
  border-radius: 20px;
  cursor: pointer;
  transition: all 0.2s;
}
.comment-add-btn:hover { background: rgba(102, 126, 234, 0.2); }

/* 表单 */
.comment-form {
  background: rgba(0, 0, 0, 0.03);
  border: 1px solid rgba(0, 0, 0, 0.08);
  border-radius: 12px;
  padding: 0.75rem;
  margin-bottom: 0.75rem;
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}

.form-input {
  background: #ffffff;
  border: 1px solid rgba(0, 0, 0, 0.12);
  border-radius: 8px;
  color: #374151;
  font-size: 0.88rem;
  padding: 0.5rem 0.75rem;
  outline: none;
  resize: none;
  font-family: inherit;
  transition: border-color 0.2s;
}
.form-input:focus { border-color: rgba(102, 126, 234, 0.5); }
.form-input::placeholder { color: rgba(0, 0, 0, 0.3); }
.name-input { font-size: 0.82rem; }
.content-input { min-height: 72px; }

.form-actions {
  display: flex;
  align-items: center;
  gap: 0.5rem;
}
.submit-error {
  flex: 1;
  font-size: 0.78rem;
  color: #dc2626;
}
.submit-btn {
  margin-left: auto;
  padding: 0.4rem 1rem;
  background: rgba(102, 126, 234, 0.85);
  border: none;
  border-radius: 8px;
  color: white;
  font-size: 0.85rem;
  font-weight: 600;
  cursor: pointer;
  transition: opacity 0.2s;
}
.submit-btn:hover:not(:disabled) { opacity: 0.85; }
.submit-btn:disabled { opacity: 0.4; cursor: not-allowed; }

/* 评论列表 */
.comment-loading {
  text-align: center;
  color: rgba(0, 0, 0, 0.35);
  font-size: 0.82rem;
  padding: 1rem 0;
}
.comment-empty {
  text-align: center;
  color: rgba(0, 0, 0, 0.35);
  font-size: 0.82rem;
  padding: 0.5rem 0 1rem;
}
.comment-list {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
}
.comment-item {
  background: rgba(0, 0, 0, 0.02);
  border: 1px solid rgba(0, 0, 0, 0.06);
  border-radius: 10px;
  padding: 0.65rem 0.75rem;
}
.comment-meta {
  display: flex;
  align-items: baseline;
  gap: 0.5rem;
  margin-bottom: 0.3rem;
}
.comment-author {
  font-size: 0.82rem;
  font-weight: 600;
  color: rgba(67, 97, 238, 0.85);
}
.comment-time {
  font-size: 0.72rem;
  color: rgba(0, 0, 0, 0.35);
}
.comment-content {
  font-size: 0.88rem;
  color: rgba(55, 65, 81, 0.85);
  line-height: 1.55;
  margin: 0;
  white-space: pre-wrap;
  word-break: break-word;
}

/* 过渡 */
.form-slide-enter-active, .form-slide-leave-active {
  transition: all 0.25s ease;
  overflow: hidden;
}
.form-slide-enter-from, .form-slide-leave-to {
  opacity: 0;
  max-height: 0;
  padding-top: 0;
  padding-bottom: 0;
  margin-bottom: 0;
}
.form-slide-enter-to, .form-slide-leave-from {
  opacity: 1;
  max-height: 400px;
}

/* ====== Dark mode ====== */
.comment-section.is-dark {
  background: rgba(26, 28, 32, 0.98);
  border-top-color: rgba(255, 255, 255, 0.06);
}
.comment-section.is-dark .comment-title {
  color: #c8ccd0;
}
.comment-section.is-dark .comment-add-btn {
  background: rgba(102, 126, 234, 0.15);
  border-color: rgba(102, 126, 234, 0.35);
  color: rgba(130, 155, 255, 0.9);
}
.comment-section.is-dark .comment-add-btn:hover {
  background: rgba(102, 126, 234, 0.25);
}
.comment-section.is-dark .comment-form {
  background: rgba(255, 255, 255, 0.04);
  border-color: rgba(255, 255, 255, 0.08);
}
.comment-section.is-dark .form-input {
  background: rgba(255, 255, 255, 0.06);
  border-color: rgba(255, 255, 255, 0.1);
  color: #d0d4d8;
}
.comment-section.is-dark .form-input:focus {
  border-color: rgba(102, 126, 234, 0.5);
}
.comment-section.is-dark .form-input::placeholder {
  color: rgba(255, 255, 255, 0.25);
}
.comment-section.is-dark .submit-btn {
  background: rgba(102, 126, 234, 0.7);
}
.comment-section.is-dark .comment-loading,
.comment-section.is-dark .comment-empty {
  color: rgba(255, 255, 255, 0.3);
}
.comment-section.is-dark .comment-item {
  background: rgba(255, 255, 255, 0.03);
  border-color: rgba(255, 255, 255, 0.06);
}
.comment-section.is-dark .comment-author {
  color: rgba(130, 155, 255, 0.85);
}
.comment-section.is-dark .comment-time {
  color: rgba(255, 255, 255, 0.3);
}
.comment-section.is-dark .comment-content {
  color: rgba(200, 204, 210, 0.85);
}
</style>
