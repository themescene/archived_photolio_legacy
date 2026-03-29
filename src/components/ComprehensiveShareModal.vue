<script setup lang="ts">
/**
 * ComprehensiveShareModal.vue
 * 综合分享弹窗：邀 TA 共创 + 邀 TA 查看 + 我的署名
 */
import { ref, computed, onMounted, toRef } from 'vue'
import { useAuthStore } from '@/stores/auth'
import { useShareExport } from '@/composables/useShareExport'
import { API_BASE } from '@/constants/api'
import type { AnnualReportData } from '@/types'

const props = defineProps<{
  shareId: string
  shareUrl: string
  report: AnnualReportData | null
  loading?: boolean
}>()

const emit = defineEmits<{
  close: []
}>()

const authStore = useAuthStore()

// ========== 邀 TA 共创 ==========
const inviteCode = ref('')
const inviteLoading = ref(false)
const inviteError = ref('')
const editCopySuccess = ref(false)

const inviteLink = computed(() =>
  inviteCode.value
    ? `${window.location.origin}/share/${props.shareId}/${inviteCode.value}`
    : ''
)

const generateInviteLink = async () => {
  const token = localStorage.getItem('auth_token')
  if (!token) {
    inviteError.value = '请先登录后再生成邀请链接'
    return
  }

  inviteLoading.value = true
  inviteError.value = ''
  inviteCode.value = ''

  try {
    const res = await fetch(`${API_BASE}/share/${props.shareId}/invite`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ max_editors: null }),
    })
    const j = await res.json()
    if (j.status === 'success') {
      inviteCode.value = j.data.code
    } else {
      inviteError.value = j.message || '生成失败'
    }
  } catch {
    inviteError.value = '网络错误，请稍后重试'
  } finally {
    inviteLoading.value = false
  }
}

// ========== 邀 TA 查看 ==========
const viewLink = computed(() => `${window.location.origin}${props.shareUrl}`)
const viewCopySuccess = ref(false)

// ========== 导出功能 ==========
const { isExporting, exportShare } = useShareExport({
  shareId: computed(() => props.shareId),
  report: toRef(props, 'report'),
})

const downloadEditImage = async () => {
  if (!inviteLink.value || props.loading || !props.report) return
  await exportShare('edit', inviteLink.value)
}

const downloadViewImage = async () => {
  if (props.loading || !props.report) return
  await exportShare('view', viewLink.value)
}

const copyEditLink = async () => {
  if (!inviteLink.value) return
  try {
    await navigator.clipboard.writeText(inviteLink.value)
    editCopySuccess.value = true
    setTimeout(() => { editCopySuccess.value = false }, 2000)
  } catch {
    const input = document.createElement('input')
    input.value = inviteLink.value
    document.body.appendChild(input)
    input.select()
    document.execCommand('copy')
    document.body.removeChild(input)
    editCopySuccess.value = true
    setTimeout(() => { editCopySuccess.value = false }, 2000)
  }
}

const copyViewLink = async () => {
  try {
    await navigator.clipboard.writeText(viewLink.value)
    viewCopySuccess.value = true
    setTimeout(() => { viewCopySuccess.value = false }, 2000)
  } catch {
    const input = document.createElement('input')
    input.value = viewLink.value
    document.body.appendChild(input)
    input.select()
    document.execCommand('copy')
    document.body.removeChild(input)
    viewCopySuccess.value = true
    setTimeout(() => { viewCopySuccess.value = false }, 2000)
  }
}

// ========== 我的署名 ==========
const authorDisplayName = ref('')
const authorNameSaving = ref(false)
const authorNameSuccess = ref(false)
const authorNameError = ref('')

const fetchShareInfo = async () => {
  try {
    const res = await fetch(`${API_BASE}/share/${props.shareId}`)
    const j = await res.json()
    if (j.status === 'success') {
      authorDisplayName.value = j.data.author_display_name || ''
    }
  } catch { /* ignore */ }
}

