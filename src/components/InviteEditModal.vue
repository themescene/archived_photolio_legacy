<script setup lang="ts">
/**
 * InviteEditModal.vue
 * 邀 TA 共创弹窗：下载邀请编辑二维码图片 + 复制邀请编辑链接
 */
import { ref, computed, onMounted, toRef } from 'vue'
import { useShareExport } from '@/composables/useShareExport'
import { useLangStore } from '@/stores/lang'
import { API_BASE } from '@/constants/api'
import type { AnnualReportData } from '@/types'

const props = defineProps<{
  shareId: string
  report: AnnualReportData | null
}>()

const emit = defineEmits<{
  close: []
}>()

const langStore = useLangStore()
const t = (key: Parameters<typeof langStore.t>[0]) => langStore.t(key)

const inviteCode = ref('')
const inviteLoading = ref(false)
const inviteError = ref('')
const copySuccess = ref(false)

const inviteLink = computed(() =>
  inviteCode.value
    ? `${window.location.origin}/share/${props.shareId}/${inviteCode.value}`
    : ''
)

// 调试：查看接收到的数据
console.log('InviteEditModal - Report:', props.report)
console.log('InviteEditModal - Episodes:', props.report?.episodes)

// 导出功能 - 将 props.report 转换为 ref
const { isExporting, exportShare } = useShareExport({
  shareId: computed(() => props.shareId),
  report: toRef(props, 'report'),
})

const generateInviteLink = async () => {
  const token = localStorage.getItem('auth_token')
  if (!token) {
    inviteError.value = t('invite_login_required')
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
      inviteError.value = j.message || t('invite_gen_failed')
    }
  } catch {
    inviteError.value = t('share_network_retry')
  } finally {
    inviteLoading.value = false
  }
}

const downloadShareImage = async () => {
  if (!inviteLink.value) return
  await exportShare('edit', inviteLink.value)
}

const copyLink = async () => {
  if (!inviteLink.value) return
  try {
    await navigator.clipboard.writeText(inviteLink.value)
    copySuccess.value = true
    setTimeout(() => {
      copySuccess.value = false
    }, 2000)
  } catch {
    const input = document.createElement('input')
    input.value = inviteLink.value
    document.body.appendChild(input)
    input.select()
    document.execCommand('copy')
    document.body.removeChild(input)
    copySuccess.value = true
    setTimeout(() => {
      copySuccess.value = false
    }, 2000)
  }
}

onMounted(() => {
  generateInviteLink()
})
</script>

<template>
  <div class="modal-overlay" @click.self="emit('close')">
    <div class="modal-card">
      <div class="modal-header">
        <h3>{{ t('invite_edit_title') }}</h3>
        <button @click="emit('close')" class="close-btn"><SvgIcon name="close" size="1em" /></button>
      </div>

      <div class="modal-body">
        <!-- 加载中 -->
        <div v-if="inviteLoading" class="loading-state">
          <div class="spinner"></div>
          <p>{{ t('invite_generating') }}</p>
        </div>

        <!-- 错误提示 -->
        <div v-else-if="inviteError" class="error-state">
          <p class="error-text">{{ inviteError }}</p>
          <button @click="generateInviteLink" class="retry-btn">{{ t('play_retry') }}</button>
        </div>

        <!-- 成功生成链接 -->
        <template v-else-if="inviteLink">
          <!-- 第一行：下载分享图片 -->
          <div class="action-row">
            <button
              @click="downloadShareImage"
              class="action-btn primary-btn"
              :disabled="isExporting"
            >
              {{ isExporting ? t('invite_exporting') : t('invite_download') }}
            </button>
          </div>

          <!-- 第二行：复制邀请链接 -->
          <div class="action-row">
            <input
              :value="inviteLink"
              readonly
              class="link-input"
              @click="($event.target as HTMLInputElement).select()"
            />
            <button @click="copyLink" class="copy-btn">
              {{ copySuccess ? t('invite_copied') : t('invite_copy') }}
            </button>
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
  max-width: 480px;
  backdrop-filter: blur(16px);
}

.modal-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 1.25rem 1.5rem;
  border-bottom: 1px solid rgba(255, 255, 255, 0.08);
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
  display: flex;
  flex-direction: column;
  gap: 1rem;
  min-height: 150px;
}

.loading-state,
.error-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 2rem 1rem;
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

.action-row {
  display: flex;
  gap: 0.75rem;
  align-items: center;
}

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

.primary-btn:disabled {
  opacity: 0.6;
  cursor: not-allowed;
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
</style>
