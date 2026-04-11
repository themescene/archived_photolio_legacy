<script setup lang="ts">
/**
 * InviteViewModal.vue
 * 邀 TA 查看弹窗：下载查看二维码图片 + 复制查看链接
 */
import { ref, computed, toRef } from 'vue'
import { useShareExport } from '@/composables/useShareExport'
import { useLangStore } from '@/stores/lang'
import type { AnnualReportData } from '@/types'

const props = defineProps<{
  shareUrl: string
  report: AnnualReportData | null
  shareId: string
}>()

const emit = defineEmits<{
  close: []
}>()

const langStore = useLangStore()
const t = (key: Parameters<typeof langStore.t>[0]) => langStore.t(key)

const fullUrl = computed(() => `${window.location.origin}${props.shareUrl}`)
const copySuccess = ref(false)

// 调试：查看接收到的数据
console.log('InviteViewModal - Report:', props.report)
console.log('InviteViewModal - Episodes:', props.report?.episodes)

// 导出功能 - 将 props.report 转换为 ref
const { isExporting, exportShare } = useShareExport({
  shareId: computed(() => props.shareId),
  report: toRef(props, 'report'),
})

const downloadShareImage = async () => {
  await exportShare('view', fullUrl.value)
}

const copyLink = async () => {
  try {
    await navigator.clipboard.writeText(fullUrl.value)
    copySuccess.value = true
    setTimeout(() => { copySuccess.value = false }, 2000)
  } catch {
    const input = document.createElement('input')
    input.value = fullUrl.value
    document.body.appendChild(input)
    input.select()
    document.execCommand('copy')
    document.body.removeChild(input)
    copySuccess.value = true
    setTimeout(() => { copySuccess.value = false }, 2000)
  }
}
</script>

<template>
  <div class="modal-overlay" @click.self="emit('close')">
    <div class="modal-card">
      <div class="modal-header">
        <h3>{{ t('invite_view_title') }}</h3>
        <button @click="emit('close')" class="close-btn"><SvgIcon name="close" size="1em" /></button>
      </div>

      <div class="modal-body">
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

        <!-- 第二行：复制分享链接 -->
        <div class="action-row">
          <input
            :value="fullUrl"
            readonly
            class="link-input"
            @click="($event.target as HTMLInputElement).select()"
          />
          <button @click="copyLink" class="copy-btn">
            {{ copySuccess ? t('invite_copied') : t('invite_copy') }}
          </button>
        </div>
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