const saveAuthorName = async () => {
  const tok = localStorage.getItem('auth_token')
  if (!tok) return
  authorNameSaving.value = true
  authorNameSuccess.value = false
  authorNameError.value = ''
  try {
    const res = await fetch(`${API_BASE}/share/${props.shareId}/author-name`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${tok}` },
      body: JSON.stringify({ author_display_name: authorDisplayName.value.trim() })
    })
    const j = await res.json()
    if (j.status === 'success') {
      authorNameSuccess.value = true
      setTimeout(() => { authorNameSuccess.value = false }, 2000)
    } else {
      authorNameError.value = j.message || '保存失败'
    }
  } catch {
    authorNameError.value = '网络错误'
  } finally {
    authorNameSaving.value = false
  }
}

onMounted(() => {
  generateInviteLink()
  fetchShareInfo()
})
</script>

<template>
  <div class="modal-overlay" @click.self="emit('close')">
    <div class="modal-card">
      <div class="modal-header">
        <h3>分享设置</h3>
        <button @click="emit('close')" class="close-btn"><SvgIcon name="close" size="1em" /></button>
      </div>

      <div class="modal-body">
        <!-- 报告加载提示 -->
        <div v-if="loading && !report" class="report-loading">
          <div class="spinner"></div>
          <p>正在加载画匣子数据...</p>
        </div>

        <template v-else>
        <!-- ========== 邀 TA 共创回忆 ========== -->
        <div class="share-module">
          <h4 class="module-title">邀 TA 共创回忆</h4>

          <template v-if="inviteLoading">
            <div class="loading-state">
              <div class="spinner"></div>
              <p>正在生成邀请链接...</p>
            </div>
          </template>

          <template v-else-if="inviteError">
            <div class="error-state">
              <p class="error-text">{{ inviteError }}</p>
              <button @click="generateInviteLink" class="retry-btn">重试</button>
            </div>
          </template>

          <template v-else-if="inviteLink">
            <button
              @click="downloadEditImage"
              class="action-btn primary-btn"
              :disabled="isExporting || loading || !report"
            >
              {{ isExporting ? '生成中…' : '查看共创邀请长图' }}
            </button>

            <div class="link-row">
              <input
                :value="inviteLink"
                readonly
                class="link-input"
                @click="($event.target as HTMLInputElement).select()"
              />
              <button @click="copyEditLink" class="copy-btn">
                {{ editCopySuccess ? '已复制!' : '复制' }}
              </button>
            </div>
          </template>
        </div>

        <div class="module-divider"></div>

        <!-- ========== 邀 TA 查看回忆 ========== -->
        <div class="share-module">
          <h4 class="module-title">邀 TA 查看回忆</h4>

          <button
            @click="downloadViewImage"
            class="action-btn secondary-btn"
            :disabled="isExporting || loading || !report"
          >
            {{ isExporting ? '生成中…' : '查看分享长图' }}
          </button>

          <div class="link-row">
            <input
              :value="viewLink"
              readonly
              class="link-input"
              @click="($event.target as HTMLInputElement).select()"
            />
            <button @click="copyViewLink" class="copy-btn">
              {{ viewCopySuccess ? '已复制!' : '复制' }}
            </button>
          </div>
        </div>

        <div class="module-divider"></div>

        <!-- ========== 我的署名 ========== -->
        <div class="share-module" v-if="authStore.isLoggedIn">
          <h4 class="module-title">我的署名</h4>
          <p class="module-hint">群组画匣子模式下播放时显示此名称；留空则显示用户名</p>

          <div class="author-row">
            <input
              class="author-input"
              v-model="authorDisplayName"
              placeholder="留空则显示用户名"
              maxlength="30"
            />
            <button class="save-btn" @click="saveAuthorName" :disabled="authorNameSaving">
              {{ authorNameSaving ? '保存中...' : '保存' }}
            </button>
          </div>

          <p v-if="authorNameError" class="error-msg">{{ authorNameError }}</p>
          <p v-if="authorNameSuccess" class="success-msg"><SvgIcon name="check" size="1em" /> 已更新</p>
        </div>
        </template>
      </div>
    </div>
  </div>
</template>

<style scoped>
.modal-overlay {
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, 0.7);
  z-index: 300;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 1.5rem;
  backdrop-filter: blur(4px);
}

.modal-card {
  background: rgba(30, 30, 30, 0.98);
  border: 1px solid rgba(255, 255, 255, 0.12);
  border-radius: 16px;
  width: 100%;
  max-width: 540px;
  max-height: 90vh;
  overflow: hidden;
  display: flex;
  flex-direction: column;
  backdrop-filter: blur(16px);
}

.modal-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 1.25rem 1.5rem;
  border-bottom: 1px solid rgba(255, 255, 255, 0.08);
  flex-shrink: 0;
}

.modal-header h3 {
  font-size: 1.1rem;
  font-weight: 600;
  color: white;
  margin: 0;
}

.close-btn {
  background: none;
  border: none;
  color: rgba(255, 255, 255, 0.6);
  font-size: 1.2rem;
  cursor: pointer;
  padding: 0.25rem 0.5rem;
  transition: color 0.2s;
}

.close-btn:hover {
  color: white;
}

.modal-body {
  padding: 1.5rem;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 1.5rem;
}

/* ========== 分享模块 ========== */
.share-module {
  display: flex;
  flex-direction: column;
  gap: 1rem;
}

.module-title {
  font-size: 1rem;
  font-weight: 600;
  color: white;
  margin: 0;
}

.module-hint {
  font-size: 0.85rem;
  color: rgba(255, 255, 255, 0.55);
  margin: 0;
  line-height: 1.5;
}

.module-divider {
  height: 1px;
  background: rgba(255, 255, 255, 0.08);
}

/* ========== 按钮 ========== */
.action-btn {
  width: 100%;
  padding: 0.75rem 1.25rem;
  border-radius: 10px;
  font-size: 0.95rem;
  font-weight: 600;
  cursor: pointer;
  border: none;
  transition: all 0.2s ease;
}

.primary-btn {
  background: rgba(102, 126, 234, 0.8);
  color: white;
}

.primary-btn:hover:not(:disabled) {
  background: rgba(102, 126, 234, 1);
  transform: translateY(-1px);
}

.secondary-btn {
  background: rgba(80, 200, 120, 0.7);
  color: white;
}

.secondary-btn:hover:not(:disabled) {
  background: rgba(80, 200, 120, 0.9);
  transform: translateY(-1px);
}

.action-btn:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}

/* ========== 链接输入 ========== */
.link-row {
  display: flex;
  gap: 0.75rem;
  align-items: center;
}

.link-input {
  flex: 1;
  padding: 0.65rem 1rem;
  background: rgba(255, 255, 255, 0.08);
  border: 1px solid rgba(255, 255, 255, 0.15);
  border-radius: 8px;
  color: white;
  font-size: 0.85rem;
  outline: none;
  transition: all 0.2s;
}

.link-input:focus {
  background: rgba(255, 255, 255, 0.12);
  border-color: rgba(102, 126, 234, 0.5);
}

.copy-btn {
  padding: 0.65rem 1.25rem;
  background: rgba(255, 255, 255, 0.1);
  border: 1px solid rgba(255, 255, 255, 0.2);
  color: white;
  border-radius: 8px;
  cursor: pointer;
  font-size: 0.85rem;
  font-weight: 500;
  white-space: nowrap;
  transition: all 0.2s ease;
}

.copy-btn:hover {
  background: rgba(255, 255, 255, 0.2);
}

/* ========== 署名输入 ========== */
.author-row {
  display: flex;
  gap: 0.75rem;
  align-items: center;
}

.author-input {
  flex: 1;
  padding: 0.65rem 1rem;
  background: rgba(255, 255, 255, 0.08);
  border: 1px solid rgba(255, 255, 255, 0.15);
  border-radius: 8px;
  color: white;
  font-size: 0.9rem;
  outline: none;
  transition: all 0.2s;
}

.author-input:focus {
  background: rgba(255, 255, 255, 0.12);
  border-color: rgba(102, 126, 234, 0.5);
}

.save-btn {
  padding: 0.65rem 1.25rem;
  background: rgba(102, 126, 234, 0.7);
  border: 1px solid rgba(102, 126, 234, 0.8);
  color: white;
  border-radius: 8px;
  cursor: pointer;
  font-size: 0.85rem;
  font-weight: 500;
  white-space: nowrap;
  transition: all 0.2s ease;
}

.save-btn:hover:not(:disabled) {
  background: rgba(102, 126, 234, 0.9);
}

.save-btn:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}

/* ========== 加载和错误状态 ========== */
.report-loading {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 3rem 1rem;
  gap: 1rem;
}

.loading-state,
.error-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 1.5rem 1rem;
  gap: 1rem;
}

.spinner {
  width: 32px;
  height: 32px;
  border: 3px solid rgba(255, 255, 255, 0.1);
  border-top-color: rgba(102, 126, 234, 0.8);
  border-radius: 50%;
  animation: spin 0.8s linear infinite;
}

@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}

.loading-state p {
  color: rgba(255, 255, 255, 0.7);
  font-size: 0.9rem;
  margin: 0;
}

.report-loading p {
  color: rgba(255, 255, 255, 0.7);
  font-size: 0.9rem;
  margin: 0;
}

.error-text {
  color: #ff6b6b;
  font-size: 0.9rem;
  text-align: center;
  margin: 0;
}

.retry-btn {
  padding: 0.5rem 1.5rem;
  background: rgba(102, 126, 234, 0.6);
  border: 1px solid rgba(102, 126, 234, 0.8);
  color: white;
  border-radius: 8px;
  cursor: pointer;
  font-size: 0.85rem;
  font-weight: 500;
  transition: all 0.2s ease;
}

.retry-btn:hover {
  background: rgba(102, 126, 234, 0.8);
}

.error-msg {
  color: #ff6b6b;
  font-size: 0.85rem;
  margin: 0;
}

.success-msg {
  color: #50c878;
  font-size: 0.85rem;
  margin: 0;
}
</style>
